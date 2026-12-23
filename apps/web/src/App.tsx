import * as Accordion from "@radix-ui/react-accordion";
import * as Collapsible from "@radix-ui/react-collapsible";
import { signOut } from "./Auth";
import { supabase } from "./supabase";
import { useMemo, useState } from "react";
import { googleEvents } from "./mock";
import { useLedger } from "./useLedger";
import type { Category } from "./types";
import { calendarMonth, forecast, inr, iso, monthLabel, monthlyTotals, nextDue, periodDays, ledgerView, type LedgerView, monthSummary, payStatus, STATUS_COLOR, STATUS_LABEL, type Status, recurrenceLabel, typicalAmount, withAverages } from "./selectors";
import type { EventItem, Payment, Recurrence } from "./types";
import "./styles.css";

type Tab = "home" | "calendar" | "items" | "forecast";
const today = new Date();
let catList: Category[] = [];
const getCats = () => catList;
const cat = (id: string): Category => catList.find((c) => c.id === id) ?? { id: "", name: "Other", color: "#94a3b8" };
const todayIso = iso(today);
/** Home list order: past due first, then upcoming, then paid, then snoozed. */
const STATUS_ORDER: Record<Status, number> = { overdue: 0, soon: 1, paid: 2, snoozed: 3 };
const Dot = ({ status }: { status: Status }) => <span className="dot" title={STATUS_LABEL[status]} style={{ background: STATUS_COLOR[status] }} />;
const entryStatus = (e: { payment?: Payment }, date: string): Status => (e.payment ? payStatus(e.payment, todayIso) : date < todayIso ? "overdue" : "soon");
function StatusLegend() {
  return (
    <div className="legend" aria-label="Colour legend">
      {(["paid", "soon", "overdue", "snoozed"] as Status[]).map((s) => <span key={s}><i className="pdot" style={{ background: STATUS_COLOR[s] }} />{STATUS_LABEL[s]}</span>)}
    </div>
  );
}
/** One bill that expands in place (accordion). `panel` null = a planned date with nothing to edit yet. */
function BillRow({ id, head, panel }: { id: string; head: React.ReactNode; panel: React.ReactNode | null }) {
  if (!panel) return <div className="card billrow"><div className="billhead">{head}</div></div>;
  return (
    <Accordion.Item value={id} className="card billrow">
      <Accordion.Header asChild><div>
        <Accordion.Trigger className="billhead">{head}<span className="chev" aria-hidden="true">⌄</span></Accordion.Trigger>
      </div></Accordion.Header>
      <Accordion.Content className="acc-content"><div className="panel">{panel}</div></Accordion.Content>
    </Accordion.Item>
  );
}

