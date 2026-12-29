import test from 'node:test'
import assert from 'node:assert/strict'
import { DeskStore, HISTORY } from '../src/desk.js'
import { historyDomain } from '../src/host.js'
import { createDeskTools } from '../src/tools.js'

function setup(overrides = {}) {
  const records = new Map(), histories = new Map()
  let clock = 1_000_000
  const store = new DeskStore({
    persistence: {
      read: id => records.get(id), write: (id, value) => records.set(id, structuredClone(value)),
      readHistory: id => histories.get(id), writeHistory: (id, value) => histories.set(id, structuredClone(value)),
      ...overrides,
    },
    now: () => clock,
  })
  const tools = createDeskTools(store)
  const run = (name, args = {}) => tools.find(t => t.name === name).execute(args, { agent: { session: { id: 's' } } })
  return { store, run, records, histories, tick(ms) { clock += ms } }
}

test('masked spans reach the model only as placeholders and must survive its rewrites', async () => {
  const { store, run } = setup()
  let s = await store.mutate('s', 0, { type: 'add_character', character: { prompt: 'girl, kuzaki yoruko, blue jacket' } })
  const field = `character:${s.characters[0].id}:prompt`
  s = await store.mutate('s', s.revision, { type: 'mask_span', field, text: 'girl, ⟪屏蔽1⟫, blue jacket', token: '⟪屏蔽1⟫', secret: 'kuzaki yoruko' })
  const view = await run('desk_read')
  assert.equal(view.characters[0].prompt, 'girl, ⟪屏蔽1⟫, blue jacket')
  assert.doesNotMatch(JSON.stringify(view), /kuzaki|secrets/)
  await assert.rejects(run('desk_set_character', { expected_revision: s.revision, n: 1, prompt: 'girl, red coat' }), { code: 'masked', message: /⟪屏蔽1⟫/ })
  await assert.rejects(run('desk_set_character', { expected_revision: s.revision, n: 1, prompt: 'girl, ⟪屏蔽1⟫, ⟪屏蔽9⟫' }), { code: 'masked' })
  await assert.rejects(run('desk_remove_character', { expected_revision: s.revision, n: 1 }), { code: 'masked' })
  const written = await run('desk_set_character', { expected_revision: s.revision, n: 1, prompt: '⟪屏蔽1⟫, girl, red coat' })
  assert.equal(written.characters[0].prompt, '⟪屏蔽1⟫, girl, red coat')
  assert.equal((await store.read('s')).secrets['⟪屏蔽1⟫'], 'kuzaki yoruko')
  s = await store.mutate('s', written.revision, { type: 'unmask', token: '⟪屏蔽1⟫' })
  assert.equal(s.characters[0].prompt, 'kuzaki yoruko, girl, red coat')
  assert.equal(s.secrets, undefined)
})

test('whole fields and characters the user masked can be neither read nor written by the model', async () => {
  const { store, run } = setup()
  let s = await store.mutate('s', 0, { type: 'set_main', text: 'secret scene, 2girls' })
  s = await store.mutate('s', s.revision, { type: 'set_mask', field: 'main', masked: true })
  s = await store.mutate('s', s.revision, { type: 'add_character', character: { name: 'Yoruko', prompt: 'kuzaki yoruko', masked: true } })
  const view = await run('desk_read')
  assert.deepEqual(view.masked, { main: true })
  assert.match(view.main, /^⟪整栏已屏蔽，约 20 字⟫$/)
  assert.equal(view.characters[0].masked, true)
  assert.doesNotMatch(JSON.stringify(view), /secret scene|kuzaki|Yoruko/)
  await assert.rejects(run('desk_set_main', { expected_revision: s.revision, text: 'other' }), { code: 'masked' })
  await assert.rejects(run('desk_set_character', { expected_revision: s.revision, n: 1, prompt: 'x' }), { code: 'masked' })
  const moved = await run('desk_set_character', { expected_revision: s.revision, n: 2, prompt: 'boy' })
  assert.equal(moved.characters.length, 2)
  await assert.rejects(run('desk_set_uc', { expected_revision: 0, text: 'x' }), error => !/secret scene/.test(JSON.stringify(error.current)))
})

