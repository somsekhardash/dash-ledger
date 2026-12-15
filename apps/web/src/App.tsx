import { useMemo, useState } from "react";
import { buildPayments, categories, events as seedEvents } from "./mock";
import { forecast, inr, monthLabel, monthlyTotals, thisMonth, typicalAmount, upcoming } from "./selectors";
import type { EventItem, Frequency, Payment } from "./types";
import "./styles.css";

type Tab = "home" | "items" | "forecast";
const today = new Date();
const cat = (id: string) => categories.find((c) => c.id === id)!;
const dayLabel = (iso: string) => {
  const d = Math.round((new Date(iso).getTime() - today.getTime()) / 864e5);
  return d < 0 ? `${-d}d overdue` : d === 0 ? "today" : `in ${d}d`;
};

export function App() {
  const [tab, setTab] = useState<Tab>("home");
  const [payments, setPayments] = useState<Payment[]>(() => buildPayments(today));
  const [items, setItems] = useState<EventItem[]>(seedEvents);
  const [adding, setAdding] = useState(false);
  const [paying, setPaying] = useState<Payment | null>(null);
  const [tag, setTag] = useState<string | null>(null);
  const allTags = useMemo(() => [...new Set(items.flatMap((x) => x.tags))].sort(), [items]);

  const month = useMemo(() => thisMonth(payments, today), [payments]);
  const totals = useMemo(() => monthlyTotals(payments, today), [payments]);
  const fc = useMemo(() => forecast(items, payments, today), [items, payments]);
  const soon = useMemo(() => upcoming(payments, today), [payments]);
  const pay = (id: string, amountPaise: number, date: string) => {
    setPayments((ps) => ps.map((p) => (p.id === id ? { ...p, amountPaise, paidDate: date, isEstimate: false } : p)));
    setPaying(null);
  };
  const max = Math.max(...totals.map((t) => t.paid), fc[0].total, 1);

  return (
    <div className="app">
      <h1>dash-ledger</h1>
      {tab === "home" && (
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
                <div><span className="dot" style={{ background: cat(p.categoryId).color }} />{p.title}
                  <div className={`k ${dayLabel(p.dueDate).includes("overdue") ? "late" : ""}`}>{dayLabel(p.dueDate)}</div></div>
                <div>{p.isEstimate ? "≈ " : ""}{inr(p.amountPaise)} <button onClick={() => setPaying(p)}>Paid</button></div>
              </div>
            ))}
          </div>
          <h2>Last 6 months and forecast</h2>
          <div className="card bars">
            {totals.map((t) => (
              <div className="bar" key={t.key}><i style={{ height: `${(t.paid / max) * 90}px` }} />{monthLabel(t.key)}</div>
            ))}
            <div className="bar f"><i style={{ height: `${(fc[0].total / max) * 90}px` }} />{monthLabel(fc[0].key)}</div>
          </div>
        </>
      )}

      {tab === "items" && (
        <>
          <button className="primary" onClick={() => setAdding(true)}>+ Add recurring item</button>
          <div>{allTags.map((t) => <span key={t} className={`chip ${tag === t ? "on" : ""}`} onClick={() => setTag(tag === t ? null : t)}>#{t}</span>)}</div>
          {(["MONTHLY", "YEARLY"] as Frequency[]).map((f) => (
            <div key={f}>
              <h2>{f === "MONTHLY" ? "Monthly" : "Yearly"}</h2>
              <div className="card">
                {items.filter((x) => x.frequency === f && (!tag || x.tags.includes(tag))).map((x) => (
                  <div className="row" key={x.id}>
                    <div><span className="dot" style={{ background: cat(x.categoryId).color }} />{x.name}
                      <div className="k">{cat(x.categoryId).name} · day {x.dueDay}{x.dueMonth ? `/${x.dueMonth}` : ""} · remind {x.remindDaysBefore}d before</div>
                      {x.tags.map((t) => <span className="chip" key={t}>#{t}</span>)}</div>
                    <div>{x.defaultAmountPaise === null ? <span className="k">varies</span> : inr(x.defaultAmountPaise)}</div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </>
      )}

      {tab === "forecast" && (
        <>
          <h2>Next 3 months</h2>
          {fc.map((m) => (
            <div className="card" key={m.key}>
              <div className="row"><b>{monthLabel(m.key)}</b><b>{inr(m.total)}</b></div>
              <div className="row"><span className="k">Fixed bills and EMIs</span><span>{inr(m.known)}</span></div>
              <div className="row"><span className="k">Variable (3-month average)</span><span>{inr(m.predicted)}</span></div>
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
      {adding && <AddSheet onClose={() => setAdding(false)} onSave={(x) => { setItems((i) => [...i, x]); setAdding(false); }} />}
      <nav className="nav">
        {(["home", "items", "forecast"] as Tab[]).map((t) => (
          <button key={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
            {t === "home" ? "Home" : t === "items" ? "Recurring" : "Forecast"}
          </button>
        ))}
      </nav>
    </div>
  );
}

function AddSheet({ onSave, onClose }: { onSave: (x: EventItem) => void; onClose: () => void }) {
  const [f, setF] = useState({ name: "", amount: "", frequency: "MONTHLY" as Frequency, dueDay: "1", categoryId: "home", remind: "3", tags: "" });
  const set = (k: string, v: string) => setF((s) => ({ ...s, [k]: v }));
  return (
    <div className="card" style={{ position: "fixed", inset: "auto 12px 70px", maxWidth: 456, margin: "0 auto", boxShadow: "0 10px 40px #0006" }}>
      <b>New recurring item</b>
      <label>Name</label><input value={f.name} onChange={(e) => set("name", e.target.value)} />
      <label>Amount in ₹ (leave empty if it varies)</label><input inputMode="numeric" value={f.amount} onChange={(e) => set("amount", e.target.value)} />
      <label>Repeats</label>
      <select value={f.frequency} onChange={(e) => set("frequency", e.target.value)}><option>MONTHLY</option><option>YEARLY</option></select>
      <label>Due day of month</label><input inputMode="numeric" value={f.dueDay} onChange={(e) => set("dueDay", e.target.value)} />
      <label>Category</label>
      <select value={f.categoryId} onChange={(e) => set("categoryId", e.target.value)}>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <label>Tags (comma separated)</label><input value={f.tags} onChange={(e) => set("tags", e.target.value)} placeholder="home, car" />
      <label>Remind me (days before)</label><input inputMode="numeric" value={f.remind} onChange={(e) => set("remind", e.target.value)} />
      <div className="row" style={{ border: 0 }}>
        <button onClick={onClose}>Cancel</button>
        <button className="primary" disabled={!f.name} onClick={() => onSave({
          id: `e${Date.now()}`, name: f.name, kind: "DEBIT", frequency: f.frequency, categoryId: f.categoryId,
          defaultAmountPaise: f.amount ? Number(f.amount) * 100 : null, dueDay: Number(f.dueDay) || 1,
          dueMonth: f.frequency === "YEARLY" ? new Date().getMonth() + 1 : undefined, remindDaysBefore: Number(f.remind) || 0, active: true,
          tags: f.tags.split(",").map((t) => t.trim().replace(/^#/, "").toLowerCase()).filter(Boolean) })}>Save</button>
      </div>
    </div>
  );
}

function PaySheet({ p, typical, onSave, onClose }: { p: Payment; typical: number | null; onSave: (id: string, paise: number, date: string) => void; onClose: () => void }) {
  const [amount, setAmount] = useState(String(Math.round(p.amountPaise / 100)));
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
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
