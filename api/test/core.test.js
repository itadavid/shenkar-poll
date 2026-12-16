import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { QUESTION_MS, handle } from '../src/core.js'
import { createMemoryStore } from '../src/stores.js'

const { questions } = JSON.parse(readFileSync(new URL('../src/questions.json', import.meta.url), 'utf8'))
const KEY = 'secret'

function setup() {
  const store = createMemoryStore()
  let t = 1_000_000
  const call = (method, path, { query, body } = {}) =>
    handle({ store, questions, adminKey: KEY, method, path, query, body, now: t })
  const state = async (cid, hb = true, admin = false) =>
    (await call('GET', '/state', { query: { cid, hb: hb ? '1' : '0', ...(admin ? { key: KEY } : {}) } })).body
  const host = (action = 'next', from) => call('POST', '/host', { body: { key: KEY, action, from } })
  const answer = (cid, s, o, qid = questions[s.index].id, extra = {}) =>
    call('POST', '/answer', { body: { clientId: cid, session: s.session, qid, o, ...extra } })
  return { call, state, host, answer, advance: (ms) => (t += ms) }
}

test('parses all questions', () => {
  assert.equal(questions.length, 11)
})

test('host-only actions require the admin key', async () => {
  const { call } = setup()
  assert.equal((await call('POST', '/host', { body: { action: 'next' } })).status, 403)
})

test('lobby counts connected players, host starts question 0 with a 30s timer', async () => {
  const { state, host } = setup()
  await state('player-aaaa')
  const lobby = await state('player-bbbb')
  assert.equal(lobby.phase, 'lobby')
  assert.equal(lobby.players, 2)
  await host()
  const s = await state('player-aaaa')
  assert.equal(s.phase, 'question')
  assert.equal(s.index, 0)
  assert.equal(s.endsAt - s.startedAt, QUESTION_MS)
})

test('question ends early once every eligible player answered; results aggregate counts and texts', async () => {
  const { state, host, answer, advance } = setup()
  await state('player-aaaa')
  await state('player-bbbb')
  await host()
  advance(2000)
  const s = await state('player-aaaa')
  const otherIdx = questions[0].options.findIndex((o) => o.other)
  assert.equal((await answer('player-aaaa', s, 0)).status, 201)
  assert.equal((await answer('player-aaaa', s, 1)).body.duplicate, true)
  assert.equal((await state('player-bbbb')).phase, 'question')
  await answer('player-bbbb', s, otherIdx, undefined, { t: ' final_v3 ' })
  advance(2000)
  const r = await state('player-aaaa')
  assert.equal(r.phase, 'results')
  assert.equal(r.results.counts[0], 1)
  assert.equal(r.results.counts[otherIdx], 1)
  assert.equal(r.texts, undefined)
  assert.deepEqual((await state('player-aaaa', false, true)).texts, ['final_v3'])
  assert.equal((await answer('player-aaaa', s, 0)).status, 409)
})

test('late joiners do not hold up early end; timeout ends the question; stale host click ignored', async () => {
  const { state, host, answer, advance } = setup()
  await state('player-aaaa')
  await host()
  advance(2000)
  await state('late-player-1')
  const s = await state('player-aaaa')
  assert.equal(s.eligible, 1)
  await answer('player-aaaa', s, 2)
  advance(2000)
  assert.equal((await state('player-aaaa')).phase, 'results')

  await host('next', { phase: 'results', index: 0 })
  await host('next', { phase: 'results', index: 0 })
  const q2 = await state('player-aaaa')
  assert.equal(q2.phase, 'question')
  assert.equal(q2.index, 1)
  advance(QUESTION_MS + 1)
  assert.equal((await state('player-aaaa')).phase, 'results')
})

test('plays through to final with a full history, then reset starts a new session', async () => {
  const { state, host, answer, advance } = setup()
  await state('player-aaaa')
  await host()
  for (let i = 0; i < questions.length; i++) {
    const s = await state('player-aaaa')
    assert.equal(s.index, i)
    await answer('player-aaaa', s, 0)
    advance(2000)
    await state('player-aaaa')
    await host()
  }
  const f = await state('player-aaaa')
  assert.equal(f.phase, 'final')
  assert.equal(Object.keys(f.history).length, questions.length)
  await host('reset')
  const fresh = await state('player-aaaa')
  assert.equal(fresh.phase, 'lobby')
  assert.notEqual(fresh.session, f.session)
})

test('rejects invalid or out-of-phase answers', async () => {
  const { state, host, answer } = setup()
  await state('player-aaaa')
  await host()
  const s = await state('player-aaaa')
  assert.equal((await answer('player-aaaa', s, 99)).status, 400)
  assert.equal((await answer('x', s, 0)).status, 400)
  assert.equal((await answer('player-aaaa', s, 0, 'q2')).status, 409)
})
