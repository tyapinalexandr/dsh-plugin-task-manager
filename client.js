/** Task manager panel: sidebar entry plus the main-column process list. */

/*
 * Every client bundle of one combo is concatenated into a single classic
 * script, so each script's top-level `const`/`function` share one global
 * lexical scope with the other bundles. This wrapper keeps the panel
 * declarations out of that scope: without it, re-executing the bundle (an
 * HMR rebuild, a plugin reload, or the per-package fallback URL) throws
 * "Identifier 'NS' has already been declared" before
 * __ModuleLoader__.load runs, and the page reports the bundle as
 * "loaded without registering".
 */
;(() => {
const NS = 'taskManager'
const PANEL_ID = 'task-manager'
const ROUTE = 'task-manager/v1'

const en = {
  panel: 'Task manager',
  title: 'Task manager',
  subtitle: 'Programs on this computer',
  search: 'Search',
  searchPlaceholder: 'Name or PID',
  programs: 'Programs',
  all: 'All processes',
  launch: 'Launch',
  launchPlaceholder: 'Safari or /Applications/TextEdit.app',
  launchPlaceholderWin: 'Notepad or C:\\Windows\\notepad.exe',
  refresh: 'Refresh',
  quit: 'Quit',
  restart: 'Restart',
  force: 'Force quit',
  cancel: 'Cancel',
  confirmQuit: 'Quit {name} ({pid})? Unsaved work will be lost.',
  confirmRestart: 'Restart {name} ({pid})? The process stops and starts again.',
  confirmForce: 'Force quit {name} ({pid})? It will not be able to save.',
  empty: 'No running programs',
  emptySearch: 'No matches',
  loading: 'Loading\u2026',
  cpu: 'CPU',
  memory: 'Memory',
  pid: 'PID',
  name: 'Name',
  actions: 'Actions',
  sortBy: 'Sort by {name}',
  count: '{shown} of {total}',
  truncated: 'Showing the first {shown} of {total}. Narrow the search to see the rest.',
  errLaunchMissing: 'No application or path with that name was found.',
  protectedHost: 'DeepSeek Harness cannot be stopped from here',
  protectedSystem: 'System process, cannot be stopped',
  noRelaunch: 'No safe way to start this process again',
  errProtected: 'This process cannot be stopped',
  errMissing: 'That process has already exited',
  errChanged: 'That PID now belongs to another process. The list was refreshed.',
  errOwned: 'That process belongs to another user',
  errForbidden: 'Access denied',
  errInvalid: 'That request was not accepted',
  errFailed: 'The action failed',
}

const ru = {
  panel: '\u0414\u0438\u0441\u043f\u0435\u0442\u0447\u0435\u0440 \u0437\u0430\u0434\u0430\u0447',
  title: '\u0414\u0438\u0441\u043f\u0435\u0442\u0447\u0435\u0440 \u0437\u0430\u0434\u0430\u0447',
  subtitle: '\u041f\u0440\u043e\u0433\u0440\u0430\u043c\u043c\u044b \u043d\u0430 \u044d\u0442\u043e\u043c \u043a\u043e\u043c\u043f\u044c\u044e\u0442\u0435\u0440\u0435',
  search: '\u041f\u043e\u0438\u0441\u043a',
  searchPlaceholder: '\u0418\u043c\u044f \u0438\u043b\u0438 PID',
  programs: '\u041f\u0440\u043e\u0433\u0440\u0430\u043c\u043c\u044b',
  all: '\u0412\u0441\u0435 \u043f\u0440\u043e\u0446\u0435\u0441\u0441\u044b',
  launch: '\u0417\u0430\u043f\u0443\u0441\u0442\u0438\u0442\u044c',
  launchPlaceholder: 'Safari \u0438\u043b\u0438 /Applications/TextEdit.app',
  launchPlaceholderWin: 'notepad \u0438\u043b\u0438 C:\\Windows\\notepad.exe',
  refresh: '\u041e\u0431\u043d\u043e\u0432\u0438\u0442\u044c',
  quit: '\u0417\u0430\u0432\u0435\u0440\u0448\u0438\u0442\u044c',
  restart: '\u041f\u0435\u0440\u0435\u0437\u0430\u043f\u0443\u0441\u0442\u0438\u0442\u044c',
  force: '\u041f\u0440\u0438\u043d\u0443\u0434\u0438\u0442\u0435\u043b\u044c\u043d\u043e',
  cancel: '\u041e\u0442\u043c\u0435\u043d\u0430',
  confirmQuit: '\u0417\u0430\u0432\u0435\u0440\u0448\u0438\u0442\u044c {name} ({pid})? \u041d\u0435\u0441\u043e\u0445\u0440\u0430\u043d\u0451\u043d\u043d\u0430\u044f \u0440\u0430\u0431\u043e\u0442\u0430 \u043f\u0440\u043e\u043f\u0430\u0434\u0451\u0442.',
  confirmRestart: '\u041f\u0435\u0440\u0435\u0437\u0430\u043f\u0443\u0441\u0442\u0438\u0442\u044c {name} ({pid})? \u041f\u0440\u043e\u0446\u0435\u0441\u0441 \u0431\u0443\u0434\u0435\u0442 \u043e\u0441\u0442\u0430\u043d\u043e\u0432\u043b\u0435\u043d \u0438 \u0437\u0430\u043f\u0443\u0449\u0435\u043d \u0441\u043d\u043e\u0432\u0430.',
  confirmForce: '\u041f\u0440\u0438\u043d\u0443\u0434\u0438\u0442\u0435\u043b\u044c\u043d\u043e \u0437\u0430\u0432\u0435\u0440\u0448\u0438\u0442\u044c {name} ({pid})? \u041f\u0440\u043e\u0433\u0440\u0430\u043c\u043c\u0430 \u043d\u0435 \u0441\u043c\u043e\u0436\u0435\u0442 \u0441\u043e\u0445\u0440\u0430\u043d\u0438\u0442\u044c \u0440\u0430\u0431\u043e\u0442\u0443.',
  empty: '\u041d\u0435\u0442 \u0437\u0430\u043f\u0443\u0449\u0435\u043d\u043d\u044b\u0445 \u043f\u0440\u043e\u0433\u0440\u0430\u043c\u043c',
  emptySearch: '\u041d\u0438\u0447\u0435\u0433\u043e \u043d\u0435 \u043d\u0430\u0439\u0434\u0435\u043d\u043e',
  loading: '\u0417\u0430\u0433\u0440\u0443\u0437\u043a\u0430\u2026',
  cpu: '\u0426\u041f',
  memory: '\u041f\u0430\u043c\u044f\u0442\u044c',
  pid: 'PID',
  name: '\u0418\u043c\u044f',
  actions: '\u0414\u0435\u0439\u0441\u0442\u0432\u0438\u044f',
  sortBy: '\u0421\u043e\u0440\u0442\u0438\u0440\u043e\u0432\u0430\u0442\u044c \u043f\u043e \u0441\u0442\u043e\u043b\u0431\u0446\u0443 {name}',
  count: '{shown} \u0438\u0437 {total}',
  truncated: '\u041f\u043e\u043a\u0430\u0437\u0430\u043d\u044b \u043f\u0435\u0440\u0432\u044b\u0435 {shown} \u0438\u0437 {total}. \u0423\u0442\u043e\u0447\u043d\u0438\u0442\u0435 \u043f\u043e\u0438\u0441\u043a, \u0447\u0442\u043e\u0431\u044b \u0443\u0432\u0438\u0434\u0435\u0442\u044c \u043e\u0441\u0442\u0430\u043b\u044c\u043d\u044b\u0435.',
  errLaunchMissing: '\u041f\u0440\u043e\u0433\u0440\u0430\u043c\u043c\u0430 \u0438\u043b\u0438 \u043f\u0443\u0442\u044c \u043d\u0435 \u043d\u0430\u0439\u0434\u0435\u043d\u044b.',
  protectedHost: '\u042d\u0442\u043e \u043f\u0440\u043e\u0446\u0435\u0441\u0441 DeepSeek Harness, \u0435\u0433\u043e \u043d\u0435\u043b\u044c\u0437\u044f \u043e\u0441\u0442\u0430\u043d\u043e\u0432\u0438\u0442\u044c \u043e\u0442\u0441\u044e\u0434\u0430',
  protectedSystem: '\u0421\u0438\u0441\u0442\u0435\u043c\u043d\u044b\u0439 \u043f\u0440\u043e\u0446\u0435\u0441\u0441, \u0435\u0433\u043e \u043d\u0435\u043b\u044c\u0437\u044f \u043e\u0441\u0442\u0430\u043d\u043e\u0432\u0438\u0442\u044c',
  noRelaunch: '\u041d\u0435\u0442 \u0431\u0435\u0437\u043e\u043f\u0430\u0441\u043d\u043e\u0433\u043e \u0441\u043f\u043e\u0441\u043e\u0431\u0430 \u0437\u0430\u043f\u0443\u0441\u0442\u0438\u0442\u044c \u044d\u0442\u043e\u0442 \u043f\u0440\u043e\u0446\u0435\u0441\u0441 \u0441\u043d\u043e\u0432\u0430',
  errProtected: '\u042d\u0442\u043e\u0442 \u043f\u0440\u043e\u0446\u0435\u0441\u0441 \u043d\u0435\u043b\u044c\u0437\u044f \u043e\u0441\u0442\u0430\u043d\u043e\u0432\u0438\u0442\u044c',
  errMissing: '\u041f\u0440\u043e\u0446\u0435\u0441\u0441 \u0443\u0436\u0435 \u0437\u0430\u0432\u0435\u0440\u0448\u0438\u043b\u0441\u044f',
  errChanged: '\u041d\u0430 \u044d\u0442\u043e\u043c PID \u0443\u0436\u0435 \u0434\u0440\u0443\u0433\u043e\u0439 \u043f\u0440\u043e\u0446\u0435\u0441\u0441. \u0421\u043f\u0438\u0441\u043e\u043a \u043e\u0431\u043d\u043e\u0432\u043b\u0451\u043d.',
  errOwned: '\u041f\u0440\u043e\u0446\u0435\u0441\u0441 \u043f\u0440\u0438\u043d\u0430\u0434\u043b\u0435\u0436\u0438\u0442 \u0434\u0440\u0443\u0433\u043e\u043c\u0443 \u043f\u043e\u043b\u044c\u0437\u043e\u0432\u0430\u0442\u0435\u043b\u044e',
  errForbidden: '\u041d\u0435\u0442 \u0434\u043e\u0441\u0442\u0443\u043f\u0430',
  errInvalid: '\u0417\u0430\u043f\u0440\u043e\u0441 \u043d\u0435 \u043f\u0440\u0438\u043d\u044f\u0442',
  errFailed: '\u041d\u0435 \u0443\u0434\u0430\u043b\u043e\u0441\u044c \u0432\u044b\u043f\u043e\u043b\u043d\u0438\u0442\u044c \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u0435',
}

window.__ModuleLoader__.load({
  id: '@local/dsh-plugin-task-manager',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    function PanelIcon(props) {
      const size = props.size || 16
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 16 16',
        fill: 'currentColor',
        'aria-hidden': true,
      },
      h('rect', { x: 2, y: 3, width: 12, height: 1.6, rx: 0.8 }),
      h('rect', { x: 2, y: 7.2, width: 8, height: 1.6, rx: 0.8 }),
      h('rect', { x: 2, y: 11.4, width: 10, height: 1.6, rx: 0.8 }))
    }

    function ProcessIcon(props) {
      const [failed, setFailed] = React.useState(false)
      if (!props.hasIcon || failed) return glyph(h, props.app)
      return h('img', {
        className: 'dsh-tm-icon',
        alt: '',
        width: 16,
        height: 16,
        src: `${ROUTE}?icon=${props.pid}`,
        onError: () => setFailed(true),
      })
    }

    function Panel(props) {
      const t = props.t
      const [scope, setScope] = React.useState('programs')
      const [query, setQuery] = React.useState('')
      const [rows, setRows] = React.useState(null)
      const [total, setTotal] = React.useState(0)
      const [truncated, setTruncated] = React.useState(false)
      const [platform, setPlatform] = React.useState('')
      const [fetchedQuery, setFetchedQuery] = React.useState('')
      const [loadError, setLoadError] = React.useState('')
      const [actionError, setActionError] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const [pending, setPending] = React.useState(null)
      const [target, setTarget] = React.useState('')
      const [sort, setSort] = React.useState({ key: 'name', dir: 'asc' })
      const error = actionError || loadError
      const loadRef = React.useRef(async () => {})

      React.useEffect(() => {
        const handle = window.setTimeout(() => setFetchedQuery(query.trim()), 300)
        return () => window.clearTimeout(handle)
      }, [query])

      React.useEffect(() => {
        if (!pending) return undefined
        function onKey(event) {
          if (event.key === 'Escape') setPending(null)
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [pending])

      React.useEffect(() => {
        const controller = new AbortController()
        let timer = 0
        let disposed = false
        let generation = 0
        let inFlight = false

        async function load() {
          const mine = ++generation
          inFlight = true
          const params = new URLSearchParams({ scope })
          if (fetchedQuery) params.set('q', fetchedQuery)
          try {
            const response = await fetch(`${ROUTE}?${params}`, {
              signal: controller.signal,
              headers: { accept: 'application/json' },
            })
            const body = await response.json().catch(() => null)
            if (disposed || mine !== generation) return
            if (!body || body.ok !== true) throw body?.error || { code: 'failed' }
            const next = body.value.processes || []
            setRows(next)
            setTotal(typeof body.value.total === 'number' ? body.value.total : next.length)
            setPlatform(typeof body.value.platform === 'string' ? body.value.platform : '')
            setTruncated(Boolean(body.value.truncated))
            setLoadError('')
            setPending(current => {
              if (!current) return null
              const still = next.some(row => row.pid === current.pid && row.name === current.name)
              return still ? current : null
            })
          } catch (cause) {
            if (disposed || (cause && cause.name === 'AbortError')) return
            if (mine !== generation) return
            setLoadError(messageOf(t, cause))
          } finally {
            if (mine === generation) inFlight = false
          }
        }

        loadRef.current = () => (disposed ? Promise.resolve() : load())
        void load()
        timer = window.setInterval(() => {
          if (!inFlight) void load()
        }, 4000)
        return () => {
          disposed = true
          generation += 1
          controller.abort()
          window.clearInterval(timer)
        }
      }, [scope, fetchedQuery, t])

      const typed = query.trim().toLocaleLowerCase()
      const settled = query.trim() === fetchedQuery
      const visible = settled
        ? (rows || [])
        : (rows || []).filter(row => !typed
          || row.name.toLocaleLowerCase().includes(typed)
          || String(row.pid).includes(typed))
      const countTotal = settled ? total : visible.length
      const ordered = sortRows(visible, sort.key, sort.dir)

      function onSort(key) {
        setSort(current => current.key === key
          ? { key, dir: current.dir === 'asc' ? 'desc' : 'asc' }
          : { key, dir: key === 'name' ? 'asc' : 'desc' })
      }

      async function run(action) {
        setBusy(true)
        setActionError('')
        try {
          const response = await fetch(ROUTE, {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify(action),
          })
          const body = await response.json().catch(() => null)
          if (!body || body.ok !== true) throw body?.error || { code: 'failed' }
          setPending(null)
          if (action.action === 'launch') setTarget('')
          await loadRef.current()
        } catch (cause) {
          setActionError(messageOf(t, cause))
          await loadRef.current()
        } finally {
          setBusy(false)
        }
      }

      function onLaunch(event) {
        event.preventDefault()
        const value = target.trim()
        if (!value || busy) return
        void run({ action: 'launch', target: value })
      }

      return h('div', { className: 'dsh-tm' },
        h('style', null, CSS),
        h('header', { className: 'dsh-tm-head', 'data-window-drag': '' },
          h('div', null,
            h('h1', null, t('title')),
            h('p', { className: 'dsh-tm-sub' }, t('subtitle'))),
          h('div', { className: 'dsh-tm-tools' },
            h('label', { className: 'dsh-tm-search' },
              h('span', { className: 'dsh-tm-sr' }, t('search')),
              h('input', {
                value: query,
                placeholder: t('searchPlaceholder'),
                onChange: event => setQuery(event.target.value),
                spellCheck: false,
                autoComplete: 'off',
              })),
            h('div', { className: 'dsh-tm-scope', role: 'group' },
              scopeButton(h, t, scope, setScope, 'programs'),
              scopeButton(h, t, scope, setScope, 'all')),
            h('button', {
              type: 'button',
              className: 'dsh-tm-btn',
              onClick: () => { setActionError(''); void loadRef.current() },
              disabled: busy,
            }, t('refresh')))),
        h('form', { className: 'dsh-tm-launch', onSubmit: onLaunch },
          h('label', { className: 'dsh-tm-sr', htmlFor: 'dsh-tm-target' }, t('launch')),
          h('input', {
            id: 'dsh-tm-target',
            value: target,
            placeholder: platform === 'win32' ? t('launchPlaceholderWin') : t('launchPlaceholder'),
            onChange: event => setTarget(event.target.value),
            spellCheck: false,
            autoComplete: 'off',
          }),
          h('button', { type: 'submit', className: 'dsh-tm-btn dsh-tm-btn-primary', disabled: busy || !target.trim() }, t('launch'))),
        pending ? h('div', { className: 'dsh-tm-confirm', role: 'alertdialog', 'aria-live': 'polite' },
          h('p', null, confirmText(t, pending)),
          h('div', { className: 'dsh-tm-confirm-actions' },
            h('button', {
              type: 'button',
              className: 'dsh-tm-btn dsh-tm-btn-danger',
              disabled: busy,
              onClick: () => void run(pending.action === 'restart'
                ? { action: 'restart', pid: pending.pid, name: pending.name }
                : { action: 'quit', pid: pending.pid, name: pending.name, force: pending.force }),
            }, pending.action === 'restart' ? t('restart') : pending.force ? t('force') : t('quit')),
            pending.action === 'quit' && !pending.force ? h('button', {
              type: 'button',
              className: 'dsh-tm-btn',
              disabled: busy,
              onClick: () => setPending({ ...pending, force: true }),
            }, t('force')) : null,
            h('button', {
              type: 'button',
              className: 'dsh-tm-btn',
              autoFocus: true,
              disabled: busy,
              onClick: () => setPending(null),
            }, t('cancel')))) : null,
        error ? h('p', { className: 'dsh-tm-error', role: 'alert' }, error) : null,
        h('div', { className: 'dsh-tm-list', 'aria-busy': rows === null },
          rows === null
            ? (error ? null : h('p', { className: 'dsh-tm-empty' }, t('loading')))
            : visible.length === 0
              ? h('p', { className: 'dsh-tm-empty' }, query.trim() ? t('emptySearch') : t('empty'))
              : h('table', { className: 'dsh-tm-table' },
                h('caption', { className: 'dsh-tm-sr' }, t('title')),
                h('thead', null, h('tr', null,
                  sortHeader(h, t, sort, onSort, 'name'),
                  sortHeader(h, t, sort, onSort, 'pid'),
                  sortHeader(h, t, sort, onSort, 'cpu'),
                  sortHeader(h, t, sort, onSort, 'memory'),
                  h('th', { scope: 'col' }, t('actions')))),
                h('tbody', null, ordered.map(row => h('tr', { key: row.pid },
                  h('td', null,
                    h('div', { className: 'dsh-tm-title' },
                      h(ProcessIcon, { pid: row.pid, app: row.app, hasIcon: row.hasIcon }),
                      h('div', { className: 'dsh-tm-name-text' },
                        h('div', { className: 'dsh-tm-name', title: row.name }, row.name),
                        rowNote(t, row) ? h('div', { className: 'dsh-tm-sub' }, rowNote(t, row)) : null))),
                  h('td', { className: 'dsh-tm-num' }, String(row.pid)),
                  h('td', { className: 'dsh-tm-num' }, formatCpu(row.cpu)),
                  h('td', { className: 'dsh-tm-num' }, formatMemory(row.memoryBytes)),
                  h('td', null, h('div', { className: 'dsh-tm-actions' },
                    h('button', {
                      type: 'button',
                      className: 'dsh-tm-btn dsh-tm-btn-danger',
                      disabled: busy || !row.canQuit,
                      onClick: () => setPending({ action: 'quit', pid: row.pid, name: row.name, force: false }),
                    }, t('quit')),
                    h('button', {
                      type: 'button',
                      className: 'dsh-tm-btn',
                      disabled: busy || !row.canRestart,
                      onClick: () => setPending({ action: 'restart', pid: row.pid, name: row.name }),
                    }, t('restart')))))))),
        rows && rows.length ? h('p', { className: 'dsh-tm-count' }, t('count', { shown: ordered.length, total: countTotal })) : null,
        truncated && settled ? h('p', { className: 'dsh-tm-sub' }, t('truncated', { shown: rows.length, total })) : null))
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en, ru }), 'task-manager: locale')
        const t = ctx.locale.bind(NS)
        ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 20,
          label: () => t('panel'),
        }, PanelIcon)), 'task-manager: sidebar')
        ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
        }, function TaskManagerPanel() {
          const [, redraw] = React.useState(0)
          React.useEffect(() => ctx.locale.subscribe(() => redraw(value => value + 1)), [])
          return h(Panel, { t, locale: ctx.locale })
        })), 'task-manager: panel')
      },
    }
  },
})

