import { useMemo, useState } from "react";
import { buildPayments, categories, events as seedEvents } from "./mock";
import { forecast, inr, monthLabel, monthlyTotals, thisMonth, upcoming } from "./selectors";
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

  const month = useMemo(() => thisMonth(payments, today), [payments]);
  const totals = useMemo(() => monthlyTotals(payments, today), [payments]);
  const fc = useMemo(() => forecast(items, payments, today), [items, payments]);
  const soon = useMemo(() => upcoming(payments, today), [payments]);
  const markPaid = (id: string) =>
    setPayments((ps) => ps.map((p) => (p.id === id ? { ...p, paidDate: new Date().toISOString().slice(0, 10) } : p)));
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
                <div>{inr(p.amountPaise)} <button onClick={() => markPaid(p.id)}>Paid</button></div>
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
          {(["MONTHLY", "YEARLY"] as Frequency[]).map((f) => (
            <div key={f}>
              <h2>{f === "MONTHLY" ? "Monthly" : "Yearly"}</h2>
              <div className="card">
                {items.filter((x) => x.frequency === f).map((x) => (
                  <div className="row" key={x.id}>
                    <div><span className="dot" style={{ background: cat(x.categoryId).color }} />{x.name}
                      <div className="k">{cat(x.categoryId).name} · day {x.dueDay}{x.dueMonth ? `/${x.dueMonth}` : ""} · remind {x.remindDaysBefore}d before</div></div>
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
  const [f, setF] = useState({ name: "", amount: "", frequency: "MONTHLY" as Frequency, dueDay: "1", categoryId: "home", remind: "3" });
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
      <label>Remind me (days before)</label><input inputMode="numeric" value={f.remind} onChange={(e) => set("remind", e.target.value)} />
      <div className="row" style={{ border: 0 }}>
        <button onClick={onClose}>Cancel</button>
        <button className="primary" disabled={!f.name} onClick={() => onSave({
          id: `e${Date.now()}`, name: f.name, kind: "DEBIT", frequency: f.frequency, categoryId: f.categoryId,
          defaultAmountPaise: f.amount ? Number(f.amount) * 100 : null, dueDay: Number(f.dueDay) || 1,
          dueMonth: f.frequency === "YEARLY" ? new Date().getMonth() + 1 : undefined, remindDaysBefore: Number(f.remind) || 0, active: true })}>Save</button>
      </div>
    </div>
  );
}
