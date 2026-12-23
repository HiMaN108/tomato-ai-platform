# Testing

Black-box tests for the gateway. They use only HTTP, like the graders, so the same tests run against local and live. Needs Node 22 or later; nothing to install.

```bash
cd testing
npm run selftest                                  # check the tests themselves, no gateway needed
BASE_URL=http://localhost:8080 npm test           # everything, local
BASE_URL=https://<live-link> npm test             # everything, live
BASE_URL=https://<live-link> npm run load         # 50 concurrent streams
```

| Command | Covers |
|---|---|
| `npm run test:contract` | M1: auth, response shape, streaming, tool calls, eval hooks |
| `npm run test:resilience` | M2: fallback with each provider failing |
| `npm run test:limits` | M3: requests per minute, INR budget, team separation |
| `npm run test:guardrails` | M5: PII, blocked topics, JSON schema. M7: trace fields |
| `npm run test:traces` | M7: traces, metrics, separation between teams. Needs the demo logins |
| `npm run test:cache` | M4: hits, near-miss traps, team isolation |
| `npm run test:dashboard` | Admin and team logins, roles, team separation, key handling |
| `npm run load` | G2: p95 gateway overhead |

**These call real models on a real gateway and cost a little credit.** Load settings: `CONCURRENCY`, `REQUESTS`, `BUDGET_INR`.

## What passes today

`npm run test:dashboard`, `npm run test:contract`, `npm run test:resilience`, `npm run test:limits` and `npm run test:traces` pass. The other suites cover features that are not built yet, so they fail.

On free provider tiers, wait a minute between runs: Groq allows 10 requests a minute. `npm run selftest` uses a fake server in `selftest/`, which is never deployed. It proves two things: the tests pass on correct behaviour, and they fail when a feature is broken.

## Test data

Each dashboard run leaves two teams named `Test …` and one revoked key in the database, because teams cannot be deleted yet. The suite uses the seeded logins; set `ADMIN_PASSWORD` and `TEAM_PASSWORD` if yours differ.

## Not covered here

- M6 prompts and evals, M8 agent, dashboard and token budgets: tests come with those features
- Breaker timing, and budget totals against provider usage: tested inside the gateway code
- Tests that check `x-tomato-*` headers, traces or error codes use our own conventions, listed in `plan/02-ARCHITECTURE.md`. The graders' checks may differ.
