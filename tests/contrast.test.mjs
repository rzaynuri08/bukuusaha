import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

// Check the actual palette even in environments where there is no display.
// Native focus and final layout are checked separately by Playwright.
const css = ['styles', 'forms', 'editor']
  .map(name => readFileSync('src/ui/' + name + '.css', 'utf8'))
  .join('\n')
const blocks = Array.from(
  css
    .replace(/@import[^;]*;/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .matchAll(/([^{}]+)\{([^{}]*)\}/g)
)
function color(selector, key) {
  const decl = blocks.find(
    ([, list, body]) =>
      list.split(',').some(s => s.trim() === selector) && new RegExp('(?:^|;)\\s*' + key + '\\s*:').test(body)
  )
  assert.ok(decl, selector + ' ' + key)
  const value = decl[2].match(new RegExp('(?:^|;)\\s*' + key + '\\s*:\\s*([^;!]+)'))[1].trim()
  return value.startsWith('var(') ? color(':root', value.slice(4, -1)) : value
}
function channels(value) {
  const n = value === 'white' ? 'ffffff' : value.slice(1)
  const hex =
    n.length === 3
      ? n
          .split('')
          .map(x => x + x)
          .join('')
      : n
  assert.match(hex, /^[a-f0-9]{6}$/i)
  return [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
}
function luminance(s) {
  const rgb = typeof s === 'string' ? channels(s) : s
  const [r, g, b] = rgb.map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
test('TC-35 · kontras minimal 4,5 banding 1 pada palet teks, status dan tindakan utama', () => {
  function verify(text, background, label) {
    const a = luminance(text),
      b = luminance(background)
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
    assert.ok(ratio >= 4.5, label + ' memiliki kontras ' + ratio.toFixed(2))
  }
  for (const variant of ['green', 'red', 'orange', 'blue', 'violet', 'neutral']) {
    const selector = '.badge.' + variant
    verify(color(selector, 'color'), color(selector, 'background'), selector)
  }
  for (const selector of [
    ':root',
    '.btn.primary',
    '.btn.danger',
    '.btn.soft',
    '.notice.warn',
    '.notice.bad'
  ]) {
    verify(color(selector, 'color'), color(selector, 'background'), selector)
  }
  verify(color('input:disabled', 'color'), color('input:disabled', 'background-color'), 'Isian nonaktif')
  verify(color('input::placeholder', 'color'), '#f7f9fa', 'Petunjuk isian')
  for (const bg of ['white', color(':root', 'background'), color(':root', '--tint'), '#d9f0e9']) {
    verify(color(':root', '--muted'), bg, 'Teks sekunder')
  }
  for (const hex of color('.metric.feature', 'background').match(/#[0-9a-f]{6}/gi)) {
    const opacity = Number(color('.metric-wave', 'opacity'))
    const bg = channels(hex).map(channel => channel * (1 - opacity) + opacity)
    verify(color('.metric.feature', 'color'), bg, 'Jumlah kas')
    verify(color('.metric.feature small', 'color'), bg, 'Keterangan kas')
  }
})
