/**
 * Process list, quit, restart, and launch for the local machine.
 *
 * macOS and Linux read `ps`. Windows reads `Get-Process` and stops processes
 * with `taskkill`, because Node's `process.kill` on Windows is always forceful.
 * Command lines stay on the host: they can carry secrets and are re-read only
 * when a restart needs a launch path.
 */

import { execFile, spawn } from 'node:child_process'
import { access, mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir, userInfo } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

/** Host route. The browser requests the same path without the leading slash. */
export const ROUTE_PATH = '/task-manager/v1'

const PS_LINE = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(\d+)\s+(\d+)\s+(.*\S)\s*$/

/** Binaries whose death logs the user out or takes down the window server. */
const PROTECTED_NAMES = new Set([
  'kernel_task',
  'launchd',
  'init',
  'systemd',
  'loginwindow',
  'WindowServer',
  'System',
  'Registry',
  'Idle',
  'smss',
  'csrss',
  'wininit',
  'winlogon',
  'services',
  'lsass',
  'svchost',
  'dwm',
])

const MAX_TARGET_LENGTH = 1024

export class ProcessError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   */
  constructor(code, message) {
    super(message)
    this.name = 'ProcessError'
    this.code = code
  }
}

/**
 * @param {string} text
 * @param {number | null} uid Filter to this uid. Null keeps every row.
 */
export function parsePsLines(text, uid) {
  /** @type {ProcessRow[]} */
  const rows = []
  for (const line of text.split('\n')) {
    const match = PS_LINE.exec(line)
    if (!match) continue
    const rowUid = Number(match[5])
    if (uid !== null && rowUid !== uid) continue
    const command = match[6]
    const app = appFromCommand(command)
    rows.push({
      pid: Number(match[1]),
      ppid: Number(match[2]),
      cpu: Number(match[3]),
      memoryBytes: Number(match[4]) * 1024,
      uid: rowUid,
      name: app?.name ?? nameFromCommand(command),
      command,
      app: app !== null,
      bundle: app?.bundle ?? null,
      path: app?.binary ?? firstToken(command),
    })
  }
  return rows
}

/**
 * Main GUI binary inside a bundle. Helper processes
 * (`App Helper`, `App Helper (Renderer)`) stay out of the programs list.
 * @param {string} command
 * @returns {{ name: string, bundle: string, binary: string } | null}
 */
export function appFromCommand(command) {
  const marker = '/Contents/MacOS/'
  const index = command.indexOf(marker)
  if (index < 0) return null
  const bundle = command.slice(0, index)
  if (!bundle.endsWith('.app')) return null
  const name = bundle.slice(bundle.lastIndexOf('/') + 1, -4)
  if (!name) return null
  const rest = command.slice(index + marker.length)
  // The main executable's filename is the bundle name. Helpers are longer
  // (`Name Helper`, `Name Helper (Renderer)`), including names that contain spaces.
  const isMain = rest === name || (rest.startsWith(`${name} `) && !rest.startsWith(`${name} Helper`) && !rest.startsWith(`${name} (`))
  if (!isMain) return null
  return { name, bundle, binary: `${bundle}${marker}${name}` }
}

/**
 * @param {Pick<ProcessRow, 'pid' | 'name' | 'command' | 'path'>} row
 * @param {{ selfPid: number, execPath: string }} self
 * @returns {'host' | 'system' | null}
 */
export function protectionOf(row, self) {
  if (row.pid === self.selfPid || row.pid <= 1) return 'host'
  if (row.command.includes(self.execPath) || row.path === self.execPath) return 'host'
  if (row.command.includes('DeepSeek Harness.app')) return 'host'
  if (PROTECTED_NAMES.has(row.name) || PROTECTED_NAMES.has(basename(row.path ?? ''))) return 'system'
  return null
}

/**
 * @param {ProcessRow} row
 * @returns {{ kind: 'open', target: string } | { kind: 'spawn', file: string, args: string[] } | { kind: 'windows', path: string } | null}
 */
