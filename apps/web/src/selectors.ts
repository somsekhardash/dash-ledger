import type { EventItem, Payment, Recurrence } from "./types";

export const inr = (paise: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(paise / 100);
export const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const ym = (iso: string) => iso.slice(0, 7);
export const monthLabel = (key: string) =>
  new Date(`${key}-01T12:00:00`).toLocaleString("en-IN", { month: "short" });

/**
 * Credit cards. A card bill is a settlement, so it counts as spending only for what was NOT already
 * tracked as an item charged to that card ("other card spending"). Cash going out counts the whole bill.
 */
export function ledgerView(items: EventItem[], payments: Payment[]) {
  const cardIds = new Set(items.filter((i) => i.isCardBill).map((i) => i.id));
  const isBill = (p: Payment) => !!p.eventId && cardIds.has(p.eventId);
  const charged = new Map<string, number>();
  for (const p of payments) if (p.cardPaymentId) charged.set(p.cardPaymentId, (charged.get(p.cardPaymentId) ?? 0) + p.amountPaise);
  const chargedTo = (id: string) => charged.get(id) ?? 0;
  /** Typical untracked part of a card bill: average of (total minus tracked items) over the last 3 paid bills. */
  const typicalOther = (eventId: string | null): number | null => {
    const last = payments.filter((p) => p.eventId === eventId && p.paidDate).sort((a, b) => b.dueDate.localeCompare(a.dueDate)).slice(0, 3);
    return last.length ? Math.round(last.reduce((s, p) => s + Math.max(0, p.amountPaise - chargedTo(p.id)), 0) / last.length) : null;
  };
  const other = (p: Payment) => p.paidDate ? Math.max(0, p.amountPaise - chargedTo(p.id))
    : (typicalOther(p.eventId) ?? Math.max(0, p.amountPaise - chargedTo(p.id)));
  /** A snoozed, unpaid bill is skipped for now: it counts for nothing until the snooze ends. */
  const skipped = (p: Payment) => !p.paidDate && !!p.snoozedUntil && p.snoozedUntil >= new Date().toISOString().slice(0, 10);
  /** What this payment adds to spending. */
  const spend = (p: Payment) => (skipped(p) ? 0 : isBill(p) ? other(p) : p.amountPaise);
  /** What still has to leave your bank for this payment (0 once paid). */
  const cash = (p: Payment) => (p.paidDate || skipped(p) ? 0 : isBill(p) ? chargedTo(p.id) + other(p) : p.amountPaise);
  const cards = items.filter((i) => i.isCardBill && i.active);
  return { cardIds, isBill, skipped, chargedTo, typicalOther, spend, cash, cards };
}
export type LedgerView = ReturnType<typeof ledgerView>;

export function monthlyTotals(payments: Payment[], today: Date, v: LedgerView, count = 6) {
  return Array.from({ length: count }, (_, i) => {
    const key = monthKey(new Date(today.getFullYear(), today.getMonth() - (count - 1 - i), 1));
    const paid = payments.filter((p) => p.paidDate && ym(p.dueDate) === key).reduce((s, p) => s + v.spend(p), 0);
    return { key, paid };
  });
}

export function thisMonth(payments: Payment[], today: Date, v: LedgerView) {
  const key = monthKey(today);
  const list = payments.filter((p) => ym(p.dueDate) === key);
  const paid = list.filter((p) => p.paidDate).reduce((s, p) => s + v.spend(p), 0);
  const expected = list.reduce((s, p) => s + v.spend(p), 0);
  const due = list.reduce((s, p) => s + v.cash(p), 0); // cash still to go out this month
  return { paid, due, expected, list };
}

/** Suggested amount for a bill: the middle value of its last 6 paid amounts, so one-off extras don't skew it. */
export const typicalAmount = (payments: Payment[], eventId: string | null) => {
  const v = payments.filter((p) => p.eventId === eventId && p.paidDate).sort((a, b) => b.dueDate.localeCompare(a.dueDate)).slice(0, 6).map((p) => p.amountPaise).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = v.length >> 1;
  return Math.round(v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2);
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

export interface CalEntry { title: string; categoryId: string; amountPaise: number | null; status: "paid" | "due" | "planned"; payment?: Payment; eventId?: string }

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
      if (seen.has(`${ev.id}|${iso(d)}`) || iso(d) < iso(new Date())) continue;
      push(iso(d), { title: ev.name, categoryId: ev.categoryId, amountPaise: ev.defaultAmountPaise ?? typicalAmount(payments, ev.id), status: "planned", eventId: ev.id });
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
export function forecast(events: EventItem[], payments: Payment[], today: Date, v: LedgerView, ahead = 3) {
  return Array.from({ length: ahead }, (_, i) => {
    const from = new Date(today.getFullYear(), today.getMonth() + i + 1, 1);
    const to = new Date(today.getFullYear(), today.getMonth() + i + 2, 0, 23, 59);
    let known = 0, predicted = 0;
    for (const ev of events.filter((x) => x.active)) {
      const n = occurrences(ev, from, to).length;
      if (ev.isCardBill) predicted += n * (v.typicalOther(ev.id) ?? typicalAmount(payments, ev.id) ?? 0); // only the untracked part
      else if (typicalAmount(payments, ev.id) !== null) predicted += n * typicalAmount(payments, ev.id)!; // average of past payments
      else known += n * (ev.defaultAmountPaise ?? 0);
    }
    known += payments.filter((p) => !p.eventId && !p.paidDate && p.dueDate >= iso(from) && p.dueDate <= iso(to))
      .reduce((s, p) => s + p.amountPaise, 0); // planned one-time expenses
    return { key: monthKey(from), known, predicted, total: known + predicted,
      low: known + Math.round(predicted * 0.9), high: known + Math.round(predicted * 1.1) };
  });
}

/** One month of the ledger for the Home screen: real payments plus plan dates that have no payment row yet. */
export function monthSummary(items: EventItem[], payments: Payment[], year: number, month: number, v: LedgerView) {
  const base = thisMonth(payments, new Date(year, month, 1), v);
  const entries = Object.entries(calendarMonth(items, payments, year, month))
    .flatMap(([date, list]) => list.map((e) => ({ date, ...e }))).sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
  let planned = 0, plannedCount = 0;
  for (const e of entries) {
    if (e.status !== "planned") continue;
    plannedCount++;
    planned += e.eventId && v.cardIds.has(e.eventId) ? (v.typicalOther(e.eventId) ?? e.amountPaise ?? 0) : (e.amountPaise ?? 0);
  }
  return { paid: base.paid, expected: base.expected + planned, due: base.due + planned, list: base.list, entries, plannedCount };
}

/** One simple colour per bill: paid green, past its date red, snoozed grey, otherwise yellow. */
export type Status = "paid" | "overdue" | "soon" | "snoozed";
export const STATUS_COLOR: Record<Status, string> = { paid: "#16a34a", overdue: "#ef4444", soon: "#eab308", snoozed: "#94a3b8" };
export const STATUS_LABEL: Record<Status, string> = { paid: "Paid", overdue: "Past due date", soon: "Upcoming", snoozed: "Snoozed" };
export function payStatus(p: Pick<Payment, "paidDate" | "dueDate" | "snoozedUntil">, todayIso: string): Status {
  if (p.paidDate) return "paid";
  if (p.snoozedUntil && p.snoozedUntil >= todayIso) return "snoozed";
  return p.dueDate < todayIso ? "overdue" : "soon";
}

/** Open bills whose amount is only a guess take the average of what that plan has cost before (card bills do their own averaging). */
export function withAverages(payments: Payment[], items: EventItem[]): Payment[] {
  const cards = new Set(items.filter((i) => i.isCardBill).map((i) => i.id));
  const avg = new Map<string, number | null>();
  return payments.map((p) => {
    if (p.paidDate || p.firm || !p.eventId || cards.has(p.eventId)) return p;
    if (!avg.has(p.eventId)) avg.set(p.eventId, typicalAmount(payments, p.eventId));
    const a = avg.get(p.eventId);
    return a ? { ...p, amountPaise: a } : p;
  });
}
