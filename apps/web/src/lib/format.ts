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
