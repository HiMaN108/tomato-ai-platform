# India AI Open, Round 2: Tomato AI Platform

Working notes on the project brief, in our own words. Exact endpoints, header names, field names, numbers and dates are kept as given.

- **Dashboard:** https://indiaaiopen.acciojob.com/aiopen/ (login needed)
- **Rules:** https://acciojob.com/aiopen/rules
- **Track / level:** AI Engineer / Scale
- **Status:** shortlisted for Round 2
- **Checked on:** 22 Dec 2026

## 1. Check these first

| Issue | What the site says | What to do |
|---|---|---|
| **Deadline conflict** | Dashboard: Sun **27 Dec**, 11:59 PM IST. Rules page: **26 Dec**, 11:59 PM. | Aim for 26 Dec. Ask support to confirm. |
| **Links lock on submit** | No changes afterwards. One retry only if they can't open the repo or live link. | Test everything in incognito before submitting. |
| **Mandatory work must be live** | Mandatory items score only if they work on the live link. | Deploy early, not on the last day. |
| **Commit history is read** | Fresh public repo, created after 21 Dec 12 AM, with commits spread over the build days. | Create the repo now and commit daily. |
| **Hosting period** | Live link must stay up until **31 Jan**. | Choose hosting and LLM credits that last. |
| **Free tiers** | The FAQ refers to free tiers listed in the brief, but the brief lists none. | Choose our own. |
| **Walkthrough length** | Dashboard: 20 minutes. Rules page: 15-20 minutes. | Prepare for 20. |

Support: dashboard chat (9 AM-10 PM) or contactus@acciojob.com.

## 2. The problem

Tomato has 40 product teams, each calling 5 LLM providers directly. This causes:

- unpredictable spend
- outages: one provider failure stopped customer support for 3 hours
- no record of which prompt version is live
- customer phone numbers leaking into logs

**Goal:** build one internal, OpenAI-compatible LLM gateway that fixes these, and prove it by running a real agent through it.

## 3. Expected services

| Service | Responsibility |
|---|---|
| Gateway (data plane) | OpenAI-compatible hot path, with streaming and tool calls |
| Control plane + admin UI | Teams, API keys, budgets, routing policies, prompt registry |
| Async trace pipeline | Gateway -> queue -> trace store, without ever blocking a request |
| Eval runner | Background jobs comparing prompt versions and models |
| Reference app | Refund-resolution agent whose LLM calls all go through the gateway |

## 4. Tech stack

Any stack is allowed, with **at least 2 real LLM providers**. The brief's suggestions:

- **Gateway:** Go, Node or Python
- **Control plane:** Postgres
- **Limits and cache:** Redis
- **Semantic cache vectors:** pgvector or Qdrant
- **Traces:** ClickHouse, Postgres or OpenSearch
- **Queue:** Redis Streams, Kafka or SQS

## 5. Required API contract (do not rename anything)

### `POST /v1/chat/completions`

- OpenAI-compatible, supporting `stream: true` and `tools`
- Auth: `Authorization: Bearer <team key>`
- Chaos header: `X-Tomato-Chaos: fail-provider=<name>` makes the gateway treat that provider as failing, for that request only
- An unknown model name (their tests send `"model": "auto"`) must route by the team's policy

### Test hooks

Enable with an env flag, and **make sure it is on in the submitted deployment**.

| Endpoint | Input | Output |
|---|---|---|
| `POST /api/eval/team` | Optional `{"rpm", "budget_inr", "blocked_topics"}` | Creates a team with one key and returns `{"api_key"}` |
| `GET /api/eval/providers` | None | `{"providers": ["<name>", ...]}`, the names the chaos header accepts |

## 6. Requirements

### Mandatory

- [ ] **M1 Gateway**
  - [ ] Chat completions across 2+ providers behind one API
  - [ ] SSE streaming
  - [ ] Tool calls
  - [ ] Per-team API keys
- [ ] **M2 Routing and resilience**
  - [ ] Per-route policy: cheapest, fastest, best quality
  - [ ] Fallback on 429, 5xx and timeouts
  - [ ] Retries with backoff
  - [ ] Circuit breaker
  - [ ] Requests still succeed with the chaos header on
- [ ] **M3 Budgets and rate limits**
  - [ ] Per-team token budget and INR budget
  - [ ] Per-key requests per minute
  - [ ] Clear 429 errors
  - [ ] Usage matches provider token counts
- [ ] **M4 Semantic cache**
  - [ ] Embedding-based matching
  - [ ] Configurable similarity threshold and TTL
  - [ ] Isolated per team
  - [ ] Hit-rate metric
- [ ] **M5 Guardrails**
  - [ ] Redact phone, email, Aadhaar and PAN before the provider call
  - [ ] Redact the same data in logs
  - [ ] Blocked-topics policy
  - [ ] JSON-schema output validation with one automatic repair retry
