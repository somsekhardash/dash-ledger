import type { Category, EventItem, Payment } from "./types";

export const categories: Category[] = [
  { id: "loan", name: "Loans & EMIs", color: "#6366f1" },
  { id: "cards", name: "Credit cards", color: "#ef4444" },
  { id: "utilities", name: "Utilities", color: "#f59e0b" },
  { id: "insurance", name: "Insurance", color: "#10b981" },
  { id: "subs", name: "Subscriptions", color: "#06b6d4" },
  { id: "invest", name: "Investments", color: "#8b5cf6" },
  { id: "home", name: "Home & car", color: "#64748b" },
];

const e = (id: string, name: string, kind: EventItem["kind"], frequency: EventItem["frequency"],
  categoryId: string, rupees: number | null, dueDay: number, dueMonth?: number): EventItem => ({
  id, name, kind, frequency, categoryId, dueDay, dueMonth, remindDaysBefore: 3, active: true, tags: [],
  defaultAmountPaise: rupees === null ? null : rupees * 100,
});

// All amounts are fictional.
export const events: EventItem[] = [
  e("e1", "Home loan EMI", "DEBIT", "MONTHLY", "loan", 38000, 7),
  e("e2", "Credit card bill", "DEBIT", "MONTHLY", "cards", null, 28),
  e("e3", "Electricity", "DEBIT", "MONTHLY", "utilities", null, 26),
  e("e4", "Broadband", "DEBIT", "MONTHLY", "utilities", 800, 10),
  e("e5", "Index fund SIP", "INVESTMENT", "MONTHLY", "invest", 10000, 5),
  e("e6", "Home maintenance", "DEBIT", "MONTHLY", "home", 4000, 7),
  e("e7", "Life insurance", "DEBIT", "YEARLY", "insurance", 30000, 13, 6),
  e("e8", "Car insurance", "DEBIT", "YEARLY", "insurance", 17500, 20, 4),
  e("e9", "Streaming", "DEBIT", "YEARLY", "subs", 1500, 26, 2),
];

const tagMap: Record<string, string[]> = { e1: ["home"], e2: ["card"], e3: ["home", "berhampur"], e4: ["home"], e5: ["wealth"], e6: ["home"], e7: ["family"], e8: ["car"], e9: ["fun"] };
events.forEach((x) => { x.tags = tagMap[x.id] ?? []; });

const variableBase: Record<string, number> = { e2: 62000, e3: 1700 };
const iso = (d: Date) => d.toISOString().slice(0, 10);
let seed = 7;
const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);

export function buildPayments(today = new Date()): Payment[] {
  const out: Payment[] = [];
  for (let m = -6; m <= 0; m++) {
    for (const ev of events.filter((x) => x.frequency === "MONTHLY")) {
      const due = new Date(today.getFullYear(), today.getMonth() + m, ev.dueDay, 12);
      const rupees = ev.defaultAmountPaise !== null ? ev.defaultAmountPaise / 100
        : Math.round(variableBase[ev.id] * (0.8 + rnd() * 0.5));
      const past = due <= today;
      out.push({ id: `p${out.length}`, eventId: ev.id, title: ev.name, categoryId: ev.categoryId,
        amountPaise: rupees * 100, dueDate: iso(due), paidDate: past ? iso(due) : null, isEstimate: ev.defaultAmountPaise === null && !past });
    }
  }
  // one-off expenses
  out.push({ id: "px1", eventId: null, title: "Car service", categoryId: "home",
    amountPaise: 850000, dueDate: iso(new Date(today.getFullYear(), today.getMonth() - 2, 12, 12)),
    paidDate: iso(new Date(today.getFullYear(), today.getMonth() - 2, 12, 12)), method: "UPI" });
  return out;
}
