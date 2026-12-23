# Architecture

```
                     one public origin
 client ───────────────► GATEWAY ──────────► OpenAI / Groq / Gemini
                          │  │  │
      /api/*, UI (proxy)  │  │  └─ Redis: limits, budgets, streams
              ┌───────────┘  └──── Postgres: config, vector cache
              ▼                          ▲
        CONTROL PLANE ───────────────────┤
        admin API + UI                   │
                                         │
        WORKER: traces, usage, evals ────┘
                                  (evals call the gateway)

        AGENT: refund app ──► calls the gateway like any other team
```

| Service | Owns | If it dies |
|---|---|---|
| `gateway` | `/v1/*`, routing, limits, guardrails, cache | Platform is down, so it stays stateless and can be replicated |
| `control` | `/api/*`: logins, teams, keys, prompts, eval hooks | `/v1` keeps working from cached config |
| `web` | Next.js dashboards | Only the UI is affected |
| `worker` | Stream consumers, eval jobs | Events wait in Redis and are processed later |
| `agent` | Refund app and mock orders database | Only the demo is affected |

`gateway`, `control`, `worker` and `agent` are entry points of one NestJS codebase, so they share modules but run separately. Today `gateway` and `control` run together in one process.

In production the gateway holds the public address and proxies `/api` to `control` and pages to `web`, so chat traffic takes no extra hop. In development, open Next.js on port 3000: it forwards `/api` to port 8080.

## Repository

```
apps/api    NestJS: one folder per feature in src/modules
apps/web    Next.js: login, admin and team dashboards
plan/  testing/  README.md  ARCHITECTURE.md
```

## Dashboard access

| Role | Sees | Team comes from |
|---|---|---|
| `admin` | All teams, creates teams and their logins | None |
| `member` | Only their own team and its keys | The session, never the request |

Every API route needs a login unless marked `@Public()`. The gateway uses team API keys, which are separate from dashboard logins.

## Hot path

1. Authenticate: SHA-256 of the key, short in-memory cache, invalidated by Redis pub/sub
2. Validate the body and resolve any registry prompt and its variables
3. Check requests per minute, then reserve budget, atomically in Lua
4. Redact PII in every message, including tool arguments and results
5. Apply blocked topics to the redacted text
6. Look up the cache: exact hash, then semantic
7. Choose candidates from policy, required capabilities and breaker state
8. Call the provider, with retry and fallback
9. Validate against the JSON schema, with one repair retry
10. Respond. **The hot path ends here.**
11. Afterwards: settle cost, emit the trace, write the cache

## Core behaviour

### Routing

- A known model name uses that model, then equivalents as fallbacks.
- Any other name, including `auto`, uses the team's policy.
- A policy name as the model, such as `fastest`, uses that policy for one request.
- `cheapest`: catalogue price, assuming three input tokens per output token.
- `fastest`: moving average of measured time. Measurements older than 5 minutes are dropped, so a slow model gets another chance.
- `best_quality`: our own estimate for now, to be replaced by our eval scores.

### Retry and fallback

| Failure | Action |
|---|---|
| 429 | Next provider immediately; pause that model for `Retry-After`, up to 60 s. Does not count as a breaker failure. |
| 5xx, network, timeout | Next provider. If all fail, up to two more rounds with jittered backoff |
| 400 | No retry: it is the caller's error. Exception: the model wrote an invalid tool call or JSON |
| 413 | Next model, which may accept longer input |
| Provider 401 or 402 | Next provider, and raise an alert |

No new attempt starts after 30 seconds. One attempt may take 10 s to its first chunk, or 30 s for a full answer. After a failure, another company is tried before another model of the same one. For streams, fallback is possible **only before the first chunk is sent**. After that, the client gets an error event, because joining two models' answers would corrupt the output.

### Circuit breaker

- One per provider and model, in memory in each replica.
- Opens at 50% failures over 30 seconds with at least 5 calls.
- After 15 seconds, allows one probe: success closes it, failure reopens it.
- Chaos requests use a **separate breaker per team**, so tests can show it opening without harming real traffic. The header accepts several names separated by commas. An unknown name gets a 400 that lists the valid ones.
- When every model is paused, requests fail at once with 503.
- The admin dashboard shows each model's state.

### Budgets

