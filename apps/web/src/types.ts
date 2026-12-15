// These types are the draft of the data model: every field the UI needs lives here.
export type Frequency = "MONTHLY" | "YEARLY" | "WEEKLY" | "CUSTOM";
export type Kind = "DEBIT" | "CREDIT" | "INVESTMENT";

export interface Category { id: string; name: string; color: string }

/** A recurring item (rent, EMI, subscription). Variable bills have no default amount. */
export interface EventItem {
  id: string; name: string; kind: Kind; frequency: Frequency; categoryId: string;
  defaultAmountPaise: number | null; // null = varies each time (cards, electricity)
  dueDay: number; dueMonth?: number; // dueMonth only for YEARLY (1-12)
  remindDaysBefore: number; active: boolean; note?: string; tags: string[];
}

/** One payment instance. eventId is null for a one-off expense. */
export interface Payment {
  id: string; eventId: string | null; title: string; categoryId: string;
  amountPaise: number; dueDate: string; paidDate: string | null; // ISO yyyy-mm-dd
  method?: string; note?: string;
  // amountPaise is an estimate until paid; the DB should keep expected and actual amounts separately.
  isEstimate?: boolean;
}
