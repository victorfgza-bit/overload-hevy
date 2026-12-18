# Overload — a progression coach for Hevy

**Hevy Labs entry · category: AI & Agents** (also fits Insight)

Overload reads your Hevy workouts and routines, works out the weight and reps for your next session, explains why a lift has stalled, and — only after you tick each change and confirm — writes the new weights into your Hevy routine, so they are waiting for you when you start the workout.

| | |
|---|---|
| **Next session** | Double progression against the rep range you already set in your Hevy routine. Hold the weight and add a rep to the weakest set; once every set reaches the top of the range, add the smallest weight step you already use on that exercise; drop a step only if even the first, fresh set misses the bottom of the range two sessions running. |
| **Plateaus with a cause** | An exercise with no better weight or reps for 5+ weeks (3+ sessions) is flagged. Overload checks your log for the likely cause — too much failure (RPE and rep drop-off), a weight jump that was too big, stuck at the bottom of the range, a range too narrow to progress in, fewer sessions or fewer sets — and shows the numbers, a confidence level and the study behind the fix. If nothing in the log explains it, it says so. |
| **Coach note (Claude)** | Claude writes a short weekly note from the engine's facts only. Every paragraph cites the exercises it is about, and each citation links to that exercise's data, so nothing it says is unverifiable. It explains the engine's decisions; it never changes them. |
| **Write-back, with approval** | A diff of every change, then `PUT /v1/routines/{id}`. Your own notes are kept; the coach's line starts with 🤖 and is replaced on each update. Nothing is written until you confirm. |
| **Honest about odd data** | A +35 % jump, or a −18 % drop that sticks (new machine, logging both dumbbells instead of one), is flagged for you to check and the analysis restarts from there instead of calling it progress or regression. |

## Try it

- **Demo (no account):** open the app and it shows a made-up lifter, 16 weeks of Push/Pull/Legs, with one planted case for every rule above.
- **Your account:** press **Connect Hevy**, authorise read access to workouts and read/write access to routines, and everything is computed from your own data.

## How it is built

```
src/            static web app (ES/EN), no build step
  engine.js     the decision engine: pure functions over Hevy API shapes, no I/O
  app.js        UI, OAuth, write-back
  demo-*.json   demo data (fictional) and the example coach note
worker/         one Cloudflare Worker: serves src/ and the API below
  worker.js     /api/config, /api/token (OAuth code exchange), /api/hevy/* (allow-listed proxy), /api/coach
  coach.js      Claude call: structured output, facts in, cited paragraphs out
test/           node test/engine.test.mjs (no dependencies)
tools/          make_demo.py (demo data), mock-server.mjs (local stand-in for the Worker), csv_to_api.py
```

- The engine runs in the browser for the UI and again in the Worker for the coach note, so both always agree.
- The model never sees raw workouts, only the engine's per-exercise facts (status, last session, next prescription, causes with their evidence).
- Claude call: `claude-opus-5-5`, structured JSON output (`headline`, `paragraphs[{text, refs[]}]`), refusal handled, server-side fallback on; refs are filtered against real exercise ids before they reach the page. One note per user per 6 hours, cached in memory.

## Deploy (about 10 minutes)

1. **Hevy app:** create an OAuth app at <https://developers.hevy.com/apps> with scopes `read-workout read-routine modify-routine` and redirect URI `https://overload.<your-subdomain>.workers.dev/`. Submit it for integration review.
2. **Anthropic key:** create an API key in the Claude Console (or skip it: the app works without the coach note).
3. **Worker:**
   ```sh
   cd worker
   npm install
   npx wrangler login
   # edit wrangler.toml: ALLOWED_ORIGIN = "https://overload.<your-subdomain>.workers.dev"
   npx wrangler secret put HEVY_CLIENT_ID
   npx wrangler secret put HEVY_CLIENT_SECRET
   npx wrangler secret put ANTHROPIC_API_KEY
   npx wrangler deploy
   ```
4. Open the Worker URL. The **Connect Hevy** button appears once `/api/config` answers.

**Check before submitting:** the authorize URL (`https://hevy.com/oauth/authorize`) and token URL (`https://hevy.com/api/token`) match what other public Hevy Labs projects use, but confirm them, and the `PUT /v1/routines/{id}` body, against <https://developers.hevy.com/authentication> and the API reference.

## Run locally

```sh
node test/engine.test.mjs                  # engine tests
node tools/mock-server.mjs 8787            # app + fake API at http://localhost:8787 (live flow without Hevy or Claude)
cd src && python3 -m http.server 8080      # demo only
```

## Privacy

Workout data is analysed in your browser. The Worker exchanges the OAuth code, forwards a fixed list of Hevy endpoints, and, for the coach note, sends the engine's per-exercise facts (exercise names and numbers, no profile data) to the Claude API. It stores nothing: no database, no logs of workout data; the note cache lives in memory for up to 6 hours. Your access token stays in this browser tab (`sessionStorage`). Hevy data is never used to train models.

## Evidence used

Refalo et al. 2024 (J Sports Sci) · Plotkin et al. 2022 (PeerJ) · Lopez et al. 2021 (Med Sci Sports Exerc) · Pelland et al. 2024 (SportRxiv preprint) · Kassiano et al. 2022 (J Strength Cond Res) · Coleman et al. 2024 (PeerJ). Plateau handling has little direct trial evidence; the app labels those suggestions with their confidence.

## Licence

MIT
