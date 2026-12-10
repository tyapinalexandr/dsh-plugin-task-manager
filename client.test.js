import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'

const SOURCE = await readFile(new URL('./client.js', import.meta.url), 'utf8')

/**
 * Run classic scripts in one realm and record registration attempts, mirroring
 * the module system's refusal to hold two factories for one id at once.
 */
function realm() {
  const registered = []
  const factories = new Set()
  const context = vm.createContext({
    window: {
      __ModuleLoader__: {
        load(entry) {
          registered.push(entry.id)
          if (factories.has(entry.id)) {
            throw new Error(`client-modules: duplicate factory registration for "${entry.id}"`)
          }
          factories.add(entry.id)
        },
      },
    },
  })
  return { registered, factories, run: script => vm.runInContext(script, context) }
}

test('one execution registers the package name', () => {
  const { registered, run } = realm()
  run(SOURCE)
  assert.deepEqual(registered, ['@local/dsh-plugin-task-manager'])
})

// The host concatenates every bundle of a phase into one classic script, so two
// copies of this file share a single global lexical scope. A second copy arrives
// when the module is rebuilt and then reached again through its one-resource URL.
// Top-level `const` in that scope throws "Identifier has already been declared",
// which aborts the whole combo and leaves every sibling bundle unregistered.
// Without the wrapper the second run dies in the parser; with it the script runs
// to __ModuleLoader__.load, where the module system itself decides about the
// duplicate.
test('a second execution in one realm reaches registration instead of a parse error', () => {
  const { registered, run } = realm()
  run(SOURCE)
  assert.throws(() => run(SOURCE), /duplicate factory registration/u)
  assert.deepEqual(registered, [
    '@local/dsh-plugin-task-manager',
    '@local/dsh-plugin-task-manager',
  ])
})

test('a copy following foreign top-level bindings still registers', () => {
  const { registered, factories, run } = realm()
  factories.add('@local/dsh-plugin-other')
  run('const NS = "other-plugin"\nlet CSS = ""\n')
  run(SOURCE)
  assert.deepEqual(registered, ['@local/dsh-plugin-task-manager'])
})
