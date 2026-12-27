# Architecture

An OpenAI-compatible LLM gateway for Tomato's product teams, with dashboards, prompt and evaluation tools, and a refund agent that uses it. The [README](README.md) covers setup and results.

```
                    browser, apps, MCP clients
                               │ HTTPS, one public address
                          ┌────▼────┐
                          │  Caddy  │
                          └─┬─────┬─┘
            /v1/*, /api/*   │     │  pages
                   ┌────────▼─┐ ┌─▼───────┐
                   │   api    │◄┤   web   │  Next.js dashboards
                   │ gateway, │ └─────────┘
                   │ control, │
                   │  agent   ├───────────► Groq / Gemini / OpenAI
                   └─┬──────┬─┘                    ▲
   limits, budgets,  │      │  config, vector      │ evaluation calls
   usage and trace   │      │  cache, sessions     │
   streams           ▼      ▼                      │
                 ┌───────┐ ┌──────────────────┐    │
                 │ Redis │ │ Postgres+pgvector│    │
                 └───┬───┘ └────▲─────────────┘    │
                     │     ┌────┴─────┐            │
                     └────►│  worker  ├────────────┘
                           └──────────┘  traces, ledger, evaluations
```

| Process | Owns | If it dies |
|---|---|---|
| `api` | `/v1/*`: routing, limits, guardrails, cache. `/api/*`: logins, teams, keys, prompts, refund agent, MCP | Chat stops, so it keeps no state that a restart loses |
| `worker` | Writes traces and usage to Postgres, runs evaluations | Chat continues. Events wait in Redis |
| `web` | Next.js dashboards | Only the dashboards stop |

One NestJS codebase starts as either process, chosen by `SERVICE_ROLE`. The API can be split further into `gateway`, `control` and `agent`. With no role set, one process does everything, which is what local development uses.

## Repository

