/**
 * Host half: one agent tool and one owner-only HTTP route share `dispatch`.
 * The browser panel posts here; the tool is the same operation for the agent.
 */

import { dispatch, iconForPid, ProcessError, ROUTE_PATH } from './processes.js'

export const name = 'task-manager'
export const inject = ['tools', 'webServer']

const MAX_BODY_BYTES = 16 * 1024

/** @param {import('@deepseek-ai/cordis').Context} ctx */
export function apply(ctx) {
  ctx.effect(() => ctx.tools.register(tool()), 'task-manager: tool')
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    auth: 'required',
    path: ROUTE_PATH,
    handler: handle,
  }), 'task-manager: route')
}

function tool() {
  return {
    name: 'task_manager',
    description: 'List, quit, restart, or launch programs on this computer. Quit and restart stop the process and discard its unsaved work. System processes and DeepSeek Harness cannot be stopped.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'quit', 'restart', 'launch'],
          description: 'list returns programs. quit stops one pid. restart stops it and starts it again. launch starts an application name or absolute path.',
        },
        pid: {
          type: 'integer',
          description: 'Process id for quit and restart.',
        },
        name: {
          type: 'string',
          description: 'Expected process name. Quit and restart refuse the pid when the name no longer matches.',
        },
        force: {
          type: 'boolean',
          description: 'Quit immediately instead of asking the process to exit. Defaults to false.',
        },
        target: {
          type: 'string',
          description: 'Application name (macOS) or absolute path to launch.',
        },
        scope: {
          type: 'string',
          enum: ['programs', 'all'],
          description: 'programs lists application main processes. all lists the current user\'s processes. Defaults to programs.',
        },
        query: {
          type: 'string',
          description: 'Case-insensitive name or pid filter for list.',
        },
      },
      required: ['action'],
    },
    isConcurrencySafe(args) {
      return Boolean(args && typeof args === 'object' && args.action === 'list')
    },
    timeoutMs: 20000,
    output: {
      schema: { type: 'object', additionalProperties: true },
      render(_args, value) {
        const text = value && typeof value === 'object' && 'summary' in value
          ? String(/** @type {{ summary?: unknown }} */ (value).summary)
          : JSON.stringify(value)
        return [{ type: 'text', text }]
      },
    },
    async execute(args) {
      const input = args && typeof args === 'object' ? /** @type {Record<string, unknown>} */ (args) : {}
      try {
        const request = input.action === 'list' ? { ...input, limit: 80 } : input
        const value = await dispatch(request)
        if (input.action === 'list' && value && typeof value === 'object' && 'processes' in value) {
          const listed = /** @type {{ processes: { pid: number, name: string }[], total: number, truncated: boolean, scope: string }} */ (value)
          const preview = listed.processes.slice(0, 12).map(row => `${row.name} (${row.pid})`).join(', ')
          return {
            ...listed,
            summary: `${listed.total} ${listed.scope}${listed.truncated ? `, showing ${listed.processes.length}` : ''}${preview ? `: ${preview}` : ''}`,
          }
        }
        return { ...value, summary: summarizeAction(input.action, value) }
      } catch (error) {
        if (error instanceof ProcessError) {
          throw Object.assign(new Error(error.message), { code: error.code })
        }
        throw error
      }
    },
  }
}

/**
 * @param {string | undefined} action
 * @param {unknown} value
 */
function summarizeAction(action, value) {
  const record = value && typeof value === 'object' ? /** @type {Record<string, unknown>} */ (value) : {}
  if (action === 'launch') return `Launched ${String(record.target ?? '')}`
  if (action === 'restart') return `Restarted ${String(record.name ?? record.pid ?? '')}`
  return `Stopped ${String(record.name ?? record.pid ?? '')}`
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {{ principal?: { kind?: string } } | undefined} peer
 */
async function handle(req, res, peer) {
  try {
    if (peer?.principal?.kind !== 'owner') {
      sendJson(res, 403, fail('forbidden', 'owner access required'))
      return
    }
    if (req.method === 'GET') {
      const url = new URL(String(req.url ?? ROUTE_PATH), 'http://localhost')
      if (url.searchParams.has('icon')) {
        const pid = Number(url.searchParams.get('icon'))
        const bytes = Number.isInteger(pid) ? await iconForPid(pid) : null
        if (!bytes) {
          res.statusCode = 404
          res.setHeader('cache-control', 'no-store')
          res.end()
          return
        }
        res.statusCode = 200
        res.setHeader('content-type', 'image/png')
        res.setHeader('cache-control', 'private, max-age=300')
        res.end(bytes)
        return
      }
      const value = await dispatch({
        action: 'list',
        scope: url.searchParams.get('scope') ?? 'programs',
        query: url.searchParams.get('q') ?? '',
      })
      sendJson(res, 200, { ok: true, value })
      return
    }
    if (req.method !== 'POST') {
      res.statusCode = 405
      res.setHeader('allow', 'GET, POST')
      res.setHeader('cache-control', 'no-store')
      res.end()
      return
    }
    const essence = String(req.headers['content-type'] ?? '').split(';', 1)[0]?.trim().toLowerCase()
    if (essence !== 'application/json') {
      sendJson(res, 415, fail('invalid', 'content-type must be application/json'))
      return
    }
    const text = await readBody(req)
    if (text === null) {
      sendJson(res, 413, fail('invalid', 'request body is too large'))
      return
    }
    let body
    try {
      body = JSON.parse(text)
    } catch {
      sendJson(res, 400, fail('invalid', 'request body is not JSON'))
      return
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      sendJson(res, 400, fail('invalid', 'request body must be an object'))
      return
    }
    const value = await dispatch(/** @type {Record<string, unknown>} */ (body))
    sendJson(res, 200, { ok: true, value })
  } catch (error) {
    if (error instanceof ProcessError) {
      sendJson(res, statusFor(error.code), fail(error.code, error.message))
      return
    }
    sendJson(res, 500, fail('failed', 'task manager request failed'))
  }
}

/** @param {string} code */
function statusFor(code) {
  if (code === 'not-found' || code === 'launch-missing') return 404
  if (code === 'protected' || code === 'not-owned' || code === 'forbidden') return 403
  if (code === 'changed') return 409
  if (code === 'invalid') return 400
  return 500
}

/** @param {string} code @param {string} message */
function fail(code, message) {
  return { ok: false, error: { code, message } }
}

/** @param {import('node:http').ServerResponse} res @param {number} status @param {unknown} payload */
function sendJson(res, status, payload) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(payload))
}

/** @param {import('node:http').IncomingMessage} req */
async function readBody(req) {
  /** @type {Buffer[]} */
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.byteLength
    if (size > MAX_BODY_BYTES) {
      req.resume()
      return null
    }
    chunks.push(buffer)
  }
  return Buffer.concat(chunks).toString('utf8')
}
