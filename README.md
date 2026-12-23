# Tomato AI Platform

An internal, OpenAI-compatible LLM gateway for Tomato's product teams. Built for India AI Open, Round 2.

**Status:** dashboards, logins, the gateway, routing, fallback, rate limits, budgets, traces and metrics work. Guardrails and caching are next. See [the build plan](plan/03-BUILD-PLAN.md).

## Run it

Needs Node 24, PostgreSQL and Docker (for Redis).

```bash
npm install
cp apps/api/.env.example apps/api/.env     # change DATABASE_URL if needed
# add at least two provider keys to apps/api/.env
createdb tomato_ai
docker compose up -d                       # Redis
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

## Call the gateway

Create a key in the team dashboard, then:

```bash
curl http://localhost:8080/v1/chat/completions \
  -H "Authorization: Bearer <team key>" -H "Content-Type: application/json" \
  -d '{"model": "auto", "messages": [{"role": "user", "content": "Hello"}]}'
```

It also works with any OpenAI SDK: set the base URL to `http://localhost:8080/v1`.

To see fallback, add `-i -H "X-Tomato-Chaos: fail-provider=groq"` and look at the `x-tomato-provider` header.

Each answer has an `x-tomato-request-id` header. See what happened to it on the Activity page, or with the same key:

```bash
curl http://localhost:8080/api/traces/<request id> -H "Authorization: Bearer <team key>"
```

## Checks

```bash
npm run lint && npm test && npm run build  # tests need Redis running
cd testing && BASE_URL=http://localhost:3000 npm run test:dashboard
BASE_URL=http://localhost:8080 npm run test:contract     # calls real models
BASE_URL=http://localhost:8080 npm run test:resilience   # calls real models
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
| 23 Dec | Traces, metrics and the Activity page (Claude Code) | Live tests compare each trace with its answer; ledger and traces compared in SQL; Redis stopped during live requests; screens checked in a browser |
| 23 Dec | Rate limits, budgets, usage ledger (Claude Code) | Tests on a real Redis with simultaneous requests; ledger compared with provider token counts; Redis stopped during live requests |
| 23 Dec | Routing, fallback, retries, circuit breaker (Claude Code) | Unit tests with simulated failures, and chaos tests against real providers. Viewing the admin screen showed test teams burying real ones, now separated |
| 22 Dec | Gateway and provider adapters (Claude Code) | Real calls to Groq and Gemini, which exposed two bugs the fake provider missed: streams returned 201, and Gemini rejected `seed` |
| 22 Dec | Planning, project setup, logins and dashboards, test suites (Claude Code) | Automated tests, and a check of the screens in a browser |
