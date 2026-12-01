import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { FunctionsHttpError, type Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";

// Demo Mode (supabase/migrations/20261201150000_demo_mode.sql). Switched on and
// off by the owner in /access. While on, sign-up can skip the email code
// (demo-auth function). If the status cannot be read, the app behaves
// normally: demo is off. Same file in apps/retailer/src/demo-mode.ts.

export type DemoStatus = { active: boolean; expiresAt: string | null; demoAccount: boolean };
export const DEMO_OFF: DemoStatus = { active: false, expiresAt: null, demoAccount: false };

export async function fetchDemoStatus(): Promise<DemoStatus> {
  try {
    const { data, error } = await supabase.rpc("demo_mode_status");
    if (error || !data || typeof data !== "object") return DEMO_OFF;
    const d = data as Record<string, unknown>;
    const expiresAt = typeof d.expires_at === "string" ? d.expires_at : null;
    const stillOn = d.active === true && !!expiresAt && Date.parse(expiresAt) > Date.now();
    return { active: stillOn, expiresAt: stillOn ? expiresAt : null, demoAccount: d.demo_account === true };
  } catch {
    return DEMO_OFF;
  }
}

/** Demo status, read on mount, when `userId` changes, when the app comes back and every 2 minutes. */
export function useDemoStatus(userId: string | null): DemoStatus {
  const [status, setStatus] = useState<DemoStatus>(DEMO_OFF);
  useEffect(() => {
    let live = true;
    const read = () => { void fetchDemoStatus().then((s) => { if (live) setStatus(s); }); };
    read();
    const timer = setInterval(read, 120_000);
    const sub = AppState.addEventListener("change", (state) => { if (state === "active") read(); });
    return () => { live = false; clearInterval(timer); sub.remove(); };
  }, [userId]);
  return status;
}

export type DemoAuthRequest =
  | { action: "signup"; email: string; password: string; first_name?: string; last_name?: string; intent: "consumer" | "business_owner" }
  | { action: "signin"; email: string; password: string };

const FALLBACK = "Demo sign-in failed. Try again, or sign up the usual way.";

/** Signs in to a demo account (made first for "signup"). Throws an Error with words to show. */
export async function demoAuth(request: DemoAuthRequest): Promise<Session> {
  const { data, error } = await supabase.functions.invoke<{ session?: { access_token: string; refresh_token: string }; error?: string }>("demo-auth", { body: request });
  if (error) {
    let message: string | undefined;
    if (error instanceof FunctionsHttpError) {
      try { message = ((await error.context.json()) as { error?: string }).error; } catch { /* not JSON */ }
    }
    throw new Error(message ?? (/fetch|network/i.test(error.message) ? "We couldn't reach our servers. Check your connection and try again." : FALLBACK));
  }
  if (!data?.session) throw new Error(data?.error ?? FALLBACK);
  const { data: set, error: setError } = await supabase.auth.setSession(data.session);
  if (setError || !set.session) throw new Error(FALLBACK);
  return set.session;
}

export function formatDemoExpiry(expiresAt: string | null): string {
  if (!expiresAt) return "";
  const d = new Date(expiresAt);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
