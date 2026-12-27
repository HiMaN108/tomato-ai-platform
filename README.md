# Tomato AI Platform

One internal, OpenAI-compatible LLM gateway for Tomato's product teams: it controls spend, survives provider outages, hides personal data and records every request. A refund agent runs on it. Built for India AI Open, Round 2.

**Live:** https://tomato-ai-platform.up.railway.app

[User guide](USER_GUIDE.md) · [Manual test](PROJECT_GUIDE.md) · [Architecture](ARCHITECTURE.md) · [Deploy](deploy/README.md) · [Run locally](RUN_PROJECT.md) · [Testing](testing/README.md)

## Feature status

| | Feature | Status |
|---|---|---|
| M1 | Chat completions on Groq, Gemini and OpenAI, streaming, tools, team keys | Done. OpenAI is not tested with a real key |
| M2 | Cheapest, fastest and best-quality routing, fallback, retries, circuit breaker, chaos header | Done |
| M3 | Token and INR budgets, requests per minute, usage ledger | Done |
| M4 | Semantic cache with threshold, lifetime, team isolation and hit rate | Done |
| M5 | Redaction, blocked topics, JSON schema check with one repair | Done |
| M6 | Prompt versions, datasets, 2 versions × 2 models comparison, promotion and rollback | Done |
| M7 | A trace per request, p50, p95, error rate, spend by team | Done |
| M8 | Refund agent with tools on a mock orders database | Done |
| G1 | Admin screens for teams, keys, budgets and policies | Done |
| G2 | Load test under 50 ms | Done, [results below](#load-test) |
| G3 | Shadow traffic with a comparison report | Done |
| Bonus | MCP server, A/B routing, Hindi personal data | Done |

## Run it

Needs Node 24, PostgreSQL with [pgvector](https://github.com/pgvector/pgvector#installation), and Docker for Redis.

```bash
npm ci
cp apps/api/.env.example apps/api/.env     # then add at least two provider keys
createdb tomato_ai
docker compose up -d redis
npm run model:setup                        # downloads the 23 MB cache model
npm run db:setup                           # creates tables and demo logins
npm run dev
```

Open http://localhost:3000. The API runs on port 8080. More help is in [RUN_PROJECT.md](RUN_PROJECT.md).

## Test logins

| Role | Email | Local password |
|---|---|---|
| Admin | `admin@tomato.test` | `Admin@12345` |
| Team: Customer Support | `support@tomato.test` | `Team@12345` |
| Team: Restaurant Partners | `partners@tomato.test` | `Team@12345` |

To review the [live site](https://tomato-ai-platform.up.railway.app), sign in as Customer Support:

- Email: `support@tomato.test`
- Password: `982ca64f0079568b4d547c0e75f3510284fdb59e594f7f8c`

This demo team has a small budget and sample data only. Start with **Guide** in the menu. The live admin password is not published. To see the admin pages, run the project locally.

## Call the gateway

Create a key on the team's Overview page, then:

```bash
curl -i http://localhost:8080/v1/chat/completions \
  -H "Authorization: Bearer <team key>" -H "Content-Type: application/json" \
  -d '{"model": "auto", "messages": [{"role": "user", "content": "Hello"}]}'
```

Any OpenAI SDK works too: set its base URL to `http://localhost:8080/v1`.

| To try | Do this |
|---|---|
| Fallback | Add `-H "X-Tomato-Chaos: fail-provider=groq"`. The `x-tomato-provider` header shows who answered |
| Cache | Ask "What is the capital of France?", then "What's the capital city of France?". `x-tomato-cache` changes to `hit` |
| Redaction | Ask it to repeat a phone number. The answer shows `[PHONE_1]` |
| Trace | `GET /api/traces/<x-tomato-request-id>` with the same key, or open Activity |
| MCP | Set `MCP_ENABLED=true` and connect a client to `/api/mcp` with a team key |

The Playground page does the first four without code.

## Load test

50 streams at a time, 500 in total, measured on 27 Dec 2026 against the production containers on a laptop. Goal: gateway overhead under 50 ms at p95, without provider time.

| Run | p50 | p95 | Failed |
|---|---|---|---|
| Right after a restart | 5.9 ms | 15.0 ms | 0 |
| Right after another restart | 5.6 ms | 11.9 ms | 0 |
| Warm | 7.7 ms | 13.8 ms | 0 |

**Providers were simulated**, because free plans allow 10 requests a minute. Everything else was real. Repeat it on any deployment, using real provider credit, with `BASE_URL=https://<address> npm --prefix testing run load`.

## Known limits

- Free provider plans are too small for automated grading. Groq's free plan allows 100 requests a day. Use funded accounts.
- "Best quality" uses our own ranking of the models, not a measurement.
- Teams cannot be deleted.
- The Compose setup runs on one server. On Railway, the API and the background worker share one process.

## AI usage log

| Date | AI was used for | How it was checked |
|---|---|---|
| 27 Dec | Animated page guides, the Guide page and plain-language help (Claude Code) | Screens checked by eye on desktop, on a phone width and with reduced motion. The first look showed the new styles were not loading, which the type check and lint had missed |
| 27 Dec | Deployment to Railway (Claude Code) | All 58 black-box tests against the live link. A new check showed that streams were compressed and arrived all at once; fixed. A refund reply said a pending refund was refused; fixed and checked in the browser |
| 27 Dec | Full black-box run on real models (Claude Code) | Two cache tests failed that passed on simulators: fallback answers and answers cut at `max_tokens` were never cached. Fixed, with four new tests, then passed on real models |
| 27 Dec | Dated model prices (Claude Code) | A test at the second the price changes. Google's pricing page confirmed that Gemini 3.6 Flash doubles on 1 Jan |
| 27 Dec | Production install (Claude Code) | Ran the full stack in containers. The first install failed because a database script could not run, so the start-up job now creates the login itself. Then: all black-box tests, password rotation, a restored backup |
| 27 Dec | Evaluations and refund agent on real models (Claude Code) | Real calls showed two faults the simulators hid: provider rate limits counted as wrong answers, and refund replies promised things we cannot do. Both fixed and repeated on real models |
| 27 Dec | Cache matching, cached streams, lower overhead (Claude Code) | 24 paraphrases and 26 trap pairs. The old rules matched 1 of 16 new paraphrases. The first rewrite matched some traps, which were added as tests before the fix |
| 27 Dec | Review of guardrails, cache, prompts, evaluations, agent, experiments, MCP and all screens (Claude Code) | Black-box and integration tests, and screenshots of each screen checked by eye |
| 23 Dec | Traces, metrics and the Activity page (Claude Code) | Live tests compare each trace with its answer; ledger and traces compared in SQL; Redis stopped during live requests; screens checked in a browser |
| 23 Dec | Rate limits, budgets, usage ledger (Claude Code) | Tests on a real Redis with simultaneous requests; ledger compared with provider token counts; Redis stopped during live requests |
| 23 Dec | Routing, fallback, retries, circuit breaker (Claude Code) | Unit tests with simulated failures, and chaos tests against real providers. Viewing the admin screen showed test teams burying real ones, now separated |
| 22 Dec | Gateway and provider adapters (Claude Code) | Real calls to Groq and Gemini, which exposed two bugs the fake provider missed: streams returned 201, and Gemini rejected `seed` |
| 22 Dec | Planning, project setup, logins and dashboards, test suites (Claude Code) | Automated tests, and a check of the screens in a browser |