export function relaunchPlan(row) {
  if (row.bundle) return { kind: 'open', target: row.bundle }
  if (process.platform === 'win32') {
    return row.path ? { kind: 'windows', path: row.path } : null
  }
  const tokens = tokenize(row.command)
  const file = tokens[0]
  if (!file || !file.startsWith('/')) return null
  return { kind: 'spawn', file, args: tokens.slice(1) }
}

/**
 * PowerShell `ConvertTo-Json` emits one object when a single process matches.
 * @param {unknown} payload
 */
export function normalizeWindowsRows(payload) {
  const list = Array.isArray(payload) ? payload : payload && typeof payload === 'object' ? [payload] : []
  /** @type {ProcessRow[]} */
  const rows = []
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const record = /** @type {Record<string, unknown>} */ (item)
    const pid = Number(record.pid)
    if (!Number.isInteger(pid) || pid <= 0) continue
    const path = typeof record.path === 'string' ? record.path : ''
    const title = typeof record.title === 'string' ? record.title.trim() : ''
    const name = typeof record.name === 'string' && record.name ? record.name : basename(path)
    rows.push({
      pid,
      ppid: 0,
      cpu: null,
      memoryBytes: Number(record.memory) || 0,
      uid: null,
      name: title || name,
      command: path || name,
      app: title.length > 0,
      bundle: null,
      path: path || null,
    })
  }
  return rows
}

/**
 * @param {{ scope?: string, query?: string, limit?: number }} [options]
 */
export async function listProcesses(options = {}) {
  const scope = options.scope === 'all' ? 'all' : 'programs'
  const query = (options.query ?? '').trim().toLocaleLowerCase()
  const self = selfIdentity()
  const rows = await readAll()
  let processes = rows.map(row => decorate(row, self))
  if (scope === 'programs') processes = processes.filter(row => row.app)
  if (query) {
    processes = processes.filter(row =>
      row.name.toLocaleLowerCase().includes(query) || String(row.pid).includes(query))
  }
  processes.sort((a, b) => {
    if (scope === 'all' && a.cpu !== b.cpu) return (b.cpu ?? -1) - (a.cpu ?? -1)
    return a.name.localeCompare(b.name)
  })
  const total = processes.length
  const requested = typeof options.limit === 'number' && Number.isFinite(options.limit)
    ? Math.max(1, Math.floor(options.limit))
    : 2000
  const cap = Math.min(requested, 2000)
  const truncated = processes.length > cap
  if (truncated) processes = processes.slice(0, cap)
  return {
    platform: process.platform,
    scope,
    total,
    truncated,
    processes: processes.map(publish),
  }
}

/**
 * @param {{ pid?: unknown, name?: unknown, force?: unknown }} input
 */
export async function quitProcess(input) {
  const pid = requirePid(input.pid)
  const expectedName = optionalName(input.name)
  const row = await requireMutable(pid, expectedName)
  await signal(pid, input.force === true)
  return { pid, name: row.name, forced: input.force === true }
}

/**
 * Quit the process, force it if it is still alive, then start it again.
 * Unsaved work in that process is lost.
 * @param {{ pid?: unknown, name?: unknown }} input
 */
export async function restartProcess(input) {
  const pid = requirePid(input.pid)
  const expectedName = optionalName(input.name)
  const row = await requireMutable(pid, expectedName)
  const plan = relaunchPlan(row)
  if (!plan || row.protected) {
    throw new ProcessError('invalid', `"${row.name}" has no safe relaunch path`)
  }
  await signal(pid, false)
  if (await stillAlive(pid, 3000)) {
    await signal(pid, true)
    if (await stillAlive(pid, 2000)) {
      throw new ProcessError('failed', `"${row.name}" did not exit`)
    }
  }
  await launchPlan(plan)
  return { pid, name: row.name, relaunched: true }
}

/**
 * @param {{ target?: unknown }} input
 */