test('S-002 model writes cannot move or revive masked spans in another field', async () => {
  const { store, run } = setup()
  let s = await store.mutate('s', 0, { type: 'set_main', text: 'private fixture' })
  s = await store.mutate('s', s.revision, { type: 'mask_span', field: 'main', text: '⟪屏蔽1⟫', token: '⟪屏蔽1⟫', secret: 'private fixture' })
  s = await store.mutate('s', s.revision, { type: 'add_character', character: { prompt: 'visible' } })
  for (const [name, args] of [
    ['desk_set_uc', { text: '⟪屏蔽1⟫' }],
    ['desk_set_character', { n: 1, prompt: '⟪屏蔽1⟫' }],
    ['desk_set_character', { n: 1, prompt: 'visible', uc: '⟪屏蔽1⟫' }],
    ['desk_set_character', { n: 2, prompt: '⟪屏蔽1⟫' }],
  ]) {
    await assert.rejects(run(name, { expected_revision: s.revision, ...args }), { code: 'masked' })
    assert.deepEqual(await store.read('s'), s)
  }
  s = await store.mutate('s', s.revision, { type: 'set_main', text: 'removed by user' })
  await assert.rejects(run('desk_set_main', { expected_revision: s.revision, text: '⟪屏蔽1⟫' }), { code: 'masked' })
  assert.deepEqual(await store.read('s'), s)
})

test('history records who wrote, merges bursts, keeps an earlier baseline and restores as a new step', async () => {
  const { store, run, tick } = setup()
  let s = await store.mutate('s', 0, { type: 'set_main', text: 'mine' })
  tick(1000)
  s = await store.mutate('s', s.revision, { type: 'set_main', text: 'mine, edited' })
  tick(1000)
  await run('desk_set_main', { expected_revision: s.revision, text: 'model one' })
  tick(1000)
  s = await run('desk_set_character', { expected_revision: s.revision + 1, n: 1, prompt: 'girl' })
  let history = await store.history('s')
  assert.deepEqual(history.steps.map(step => [step.source, step.parts]), [['user', ['主提示词']], ['model', ['主提示词', '添加 Character 1']]])
  assert.equal(history.steps.at(-1).revision, s.revision)
  assert.equal(history.steps[0].state, undefined)
  const old = await store.version('s', history.steps[0].revision)
  assert.equal(old.main, 'mine, edited')
  assert.deepEqual(old.characters, [])
  const restored = await store.mutate('s', s.revision, { type: 'restore', revision: history.steps[0].revision })
  assert.equal(restored.main, 'mine, edited')
  assert.equal(restored.characters.length, 0)
  assert.equal(restored.revision, s.revision + 1)
  history = await store.history('s')
  assert.deepEqual(history.steps.at(-1).parts, ['恢复较早版本'])
  assert.equal(history.steps.length, 3)
})

test('drafts written before history existed get one baseline step; history stays bounded', async () => {
  const { store, records, tick } = setup()
  records.set('s', { schemaVersion: 1, sessionId: 's', revision: 7, main: 'old', uc: '', characters: [] })
  let s = await store.read('s')
  for (let i = 0; i < HISTORY.steps + 5; i++) {
    tick(HISTORY.mergeMs.user + 1)
    s = await store.mutate('s', s.revision, { type: 'set_uc', text: `uc ${i}` })
  }
  const { steps } = await store.history('s')
  assert.equal(steps.length, HISTORY.steps)
  assert.equal(steps.at(-1).revision, s.revision)
  const fresh = setup()
  fresh.records.set('s', { schemaVersion: 1, sessionId: 's', revision: 7, main: 'old', uc: '', characters: [] })
  await fresh.store.mutate('s', 7, { type: 'set_main', text: 'new' })
  const first = (await fresh.store.history('s')).steps[0]
  assert.deepEqual([first.source, first.revision, first.at], ['earlier', 7, null])
  assert.equal((await fresh.store.version('s', 7)).main, 'old')
})

