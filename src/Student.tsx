import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  QUESTION_SECONDS,
  getClientId,
  postAnswer,
  questions,
  useLive,
  useServerNow,
  type Live,
} from './api'
import { Bars, Summary } from './Results'

type Mine = Record<string, { o: number; t?: string }>
type Local = { session: string; joinedAt: number; answers: Mine }

const LOCAL_KEY = 'shenkar-poll:local'

function loadLocal(): Local | null {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_KEY) ?? 'null')
  } catch {
    return null
  }
}

export default function Student() {
  const clientId = useRef(getClientId()).current
  const { live, error, offset } = useLive({ clientId })
  const [local, setLocal] = useState<Local | null>(loadLocal)

  // A new session (host reset) starts fresh: forget old answers and record when we joined.
  useEffect(() => {
    if (!live || local?.session === live.session) return
    setLocal({ session: live.session, joinedAt: live.now, answers: {} })
  }, [live, local?.session])

  useEffect(() => {
    if (local) localStorage.setItem(LOCAL_KEY, JSON.stringify(local))
  }, [local])

  const saveAnswer = useCallback(
    (qid: string, a: { o: number; t?: string } | null) =>
      setLocal((l) => {
        if (!l) return l
        const answers = { ...l.answers }
        if (a) answers[qid] = a
        else delete answers[qid]
        return { ...l, answers }
      }),
    [],
  )

  if (!live || !local || local.session !== live.session) {
    return (
      <div className="page center">
        <img src="/logo.png" alt="שנקר" className="logo spin" />
        <p className="muted">{error ? 'אין חיבור, מנסים שוב…' : 'מתחברים…'}</p>
      </div>
    )
  }

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={`${live.phase}-${live.index}`}
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
      >
        {live.phase === 'lobby' && <Lobby live={live} />}
        {live.phase === 'question' && (
          <QuestionScreen live={live} local={local} clientId={clientId} offset={offset} saveAnswer={saveAnswer} />
        )}
        {live.phase === 'results' && <ResultsScreen live={live} mine={local.answers} />}
        {live.phase === 'final' && <Final live={live} mine={local.answers} />}
      </motion.div>
    </AnimatePresence>
  )
}

function Lobby({ live }: { live: Live }) {
  return (
    <div className="page center welcome">
      <motion.img src="/logo.png" alt="שנקר" className="logo" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} />
      <h1>סקר שנקר</h1>
      <p className="muted">
        {questions.length} שאלות, 30 שניות לכל אחת.
        <br />
        אנונימי לגמרי. המנחה מתחיל בעוד רגע, השאירו את המסך פתוח.
      </p>
      <div className="pill">
        <b>{live.players}</b> כבר כאן
      </div>
    </div>
  )
}

function Timer({ endsAt, offset }: { endsAt: number; offset: React.MutableRefObject<number> }) {
  const now = useServerNow(offset, true)
  const left = Math.max(0, endsAt - now)
  const secs = Math.ceil(left / 1000)
  return (
    <div className={`timer${secs <= 5 ? ' urgent' : ''}`}>
      <div className="timer-track">
        <div className="timer-fill" style={{ width: `${(left / (QUESTION_SECONDS * 1000)) * 100}%` }} />
      </div>
      <span>{secs}</span>
    </div>
  )
}

function QuestionScreen({
  live,
  local,
  clientId,
  offset,
  saveAnswer,
}: {
  live: Live
  local: Local
  clientId: string
  offset: React.MutableRefObject<number>
  saveAnswer: (qid: string, a: { o: number; t?: string } | null) => void
}) {
  const q = questions[live.index]
  const mine = local.answers[q.id]
  const endsAt = live.endsAt!
  const late = local.joinedAt > live.startedAt! + 1500
  const [pending, setPending] = useState<number | null>(null)
  const [text, setText] = useState('')
  const [failed, setFailed] = useState(false)
  const now = useServerNow(offset, true, 250)
  const timeUp = now >= endsAt

  const submit = async (o: number, t?: string) => {
    saveAnswer(q.id, { o, t })
    setFailed(false)
    try {
      if ((await postAnswer(clientId, live.session, q.id, o, t)) === 'closed') saveAnswer(q.id, null)
    } catch {
      saveAnswer(q.id, null)
      setFailed(true)
    }
  }

  const choose = (o: number) => {
    if (q.options[o].other) setPending(o)
    else submit(o)
  }

  const header = (
    <div className="topbar">
      <span className="count">
        {live.index + 1}/{live.total}
      </span>
      <Timer endsAt={endsAt} offset={offset} />
    </div>
  )

  if (late && !mine) {
    return (
      <div className="page center">
        <div className="big-emoji">⏳</div>
        <h2>הצטרפת באמצע שאלה</h2>
        <p className="muted">מחכים לשאלה הבאה…</p>
      </div>
    )
  }

  if (mine) {
    return (
      <div className="page poll">
        {header}
        <div className="center grow">
          <motion.div className="check" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring' }}>
            ✓
          </motion.div>
          <h2>התשובה נשלחה</h2>
          <p className="muted">
            {live.answered}/{live.eligible} ענו · מחכים לכולם…
          </p>
        </div>
      </div>
    )
  }

  if (timeUp) {
    return (
      <div className="page center">
        <div className="big-emoji">⏰</div>
        <h2>הזמן נגמר</h2>
        <p className="muted">תיכף רואים תוצאות…</p>
      </div>
    )
  }

  return (
    <div className="page poll">
      {header}
      <h2 className="q-title">{q.text}</h2>
      <div className="options">
        {q.options.map((o, i) => (
          <motion.button
            key={i}
            className={`option${pending === i ? ' selected' : ''}`}
            whileTap={{ scale: 0.97 }}
            onClick={() => choose(i)}
          >
            <span className="radio">{pending === i ? '✓' : ''}</span>
            <span>{o.text}</span>
          </motion.button>
        ))}
      </div>
      {pending !== null && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <input
            className="other-input"
            maxLength={120}
            autoFocus
            placeholder="כתבו כאן (אופציונלי)"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <button className="primary" style={{ marginTop: 12 }} onClick={() => submit(pending, text)}>
            שליחה
          </button>
        </motion.div>
      )}
      {failed && <p className="error">השליחה נכשלה, נסו שוב.</p>}
    </div>
  )
}

function ResultsScreen({ live, mine }: { live: Live; mine: Mine }) {
  const q = questions[live.index]
  const my = mine[q.id]
  return (
    <div className="page results">
      <div className="topbar">
        <span className="count">
          {live.index + 1}/{live.total}
        </span>
        <span className="muted">{live.results?.answered ?? 0} ענו</span>
      </div>
      <h2 className="q-title">{q.text}</h2>
      {live.results && <Bars q={q} counts={live.results.counts} mine={my?.o} />}
      <p className="hint">{my ? 'התשובה שלך מסומנת באדום' : 'לא ענית על השאלה הזו'}</p>
      <p className="hint">מחכים לשאלה הבאה…</p>
    </div>
  )
}

function Final({ live, mine }: { live: Live; mine: Mine }) {
  return (
    <div className="page results">
      <header className="results-head">
        <motion.div className="check" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring' }}>
          ✓
        </motion.div>
        <h1>תודה שהשתתפתם!</h1>
        <p className="muted">סיכום כל השאלות</p>
      </header>
      {live.history && <Summary history={live.history} mine={mine} />}
    </div>
  )
}
