import { useEffect, useState } from "react";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:4000/graphql";

export function App() {
  const [status, setStatus] = useState("checking API...");

  useEffect(() => {
    fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: "{ health }" }),
    })
      .then((r) => r.json())
      .then((d) => setStatus(d?.data?.health ?? "unexpected response"))
      .catch(() => setStatus("API unreachable (it may be waking up)"));
  }, []);

  return (
    <main style={{ fontFamily: "system-ui, sans-serif", padding: 24 }}>
      <h1>dash-ledger</h1>
      <p>Never miss a payment.</p>
      <p>
        API status: <strong>{status}</strong>
      </p>
    </main>
  );
}