const sixMonthsAgo = (() => { const d = new Date(); d.setMonth(d.getMonth() - 6); return iso(d); })();
const short = (d: Date | string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const dayLabel = (d: string) => {
  const n = Math.round((new Date(d).getTime() - today.getTime()) / 864e5);
  return n < 0 ? `${-n}d overdue` : n === 0 ? "today" : `in ${n}d`;
};

export function App() {
  const [tab, setTab] = useState<Tab>("home");
  const L = useLedger();
  const [editPlan, setEditPlan] = useState("");
  catList = L.cats;
  const { items } = L;
  const closedIds = new Set(items.filter((i) => !i.active).map((i) => i.id));
  const payments = withAverages(L.payments.filter((p) => p.paidDate || !p.eventId || !closedIds.has(p.eventId)), items); // a closed plan has no open bills; guesses use past averages
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState(""); // the bill that is expanded
  const [tag, setTag] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const allTags = useMemo(() => [...new Set([...items.flatMap((x) => x.tags), ...payments.flatMap((p) => p.tags ?? [])])].sort(), [items, payments]);

  const v = useMemo(() => ledgerView(items, payments), [items, payments]);
  const [cur, setCur] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const isNow = cur.getFullYear() === today.getFullYear() && cur.getMonth() === today.getMonth();
  const shift = (n: number) => setCur((c) => new Date(c.getFullYear(), c.getMonth() + n, 1));
  const month = useMemo(() => monthSummary(items, payments, cur.getFullYear(), cur.getMonth(), v), [items, payments, v, cur]);
  const totals = useMemo(() => monthlyTotals(payments, cur, v), [payments, v, cur]);
  const fc = useMemo(() => forecast(items, payments, cur, v), [items, payments, v, cur]);
  const later = useMemo(() => payments.filter((p) => payStatus(p, todayIso) === "overdue" && p.dueDate.slice(0, 7) !== todayIso.slice(0, 7)).sort((a, b) => a.dueDate.localeCompare(b.dueDate)), [payments]);
  const [saveError, setSaveError] = useState("");
  const snooze = async (id: string, until: string | null) => {
    try { setSaveError(""); await L.snooze(id, until); setOpen(""); }
    catch (e) { setSaveError((e as Error).message); }
  };
  /** Colour of a plan = its open bill (the plan itself has no date to be late on). */
  const planStatus = (x: EventItem): Status => {
    const open = payments.filter((p) => p.eventId === x.id && !p.paidDate).sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
    return open ? payStatus(open, todayIso) : "paid";
  };
  const pay = async (id: string, amountPaise: number, date: string, cardEventId: string | null, note: string, nextDue?: string) => {
    try { setSaveError(""); await L.pay(id, amountPaise, date, cardEventId, note, nextDue); setOpen(""); }
    catch (e) { setSaveError((e as Error).message); }
  };
  /** The form that opens inside a bill: pay it (open bills) or edit its note (paid bills). */
  const panelFor = (p: Payment | undefined): React.ReactNode =>
    !p ? null : <PayPanel p={p} cards={v.cards} isBill={v.isBill(p)} lastCard={lastCard(payments, p)} typical={typicalAmount(payments, p.eventId)} nextOpen={payments.filter((x) => x.eventId === p.eventId && !x.paidDate && x.id !== p.id).map((x) => x.dueDate).sort()[0] ?? ""} onClose={() => setOpen("")} onSave={pay} onSnooze={snooze} />;
  /** "+ Add" opens this form in place instead of a pop-up. */
  const addPanel = (
    <Collapsible.Root open={adding} onOpenChange={setAdding}>
      <Collapsible.Content className="acc-content"><div className="card panel">
        <AddSheet onClose={() => setAdding(false)}
          onSaveItem={async (x) => { try { setSaveError(""); await L.addItem(x); setAdding(false); } catch (e) { setSaveError((e as Error).message); } }}
          onSaveOnce={async (p) => { try { setSaveError(""); await L.addOnce(p); setAdding(false); } catch (e) { setSaveError((e as Error).message); } }} />
      </div></Collapsible.Content>
    </Collapsible.Root>
  );
  const expected = month.expected;
  const ringPct = expected > 0 ? Math.min(month.paid / expected, 1) : 0;
  const unpaidCount = month.list.filter((p) => !p.paidDate).length + month.plannedCount;
  const lastMonth = totals.length > 1 ? totals[totals.length - 2].paid : 0;
  const delta = lastMonth > 0 ? Math.round(((expected - lastMonth) / lastMonth) * 100) : null;
  const max = Math.max(...totals.map((t) => t.paid), fc[0].total, 1);
  const labels = [...new Set(items.map((x) => recurrenceLabel(x.recurrence)))]
    .sort((a, b) => periodDays(items.find((x) => recurrenceLabel(x.recurrence) === a)!.recurrence) - periodDays(items.find((x) => recurrenceLabel(x.recurrence) === b)!.recurrence));
  const oneTime = payments.filter((p) => !p.eventId && (!tag || p.tags?.includes(tag))).sort((a, b) => b.dueDate.localeCompare(a.dueDate));

  if (L.loading) return <div className="app"><p className="muted">Loading your ledger…</p></div>;
  if (L.error) return (
    <div className="app"><div className="card"><b>Couldn't load your data</b><div className="k">{L.error}</div>
      <div className="row" style={{ border: 0 }}><button className="primary" onClick={() => { location.reload(); }}>Retry</button>{supabase && <button onClick={() => signOut()}>Sign out</button>}</div></div></div>
  );

  return (
    <div className="app">
      {saveError && <div className="card" role="alert"><div className="k">Couldn't save: {saveError}</div></div>}
      <h1>dash-ledger{supabase && <button className="linkbtn" onClick={() => signOut()}>Sign out</button>}</h1>
      {tab === "home" && (
        <>
          <div className="homehead">
            <div>
              <div className="k">{isNow ? today.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" }) : cur.getFullYear()}</div>
              <div className="monthnav">
                <button className="navbtn" onClick={() => shift(-1)} aria-label="Previous month">‹</button>
                <div className="monthname">{cur.toLocaleDateString("en-IN", { month: "long" })}</div>
                <button className="navbtn" onClick={() => shift(1)} aria-label="Next month">›</button>
                {!isNow && <button className="linkbtn" onClick={() => setCur(new Date(today.getFullYear(), today.getMonth(), 1))}>Today</button>}
              </div>
            </div>
            <button className="primary addbtn" onClick={() => setAdding(!adding)} aria-label="Add expense" aria-expanded={adding}>{adding ? "Close" : "+ Add"}</button>
          </div>
          {addPanel}
          <div className="card ringcard">
            <div className="ring">
              <svg width="176" height="176" viewBox="0 0 176 176" aria-hidden="true">
                <circle cx="88" cy="88" r="74" fill="none" stroke="var(--line)" strokeWidth="14" />
                <circle cx="88" cy="88" r="74" fill="none" stroke="var(--accent)" strokeWidth="14" strokeLinecap="round"
                  strokeDasharray={`${2 * Math.PI * 74 * ringPct} ${2 * Math.PI * 74}`} transform="rotate(-90 88 88)" />
              </svg>
              <div className="ringtxt"><div className="big">{inr(month.paid)}</div><div className="k">paid so far</div></div>
            </div>
            <div className="k ringsub">of about <b>{inr(expected)}</b> expected this month</div>
          </div>
          <div className="duo">
            <div className="card"><div className="k">Still to pay</div><div className="v">{inr(month.due)}</div><div className="k">{unpaidCount} {unpaidCount === 1 ? "bill" : "bills"}</div></div>
            <div className="card"><div className="k">vs last month</div>
              <div className={`v ${delta !== null && delta > 0 ? "late" : "ok"}`}>{delta === null ? "n/a" : `${delta > 0 ? "+" : ""}${delta}% est.`}</div>
              <div className="k">{inr(lastMonth)} then</div></div>
          </div>
          <StatusLegend />
          <div className="sechead"><h2>Bills in {cur.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</h2></div>
          {month.entries.length === 0 && <div className="card k">Nothing on the ledger for this month.</div>}
          <Accordion.Root type="single" collapsible value={open} onValueChange={setOpen}>
          {[...month.entries].sort((x, y) => STATUS_ORDER[entryStatus(x, x.date)] - STATUS_ORDER[entryStatus(y, y.date)] || x.date.localeCompare(y.date) || x.title.localeCompare(y.title)).map((e, i) => (
            <BillRow key={e.payment?.id ?? `${e.date}${e.title}${i}`} id={e.payment?.id ?? ""} panel={panelFor(e.payment)} head={<>
              <div className="grow">
                <div className="t"><Dot status={entryStatus(e, e.date)} />{e.title}{e.eventId && v.cardIds.has(e.eventId) && <span className="chip">card bill</span>}</div>
                <div className="k">{short(e.date)} · {e.status === "paid" ? `paid${e.payment?.paidDate ? ` ${short(e.payment.paidDate)}` : ""}` : e.status === "due" ? (isNow ? dayLabel(e.date) : "due") : "planned"}</div>
                {e.payment?.note && <div className="note">{e.payment.note}</div>}
              </div>
              <div className={`amt${e.status === "paid" ? "" : " guess"}`}>{e.amountPaise === null ? <span className="k">varies</span> : `${e.status === "paid" ? "" : "≈ "}${inr(e.amountPaise)}`}</div>
            </>} />
          ))}
          {isNow && later.length > 0 && (
          <>
          <div className="sechead"><h2>Overdue from earlier months</h2>{later.length > 3 && <button className="linkbtn" onClick={() => setShowAll(!showAll)}>{showAll ? "Show less" : `See all ${later.length}`}</button>}</div>
          {(showAll ? later : later.slice(0, 3)).map((p) => (
            <BillRow key={p.id} id={p.id} panel={panelFor(p)} head={<>
              <div className="grow">
                <div className="t"><Dot status={payStatus(p, todayIso)} />{p.title}{!p.eventId && <span className="chip">one-time</span>}{v.isBill(p) && <span className="chip">card bill</span>}{p.dueDate.slice(0, 7) !== iso(today).slice(0, 7) && <span className="chip">{new Date(`${p.dueDate}T12:00:00`).toLocaleDateString("en-IN", { month: "short" })} bill</span>}</div>
                <div className={`k ${dayLabel(p.dueDate).includes("overdue") ? "late" : ""}`}>{short(p.dueDate)} · {dayLabel(p.dueDate)}</div>
                {p.note && <div className="note">{p.note}</div>}
              </div>
              <div className={`amt${p.isEstimate ? " guess" : ""}`}>{p.isEstimate ? "≈ " : ""}{inr(v.isBill(p) ? v.cash(p) : p.amountPaise)}{p.isEstimate && <div className="k est">{v.isBill(p) && v.chargedTo(p.id) > 0 ? `incl. ${inr(v.chargedTo(p.id))} on card` : "estimate"}</div>}</div>
            </>} />
          ))}
          </>
          )}
          </Accordion.Root>
          <h2>Last 6 months and forecast</h2>
          <div className="card bars">
            {totals.map((t) => <Bar key={t.key} label={monthLabel(t.key)} value={t.paid} max={max} />)}
            <Bar label={monthLabel(fc[0].key)} value={fc[0].total} max={max} forecast />
          </div>
        </>
      )}

      {tab === "calendar" && <CalendarView items={items} payments={payments} open={open} setOpen={setOpen} panelFor={panelFor} />}

      {tab === "items" && (
        <>
          <button className="primary" onClick={() => setAdding(!adding)} aria-expanded={adding}>{adding ? "Close" : "+ Add expense or plan"}</button>
          {addPanel}
          <div>{allTags.map((t) => <span key={t} className={`chip ${tag === t ? "on" : ""}`} onClick={() => setTag(tag === t ? null : t)}>#{t}</span>)}</div>
          {tag && <TagSummary tag={tag} payments={payments} v={v} />}
          {labels.map((l) => {
            const list = items.filter((x) => x.active && recurrenceLabel(x.recurrence) === l && (!tag || x.tags.includes(tag)));
            return list.length > 0 && (
              <div key={l}><h2>{l}</h2><div className="card">
                {list.map((x) => (
                  <div key={x.id}><div className="row">
                    <div><Dot status={planStatus(x)} />{x.name}
                      <div className="k">{cat(x.categoryId).name} · next {short(nextDue(x, today))} · remind {x.remindDaysBefore}d before</div>
                      {x.tags.map((t) => <span className="chip" key={t}>#{t}</span>)}
                      <div className="hist">
                        {payments.filter((p) => p.eventId === x.id && p.paidDate).filter((p) => periodDays(x.recurrence) > 40 || p.paidDate! >= sixMonthsAgo).sort((a, b) => b.paidDate!.localeCompare(a.paidDate!)).slice(0, 5)
                          .map((p) => <div key={p.id}><span>{short(p.paidDate!)}</span><span>{inr(p.amountPaise)}</span></div>)}
                      </div></div>
                    <div>{x.defaultAmountPaise === null ? <span className="k">varies</span> : inr(x.defaultAmountPaise)}
                      <button className="linkbtn" style={{ float: "none", display: "block", marginLeft: "auto" }} onClick={() => setEditPlan(editPlan === x.id ? "" : x.id)}>{editPlan === x.id ? "Hide" : "Edit"}</button></div>
                  </div>
                  {editPlan === x.id && <div className="panel"><AddSheet edit={x} onClose={() => setEditPlan("")} onSaveItem={async (n) => { try { setSaveError(""); await L.saveItem(n); setEditPlan(""); } catch (e) { setSaveError((e as Error).message); } }} /></div>}
                  </div>
                ))}
              </div></div>
            );
          })}
          {items.some((x) => !x.active) && (
            <div><h2>Closed plans</h2><div className="card">
              {items.filter((x) => !x.active && (!tag || x.tags.includes(tag))).map((x) => (
                <div className="row" key={x.id} style={{ opacity: 0.7 }}>
                  <div>{x.name}<div className="k">{cat(x.categoryId).name} · {recurrenceLabel(x.recurrence)} · closed</div></div>
                  <button className="linkbtn" style={{ float: "none" }} onClick={() => L.setActive(x, true).catch((e) => setSaveError((e as Error).message))}>Reopen</button>
                </div>
              ))}
            </div></div>
          )}
          {oneTime.length > 0 && (
            <div><h2>One-time</h2><div className="card">
              {oneTime.map((p) => (
                <div className="row" key={p.id}>
                  <div><Dot status={payStatus(p, todayIso)} />{p.title}
                    <div className="k">{short(p.dueDate)} · {p.paidDate ? "paid" : dayLabel(p.dueDate)}</div>
                    {p.tags?.map((t) => <span className="chip" key={t}>#{t}</span>)}</div>
                  <div className={p.isEstimate ? "guess" : ""}>{p.isEstimate ? "≈ " : ""}{inr(p.amountPaise)}</div>
                </div>
              ))}
            </div></div>
          )}
        </>
      )}

      {tab === "forecast" && (
        <>
          <h2>Next 3 months</h2>
          {fc.map((m) => (
            <div className="card" key={m.key}>
              <div className="row"><b>{monthLabel(m.key)}</b><b>{inr(m.total)}</b></div>
              <div className="row"><span className="k">Fixed items and planned one-time</span><span>{inr(m.known)}</span></div>
              <div className="row"><span className="k">Variable (recent average)</span><span>{inr(m.predicted)}</span></div>
              <div className="k">Likely range {inr(m.low)} to {inr(m.high)}</div>
            </div>
          ))}
          <h2>This month by category</h2>
          <div className="card">
            {getCats().map((c) => ({ c, sum: month.list.filter((p) => p.categoryId === c.id).reduce((s, p) => s + v.spend(p), 0) }))
              .filter((x) => x.sum > 0).sort((a, b) => b.sum - a.sum).map(({ c, sum }) => (
                <div className="row" key={c.id}><span>{c.name}</span><span>{inr(sum)}</span></div>
              ))}
          </div>
        </>
      )}

      <nav className="nav">
        {(["home", "calendar", "items", "forecast"] as Tab[]).map((t) => (
          <button key={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>{t === "home" ? "Home" : t === "calendar" ? "Calendar" : t === "items" ? "Plans" : "Forecast"}</button>
        ))}
      </nav>
    </div>
  );
}

function Bar({ label, value, max, forecast }: { label: string; value: number; max: number; forecast?: boolean }) {
  const pct = value > 0 ? Math.max((value / max) * 100, 3) : 0;
  return (
    <div className={`bar${forecast ? " f" : ""}`} title={`${label}: ${inr(value)}${forecast ? " (forecast)" : ""}`}>
      <div className="track"><i style={{ height: `${pct}%` }} /></div>
      <span>{label}</span>
    </div>
  );
}

const presets: Record<string, Recurrence | null> = {
  ONCE: null, WEEKLY: { unit: "WEEK", interval: 1 }, MONTHLY: { unit: "MONTH", interval: 1 }, QUARTERLY: { unit: "MONTH", interval: 3 },
  HALF_YEARLY: { unit: "MONTH", interval: 6 }, YEARLY: { unit: "YEAR", interval: 1 },
};

const presetKey = (r: Recurrence) => Object.entries(presets).find(([, v]) => v && v.unit === r.unit && v.interval === r.interval)?.[0] ?? "CUSTOM";

/** The new-plan form; with `edit` it changes an existing plan instead. */
/** Everything paid under one tag (a project such as #interior): total, by month, and every entry. */
function TagSummary({ tag, payments, v }: { tag: string; payments: Payment[]; v: LedgerView }) {
  const list = payments.filter((p) => p.paidDate && p.tags?.includes(tag) && !v.isBill(p)).sort((a, b) => b.paidDate!.localeCompare(a.paidDate!));
  const total = list.reduce((s, p) => s + p.amountPaise, 0);
  const months = [...list.reduce((m, p) => m.set(p.paidDate!.slice(0, 7), (m.get(p.paidDate!.slice(0, 7)) ?? 0) + p.amountPaise), new Map<string, number>())].sort((a, b) => b[0].localeCompare(a[0]));
  return (
    <div className="card">
      <div className="row" style={{ border: 0 }}><div><b>#{tag}</b><div className="k">{list.length} payment{list.length === 1 ? "" : "s"} so far</div></div><div><b>{inr(total)}</b></div></div>
      {list.length > 0 && <>
        <div className="hist">{months.map(([m, t]) => <div key={m}><span>{new Date(`${m}-01T12:00:00`).toLocaleString("en-IN", { month: "short", year: "numeric" })}</span><span>{inr(t)}</span></div>)}</div>
        <div className="hist" style={{ marginTop: 10 }}>{list.map((p) => <div key={p.id}><span>{short(p.paidDate!)} · {p.title}{p.note ? ` (${p.note})` : ""}</span><span>{inr(p.amountPaise)}</span></div>)}</div>
      </>}
    </div>
  );
}

function AddSheet({ onSaveItem, onSaveOnce, onClose, edit }: { onSaveItem: (x: EventItem) => void; onSaveOnce?: (p: Payment) => void; onClose: () => void; edit?: EventItem }) {
  const nd = edit ? iso(nextDue(edit, today)) : "";
  const [f, setF] = useState(edit ? { name: edit.name, amount: edit.defaultAmountPaise === null ? "" : String(edit.defaultAmountPaise / 100), repeat: presetKey(edit.recurrence), n: String(edit.recurrence.interval), unit: edit.recurrence.unit, date: nd, categoryId: edit.categoryId, remind: String(edit.remindDaysBefore), tags: edit.tags.map((t) => `#${t}`).join(", "), card: !!edit.isCardBill, note: "" }
    : { name: "", amount: "", repeat: "MONTHLY", n: "50", unit: "DAY", date: iso(today), categoryId: getCats()[0]?.id ?? "", remind: "3", tags: "", card: false, note: "" });
  const [paidChoice, setPaidChoice] = useState<boolean | null>(null); // null = decide from the date
  const set = (k: string, v: string | boolean) => setF((s) => ({ ...s, [k]: v }));
  const tags = f.tags.split(",").map((t) => t.trim().replace(/^#/, "").toLowerCase()).filter(Boolean);
  const paidNow = paidChoice ?? f.date <= iso(today); // a past or today date means it is already paid
  const save = () => {
    const paise = f.amount ? Math.round(Number(f.amount) * 100) : null;
    if (f.repeat === "ONCE" && onSaveOnce) return onSaveOnce({ id: `o${Date.now()}`, eventId: null, title: f.name, categoryId: f.categoryId, tags,
      amountPaise: paise ?? 0, dueDate: f.date, paidDate: paidNow ? f.date : null, isEstimate: !paidNow, note: f.note.trim() || undefined });
    const recurrence = f.repeat === "CUSTOM" ? { unit: f.unit as Recurrence["unit"], interval: Math.max(1, Number(f.n) || 1) } : presets[f.repeat]!;
    if (edit) return onSaveItem({ ...edit, name: f.name.trim(), categoryId: f.categoryId, tags, recurrence, startDate: f.date !== nd ? f.date : edit.startDate,
      defaultAmountPaise: paise, remindDaysBefore: Number(f.remind) || 0, isCardBill: f.card });
    onSaveItem({ id: `e${Date.now()}`, name: f.name, kind: "DEBIT", categoryId: f.categoryId, tags, recurrence, startDate: f.date,
      defaultAmountPaise: paise, remindDaysBefore: Number(f.remind) || 0, active: true, isCardBill: f.card });
  };
  return (
    <div>
      <b>{edit ? "Edit plan" : "New expense or plan"}</b>
      <label>Name</label><input value={f.name} onChange={(e) => set("name", e.target.value)} />
      <label>Amount in ₹ (empty if it varies; you can edit it when paying)</label><input inputMode="numeric" value={f.amount} onChange={(e) => set("amount", e.target.value)} />
      <label>Repeats</label>
      <select value={f.repeat} onChange={(e) => set("repeat", e.target.value)}>
        {!edit && <option value="ONCE">One time only</option>}<option value="WEEKLY">Weekly</option><option value="MONTHLY">Monthly</option>
        <option value="QUARTERLY">Every 3 months</option><option value="HALF_YEARLY">Every 6 months</option><option value="YEARLY">Yearly</option><option value="CUSTOM">Custom (every N days, weeks...)</option>
      </select>
      {f.repeat === "CUSTOM" && <div style={{ display: "flex", gap: 8 }}>
        <input inputMode="numeric" value={f.n} onChange={(e) => set("n", e.target.value)} />
        <select value={f.unit} onChange={(e) => set("unit", e.target.value)}><option value="DAY">days</option><option value="WEEK">weeks</option><option value="MONTH">months</option><option value="YEAR">years</option></select>
      </div>}
      <label>{f.repeat === "ONCE" ? (paidNow ? "Paid on" : "Due date") : "Next due date"}</label><input type="date" value={f.date} onChange={(e) => set("date", e.target.value)} />
      {f.repeat === "ONCE" && <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <input type="checkbox" style={{ width: "auto" }} checked={paidNow} onChange={(e) => setPaidChoice(e.target.checked)} />Already paid on this date</label>}
      <label>Category</label>
      <select value={f.categoryId} onChange={(e) => set("categoryId", e.target.value)}>{getCats().map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <label>Tags (comma separated)</label><input value={f.tags} onChange={(e) => set("tags", e.target.value)} placeholder="home, car" />
      {f.repeat === "ONCE" && <><label>Note (optional, e.g. who you paid and for what)</label><input value={f.note} onChange={(e) => set("note", e.target.value)} /></>}
      {f.repeat !== "ONCE" && <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <input type="checkbox" style={{ width: "auto" }} checked={f.card} onChange={(e) => set("card", e.target.checked)} />This is a credit card bill (bills paid with this card won't be counted twice)</label>}
      {f.repeat !== "ONCE" && <><label>Remind me (days before)</label><input inputMode="numeric" value={f.remind} onChange={(e) => set("remind", e.target.value)} /></>}
      <div className="row" style={{ border: 0 }}><button onClick={onClose}>Cancel</button><button className="primary" disabled={!f.name || !f.date} onClick={save}>{edit ? "Save changes" : "Save"}</button></div>
      {edit && <button className="linkbtn" style={{ float: "none" }} onClick={() => onSaveItem({ ...edit, active: false })}>Close this plan</button>}
    </div>
  );
}

/** The card an item was charged to last time (so repeat bills default to it). */
function lastCard(payments: Payment[], p: Payment): string {
  if (p.paidDate) return payments.find((x) => x.id === p.cardPaymentId)?.eventId ?? ""; // an edited bill keeps its own card
  if (!p.eventId) return "";
  const prev = payments.filter((x) => x.eventId === p.eventId && x.paidDate && x.cardPaymentId).sort((a, b) => b.dueDate.localeCompare(a.dueDate))[0];
  return payments.find((x) => x.id === prev?.cardPaymentId)?.eventId ?? "";
}

function PayPanel({ p, cards, isBill, lastCard, typical, nextOpen, onSave, onSnooze, onClose }: { p: Payment; cards: EventItem[]; isBill: boolean; lastCard: string; typical: number | null; nextOpen: string; onSave: (id: string, paise: number, date: string, cardEventId: string | null, note: string, nextDue?: string) => void; onSnooze: (id: string, until: string | null) => void; onClose: () => void }) {
  const [card, setCard] = useState(lastCard);
  const [note, setNote] = useState(p.note ?? "");
  const [until, setUntil] = useState(p.snoozedUntil ?? iso(new Date(today.getTime() + 7 * 864e5)));
  const [amount, setAmount] = useState(p.amountPaise ? String(p.amountPaise / 100) : ""); // exact, paise included
  const [date, setDate] = useState(p.paidDate ?? iso(today));
  const paid = !!p.paidDate;
  const [nextDue, setNextDue] = useState(p.paidDate ? nextOpen : ""); // a paid bill shows the plan's next due date
  return (
    <div>
      <b>{paid ? "Edit payment" : "Mark as paid"}</b>
      <label>Amount paid in ₹{paid ? "" : " (edit if the bill differs)"}</label>
      <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
      <div className="k">{!paid && p.isEstimate ? "Estimated amount. " : ""}{typical ? `Typical of recent payments ${inr(typical)}.` : ""}</div>
      <label>Paid on</label><input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      <label>Note (optional)</label><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. includes extra for renovation" />
      {!!p.eventId && !isBill && <><label>Next due date (optional, e.g. when this recharge expires)</label><input type="date" value={nextDue} min={date} onChange={(e) => setNextDue(e.target.value)} /></>}
      {!isBill && cards.length > 0 && <>
        <label>Paid with</label>
        <select value={card} onChange={(e) => setCard(e.target.value)}>
          <option value="">Bank, UPI or cash</option>
          {cards.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        {card && <div className="k">Counted as spending now. The card bill carries it, so it isn't counted twice.</div>}
      </>}
      {isBill && <div className="k">Enter the total of the card bill. Items you charged to this card are already inside it.</div>}
      <div className="row" style={{ border: 0 }}>
        <button onClick={onClose}>Cancel</button>
        <button className="primary" disabled={!(Number(amount) > 0)} onClick={() => onSave(p.id, Math.round(Number(amount) * 100), date, card || null, note, nextDue && nextDue !== (p.paidDate ? nextOpen : "") ? nextDue : undefined)}>{paid ? "Save changes" : "Confirm"}</button>
      </div>
      {!paid && <div className="snoozebox">
        <label>Not paying yet? Snooze until</label>
        <div style={{ display: "flex", gap: 8 }}>
          <input type="date" value={until} min={iso(today)} onChange={(e) => setUntil(e.target.value)} />
          <button disabled={!until} onClick={() => onSnooze(p.id, until)}>Snooze</button>
        </div>
        {p.snoozedUntil && <button className="linkbtn" onClick={() => onSnooze(p.id, null)}>Clear snooze</button>}
      </div>}
    </div>
  );
}

function CalendarView({ items, payments, open, setOpen, panelFor }: { items: EventItem[]; payments: Payment[]; open: string; setOpen: (v: string) => void; panelFor: (p: Payment | undefined) => React.ReactNode }) {
  const [cursor, setCursor] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [sel, setSel] = useState(iso(today));
  const [showG, setShowG] = useState(true);
  const y = cursor.getFullYear(), m = cursor.getMonth();
  const map = useMemo(() => calendarMonth(items, payments, y, m), [items, payments, y, m]);
  const g = useMemo(() => googleEvents(today), []);
  const cells = [...Array(new Date(y, m, 1).getDay()).fill(null), ...Array.from({ length: new Date(y, m + 1, 0).getDate() }, (_, i) => i + 1)];
  const key = (d: number) => iso(new Date(y, m, d, 12));
  const monthTotal = Object.values(map).flat().reduce((s, e) => s + (e.amountPaise ?? 0), 0);
  const dayEntries = map[sel] ?? [], dayG = showG ? g.filter((e) => e.date === sel) : [];
  const move = (n: number) => setCursor(new Date(y, m + n, 1));
  return (
    <>
      <div className="row" style={{ border: 0 }}>
        <button onClick={() => move(-1)}>‹</button>
        <div style={{ textAlign: "center" }}><b>{cursor.toLocaleString("en-IN", { month: "long", year: "numeric" })}</b><div className="k">Ledger total {inr(monthTotal)}</div></div>
        <button onClick={() => move(1)}>›</button>
      </div>
      <div className="card">
        <div className="calg">
          {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <div key={i}>{d}</div>)}
          {cells.map((d, i) => d === null ? <div key={i} /> : (
            <button key={i} className={`${key(d) === sel ? "sel" : ""} ${key(d) === iso(today) ? "tod" : ""}`} onClick={() => setSel(key(d))}>
              {d}<div>
                {(map[key(d)] ?? []).slice(0, 3).map((e, j) => <span key={j} className="pdot" style={{ background: STATUS_COLOR[entryStatus(e, key(d))] }} />)}
                {showG && g.some((e) => e.date === key(d)) && <span className="gdot" />}
              </div>
            </button>
          ))}
        </div>
        <div className="legend" aria-label="Calendar legend">
          {(["paid", "soon", "overdue", "snoozed"] as Status[]).map((s) => <span key={s}><i className="pdot" style={{ background: STATUS_COLOR[s] }} />{STATUS_LABEL[s]}</span>)}
          {showG && <span><i className="gdot" />Google Calendar event</span>}
        </div>
        <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input type="checkbox" style={{ width: "auto" }} checked={showG} onChange={(e) => setShowG(e.target.checked)} />Show Google Calendar events (◆, mock data)
        </label>
      </div>
      <h2>{short(sel)}</h2>
      <div>
        {dayEntries.length + dayG.length === 0 && <div className="card k">Nothing on this day.</div>}
        <Accordion.Root type="single" collapsible value={open} onValueChange={setOpen}>
        {dayEntries.map((e, i) => (
          <BillRow key={e.payment?.id ?? i} id={e.payment?.id ?? ""} panel={panelFor(e.payment)} head={<>
            <div className="grow"><Dot status={entryStatus(e, sel)} />{e.title}<div className="k">{e.status === "paid" ? "paid" : e.payment?.snoozedUntil && e.payment.snoozedUntil >= todayIso ? `snoozed until ${short(e.payment.snoozedUntil)}` : e.status === "due" ? dayLabel(sel) : "planned"}</div>{e.payment?.note && <div className="note">{e.payment.note}</div>}</div>
            <div className={`amt${e.status === "paid" ? "" : " guess"}`}>{e.amountPaise === null ? <span className="k">varies</span> : inr(e.amountPaise)}</div>
          </>} />
        ))}
        </Accordion.Root>
        {dayG.map((e) => <div className="card row" key={e.id}><div>◆ {e.title}<div className="k">Google Calendar{e.time ? ` · ${e.time}` : ""}</div></div></div>)}
      </div>
    </>
  );
}
