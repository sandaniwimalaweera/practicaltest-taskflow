# TaskFlow – rebuild

My rebuild of the TaskFlow task management dashboard for the Associate Software Engineer practical test.

**The app is in [`taskflow/`](taskflow/).** Its [README](taskflow/README.md) covers how to run it, what I built,
my decisions and why, and what I would do next.

## Quick start

```bash
cd taskflow
docker compose up --build -d
```

Open http://localhost:3210 and sign in with `admin@taskflow.com` / `Admin123!`.

## Stack

React 19 + TypeScript + Vite + Tailwind CSS · Node.js 24 + Express 5 + Zod · SQLite (built-in `node:sqlite`) ·
JWT auth (`jsonwebtoken`) · Docker Compose · API tests with Node's built-in test runner (`cd taskflow/server && npm test`).

## Repository layout

```
taskflow/
  client/   React app (pages, components, API client)
  server/   Express API (routes, validation, SQL repository, auth) and tests
  Dockerfile, docker-compose.yml
```

My first, simpler attempt (plain JavaScript) is in the git history; see `git log`.