```
apps/api    NestJS: one folder per feature in src/modules
apps/web    Next.js: login, admin and team dashboards
deploy/     Production guide, Caddy settings
testing/    Black-box tests, load test, simulated providers
plan/       Decisions and build order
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
3. Redact PII in every message, including tool arguments and results
4. Rank the models by policy
5. Check requests per minute, then reserve budget, atomically in Lua
6. Apply blocked topics to the redacted text
7. Look up the cache
8. Call the provider, with retry, fallback and circuit breaker
9. Validate against the JSON schema, with one repair retry
10. Respond. **The hot path ends here.**
11. Afterwards: settle cost, emit the trace, write the cache

## Core behaviour

### Routing

- A known model name uses that model, then equivalents as fallbacks.
- Any other name, including `auto`, uses the team's policy.
- A policy name as the model, such as `fastest`, uses that policy for one request.
- `cheapest`: catalogue price, assuming three input tokens per output token. Announced price changes carry a start date, so they apply on the day.
- `fastest`: moving average of measured time. Measurements older than 5 minutes are dropped, so a slow model gets another chance.
- `best_quality`: a fixed ranking in the model catalogue. It is our own estimate, not a measurement.

### Retry and fallback

| Failure | Action |
|---|---|
| 429 | Next provider immediately; pause that model for `Retry-After`, up to 60 s. Does not count as a breaker failure. |
| 5xx, network, timeout | Next provider. If all fail, up to two more rounds with jittered backoff |
| 400 | No retry: it is the caller's error. Exception: the model wrote an invalid tool call or JSON |
| 413 | Next model, which may accept longer input |
| Provider 401 or 402 | Next provider. The failure is logged and shows in the trace |

No new attempt starts after 30 seconds. One attempt may take 10 s to its first chunk, or 18 s for a full answer. After a failure, another company is tried before another model of the same one. For streams, fallback is possible **only before the first chunk is sent**. After that, the client gets an error event, because joining two models' answers would corrupt the output.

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
- Classifier, repair and shadow calls are charged to the team. Embeddings run on our own CPU and cost nothing.
- Disconnected streams are still settled. Missing usage is estimated and flagged.
- Known limits: a team can overshoot by the error in its estimates plus one request. Tokens used by a provider attempt that timed out are not charged.

### Guardrails

- PII becomes typed placeholders such as `[PHONE_1]`, and is not restored in the reply.
- Aadhaar matches on format, not only checksum: test data often uses invalid numbers, and a missed leak is worse than a false match.
- Order IDs must survive redaction. This has its own tests.
- Blocked topics: keywords first, then a small classifier model, only for teams with a policy. If the classifier is unavailable, the request is refused.
- Logs use an allow-list of fields. Raw bodies are never logged.

- Hindi: Devanagari digits and spoken number words count as numbers.
- A JSON schema is checked before any byte is sent, even for streams. One repair is tried, then the request fails with 502.

### Semantic cache

Similar meaning is not the same as the same question: "laptop under 1000" and "laptop under 3000" embed close together. So similarity alone never decides. A hit needs all of these:

1. Same team, route, model, system prompt and parameters
2. The same **critical words** after harmless rewording is removed: "What's the capital city of France?" and "Tell me the capital of France" agree, while a different name, number, negation or order of words does not
3. Similarity at or above the team's threshold, 0.85 by default, from a local MiniLM model
4. One question, temperature 0 or unset, no tools, no JSON format, no personal data, and nothing that changes with time, such as "today"

Rule 2 is an indexed lookup, so the embedding model runs only when a real candidate exists. On our 24 paraphrases and 26 trap pairs, this gives 20 hits and no wrong ones. A lookup slower than 40 ms counts as a miss.

Fallback answers are reused for `cheapest` and `fastest`, because the cache matters most while a provider is down. They are not reused when the caller named a model or wants the best one. An answer cut at `max_tokens` is reused only for the same limit, and still reports `length`. Each entry records which model wrote it.

The cost of this design is missed savings: unusual rewording goes to a provider.

### Prompts and evaluations

- Versions never change. Promotion moves one pointer, so rollback is the same operation, and each move is kept as history.
- An evaluation runs two versions on two models through the real gateway, with cache and fallback off.
- Rate limits, ours or the provider's, pause the run. They do not count as wrong answers. Calls that a provider may have charged for are never repeated.

### Experiments

- **Shadow:** a sampled answer is compared with a second model in the background. The customer never waits for it.
- **A/B:** a sampled share is answered by the candidate, with time, cost and error rate for each side.
- Requests with personal data, streams, tools and JSON output are excluded.

### Refund agent

The model chooses which tool to call. The code decides everything that matters: the order, the amount, eligibility, and whether a person approved. One refund per team and order is enforced by a unique key in the database.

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

`GET /api/traces/<request-id>` with the same team key returns that team's trace. Send `"cache": false` in the body to skip the cache, or `"prompt": {"name", "version", "variables"}` to use a registry prompt.

`POST /api/mcp` is a read-only MCP server with two tools, `team_spend` and `gateway_health`. A team key sees its own team, and the admin token sees all.

Error codes: `rate_limit_exceeded` (429), `budget_exceeded` (429), `content_policy_violation` (400), `invalid_api_key` (401), `all_providers_failed` (503), `policy_unavailable` (503, the topic check could not run), `invalid_model_output` (502).

## Data model

| Group | Tables |
|---|---|
| Tenancy | `teams` (limits and policies), `users`, `sessions` (token hash), `api_keys` (hash and prefix only) |
| Usage | `usage_ledger` (append-only, no foreign keys, stores the exchange rate used), `traces` (attempts are a JSON column, because they are only read together) |
| Cache | `cache_entries` (team, scope hash, critical-words hash, vector, expiry) |
| Prompts | `prompts`, `prompt_versions` (immutable), `prompt_deployments` (history) |
| Evaluations | `datasets`, `dataset_items`, `eval_runs`, `eval_results` |
| Experiments | `traffic_experiments` |
| Agent | `refund_demo.orders`, `refund_demo.refunds`, in a separate schema |

Models and prices live in code, in `catalogue.ts`: a price change is reviewed like any other change.

The API and worker connect as a login that cannot change the schema. Only the start-up job, which runs the migrations, connects as the owner.

## Trade-offs

| Choice | What we gain | What we give up |
|---|---|---|
| Breakers and latency in each process's memory | No shared state on the hot path | Each replica learns about an outage by itself |
| Traces in Postgres | One database to run and back up | It will be the first thing to hurt at scale |
| Fail open when Redis is down | Customers still get answers | Rate limits are counted per process meanwhile |
| Fail closed when the topic check is down | A blocked topic never slips through | Teams with a topic policy get 503 meanwhile |
| Personal data is not restored in replies | Nothing to leak from a lookup table | The reply says `[PHONE_1]` |
| Cache compares words as well as meaning | No wrong answers on our trap set | Fewer hits |
| Compose on one server | Simple to run and explain | The server is a single point of failure |

## When dependencies fail

| Down | Behaviour |
|---|---|
| Redis | Requests continue. Rate limits are counted in memory, budgets are read from Postgres, and usage is written straight to Postgres. |
| Postgres | Cached config continues; unknown keys get 503; cache is bypassed |
| Embeddings | Cache bypassed, answers come from providers |
| All providers | 503 with a clear code |

## Protecting our own money

- Eval teams get a budget of ₹25 when none is supplied.
- Team creation is limited per IP address.
- A daily cap for all teams together (`DAILY_CAP_INR`) refuses calls once reached, with 429 `daily_cap_reached`.
- Provider accounts are prepaid with auto-recharge off.

## At 10x traffic

The load test (50 streams at once, simulated providers) stays under 20 ms at p95, so the gateway itself is not the first limit. We expect Postgres trace writes and dashboard percentiles to hurt first. We have not tested that. Next steps: partition traces by day, add hourly rollups, then ClickHouse.