- [ ] **M6 Prompt registry and evals**
  - [ ] Versioned prompts with variables
  - [ ] Eval datasets
  - [ ] Compare prompt v1 and v2 across 2 models on accuracy, latency and cost
  - [ ] Promote a version without deploying
- [ ] **M7 Observability**
  - [ ] Trace per request: route, provider, tokens, INR cost, latency, cache hit, fallback
  - [ ] Dashboard: p50 and p95 latency, error rate, spend by team
- [ ] **M8 Reference agent**
  - [ ] Refund agent with tools on a mock orders database
  - [ ] Runs through the gateway, with visible traces

### Good to have

- [ ] **G1** Admin UI for teams, keys, budgets and policies
- [ ] **G2** Load test: 50 concurrent streams, gateway overhead p95 under 50 ms excluding provider time, results in the README
- [ ] **G3** Shadow traffic to a candidate model, with a comparison report

### Bonus

- [ ] MCP server over the platform, e.g. for asking which team spent most yesterday
- [ ] A/B routing with online metrics
- [ ] PII detection for Hindi text

## 7. Scoring

| Area | Focus | Points |
|---|---|---:|
| Gateway API | Compatibility, streaming, tool calls | 15 |
| Routing and resilience | Policies, fallback and breaker under chaos tests | 15 |
| Guardrails | Redaction, policy, schema repair | 12 |
| Prompt registry and evals | Versions, comparisons, promotion | 12 |
| Budgets and limits | Accounting, enforcement, errors | 10 |
| Observability | Async traces, dashboard, team spend | 10 |
| Engineering | Deployment, load test, docs, tests | 10 |
| Semantic cache | Hit rate, isolation, no wrong answers | 8 |
| Reference agent | End to end through the gateway | 8 |
| **Core total** | | **100** |
| Bonus | Any bonus feature working live | up to +30 |

- The project score is capped at 100, so bonus points can make up for lost core points.
- Final score: **50% project + 50% AI walkthrough**, ranked within the level.
- Each requirement is scored separately, so partial completion still earns points.
- The rules page also lists problem understanding, build quality, AI judgment and explanation.

## 8. AI walkthrough

One attempt, after submission, with camera and mic on. Be ready to explain:

1. Where the hot path ends
2. How the circuit breaker opens and closes
3. How the cache avoids serving a wrong answer
4. What breaks first at 10x traffic
5. How the code is structured, what broke and how it was fixed
6. Where AI helped, and how its output was checked

## 9. Submission

**Form fields**

- [ ] Public GitHub repository link
- [ ] Live link that works without us running anything
- [ ] Three-line description, max 600 characters (the AI interview starts from this)
- [ ] Declaration: repo is public with both docs, and you built it and understand every line

**Before submitting**

- [ ] Commits spread across the build days
- [ ] No secrets in the repo or its git history
- [ ] Live link works in incognito
- [ ] `README.md`: setup, `.env.example`, test logins, feature status, AI usage log
- [ ] `ARCHITECTURE.md`: diagram, data model, trade-offs
- [ ] Endpoint and tool names match the brief exactly

## 10. Rules

- Solo only. Any AI tool is allowed, but you must understand all the code.
- Copied or shared code, or someone else taking the walkthrough, means disqualification.
- Late submissions are not scored.
- A score re-check can be requested within 48 hours of results.
- Participation is confidential. Companies see your report only if you apply to them.

## 11. Dates (IST)

| Date | Event |
|---|---|
| 21 Dec, 12 AM | Round 2 opened |
| **26 or 27 Dec, 11:59 PM** | Submission deadline (see section 1) |
| 11 Jan | Final results; top 20 win INR 1.2 lakh in cash |
| From 12 Jan | Company interviews |
| 31 Jan | Live link must stay up until this date |

## 12. Referral programme (separate from the project)

- 10 points per new sign-up, 1 point per returning user.
- Top prizes: MacBook Neo (min. 20,000 points), Ray-Ban Meta glasses (10,000), Google Fitbit Air (5,000).
- Ranks 4-10: INR 1,000 voucher. Ranks 11-25: INR 500 voucher. Ranks 26-50: 6-month Job Prep Pass.
- Vouchers for 10 / 30 / 60 referrals: INR 100 / 350 / 750.

## 13. Suggested build order (our plan, not from the site)

| Day | Focus |
|---|---|
| 22 Dec | Repo, schema, M1 with 2 providers, test hooks, first deployment |
| 23 Dec | M2 routing and chaos, M3 budgets and limits, trace queue |
| 24 Dec | M4 cache, M5 guardrails, M7 dashboard |
| 25 Dec | M6 registry and evals, M8 refund agent, G1 admin UI |
| 26 Dec | Load test, docs, one bonus feature, incognito check, submit |
| 27 Dec | Buffer, only if support confirms this deadline |
