"use client";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { count, dayMonth, duration, time } from "@/lib/format";
import type { Activity } from "@/lib/types";

type Point = Activity["timeline"][number];
const series = [
  { key: "p95_ms", name: "Slow (p95)", color: "#f47230" },
  { key: "p50_ms", name: "Typical (p50)", color: "#257de0" },
] as const;

const HEIGHT = 220;
const pad = { top: 12, right: 16, bottom: 26, left: 48 };

/** The smallest round number (1, 2 or 5 times a power of ten) that fits four steps under the top. */
function niceStep(max: number): number {
  const rough = max / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  return [1, 2, 5, 10].map((n) => n * power).find((step) => step >= rough)!;
}

export function LatencyChart({ points, showDates }: { points: Point[]; showDates: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);

  const step = niceStep(Math.max(100, ...points.map((p) => p.p95_ms ?? 0)));
  const top = step * 4;
  const x = (i: number) => pad.left + (i / Math.max(1, points.length - 1)) * (width - pad.left - pad.right);
  const y = (ms: number) => HEIGHT - pad.bottom - (ms / top) * (HEIGHT - pad.top - pad.bottom);
  const label = (p: Point) => (showDates ? `${dayMonth(p.at)}, ${time(p.at)}` : time(p.at));

  /** Starts a new line after every gap, so quiet times are not drawn as if there was data. */
  const path = (key: (typeof series)[number]["key"]) =>
    points.map((p, i) => (p[key] === null ? "" : `${i === 0 || points[i - 1][key] === null ? "M" : "L"}${x(i)},${y(p[key])}`)).join("");
  const alone = (key: (typeof series)[number]["key"], i: number) =>
    points[i][key] !== null && (points[i - 1]?.[key] ?? null) === null && (points[i + 1]?.[key] ?? null) === null;

  function point(event: PointerEvent<SVGSVGElement>) {
    const share = (event.clientX - event.currentTarget.getBoundingClientRect().left - pad.left) / (width - pad.left - pad.right);
    setActive(Math.min(points.length - 1, Math.max(0, Math.round(share * (points.length - 1)))));
  }
  function move(event: KeyboardEvent) {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!by) return;
    event.preventDefault();
    setActive((i) => Math.min(points.length - 1, Math.max(0, (i ?? points.length - 1) + by)));
  }

  // Counted back from the newest point, so labels are evenly spaced and "now" always has one.
  const every = Math.ceil(points.length / (width < 480 ? 3 : 7));
  const labelled = points.map((_, i) => i).filter((i) => (points.length - 1 - i) % every === 0);
  const shown = active === null ? undefined : points[active];
  return (
    <>
      <ul className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
        {[...series].reverse().map(({ key, name, color }) => (
          <li key={key}><span className="mr-2 inline-block h-0.5 w-4 rounded align-middle" style={{ background: color }} />{name}</li>
        ))}
      </ul>
      <div ref={box} className="relative" style={{ height: HEIGHT }}>
        {width > 0 && (
          <svg
            width={width} height={HEIGHT} tabIndex={0} role="img" aria-label="Response time over time. Use the arrow keys to read values."
            className="block touch-pan-y rounded focus-visible:outline-2 focus-visible:outline-brand"
            onPointerMove={point} onPointerDown={point} onPointerLeave={() => setActive(null)} onKeyDown={move} onBlur={() => setActive(null)}
          >
            {[0, 1, 2, 3, 4].map((n) => (
              <g key={n}>
                <line x1={pad.left} x2={width - pad.right} y1={y(n * step)} y2={y(n * step)} stroke={n === 0 ? "#c2c2c2" : "#e7e7e7"} />
                <text x={pad.left - 8} y={y(n * step) + 4} textAnchor="end" className="fill-muted text-xs tabular-nums">{top >= 1000 ? `${(n * step) / 1000} s` : `${n * step} ms`}</text>
              </g>
            ))}
            {labelled.map((i) => (
              <text key={i} x={x(i)} y={HEIGHT - 6} textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"} className="fill-muted text-xs tabular-nums">
                {showDates ? dayMonth(points[i].at) : time(points[i].at)}
              </text>
            ))}
            {active !== null && <line x1={x(active)} x2={x(active)} y1={pad.top} y2={HEIGHT - pad.bottom} stroke="#6b625c" />}
            {series.map(({ key, color }) => (
              <g key={key}>
                <path d={path(key)} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                {points.map((p, i) => (alone(key, i) || i === active) && p[key] !== null && (
                  <circle key={i} cx={x(i)} cy={y(p[key])} r={4} fill={color} stroke="#fff" strokeWidth={2} paintOrder="stroke" />
                ))}
              </g>
            ))}
          </svg>
        )}
        {shown && (
          <div
            role="status" className="pointer-events-none absolute top-2 z-10 w-44 rounded-lg border border-line bg-card p-3 text-sm shadow-lg"
            style={{ left: Math.max(0, Math.min(width - 176, x(active!) + 188 > width ? x(active!) - 188 : x(active!) + 12)) }}
          >
            <p className="mb-1 text-xs text-muted">{label(shown)}</p>
            {series.map(({ key, color }) => (
              <p key={key}><span className="mr-2 inline-block h-0.5 w-3 rounded align-middle" style={{ background: color }} /><strong>{duration(shown[key])}</strong> <span className="text-muted">{key.slice(0, 3)}</span></p>
            ))}
            <p className="text-muted">{count(shown.requests)} requests, {count(shown.failed)} failed</p>
          </div>
        )}
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-muted">Show as a table</summary>
        <div className="mt-2 max-h-72 overflow-auto">
          <table className="table stacked tabular-nums">
            <thead><tr><th>From</th><th>Typical (p50)</th><th>Slowest (p95)</th><th>Requests</th><th>Failed</th></tr></thead>
            <tbody>
              {points.filter((p) => p.requests > 0).map((p) => (
                <tr key={p.at}><td data-label="From">{label(p)}</td><td data-label="Typical">{duration(p.p50_ms)}</td><td data-label="Slowest">{duration(p.p95_ms)}</td><td data-label="Requests">{count(p.requests)}</td><td data-label="Failed">{count(p.failed)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}
