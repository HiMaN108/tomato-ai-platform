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

## Results on 27 Dec 2026

| Suite | Result | Providers |
|---|---|---|
| Unit tests (`npm test` in the root) | 121 passed | None |
| Black-box suites | 58 passed against the live link | Real Groq and Gemini |
| Black-box suites | 58 passed locally | Real Groq and Gemini |
| Black-box suites | 58 passed, also against the production containers | Simulated |
| Integration tests in `local/` | 21 passed | Simulated |
| Self-test | Passed: the suites catch every feature it breaks | Fake server |

On the live link, the only later change was the wording of the refund agent's prompt, checked in the browser. On real models, the suites ran one at a time with a pause between them, because Groq's free plan allows 10 requests a minute. Resilience and guardrails ran just before the last cache change, the others after it. The refund agent and an evaluation were tried on real models in the browser.

`npm run selftest` uses a fake server in `selftest/`, which is never deployed. It proves two things: the tests pass on correct behaviour, and they fail when a feature is broken.

## Run everything without provider cost

Only the providers are simulated. The database, Redis, gateway and dashboards are real. Create the database once with `createdb tomato_ai_qa_1226`, then use one terminal for each server:

```bash
npm run qa:setup                         # tables and demo logins
npm run qa:providers                     # terminal 1
npm run qa:api                           # terminal 2, port 8081
npm run qa:web                           # terminal 3, optional, port 3000

node --test --test-concurrency=1 testing/local/*.test.mjs   # takes over a minute
npm run qa:pairs                                            # cache matches and traps
cd testing && BASE_URL=http://127.0.0.1:8081 npm test
```

To test the production containers the same way, run `node testing/local/containers.mjs build`, then `start`. They listen on port 3100. Set `QA_PROJECT` and `QA_CONTAINER_PORT` to run a second copy.

## Test data

Each dashboard run leaves two teams named `Test …` and one revoked key in the database, because teams cannot be deleted yet. The suite uses the seeded logins; set `ADMIN_EMAIL`, `ADMIN_PASSWORD` and `TEAM_PASSWORD` if yours differ.

## Not covered here

- M6 prompts and evals, M8 agent and experiments: covered by the integration tests in `local/`, not by the black-box suites
- Breaker timing, and budget totals against provider usage: tested inside the gateway code
- Tests that check `x-tomato-*` headers, traces or error codes use our own conventions, listed in `ARCHITECTURE.md`. The graders' checks may differ.
