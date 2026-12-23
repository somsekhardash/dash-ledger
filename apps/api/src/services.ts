import type { Category, Event, Payment, Prisma } from "@prisma/client";
import { GraphQLError } from "graphql";
import { prisma } from "./db.js";

const fail = (message: string, code = "BAD_USER_INPUT"): never => {
  throw new GraphQLError(message, { extensions: { code } });
};

// ---- helpers: dates are yyyy-mm-dd strings, money is integer paise (BigInt in the DB)
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const toDate = (s: string): Date => {
  if (!DATE_RE.test(s) || Number.isNaN(Date.parse(`${s}T00:00:00Z`))) fail(`Invalid date "${s}", expected yyyy-mm-dd`);
  return new Date(`${s}T00:00:00Z`);
};
const fromDate = (d: Date | null): string | null => (d ? d.toISOString().slice(0, 10) : null);
const toPaise = (n: number | null | undefined): bigint | null => {
  if (n === null || n === undefined) return null;
  if (!Number.isFinite(n) || n < 0) fail("Amounts must be zero or positive");
  return BigInt(Math.round(n));
};
const fromPaise = (b: bigint | null): number | null => (b === null ? null : Number(b));

// ---- mappers (DB row -> GraphQL shape)
export const eventOut = (e: Event) => ({
  id: e.id, name: e.name, kind: e.kind, categoryId: e.categoryId, tags: e.tags,
  recurrenceUnit: e.recurrenceUnit, recurrenceInterval: e.recurrenceInterval,
  startDate: fromDate(e.startDate), endDate: fromDate(e.endDate),
  defaultAmountPaise: fromPaise(e.defaultAmountPaise), remindDaysBefore: e.remindDaysBefore,
  active: e.active, isCardBill: e.isCardBill, note: e.note,
});
export const paymentOut = (p: Payment) => ({
  id: p.id, eventId: p.eventId, categoryId: p.categoryId, title: p.title, tags: p.tags,
  dueDate: fromDate(p.dueDate), paidDate: fromDate(p.paidDate),
  expectedAmountPaise: fromPaise(p.expectedAmountPaise), amountPaise: fromPaise(p.amountPaise),
  method: p.method, note: p.note, needsReview: p.needsReview, cardPaymentId: p.cardPaymentId, snoozedUntil: fromDate(p.snoozedUntil),
});

// ---- users
export async function ensureUser(id: string, email: string) {
  return prisma.user.upsert({ where: { id }, update: {}, create: { id, email: email || `${id}@unknown.local` } });
}

// ---- categories
export const listCategories = (userId: string): Promise<Category[]> =>
  prisma.category.findMany({ where: { userId }, orderBy: { name: "asc" } });

export async function createCategory(userId: string, name: string, color?: string | null) {
  const clean = name.trim();
  if (!clean) fail("Category name is required");
  return prisma.category.upsert({
    where: { userId_name: { userId, name: clean } },
    update: color ? { color } : {},
    create: { userId, name: clean, ...(color ? { color } : {}) },
  });
}

// ---- ownership checks
async function assertOwnedCategory(userId: string, id?: string | null) {
  if (id && !(await prisma.category.findFirst({ where: { id, userId }, select: { id: true } }))) fail("Unknown category");
}
async function assertOwnedEvent(userId: string, id?: string | null) {
  if (id && !(await prisma.event.findFirst({ where: { id, userId }, select: { id: true } }))) fail("Unknown plan");
}

// ---- events (plans)
interface EventInput {
  name: string; kind?: "DEBIT" | "CREDIT" | "INVESTMENT" | null; categoryId?: string | null; tags?: string[] | null;
  recurrenceUnit: "DAY" | "WEEK" | "MONTH" | "YEAR"; recurrenceInterval?: number | null;
  startDate: string; endDate?: string | null; defaultAmountPaise?: number | null;
  remindDaysBefore?: number | null; active?: boolean | null; isCardBill?: boolean | null; note?: string | null;
}

