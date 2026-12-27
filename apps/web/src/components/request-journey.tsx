"use client";
import { useEffect, useState, useSyncExternalStore } from "react";

const RAW = "My number is 9876543210. My order came cold, I want a refund.";
const SAFE = "My number is [PHONE_1]. My order came cold, I want a refund.";

// Set built to true only when the step works in the gateway.
const steps = [
  { name: "Key", shows: RAW, what: "The gateway checks which team is calling.", why: "Unknown callers are turned away before they cost anything.", built: true },
  { name: "Privacy", shows: SAFE, what: "The phone number is replaced with a placeholder.", why: "The AI sees a placeholder and request traces omit the message.", built: true },
  { name: "Limits", shows: SAFE, what: "It checks the team's request limit and budget.", why: "No team can cause a surprise bill.", built: true },
  { name: "Routing", shows: SAFE, what: "It picks the cheapest, fastest or best AI. If one is down, it tries the next.", why: "One company's outage no longer stops customer support.", built: true },
  { name: "Trace", shows: "Sorry your order came cold! I’ll check whether the order qualifies for a refund.", what: "The answer goes back, and its cost and time are recorded.", why: "Every rupee and every delay can be traced.", built: true },
];
const STEP_MS = 4000;
const motionPreference = () => window.matchMedia("(prefers-reduced-motion: reduce)");
function subscribe(update: () => void) {
  const pref = motionPreference();
  pref.addEventListener("change", update);
  return () => pref.removeEventListener("change", update);
}

export function RequestJourney() {
  const [active, setActive] = useState(0);
  const reduced = useSyncExternalStore(subscribe, () => motionPreference().matches, () => true);
  const [manual, setPlaying] = useState<boolean | null>(null);
  const playing = manual ?? !reduced;

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => setActive((i) => (i + 1) % steps.length), STEP_MS);
    return () => clearInterval(timer);
  }, [playing]);

  const step = steps[active];
  return (
    <section aria-label="How a request travels" className="rise space-y-6">
      <div>
        <h2 className="text-3xl font-semibold tracking-tight">How Tomato handles an AI request</h2>
        <p className="mt-2 text-muted">Select a step to follow a sample support message through the gateway.</p>
      </div>

      <div className="relative">
        <div className="absolute inset-x-[10%] top-4 h-0.5 bg-line" />
        <div
          className="absolute left-[10%] top-4 h-0.5 w-[80%] origin-left bg-brand transition-transform duration-700"
          style={{ transform: `scaleX(${active / (steps.length - 1)})` }}
        />
        <ol className="relative grid grid-cols-5">
          {steps.map(({ name }, i) => (
            <li key={name}>
              <button
                type="button"
                aria-current={i === active ? "step" : undefined}
                onClick={() => { setActive(i); setPlaying(false); }}
                className="group flex w-full flex-col items-center gap-2 text-center text-xs font-medium"
              >
                <span className={`grid size-8 place-items-center rounded-full border-2 transition duration-500 group-hover:scale-110 ${
                  i <= active ? "border-brand bg-brand text-white" : "border-line bg-card text-muted"} ${i === active ? "pulse" : ""}`}>
                  {i + 1}
                </span>
                <span className={i === active ? "text-ink" : "text-muted"}>{name}</span>
              </button>
            </li>
          ))}
        </ol>
      </div>

      <div key={active} className="card rise min-h-44 space-y-3">
        <p className="rounded-md bg-page px-3 py-2 font-mono text-sm">{step.shows}</p>
        <p className="text-sm"><strong className="text-brand">What:</strong> {step.what}</p>
        <p className="text-sm"><strong className="text-brand">Why:</strong> {step.why}</p>
        {!step.built && <p className="inline-block rounded-full border border-line px-2.5 py-0.5 text-xs text-muted">Planned</p>}
      </div>
      <button type="button" className="btn-quiet" onClick={() => setPlaying(!playing)}>{playing ? "Pause" : "Play"}</button>
    </section>
  );
}
