import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** null when Supabase is not configured: the app then runs in demo mode on mock data. */
export const supabase = url && key ? createClient(url, key) : null;
