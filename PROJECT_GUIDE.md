# Project guide and manual test

What Tomato AI Platform is, why it exists, and how to check each feature by hand.

- **Live site:** https://tomato-ai-platform.up.railway.app
- **Design:** [ARCHITECTURE.md](ARCHITECTURE.md)
- **Automated tests:** [testing/README.md](testing/README.md)

## Purpose

Tomato is a fictional food delivery company from the India AI Open brief. Its 40 product teams each call AI companies directly, which causes four problems:

| Problem | How the platform solves it |
|---|---|
| Nobody can predict the cost | Every team has a budget in rupees and tokens, and a limit on requests per minute |
| One AI company fails, and customer support stops | The gateway switches to another model automatically |
| Nobody knows which prompt is live | Prompts have saved versions. One is live, and older ones can be restored |
| Customer phone numbers leak into logs | Personal data is replaced with labels before it reaches a model or a log |

The platform is one gateway between the teams and the AI companies. Teams call it exactly as they would call OpenAI, so existing code needs only a new address and key.

## What was built

| Part | What it does |
|---|---|
| Gateway | Sends each request to Groq, Gemini or OpenAI. Supports streaming and tools |
| Routing | Picks the cheapest, fastest or best-quality model for each team, and falls back when one fails |
| Limits | Requests per minute, team budgets, and one daily cap for everybody |
| Semantic cache | Reuses an answer when a question has the same meaning, without mixing up similar questions |
| Guardrails | Hides personal data in English and Hindi digits, blocks topics, and checks JSON answers |
| Prompt registry | Saves prompt versions, and makes one of them live |
| Evaluations | Compares two prompt versions on two models for accuracy, time and cost |
| Activity and traces | Shows every request: who answered, time, tokens, cost and failures |
| Refund agent | A sample app that checks an order and records a mock refund after a person approves it |
| Experiments | Tests a new model on a share of real traffic (A/B), or in the background (shadow) |
| MCP server | Lets AI assistants read the platform's usage figures |

**Built with:** NestJS (API), Next.js (dashboards), PostgreSQL with pgvector (data and cache), Redis (limits and queues).

## Before you test

- The live Customer Support password is in the [README](README.md#test-logins). The live admin password is not published.
- Use a private browser window.
- The full test makes about 20 real AI requests. On free plans some can hit a provider limit. Another model then answers, and Fallback shows `Yes`.

## Part A: Team

Sign in as `support@tomato.test`.

| # | Do this | Expected result | OK? |
|---|---|---|---|
| 1 | Before signing in, try a wrong password | An error, and no access | ☐ |
| 2 | **Playground** → **Ask a question** → **Send request** | An answer, with provider, model, tokens, time and cost | ☐ |
| 3 | **Ask it another way** → **Send request** | Cache shows `hit`, and it takes less time | ☐ |
| 4 | **Hide personal data** → **Send request** | The phone number and email appear as labels, such as `[PHONE_1]` | ☐ |
| 5 | Type a new question, set **Simulate a provider failure** to `groq`, send | A Gemini model answers, and Fallback shows `Yes` | ☐ |
| 6 | Read **What happened to your message**, then **View request trace** | Each step in plain words, then the failed attempt and the one that worked | ☐ |
| 7 | **Refund agent** → Masala dosa → **Check eligibility** | Not eligible: the 24-hour refund window has closed | ☐ |
| 8 | Choose an order that qualifies → tick **Approve** → **Run and record refund** | A receipt. Each order can be refunded only once | ☐ |
| 9 | **Prompts** → choose `ticket-intent` | Versions v1 and v2 | ☐ |
| 10 | **Evaluations** → open the run marked **Complete** | Accuracy, time and cost for each version and model | ☐ |
| 11 | **Activity** | Your requests, response times and spend | ☐ |
| 12 | **Overview** → type a **Key name** → **Create key** | The key is shown once. Copy it for Part C | ☐ |

## Part B: Admin

Sign out, then sign in as `admin@tomato.test`.

| # | Do this | Expected result | OK? |
|---|---|---|---|
| 13 | **Overview** | Four AI models with their state, and the list of teams | ☐ |
| 14 | Restaurant Partners → **Manage** → add `gambling` to **Blocked topics** → **Save policies** | The policy is saved | ☐ |
| 15 | **Playground** → ask "Give me gambling tips" | The request is refused | ☐ |
| 16 | **Overview** → Restaurant Partners → **Edit** → set requests per minute to `2` → **Save** | The table shows 2 | ☐ |
| 17 | **Manage** → **Playground** → send three questions within a minute | A request over the limit is refused | ☐ |
| 18 | Set the limit back to `60`, and remove `gambling` | The original settings are back | ☐ |

## Part C: API

Use the key from step 12.

```sh
curl -N https://tomato-ai-platform.up.railway.app/v1/chat/completions \
  -H "Authorization: Bearer YOUR_KEY" -H "Content-Type: application/json" \
  -d '{"model":"auto","stream":true,"messages":[{"role":"user","content":"Write a short story about a tomato"}]}'
```

| # | Do this | Expected result | OK? |
|---|---|---|---|
| 19 | Run the command | The answer arrives in small pieces and ends with `[DONE]` | ☐ |
| 20 | Change one letter of the key and run it again | An error, and no answer | ☐ |
| 21 | Team **Overview** → **Revoke** → **Revoke for good**, then use the original key | An error: the key no longer works | ☐ |

## Part D: Phone

| # | Do this | Expected result | OK? |
|---|---|---|---|
| 22 | Open the site on a phone and visit each page | Everything fits, without scrolling sideways | ☐ |

## If a step fails

Note the step number, the message on the screen and the time. Then open **Activity → Problems only** and choose the request to see the reason.
