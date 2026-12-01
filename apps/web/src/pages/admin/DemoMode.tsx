import * as React from 'react'
import { toast } from 'sonner'
import { Presentation, Power, RotateCcw } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { fmtDate } from './kit'

// Demo Mode switch (supabase/migrations/20261201150000_demo_mode.sql).
type AdminDemoStatus = {
  enabled: boolean; active: boolean; enabled_at: string | null; expires_at: string | null; enabled_by: string | null
  demo_accounts: number; demo_owners: number; demo_shoppers: number; demo_shops: number
}

const HOURS = [1, 2, 4, 8, 12] as const

function untilText(iso: string | null) {
  if (!iso) return ''
  const mins = Math.max(0, Math.round((Date.parse(iso) - Date.now()) / 60_000))
  return mins >= 60 ? `${Math.floor(mins / 60)} h ${mins % 60} min left` : `${mins} min left`
}

export function DemoMode() {
  const [status, setStatus] = React.useState<AdminDemoStatus | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [hours, setHours] = React.useState<number>(4)
  const [busy, setBusy] = React.useState<null | 'on' | 'off' | 'reset'>(null)

  const load = React.useCallback(async () => {
    const { data, error: loadError } = await supabase.rpc('admin_demo_mode_status')
    if (loadError) { setError(loadError.message); return }
    setError(null)
    setStatus(data as AdminDemoStatus)
  }, [])
  React.useEffect(() => {
    void load()
    const timer = window.setInterval(() => void load(), 30_000)
    return () => window.clearInterval(timer)
  }, [load])

  async function setDemo(on: boolean) {
    setBusy(on ? 'on' : 'off')
    try {
      const { data, error: setErr } = await supabase.rpc('admin_set_demo_mode', { _enabled: on, _hours: hours })
      if (setErr) throw new Error(setErr.message)
      setStatus(data as AdminDemoStatus)
      toast.success(on ? `Demo mode is on for ${hours} ${hours === 1 ? 'hour' : 'hours'}.` : 'Demo mode is off. Sign-up is back to normal.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not change demo mode.')
    } finally {
      setBusy(null)
    }
  }

  async function reset() {
    if (!status) return
    const what = `${status.demo_shops} demo ${status.demo_shops === 1 ? 'shop' : 'shops'} and ${status.demo_accounts} demo ${status.demo_accounts === 1 ? 'account' : 'accounts'}`
    if (!window.confirm(`Delete ${what}, with their stamps, rewards and photos? Real shops and real accounts are not touched. This cannot be undone.`)) return
    setBusy('reset')
    try {
      const { data, error: resetErr } = await supabase.functions.invoke<{ shops_deleted: number; accounts_deleted: number; failures: string[]; error?: string }>('demo-mode-admin', { body: { action: 'reset' } })
      if (resetErr || !data) throw new Error(data?.error ?? resetErr?.message ?? 'Reset failed.')
      if (data.failures.length) toast.error(`Deleted ${data.shops_deleted} shops and ${data.accounts_deleted} accounts. ${data.failures.length} could not be deleted: ${data.failures[0]}`)
      else toast.success(`Demo data cleared: ${data.shops_deleted} shops and ${data.accounts_deleted} accounts deleted.`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Reset failed.')
    } finally {
      setBusy(null)
      void load()
    }
  }

  const on = !!status?.active
  const expired = !!status?.enabled && !status.active

  return (
    <div className="grid max-w-3xl gap-5">
      {error && <p role="alert" className="rounded-2xl border border-destructive-border/40 p-4 text-sm text-destructive">Could not read demo mode: {error}. Until it can be read, the apps treat demo mode as off.</p>}

      <section className={'rounded-3xl border-2 border-[#1A2138] p-5 sm:p-6 ' + (on ? 'bg-[#FFB547] text-[#1A2138]' : 'bg-[#E3ECD5] text-[#1A2138]')}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex gap-3">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border-2 border-[#1A2138] bg-white"><Presentation size={22} aria-hidden="true" /></span>
            <div>
              <p className="text-sm font-bold uppercase tracking-wide">Demo mode</p>
              <p className="font-display text-3xl font-bold">{status ? (on ? 'ON' : 'OFF') : '…'}</p>
              {on && status && <p className="mt-1 text-sm font-semibold">Switched on {fmtDate(status.enabled_at)}{status.enabled_by ? ` by ${status.enabled_by}` : ''}. Switches itself off at {fmtDate(status.expires_at)} ({untilText(status.expires_at)}).</p>}
              {expired && <p className="mt-1 text-sm font-semibold">Switched itself off at {fmtDate(status!.expires_at)}.</p>}
              {!on && !expired && <p className="mt-1 text-sm">Everything works as normal: email codes on sign-up, verification for new shops.</p>}
            </div>
          </div>
          {status && (on
            ? <button type="button" disabled={busy !== null} onClick={() => void setDemo(false)} className="inline-flex h-12 items-center gap-2 rounded-full border-2 border-[#1A2138] bg-[#1A2138] px-6 text-base font-bold text-white disabled:opacity-60"><Power size={18} aria-hidden="true" />{busy === 'off' ? 'Switching off…' : 'Switch off'}</button>
            : <div className="flex flex-wrap items-center gap-2">
                <label className="text-sm font-semibold">For
                  <select value={hours} onChange={(e) => setHours(Number(e.target.value))} className="ml-2 h-12 rounded-full border-2 border-[#1A2138] bg-white px-3 text-base font-bold">
                    {HOURS.map((h) => <option key={h} value={h}>{h} {h === 1 ? 'hour' : 'hours'}</option>)}
                  </select>
                </label>
                <button type="button" disabled={busy !== null} onClick={() => void setDemo(true)} className="inline-flex h-12 items-center gap-2 rounded-full border-2 border-[#1A2138] bg-[#1A2138] px-6 text-base font-bold text-white disabled:opacity-60"><Power size={18} aria-hidden="true" />{busy === 'on' ? 'Switching on…' : 'Switch on'}</button>
              </div>)}
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-3">
        <article className="rounded-2xl border-2 border-[#1A2138] bg-[#F8E1D2] p-4 text-[#1A2138]"><p className="text-sm font-semibold">Demo shops</p><p className="text-3xl font-bold tabular-nums">{status?.demo_shops ?? '–'}</p></article>
        <article className="rounded-2xl border-2 border-[#1A2138] bg-[#FFE7B8] p-4 text-[#1A2138]"><p className="text-sm font-semibold">Demo shop owners</p><p className="text-3xl font-bold tabular-nums">{status?.demo_owners ?? '–'}</p></article>
        <article className="rounded-2xl border-2 border-[#1A2138] bg-[#E3ECD5] p-4 text-[#1A2138]"><p className="text-sm font-semibold">Demo customers</p><p className="text-3xl font-bold tabular-nums">{status?.demo_shoppers ?? '–'}</p></article>
      </section>

      <section className="rounded-2xl border border-border bg-card p-5">
        <p className="font-bold">Reset demo data</p>
        <p className="mt-1 text-sm text-muted-foreground">Deletes every demo shop and demo account, with their stamps, rewards and photos, so the next demo starts clean. Real shops and accounts are never touched. Works whether demo mode is on or off.</p>
        <button type="button" disabled={busy !== null || !status || (status.demo_shops === 0 && status.demo_accounts === 0)} onClick={() => void reset()} className="mt-3 inline-flex h-10 items-center gap-2 rounded-full border border-destructive-border/50 bg-card px-4 text-sm font-bold text-destructive disabled:opacity-50"><RotateCcw size={16} aria-hidden="true" />{busy === 'reset' ? 'Deleting…' : 'Reset demo data'}</button>
      </section>

      <section className="rounded-2xl border border-border bg-card p-5 text-sm leading-6">
        <p className="font-bold">While demo mode is on</p>
        <ul className="mt-2 list-disc pl-5 text-muted-foreground">
          <li>Sign-up screens on the website and in both apps show a “Use demo sign-up” button. With it, sign-up needs no email code. Those accounts are demo accounts with a made-up address; nothing is ever emailed to them. Normal sign-up stays the default, so real people signing up are not affected.</li>
          <li>Shops made by a demo account are live at once and skip verification.</li>
          <li>Demo accounts see only demo shops. Real customers, guests and real shops never see demo shops, and nothing crosses between them.</li>
          <li>Anyone who taps “Use demo sign-up” while it is on gets a demo account (at most 40 an hour). Keep demo mode short; it switches itself off.</li>
        </ul>
        <p className="mt-3 font-bold">Switching off</p>
        <p className="mt-1 text-muted-foreground">Sign-up goes back to email codes at once. Demo accounts already signed in stay in their demo world until you reset.</p>
      </section>
    </div>
  )
}