function scopeButton(h, t, scope, setScope, id) {
  const selected = scope === id
  return h('button', {
    type: 'button',
    className: selected ? 'dsh-tm-btn dsh-tm-btn-selected' : 'dsh-tm-btn',
    'aria-pressed': selected,
    onClick: () => setScope(id),
  }, t(id === 'programs' ? 'programs' : 'all'))
}

function glyph(h, app) {
  return h('svg', {
    className: 'dsh-tm-glyph',
    viewBox: '0 0 16 16',
    width: 16,
    height: 16,
    'aria-hidden': true,
  }, app
    ? h('path', { fill: 'currentColor', d: 'M3 2.5h10a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 13 13.5H3A1.5 1.5 0 0 1 1.5 12V4A1.5 1.5 0 0 1 3 2.5zm1 2a.8.8 0 1 0 0 1.6.8.8 0 0 0 0-1.6z' })
    : h('path', { fill: 'currentColor', d: 'M3 3h10v1.4H3zm0 4.3h7v1.4H3zm0 4.3h10v1.4H3z' }))
}

function sortHeader(h, t, sort, onSort, key) {
  const active = sort.key === key
  const ascending = sort.dir !== 'desc'
  return h('th', {
    scope: 'col',
    'aria-sort': active ? (ascending ? 'ascending' : 'descending') : 'none',
  }, h('button', {
    type: 'button',
    className: 'dsh-tm-sort',
    onClick: () => onSort(key),
    'aria-label': t('sortBy', { name: t(key) }),
  },
  t(key),
  h('svg', {
    className: active ? 'dsh-tm-sort-mark' : 'dsh-tm-sort-mark dsh-tm-sort-idle',
    viewBox: '0 0 10 10',
    width: 10,
    height: 10,
    'aria-hidden': true,
  }, h('path', {
    d: active && !ascending ? 'M2 3.2h6L5 7.2z' : 'M2 6.8h6L5 2.8z',
    fill: 'currentColor',
  }))))
}

