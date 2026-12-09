# ECHO

Every object has a story. Every owner deserves proof.

ECHO connects lost and found reports through **ECHO Vision** (Object DNA), blind ownership verification, competing-claim review, and custodian-authorized single-use pickup recovery.

## Run

Requires **Node.js 24+** (`node:sqlite` built-in) and zero build step:

```sh
npm start
```

Open **http://127.0.0.1:3000**. On first start, the server initializes its SQLite database and AES-256-GCM evidence key in `ECHO_DATA_DIR` (`./data`).

## Configuration (`.env`)

Copy `.env.example` to `.env` and restart the server after changes:

| Setting | Purpose |
| --- | --- |
| `HOST`, `PORT` | Listening host and port (default `127.0.0.1:3000`). |
| `ECHO_DATA_DIR` | Directory holding `echo.sqlite` and `evidence.key` (default `./data`). |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Optional server-side Gemini credentials (default model `gemini-flash-latest`). When unset, ECHO runs in explicit offline pixel/token mode without fabricating AI detections. |
| `CUSTODIAN_EMAIL`, `CUSTODIAN_PASSWORD` | Seeds a shared-workspace custodian account on startup (password >= 12 chars). |
| `COOKIE_SECURE` | Set `true` behind HTTPS. |
| `MATCH_WEIGHTS` | Four positive weights: Object DNA, Description, Location, Timeline (default `40,30,20,10`). |

## Navigation & User Experience

Primary workspace navigation is organized around six core views:
1. **Overview** (`#overview`) — Operational summary, recent matches, open reports, and recovery status.
2. **ECHO Vision** (`#vision`) — Upload any unseen photograph for SPECTRE analysis (12 Object DNA traits, uncertain observations, reliable bounding box only when Gemini provides valid localization, or honest pixel telemetry offline) and compare lost vs. found photographs.
3. **Report Item** (`#report/lost`, `#report/found`) — Unified 3-step intake (Object + photo, Confirmed Object DNA + location/time, Blind Evidence Lock).
4. **Investigations** (`#investigations`, `#case/:id`) — Ranked candidate matches, side-by-side & photo-wipe evidence workbench, visual comparison, and integrated Location & Timeline Radar.
5. **Verification** (`#verify/:id`) — Blind ownership questions with 3-response cap and optional prior ownership photo.
6. **Recovery** (`#passport`) — Custodian pickup authorization, 15-minute single-use credential with renewal, handover validation, and downloadable `.txt` Recovery Passport certificate.

Contextual access is available from the topbar and sidebar footer for **Notifications** (`#notifications`), **Agent Activity** (modal), and **Custodian / Admin Review** (`#admin`, strictly enforced server-side).

## Six-Agent Architecture: AI vs. Deterministic Logic

| Agent | Mode | Implemented Responsibility (`server/agents.js`) |
| --- | --- | --- |
| **SPECTRE** | Optional Gemini Vision (`spectre`, `compareVisual`) + Deterministic JPEG (`inspectJpeg`) | Extracts visible traits (`category`, `brand`, `model`, `colour`, `material`, `shape`, `damage`, `scratches`, `stickers`, `engravings`, `markings`, `accessories`), uncertain cues, and optional bounding box (`[ymin,xmin,ymax,xmax]`) when `GEMINI_API_KEY` is configured; falls back to genuine pixel dimensions, aspect ratio, mean RGB colour, and luminance offline. |
| **RADAR** | Deterministic (`radar`, `matchReport`) | Compares shared Object DNA traits via synonym-normalized token cosine similarity, description similarity, location, and timeline; reweights missing dimensions; promotes candidates scoring `>= 40%`. |
| **CHRONOS** | Deterministic (`chronos`) | Computes elapsed hours (`found - lost`) and Haversine distance (`km`) using hundredth-degree rounded coordinates, flagging negative timelines. |
| **ORACLE** | Optional Gemini (`oracleQuestions`, `oracleAnswer`) + Deterministic fallback | Selects open-ended blind questions from sealed finder evidence without exposing expected answers, and compares claimant answers (using Gemini when configured in live workspaces, or deterministic token overlap + negation checks offline/in demo fixtures). |
| **SENTINEL** | Deterministic (`sentinel`, `answerClaim`) | Tracks response limits (`<= 3`), detects revised answers, flags conflicting details, competing claims, and timeline conflicts, and enforces `Human review required` when ambiguous. |
| **HERMES** | Deterministic (`hermes`, `approve`, `redeem`, `renew`) | Delivers in-app notifications, creates AES-256-GCM sealed 15-minute single-use pickup credentials, enforces atomic single-use redemption, and closes recovered cases. |

## Privacy & Security Controls

