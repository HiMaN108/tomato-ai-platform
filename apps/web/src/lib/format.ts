import type { Policy } from "./types";

export const policyNames: Record<Policy, string> = { cheapest: "Cheapest", fastest: "Fastest", best_quality: "Best quality" };

export const inr = (value: number | null) =>
  value === null ? "No limit" : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(value);

/** Small AI costs need more than two decimals to be visible. */
export const spent = (value: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: value > 0 && value < 1 ? 4 : 2 }).format(value);

export const count = (value: number | null) => (value === null ? "No limit" : new Intl.NumberFormat("en-IN").format(value));

export const day = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(new Date(iso));

/** An empty form field means no limit. */
export const optionalNumber = (value: FormDataEntryValue | null) => (value ? Number(value) : null);

export const duration = (ms: number | null) =>
  ms === null ? "–" : ms < 10 ? `${ms.toFixed(1)} ms` : ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;

const ist = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat("en-IN", { ...options, timeZone: "Asia/Kolkata" });
  return (iso: string) => format.format(new Date(iso));
};
export const time = ist({ hour: "2-digit", minute: "2-digit", hour12: false });
export const dayMonth = ist({ day: "numeric", month: "short" });
export const dateTime = ist({ dateStyle: "medium", timeStyle: "medium" });

/** "cheapest" is a policy. "model:x" means the caller asked for that model. */
export const routeName = (route: string | null) =>
  route === null ? "–" : route.startsWith("model:") ? "Chosen by the app" : (policyNames[route as Policy] ?? route);
