import type { EventItem, Payment } from "./types";

export const inr = (paise: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(paise / 100);
export const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const ym = (iso: string) => iso.slice(0, 7);
export const monthLabel = (key: string) =>
  new Date(`${key}-01T12:00:00`).toLocaleString("en-IN", { month: "short" });

export function monthlyTotals(payments: Payment[], today: Date, count = 6) {
  return Array.from({ length: count }, (_, i) => {
    const key = monthKey(new Date(today.getFullYear(), today.getMonth() - (count - 1 - i), 1));
    const paid = payments.filter((p) => p.paidDate && ym(p.dueDate) === key).reduce((s, p) => s + p.amountPaise, 0);
    return { key, paid };
  });
}

export function thisMonth(payments: Payment[], today: Date) {
  const key = monthKey(today);
  const list = payments.filter((p) => ym(p.dueDate) === key);
  const paid = list.filter((p) => p.paidDate).reduce((s, p) => s + p.amountPaise, 0);
  const due = list.filter((p) => !p.paidDate).reduce((s, p) => s + p.amountPaise, 0);
  return { paid, due, list };
}

/** Suggested amount for a bill: average of its last 3 paid amounts. */
export const typicalAmount = (payments: Payment[], eventId: string | null) => {
  const last = payments.filter((p) => p.eventId === eventId && p.paidDate).sort((a, b) => b.dueDate.localeCompare(a.dueDate)).slice(0, 3);
  return last.length ? Math.round(last.reduce((s, p) => s + p.amountPaise, 0) / last.length) : null;
};

export const upcoming = (payments: Payment[], today: Date, days = 30) =>
  payments.filter((p) => !p.paidDate && new Date(p.dueDate) <= new Date(today.getTime() + days * 864e5))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

/** Forecast = known fixed items for that month + average of recent variable bills. */
export function forecast(events: EventItem[], payments: Payment[], today: Date, ahead = 3) {
  const variable = events.filter((x) => x.active && x.defaultAmountPaise === null && x.frequency === "MONTHLY");
  const last3 = monthlyTotals(payments.filter((p) => variable.some((v) => v.id === p.eventId)), today, 4).slice(0, 3);
  const predicted = Math.round(last3.reduce((s, m) => s + m.paid, 0) / Math.max(1, last3.length));
  return Array.from({ length: ahead }, (_, i) => {
    const d = new Date(today.getFullYear(), today.getMonth() + i + 1, 1);
    const known = events.filter((x) => x.active && x.defaultAmountPaise !== null &&
      (x.frequency === "MONTHLY" || (x.frequency === "YEARLY" && x.dueMonth === d.getMonth() + 1)))
      .reduce((s, x) => s + (x.defaultAmountPaise ?? 0), 0);
    return { key: monthKey(d), known, predicted, total: known + predicted,
      low: known + Math.round(predicted * 0.9), high: known + Math.round(predicted * 1.1) };
  });
}