function eventData(input: EventInput) {
  if (!input.name.trim()) fail("Name is required");
  const interval = input.recurrenceInterval ?? 1;
  if (!Number.isInteger(interval) || interval < 1) fail("Repeat interval must be a whole number of 1 or more");
  return {
    name: input.name.trim(),
    kind: input.kind ?? "DEBIT",
    categoryId: input.categoryId ?? null,
    tags: (input.tags ?? []).map((t) => t.trim()).filter(Boolean),
    recurrenceUnit: input.recurrenceUnit,
    recurrenceInterval: interval,
    startDate: toDate(input.startDate),
    endDate: input.endDate ? toDate(input.endDate) : null,
    defaultAmountPaise: toPaise(input.defaultAmountPaise),
    remindDaysBefore: input.remindDaysBefore ?? 2,
    active: input.active ?? true,
    isCardBill: input.isCardBill ?? false,
    note: input.note ?? null,
  } satisfies Omit<Prisma.EventUncheckedCreateInput, "userId">;
}

export const listEvents = (userId: string) => prisma.event.findMany({ where: { userId }, orderBy: { name: "asc" } });

export async function createEvent(userId: string, input: EventInput) {
  const data = eventData(input);
  await assertOwnedCategory(userId, data.categoryId);
  return prisma.event.create({ data: { ...data, userId } });
}

export async function updateEvent(userId: string, id: string, input: EventInput) {
  await assertOwnedEvent(userId, id);
  const data = eventData(input);
  await assertOwnedCategory(userId, data.categoryId);
  const ev = await prisma.event.update({ where: { id }, data });
  // payments carry a copy of the plan's name, category and tags: keep them in step
  await prisma.payment.updateMany({ where: { eventId: id, userId }, data: { title: ev.name, categoryId: ev.categoryId, tags: ev.tags } });
  return ev;
}

export async function deleteEvent(userId: string, id: string) {
  // past payments stay (event_id becomes null) so history is never lost
  const { count } = await prisma.event.deleteMany({ where: { id, userId } });
  return count > 0;
}

// ---- payments
interface PaymentInput {
  title: string; eventId?: string | null; categoryId?: string | null; tags?: string[] | null;
  dueDate: string; paidDate?: string | null; expectedAmountPaise?: number | null;
  amountPaise?: number | null; method?: string | null; note?: string | null;
}

export function listPayments(userId: string, from?: string | null, to?: string | null) {
  return prisma.payment.findMany({
    where: { userId, dueDate: { ...(from ? { gte: toDate(from) } : {}), ...(to ? { lte: toDate(to) } : {}) } },
    orderBy: [{ dueDate: "asc" }, { title: "asc" }],
  });
}

export async function createPayment(userId: string, input: PaymentInput) {
  if (!input.title.trim()) fail("Title is required");
  await assertOwnedEvent(userId, input.eventId);
  await assertOwnedCategory(userId, input.categoryId);
  return prisma.payment.create({
    data: {
      userId,
      title: input.title.trim(),
      eventId: input.eventId ?? null,
      categoryId: input.categoryId ?? null,
      tags: (input.tags ?? []).map((t) => t.trim()).filter(Boolean),
      dueDate: toDate(input.dueDate),
      paidDate: input.paidDate ? toDate(input.paidDate) : null,
      expectedAmountPaise: toPaise(input.expectedAmountPaise),
      amountPaise: toPaise(input.amountPaise),
      method: input.method ?? null,
      note: input.note ?? null,
    },
  });
}

export async function markPaid(userId: string, id: string, amountPaise: number, paidDate: string, method?: string | null, cardEventId?: string | null, note?: string | null, nextDueDate?: string | null) {
  const found = await prisma.payment.findFirst({ where: { id, userId }, select: { id: true, eventId: true, cardPaymentId: true, cardPayment: { select: { eventId: true } } } });
  if (!found) fail("Unknown payment");
  const paid = toDate(paidDate);
  let cardPaymentId: string | null = null;
  let cardName: string | null = null;
  if (cardEventId) {
    if (cardEventId === found!.eventId) fail("A card bill can't be charged to itself");
    const card = await prisma.event.findFirst({ where: { id: cardEventId, userId, isCardBill: true }, select: { id: true, name: true } });
    if (!card) fail("Unknown credit card");
    cardName = card!.name;
    // the item lands in the next open bill of that card (or the earliest open one if the date has passed)
    const open = await prisma.payment.findMany({ where: { userId, eventId: card!.id, paidDate: null }, orderBy: { dueDate: "asc" }, select: { id: true, dueDate: true } });
    // editing a bill that is already on this card keeps it on the same card bill
    cardPaymentId = found!.cardPayment?.eventId === card!.id ? found!.cardPaymentId : ((open.find((b) => b.dueDate >= paid) ?? open[0])?.id ?? null);
  }
  const updated = await prisma.payment.update({
    where: { id },
    data: {
      amountPaise: toPaise(amountPaise), paidDate: paid, needsReview: false,
      cardPaymentId, ...(note != null ? { note: note.trim() || null } : {}),
      ...(cardName ? { method: cardName } : method ? { method } : found!.cardPaymentId ? { method: null } : {}), // moved off a card: drop the card name
    },
  });
  // "next due date": the next bill of this plan lands exactly on that date (e.g. a recharge's expiry)
  if (nextDueDate && found!.eventId) {
    const next = toDate(nextDueDate);
    const ev = await prisma.event.findFirst({ where: { id: found!.eventId, userId } });
    if (ev) {
      const open = await prisma.payment.findFirst({ where: { userId, eventId: ev.id, paidDate: null, id: { not: id } }, orderBy: { dueDate: "asc" } });
      if (open) await prisma.payment.update({ where: { id: open.id }, data: { dueDate: next } });
      else await prisma.payment.create({ data: { userId, eventId: ev.id, categoryId: ev.categoryId, title: ev.name, tags: ev.tags, dueDate: next, expectedAmountPaise: ev.defaultAmountPaise } });
    }
  }
  return updated;
}

