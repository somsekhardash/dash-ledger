import { supabase } from "./supabase";

export const API_URL = import.meta.env.VITE_API_URL;
/** True when the app should talk to the real API instead of the built-in demo data. */
export const liveMode = !!(supabase && API_URL);

export async function gql<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
  const { data: s } = await supabase!.auth.getSession();
  const token = s.session?.access_token;
  const res = await fetch(API_URL!, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ query, variables }),
  });
  const body = await res.json().catch(() => ({}));
  if (body.errors?.length) throw new Error(body.errors[0].message);
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return body.data as T;
}
