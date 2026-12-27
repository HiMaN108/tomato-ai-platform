import {
  Activity, Archive, BookOpenText, Bot, Clock, Eye, FlaskConical, Gauge, GitCompareArrows, Hand, KeyRound, LayoutGrid,
  ListChecks, MessageCircleQuestion, MessagesSquare, PencilLine, Plug, ReceiptIndianRupee, Rocket, Route, Scale, Search,
  Settings2, Store, UserCheck, type LucideIcon,
} from "lucide-react";

export type Stop = { icon: LucideIcon; name: string; text: string };
type Guide = { icon: LucideIcon; name: string; purpose: string; stops: Stop[] };

/** What each page is for, and how people use it from start to finish. */
export const guides = {
  admin: {
    icon: LayoutGrid, name: "Overview", purpose: "See which AI models are working, and decide how much each team may use.",
    stops: [
      { icon: Bot, name: "Check the models", text: "A green dot means the model is working." },
      { icon: Store, name: "Add a team", text: "Each team gets its own login." },
      { icon: Gauge, name: "Set its limits", text: "Edit how fast and how much it may use." },
      { icon: Settings2, name: "Manage it", text: "Block topics, create keys and test models." },
      { icon: Activity, name: "Watch it", text: "Activity shows its requests and spending." },
    ],
  },
  team: {
    icon: LayoutGrid, name: "Overview", purpose: "See what your team has used, and create the keys that let your apps use AI.",
    stops: [
      { icon: KeyRound, name: "Create a key", text: "It works like a password for your app." },
      { icon: Plug, name: "Add it to your app", text: "Your app sends the key with each question." },
      { icon: Bot, name: "AI answers", text: "We pick a model and send back its answer." },
      { icon: Gauge, name: "We count usage", text: "The bars below fill as you spend." },
      { icon: Hand, name: "Revoke if leaked", text: "A revoked key stops working for good." },
    ],
  },
  activity: {
    icon: Activity, name: "Activity", purpose: "See every AI request: whether it was answered, how long it took and what it cost.",
    stops: [
      { icon: MessageCircleQuestion, name: "A request comes in", text: "From an app, or from the Playground." },
      { icon: ReceiptIndianRupee, name: "We record it", text: "The time and cost, but never the message." },
      { icon: Search, name: "Find a problem", text: "Choose Problems only in the list below." },
      { icon: Eye, name: "Open it", text: "Choose its time to see what happened." },
    ],
  },
  trace: {
    icon: Eye, name: "Request", purpose: "The full story of one request, from arriving to being answered.",
    stops: [
      { icon: MessageCircleQuestion, name: "Read the result", text: "The first line says what happened." },
      { icon: Clock, name: "Check the details", text: "Who answered, how long it took and the cost." },
      { icon: Route, name: "See each try", text: "Green bars worked. Red bars failed." },
    ],
  },
  playground: {
    icon: MessagesSquare, name: "Playground", purpose: "Ask the AI something, and watch what the platform does with your question.",
    stops: [
      { icon: Route, name: "Choose a model", text: "Leave it on Auto if you are not sure." },
      { icon: PencilLine, name: "Write a message", text: "Or choose one of the examples." },
      { icon: Rocket, name: "Send it", text: "The answer appears under Response." },
      { icon: Eye, name: "See its journey", text: "Each step shows what we did, and why." },
    ],
  },
  prompts: {
    icon: BookOpenText, name: "Prompts", purpose: "Save the instructions you give the AI, improve them safely, and choose which version your apps use.",
    stops: [
      { icon: PencilLine, name: "Write", text: "Tell the AI what to do." },
      { icon: Archive, name: "Save a version", text: "Old versions stay, so nothing is lost." },
      { icon: MessagesSquare, name: "Try it", text: "Test it in the Playground." },
      { icon: Rocket, name: "Promote", text: "Your apps start using it straight away." },
      { icon: Clock, name: "Go back", text: "Promote an older version to undo." },
    ],
  },
  evaluations: {
    icon: FlaskConical, name: "Evaluations", purpose: "Give two prompt versions the same exam, and see which one gets more answers right.",
    stops: [
      { icon: ListChecks, name: "Write the exam", text: "Save questions with the right answers." },
      { icon: GitCompareArrows, name: "Pick two versions", text: "And two AI models to test them on." },
      { icon: FlaskConical, name: "Run it", text: "Every version answers every question." },
      { icon: Scale, name: "Compare", text: "See correct answers, time and cost." },
      { icon: Rocket, name: "Promote the best", text: "Make the winner live in Prompts." },
    ],
  },
  refunds: {
    icon: ReceiptIndianRupee, name: "Refund agent", purpose: "A sample AI helper that checks an order. It records a refund only after you approve it.",
    stops: [
      { icon: Store, name: "Choose an order", text: "And say what went wrong." },
      { icon: Search, name: "AI looks it up", text: "It reads the order and delivery time." },
      { icon: Clock, name: "We check the rule", text: "Refunds end 24 hours after delivery." },
      { icon: UserCheck, name: "You approve", text: "The AI cannot refund on its own." },
      { icon: ReceiptIndianRupee, name: "Get a receipt", text: "It is practice. No real money moves." },
    ],
  },
  settings: {
    icon: Settings2, name: "Settings", purpose: "Decide what this team’s AI may talk about, when it reuses answers, and which new model to test.",
    stops: [
      { icon: Hand, name: "Block topics", text: "The AI refuses to discuss them." },
      { icon: Archive, name: "Reuse answers", text: "Similar questions get a saved answer." },
      { icon: KeyRound, name: "Manage keys", text: "Create keys, or turn them off." },
      { icon: GitCompareArrows, name: "Test a new model", text: "Try it on a small share of requests." },
    ],
  },
} satisfies Record<string, Guide>;

export type GuideTopic = keyof typeof guides;