export async function launchTarget(input) {
  const target = requireTarget(input.target)
  try {
    if (process.platform === 'win32') {
      await startWindows(target)
      return { target, launched: true }
    }
    if (target.startsWith('/')) {
      await access(target).catch(() => {
        throw new ProcessError('launch-missing', `path not found: ${target}`)
      })
      if (target.endsWith('.app') || target.includes('.app/')) {
        await launchPlan({ kind: 'open', target })
      } else {
        await launchPlan({ kind: 'spawn', file: target, args: [] })
      }
      return { target, launched: true }
    }
    if (process.platform !== 'darwin') {
      throw new ProcessError('invalid', 'pass an absolute path on this system')
    }
    await launchPlan({ kind: 'open-app', target })
    return { target, launched: true }
  } catch (error) {
    throw launchFailure(error)
  }
}

/** A missing application is not a process that already exited. */
function launchFailure(error) {
  if (error instanceof ProcessError && (error.code === 'launch-missing' || error.code === 'invalid')) return error
  const message = error instanceof Error ? error.message : 'launch failed'
  if (/unable to find|does not exist|not found|no such file|enoent/i.test(message)) {
    return new ProcessError('launch-missing', message)
  }
  if (error instanceof ProcessError) return error
  return new ProcessError('failed', message)
}

/**
 * @param {Record<string, unknown>} input
 */
export async function dispatch(input) {
  switch (input.action) {
    case 'list':
      return listProcesses({
        scope: typeof input.scope === 'string' ? input.scope : undefined,
        query: typeof input.query === 'string' ? input.query : undefined,
        limit: typeof input.limit === 'number' ? input.limit : undefined,
      })
    case 'quit':
      return quitProcess(input)
    case 'restart':
      return restartProcess(input)
    case 'launch':
      return launchTarget(input)
    default:
      throw new ProcessError('invalid', 'action must be list, quit, restart, or launch')
  }
}

/**
 * @param {ProcessRow} row
 * @param {{ selfPid: number, execPath: string }} self
 */
function decorate(row, self) {
  const protectedReason = protectionOf(row, self)
  const plan = relaunchPlan(row)
  return {
    ...row,
    protected: protectedReason !== null,
    reason: protectedReason,
    canQuit: protectedReason === null,
    canRestart: protectedReason === null && plan !== null,
  }
}

/**
 * Fields the browser and the agent are allowed to see.
 * @param {ReturnType<typeof decorate>} row
 */
function publish(row) {
  return {
    pid: row.pid,
    name: row.name,
    cpu: Number.isFinite(row.cpu) ? round(/** @type {number} */ (row.cpu), 1) : null,
    memoryBytes: row.memoryBytes,
    app: row.app,
    protected: row.protected,
    reason: row.reason,
    canQuit: row.canQuit,
    canRestart: row.canRestart,
    hasIcon: Boolean(row.bundle) || (process.platform === 'win32' && Boolean(row.path)),
  }
}

/**
 * Order rows for a column header. Missing numbers stay at the end in both directions.
 * @param {readonly { pid: number, name: string, cpu: number | null, memoryBytes: number }[]} rows
 * @param {string} key
 * @param {string} direction
 */
export function sortRows(rows, key, direction) {
  const dir = direction === 'desc' ? -1 : 1
  const copy = rows.slice()
  copy.sort((a, b) => {
    const primary = key === 'pid'
      ? numberOrder(a.pid, b.pid, dir)
      : key === 'cpu'
        ? numberOrder(a.cpu, b.cpu, dir)
        : key === 'memory'
          ? numberOrder(a.memoryBytes, b.memoryBytes, dir)
          : a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) * dir
    return primary || a.pid - b.pid
  })
  return copy
}

/**
 * @param {number | null | undefined} a
 * @param {number | null | undefined} b
 * @param {number} dir
 */
