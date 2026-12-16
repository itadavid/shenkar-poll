import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const clone = (x) => JSON.parse(JSON.stringify(x))

// In-memory store; `persist` is called after every mutation (used by the file store).
export function createMemoryStore({ initial, persist } = {}) {
  const data = initial ?? { state: null, version: 0, answers: {}, players: {} }
  const save = () => persist?.(data)

  // Drop data of previous sessions once a new session starts.
  const prune = (sid) => {
    for (const key of Object.keys(data.answers)) if (!key.startsWith(`${sid}:`)) delete data.answers[key]
    for (const key of Object.keys(data.players)) if (key !== sid) delete data.players[key]
  }

  return {
    async getState() {
      return data.state ? { state: clone(data.state), etag: data.version } : null
    },
    async saveState(state, etag) {
      if (etag === null ? data.state !== null : data.version !== etag) return false
      if (data.state && data.state.sessionId !== state.sessionId) prune(state.sessionId)
      data.state = clone(state)
      data.version++
      save()
      return true
    },
    async putAnswer(sid, qid, clientId, answer) {
      const bucket = (data.answers[`${sid}:${qid}`] ??= {})
      if (bucket[clientId]) return false
      bucket[clientId] = answer
      save()
      return true
    },
    async listAnswers(sid, qid) {
      return Object.entries(data.answers[`${sid}:${qid}`] ?? {}).map(([clientId, a]) => ({ clientId, ...a }))
    },
    async touchPlayer(sid, clientId, now) {
      const bucket = (data.players[sid] ??= {})
      bucket[clientId] = { firstSeen: bucket[clientId]?.firstSeen ?? now, lastSeen: now }
      save()
    },
    async listPlayers(sid) {
      return Object.entries(data.players[sid] ?? {}).map(([clientId, p]) => ({ clientId, ...p }))
    },
  }
}

// Memory store snapshotted to a JSON file (debounced), so a restart keeps the current session.
export function createFileStore(path, { delayMs = 1500 } = {}) {
  let initial
  try {
    initial = JSON.parse(readFileSync(path, 'utf8'))
  } catch {}

  let latest = null
  let timer = null
  const flush = () => {
    clearTimeout(timer)
    timer = null
    if (!latest) return
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, JSON.stringify(latest))
    latest = null
  }
  const store = createMemoryStore({
    initial,
    persist(data) {
      latest = data
      timer ??= setTimeout(flush, delayMs)
    },
  })
  return Object.assign(store, { flush })
}
