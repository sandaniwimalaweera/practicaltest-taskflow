# TaskFlow – System Overview

This document explains how TaskFlow works: its parts, how a request moves through them, where the data
lives and where to make common changes. For installation, deployment and day-to-day commands, see
[README.md](README.md).

## 1. What the system does

TaskFlow is a task management dashboard for a small team. A signed-in user can:

- see headline numbers, recent tasks, the status split and upcoming deadlines on the **Dashboard**;
- list, search, filter, sort, create, edit and delete tasks on **All Tasks**;
- change display preferences, check the API's health and reset the sample data in **Settings**.

There is one preconfigured demo account (`admin@taskflow.com` / `Admin123!`). The app is a reference
system for a 30-minute practical test, so it is deliberately small and plain. Production-grade
concerns such as multiple users, roles and audit history are out of scope (see
[section 10](#10-known-limitations)).

## 2. Architecture at a glance

One container runs one Node.js process. Express serves the REST API under `/api` and the built React
app for every other path, so the browser only ever talks to a single origin and port.

```mermaid
flowchart LR
    U["Browser<br/>(React app)"] -->|HTTPS| CF["Cloudflare Tunnel<br/>(production ingress)"]
    CF -->|"HTTP to 127.0.0.1:HOST_PORT"| C
    subgraph C["Docker container: taskflow-app-1 (port 3000)"]
        direction TB
        E["Express 5"] --> S["Static files<br/>client/dist"]
        E --> A["REST API<br/>/api/*"]
        A --> D[("SQLite<br/>/app/data/taskflow.db")]
    end
    D -.- V[["Named volume<br/>taskflow_taskflow-data"]]
```

| Part       | Technology                                                    | Location  |
| ---------- | ------------------------------------------------------------- | --------- |
| Frontend   | React 19, Vite, Tailwind CSS 4, React Router, Lucide icons    | `client/` |
| Backend    | Node.js 24, Express 5                                         | `server/` |
| Database   | SQLite via Node's built-in `node:sqlite` (no native modules)  | `server/src/db/` |
| Packaging  | Multi-stage Dockerfile, Docker Compose                        | repo root |

The backend has one runtime dependency (`express`). Token signing, validation and database access use
Node's standard library.

## 3. Backend

### 3.1 Layers

Each layer has one job, and a request passes through them in order:

```mermaid
flowchart TB
    R["routes/<br/>URL + method → handler, auth applied per route"] --> M["middleware/auth.js<br/>verifies the Bearer token"]
    M --> CT["controllers/<br/>reads the request, shapes the response"]
    CT --> VA["validators/<br/>checks and cleans input"]
    CT --> RE["db/taskRepository.js<br/>all SQL, row → JSON mapping"]
    RE --> DB[("db/database.js<br/>single SQLite connection")]
    CT -.->|"throws ApiError"| EH["middleware/errorHandler.js<br/>one place that formats errors"]
```

| Folder / file              | Responsibility |
| -------------------------- | -------------- |
| `src/index.js`             | Startup: open the database, seed on first run, load the token secret, start listening, shut down cleanly on SIGTERM/SIGINT. |
| `src/app.js`               | Builds the Express app: security headers, request log, JSON body parser (100 KB limit), `/api` routes, static client, SPA fallback, 404 and error handlers. |
| `src/config.js`            | Reads environment variables once, with defaults. |
| `src/routes/`              | Maps URLs to controllers. `index.js` decides which routes need authentication. |
| `src/controllers/`         | `taskController`, `dashboardController`, `authController`, `systemController`. No SQL in here. |
| `src/validators/`          | `taskValidator.js`: body, query and `:id` validation. Returns clean values or throws a 400 listing every invalid field. |
| `src/db/`                  | `schema.sql`, the connection (`database.js`), the repository (`taskRepository.js`), the key/value store (`appMeta.js`) and the seed script (`seed.js`). |
| `src/middleware/`          | `auth`, `errorHandler`, `requestLogger`, `securityHeaders`. |
| `src/utils/`               | `ApiError`, the `sendSuccess` response helper, token signing, date helpers. |

### 3.2 Request lifecycle

Example: `GET /api/tasks?status=pending&order=desc`

1. `securityHeaders` adds `X-Content-Type-Options`, `X-Frame-Options` and `Referrer-Policy`.
2. `requestLogger` records the method, path, status and duration when the response finishes.
3. The router matches `/api/tasks`, and `requireAuth` checks the `Authorization: Bearer …` header.
4. `taskController.listTasks` calls `validateTaskQuery`, which rejects unknown statuses, priorities,
   sort fields or repeated parameters.
5. `taskRepository.findAll` builds a parameterised query. The `ORDER BY` column comes from a
   whitelist and never from user input.
6. `sendSuccess` returns `{ success: true, data: [...], meta: { count, filters } }`.

If any step throws, Express passes the error to `errorHandler`, which returns the error format below.

### 3.3 API contract

All responses are JSON in one of two shapes:

```jsonc
// success
{ "success": true, "data": { /* ... */ }, "meta": { /* optional */ } }
// failure
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "Some fields are invalid",
  "details": [{ "field": "title", "message": "Title is required" }] } }
```

| Method | Path                           | Auth | Purpose |
| ------ | ------------------------------ | ---- | ------- |
| GET    | `/api/health`                  | –    | Liveness check (also runs `SELECT 1`). Used by the Docker health check and the Settings page. |
| POST   | `/api/auth/login`              | –    | Email + password → signed token, expiry time, user. |
| GET    | `/api/auth/me`                 | ✓    | The signed-in user. |
| GET    | `/api/tasks`                   | ✓    | List. Query: `search`, `status`, `priority`, `sortBy` (`dueDate`/`createdAt`), `order` (`asc`/`desc`). |
| GET    | `/api/tasks/:id`               | ✓    | One task. |
| POST   | `/api/tasks`                   | ✓    | Create → `201` + `Location` header. `status`/`priority` default to `pending`/`medium`. |
| PUT    | `/api/tasks/:id`               | ✓    | Full replacement. Every field except `description` is required. |
| DELETE | `/api/tasks/:id`               | ✓    | Delete → `200 { data: { id } }`. |
| GET    | `/api/dashboard/stats`         | ✓    | Everything the dashboard shows (see [section 5](#5-how-the-dashboard-numbers-are-calculated)). |
| POST   | `/api/system/reset-demo-data`  | ✓    | Replace all tasks with the 12 sample tasks. `403` if `ALLOW_DATA_RESET=false`. |

Status codes used: `200`, `201`, `400` (invalid input, bad id, malformed JSON), `401`, `403`, `404`,
`413` (body over 100 KB), `500` (unexpected; details are logged, not returned).

### 3.4 Validation rules

The same rules are enforced in the browser (`client/src/lib/validation.js`), in the API
(`server/src/validators/taskValidator.js`) and by database CHECK constraints. Browser checks are for
fast feedback; the API is the source of truth.

| Field        | Rule |
| ------------ | ---- |
| `title`      | Required, trimmed, 3–120 characters |
| `description`| Optional, trimmed, up to 1000 characters |
| `status`     | `pending` \| `in_progress` \| `completed` |
| `priority`   | `low` \| `medium` \| `high` |
| `dueDate`    | Required, a real calendar date as `YYYY-MM-DD` (rejects `2026-02-30`) |
| `assignedTo` | Required, 2–80 characters, internal whitespace collapsed |

## 4. Data model

### 4.1 Tables

`server/src/db/schema.sql` runs on every start. Every statement uses `IF NOT EXISTS`, so running it
again is safe.

**`tasks`**

| Column        | Type    | Constraints |
| ------------- | ------- | ----------- |
| `id`          | INTEGER | Primary key, autoincrement (deleted ids aren't reused; a demo-data reset restarts them at 1) |
| `title`       | TEXT    | NOT NULL, trimmed length 3–120 |
| `description` | TEXT    | NOT NULL, default `''`, length ≤ 1000 |
| `status`      | TEXT    | NOT NULL, default `pending`, one of the three statuses |
| `priority`    | TEXT    | NOT NULL, default `medium`, one of the three priorities |
| `due_date`    | TEXT    | NOT NULL, must equal `date(due_date)` (valid `YYYY-MM-DD`) |
| `assigned_to` | TEXT    | NOT NULL, trimmed length 2–80 |
| `created_at`  | TEXT    | NOT NULL, ISO-8601 UTC timestamp, set on insert |
| `updated_at`  | TEXT    | NOT NULL, ISO-8601 UTC timestamp, kept current by trigger `trg_tasks_updated_at` |

Indexes exist on `status`, `priority`, `due_date` and `created_at`. The API uses camelCase
(`dueDate`, `assignedTo`, `createdAt`, …). `taskRepository.toTask()` converts each row.

**`app_meta`** is a key/value table for internal bookkeeping:

| Key           | Meaning |
| ------------- | ------- |
| `seeded_at`   | When sample data was first loaded. Its presence stops the app from re-seeding. |
| `auth_secret` | The generated token-signing secret, used when `AUTH_SECRET` is not set. |

### 4.2 Sample data and resets

- On the very first start (no `seeded_at` row), `seed.js` inserts 12 tasks: 4 completed, 3 in
  progress, 5 pending; 5 high, 5 medium, 2 low priority. Due dates are relative to that day, so there
  is always a mix of overdue, due-soon and later work.
- After that the app never re-seeds on its own. If every task is deleted, the list stays empty after
  a restart.
- **Settings → Reset demo data**, `POST /api/system/reset-demo-data` and `npm run db:reset` all call
  `resetDemoData()`. It deletes all tasks, restarts ids at 1 and re-inserts the samples in one
  transaction.

### 4.3 Storage

SQLite runs in WAL mode, so the data directory holds `taskflow.db`, `taskflow.db-wal` and
`taskflow.db-shm`. In Docker this is `/app/data` on the named volume `taskflow_taskflow-data`. It
survives rebuilds and `docker compose down`, and is only deleted by `docker compose down -v`. The
README has the backup and restore commands.

## 5. How the dashboard numbers are calculated

`GET /api/dashboard/stats?days=7&today=2026-12-18` returns everything the dashboard needs in one call.

| Output                  | Calculation |
| ----------------------- | ----------- |
| `totals.total/completed/inProgress/pending` | `COUNT(*)` and conditional `SUM`s over `tasks` |
| `totals.overdue`        | Not completed **and** `due_date < today` |
| `completionRate`        | `completed / total`, rounded to a whole percent (0 when there are no tasks) |
| `statusDistribution`    | Count and percentage per status, in the order completed → in progress → pending |
| `priorityDistribution`  | Count and percentage per priority, high → medium → low |
| `recentTasks`           | 5 newest by `created_at` |
| `upcomingDeadlines`     | Up to 6 open (not completed) tasks with `due_date <= today + days`, soonest first. Overdue tasks are included. |

`today` is the browser's local date, so "overdue" and "due today" match what the user sees even if the
server runs in another time zone. If it is missing, the server uses its own date (`TZ`). `days`
(1–90, default 7) comes from the user's **Upcoming deadlines window** preference.

## 6. Authentication

This is demo-grade authentication: one account defined by environment variables, with stateless
signed tokens.

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as API
    B->>A: POST /api/auth/login {email, password}
    A->>A: validate input, constant-time compare with DEMO_EMAIL / DEMO_PASSWORD
    A-->>B: 200 {token, expiresAt, user}
    B->>B: store token in localStorage ("taskflow.token")
    B->>A: GET /api/tasks  (Authorization: Bearer token)
    A->>A: requireAuth: check HMAC signature and expiry
    A-->>B: 200 {data: [...]}
    Note over B,A: Any 401 (expired, tampered, secret changed) logs the user out<br/>and the login page shows "Your session has expired"
```

- **Token format:** `base64url(JSON payload).base64url(HMAC-SHA256 signature)`. The payload is
  `{ sub: email, exp }`. Lifetime is `TOKEN_TTL_HOURS` (default 12). See `server/src/utils/token.js`.
- **Signing secret:** `AUTH_SECRET` if set. Otherwise a random secret is generated on first start and
  stored in `app_meta`, so users stay signed in across restarts. Changing the secret signs everyone out.
- **On page load:** `AuthProvider` calls `/api/auth/me` to check a stored token. While it waits it
  shows "Checking your session…". If the server can't be reached, it shows a retry screen instead of
  signing the user out.
- **Route protection:** `ProtectedRoute` wraps every page except `/login`. Unauthenticated visitors
  are redirected to `/login`, then sent back to the page they asked for after signing in.
- **Sign out:** client-side only (the token is deleted from `localStorage`). Tokens can't be revoked
  on the server before they expire.

## 7. Frontend

### 7.1 Structure

| Folder                    | Contents |
| ------------------------- | -------- |
| `src/main.jsx`, `App.jsx` | Providers (Router → Toast → Preferences → Auth) and the route table |
| `src/api/`                | `client.js`: one `apiRequest()` that adds the token, parses the response envelope, turns failures into `ApiError` (with `fieldErrors`) and fires the global 401 handler. `endpoints.js`: one function per API call. |
| `src/context/`            | `AuthContext` (session state), `PreferencesContext` (saved in `localStorage` under `taskflow.preferences`), `ToastContext` (success/error notifications) |
| `src/pages/`              | `LoginPage`, `DashboardPage`, `TasksPage`, `SettingsPage`, `NotFoundPage` |
| `src/components/layout/`  | `AppLayout` (sidebar + top bar + page), `Sidebar` (drawer on small screens), `Topbar` (title, global search, user menu) |
| `src/components/tasks/`   | `TaskTable`, `TaskFilters`, `TaskFormModal` (create and edit), `DueDate` |
| `src/components/dashboard/` | `StatCard`, `RecentTasks`, `StatusDistribution`, `UpcomingDeadlines` |
| `src/components/ui/`      | Reusable building blocks: `Button`, `IconButton`, `Modal` (focus trap, Escape to close), `ConfirmDialog`, form controls, badges, avatar, empty/error/loading states |
| `src/lib/`                | `constants.js` (labels, colours, limits), `dates.js`, `validation.js` |

### 7.2 Routes

| Path        | Page        | Notes |
| ----------- | ----------- | ----- |
| `/login`    | Login       | Redirects to the dashboard (or the original page) when already signed in |
| `/`         | Dashboard   | Stat cards link to the matching filtered task list |
| `/tasks`    | All Tasks   | Filters live in the URL: `?search=&status=&priority=&order=` |
| `/settings` | Settings    | Profile, preferences, demo-data reset, API status |
| anything else | Not found | Shown inside the app layout |

### 7.3 Behaviour worth knowing

- **Filters are URL state.** Refreshing, sharing a link, the top-bar search (`/tasks?search=…`) and
  the dashboard's stat-card links all use the same mechanism. The search box waits 300 ms after
  typing stops before querying the API.
- **All filtering and sorting happens on the server.** Each filter change is a new
  `GET /api/tasks`. Earlier requests still in flight are cancelled with `AbortController`, so a slow
  response can't overwrite a newer one.
- **The edit form re-reads the task** (`GET /api/tasks/:id`) when it opens, so it never starts from
  stale data. If the task was deleted elsewhere, the user is told and the list refreshes.
- **Keyboard:** press `/` anywhere to focus search. Modals trap focus and close on Escape. The delete
  confirmation starts with focus on **Cancel**.
- **Status colours** (green completed, blue in progress, amber pending) were checked for colour-blind
  separation. They always appear with a text label, never as colour alone.

## 8. Deployment

```mermaid
flowchart LR
    subgraph Build["docker build (Dockerfile)"]
        direction TB
        B1["client-build<br/>npm ci + vite build"] --> B3
        B2["server-deps<br/>npm ci --omit=dev"] --> B3
        B3["runtime: node:24-alpine<br/>non-root user 'node'"]
    end
    B3 --> RUN["docker compose up -d<br/>project 'taskflow'"]
```

- **Image:** three stages, so the final image contains only production dependencies, the server
  source and the built client. It runs as the non-root `node` user, and a `HEALTHCHECK` calls
  `/api/health` every 30 seconds.
- **Ports:** the container always listens on 3000. Compose publishes it on
  `${HOST_BIND}:${HOST_PORT}` (defaults `0.0.0.0:3210`). Each server picks its own free `HOST_PORT`
  in `.env`.
- **Production ingress:** a Cloudflare Tunnel forwards HTTPS traffic to the app. Set
  `HOST_BIND=127.0.0.1` so the port is only reachable from the server itself. HTTPS ends at Cloudflare.
- **Isolation from other apps:** no `container_name` is hard-coded. The container, network and volume
  are named after the compose project (`taskflow-app-1`, `taskflow_default`,
  `taskflow_taskflow-data`).
- **Resilience:** `restart: unless-stopped`, `init: true` (correct signal handling) and log rotation
  (3 × 10 MB).

### Configuration

| Variable           | Default              | Used by |
| ------------------ | -------------------- | ------- |
| `HOST_PORT`        | `3210`               | Compose: host port |
| `HOST_BIND`        | `0.0.0.0`            | Compose: host interface (`127.0.0.1` behind a tunnel or proxy) |
| `AUTH_SECRET`      | generated            | Token signing |
| `TOKEN_TTL_HOURS`  | `12`                 | Token lifetime |
| `DEMO_EMAIL` / `DEMO_PASSWORD` / `DEMO_NAME` | `admin@taskflow.com` / `Admin123!` / `Alex Morgan` | The demo account |
| `ALLOW_DATA_RESET` | `true`               | Enables the reset endpoint and button |
| `TZ`               | `UTC`                | Server's idea of "today" when the browser doesn't send one |
| `PORT`, `DB_PATH`, `CLIENT_DIST`, `HOST` | set in the image | Container internals; don't change |

Secrets live only in the server's `.env`, which is git-ignored and never baked into the image.

## 9. Where to make common changes

| Change                                    | Files to touch |
| ----------------------------------------- | -------------- |
| Add a field to tasks                      | `schema.sql` (plus an `ALTER TABLE` for existing databases, see below) → `taskValidator.js` → `taskRepository.js` (SQL and `toTask`) → `client/src/lib/validation.js` → `TaskFormModal.jsx` → `TaskTable.jsx` |
| Add a status or priority value            | CHECK constraint in `schema.sql`, `TASK_STATUSES` / `TASK_PRIORITIES` in `taskValidator.js`, `STATUS` / `PRIORITY` in `client/src/lib/constants.js` |
| Add an API endpoint                       | Controller function → route in `routes/` (add `requireAuth` if needed) → function in `client/src/api/endpoints.js` |
| Add a page                                | `client/src/pages/` → `<Route>` in `App.jsx` → menu entry in `components/layout/navigation.js` |
| Add a dashboard figure                    | Query in `taskRepository.js` → `dashboardController.getStats` → `DashboardPage.jsx` |
| Change the sample data                    | `SAMPLE_TASKS` in `server/src/db/seed.js`, then reset the demo data |

> **Schema changes on an existing database:** `CREATE TABLE IF NOT EXISTS` does nothing when the table
> already exists, so a new column in `schema.sql` won't reach a live database on its own. Either add an
> `ALTER TABLE tasks ADD COLUMN …` step at startup, or (for demo data only) delete the volume with
> `docker compose down -v` and start again.

## 10. Known limitations

These are deliberate simplifications for a demo and test system:

- **One account, no roles.** Credentials come from environment variables. There is no user table,
  registration or password reset.
- **Tokens can't be revoked** before they expire, and they are kept in `localStorage`. A real product
  would use short-lived tokens or `HttpOnly` cookies, with server-side sessions.
- **No rate limiting** on the login endpoint.
- **No pagination.** `GET /api/tasks` returns every match, which is fine for hundreds of tasks.
- **Single process, single SQLite file.** It suits one server, not horizontal scaling.
- **The login-page credentials hint is hard-coded** to the default demo account.
- **No automated test suite in the repository.** The app was verified with end-to-end API and browser
  checks during development, but those scripts are not committed.
