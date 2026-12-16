// Converts questions.txt ("question|option|option|...") into questions.json for the app and the API.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

// Question numbers (1-based) that get an extra free-text "other" option appended.
const APPEND_OTHER = [1]
// Options containing this text are treated as free-text "other" options.
const OTHER_MARKER = 'משהו אחר'

const lines = readFileSync(join(root, 'questions.txt'), 'utf8')
  .split(/\r?\n/)
  .map((l) => l.trim())
  .filter(Boolean)

const questions = lines.map((line, i) => {
  const [text, ...opts] = line.split('|').map((s) => s.trim())
  const options = opts.map((t) => ({ text: t, other: t.includes(OTHER_MARKER) }))
  if (APPEND_OTHER.includes(i + 1)) options.push({ text: 'אחר…', other: true })
  return { id: `q${i + 1}`, text, options }
})

const json = JSON.stringify({ questions }, null, 2) + '\n'
writeFileSync(join(root, 'src/questions.json'), json)
writeFileSync(join(root, 'api/src/questions.json'), json)
console.log(`Wrote ${questions.length} questions`)
