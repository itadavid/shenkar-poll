import { motion } from 'framer-motion'
import { questions, type QResult, type Question } from './api'

export function Bars({ q, counts, mine, big }: { q: Question; counts: number[]; mine?: number; big?: boolean }) {
  const total = counts.reduce((a, b) => a + b, 0)
  const max = Math.max(1, ...counts)
  return (
    <div className={`bars${big ? ' big' : ''}`}>
      {q.options.map((o, i) => {
        const pct = total ? Math.round((counts[i] / total) * 100) : 0
        return (
          <div key={i} className={`bar-row${mine === i ? ' mine' : ''}`}>
            <div className="bar-label">
              <span>{o.text}</span>
              <b>{pct}%</b>
            </div>
            <div className="bar-track">
              <motion.div
                className="bar-fill"
                initial={{ width: 0 }}
                animate={{ width: `${(counts[i] / max) * 100}%` }}
                transition={{ type: 'spring', stiffness: 90, damping: 18 }}
              />
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function Summary({ history, mine }: { history: Record<string, QResult>; mine?: Record<string, { o: number }> }) {
  return (
    <>
      {questions.map((q, i) => {
        const r = history[q.id]
        if (!r) return null
        return (
          <motion.section
            key={q.id}
            className="card"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: Math.min(i, 6) * 0.06 }}
          >
            <h2>{q.text}</h2>
            <Bars q={q} counts={r.counts} mine={mine?.[q.id]?.o} />
          </motion.section>
        )
      })}
    </>
  )
}
