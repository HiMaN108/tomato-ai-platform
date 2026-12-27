# User guide

What Tomato AI Platform is for, and what every menu and option does.

- **Live site:** https://tomato-ai-platform.up.railway.app
- **Step-by-step test:** [PROJECT_GUIDE.md](PROJECT_GUIDE.md)
- **Technical design:** [ARCHITECTURE.md](ARCHITECTURE.md)

## The idea

Tomato is a fictional food delivery company with 40 product teams, such as Customer Support. When every team calls Groq, Gemini or OpenAI directly, costs are unpredictable, one provider failure stops the work, and customer data can leak.

This platform puts one gateway in the middle:

```text
Team's app → Tomato gateway → Groq / Gemini / OpenAI
```

For each request, the gateway:

1. Checks the team's key and limits.
2. Hides personal data and refuses blocked topics.
3. Reuses a saved answer if a similar question was already asked.
4. Otherwise picks a model, and switches to another if it fails.
5. Records the time, tokens and cost.

**In one line:** one secure gateway that lets every team use AI with controlled cost, automatic backup, private customer data and full tracking.

## Logins

| Login | Can see |
|---|---|
| **Admin** | Every team, all limits, and model health |
| **Team** | Only its own data |

## Menus

| Menu | Who | Purpose |
|---|---|---|
| [Overview](#overview-admin) | Both | Admin: model health, teams and limits. Team: its own budget, limits and keys |
| [Activity](#activity) | Both | Every request, with speed, errors and cost |
| [Playground](#playground) | Both* | Try a question and see how the gateway handles it |
| [Prompts](#prompts) | Both* | Save prompt versions and choose which is live |
| [Evaluations](#evaluations) | Both* | Test which prompt version and model works better |
| [Refund agent](#refund-agent) | Both* | A sample AI app that handles refund requests |
| [Settings](#settings-admin) | Admin* | A team's blocked topics, cache, keys and experiments |
| **Guide** | Both | How the platform works, steps for common jobs, and what the words mean |

\* An admin sees these after choosing **Manage** next to a team.

Every page starts with an animated guide to its steps. **Play again** repeats it, and **Hide steps** hides it on every page until you choose **How it works**.

## Overview (admin)

| Option | What it does |
|---|---|
| **State** | `Working`: in use. `Paused`: failed often, so skipped for 15 seconds. `Testing`: checking if it is back. `Busy`: asked us to slow down |
| **First word** | Average time until the model starts answering |
| **Price in / out** | US dollars for one million tokens sent and received |
| **AI choice** | How a model is picked for the team: `Cheapest`, `Fastest` or `Best quality` |
| **Edit** | Changes requests per minute, and the monthly rupee and token budgets |
| **Manage** | Opens the team's settings and tools |
| **Create a team** | Adds a team with its own login and limits |

## Overview (team)

| Option | What it does |
|---|---|
| **INR budget / Token budget** | How much is used this month, and the limit |
| **Create key** | Makes the secret key the team's app uses. It is shown only once |
| **Revoke** | Turns a key off permanently |

## Activity

| Option | What it does |
|---|---|
| **Last hour / 24 hours / 7 days** | Chooses the time period |
| **Real teams / With test teams** | Admin only. Hides or shows test teams |
| **Problems only** | Shows only the requests that had a problem |
| **Over a limit** | Requests refused because of a rate limit or budget |
| **p50 / p95** | Half of answers were faster than p50. 95 of 100 were faster than p95 |
| **Cache hit rate** | Share of eligible requests answered from saved answers |
| **Rescued** | The first model failed and another one answered |
| **Overhead** | Time added by the gateway. The goal is under 50 ms |
| **A request's time** | Opens its trace, which shows each model tried |

## Playground

| Option | What it does |
|---|---|
| **Model or routing policy** | `Auto` uses the team's setting. You can also pick a policy or an exact model |
| **Input** | Write a message, or use a saved prompt |
| **Ask a question / Ask it another way** | Examples. Send them in this order to see the cache work |
| **Hide personal data** | An example that shows personal data being hidden |
| **Simulate a provider failure** | Pretends a provider is down, to show the switch to another |
| **Allow cached answers** | Turn it off to force a new answer |
| **What happened to your message** | Follows your message through each check, and shows where it stopped if it was refused |
| **View request trace** | Shows the full record of the request |

## Prompts

| Option | What it does |
|---|---|
| **System instructions** | Rules the AI must follow |
| **User template** | The message, with variables such as `{{ticket}}` |
| **Save v1, v2…** | Creates a new version. Old versions never change |
| **Promote** | Makes a version live. Promote an older one to roll back |
| **Copy into draft** | Starts a new version from an old one |
| **Compare versions** | Opens Evaluations for this prompt |

## Evaluations

| Option | What it does |
|---|---|
| **Baseline / Candidate** | The two prompt versions to compare |
| **Model 1 / Model 2** | The two models to test them on |
| **Dataset** | Example questions with their correct answers |
| **Run comparison** | Reports accuracy, time and cost. It makes four requests per example, which count toward the team's limits |

## Refund agent

| Option | What it does |
|---|---|
| **Choose an order** | The sample order to refund |
| **Customer issue** | Why the customer wants a refund |
| **Check eligibility** | Checks the 24-hour rule without issuing a refund |
| **Approve**, then **Run and record refund** | Records a mock refund, once per order. No real money moves |

## Settings (admin)

| Option | What it does |
|---|---|
| **Blocked topics** | Subjects the AI must refuse, such as gambling |
| **Reuse saved answers (semantic cache)** | Turns answer reuse on or off |
| **Minimum similarity** | How close two questions must be. Higher is stricter |
| **Lifetime in seconds** | How long an answer can be reused |
| **API keys** | Creates or revokes the team's keys |
| **Shadow traffic** | Tests a second model in the background. Customers never see its answers |
| **A/B routing** | A second model answers a share of real requests |
| **Traffic (%) / Duration (hours)** | How much traffic the experiment uses, and for how long |
