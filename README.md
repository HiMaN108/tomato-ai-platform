# Tomato AI Platform

An internal, OpenAI-compatible LLM gateway for Tomato's product teams. Built for India AI Open, Round 2.

**Status:** dashboards and logins work. The gateway is next. See [the build plan](plan/03-BUILD-PLAN.md).

## Run it

Needs Node 24 and PostgreSQL.

```bash
npm install
cp apps/api/.env.example apps/api/.env     # change DATABASE_URL if needed
createdb tomato_ai
npm run db:setup                           # creates tables and demo logins
npm run dev
```

Stop `npm run dev` before running `db:setup` again: both rebuild the backend.

Open http://localhost:3000. The backend runs on port 8080.

## Test logins (local)

| Role | Email | Password |
|---|---|---|
| Admin | `admin@tomato.test` | `Admin@12345` |
| Team: Customer Support | `support@tomato.test` | `Team@12345` |
| Team: Restaurant Partners | `partners@tomato.test` | `Team@12345` |

## Checks

```bash
npm run lint && npm test && npm run build
cd testing && BASE_URL=http://localhost:3000 npm run test:dashboard
```

More in [testing](testing/README.md).

## Layout

| Folder | Contents |
|---|---|
| `apps/api` | NestJS backend |
| `apps/web` | Next.js dashboards |
| `testing` | Black-box tests, run against any URL |
| `plan` | Decisions, architecture, build order |

## AI usage log

| Date | AI was used for | How it was checked |
|---|---|---|
| 22 Dec | Planning, project setup, logins and dashboards, test suites (Claude Code) | Automated tests, and a check of the screens in a browser |
