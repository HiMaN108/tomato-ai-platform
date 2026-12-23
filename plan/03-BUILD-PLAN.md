# Build plan

**Deadline: Sat 26 Dec, 11:59 PM IST. Our target: 6 PM.**

Each day ends with the exit tests passing against the **live URL**, not only locally.

| Day | Build | Exit test |
|---|---|---|
| **Tue 22** | Repo, schema, gateway with streaming and tools, team keys, eval hooks, provider probes, first deployment | `npm run test:contract` |
| **Wed 23** | Routing, fallback, breaker, chaos, limits, budgets, usage ledger, trace stream | `npm run test:resilience`, `npm run test:limits` |
| **Thu 24** | Redaction with Hindi, blocked topics, schema repair, cache, trace API, dashboard | `npm run test:guardrails`, `npm run test:cache` |
| **Fri 25** | Prompt registry, evals, refund agent, remaining admin screens | v1/v2 on 2 models compared, one promoted, agent traces visible |
| **Sat 26** | Morning: load test, docs, MCP. Afternoon: full run, incognito check, submit | `npm test` and `npm run load` |

## Implementation order

One step at a time. Each is tested and explained before the next starts.

1. [x] Stack, database, admin and team logins, team and key management, What/Why help tips
   - As each gateway step goes live, set its `built` flag in `apps/web/src/components/request-journey.tsx`
2. [x] Gateway: `/v1/chat/completions`, streaming, tools, eval hooks (M1)
3. [ ] First deployment
4. [x] Routing, fallback, breaker, chaos (M2)
5. [x] Rate limits, budgets, usage ledger (M3)
6. [x] Trace pipeline and dashboard metrics (M7)
7. [ ] Guardrails (M5)
8. [ ] Semantic cache (M4)
9. [ ] Prompt registry and evals (M6)
10. [ ] Refund agent (M8)
11. [ ] Load test, bonus items, documents, submission

## If we fall behind

Cut from the top:

1. A/B routing (already cut)
2. Shadow traffic, G3
3. MCP server
4. Admin UI polish: keep the forms plain
5. Hindi number words: keep Devanagari digits

Never cut: a mandatory item, the live deployment, the two documents or walkthrough practice.

## Done means

- Works on the live link
- Has a test that fails when the feature is broken
- Failure behaviour is decided, not accidental
- No PII or secrets in logs
- Himanshu can explain it without notes

## Commits

Small commits as work is finished, on the day it is finished. Dates are never altered: the history is read and must be real.

## Risks

| Risk | Response |
|---|---|
| Provider account or payment delayed | Start accounts today; two providers are enough to launch |
| Model lacks an expected feature | Probe on day one, before routing depends on it |
| Tests expect a behaviour we interpreted differently | Clear OpenAI-style errors, and documented choices |
| Credits run out before 31 Jan | Global cap, alerts, weekly balance check |
| Overhead above 50 ms | Exact cache first; report embedding time separately; run database calls in parallel |
| Too much code to explain | Daily review below; prefer less code |

## Daily review, 45 minutes

Himanshu reads the day's code, explains one component aloud, and records what broke and why in the README's AI usage log.
