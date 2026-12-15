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
  const [error, setError] = useState("");
  const go = async () => {
    const { error } = await supabase!.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });
    if (error) setError(error.message);
  };
  return (
    <div className="login">
      <img src="/icon-192.png" width={72} height={72} alt="" />
      <h1>dash-ledger</h1>
      <p className="muted">Bills, plans and a monthly forecast in one place.</p>
      <button className="primary" onClick={go}>Continue with Google</button>
      {error && <p role="alert" className="muted">{error}</p>}
    </div>
  );
}

/** Shows the app when signed in (or when Supabase isn't configured, i.e. demo mode). */
export function AuthGate({ children }: { children: ReactNode }) {
  const { session, loading } = useSession();
  if (!supabase) return <>{children}</>;
  if (loading) return <div className="login"><p className="muted">Loading…</p></div>;
  return session ? <>{children}</> : <Login />;
}
