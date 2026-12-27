export type Task = { goal: string; steps: string[]; link: string; page: string };

/** Common jobs, written for people who have never used the platform. `page` is where the job starts. */
export const teamTasks: Task[] = [
  { goal: "Try the AI for the first time", page: "playground", link: "Open the Playground", steps: ["Choose Ask a question.", "Choose Send request.", "Read the answer, then follow its journey underneath."] },
  { goal: "Connect my app", page: "overview", link: "Create a key", steps: ["Type a name for the key, such as production, and choose Create key.", "Copy the key now. It is shown only once.", "Give it to your developer. The app sends it with every question."] },
  { goal: "Improve what the AI says", page: "prompts", link: "Open Prompts", steps: ["Choose a saved prompt and change its instructions.", "Save it. The old version stays as it was.", "Compare both versions in Evaluations.", "Promote the better one. Your apps use it from then on."] },
  { goal: "Find out why a request failed", page: "activity", link: "Open Activity", steps: ["Choose Problems only.", "Choose the time of the request.", "Read the reason, and see which AI models were tried."] },
  { goal: "Handle a refund", page: "refunds", link: "Open the refund agent", steps: ["Choose the order and what went wrong.", "Choose Check eligibility.", "If it qualifies, tick Approve and run it again."] },
];

export const adminTasks: Task[] = [
  { goal: "Give a new team access to AI", page: "overview", link: "Create a team", steps: ["Scroll down to Create a team.", "Set its limits, and its login email and password.", "Share the login with the team. They can create their own keys."] },
  { goal: "Stop a team from spending too much", page: "overview", link: "Open the teams", steps: ["Find the team and choose Edit.", "Set a monthly budget in rupees.", "Save. When the budget is used up, new requests are refused."] },
  { goal: "Stop the AI from discussing a topic", page: "overview", link: "Choose a team", steps: ["Choose Manage next to the team.", "Type the topic under Blocked topics.", "Save, then test it in the team’s Playground."] },
  { goal: "Test a new AI model safely", page: "overview", link: "Choose a team", steps: ["Choose Manage next to the team, and scroll to Traffic experiments.", "Choose Shadow traffic, so customers never see the new model’s answers.", "Start it, then compare time, cost and answers."] },
  { goal: "See who is spending the most", page: "activity", link: "Open Activity", steps: ["Choose the last 7 days.", "Look at Spend by team. The longest bar is the biggest spender."] },
];

export const words: [string, string][] = [
  ["AI model", "The program that writes the answer. Companies such as Google and Groq run them."],
  ["Gateway", "The one door that every AI request goes through. This platform is a gateway."],
  ["Prompt", "The instructions you give the AI."],
  ["Token", "A small piece of text, about 4 letters. AI companies charge by the token."],
  ["API key", "A password for an app, not for a person."],
  ["Semantic cache", "Saved answers. If someone asks a similar question, the saved answer is reused."],
  ["Fallback", "When one AI fails, another one answers. We also call this Rescued."],
  ["Redaction", "Swapping private details, such as a phone number, for a label like [PHONE_1]."],
  ["Trace", "The record of what happened to one request."],
  ["Live version", "The version of a prompt that your apps are using now."],
];
