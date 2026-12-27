# Tomato AI Platform: plan

| File | Read it for |
|---|---|
| [01-DECISIONS.md](01-DECISIONS.md) | What the research found, what we chose, what we rejected |
| [02-ARCHITECTURE.md](02-ARCHITECTURE.md) | Services, hot path, data model, failure behaviour |
| [03-BUILD-PLAN.md](03-BUILD-PLAN.md) | Day-by-day work, exit tests, cut line, risks |
| [04-WALKTHROUGH.md](04-WALKTHROUGH.md) | The AI interview, which is 50% of the final score |

Tests live in [`../testing`](../testing/README.md).

## Strategy

1. **Contract first.** Automated tests hit the live link, so exact endpoints and OpenAI compatibility come before UI.
2. **Live from day one.** Mandatory work scores only on the live link. Every day ends deployed.
3. **Correct under failure.** Fallback, budgets, cache and redaction are where a demo and a production system differ. They are also 45 of the 100 points.
4. **Explainable.** Nothing gets merged that Himanshu cannot explain. One language, few dependencies.

## Status

- [x] Brief reviewed, rules page checked on 22 Dec
- [x] Plan written
- [x] Black-box test suite written and checked against a stub
- [x] Stack chosen: Next.js, NestJS, PostgreSQL
- [x] Both apps set up, with admin and team dashboards
- [x] Public repo: https://github.com/HiMaN108/tomato-ai-platform
- [x] Gateway answers with Groq and Gemini: streaming, tools, JSON output
- [x] Routing policies, fallback, retries, circuit breaker and chaos header
- [x] Rate limits, INR and token budgets, usage ledger, daily spending cap
- [x] A trace for every request, and an Activity page with p50, p95, error rate and spend by team
- [x] Guardrails, semantic cache, prompt registry, evaluations and refund agent
- [x] Shadow traffic, A/B routing, MCP server, Hindi redaction
- [x] Load test, production containers, deployment guide
- [x] First deployment: https://tomato-ai-platform.up.railway.app
- [ ] Provider accounts funded (free limits are too small for grading)
- [x] Full test run against the live link

## Submission text

Under 600 characters:

> One OpenAI-compatible gateway for Tomato's 40 teams: routing, automatic fallback, budgets, answer caching, personal-data redaction, tracing, prompt versions and evals, with a refund agent running on it.
> Built with NestJS, Next.js, Postgres (pgvector) and Redis: a gateway, an admin and team UI, a Redis queue to the trace store, and a background eval runner. Live on Groq and Gemini, with fallback between them.
> Next: load-test the live site on paid provider plans, add OpenAI there, run the worker as its own service, and add alerts for budgets and provider failures.