test('the editor cannot use the internal replace operation and restore of an unknown step fails cleanly', async () => {
  const { store } = setup()
  await assert.rejects(store.mutate('s', 0, { type: 'replace', state: { main: 'x', uc: '', characters: [] } }), { code: 'invalid_input' })
  await assert.rejects(store.mutate('s', 0, { type: 'restore', revision: 99 }), { code: 'not_found' })
  await assert.rejects(store.mutate('s', 0, { type: 'mask_span', field: 'main', text: 'no token', token: '⟪屏蔽1⟫', secret: 'x' }), { code: 'invalid_input' })
})

test('old history keeps exactly the same steps as full JSON sizing at the byte limit and after multiple evictions', async () => {
  const { store, records, histories } = setup()
  const at = 1_000_000
  const expected = { sessionId: 's', steps: Array.from({ length: HISTORY.steps }, (_, i) => ({
    revision: i + 1, at, source: 'user', parts: ['UC'], state: { main: '画'.repeat(23000), uc: '', characters: [] },
  })) }
  const { steps } = expected
  const size = () => Buffer.byteLength(JSON.stringify(expected))
  const exact = '😀\n"'
  steps.at(-1).state.uc = exact
  const padding = HISTORY.bytes - size()
  steps[0].state.uc = 'x'.repeat(Math.floor(padding / 2))
  steps[1].state.uc = 'x'.repeat(Math.ceil(padding / 2))
  assert.equal(size(), HISTORY.bytes)
  steps.at(-1).state.uc = ''
  let revision = HISTORY.steps
  records.set('s', { schemaVersion: 1, sessionId: 's', revision, ...steps.at(-1).state })
  histories.set('s', structuredClone(expected))

  async function check(operation, source, parts, merge = false) {
    const { main, uc, characters } = await store.mutate('s', revision, operation, { source })
    if (merge) steps.pop()
    const restored = operation.type === 'restore' ? { restored: true } : {}
    steps.push({ revision: ++revision, at, source, parts, ...restored, state: { main, uc, characters } })
    const count = steps.length
    while (steps.length > 1 && (steps.length > HISTORY.steps || size() > HISTORY.bytes)) steps.shift()
    const history = await store.history('s')
    assert.deepEqual(history.steps.map(s => s.revision), steps.map(s => s.revision))
    assert.deepEqual(histories.get('s'), expected)
    historyDomain.tables.sessions.valueSchema.parse(histories.get('s'))
    return count - steps.length
  }
  assert.equal(await check({ type: 'set_uc', text: exact }, 'user', ['UC'], true), 0)
  assert.equal(await check({ type: 'set_uc', text: exact + 'x' }, 'user', ['UC'], true), 1)
  const character = { id: 'a', name: 'A', prompt: '\0'.repeat(32768), uc: '景'.repeat(32768) }
  assert.ok(await check({ type: 'add_character', character }, 'model', ['添加 A']) > 1)
  await check({ type: 'restore', revision: 50 }, 'model', ['恢复较早版本'])
})

