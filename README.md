# סקר שנקר

Live, Kahoot-style Hebrew (RTL) poll. Students scan a QR code on their own phones and join a lobby. The host starts each question; everyone gets 30 seconds (it ends early once every connected student answered), then everyone sees that question's results until the host moves on. At the end everyone sees a summary of all questions.

- `/` – student view: lobby → question → results → … → final summary. Anyone joining mid-question waits for the next one.
- `/present` – host view for the projector. Shows the QR code, connected students, a live "answered" count, results and free-text answers. The first time it asks for the host key, then remembers it on that browser. One button does everything: **start → end question now → next question** (Space / Enter / ← also work). "איפוס" resets the session and deletes all answers.
- `/?reset` – clears a device's local session data (for testing).

## Run the class (host)

1. A few minutes before class open the site once (see "Free hosting note" below) so the server is awake.
2. Open `https://<your-site>/present`, enter the host key, put it on the projector.
3. Students scan the QR code on screen. Wait until the "connected" number looks right.
4. Click **התחילו**. For each question: students answer, results appear, click **לשאלה הבאה**.
5. Before a new class, click **איפוס**.

## Edit the questions

Edit [questions.txt](questions.txt): one question per line, `question|option|option|…`.
Free-text "other" options: any option containing "משהו אחר", plus an "אחר…" option appended to the question numbers listed in `APPEND_OTHER` in `scripts/build-questions.mjs`.
Then:

```sh
npm test            # regenerates the question files and checks the live logic
git add -A && git commit -m "Update questions" && git push   # Render redeploys automatically
```

Changing the number or wording of questions is safe between sessions. Don't edit questions while a session is running; click "איפוס" first.

## Develop locally

```sh
npm install
npm run dev         # http://localhost:5173  (host key locally: "admin", set ADMIN_KEY to change)
npm test
```

The dev server serves `/api/*` with the same code as production, saving the session to `.data/live.json`.

## Deploy (free, Render)

1. Push this repository to GitHub.
2. On [render.com](https://render.com): **New → Blueprint** → pick the repository. Render reads [render.yaml](render.yaml) and asks for `ADMIN_KEY`: that's the host key, choose something secret.
3. After the first deploy, the site is at `https://shenkar-poll.onrender.com` (or similar). Every `git push` to the main branch redeploys.
4. Optional: `npm run qr -- https://<your-site>` writes a printable `qr.png` / `qr.svg`.

### Free hosting note

Render's free plan puts the server to sleep after ~15 minutes without traffic; the first request then takes ~30–60 seconds. Open the site a few minutes before class. The live session is kept in memory (and snapshotted to a file), so a redeploy/restart during class resets it.

## How it works

React + Vite + TypeScript frontend (`src/`), a small dependency-free Node server (`server/index.js`) that serves the built site and `/api/*`, and the shared live logic in `api/src/core.js` (a session state machine: lobby → question → results → … → final). Phones poll `/api/state` every second with a heartbeat every 4s so the server knows who is connected; timers use server time so all screens stay in sync.