function numberOrder(a, b, dir) {
  const aMissing = typeof a !== 'number' || !Number.isFinite(a)
  const bMissing = typeof b !== 'number' || !Number.isFinite(b)
  if (aMissing || bMissing) {
    if (aMissing && bMissing) return 0
    return aMissing ? 1 : -1
  }
  return (a - b) * dir
}

const iconCache = new Map()

/** PNG bytes for one owned process's application icon, or null when it has none. */
export async function iconForPid(pid) {
  try {
    if (!Number.isInteger(pid) || pid <= 1) return null
    const row = await readOne(pid)
    if (!row) return null
    if (process.platform !== 'win32' && row.uid !== null && row.uid !== userInfo().uid) return null
    const key = row.bundle || (process.platform === 'win32' && row.path ? row.path : '')
    if (!key) return null
    let pending = iconCache.get(key)
    if (!pending) {
      pending = renderIcon(row).catch(() => null)
      iconCache.set(key, pending)
      if (iconCache.size > 80) iconCache.delete(iconCache.keys().next().value)
    }
    const bytes = await pending
    return bytes && bytes.length ? bytes : null
  } catch {
    return null
  }
}

/** @param {ProcessRow} row */
async function renderIcon(row) {
  if (row.bundle) return pngFromIcns(row.bundle)
  if (process.platform === 'win32' && row.path) return pngFromWindows(row.path)
  return null
}

/** @param {string} bundle */
async function pngFromIcns(bundle) {
  let names
  try {
    names = await readdir(join(bundle, 'Contents', 'Resources'))
  } catch {
    return null
  }
  const fileName = names.find(name => name.toLowerCase() === 'appicon.icns')
    || names.find(name => name.toLowerCase().endsWith('.icns'))
  if (!fileName) return null
  const dir = await mkdtemp(join(tmpdir(), 'dsh-tm-icon-'))
  const out = join(dir, 'icon.png')
  try {
    await execFileAsync('sips', [
      '-s', 'format', 'png', '-z', '32', '32',
      join(bundle, 'Contents', 'Resources', fileName),
      '--out', out,
    ], { timeout: 8000, maxBuffer: 1024 * 1024 })
    const bytes = await readFile(out)
    return bytes[0] === 0x89 && bytes[1] === 0x50 ? bytes : null
  } catch {
    return null
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

/** @param {string} filePath */
async function pngFromWindows(filePath) {
  const encoded = Buffer.from(filePath, 'utf8').toString('base64')
  const dir = await mkdtemp(join(tmpdir(), 'dsh-tm-icon-'))
  const out = join(dir, 'icon.png')
  const outEncoded = Buffer.from(out, 'utf8').toString('base64')
  const script = `
Add-Type -AssemblyName System.Drawing
$path = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encoded}'))
$dest = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${outEncoded}'))
$icon = [System.Drawing.Icon]::ExtractAssociatedIcon($path)
if ($null -eq $icon) { exit 1 }
$bitmap = $icon.ToBitmap()
$bitmap.Save($dest, [System.Drawing.Imaging.ImageFormat]::Png)
`
  try {
    await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      timeout: 8000,
      windowsHide: true,
    })
    const bytes = await readFile(out)
    return bytes[0] === 0x89 && bytes[1] === 0x50 ? bytes : null
  } catch {
    return null
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

/**
 * @param {number} pid
 * @param {string | null} expectedName
 */
async function requireMutable(pid, expectedName) {
  const row = await readOne(pid)
  if (!row) throw new ProcessError('not-found', `no process ${pid}`)
  const self = selfIdentity()
  if (process.platform !== 'win32' && row.uid !== null && row.uid !== userInfo().uid) {
    throw new ProcessError('not-owned', `process ${pid} belongs to another user`)
  }
  const reason = protectionOf(row, self)
  if (reason) {
    throw new ProcessError('protected', `"${row.name}" is a ${reason} process and cannot be stopped`)
  }
  if (expectedName && expectedName !== row.name) {
    throw new ProcessError('changed', `pid ${pid} is now "${row.name}"`)
  }
  return decorate(row, self)
}

async function readAll() {
  if (process.platform === 'win32') return readWindows()
  const uid = userInfo().uid
  const { stdout } = await run('ps', ['-axww', '-o', 'pid=,ppid=,pcpu=,rss=,uid=,command='], 8000)
  return parsePsLines(stdout, uid)
}

/** @param {number} pid */
async function readOne(pid) {
  if (process.platform === 'win32') {
    const rows = await readWindows()
    return rows.find(row => row.pid === pid) ?? null
  }
  try {
    const { stdout } = await execRaw('ps', ['-p', String(pid), '-ww', '-o', 'pid=,ppid=,pcpu=,rss=,uid=,command='], 5000)
    return parsePsLines(stdout, null)[0] ?? null
  } catch (error) {
    if (isExecStatus(error, 1)) return null
    throw new ProcessError('failed', execMessage(error))
  }
}

async function readWindows() {
  const script = `
$ErrorActionPreference = 'SilentlyContinue'
$rows = @(Get-Process | ForEach-Object {
  [pscustomobject]@{
    pid = [int]$_.Id
    name = [string]$_.ProcessName
    memory = [int64]$_.WorkingSet64
    title = [string]$_.MainWindowTitle
    path = [string]$_.Path
  }
})
$rows | ConvertTo-Json -Compress -Depth 3
`
  const { stdout } = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], 20000)
  const text = stdout.replace(/^\uFEFF/, '').trim()
  if (!text) return []
  let payload
  try {
    payload = JSON.parse(text)
  } catch {
    throw new ProcessError('failed', 'Windows process list was not valid JSON')
  }
  return normalizeWindowsRows(payload)
}

