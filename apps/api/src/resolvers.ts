import { GraphQLError } from "graphql";
import type { AuthUser } from "./auth.js";
import * as svc from "./services.js";

export interface Context {
  user: AuthUser | null;
}

const need = (ctx: Context): AuthUser => {
  if (!ctx.user) throw new GraphQLError("Sign in required", { extensions: { code: "UNAUTHENTICATED", http: { status: 401 } } });
  return ctx.user;
};

export const resolvers = {
  Query: {
    health: () => "ok",
    me: async (_: unknown, __: unknown, ctx: Context) => {
      const u = need(ctx);
      return svc.ensureUser(u.id, u.email);
    },
    categories: async (_: unknown, __: unknown, ctx: Context) => svc.listCategories(need(ctx).id),
    events: async (_: unknown, __: unknown, ctx: Context) => (await svc.listEvents(need(ctx).id)).map(svc.eventOut),
    payments: async (_: unknown, a: { from?: string | null; to?: string | null }, ctx: Context) => {
      const uid = need(ctx).id;
      await svc.ensureUpcoming(uid);
      return (await svc.listPayments(uid, a.from, a.to)).map(svc.paymentOut);
    },
  },
  Mutation: {
    createCategory: (_: unknown, a: { name: string; color?: string | null }, ctx: Context) => svc.createCategory(need(ctx).id, a.name, a.color),
    createEvent: async (_: unknown, a: { input: Parameters<typeof svc.createEvent>[1] }, ctx: Context) => svc.eventOut(await svc.createEvent(need(ctx).id, a.input)),
    updateEvent: async (_: unknown, a: { id: string; input: Parameters<typeof svc.updateEvent>[2] }, ctx: Context) => svc.eventOut(await svc.updateEvent(need(ctx).id, a.id, a.input)),
    deleteEvent: (_: unknown, a: { id: string }, ctx: Context) => svc.deleteEvent(need(ctx).id, a.id),
    createPayment: async (_: unknown, a: { input: Parameters<typeof svc.createPayment>[1] }, ctx: Context) => svc.paymentOut(await svc.createPayment(need(ctx).id, a.input)),
    snoozePayment: async (_: unknown, a: { id: string; until?: string | null }, ctx: Context) => svc.paymentOut(await svc.snoozePayment(need(ctx).id, a.id, a.until)),
    setPaymentNote: async (_: unknown, a: { id: string; note?: string | null }, ctx: Context) => svc.paymentOut(await svc.setPaymentNote(need(ctx).id, a.id, a.note)),
    markPaid: async (_: unknown, a: { id: string; amountPaise: number; paidDate: string; method?: string | null; cardEventId?: string | null; note?: string | null; nextDueDate?: string | null }, ctx: Context) =>
      svc.paymentOut(await svc.markPaid(need(ctx).id, a.id, a.amountPaise, a.paidDate, a.method, a.cardEventId, a.note, a.nextDueDate)),
    deletePayment: (_: unknown, a: { id: string }, ctx: Context) => svc.deletePayment(need(ctx).id, a.id),
  },
};