function sortRows(rows, key, direction) {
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

function numberOrder(a, b, dir) {
  const aMissing = typeof a !== 'number' || !Number.isFinite(a)
  const bMissing = typeof b !== 'number' || !Number.isFinite(b)
  if (aMissing || bMissing) {
    if (aMissing && bMissing) return 0
    return aMissing ? 1 : -1
  }
  return (a - b) * dir
}

function rowNote(t, row) {
  if (row.reason === 'host') return t('protectedHost')
  if (row.reason === 'system' || row.protected) return t('protectedSystem')
  if (!row.canRestart) return t('noRelaunch')
  return ''
}

function confirmText(t, pending) {
  const values = { name: pending.name, pid: pending.pid }
  if (pending.action === 'restart') return t('confirmRestart', values)
  if (pending.force) return t('confirmForce', values)
  return t('confirmQuit', values)
}

function messageOf(t, cause) {
  const code = cause && cause.code
  if (code === 'protected') return t('errProtected')
  if (code === 'not-found') return t('errMissing')
  if (code === 'launch-missing') return t('errLaunchMissing')
  if (code === 'changed') return t('errChanged')
  if (code === 'not-owned') return t('errOwned')
  if (code === 'forbidden') return t('errForbidden')
  if (code === 'invalid') return t('errInvalid')
  return t('errFailed')
}

function formatCpu(cpu) {
  return typeof cpu === 'number' && Number.isFinite(cpu) ? `${cpu.toFixed(1)}%` : '\u2014'
}

function formatMemory(bytes) {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return '\u2014'
  const mb = bytes / (1024 * 1024)
  if (mb < 1024) return `${mb.toFixed(mb < 10 ? 1 : 0)} MB`
  return `${(mb / 1024).toFixed(1)} GB`
}

const CSS = `
.dsh-tm {
  box-sizing: border-box;
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 0 24px 20px;
  padding-left: calc(var(--dsh-frame-leading-clearance, 0px) + 24px);
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 20px;
}
.dsh-tm * { box-sizing: border-box; }
.dsh-tm-head { padding-top: 28px; }
[data-platform='darwin'] .dsh-tm-head {
  padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px));
}
.dsh-tm h1 { margin: 0; font-size: 20px; font-weight: 500; line-height: 28px; }
.dsh-tm p { margin: 0; }
.dsh-tm-sub { color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 20px; }
.dsh-tm-head, .dsh-tm-tools, .dsh-tm-launch, .dsh-tm-confirm, .dsh-tm-actions, .dsh-tm-scope {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.dsh-tm-head { justify-content: space-between; align-items: flex-end; }
.dsh-tm-search { flex: 1 1 180px; min-width: 160px; }
.dsh-tm input {
  width: 100%;
  height: 32px;
  font: inherit;
  color: inherit;
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md, 12px);
  padding: 0 12px;
}
.dsh-tm-launch input { flex: 1 1 220px; }
.dsh-tm-btn {
  height: 32px;
  padding: 0 12px;
  font: inherit;
  font-size: 13px;
  line-height: 20px;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-layer-1);
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md, 12px);
  cursor: pointer;
}
.dsh-tm-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }
.dsh-tm-btn:disabled { opacity: 0.45; cursor: default; }
.dsh-tm-btn-primary { color: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); }
.dsh-tm-btn-selected { background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-brand-primary); }
.dsh-tm-btn-danger { color: var(--dsw-alias-state-error-primary); }
.dsh-tm-btn:focus-visible, .dsh-tm input:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
.dsh-tm-confirm {
  justify-content: space-between;
  padding: 10px 12px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md, 12px);
  background: var(--dsw-alias-bg-layer-1);
}
.dsh-tm-error { color: var(--dsw-alias-state-error-primary); }
.dsh-tm-list { flex: 1 1 auto; min-height: 0; overflow: auto; }
.dsh-tm-empty, .dsh-tm-count { color: var(--dsw-alias-label-secondary); }
.dsh-tm-table { width: 100%; border-collapse: collapse; }
.dsh-tm-table th {
  text-align: left;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
  position: sticky;
  top: 0;
  background: var(--dsw-alias-bg-base);
}
.dsh-tm-table th, .dsh-tm-table td {
  padding: 8px 10px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  vertical-align: middle;
}
.dsh-tm-table tbody tr:hover td { background: var(--dsw-alias-bg-layer-2); }
.dsh-tm-title { display: flex; align-items: center; gap: 8px; min-width: 0; }
.dsh-tm-name-text { min-width: 0; }
.dsh-tm-icon, .dsh-tm-glyph { width: 16px; height: 16px; flex: none; display: block; }
.dsh-tm-glyph { color: var(--dsw-alias-label-secondary); }
.dsh-tm-sort {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  font-weight: 500;
  cursor: pointer;
}
.dsh-tm-sort:hover { color: var(--dsw-alias-label-primary); }
.dsh-tm-sort:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
.dsh-tm-sort-mark { display: block; }
.dsh-tm-sort-idle { opacity: 0.35; }
.dsh-tm-name { max-width: 360px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-tm-num { font-variant-numeric: tabular-nums; white-space: nowrap; }
.dsh-tm-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
`
})()
