import type { CSSProperties } from "react";

type Props = { split: boolean; percent: number; primary: string; candidate: string };

/** Shows where customers' questions go during an experiment. The dots move for a few seconds, then rest. */
export function TrafficPicture({ split, percent, primary, candidate }: Props) {
  const lanes = [
    { share: split ? `${100 - percent}% of questions` : "Every question", model: primary, role: "Current model", end: "The customer sees this answer", dot: "#0b7a55" },
    { share: split ? `${percent}% of questions` : `A copy of ${percent}%`, model: candidate, role: "New model", end: split ? "The customer sees this answer" : "Only compared. The customer never sees it", dot: "var(--color-brand)" },
  ];
  return (
    <ul key={split ? "split" : "shadow"} className="aside space-y-4">
      {lanes.map(({ share, model, role, end, dot }, i) => (
        <li key={role} style={{ "--dot": dot } as CSSProperties} className="grid items-center gap-2 sm:grid-cols-[9rem_1fr_12rem_1fr_12rem] sm:gap-3">
          <strong className="font-medium tabular-nums">{share}</strong>
          <span aria-hidden className="lane hidden sm:block"><i style={{ animationDelay: `${i * 0.2}s` }} /></span>
          <span className="rounded-lg border border-line bg-card px-3 py-2"><span className="block text-xs text-muted">{role}</span><span className="break-words">{model}</span></span>
          <span aria-hidden className="lane hidden sm:block"><i style={{ animationDelay: `${0.7 + i * 0.2}s` }} /></span>
          <span className="text-muted">{end}</span>
        </li>
      ))}
    </ul>
  );
}