- Budgets are per calendar month in Indian time. Requests per minute use a sliding window per key.
- A request is admitted while money spent plus money held is below the budget. Its estimate is then held, and replaced by the provider's reported usage afterwards.
- Money is counted in whole micro-rupees. Reasoning tokens that a provider counts only in the total are charged as output.
- Held amounts expire after 10 minutes, so a crash cannot lock a budget.
- A Lua script updates the counter and appends the usage event together, so spend and ledger cannot drift apart.
- Classifier, embedding and repair calls will be charged to the team too, once they exist.
- Disconnected streams are still settled. Missing usage is estimated and flagged.
- Known limits: a team can overshoot by the error in its estimates plus one request. Tokens used by a provider attempt that timed out are not charged.

### Guardrails

- PII becomes typed placeholders such as `[PHONE_1]`, and is not restored in the reply.
- Aadhaar matches on format, not only checksum: test data often uses invalid numbers, and a missed leak is worse than a false match.
- Order IDs must survive redaction. This has its own tests.
- Blocked topics: keywords first, then a small classifier model, only for teams with a policy. If the classifier is unavailable, the request is refused.
- Logs use an allow-list of fields. Raw bodies are never logged.

### Traces

- The gateway writes to a bounded memory buffer that feeds a Redis Stream. If full, it drops the trace and counts the drop. It never waits.
- The worker batches inserts, keyed on `request_id`, so a replay is harmless.
- If Redis is down, batches go straight to Postgres. If both are down, up to 5,000 traces wait in memory.
- A trace holds no message text. It lists every attempt with its result and time.
- Requests that fail validation or authentication have no trace.
- Error rate = failed / (answered + failed). Refusals over a limit are counted apart, because the gateway did its job.
- Percentiles are for answered requests, until the last word. Money on the dashboard comes from the ledger, never from traces.
- Traces are deleted after 30 days. The ledger is kept.

## Our additions to the contract

Added without changing anything required:

| Response header | Meaning |
|---|---|
| `x-tomato-request-id` | Trace ID |
| `x-tomato-route` | The policy used, or `model:<name>` |
| `x-tomato-provider` | Provider that answered (`cache` on a hit) |
| `x-tomato-cache` | `hit`, `miss` or `bypass` |
| `x-tomato-fallback` | `true` or `false` |
| `x-tomato-overhead-ms` | Gateway time before the first byte, excluding providers |

`GET /api/traces/<request-id>` with the same team key returns that team's trace.

Error codes: `rate_limit_exceeded` (429), `budget_exceeded` (429), `content_policy_violation` (400), `invalid_api_key` (401), `all_providers_failed` (503).

## Data model

| Group | Tables |
|---|---|
| Tenancy | `teams`, `users`, `sessions`, `api_keys` (hash and prefix only), `policies` |
| Catalogue | `providers`, `models` (capabilities), `model_prices` (dated) |
| Usage | `usage_ledger` (append-only, no foreign keys, stores the exchange rate used), `traces` (attempts are a JSON column, because they are only read together) |
| Cache | `cache_entries` (team, scope hash, vector, critical tokens, expiry) |
| Prompts | `prompts`, `prompt_versions` (immutable), `prompt_deployments` (live version, history) |
| Evals | `datasets`, `dataset_items`, `eval_runs`, `eval_results` |
| Agent | `orders`, `refunds` (idempotency key), in a separate schema |

Promotion changes one pointer, so rollback is the same operation.

## When dependencies fail

| Down | Behaviour |
|---|---|
| Redis | Requests continue. Rate limits are counted in memory, budgets are read from Postgres, and usage is written straight to Postgres. |
| Postgres | Cached config continues; unknown keys get 503; cache is bypassed |
| Embeddings | Cache bypassed after a short timeout |
| All providers | 503 with a clear code |

## Protecting our own money

- Eval teams get a budget of ₹25 when none is supplied.
- Team creation is limited per IP address.
- A daily cap for all teams together (`DAILY_CAP_INR`) refuses calls once reached, with 429 `daily_cap_reached`.
- Provider accounts are prepaid with auto-recharge off.

## At 10x traffic

Postgres trace writes and dashboard percentiles are expected to hurt first. Next steps: partition traces by day, add hourly rollups, then ClickHouse. The load test must confirm or correct this.
