# Notes for coding agents

Live Hebrew (RTL) classroom poll. See [README.md](README.md) for what it does and how it is deployed (Render, auto-deploys on `git push`).

- **Questions** live in `questions.txt` (`question|option|option|…`). `src/questions.json` and `api/src/questions.json` are generated from it by `npm run questions` (also run by `dev`, `build`, `test`); never edit or commit them.
- **Check your work:** `npm test` (live-session logic) and `npm run build` (typecheck + build).
- **Live logic:** `api/src/core.js` (state machine, answers, host actions), `api/src/stores.js` (memory/file store). The server is `server/index.js`; `vite.config.ts` mounts the same logic for local dev.
- **Frontend:** `src/Student.tsx` (phones), `src/Present.tsx` (host/projector), `src/Results.tsx` (charts), `src/styles.css`.
- Answers are stored by option position, so do not reorder or remove options while a session has answers.
- Never commit secrets. The host key is the `ADMIN_KEY` environment variable on Render.
