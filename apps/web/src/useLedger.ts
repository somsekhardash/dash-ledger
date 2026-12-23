import { useCallback, useEffect, useState } from "react";
import { gql, liveMode } from "./api";
import { buildPayments, categories as mockCats, events as mockEvents } from "./mock";
import type { Category, EventItem, Payment, Recurrence } from "./types";

const FALLBACK: Category = { id: "", name: "Other", color: "#94a3b8" };
const EV = `id name kind categoryId tags recurrenceUnit recurrenceInterval startDate endDate defaultAmountPaise remindDaysBefore active isCardBill note`;
const PAY = `id eventId categoryId title tags dueDate paidDate expectedAmountPaise amountPaise method note needsReview cardPaymentId snoozedUntil`;

/* eslint-disable @typescript-eslint/no-explicit-any */
const toItem = (e: any): EventItem => ({
  id: e.id, name: e.name, kind: e.kind, categoryId: e.categoryId ?? "", tags: e.tags,
  recurrence: { unit: e.recurrenceUnit, interval: e.recurrenceInterval },
  startDate: e.startDate, endDate: e.endDate ?? undefined,
  defaultAmountPaise: e.defaultAmountPaise, remindDaysBefore: e.remindDaysBefore, active: e.active, isCardBill: e.isCardBill, note: e.note ?? undefined,
});
const toPayment = (p: any): Payment => ({
  id: p.id, eventId: p.eventId, title: p.title, categoryId: p.categoryId ?? "", tags: p.tags,
  amountPaise: p.amountPaise ?? p.expectedAmountPaise ?? 0, dueDate: p.dueDate, paidDate: p.paidDate,
  method: p.method ?? undefined, note: p.note ?? undefined, cardPaymentId: p.cardPaymentId, snoozedUntil: p.snoozedUntil, isEstimate: !p.paidDate, firm: p.amountPaise != null,
});

export function useLedger() {
  const [cats, setCats] = useState<Category[]>(liveMode ? [] : mockCats);
  const [items, setItems] = useState<EventItem[]>(liveMode ? [] : mockEvents);
  const [payments, setPayments] = useState<Payment[]>(() => (liveMode ? [] : buildPayments(new Date())));
  const [loading, setLoading] = useState(liveMode);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!liveMode) return;
    try {
      setError("");
      const d = await gql<any>(`{ categories { id name color } events { ${EV} } payments { ${PAY} } }`);
      setCats(d.categories); setItems(d.events.map(toItem)); setPayments(d.payments.map(toPayment));
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const cat = (id: string) => cats.find((c) => c.id === id) ?? FALLBACK;

  const pay = async (id: string, amountPaise: number, paidDate: string, cardEventId?: string | null, note?: string, nextDueDate?: string | null) => {
    if (!liveMode) return setPayments((ps) => ps.map((p) => (p.id === id ? { ...p, amountPaise, paidDate, isEstimate: false, ...(note?.trim() ? { note: note.trim() } : {}) } : p)));
    const d = await gql<any>(`mutation($id: ID!, $a: Float!, $d: String!, $c: ID, $n: String, $x: String) { markPaid(id: $id, amountPaise: $a, paidDate: $d, cardEventId: $c, note: $n, nextDueDate: $x) { ${PAY} } }`,
      { id, a: amountPaise, d: paidDate, c: cardEventId ?? null, n: note ?? null, x: nextDueDate || null });
    setPayments((ps) => ps.map((p) => (p.id === id ? toPayment(d.markPaid) : p)));
    await load(); // the API opens the next bill of a repeating plan
  };

  const setNote = async (id: string, note: string) => {
    if (!liveMode) return setPayments((ps) => ps.map((p) => (p.id === id ? { ...p, note: note.trim() || undefined } : p)));
    const d = await gql<any>(`mutation($id: ID!, $n: String) { setPaymentNote(id: $id, note: $n) { ${PAY} } }`, { id, n: note });
    setPayments((ps) => ps.map((p) => (p.id === id ? toPayment(d.setPaymentNote) : p)));
  };

  const snooze = async (id: string, until: string | null) => {
    if (!liveMode) return setPayments((ps) => ps.map((p) => (p.id === id ? { ...p, snoozedUntil: until } : p)));
    const d = await gql<any>(`mutation($id: ID!, $u: String) { snoozePayment(id: $id, until: $u) { ${PAY} } }`, { id, u: until });
    setPayments((ps) => ps.map((p) => (p.id === id ? toPayment(d.snoozePayment) : p)));
  };

  const addItem = async (x: EventItem) => {
    if (!liveMode) return setItems((s) => [...s, x]);
    const d = await gql<any>(`mutation($i: EventInput!) { createEvent(input: $i) { ${EV} } }`, { i: {
      name: x.name, kind: x.kind, categoryId: x.categoryId || null, tags: x.tags,
      recurrenceUnit: x.recurrence.unit, recurrenceInterval: x.recurrence.interval, startDate: x.startDate,
      defaultAmountPaise: x.defaultAmountPaise, remindDaysBefore: x.remindDaysBefore, active: x.active, isCardBill: !!x.isCardBill } });
    setItems((s) => [...s, toItem(d.createEvent)]);
  };

  const addOnce = async (p: Payment) => {
    if (!liveMode) return setPayments((s) => [...s, p]);
    const d = await gql<any>(`mutation($i: PaymentInput!) { createPayment(input: $i) { ${PAY} } }`, { i: {
      title: p.title, categoryId: p.categoryId || null, tags: p.tags ?? [], dueDate: p.dueDate, note: p.note ?? null,
      ...(p.paidDate ? { paidDate: p.paidDate, amountPaise: p.amountPaise } : { expectedAmountPaise: p.amountPaise || null }) } });
    setPayments((s) => [...s, toPayment(d.createPayment)]);
  };

  /** Save changes to a plan (name, amount, tags, category, reminder, open/closed). Past payments are kept. */
  const saveItem = async (x: EventItem) => {
    if (liveMode) {
      await gql<any>(`mutation($id: ID!, $i: EventInput!) { updateEvent(id: $id, input: $i) { id } }`, { id: x.id, i: {
        name: x.name, kind: x.kind, categoryId: x.categoryId || null, tags: x.tags,
        recurrenceUnit: x.recurrence.unit, recurrenceInterval: x.recurrence.interval, startDate: x.startDate, endDate: x.endDate ?? null,
        defaultAmountPaise: x.defaultAmountPaise, remindDaysBefore: x.remindDaysBefore, active: x.active, isCardBill: !!x.isCardBill, note: x.note ?? null } });
      await load(); // payments carry a copy of the name and tags
    } else {
      setItems((s) => s.map((i) => (i.id === x.id ? x : i)));
      setPayments((ps) => ps.map((p) => (p.eventId === x.id ? { ...p, title: x.name, categoryId: x.categoryId, tags: x.tags } : p)));
    }
  };
  const setActive = (x: EventItem, active: boolean) => saveItem({ ...x, active });

  return { cats, cat, items, payments, loading, error, reload: load, pay, snooze, setNote, addItem, addOnce, setActive, saveItem };
}
export type { Recurrence };
