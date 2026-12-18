# TaskFlow (rebuild)

A task management dashboard: React frontend, Express API and SQLite database in one container.

## Run it

```bash
docker compose up --build -d     # open http://localhost:3210
```

Sign in with `admin@taskflow.com` / `Admin123!`. Data is kept in a Docker volume, so it survives
`docker compose down` and rebuilds. `docker compose down -v` deletes it. Settings are optional: see `.env.example`.

Without Docker (needs Node 22.18 or newer):

```bash
cd client && npm ci && npm run build
cd ../server && npm ci && npm start     # open http://localhost:3000
```

For development, run `npm run dev` in both `server/` and `client/`, then open http://localhost:5173.
Run the API tests with `npm test` in `server/`.

## What I built

- Sign-in with signed tokens. Every other page and API route needs a valid token.
- Dashboard: totals, status distribution, recent tasks, upcoming deadlines. All calculated with SQL.
- Tasks: create, edit, delete with confirmation, search, status and priority filters, due-date sort, empty states.
- REST API with validation, correct status codes and one response format.
- SQLite with 12 sample tasks on first run only.
- API tests and a Docker Compose setup.

## Decisions

| Decision | Why | Trade-off |
| --- | --- | --- |
| API first, then UI, then Docker | Every screen depends on the API | UI polish came last |
| Same API contract as the document | It is the specification | – |
| One container serves the API and UI | One origin, so no CORS, and one thing to deploy | They can't be scaled separately |
| Node's built-in SQLite, no ORM | One table needs only a few queries, and nothing native to compile | I write the SQL by hand |
| TypeScript run directly by Node | No server build step | Needs Node 22.18+ |
| Zod for validation | All rules in one place, and it reports every bad field at once | One more dependency |
| Rules checked in the form, API and database | Form gives fast feedback, API decides, database is the safety net | Rules are repeated |
| Filters kept in the URL | Refresh, back and shared links work | – |
| Browser sends its own date to the dashboard | "Overdue" matches the user's day, not the server's | – |
| Native `<dialog>` for modals | Focus handling and Escape come for free | – |

**Left out on purpose:** the Settings page, the top-bar search and the `/` shortcut. The test brief doesn't list them,
so I spent the time on the core features. The reset endpoint exists in the API but has no button.

## Next steps

1. Settings page, and browser tests for the main flows.
2. Pagination for large lists.
3. Rate limiting on login, and `HttpOnly` cookies instead of `localStorage`.
4. Real user accounts with hashed passwords.