/**
 * @param {number} pid
 * @param {boolean} force
 */
async function signal(pid, force) {
  if (process.platform === 'win32') {
    const args = ['/PID', String(pid), '/T']
    if (force) args.push('/F')
    try {
      await run('taskkill', args, 8000)
    } catch (error) {
      throw new ProcessError('failed', execMessage(error))
    }
    return
  }
  try {
    process.kill(pid, force ? 'SIGKILL' : 'SIGTERM')
  } catch (error) {
    const code = /** @type {NodeJS.ErrnoException} */ (error).code
    if (code === 'ESRCH') throw new ProcessError('not-found', `no process ${pid}`)
    if (code === 'EPERM') throw new ProcessError('not-owned', `not permitted to signal ${pid}`)
    throw new ProcessError('failed', error instanceof Error ? error.message : 'signal failed')
  }
}

/** @param {number} pid @param {number} ms */
async function stillAlive(pid, ms) {
  const deadline = Date.now() + ms
  while (Date.now() < deadline) {
    if (!alive(pid)) return false
    await delay(150)
  }
  return alive(pid)
}

/** @param {number} pid */
function alive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return /** @type {NodeJS.ErrnoException} */ (error).code !== 'ESRCH'
  }
}

/** @param {{ kind: string, target?: string, file?: string, args?: string[], path?: string }} plan */
async function launchPlan(plan) {
  if (plan.kind === 'open') {
    await run('open', [/** @type {string} */ (plan.target)], 10000)
    return
  }
  if (plan.kind === 'open-app') {
    await run('open', ['-a', /** @type {string} */ (plan.target)], 10000)
    return
  }
  if (plan.kind === 'windows') {
    await startWindows(/** @type {string} */ (plan.path))
    return
  }
  await spawnDetached(/** @type {string} */ (plan.file), plan.args ?? [])
}

/** @param {string} target */
async function startWindows(target) {
  const encoded = Buffer.from(target, 'utf8').toString('base64')
  const script = `Start-Process -FilePath ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encoded}')))`
  try {
    await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], 15000)
  } catch (error) {
    throw new ProcessError('failed', execMessage(error))
  }
}

/**
 * @param {string} file
 * @param {string[]} args
 */
