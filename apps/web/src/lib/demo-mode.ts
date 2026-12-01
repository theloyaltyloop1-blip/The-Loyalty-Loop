import * as React from 'react'
import { supabase } from './supabase'
import { useAuth } from './auth-context'

// Demo Mode (supabase/migrations/20261201150000_demo_mode.sql). Switched on and
// off in /access. While on, sign-up needs no email code (demo-auth function).
// If the status cannot be read, the site behaves normally: demo is off.

export type DemoStatus = { active: boolean; expiresAt: string | null; demoAccount: boolean }
export const DEMO_OFF: DemoStatus = { active: false, expiresAt: null, demoAccount: false }

export async function fetchDemoStatus(): Promise<DemoStatus> {
  try {
    const { data, error } = await supabase.rpc('demo_mode_status')
    if (error || !data || typeof data !== 'object') return DEMO_OFF
    const d = data as Record<string, unknown>
    const expiresAt = typeof d.expires_at === 'string' ? d.expires_at : null
    const stillOn = d.active === true && !!expiresAt && Date.parse(expiresAt) > Date.now()
    return { active: stillOn, expiresAt: stillOn ? expiresAt : null, demoAccount: d.demo_account === true }
  } catch {
    return DEMO_OFF
  }
}

/** Demo status for the signed-in person (or a guest), re-read when the account changes. */
export function useDemoStatus(): DemoStatus {
  const { session } = useAuth()
  const userId = session?.user?.id ?? null
  const [status, setStatus] = React.useState<DemoStatus>(DEMO_OFF)
  React.useEffect(() => {
    let live = true
    const read = () => { void fetchDemoStatus().then((s) => { if (live) setStatus(s) }) }
    read()
    const timer = window.setInterval(read, 120_000)
    return () => { live = false; window.clearInterval(timer) }
  }, [userId])
  return status
}

export type DemoAuthRequest =
  | { action: 'signup'; email: string; password: string; first_name?: string; last_name?: string; intent: 'consumer' | 'business_owner' }
  | { action: 'signin'; email: string; password: string }

/** Signs in to a demo account (made first for 'signup'). Throws with a message to show. */
export async function demoAuth(request: DemoAuthRequest): Promise<void> {
  const { data, error } = await supabase.functions.invoke<{ session?: { access_token: string; refresh_token: string }; error?: string }>('demo-auth', { body: request })
  let message = data?.error
  if (error) {
    const context = (error as { context?: Response }).context
    try { message = ((await context?.json()) as { error?: string } | undefined)?.error ?? message } catch { /* not JSON */ }
    throw new Error(message ?? 'Demo sign-in failed. Try again, or sign up the usual way.')
  }
  if (!data?.session) throw new Error(message ?? 'Demo sign-in failed. Try again, or sign up the usual way.')
  const { error: setError } = await supabase.auth.setSession(data.session)
  if (setError) throw new Error(setError.message)
}

export function formatDemoExpiry(expiresAt: string | null): string {
  if (!expiresAt) return ''
  return new Date(expiresAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}
