type Props = { used: number; limit: number | null; usedText: string; limitText: string };

/** Shows how much of a limit is used. It turns amber at 80% and red when the limit is reached. */
export function Meter({ used, limit, usedText, limitText }: Props) {
  if (limit === null) return <span>{usedText}<span className="block text-xs font-normal text-muted">No limit</span></span>;
  const share = limit > 0 ? Math.min(used / limit, 1) : 1;
  const color = share >= 1 ? "bg-brand" : share >= 0.8 ? "bg-amber-500" : "bg-green-600";
  return (
    <span className="block min-w-28">
      {usedText}
      <span className="block text-xs font-normal text-muted">of {limitText}{share >= 1 && " (used up)"}</span>
      <span aria-hidden className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-line">
        <span className={`block h-full origin-left rounded-full transition-transform duration-700 ${color}`} style={{ transform: `scaleX(${share})` }} />
      </span>
    </span>
  );
}
