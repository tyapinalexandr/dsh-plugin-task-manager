import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ProcessError,
  appFromCommand,
  iconForPid,
  launchTarget,
  listProcesses,
  normalizeWindowsRows,
  parsePsLines,
  protectionOf,
  quitProcess,
  relaunchPlan,
  sortRows,
} from './processes.js'

const SAMPLE = [
  '  435     1   0.4  22496   501 /System/Library/CoreServices/Finder.app/Contents/MacOS/Finder',
  '  900     1   1.2   1000   501 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '  901     900  3.0   8000   501 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome Helper (Renderer)',
  '  177     1   0.0  11184   501 /System/Library/CoreServices/loginwindow.app/Contents/MacOS/loginwindow console',
  '   50     1   0.0   1000     0 /sbin/launchd',
].join('\n')

test('ps rows keep the main app and drop other users', () => {
  const rows = parsePsLines(SAMPLE, 501)
  assert.deepEqual(rows.map(row => [row.pid, row.name, row.app]), [
    [435, 'Finder', true],
    [900, 'Google Chrome', true],
    [901, 'Google Chrome Helper (Renderer)', false],
    [177, 'loginwindow', true],
  ])
  assert.equal(rows[0].memoryBytes, 22496 * 1024)
  assert.equal(appFromCommand(rows[1].command)?.bundle, '/Applications/Google Chrome.app')
  assert.equal(relaunchPlan(rows[1]).kind, 'open')
  assert.equal(protectionOf(rows[3], { selfPid: 10, execPath: '/bin/node' }), 'system')
})

test('DeepSeek Harness and this process are protected', () => {
  const self = { selfPid: 42, execPath: '/bin/node' }
  assert.equal(protectionOf({
    pid: 7,
    name: 'DeepSeek Harness',
    command: '/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness',
    path: '/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness',
  }, self), 'host')
  assert.equal(protectionOf({
    pid: 42,
    name: 'node',
    command: '/bin/node',
    path: '/bin/node',
  }, self), 'host')
})

test('windows rows treat a window title as a program', () => {
  const rows = normalizeWindowsRows([
    { pid: 4, name: 'System', memory: 1024, title: '', path: '' },
    { pid: 10, name: 'notepad', memory: 4096, title: 'Untitled', path: 'C:\\Windows\\notepad.exe' },
  ])
  assert.equal(rows[0].app, false)
  assert.equal(rows[0].name, 'System')
  assert.equal(protectionOf(rows[0], { selfPid: 99, execPath: 'C:\\node.exe' }), 'system')
  assert.equal(rows[1].app, true)
  assert.equal(rows[1].name, 'Untitled')
  assert.equal(relaunchPlan(rows[1])?.kind, process.platform === 'win32' ? 'windows' : undefined)
})

test('sorts by a column and keeps missing numbers last', () => {
  const rows = [
    { pid: 2, name: 'beta', cpu: null, memoryBytes: 10 },
    { pid: 1, name: 'Alpha', cpu: 1, memoryBytes: 30 },
    { pid: 3, name: 'c', cpu: 5, memoryBytes: 20 },
  ]
  assert.deepEqual(sortRows(rows, 'name', 'asc').map(row => row.pid), [1, 2, 3])
  assert.deepEqual(sortRows(rows, 'name', 'desc').map(row => row.pid), [3, 2, 1])
  assert.deepEqual(sortRows(rows, 'cpu', 'desc').map(row => row.pid), [3, 1, 2])
  assert.deepEqual(sortRows(rows, 'memory', 'asc').map(row => row.pid), [2, 3, 1])
})

test('a missing path is not an exited process', async () => {
  await assert.rejects(
    launchTarget({ target: '/tmp/dsh-task-manager-missing-app.app' }),
    error => error instanceof ProcessError && error.code === 'launch-missing',
  )
})

test('refuses unsafe launch targets and pid 1', async () => {
  await assert.rejects(launchTarget({ target: 'Safari; open' }), error => error instanceof ProcessError && error.code === 'invalid')
  await assert.rejects(launchTarget({ target: '' }), error => error instanceof ProcessError && error.code === 'invalid')
  await assert.rejects(quitProcess({ pid: 1 }), error => error instanceof ProcessError && error.code === 'invalid')
})

test('refuses to stop this process', async () => {
  await assert.rejects(quitProcess({ pid: process.pid }), error => error instanceof ProcessError && error.code === 'protected')
})

test('Finder icon is a png and other users get none', async () => {
  assert.equal(await iconForPid(1), null)
  const listed = await listProcesses({ scope: 'programs', query: 'Finder' })
  const finder = listed.processes.find(row => row.name === 'Finder')
  assert.ok(finder)
  assert.equal(finder.hasIcon, true)
  const png = await iconForPid(finder.pid)
  assert.ok(png)
  assert.equal(png[0], 0x89)
  assert.equal(png[1], 0x50)
})

test('lists processes on this machine without stopping any', async () => {
  const listed = await listProcesses({ scope: 'all' })
  assert.equal(listed.platform, process.platform)
  assert.ok(listed.total >= 1)
  const self = listed.processes.find(row => row.pid === process.pid)
  assert.ok(self, 'current process missing from the list')
  assert.equal(self.canQuit, false)
  assert.equal(self.protected, true)
  const programs = await listProcesses({ scope: 'programs' })
  assert.ok(Array.isArray(programs.processes))
})
