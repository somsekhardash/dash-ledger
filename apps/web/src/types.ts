// Draft of the data model: every field the UI needs lives here.
export type Kind = "DEBIT" | "CREDIT" | "INVESTMENT";
export type Unit = "DAY" | "WEEK" | "MONTH" | "YEAR";

export interface Category { id: string; name: string; color: string }

/** Repeat rule: every `interval` units. Monthly = MONTH/1, quarterly = MONTH/3, every 50 days = DAY/50. */
export interface Recurrence { unit: Unit; interval: number }

/** A repeating item (EMI, subscription, service plan). One-time expenses are Payments with eventId = null. */
export interface EventItem {
  id: string; name: string; kind: Kind; categoryId: string; tags: string[];
  recurrence: Recurrence;
  startDate: string; endDate?: string; // startDate anchors the schedule (first or any past/next due date)
  defaultAmountPaise: number | null; // null = varies each time (cards, electricity)
  remindDaysBefore: number; active: boolean; note?: string;
  isCardBill?: boolean; // a credit card bill: a settlement of items charged to the card, not new spending
}

/** One payment instance. eventId is null for a one-time expense. */
export interface Payment {
  id: string; eventId: string | null; title: string; categoryId: string; tags?: string[];
  amountPaise: number; dueDate: string; paidDate: string | null; // ISO yyyy-mm-dd
  method?: string; note?: string;
  cardPaymentId?: string | null; // the card bill this item was charged to
  snoozedUntil?: string | null; // postponed on purpose; grey until this date
  // amountPaise is an estimate until paid; the DB should keep expected and actual amounts separately.
  isEstimate?: boolean;
  /** The amount was entered for this bill (not a guess), so it is never replaced by an average. */
  firm?: boolean;
}

/** An event read from Google Calendar (read-only overlay). */
export interface GoogleEvent { id: string; title: string; date: string; time?: string }
