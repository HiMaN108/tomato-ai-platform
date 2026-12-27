# Decisions

Prices and limits were read on 22 Dec 2026. "Unverified" means no official page confirmed it.

## 1. Problems found in the brief

| Finding | Consequence |
|---|---|
| The rules page says 26 Dec, 11:59 PM IST, and late work is not scored. | **26 Dec is the deadline.** 27 Dec is not in the plan. |
| `POST /api/eval/team` must be on, public and unauthenticated until 31 Jan. | Anyone can create a team and spend our money. We need default budgets, a creation limit and a global daily cap. |
| The chaos header applies to "that request only". | Chaos failures must never open the breaker used by real traffic. |
| Tests use one live link for `/v1/*`, `/api/*` and the UI. | One public origin. |
| Redaction and semantic caching conflict: after redaction, two customers' prompts can look identical. | Never cache a request in which PII was found. |
| The brief does not say which status a blocked topic returns. | We use 400 with `content_policy_violation` and document it. |

## 2. LLM providers

Free tiers will not survive grading. A test suite could use up a day's quota in minutes.

| Provider | What we found | Role |
|---|---|---|
| OpenAI | `gpt-6-luna` $0.10 in / $0.50 out per 1M tokens. `text-embedding-3-small` $0.02. | Cheap primary, and embeddings |
| Groq | `openai/gpt-oss-20b` $0.17 / $0.36, `openai/gpt-oss-120b` $0.33 / $0.71. The docs table shows 10 requests/min and 100/day, reported elsewhere as the Free plan. Developer plan: 1K requests/min. | Fast route, and fallback |
| Gemini | `gemini-3.5-flash-lite` about $0.30 / $2.50 (unverified). Free-tier prompts may be used to improve Google's products. Tier 1 prepay is usually $5. | Third provider |
| Mistral | Its docs say the free mode includes no API usage. | Not used |

**Decision:** three providers, all on paid tiers with auto-recharge off. Two satisfies the brief. The third means fallback still has a choice when chaos disables one and another is rate limited.

`gemini-3.6-flash` and `gemini-3.8-flash` double in price on 1 Jan, during the hosting period. We use 3.6 for best quality, and the catalogue holds both prices with the date.

**Checked with real calls on 22 Dec:** streaming, usage, tool calls and `json_schema` work on `openai/gpt-oss-20b` and `gemini-3.5-flash-lite`. Groq's free limit is confirmed: 100 requests a day.

**Still to check:** everything on `gpt-6-luna`, once there is a key.

**Known incompatibilities for adapters:**

- Groq returns 400 for `messages[].name`, `logprobs`, `top_logprobs` and `logit_bias`, and needs `n` = 1.
- Groq streams the model's reasoning. We drop it, because it can repeat private data.
- Gemini returns 400 for `seed`, both penalties, `logprobs`, `top_logprobs` and `logit_bias`. We drop these for Gemini only.
- Gemini omits the `index` on streamed tool calls and ends them with `stop`. We correct both.
- Gemini rejects past tool calls without its signature. A documented marker value skips that check, so a conversation can move between providers.
- Groq's gpt-oss models do not support parallel tool calls.

## 3. Stack

Himanshu chose Next.js, NestJS and PostgreSQL on 22 Dec.

| Area | Choice | Why | Rejected |
|---|---|---|---|
| Frontend | Next.js 16, Tailwind | Himanshu's choice, used in earlier projects | A plain Vite app |
| Backend | NestJS 12 on Fastify, TypeScript | Himanshu's choice. Modules keep each requirement separate. Fastify instead of Express for lower overhead per request. | Go: faster, but a second language is harder to defend |
| Data access | TypeORM with written SQL migrations | Familiar, and the exact schema is reviewable | `synchronize`: can drop columns by surprise |
| Database | PostgreSQL with pgvector | Control data, vectors and traces in one store | ClickHouse and Qdrant: right at 10x, extra operations now |
| Limits, queue | Redis: Lua scripts and Streams | Atomic budgets; consumer groups with replay | Kafka: no benefit at this size |
| Dashboard login | Random session token in an HttpOnly cookie, hash stored in Postgres | Signing out works immediately | JWT: stays valid until it expires |
| LLM access | Our own thin adapters | The gateway is what is being assessed | LiteLLM or Portkey: would do the assessed work for us |
| Hosting | Docker Compose on one server (first choice was Railway, Singapore) | One tested command starts everything, including HTTPS | Render/Fly: not compared in depth. Vercel: a long-lived gateway with in-memory breakers fits containers better. |

The Nest template's `@nestjs/observe` was removed because it reports to an outside service.

Railway closes a request after 5 minutes without data and caps it at 15. Our own 30-second limit between chunks ends a silent stream long before that. It has no India region.

**Hosting estimate:** about 1.2 GB RAM and 0.2 vCPU across all services is roughly $16 a month, so $20-25 until 31 Jan. Measure after the first deployment.

## 4. Semantic cache

Research (vCache, arXiv 2502.03771) finds that similarity scores of correct and incorrect hits overlap heavily, so a threshold alone is unsafe. "Laptop under 1000" and "laptop under 3000" embed close together.

A semantic hit therefore needs **all** of these:

1. Same team, model route, system prompt, parameters and prompt version
2. Similarity at or above the team's threshold
3. Identical critical words, including names, numbers and negations, after harmless rewording is removed
4. No PII found, no tools, single-turn conversation

**Changed on 27 Dec:** the threshold started at 0.92 and matched almost no real paraphrases (1 of 16 new ones). Rule 3 was made stricter about meaning and looser about wording, which allowed 0.85. On 24 paraphrases and 26 traps: 20 hits, none wrong.

Anything else goes to a provider. A missed saving is cheap and a wrong refund answer is not.

## 5. Bonus work

Bonus points can offset lost core points, so two cheap ones are planned:

- **Hindi PII:** normalise Devanagari digits, then add Hindi number words.
- **MCP server:** read-only, authenticated tools over existing analytics queries.

A/B routing was added at the end, together with shadow traffic.

## Sources

[Rules](https://acciojob.com/aiopen/rules) ·
[Groq limits](https://console.groq.com/docs/rate-limits) ·
[Groq models](https://console.groq.com/docs/models) ·
[Groq compatibility](https://console.groq.com/docs/openai) ·
[Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing) ·
[Gemini OpenAI endpoint](https://ai.google.dev/gemini-api/docs/openai) ·
[OpenAI pricing](https://developers.openai.com/api/docs/pricing) ·
[Mistral limits](https://docs.mistral.ai/deployment/laplateforme/tier/) ·
[Railway limits](https://docs.railway.com/networking/public-networking/specs-and-limits) ·
[Railway pricing](https://docs.railway.com/pricing/plans) ·
[vCache](https://arxiv.org/abs/2502.03771)
