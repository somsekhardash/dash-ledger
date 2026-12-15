import type { EventItem, Payment, Recurrence } from "./types";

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

export const iso = (d: Date) => d.toISOString().slice(0, 10);
const at = (isoDate: string) => new Date(`${isoDate}T12:00:00`);

export function addInterval(start: Date, r: Recurrence, n: number) {
  const d = new Date(start);
  if (r.unit === "DAY") d.setDate(d.getDate() + n * r.interval);
  else if (r.unit === "WEEK") d.setDate(d.getDate() + n * 7 * r.interval);
  else {
    const months = (r.unit === "MONTH" ? 1 : 12) * r.interval * n;
    d.setDate(1); d.setMonth(start.getMonth() + months);
    d.setDate(Math.min(start.getDate(), new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  }
  return d;
}

/** All due dates of an item between from and to (inclusive). */
export function occurrences(ev: EventItem, from: Date, to: Date): Date[] {
  const start = at(ev.startDate), end = ev.endDate ? at(ev.endDate) : null, out: Date[] = [];
  for (let n = 0; n < 3000; n++) {
    const d = addInterval(start, ev.recurrence, n);
    if (d > to || (end && d > end)) break;
    if (d >= from) out.push(d);
  }
  return out;
}

export interface CalEntry { title: string; categoryId: string; amountPaise: number | null; status: "paid" | "due" | "planned"; payment?: Payment }

/** Everything on the ledger for one calendar month, keyed by ISO date: real payments plus projected plan dates. */
export function calendarMonth(items: EventItem[], payments: Payment[], year: number, month: number) {
  const map: Record<string, CalEntry[]> = {}, seen = new Set<string>();
  const push = (d: string, e: CalEntry) => { (map[d] ||= []).push(e); };
  const key = monthKey(new Date(year, month, 1));
  for (const p of payments.filter((x) => x.dueDate.startsWith(key))) {
    seen.add(`${p.eventId}|${p.dueDate}`);
    push(p.dueDate, { title: p.title, categoryId: p.categoryId, amountPaise: p.amountPaise, status: p.paidDate ? "paid" : "due", payment: p });
  }
  for (const ev of items.filter((x) => x.active)) {
    for (const d of occurrences(ev, new Date(year, month, 1), new Date(year, month + 1, 0, 23, 59))) {
      if (seen.has(`${ev.id}|${iso(d)}`)) continue;
      push(iso(d), { title: ev.name, categoryId: ev.categoryId, amountPaise: ev.defaultAmountPaise ?? typicalAmount(payments, ev.id), status: "planned" });
    }
  }
  return map;
}

export const nextDue = (ev: EventItem, today: Date) =>
  occurrences(ev, new Date(today.getFullYear(), today.getMonth(), today.getDate()), new Date(today.getFullYear() + 3, 0, 1))[0];

export const recurrenceLabel = (r: Recurrence) =>
  r.interval === 1 ? { DAY: "Daily", WEEK: "Weekly", MONTH: "Monthly", YEAR: "Yearly" }[r.unit]
    : r.unit === "MONTH" && r.interval === 3 ? "Quarterly" : `Every ${r.interval} ${r.unit.toLowerCase()}s`;
export const periodDays = (r: Recurrence) => r.interval * { DAY: 1, WEEK: 7, MONTH: 30, YEAR: 365 }[r.unit];

/** Forecast per month = fixed items + average of recent variable bills, times how often each falls in that month. */
export function forecast(events: EventItem[], payments: Payment[], today: Date, ahead = 3) {
  return Array.from({ length: ahead }, (_, i) => {
    const from = new Date(today.getFullYear(), today.getMonth() + i + 1, 1);
    const to = new Date(today.getFullYear(), today.getMonth() + i + 2, 0, 23, 59);
    let known = 0, predicted = 0;
    for (const ev of events.filter((x) => x.active)) {
      const n = occurrences(ev, from, to).length;
      if (ev.defaultAmountPaise !== null) known += n * ev.defaultAmountPaise;
      else predicted += n * (typicalAmount(payments, ev.id) ?? 0);
    }
    known += payments.filter((p) => !p.eventId && !p.paidDate && p.dueDate >= iso(from) && p.dueDate <= iso(to))
      .reduce((s, p) => s + p.amountPaise, 0); // planned one-time expenses
    return { key: monthKey(from), known, predicted, total: known + predicted,
      low: known + Math.round(predicted * 0.9), high: known + Math.round(predicted * 1.1) };
  });
}
