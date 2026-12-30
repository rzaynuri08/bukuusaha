const { spawnSync } = require('node:child_process')
const { readdirSync } = require('node:fs')
const { join } = require('node:path')
const major = Number(process.versions.node.split('.')[0])
const executable = major >= 24 ? process.execPath : require('electron')
const tests = readdirSync('tests')
  .filter(name => name.endsWith('.test.mjs'))
  .map(n => join('tests', n))
const run = spawnSync(executable, ['--test', '--test-isolation=none', ...tests], {
  stdio: 'inherit',
  env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
})
if (run.error) throw run.error
process.exitCode = run.status ?? 1