function spawnDetached(file, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { detached: true, stdio: 'ignore' })
    child.once('error', error => {
      reject(new ProcessError('failed', error.message))
    })
    child.once('spawn', () => {
      child.unref()
      resolve()
    })
  })
}

/**
 * @param {string} file
 * @param {string[]} args
 * @param {number} timeout
 */
async function execRaw(file, args, timeout) {
  return execFileAsync(file, args, {
    timeout,
    maxBuffer: 8 * 1024 * 1024,
    encoding: 'utf8',
    env: { ...process.env, LC_ALL: 'C', LANG: 'C' },
    windowsHide: true,
  })
}

async function run(file, args, timeout) {
  try {
    return await execRaw(file, args, timeout)
  } catch (error) {
    if (error instanceof ProcessError) throw error
    throw new ProcessError('failed', execMessage(error))
  }
}

function selfIdentity() {
  return { selfPid: process.pid, execPath: process.execPath }
}

/** @param {unknown} value */
function requirePid(value) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 1) {
    throw new ProcessError('invalid', 'pid must be an integer greater than 1')
  }
  return value
}

/** @param {unknown} value */
function optionalName(value) {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'string' || value.length > 512) {
    throw new ProcessError('invalid', 'name must be a short string')
  }
  return value
}

/** @param {unknown} value */
function requireTarget(value) {
  if (typeof value !== 'string') throw new ProcessError('invalid', 'target is required')
  const target = value.trim()
  if (!target || target.length > MAX_TARGET_LENGTH) {
    throw new ProcessError('invalid', 'target is empty or too long')
  }
  if (/[\u0000-\u001f\u007f]/.test(target) || /[;&|`$<>]/.test(target)) {
    throw new ProcessError('invalid', 'target cannot contain control or shell characters')
  }
  if (target.startsWith('-')) throw new ProcessError('invalid', 'target cannot start with a dash')
  return target
}

/** @param {string} command */
function tokenize(command) {
  /** @type {string[]} */
  const tokens = []
  let current = ''
  let quote = ''
  for (const char of command) {
    if (quote) {
      if (char === quote) quote = ''
      else current += char
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      continue
    }
    if (char === ' ' || char === '\t') {
      if (current) tokens.push(current)
      current = ''
      continue
    }
    current += char
  }
  if (current) tokens.push(current)
  return tokens
}

/** @param {string} command */
function firstToken(command) {
  return tokenize(command)[0] ?? ''
}

/** @param {string} command */
function nameFromCommand(command) {
  const marker = '/Contents/MacOS/'
  const index = command.indexOf(marker)
  if (index >= 0) {
    const rest = command.slice(index + marker.length).trim()
    if (rest) return rest
  }
  return basename(command)
}

/** @param {string} command */
function basename(command) {
  const token = firstToken(command)
  const parts = token.split(/[\\/]/)
  return parts[parts.length - 1] || token || 'process'
}

/** @param {number} value @param {number} digits */
function round(value, digits) {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

/** @param {number} ms */
function delay(ms) {
  return new Promise(resolve => {
    setTimeout(resolve, ms)
  })
}

/** @param {unknown} error */
function execMessage(error) {
  if (error && typeof error === 'object' && 'stderr' in error) {
    const stderr = String(/** @type {{ stderr?: unknown }} */ (error).stderr ?? '').trim()
    if (stderr) return stderr.split('\n')[0].slice(0, 300)
  }
  return error instanceof Error ? error.message : 'command failed'
}

/**
 * @param {unknown} error
 * @param {number} status
 */
function isExecStatus(error, status) {
  return Boolean(error && typeof error === 'object' && 'code' in error
    && /** @type {{ code?: unknown }} */ (error).code === status)
}

/**
 * @typedef {object} ProcessRow
 * @property {number} pid
 * @property {number} ppid
 * @property {number | null} cpu
 * @property {number} memoryBytes
 * @property {number | null} uid
 * @property {string} name
 * @property {string} command
 * @property {boolean} app
 * @property {string | null} bundle
 * @property {string | null} path
 */
