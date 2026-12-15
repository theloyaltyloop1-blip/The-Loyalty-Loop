import * as React from 'react'
import { toast } from 'sonner'
import { Globe, Copy, KeyRound } from 'lucide-react'
import { supabase } from '@/lib/supabase'

type ApiKey = { id: string; label: string; key_prefix: string; allowed_origins: string[]; created_at: string; last_used_at: string | null; revoked_at: string | null }

function snippet(key: string) {
  return `<div id="loyalty-loop-booking" data-key="${key}"></div>\n<script src="https://www.the-loyalty-loop.com/booking-widget.js" async></script>`
}

/** Owner card: make a website booking key and copy the embed code. */
export function WebsiteBookingCard({ businessId }: { businessId: string }) {
  const [keys, setKeys] = React.useState<ApiKey[] | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [label, setLabel] = React.useState('')
  const [sites, setSites] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [fresh, setFresh] = React.useState<string | null>(null)

  const load = React.useCallback(async () => {
    const { data, error } = await supabase.rpc('list_booking_api_keys', { _business_id: businessId })
    if (error) { setFailed(true); return }
    setFailed(false); setKeys((data ?? []) as ApiKey[])
  }, [businessId])
  React.useEffect(() => { void load() }, [load])

  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); toast.success('Copied.') } catch { toast.error('Could not copy. Select the text and copy it by hand.') }
  }
  async function create(e: React.FormEvent) {
    e.preventDefault(); setBusy(true)
    const origins = sites.split(/[\s,]+/).map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean)
    const { data, error } = await supabase.rpc('create_booking_api_key', { _business_id: businessId, _label: label || 'Website', _allowed_origins: origins })
    setBusy(false)
    if (error) {
      toast.error(/invalid_origin/.test(error.message) ? 'Write each website like https://yourrestaurant.com (no page after the name).' : /too_many_keys/.test(error.message) ? 'You already have 5 active keys. Remove one first.' : 'We could not make that key. Please try again.')
      return
    }
    setFresh((data as { key: string }).key); setLabel(''); setSites(''); void load()
  }
  async function revoke(id: string) {
    if (!confirm('Remove this key? The booking form on that website stops working straight away.')) return
    const { error } = await supabase.rpc('revoke_booking_api_key', { _key_id: id })
    if (error) { toast.error('We could not remove that key. Please try again.'); return }
    void load()
  }

  const active = (keys ?? []).filter((k) => !k.revoked_at)
  return (
    <section className="mt-5 rounded-3xl bg-sage p-6">
      <h2 className="flex items-center gap-2 font-display text-xl font-semibold tracking-tight"><Globe className="h-5 w-5 text-primary" />Website booking</h2>
      <p className="mt-1 text-sm text-foreground/75">Let guests ask for a table from your own website. Make a key, paste two lines of code where you want the form, and requests arrive in your Business app under Table bookings. Turn bookings on there first.</p>

      {fresh && (
        <div className="mt-4 rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
          <p className="text-sm font-semibold">Your code. Copy it now: the key is not shown again.</p>
          <pre className="mt-2 overflow-x-auto rounded-xl bg-background p-3 text-xs" tabIndex={0}>{snippet(fresh)}</pre>
          <div className="mt-3 flex gap-2">
            <button data-press-feedback type="button" onClick={() => void copy(snippet(fresh))} className="flex h-10 items-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"><Copy className="h-4 w-4" />Copy code</button>
            <button data-press-feedback type="button" onClick={() => setFresh(null)} className="h-10 rounded-full border border-foreground/15 px-4 text-sm font-semibold">Done</button>
          </div>
        </div>
      )}

      <form onSubmit={create} className="mt-4 grid gap-3 sm:grid-cols-2">
        <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} aria-label="Key name" placeholder="Key name, e.g. Main website" className="h-11 rounded-xl border border-input bg-background px-3.5 outline-none focus:border-primary focus:ring-3 focus:ring-primary/20" />
        <input value={sites} onChange={(e) => setSites(e.target.value)} aria-label="Websites allowed to use this key" placeholder="Websites, e.g. https://yourrestaurant.com" className="h-11 rounded-xl border border-input bg-background px-3.5 outline-none focus:border-primary focus:ring-3 focus:ring-primary/20" />
        <button data-press-feedback disabled={busy} className="h-11 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover sm:col-span-2 sm:justify-self-start">{busy ? 'Making key…' : 'Make a website key'}</button>
      </form>
      <p className="mt-2 text-xs text-foreground/65">Listing your website stops other sites using your key. Leave it empty to allow any website.</p>

      <div className="mt-4 space-y-2">
        {failed && <p className="text-sm text-destructive">We could not load your keys. <button type="button" className="underline" onClick={() => void load()}>Try again</button></p>}
        {keys && !failed && active.length === 0 && <p className="text-sm text-foreground/70">No keys yet. Make one to get your embed code.</p>}
        {active.map((k) => (
          <div key={k.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-card px-4 py-3 ring-1 ring-foreground/10">
            <div className="min-w-0">
              <p className="flex items-center gap-2 truncate text-sm font-semibold"><KeyRound className="h-4 w-4 shrink-0 text-primary" />{k.label} <span className="font-normal text-muted-foreground">{k.key_prefix}…</span></p>
              <p className="truncate text-xs text-muted-foreground">{k.allowed_origins.length ? k.allowed_origins.join(', ') : 'Any website'} · {k.last_used_at ? 'Used ' + new Date(k.last_used_at).toLocaleDateString() : 'Not used yet'}</p>
            </div>
            <button data-press-feedback type="button" onClick={() => void revoke(k.id)} className="h-9 rounded-full border border-destructive/30 px-4 text-sm font-semibold text-destructive transition-colors hover:bg-destructive/10">Remove</button>
          </div>
        ))}
      </div>
    </section>
  )
}
