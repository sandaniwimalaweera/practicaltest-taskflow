# TaskFlow (replica)

A from-scratch rebuild of the TaskFlow task dashboard. I worked from `SYSTEM_OVERVIEW.md` and the live system.

## How to run

**Docker (recommended):**
```bash
cp .env.example .env        # optional, defaults work without it
docker compose up -d --build
# open http://localhost:3210  and sign in: admin@taskflow.com / Admin123!
```
Data is stored in the named volume `taskflow_taskflow-data`. It survives restarts, rebuilds and `docker compose down`. Only `docker compose down -v` deletes it.

**Without Docker** (Node 22.5+; built with Node 24):
```bash
npm install
npm start                   # http://localhost:3000
```

## What I built

- **Sign-in:** one demo account from env vars. Tokens are stateless and HMAC-signed, with a 12 h expiry. Every page except `/login` needs a token. Any 401 signs the user out and shows "Your session has expired", and after signing in they go back to the page they asked for.
- **Dashboard:** Total, Completed, In Progress and Pending cards that link to the filtered task list. Also shows recent tasks, status distribution with completion rate and overdue count, and upcoming deadlines (open tasks due within 7 days, overdue included). Everything comes from one `GET /api/dashboard/stats` call, computed in SQL.
- **Tasks:** list, create and edit in a modal, delete with a confirmation dialog (focus starts on Cancel). Also search by title (300 ms debounce), status and priority filters, due-date sort, and two empty states ("no tasks yet" and "no matches"). Filters live in the URL. Older list requests are cancelled with `AbortController`. The edit modal re-reads the task before editing.
- **Settings:** profile, API health, and Reset demo data.
- **API** (matches the contract in SYSTEM_OVERVIEW §3.3):
  - Endpoints: `GET /api/health`, `POST /api/auth/login`, `GET /api/auth/me`, `GET/POST /api/tasks`, `GET/PUT/DELETE /api/tasks/:id`, `GET /api/dashboard/stats`, `POST /api/system/reset-demo-data`.
  - Success responses look like `{ success: true, data, meta? }`. Errors look like `{ success: false, error: { code, message, details: [{ field, message }] } }`.
  - Status codes: 200, 201 (with a `Location` header), 400 (validation, bad id, bad JSON), 401, 403, 404, 413, 500.
- **Validation** is enforced in three places: the browser, the API, and SQLite CHECK constraints.
  - Title: 3–120 characters.
  - Description: up to 1000 characters.
  - Status and priority: must be one of the allowed values.
  - Due date: required, and must be a real calendar date.
  - Assigned to: 2–80 characters, with extra whitespace collapsed.
- **Data:** SQLite in WAL mode. The first run seeds 12 sample tasks, with due dates relative to that day. An `app_meta.seeded_at` row stops it re-seeding later.
- **Deployment:** Dockerfile and Compose with a non-root user, a health check, a named volume, `restart: unless-stopped`, `init: true` and log rotation.

## Decisions and why

1. **I read the spec before writing the full API.** I scaffolded a generic API first. Once I read SYSTEM_OVERVIEW.md, I changed it to match: camelCase fields, the error envelope with `code` and `details[]`, stateless tokens, a full-replacement `PUT`, and the exact validation limits. The doc and the live system are the specification, so matching the contract mattered more than my own preferences.
2. **Node 24 and Express with the built-in `node:sqlite`.** This is the same choice as the original. There's no native module to compile, so `npm install` and the Docker build stay simple and fast. Express is the only runtime dependency.
3. **A vanilla-JS single-page app instead of React and Vite.** With 40 minutes, skipping a build toolchain saved setup time and makes the Docker image one stage simpler. It keeps the same features: client routing, URL-state filters, modals, and a central API client with a global 401 handler. The trade-off is less component reuse, so I'd move to React if the app grew.
4. **Stateless HMAC tokens, as the spec describes.** This needs no session table. If `AUTH_SECRET` isn't set, the app generates a secret and stores it in `app_meta`, so restarts don't sign users out.
5. **Safe SQL.** Every query uses parameters. The `ORDER BY` column comes from a whitelist, and `LIKE` wildcards in search input are escaped.
6. **Layered backend in fewer files:** `config`, `db`, `seed`, `auth`, `validation`, `taskRepository`, `errors` and `server`. The repository is the only place that holds SQL and converts snake_case rows to camelCase. Errors are thrown as `ApiError` and formatted in one error handler.

## What I'd do next

- Add automated tests: API integration tests with supertest for every status code and validation rule, plus a couple of Playwright flows.
- Build the remaining Settings preferences, such as the upcoming-deadlines window (`days`) stored in `localStorage`, and the top-bar global search.
- Add rate limiting on login, and use HttpOnly cookies instead of `localStorage` tokens.
- Add pagination for large task lists.
- Move the frontend to React components if it grows.