export async function setPaymentNote(userId: string, id: string, note?: string | null) {
  const found = await prisma.payment.findFirst({ where: { id, userId }, select: { id: true } });
  if (!found) fail("Unknown payment");
  return prisma.payment.update({ where: { id }, data: { note: note?.trim() || null } });
}

export async function snoozePayment(userId: string, id: string, until?: string | null) {
  const found = await prisma.payment.findFirst({ where: { id, userId }, select: { id: true, paidDate: true } });
  if (!found) fail("Unknown payment");
  if (found!.paidDate) fail("This bill is already paid");
  return prisma.payment.update({ where: { id }, data: { snoozedUntil: until ? toDate(until) : null } });
}

export async function deletePayment(userId: string, id: string) {
  const { count } = await prisma.payment.deleteMany({ where: { id, userId } });
  return count > 0;
}

// ---- schedule: keep exactly one open (unpaid) payment per active repeating plan
type Unit = "DAY" | "WEEK" | "MONTH" | "YEAR";
const nthDue = (start: Date, unit: Unit, interval: number, n: number): Date => {
  if (unit === "DAY" || unit === "WEEK") return new Date(start.getTime() + n * (unit === "DAY" ? 1 : 7) * interval * 864e5);
  const months = (unit === "MONTH" ? 1 : 12) * interval * n;
  const y = start.getUTCFullYear(), m = start.getUTCMonth() + months;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(start.getUTCDate(), last)));
};

const running = new Map<string, Promise<void>>();
export function ensureUpcoming(userId: string): Promise<void> {
  const busy = running.get(userId);
  if (busy) return busy;
  const job = (async () => {
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const events = await prisma.event.findMany({
      where: { userId, active: true },
      include: { payments: { select: { dueDate: true, paidDate: true, amountPaise: true }, orderBy: { dueDate: "desc" } } },
    });
    const rows: Prisma.PaymentCreateManyInput[] = [];
    for (const ev of events) {
      if (ev.payments.some((p) => p.paidDate === null && p.dueDate >= monthStart)) continue; // already has a current or upcoming open bill
      const latest = ev.payments[0]?.dueDate;
      let due: Date | null = null;
      for (let n = 0; n < 5000; n++) {
        const d = nthDue(ev.startDate, ev.recurrenceUnit, ev.recurrenceInterval, n);
        if (ev.endDate && d > ev.endDate) break;
        if (d >= monthStart && (!latest || d > latest)) { due = d; break; }
      }
      if (!due) continue;
      const paid = ev.payments.filter((p) => p.paidDate && p.amountPaise).slice(0, 3);
      const typical = paid.length ? BigInt(Math.round(paid.reduce((s, p) => s + Number(p.amountPaise), 0) / paid.length)) : null;
      rows.push({ userId, eventId: ev.id, categoryId: ev.categoryId, title: ev.name, tags: ev.tags, dueDate: due,
        expectedAmountPaise: ev.defaultAmountPaise ?? typical });
    }
    if (rows.length) await prisma.payment.createMany({ data: rows });
  })().finally(() => running.delete(userId));
  running.set(userId, job);
  return job;
}
