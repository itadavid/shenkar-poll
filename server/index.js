// Production server: serves the built frontend (dist/) and the /api/* endpoints from one Node process.
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { dirname, extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { handle } from '../api/src/core.js'
import { createFileStore } from '../api/src/stores.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(root, 'dist')
const port = Number(process.env.PORT ?? 8080)
const adminKey = process.env.ADMIN_KEY
const { questions } = JSON.parse(readFileSync(join(root, 'api/src/questions.json'), 'utf8'))
const store = createFileStore(process.env.DATA_FILE ?? join(root, '.data/live.json'))

if (!adminKey) console.warn('ADMIN_KEY is not set: the host view will be disabled.')

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
}

const sendJson = (res, status, body) => {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(body))
}

async function readBody(req) {
  let raw = ''
  for await (const chunk of req) {
    raw += chunk
    if (raw.length > 10_000) throw new Error('body too large')
  }
  return JSON.parse(raw || 'null')
}

async function serveStatic(url, res) {
  const rel = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  let file = join(dist, rel)
  if (!file.startsWith(dist)) file = join(dist, 'index.html')
  let data
  try {
    data = await readFile(file)
  } catch {
    // Single-page app: unknown paths (e.g. /present) get index.html.
    file = join(dist, 'index.html')
    data = await readFile(file)
  }
  const hashed = file.startsWith(join(dist, 'assets'))
  res.writeHead(200, {
    'Content-Type': types[extname(file)] ?? 'application/octet-stream',
    'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
  })
  res.end(data)
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (url.pathname.startsWith('/api/')) {
      let body
      if (req.method === 'POST') {
        try {
          body = await readBody(req)
        } catch {
          return sendJson(res, 400, { error: 'invalid body' })
        }
      }
      const out = await handle({
        store,
        questions,
        adminKey,
        method: req.method ?? 'GET',
        path: url.pathname.slice('/api'.length),
        query: Object.fromEntries(url.searchParams),
        body,
      })
      return sendJson(res, out.status, out.body)
    }
    if (url.pathname === '/healthz') return sendJson(res, 200, { ok: true })
    await serveStatic(url, res)
  } catch (e) {
    console.error(e)
    sendJson(res, 500, { error: 'server error' })
  }
})

server.listen(port, () => console.log(`Listening on :${port}`))

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    store.flush()
    process.exit(0)
  })
}
