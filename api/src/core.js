// Storage-agnostic live-poll logic shared by the Azure Functions and the local dev server.
//
// Session state machine: lobby -> question(i) -> results(i) -> question(i+1) ... -> final.
// The host drives transitions; a question also ends by itself when its timer runs out
// or when every connected (eligible) player has answered.
import { randomUUID } from 'node:crypto'

export const QUESTION_MS = 30_000
const ACTIVE_MS = 12_000 // a player counts as connected if it sent a heartbeat this recently
const GRACE_MS = 1_500
const MAX_TEXT = 120
const CLIENT_ID_RE = /^[A-Za-z0-9_-]{8,64}$/

const caches = new WeakMap()

const newSession = () => ({
  sessionId: randomUUID(),
  phase: 'lobby',
  index: -1,
  startedAt: null,
  endsAt: null,
  history: {},
})

export const isAdmin = (provided, expected) =>
  Boolean(expected) && typeof provided === 'string' && provided === expected

async function loadState(store) {
  for (let i = 0; i < 5; i++) {
    const cur = await store.getState()
    if (cur) return cur
    await store.saveState(newSession(), null)
  }
  throw new Error('could not initialise session state')
}

// Optimistic read-modify-write: fn returns the next state, or null for "no change".
async function mutate(store, fn) {
  for (let i = 0; i < 5; i++) {
    const { state, etag } = await loadState(store)
    const next = await fn(state)
    if (!next) return state
    if (await store.saveState(next, etag)) return next
  }
  return (await loadState(store)).state
}

async function getStats(store, questions, state, now, ttl) {
  const cache = caches.get(store) ?? new Map()
  caches.set(store, cache)
  const key = `${state.sessionId}:${state.phase}:${state.index}`
  const hit = cache.get(key)
  if (hit && now - hit.at < ttl) return hit

  const players = await store.listPlayers(state.sessionId)
  const connected = players.filter((p) => now - p.lastSeen <= ACTIVE_MS)
  const stats = { at: now, players: connected.length, eligible: 0, answered: 0 }
  if (state.phase === 'question') {
    const eligible = new Set(
      connected.filter((p) => p.firstSeen <= state.startedAt + GRACE_MS).map((p) => p.clientId),
    )
    const answers = await store.listAnswers(state.sessionId, questions[state.index].id)
    stats.eligible = eligible.size
    stats.answered = answers.filter((a) => eligible.has(a.clientId)).length
  }
  cache.set(key, stats)
  return stats
}

const startQuestion = (state, index, now) => ({
  ...state,
  phase: 'question',
  index,
  startedAt: now,
  endsAt: now + QUESTION_MS,
})

async function toResults(store, questions, state) {
  const q = questions[state.index]
  const answers = await store.listAnswers(state.sessionId, q.id)
  const counts = q.options.map(() => 0)
  for (const a of answers) if (counts[a.o] !== undefined) counts[a.o]++
  return {
    ...state,
    phase: 'results',
    endsAt: null,
    history: { ...state.history, [q.id]: { counts, answered: answers.length } },
  }
}

async function tick(store, questions, now, ttl) {
  return mutate(store, async (state) => {
    if (state.phase !== 'question') return null
    if (now >= state.endsAt) return toResults(store, questions, state)
    const s = await getStats(store, questions, state, now, ttl)
    if (s.eligible > 0 && s.answered >= s.eligible) return toResults(store, questions, state)
    return null
  })
}

export async function getLiveState(store, questions, { clientId, heartbeat, admin = false, now = Date.now(), statsTtlMs = 1200 }) {
  const state = await tick(store, questions, now, statsTtlMs)
  if (clientId && heartbeat && CLIENT_ID_RE.test(clientId)) {
    await store.touchPlayer(state.sessionId, clientId, now)
    caches.get(store)?.delete(`${state.sessionId}:${state.phase}:${state.index}`)
  }
  const stats = await getStats(store, questions, state, now, statsTtlMs)
  const q = questions[state.index]
  const out = {
    now,
    admin,
    session: state.sessionId,
    phase: state.phase,
    index: state.index,
    startedAt: state.startedAt,
    endsAt: state.endsAt,
    total: questions.length,
    players: stats.players,
    eligible: stats.eligible,
    answered: stats.answered,
  }
  if (state.phase === 'results') out.results = state.history[q.id]
  if (state.phase === 'final') out.history = state.history
  if (admin && state.phase === 'results') {
    const answers = await store.listAnswers(state.sessionId, q.id)
    out.texts = answers.filter((a) => a.t).map((a) => a.t)
  }
  return out
}

export async function submitAnswer(store, questions, body, now = Date.now()) {
  if (!body || typeof body !== 'object') return { status: 400, body: { error: 'invalid body' } }
  const { clientId, session, qid, o, t } = body
  if (typeof clientId !== 'string' || !CLIENT_ID_RE.test(clientId)) return { status: 400, body: { error: 'invalid clientId' } }
  const q = questions.find((x) => x.id === qid)
  if (!q || !Number.isInteger(o) || o < 0 || o >= q.options.length) return { status: 400, body: { error: 'invalid answer' } }

  const { state } = await loadState(store)
  const open =
    state.phase === 'question' &&
    state.sessionId === session &&
    questions[state.index].id === qid &&
    now <= state.endsAt + GRACE_MS
  if (!open) return { status: 409, body: { error: 'closed' } }

  const answer = { o }
  if (q.options[o].other && typeof t === 'string' && t.trim()) answer.t = t.trim().slice(0, MAX_TEXT)
  const created = await store.putAnswer(state.sessionId, qid, clientId, answer)
  return { status: created ? 201 : 200, body: { ok: true, duplicate: !created } }
}

// `from` ({phase,index}) makes host clicks idempotent: a stale click is ignored.
export async function hostAction(store, questions, { action, from }, now = Date.now()) {
  if (action === 'reset') {
    await mutate(store, async () => newSession())
    return { status: 200, body: { ok: true } }
  }
  if (action !== 'next') return { status: 400, body: { error: 'invalid action' } }
  await mutate(store, async (state) => {
    if (from && (from.phase !== state.phase || from.index !== state.index)) return null
    if (state.phase === 'lobby') return startQuestion(state, 0, now)
    if (state.phase === 'question') return toResults(store, questions, state)
    if (state.phase === 'results') {
      return state.index + 1 < questions.length
        ? startQuestion(state, state.index + 1, now)
        : { ...state, phase: 'final', endsAt: null }
    }
    return null
  })
  return { status: 200, body: { ok: true } }
}

export async function handle({ store, questions, adminKey, method, path, query = {}, body, now = Date.now() }) {
  const admin = isAdmin(query.key ?? body?.key, adminKey)
  if (method === 'GET' && path === '/state') {
    const heartbeat = query.hb === '1'
    return { status: 200, body: await getLiveState(store, questions, { clientId: query.cid, heartbeat, admin, now }) }
  }
  if (method === 'POST' && path === '/answer') return submitAnswer(store, questions, body, now)
  if (method === 'POST' && path === '/host') {
    if (!admin) return { status: 403, body: { error: 'forbidden' } }
    return hostAction(store, questions, body, now)
  }
  return { status: 404, body: { error: 'not found' } }
}
