import { useEffect, useRef, useState } from 'react'
import questionData from './questions.json'

export type Option = { text: string; other: boolean }
export type Question = { id: string; text: string; options: Option[] }
export type QResult = { counts: number[]; answered: number }
export type Phase = 'lobby' | 'question' | 'results' | 'final'
export type Live = {
  now: number
  admin: boolean
  session: string
  phase: Phase
  index: number
  startedAt: number | null
  endsAt: number | null
  total: number
  players: number
  eligible: number
  answered: number
  results?: QResult
  history?: Record<string, QResult>
  texts?: string[]
}

export const questions: Question[] = questionData.questions
export const QUESTION_SECONDS = 30

const POLL_MS = 1000
const HEARTBEAT_EVERY = 4

export async function postAnswer(clientId: string, session: string, qid: string, o: number, t?: string) {
  const res = await fetch('/api/answer', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId, session, qid, o, t }),
  })
  if (res.status === 409) return 'closed' as const
  if (!res.ok) throw new Error(`answer failed: ${res.status}`)
  return 'ok' as const
}

export async function postHost(key: string, action: 'next' | 'reset', from?: { phase: Phase; index: number }) {
  const res = await fetch('/api/host', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key, action, from }),
  })
  if (!res.ok) throw new Error(`host action failed: ${res.status}`)
}

const CLIENT_KEY = 'shenkar-poll:client'

export function getClientId(): string {
  let id = localStorage.getItem(CLIENT_KEY)
  if (!id) {
    id = crypto.randomUUID()
    localStorage.setItem(CLIENT_KEY, id)
  }
  return id
}

// Polls the session state. `offset` converts local time to server time.
export function useLive(opts: { key?: string; clientId?: string }) {
  const [live, setLive] = useState<Live | null>(null)
  const [error, setError] = useState(false)
  const offset = useRef(0)
  const { key, clientId } = opts

  useEffect(() => {
    let alive = true
    let n = 0
    const load = async () => {
      const params = new URLSearchParams()
      if (clientId) params.set('cid', clientId)
      if (clientId && n++ % HEARTBEAT_EVERY === 0) params.set('hb', '1')
      if (key) params.set('key', key)
      const sent = Date.now()
      try {
        const res = await fetch(`/api/state?${params}`, { cache: 'no-store' })
        if (!res.ok) throw new Error(String(res.status))
        const data: Live = await res.json()
        if (!alive) return
        offset.current = data.now - (sent + Date.now()) / 2
        setLive(data)
        setError(false)
      } catch {
        if (alive) setError(true)
      }
    }
    load()
    const t = setInterval(load, POLL_MS)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [key, clientId])

  return { live, error, offset }
}

// Re-renders every `ms` while `active`, returning the current server-aligned time.
export function useServerNow(offset: React.MutableRefObject<number>, active: boolean, ms = 100) {
  const [, tick] = useState(0)
  useEffect(() => {
    if (!active) return
    const t = setInterval(() => tick((x) => x + 1), ms)
    return () => clearInterval(t)
  }, [active, ms])
  return Date.now() + offset.current
}
