const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** Budgets follow the Indian calendar. */
export function istPeriod(now = Date.now()): { month: string; day: string; monthStart: Date; dayStart: Date } {
  const day = new Date(now + IST_OFFSET_MS).toISOString().slice(0, 10);
  const month = day.slice(0, 7);
  return { month, day, monthStart: new Date(`${month}-01T00:00:00+05:30`), dayStart: new Date(`${day}T00:00:00+05:30`) };
}
