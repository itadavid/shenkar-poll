import { useCallback, useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import QRCode from 'qrcode'
import { postHost, questions, useLive, useServerNow, QUESTION_SECONDS, type Live } from './api'
import { Bars, Summary } from './Results'

const HOST_KEY = 'shenkar-poll:hostkey'

// Host view (projector): /present. The host key comes from ?key=… or is entered once and remembered.
export default function Present() {
  const [key, setKey] = useState(() => new URLSearchParams(location.search).get('key') ?? localStorage.getItem(HOST_KEY) ?? '')
  const [draft, setDraft] = useState('')
  const { live, error, offset } = useLive({ key })

  useEffect(() => {
    if (live?.admin && key) localStorage.setItem(HOST_KEY, key)
  }, [live?.admin, key])
  const [qr, setQr] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    QRCode.toDataURL(location.origin, { margin: 2, width: 360, color: { dark: '#1d1d22', light: '#ffffff' } }).then(setQr)
  }, [])

  const act = useCallback(
    async (action: 'next' | 'reset') => {
      if (!live || busy) return
      setBusy(true)
      try {
        await postHost(key, action, action === 'next' ? { phase: live.phase, index: live.index } : undefined)
      } finally {
        setBusy(false)
      }
    },
    [live, key, busy],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowLeft') {
        e.preventDefault()
        act('next')
      }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [act])

  if (live && !live.admin) {
    return (
      <form
        className="page center"
        onSubmit={(e) => {
          e.preventDefault()
          setKey(draft.trim())
        }}
      >
        <img src="/logo.png" alt="" className="logo" style={{ width: 80 }} />
        <h2>כניסת מנחה</h2>
        {key && <p className="error">המפתח שגוי</p>}
        <input
          className="other-input"
          type="password"
          autoFocus
          placeholder="מפתח מנחה"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <button className="primary" type="submit">
          כניסה
        </button>
      </form>
    )
  }

  const label =
    live?.phase === 'lobby'
      ? 'התחילו ▶'
      : live?.phase === 'question'
        ? 'סיימו עכשיו ⏭'
        : live?.phase === 'results'
          ? live.index + 1 < live.total
            ? 'לשאלה הבאה ←'
            : 'לסיכום ←'
          : null

  return (
    <div className="present">
      <aside>
        <img src="/logo.png" alt="" className="logo" />
        <h1>סקר שנקר</h1>
        {qr && <img className="qr" src={qr} alt="QR" />}
        <p>סרקו כדי להשתתף</p>
        <div className="total">
          <motion.b key={live?.players} initial={{ scale: 1.3 }} animate={{ scale: 1 }}>
            {live?.players ?? '–'}
          </motion.b>
          <span>מחוברים</span>
        </div>
        {error && <p className="error">אין חיבור לשרת</p>}
        <button
          className="ghost small"
          onClick={() => confirm('לאפס את הסשן ולמחוק את כל התשובות?') && act('reset')}
        >
          איפוס
        </button>
      </aside>
      <main>
        <AnimatePresence mode="wait">
          <motion.div
            key={`${live?.phase}-${live?.index}`}
            className="stage"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
          >
            {live && <Stage live={live} offset={offset} />}
          </motion.div>
        </AnimatePresence>
        {label && (
          <button className="primary next" disabled={busy} onClick={() => act('next')}>
            {label}
          </button>
        )}
      </main>
    </div>
  )
}

function Stage({ live, offset }: { live: Live; offset: React.MutableRefObject<number> }) {
  if (live.phase === 'lobby') {
    return (
      <div className="center">
        <h2>ממתינים למשתתפים…</h2>
        <p className="muted">
          {questions.length} שאלות · {QUESTION_SECONDS} שניות לכל שאלה
        </p>
      </div>
    )
  }
  if (live.phase === 'final') {
    return (
      <div className="final-grid">
        <h2>סיכום</h2>
        {live.history && <Summary history={live.history} />}
      </div>
    )
  }
  const q = questions[live.index]
  if (live.phase === 'question') return <HostQuestion live={live} offset={offset} />
  return (
    <>
      <h2>{q.text}</h2>
      {live.results && <Bars q={q} counts={live.results.counts} big />}
      {live.texts && live.texts.length > 0 && (
        <ul className="texts">
          {live.texts.slice(-12).map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ul>
      )}
    </>
  )
}

function HostQuestion({ live, offset }: { live: Live; offset: React.MutableRefObject<number> }) {
  const q = questions[live.index]
  const now = useServerNow(offset, true)
  const secs = Math.max(0, Math.ceil((live.endsAt! - now) / 1000))
  return (
    <>
      <div className="host-top">
        <span className="muted">
          שאלה {live.index + 1}/{live.total}
        </span>
        <div className={`big-timer${secs <= 5 ? ' urgent' : ''}`}>{secs}</div>
        <span className="answered">
          <b>{live.answered}</b>/{live.eligible} ענו
        </span>
      </div>
      <h2>{q.text}</h2>
      <div className="host-options">
        {q.options.map((o, i) => (
          <div key={i} className="host-option">
            {o.text}
          </div>
        ))}
      </div>
    </>
  )
}
