import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync,rmSync,readFileSync,writeFileSync,existsSync, mkdirSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import ExcelJS from 'exceljs'
import { fixture,date,due,account,party } from './fixture.mjs'
import { catalogTable, previewWorkbook, workbookBuffer } from '../src/main/spreadsheet.mjs'
import { invoiceHtml, csv, reportHtml } from '../src/main/output.mjs'
import { Service, writeAtomic } from '../src/main/service.mjs'
import { report } from '../src/domain/reports.mjs'

function temp(t) {
  const dir=mkdtempSync(join(tmpdir(),'bku-io-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:5}))
  return dir
}

test('TC-31 · keluaran CSV, XLSX dan faktur memakai filter, pelolosan teks, dan tidak mengubah saldo',async t=>{
  const {db,exec,sell,design,banner,stat,bill}=fixture(t)
  exec('profile',{name:'Cetak <Uji> & Rekan'})
  const r=sell(design,1,100000,{paid:10000,party:'=2+2',due,note:'<script>contoh</script>'})
  sell(banner,1,40000,{lines:[{itemId:banner.id,qty:1,length:100,width:100,rate:40000}]})
  const before=stat()
  const logCount=db.list('ledger').length
  const filtered=report(db,{type:'sales',from:date,until:due,itemId:design.id,status:'Sebagian'})
  assert.equal(filtered.rows.length,1)
  const file=csv(filtered)
  assert.ok(file.includes("\"'=2+2\""))
  assert.ok(file.includes('100000'))
  assert.ok(!file.includes('Banner'))
  const html=reportHtml(db.get('settings','profile'),filtered)
  assert.match(html,/Cetak &lt;Uji&gt; &amp; Rekan/)
  assert.doesNotMatch(html,/Banner/)
  const xlsx=await workbookBuffer(filtered)
  const copy=new ExcelJS.Workbook()
  await copy.xlsx.load(xlsx)
  assert.equal(copy.worksheets[0].rowCount,2)
  assert.equal(copy.worksheets[0].getRow(2).getCell(3).value,'=2+2')
  assert.equal(copy.worksheets[0].getRow(2).getCell(10).value,100000)
  for(let k=0;k<2;k++){
    const invoice=invoiceHtml(db,r.docId)
    assert.match(invoice,/Rp90\.000/)
    assert.match(invoice,/&lt;script&gt;contoh&lt;\/script&gt;/)
    assert.doesNotMatch(invoice,/<script>/)
  }
  assert.match(invoiceHtml(db,r.docId,'',bill(r).id),/Jatuh tempo/)
  assert.deepEqual(stat(),before)
  assert.equal(db.list('ledger').length,logCount)
})

test('Katalog Excel lengkap dapat dipindahkan, termasuk bahan di baris akhir dan komposisi',async t=>{
  const dir=temp(t)
  const src=fixture(t)
  const dst=fixture(t,{starter:false})
  const path=join(dir,'katalog.xlsx')
  const catalog=src.db.list('items').reverse()
  const sheet=catalogTable(catalog)
  writeAtomic(path,await workbookBuffer(sheet))
  const preview=await previewWorkbook(dst.db,path)
  assert.equal(preview.length,8)
  assert.deepEqual(preview.filter(p=>p.error),[])
  assert.equal(dst.db.list('items').length,0)
  dst.exec('importItems',{items:preview.map(p=>p.data)})
  const loaded=dst.db.list('items')
  assert.deepEqual(catalogTable(loaded).rows.sort(),sheet.rows.sort())
  const dup=await previewWorkbook(dst.db,path)
  assert.ok(dup.every(p=>/duplikat/.test(p.error)))
  const justPrint=catalogTable([src.color],catalog)
  assert.equal(JSON.parse(justPrint.rows[0].at(-1))[0].code,'BHN-01')
})

test('Pratinjau impor menolak formula, duplikasi, harga negatif dan komposisi tanpa sumber',async t=>{
  const path=join(temp(t),'data.xlsx')
  const {db,exec}=fixture(t,{starter:false})
  const table=catalogTable([])
  table.rows=[
    ['DS-1','Jasa','Jasa desain','file','Per satuan'],
    ['ds-1','Duplikat','service','file','unit'],
    ['DS-2',{formula:'1+1'},'service','file','unit'],
    ['DS-3','Negatif','service','file','unit','','',-1000],
    ['P-04','Bahan hilang','print','file','unit',...Array(13).fill(''),'[{"code":"XX","qty":"1"}]']
  ]
  writeFileSync(path,await workbookBuffer(table))
  const preview=await previewWorkbook(db,path)
  assert.deepEqual(preview.map(r=>!!r.error),[false,true,true,true,true])
  assert.match(preview[1].error,/duplikat/)
  assert.match(preview[2].error,/formula/)
  assert.match(preview[4].error,/komposisi/)
  const a=preview[0].data
  assert.throws(()=>exec('importItems',{items:[a,a]}),/dipakai/)
  assert.equal(db.list('items').length,0)
  writeFileSync(path,'bukan Excel')
  await assert.rejects(previewWorkbook(db,path))
})

test('Layanan desktop menyimpan data lintas sesi, membatasi permintaan dan mencadangkan saat jadwal terlewat',async t=>{
  const home=mkdtempSync(join(tmpdir(),'bku-svc-'))
  const drive=join(home,'drive')
  let svc=new Service(home)
  t.after(()=>{svc.work.close();rmSync(home,{recursive:true,force:true})})
  assert.equal(svc.read('start').profile,null)
  assert.throws(()=>svc.read('docs'),/pembukuan/)
  const run=(action,data)=>svc.execute({action,id:randomUUID(),data})
  run('init',{name:party,start:date,starter:true})
  assert.throws(()=>svc.read('sql'),/diizinkan/)
  assert.throws(()=>svc.read('docs',{type:'asal'}),/tidak sesuai/)
  assert.throws(()=>svc.setDestination(svc.work.live),/di luar/)
  mkdirSync(drive)
  svc.setDestination(drive)
  const first=await svc.automatic()
  assert.ok(existsSync(first.path))
  assert.equal(await svc.automatic(),undefined)
  assert.equal(await svc.automatic(true),undefined)
  const item=svc.read('start').items.find(i=>i.code==='DS-01')
  const r=run('sale',{date,account,paid:item.rate,lines:[{itemId:item.id,qty:1}]})
  assert.equal(svc.read('detail',{id:r.docId}).ledger.length,2)
  assert.equal(svc.read('docs',{query:'DS-01'}).list[0].id,r.docId)
  assert.equal(svc.read('cash',{from:date,until:due}).rows[0].debit,50000)
  svc.setPreferences({...svc.preferences,keep:1,onClose:true})
  const manual=await svc.backup()
  const last=await svc.automatic(true)
  assert.ok(!existsSync(first.path))
  assert.ok(existsSync(manual.path))
  assert.equal(readdirSync(drive).length,2)
  svc.work.close()
  svc=new Service(home)
  assert.equal(svc.read('start').profile.name,party)
  assert.equal(svc.folder,drive)
  assert.equal(svc.read('start').lastBackup.path,last.path)
  assert.equal(svc.read('check').ok,true)
  assert.equal(svc.read('report',{type:'sales',from:date,until:due}).rows.length,1)
  assert.match(readFileSync(svc.location,'utf8'),/drive/)
})