test('slow history writes preserve save times and order without blocking drafts or other sessions', async t => {
  const gate = Promise.withResolvers()
  t.after(() => gate.resolve())
  const writes = [], saved = [], finished = []
  const { store, tick, histories } = setup({
    async writeHistory(id, value) {
      writes.push([id, value.steps.at(-1).revision])
      if (id === 's') await gate.promise
      histories.set(id, value)
    },
  })
  const save = revision => store.mutate('s', revision, { type: 'set_main', text: String(revision + 1) })
    .then(s => saved.push(s.revision))
  const first = save(0)
  await new Promise(setImmediate)
  assert.deepEqual(saved, [1])
  await first
  tick(HISTORY.mergeMs.user)
  await save(1)
  tick(1)
  await save(2)
  await assert.rejects(save(1), error => error.code === 'conflict' && error.current.revision === 3)
  await store.mutate('other', 0, { type: 'set_main', text: 'other' })
  assert.equal((await store.history('other')).steps.length, 1)
  assert.deepEqual(writes, [['s', 1], ['other', 1]])

  const pending = [
    store.history('s'), store.version('s', 3), store.mutate('s', 3, { type: 'restore', revision: 1 }),
  ].map(promise => promise.finally(() => finished.push(true)))
  await new Promise(setImmediate)
  assert.equal(finished.length, 0)
  assert.equal((await store.read('s')).revision, 3)
  gate.resolve()
  const [history, version, restored] = await Promise.all(pending)
  assert.deepEqual(history.steps.map(s => [s.revision, s.at]), [[1, 1_000_000], [3, 1_000_000 + HISTORY.mergeMs.user + 1]])
  assert.equal(version.main, '3')
  assert.equal(restored.main, '1')
  await store.close()
  assert.deepEqual(writes, [['s', 1], ['other', 1], ['s', 2], ['s', 3], ['s', 4]])
  assert.equal(histories.get('s').steps.at(-1).restored, true)
})

test('close drains history queued by an in-flight draft before the store is reopened', async () => {
  const draft = Promise.withResolvers(), history = Promise.withResolvers()
  const { store, records, histories } = setup({
    async write(id, value) { await draft.promise; records.set(id, value) },
    async writeHistory(id, value) { await history.promise; histories.set(id, value) },
  })
  const saving = store.mutate('s', 0, { type: 'set_main', text: 'last edit' })
  await new Promise(setImmediate)
  let closed = false
  const closing = store.close().then(() => { closed = true })
  draft.resolve()
  await new Promise(setImmediate)
  assert.equal(closed, false)
  history.resolve()
  await Promise.all([saving, closing])
  const reopened = new DeskStore({ persistence: { read: id => records.get(id), readHistory: id => histories.get(id) } })
  assert.equal((await reopened.history('s')).revision, 1)
  assert.equal((await reopened.version('s', 1)).main, 'last edit')
  await reopened.close()
})

test('a failed history write leaves the draft saved and the next write reloads durable steps', async () => {
  let reads = 0
  const { store, histories } = setup({
    readHistory(id) { reads++; return histories.get(id) },
    async writeHistory(id, value) {
      if (value.steps.at(-1).revision === 2) throw new Error('history unavailable')
      histories.set(id, value)
    },
  })
  await store.mutate('s', 0, { type: 'set_main', text: 'first' })
  await store.mutate('s', 1, { type: 'set_uc', text: 'second' }, { source: 'model' })
  await store.mutate('s', 2, { type: 'set_main', text: 'third' }, { source: 'model' })
  assert.deepEqual((await store.history('s')).steps.map(s => s.revision), [1, 3])
  assert.equal((await store.version('s', 3)).uc, 'second')
  assert.equal(reads, 2)
})

test('a draft saved while stored history loads is in the list that was already requested', async t => {
  const loading = Promise.withResolvers(), written = Promise.withResolvers()
  const state = { main: 'old', uc: '', characters: [] }
  let stored = { sessionId: 'x', steps: [{ revision: 1, at: 1000, source: 'model', parts: ['主提示词'], state }] }
  const store = new DeskStore({ persistence: {
    read: () => ({ schemaVersion: 1, sessionId: 'x', revision: 1, ...state }), write: () => { written.resolve() },
    readHistory: async () => { await loading.promise; return stored }, writeHistory: (id, value) => { stored = value },
  } })
  t.after(() => store.close())
  const listing = store.history('x')
  await new Promise(setImmediate)
  const saving = store.mutate('x', 1, { type: 'set_uc', text: 'new' })
  await written.promise
  await new Promise(setImmediate)
  loading.resolve()
  const list = await listing
  await saving
  assert.deepEqual([list.revision, list.steps.map(step => step.revision)], [2, [1, 2]])
})
