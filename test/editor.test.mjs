import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const { outputFiles: [bundle] } = await build({
  entryPoints: [fileURLToPath(new URL('../src/editor.jsx', import.meta.url))],
  bundle: true, write: false, platform: 'node', format: 'esm', jsx: 'automatic', logLevel: 'silent',
})
const { caretTarget } = await import(`data:text/javascript;base64,${Buffer.from(bundle.contents).toString('base64')}`)

test('a selection carries the text it was made in and ends when that text changes', () => {
  const text = 'red secret tail'
  const caret = { field: 'main', start: 4, end: 10, value: text }
  assert.deepEqual(caretTarget(caret, 'main', text), { kind: 'selection', start: 4, end: 10, text: 'secret', value: text, blocked: false })
  assert.equal(caretTarget(caret, 'main', `green ${text}`), null)
  assert.equal(caretTarget(caret, 'uc', text), null)
})

test('a selection that touches a placeholder cannot be masked, and a caret beside one reveals it', () => {
  const text = 'a ⟪屏蔽1⟫ b'
  assert.equal(caretTarget({ field: 'main', start: 0, end: 4, value: text }, 'main', text).blocked, true)
  assert.deepEqual(caretTarget({ field: 'main', start: 7, end: 7, value: text }, 'main', text), { kind: 'token', token: '⟪屏蔽1⟫', start: 2, end: 7 })
})
