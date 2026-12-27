# Walkthrough preparation

One attempt, 15-20 minutes, camera and mic on. Worth **50% of the final score**.

These are the planned answers. Update them with real numbers and incidents as we build.

| Question | Core of the answer | Evidence to collect |
|---|---|---|
| Where does the hot path end? | When the last byte reaches the client. Settling, traces and cache writes follow. | Stop the worker, show requests still succeed |
| How does the breaker open and close? | 50% failures over 30 s with at least 5 calls; 15 s open; one probe decides. | State change in a trace |
| How does the cache avoid wrong answers? | Scope, threshold, the same critical words, and never caching PII requests. | 27 Dec: 20 of 24 paraphrases hit, 0 of 26 traps |
| What breaks first at 10x? | We expect trace writes and dashboard percentiles in Postgres. | Load test |
| Why not fall back mid-stream? | The client already has part of another model's answer. | Error event test |
| How accurate are budgets? | Reserve, then settle to provider usage. Overshoot is limited to estimate error. | 23 Dec: ledger equal to provider token counts, and Redis equal to Postgres after an outage |
| Why Node and not Go? | Time is spent waiting on providers. One language kept the code explainable. | 27 Dec: p95 12-20 ms at 50 streams, simulated providers |
| Why sessions and not JWT for the dashboard? | A session can be ended at once. A JWT works until it expires. | Sign-out test |
| Where did AI help, and how was it checked? | Real examples only. | The AI usage log |

## Keep an incident log

For each real bug: what happened, how it was found, the cause, the fix, and the test added. Three honest ones are enough. Do not invent any.

## Practice

- 24 and 25 Dec: explain one component in 3 minutes, without notes
- 26 Dec: one full 20-minute rehearsal before submitting
