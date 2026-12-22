/** Plain-language help shown in tooltips: what a thing is, and why it exists. */
export const help = {
  teams: { what: "Every product team that uses AI through this platform.", why: "Separate teams mean separate limits, keys and costs, so one team cannot affect another." },
  rpm: { what: "How many requests each API key may send in one minute.", why: "A bug that calls AI in a loop is stopped early, before it slows down everyone else." },
  budgetInr: { what: "The most this team may spend on AI, in rupees.", why: "Spending stops at a known amount, so there are no surprise bills." },
  budgetTokens: { what: "The most tokens this team may use. A token is a small piece of text, about 4 letters in English.", why: "It limits usage even when AI prices change." },
  teamEmail: { what: "The email this team will use to sign in to its own dashboard.", why: "Teams manage their own keys and see only their own data." },
  teamPassword: { what: "The first password for the team's login.", why: "At least 10 characters, because short passwords are easy to guess." },
  apiKeys: { what: "A secret code your app sends with every AI request.", why: "It tells the gateway which team is calling, so the right limits apply." },
  keyName: { what: "A label to recognise the key, such as production or testing.", why: "With one key per app, you can turn one off without breaking the others." },
  keyPrefix: { what: "Only the first few characters of the key.", why: "We never store the full key, so it cannot be stolen from our database." },
  keyStatus: { what: "Active keys are valid. Revoked keys are turned off for good.", why: "If a key leaks, revoke it and create a new one." },
} as const;

export type HelpTopic = keyof typeof help;