- **Zero Client-Side Secrets**: `GEMINI_API_KEY` and `evidence.key` remain server-side only.
- **Blind Evidence Lock**: Private markings, hidden damage, private accessories, claimant testimony, claim photos, and recoverable pickup codes are encrypted with AES-256-GCM (`server/security.js`).
- **Workspace & Role Isolation**: Sessions use `HttpOnly; SameSite=Strict` SHA-256-hashed tokens and salted `scrypt` password hashes (`timingSafeEqual`). Only the reporting author or an authenticated `custodian` can read `/api/reports/:id/evidence`. Only `custodian` accounts with explicit `{ confirm: true }` can approve pickups or redeem credentials.
- **Prompt Injection Defense**: Gemini requests isolate system instructions (`systemInstruction`) from untrusted JSON user/image payloads and validate strict JSON schemas on responses.
- **Atomic Pickup Redemption & Anti-Replay**: `redeem()` executes inside a transaction with `WHERE id=? AND closed IS NULL AND expires>?`, guaranteeing single-use even under concurrent requests.
- **Untrusted Upload & Input Guards**: Client resizes uploads to JPEG; server validates JPEG SOI/EOI markers and pixel dimensions via pure-JS decoder (`server/photos.js`), enforces `413` body limits, checks `Origin` headers on state-changing requests, rejects null bytes, and escapes all HTML outputs (`esc()`).
- **Production PostgreSQL Foundation**: `server/migrations/0001_initial.sql` and `0002_backend_role.sql` define equivalent PostgreSQL schemas with RLS enabled (`echo_backend` role). Local runs default to SQLite unless `DATABASE_ENGINE=postgres` and `DATABASE_URL` are configured.

## Requirement Traceability Matrix

| Requirement | Implementation | API Endpoint(s) | Verification Test |
| --- | --- | --- | --- |
| Report Lost & Found persistence | `server/workflow.js` (`saveReport`), `server/persistence/sqlite.js` | `POST /api/reports`, `PUT /api/reports/:id`, `GET /api/state` | `tests/workflow.test.js`, `tests/security_and_vision.test.js` (`persists across restarts`) |
| ECHO Vision inspection & offline honesty | `server/agents.js` (`spectre`), `server/photos.js`, `public/vision.js` | `POST /api/analyse` | `tests/security_and_vision.test.js` (`offline ECHO Vision`) |
| Visual & semantic photo comparison | `server/agents.js` (`compareVisual`), `public/comparison.js`, `public/vision.js` | `POST /api/vision/compare` | `tests/security_and_vision.test.js` (`compares photos honestly`) |
| Automatic Object DNA + timeline matching | `server/agents.js` (`radar`, `chronos`, `matchReport`) | Triggered on `POST/PUT /api/reports` | `tests/workflow.test.js` (`ranks similar cases`, `missing signals`) |
| Blind ownership questions & sealed privacy | `server/workflow.js` (`startClaim`, `answerClaim`), `server/agents.js` (`oracleQuestions`, `oracleAnswer`) | `POST /api/claims`, `POST /api/claims/:id/answer` | `tests/workflow.test.js` (`checks blind claims`, `scoped`) |
| Competing claims & human custodian approval | `server/agents.js` (`sentinel`), `server/workflow.js` (`approve`) | `GET /api/claims/:id/review`, `POST /api/claims/:id/approve` | `tests/workflow.test.js`, `tests/security_and_vision.test.js` |
| Single-use expiring pickup credential & race safety | `server/workflow.js` (`redeem`, `renew`) | `POST /api/passports/:id/pickup`, `POST /api/passports/:id/renew` | `tests/workflow.test.js`, `tests/security_and_vision.test.js` (`concurrent credential`) |
| Notifications & Recovery Passport certificate | `server/agents.js` (`hermes`), `public/app.js` (`certificate`) | `POST /api/notices/:id`, `GET /api/state` | `tests/workflow.test.js`, `scripts/check-browser.cjs` |
| Auth, validation, XSS & injection guards | `server/main.js`, `server/security.js`, `public/ui.js` | `POST /api/auth`, `GET /api/session`, all routes | `tests/workflow.test.js`, `tests/security_and_vision.test.js` |

## Testing

```sh
# Unit and integration tests (SQLite + PostgreSQL adapter unit checks)
npm test
```

If Playwright and Chromium are installed (`PLAYWRIGHT_PATH`, `CHROME_PATH`):

```sh
node scripts/check-browser.cjs
```

## Async PostgreSQL runtime

SQLite remains the local default. Select PostgreSQL with `DATABASE_ENGINE=postgres` and a server-only `DATABASE_URL`. A production process without a usable PostgreSQL configuration fails startup rather than switching to SQLite. The asynchronous adapter now backs authentication and sessions, report intake/edit/delete, matching and agent events, claims and verification, notifications, custodian approval, and recovery. PostgreSQL mutations that must succeed together run in transactions; the SQLite driver is kept behind an async, serialized adapter.

Apply `server/migrations/0001_initial.sql` and `0002_backend_role.sql` with `npm run db:migrate` before starting the app. Use `DATABASE_MIGRATION_URL` for the migration connection when it needs elevated privileges; the app itself reads `DATABASE_URL` and switches to the non-login `echo_backend` role with transaction-local `SET LOCAL ROLE`. The runtime login must be a member of `echo_backend`. RLS and grants block Data API `anon`/`authenticated` roles; ECHO's own hashed session and server-side workspace, ownership, and custodian checks remain the application authorization layer.

No PostgreSQL credentials or live database were used to validate this work. Set `ECHO_TEST_DATABASE_URL` only to a localhost database with `test` in its name to enable the optional real PostgreSQL migration and rollback integration test. It creates a unique schema and drops it on completion. PostgreSQL deployments still need a durable private `ECHO_DATA_DIR` for the existing AES-GCM key until the evidence-storage phase. No evidence-storage behavior is changed here.
