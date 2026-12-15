import type { Category, EventItem, GoogleEvent, Payment, Unit } from "./types";
import { iso, occurrences } from "./selectors";

export const categories: Category[] = [
  { id: "loan", name: "Loans & EMIs", color: "#6366f1" },
  { id: "cards", name: "Credit cards", color: "#ef4444" },
  { id: "utilities", name: "Utilities", color: "#f59e0b" },
  { id: "insurance", name: "Insurance", color: "#10b981" },
  { id: "subs", name: "Subscriptions", color: "#06b6d4" },
  { id: "invest", name: "Investments", color: "#8b5cf6" },
  { id: "home", name: "Home & car", color: "#64748b" },
];

const now = new Date();
const daysAgo = (n: number) => iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n, 12));
const e = (id: string, name: string, kind: EventItem["kind"], categoryId: string, rupees: number | null,
  unit: Unit, interval: number, startDate: string, tags: string[] = []): EventItem => ({
  id, name, kind, categoryId, tags, recurrence: { unit, interval }, startDate,
  defaultAmountPaise: rupees === null ? null : rupees * 100, remindDaysBefore: 3, active: true,
});

// All amounts are fictional.
export const events: EventItem[] = [
  e("e1", "Home loan EMI", "DEBIT", "loan", 38000, "MONTH", 1, "2025-05-07", ["home"]),
  e("e2", "Credit card bill", "DEBIT", "cards", null, "MONTH", 1, "2025-05-28", ["card"]),
  e("e3", "Electricity", "DEBIT", "utilities", null, "MONTH", 1, "2025-05-26", ["home"]),
  e("e4", "Broadband", "DEBIT", "utilities", 800, "MONTH", 1, "2025-05-10", ["home"]),
  e("e5", "Index fund SIP", "INVESTMENT", "invest", 10000, "MONTH", 1, "2025-05-05", ["wealth"]),
  e("e6", "Life insurance", "DEBIT", "insurance", 30000, "YEAR", 1, "2024-06-13", ["family"]),
  e("e7", "Car insurance", "DEBIT", "insurance", 17500, "YEAR", 1, "2024-04-20", ["car"]),
  e("e8", "Streaming", "DEBIT", "subs", 1500, "YEAR", 1, "2024-02-26", ["fun"]),
  e("e9", "Water purifier service", "DEBIT", "home", 1200, "DAY", 50, daysAgo(40), ["home"]),
  e("e10", "Pest control", "DEBIT", "home", 2500, "DAY", 90, daysAgo(60), ["home"]),
  e("e11", "Health check-up", "DEBIT", "insurance", 6000, "MONTH", 6, "2026-09-18", ["family"]),
];

const variableBase: Record<string, number> = { e2: 62000, e3: 1700 };
let seed = 7;
const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);

export function buildPayments(today = new Date()): Payment[] {
  const out: Payment[] = [];
  const from = new Date(today.getFullYear(), today.getMonth() - 6, 1);
  const to = new Date(today.getFullYear(), today.getMonth() + 1, 0, 23);
  for (const ev of events) {
    for (const due of occurrences(ev, from, to)) {
      const rupees = ev.defaultAmountPaise !== null ? ev.defaultAmountPaise / 100
        : Math.round(variableBase[ev.id] * (0.8 + rnd() * 0.5));
      const past = due <= today;
      out.push({ id: `p${out.length}`, eventId: ev.id, title: ev.name, categoryId: ev.categoryId,
        amountPaise: rupees * 100, dueDate: iso(due), paidDate: past ? iso(due) : null,
        isEstimate: ev.defaultAmountPaise === null && !past });
    }
  }
  // one-time expenses (not tied to any recurring item)
  const oneOff = (id: string, title: string, categoryId: string, rupees: number, dayOffset: number, paid: boolean, tags: string[]) => {
    const d = iso(new Date(today.getFullYear(), today.getMonth(), today.getDate() + dayOffset, 12));
    out.push({ id, eventId: null, title, categoryId, tags, amountPaise: rupees * 100, dueDate: d, paidDate: paid ? d : null, isEstimate: !paid });
  };
  oneOff("o1", "Car service", "home", 8500, -50, true, ["car"]);
  oneOff("o2", "Friend's wedding gift", "home", 3000, 4, false, ["gift"]);
  return out;
}

/** Fictional stand-in for events fetched from the Google Calendar API. */
export function googleEvents(today = new Date()): GoogleEvent[] {
  const d = (n: number) => iso(new Date(today.getFullYear(), today.getMonth(), today.getDate() + n, 12));
  return [
    { id: "g1", title: "Dentist", date: d(2), time: "17:00" }, { id: "g2", title: "Dinner with friends", date: d(6), time: "20:00" },
    { id: "g3", title: "Team offsite", date: d(11) }, { id: "g4", title: "Parents' anniversary", date: d(20) },
    { id: "g5", title: "Flight to Bhubaneswar", date: d(35), time: "07:30" },
  ];
}
