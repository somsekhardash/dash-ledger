import { useMemo, useState } from "react";
import { buildPayments, categories, events as seedEvents, googleEvents } from "./mock";
import { calendarMonth, forecast, inr, iso, monthLabel, monthlyTotals, nextDue, periodDays, recurrenceLabel, thisMonth, typicalAmount, upcoming } from "./selectors";
import type { EventItem, Payment, Recurrence } from "./types";
import "./styles.css";

type Tab = "calendar" | "items" | "insights";
const today = new Date();
const cat = (id: string) => categories.find((c) => c.id === id)!;
const short = (d: Date | string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const dayLabel = (d: string) => {
  const n = Math.round((new Date(d).getTime() - today.getTime()) / 864e5);
  return n < 0 ? `${-n}d overdue` : n === 0 ? "today" : `in ${n}d`;
};

export function App() {
  const [tab, setTab] = useState<Tab>("calendar");
  const [payments, setPayments] = useState<Payment[]>(() => buildPayments(today));
  const [items, setItems] = useState<EventItem[]>(seedEvents);
  const [adding, setAdding] = useState(false);
  const [paying, setPaying] = useState<Payment | null>(null);
  const [tag, setTag] = useState<string | null>(null);
  const allTags = useMemo(() => [...new Set([...items.flatMap((x) => x.tags), ...payments.flatMap((p) => p.tags ?? [])])].sort(), [items, payments]);

  const month = useMemo(() => thisMonth(payments, today), [payments]);
  const totals = useMemo(() => monthlyTotals(payments, today), [payments]);
  const fc = useMemo(() => forecast(items, payments, today), [items, payments]);
  const soon = useMemo(() => upcoming(payments, today), [payments]);
  const pay = (id: string, amountPaise: number, date: string) => {
    setPayments((ps) => ps.map((p) => (p.id === id ? { ...p, amountPaise, paidDate: date, isEstimate: false } : p)));
    setPaying(null);
  };
  const max = Math.max(...totals.map((t) => t.paid), fc[0].total, 1);
  const labels = [...new Set(items.map((x) => recurrenceLabel(x.recurrence)))]
    .sort((a, b) => periodDays(items.find((x) => recurrenceLabel(x.recurrence) === a)!.recurrence) - periodDays(items.find((x) => recurrenceLabel(x.recurrence) === b)!.recurrence));
  const oneTime = payments.filter((p) => !p.eventId && (!tag || p.tags?.includes(tag))).sort((a, b) => b.dueDate.localeCompare(a.dueDate));

  return (
    <div className="app">
      {tab !== "calendar" && <h1>{tab === "items" ? "Plans" : "Insights"}</h1>}
      {tab === "insights" && (
        <>
          <div className="grid">
            <div className="card"><div className="k">Paid</div><div className="v ok">{inr(month.paid)}</div></div>
            <div className="card"><div className="k">Still due</div><div className="v">{inr(month.due)}</div></div>
            <div className="card"><div className="k">Next month</div><div className="v">{inr(fc[0].total)}</div></div>
          </div>
          <h2>Due in the next 30 days</h2>
          <div className="card">
            {soon.length === 0 && <div className="k">Nothing due. 🎉</div>}
            {soon.map((p) => (
              <div className="row" key={p.id}>
                <div><span className="dot" style={{ background: cat(p.categoryId).color }} />{p.title}{!p.eventId && <span className="chip">one-time</span>}
                  <div className={`k ${dayLabel(p.dueDate).includes("overdue") ? "late" : ""}`}>{short(p.dueDate)} · {dayLabel(p.dueDate)}</div></div>
                <div>{p.isEstimate ? "≈ " : ""}{inr(p.amountPaise)} <button onClick={() => setPaying(p)}>Paid</button></div>
              </div>
            ))}
          </div>
          <h2>Last 6 months and forecast</h2>
          <div className="card bars">
            {totals.map((t) => <div className="bar" key={t.key}><i style={{ height: `${(t.paid / max) * 90}px` }} />{monthLabel(t.key)}</div>)}
            <div className="bar f"><i style={{ height: `${(fc[0].total / max) * 90}px` }} />{monthLabel(fc[0].key)}</div>
          </div>
        </>
      )}

      {tab === "calendar" && <CalendarView items={items} payments={payments} onPay={setPaying} />}

      {tab === "items" && (
        <>
          <button className="primary" onClick={() => setAdding(true)}>+ Add expense or plan</button>
          <div>{allTags.map((t) => <span key={t} className={`chip ${tag === t ? "on" : ""}`} onClick={() => setTag(tag === t ? null : t)}>#{t}</span>)}</div>
          {labels.map((l) => {
            const list = items.filter((x) => recurrenceLabel(x.recurrence) === l && (!tag || x.tags.includes(tag)));
            return list.length > 0 && (
              <div key={l}><h2>{l}</h2><div className="card">
                {list.map((x) => (
                  <div className="row" key={x.id}>
                    <div><span className="dot" style={{ background: cat(x.categoryId).color }} />{x.name}
                      <div className="k">{cat(x.categoryId).name} · next {short(nextDue(x, today))} · remind {x.remindDaysBefore}d before</div>
                      {x.tags.map((t) => <span className="chip" key={t}>#{t}</span>)}</div>
                    <div>{x.defaultAmountPaise === null ? <span className="k">varies</span> : inr(x.defaultAmountPaise)}</div>
                  </div>
                ))}
              </div></div>
            );
          })}
          {oneTime.length > 0 && (
            <div><h2>One-time</h2><div className="card">
              {oneTime.map((p) => (
                <div className="row" key={p.id}>
                  <div><span className="dot" style={{ background: cat(p.categoryId).color }} />{p.title}
                    <div className="k">{short(p.dueDate)} · {p.paidDate ? "paid" : dayLabel(p.dueDate)}</div>
                    {p.tags?.map((t) => <span className="chip" key={t}>#{t}</span>)}</div>
                  <div>{p.isEstimate ? "≈ " : ""}{inr(p.amountPaise)}</div>
                </div>
              ))}
            </div></div>
          )}
        </>
      )}

      {tab === "insights" && (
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
            {categories.map((c) => ({ c, sum: month.list.filter((p) => p.categoryId === c.id).reduce((s, p) => s + p.amountPaise, 0) }))
              .filter((x) => x.sum > 0).sort((a, b) => b.sum - a.sum).map(({ c, sum }) => (
                <div className="row" key={c.id}><span><span className="dot" style={{ background: c.color }} />{c.name}</span><span>{inr(sum)}</span></div>
              ))}
          </div>
        </>
      )}

      {paying && <PaySheet p={paying} typical={typicalAmount(payments, paying.eventId)} onClose={() => setPaying(null)} onSave={pay} />}
      {adding && <AddSheet onClose={() => setAdding(false)}
        onSaveItem={(x) => { setItems((i) => [...i, x]); setAdding(false); }}
        onSaveOnce={(p) => { setPayments((ps) => [...ps, p]); setAdding(false); }} />}
      {tab === "calendar" && !adding && !paying && (
        <button className="fab" aria-label="Add expense or plan" onClick={() => setAdding(true)}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
        </button>
      )}
      <nav className="nav">
        {([["calendar", "Calendar", "M4 7a2 2 0 012-2h12a2 2 0 012 2v11a2 2 0 01-2 2H6a2 2 0 01-2-2zM4 10h16M9 3v4M15 3v4"],
          ["items", "Plans", "M8 7h12M8 12h12M8 17h12M4 7h.01M4 12h.01M4 17h.01"],
          ["insights", "Insights", "M5 20V10M12 20V4M19 20v-7"]] as [Tab, string, string][]).map(([t, label, d]) => (
          <button key={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)} aria-current={tab === t ? "page" : undefined}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}

const presets: Record<string, Recurrence | null> = {
  ONCE: null, WEEKLY: { unit: "WEEK", interval: 1 }, MONTHLY: { unit: "MONTH", interval: 1 }, QUARTERLY: { unit: "MONTH", interval: 3 },
  HALF_YEARLY: { unit: "MONTH", interval: 6 }, YEARLY: { unit: "YEAR", interval: 1 },
};

function AddSheet({ onSaveItem, onSaveOnce, onClose }: { onSaveItem: (x: EventItem) => void; onSaveOnce: (p: Payment) => void; onClose: () => void }) {
  const [f, setF] = useState({ name: "", amount: "", repeat: "MONTHLY", n: "50", unit: "DAY", date: iso(today), categoryId: "home", remind: "3", tags: "" });
  const set = (k: string, v: string) => setF((s) => ({ ...s, [k]: v }));
  const tags = f.tags.split(",").map((t) => t.trim().replace(/^#/, "").toLowerCase()).filter(Boolean);
  const save = () => {
    const paise = f.amount ? Number(f.amount) * 100 : null;
    if (f.repeat === "ONCE") return onSaveOnce({ id: `o${Date.now()}`, eventId: null, title: f.name, categoryId: f.categoryId, tags,
      amountPaise: paise ?? 0, dueDate: f.date, paidDate: null, isEstimate: true });
    const recurrence = f.repeat === "CUSTOM" ? { unit: f.unit as Recurrence["unit"], interval: Math.max(1, Number(f.n) || 1) } : presets[f.repeat]!;
    onSaveItem({ id: `e${Date.now()}`, name: f.name, kind: "DEBIT", categoryId: f.categoryId, tags, recurrence, startDate: f.date,
      defaultAmountPaise: paise, remindDaysBefore: Number(f.remind) || 0, active: true });
  };
  return (
    <div className="card" style={{ position: "fixed", inset: "auto 12px 70px", maxWidth: 456, margin: "0 auto", boxShadow: "0 10px 40px #0006", maxHeight: "75vh", overflow: "auto" }}>
      <b>New expense or plan</b>
      <label>Name</label><input value={f.name} onChange={(e) => set("name", e.target.value)} />
      <label>Amount in ₹ (empty if it varies; you can edit it when paying)</label><input inputMode="numeric" value={f.amount} onChange={(e) => set("amount", e.target.value)} />
      <label>Repeats</label>
      <select value={f.repeat} onChange={(e) => set("repeat", e.target.value)}>
        <option value="ONCE">One time only</option><option value="WEEKLY">Weekly</option><option value="MONTHLY">Monthly</option>
        <option value="QUARTERLY">Every 3 months</option><option value="HALF_YEARLY">Every 6 months</option><option value="YEARLY">Yearly</option><option value="CUSTOM">Custom (every N days, weeks...)</option>
      </select>
      {f.repeat === "CUSTOM" && <div style={{ display: "flex", gap: 8 }}>
        <input inputMode="numeric" value={f.n} onChange={(e) => set("n", e.target.value)} />
        <select value={f.unit} onChange={(e) => set("unit", e.target.value)}><option value="DAY">days</option><option value="WEEK">weeks</option><option value="MONTH">months</option><option value="YEAR">years</option></select>
      </div>}
      <label>{f.repeat === "ONCE" ? "Due date" : "Next due date"}</label><input type="date" value={f.date} onChange={(e) => set("date", e.target.value)} />
      <label>Category</label>
      <select value={f.categoryId} onChange={(e) => set("categoryId", e.target.value)}>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <label>Tags (comma separated)</label><input value={f.tags} onChange={(e) => set("tags", e.target.value)} placeholder="home, car" />
      {f.repeat !== "ONCE" && <><label>Remind me (days before)</label><input inputMode="numeric" value={f.remind} onChange={(e) => set("remind", e.target.value)} /></>}
      <div className="row" style={{ border: 0 }}><button onClick={onClose}>Cancel</button><button className="primary" disabled={!f.name || !f.date} onClick={save}>Save</button></div>
    </div>
  );
}

function PaySheet({ p, typical, onSave, onClose }: { p: Payment; typical: number | null; onSave: (id: string, paise: number, date: string) => void; onClose: () => void }) {
  const [amount, setAmount] = useState(p.amountPaise ? String(Math.round(p.amountPaise / 100)) : "");
  const [date, setDate] = useState(iso(today));
  return (
    <div className="card" style={{ position: "fixed", inset: "auto 12px 70px", maxWidth: 456, margin: "0 auto", boxShadow: "0 10px 40px #0006" }}>
      <b>Mark {p.title} as paid</b>
      <label>Amount paid in ₹ (edit if the bill differs)</label>
      <input autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
      <div className="k">{p.isEstimate ? "Estimated amount. " : ""}{typical ? `Recent average ${inr(typical)}.` : ""}</div>
      <label>Paid on</label><input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      <div className="row" style={{ border: 0 }}>
        <button onClick={onClose}>Cancel</button>
        <button className="primary" disabled={!(Number(amount) > 0)} onClick={() => onSave(p.id, Math.round(Number(amount) * 100), date)}>Confirm</button>
      </div>
    </div>
  );
}

function CalendarView({ items, payments, onPay }: { items: EventItem[]; payments: Payment[]; onPay: (p: Payment) => void }) {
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
        <button className="iconbtn" aria-label="Previous month" onClick={() => move(-1)}>‹</button>
        <div style={{ textAlign: "center" }}><b style={{ fontSize: 18 }}>{cursor.toLocaleString("en-IN", { month: "long", year: "numeric" })}</b><div className="k">{inr(monthTotal)} on the ledger{showG ? ` · ${g.filter((e) => e.date.startsWith(iso(cursor).slice(0, 7))).length} Google events` : ""}</div></div>
        <button className="iconbtn" aria-label="Next month" onClick={() => move(1)}>›</button>
      </div>
      <div className="card">
        <div className="calg">
          {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <div key={i}>{d}</div>)}
          {cells.map((d, i) => d === null ? <div key={i} /> : (
            <button key={i} aria-label={`${d} ${cursor.toLocaleString("en-IN", { month: "long" })}`} className={`${key(d) === sel ? "sel" : ""} ${key(d) === iso(today) ? "tod" : ""}`} onClick={() => setSel(key(d))}>
              {d}<div>
                {(map[key(d)] ?? []).slice(0, 3).map((e, j) => <span key={j} className="pdot" style={{ background: cat(e.categoryId).color, opacity: e.status === "paid" ? 0.35 : 1 }} />)}
                {showG && g.some((e) => e.date === key(d)) && <span className="gdot" />}
              </div>
            </button>
          ))}
        </div>
        <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input type="checkbox" style={{ width: "auto" }} checked={showG} onChange={(e) => setShowG(e.target.checked)} />Show Google Calendar events (◆, mock data)
        </label>
      </div>
      <h2>{new Date(`${sel}T12:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}</h2>
      <div className="card">
        {dayEntries.length + dayG.length === 0 && <div className="k">Nothing on this day.</div>}
        {dayEntries.map((e, i) => (
          <div className="row" key={i}>
            <div><span className="dot" style={{ background: cat(e.categoryId).color }} />{e.title}<div className="k">{e.status === "paid" ? "paid" : e.status === "due" ? dayLabel(sel) : "planned"}</div></div>
            <div>{e.amountPaise === null ? <span className="k">varies</span> : inr(e.amountPaise)} {e.status === "due" && e.payment && <button onClick={() => onPay(e.payment!)}>Paid</button>}</div>
          </div>
        ))}
        {dayG.map((e) => <div className="row" key={e.id}><div>◆ {e.title}<div className="k">Google Calendar{e.time ? ` · ${e.time}` : ""}</div></div></div>)}
      </div>
    </>
  );
}
