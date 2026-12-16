import type { Session } from "@supabase/supabase-js";
import { useEffect, useState, type ReactNode } from "react";
import { supabase } from "./supabase";

export function useSession() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(!!supabase);
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setLoading(false); });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  return { session, loading };
}

export const signOut = () => supabase?.auth.signOut();

function Login() {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    const auth = supabase!.auth;
    const { data, error } =
      mode === "in"
        ? await auth.signInWithPassword({ email, password })
        : await auth.signUp({ email, password });
    setBusy(false);
    if (error) return setMsg(error.message);
    if (mode === "up" && !data.session)
      setMsg("Account created. Check your email to confirm it, then sign in.");
  };

  return (
    <form className="login" onSubmit={submit}>
      <img src="/icon-192.png" width={72} height={72} alt="" />
      <h1>dash-ledger</h1>
      <p className="muted">Bills, plans and a monthly forecast in one place.</p>
      <input type="email" required autoComplete="email" placeholder="Email"
        value={email} onChange={(e) => setEmail(e.target.value)} />
      <input type="password" required minLength={8}
        autoComplete={mode === "in" ? "current-password" : "new-password"}
        placeholder="Password (8+ characters)"
        value={password} onChange={(e) => setPassword(e.target.value)} />
      <button className="primary" disabled={busy}>
        {mode === "in" ? "Sign in" : "Create account"}
      </button>
      <button type="button" className="linkbtn"
        onClick={() => { setMode(mode === "in" ? "up" : "in"); setMsg(""); }}>
        {mode === "in" ? "First time? Create an account" : "Have an account? Sign in"}
      </button>
      {msg && <p role="alert" className="muted">{msg}</p>}
    </form>
  );
}

/** Shows the app when signed in (or when Supabase isn't configured, i.e. demo mode). */
export function AuthGate({ children }: { children: ReactNode }) {
  const { session, loading } = useSession();
  if (!supabase) return <>{children}</>;
  if (loading) return <div className="login"><p className="muted">Loading…</p></div>;
  return session ? <>{children}</> : <Login />;
}
