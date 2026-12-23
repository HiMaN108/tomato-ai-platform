import type { Policy } from "./types";

export const policyNames: Record<Policy, string> = { cheapest: "Cheapest", fastest: "Fastest", best_quality: "Best quality" };

export const inr = (value: number | null) =>
  value === null ? "No limit" : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(value);

export const count = (value: number | null) => (value === null ? "No limit" : new Intl.NumberFormat("en-IN").format(value));

export const day = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(new Date(iso));
