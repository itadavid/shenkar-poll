import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { handle } from './api/src/core.js'
import { createFileStore } from './api/src/stores.js'

const ADMIN_KEY = process.env.ADMIN_KEY ?? 'admin'

// Serves /api/* locally with the same logic as the Azure Functions, backed by a JSON file.
function devApi(): Plugin {
  const { questions } = JSON.parse(readFileSync('./api/src/questions.json', 'utf8'))
  const store = createFileStore('.data/live.json')
  return {
    name: 'dev-api',
    configureServer(server) {
      server.middlewares.use('/api', async (req, res) => {
        const url = new URL(req.url ?? '/', 'http://localhost')
        const send = (status: number, body: unknown) => {
          res.statusCode = status
          res.setHeader('Content-Type', 'application/json')
          res.setHeader('Cache-Control', 'no-store')
          res.end(JSON.stringify(body))
        }
        try {
          let body
          if (req.method === 'POST') {
            let raw = ''
            for await (const chunk of req) raw += chunk
            try {
              body = JSON.parse(raw)
            } catch {
              return send(400, { error: 'invalid json' })
            }
          }
          const out = await handle({
            store,
            questions,
            adminKey: ADMIN_KEY,
            method: req.method ?? 'GET',
            path: url.pathname,
            query: Object.fromEntries(url.searchParams),
            body,
          })
          send(out.status, out.body)
        } catch (e) {
          console.error(e)
          send(500, { error: 'server error' })
        }
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), devApi()],
  server: { host: true, allowedHosts: true },
})
