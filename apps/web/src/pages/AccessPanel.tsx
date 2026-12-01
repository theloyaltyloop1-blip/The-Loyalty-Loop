import * as React from 'react'
import { Navigate, Link, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Users as UsersIcon, LayoutDashboard, Inbox, BarChart3, Megaphone, Settings2, RefreshCw, LogOut, ArrowUpRight, Download, LockKeyhole, PauseCircle, Presentation, TriangleAlert, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { useAuth } from '@/lib/auth-context'
import { supabase } from '@/lib/supabase'
import { fetchPlatformHealth } from '@/lib/platform-health'
import './admin-glass.css'
import { Audit } from '@/pages/admin/Audit'
import { Businesses } from '@/pages/admin/Businesses'
import { Loyalty } from '@/pages/admin/Loyalty'
import { Users } from '@/pages/admin/Users'
import { ReleaseEmails } from '@/pages/admin/ReleaseEmails'
import { Outreach } from '@/pages/admin/Outreach'
import { DemoMode } from '@/pages/admin/DemoMode'
import { TrendingAdmin } from '@/pages/TrendingAdmin'
import { ShopRequests } from '@/pages/ShopRequests'
import { AdminCharts } from '@/components/admin-dashboard'
import { fetchDashboardStats, type DashboardStats } from '@/lib/admin'
import { Housekeeping, Latest, NeedsYou, Pulse, UsageSnapshot, type ActivityRow, type AdminTab } from '@/pages/admin/Overview'
import { AccessTools } from '@/pages/AccessTools'
import { BarePageSkeleton } from '@/components/page-skeleton'
import { dismissReviewReport, fetchAdminSupportRequests, fetchOpenReviewReports, fetchPendingVerifications, removeReportedReview, resolveSupportRequest, reviewBusinessVerification, getVerificationDocUrl, fetchVerificationChecks, fetchVerificationMode, setVerificationMode, spotCheckVerification, type VerificationCheck, type PendingVerification, type ReviewReport, type SupportRequest } from '@/lib/businesses'

type Tab = AdminTab
type Health = { count?: number; label: string; detail: string; ok: boolean; targetTab?: Tab }
type UsageEvent = { event_name: string; surface: string; events: number; people: number; last_seen: string }

const tabLabels: Record<Tab, string> = {
  overview: 'Overview', analytics: 'Product analytics', controls: 'Platform controls', verifications: 'Business listings', support: 'Owner support', moderation: 'Reported reviews', backups: 'Laptop backups', features: 'Paused features', trending: 'Trending shops', 'shop-requests': 'Shop requests', users: 'Users & roles', businesses: 'Businesses', loyalty: 'Loyalty data', audit: 'Audit log', 'release-emails': 'Release emails', outreach: 'Outreach bot', demo: 'Demo mode',
}

// Fifteen destinations fold into six areas. Each area is one sidebar item; its
// tabs sit at the top of the page. Old ?view= links still resolve to the right tab.
type Area = { key: string; label: string; blurb: string; icon: LucideIcon; tabs: Tab[] }
const navGroups: { label: string; areas: Area[] }[] = [
  { label: 'Today', areas: [
    { key: 'overview', label: 'Overview', blurb: '', icon: LayoutDashboard, tabs: ['overview'] },
    { key: 'inbox', label: 'Inbox', blurb: 'Everything waiting on a decision from you', icon: Inbox, tabs: ['verifications', 'support', 'moderation', 'shop-requests'] },
  ] },
  { label: 'Platform', areas: [
    { key: 'directory', label: 'Directory', blurb: 'Look up any account, shop or loyalty record', icon: UsersIcon, tabs: ['users', 'businesses', 'loyalty'] },
    { key: 'insights', label: 'Insights', blurb: 'What people use and where they use it', icon: BarChart3, tabs: ['analytics'] },
  ] },
  { label: 'Operations', areas: [
    { key: 'growth', label: 'Growth', blurb: 'Promote shops, tell people what’s new and email new shops', icon: Megaphone, tabs: ['trending', 'release-emails', 'outreach'] },
    { key: 'system', label: 'System', blurb: 'Switches, safety copies and the record of changes', icon: Settings2, tabs: ['controls', 'features', 'backups', 'audit'] },
    { key: 'demo', label: 'Demo mode', blurb: 'One switch for live demos to shops: no email codes, demo shops only, then reset', icon: Presentation, tabs: ['demo'] },
  ] },
]
const allAreas = navGroups.flatMap(group => group.areas)
// These tabs fetch their own data, so the shared refresh does not apply to them.
const SELF_LOADING: Tab[] = ['users', 'businesses', 'loyalty', 'audit', 'release-emails', 'outreach', 'demo']

// Features that were built and shipped, then deliberately switched off at
// the owner's request — kept here so it's obvious what still exists and how
// to bring each one back, rather than that knowledge only living in git log.
const PAUSED_FEATURES = [
  {
    name: 'WhatsApp QR onboarding',
    where: 'Every shop\'s Growth Tools page',
    detail: 'The card that let a shop owner route their printed poster through a WhatsApp join flow (scan → WhatsApp chat → joined) instead of the standard QR join was removed from the Growth Tools page for every shop. The underlying capability (the database flag, the poster\'s conditional QR routing and the /whatsapp/* pages) is untouched, so any shop that had already turned it on keeps working exactly as before.',
    toBringBack: 'Re-add the WhatsApp QR onboarding card in apps/web/src/pages/owner/Tools.tsx (see git history for the removed block).',
  },
] as const

const REASON_LABELS: Record<ReviewReport['reason'], string> = {
  spam: 'Spam or fake', offensive: 'Offensive or hateful', harassment: 'Harassment or bullying', off_topic: 'Not about this shop', other: 'Other',
}

// Apple caps "Sign in with Apple" OAuth client secrets (the JWT in Supabase →
// Auth → Providers → Apple → "Secret Key (for OAuth)") at 6 months. There's
// no reminder from Apple or Supabase when it's about to expire — it just
// silently starts rejecting every Apple sign-in one day. This constant is the
// exact expiry of the secret generated 2026-09-08 (Key ID A2QVMBB8JN, Services
// ID com.theloyaltyloop.shopper.signin); regenerate it with the same script
// used to create this one before this date, paste the new JWT into Supabase,
// and update this constant to the new expiry.
const APPLE_SECRET_EXPIRES_AT = '2027-03-10T10:04:36.000Z'

function appleSignInHealth(): Health {
  const expiresAt = new Date(APPLE_SECRET_EXPIRES_AT)
  const daysLeft = Math.round((expiresAt.getTime() - Date.now()) / 86_400_000)
  const expiredOrSoon = daysLeft <= 45
  return {
    label: 'Apple Sign-In secret',
    ok: !expiredOrSoon,
    detail: daysLeft <= 0
      ? `Expired ${expiresAt.toLocaleDateString('en-GB')}. Apple sign-in is broken until you generate a new secret and paste it into Supabase → Auth → Providers → Apple.`
      : expiredOrSoon
        ? `Expires ${expiresAt.toLocaleDateString('en-GB')}, ${daysLeft} days left. Generate a new secret soon and paste it into Supabase → Auth → Providers → Apple, or Apple sign-in will silently break.`
        : `Expires ${expiresAt.toLocaleDateString('en-GB')} (Apple caps these at 6 months). No action needed yet.`,
  }
}


export function AccessPanel() {
  const { session, loading, rolesLoading, primaryRole, signOut } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedTab = searchParams.get('view')
  const tab: Tab = requestedTab && requestedTab in tabLabels ? requestedTab as Tab : 'overview'
  const setTab = (next: Tab) => { setSearchParams(next === 'overview' ? {} : { view: next }); window.scrollTo({ top: 0 }) }
  const [health, setHealth] = React.useState<Health[]>([])
  const [verifications, setVerifications] = React.useState<PendingVerification[]>([])
  const [support, setSupport] = React.useState<SupportRequest[]>([])
  const [reports, setReports] = React.useState<ReviewReport[]>([])
  const [usage, setUsage] = React.useState<UsageEvent[]>([])
  const [stats, setStats] = React.useState<DashboardStats | null>(null)
  const [checksOpen, setChecksOpen] = React.useState(false)
  const [busy, setBusy] = React.useState(true)
  const [errors, setErrors] = React.useState<string[]>([])
  const [updatedAt, setUpdatedAt] = React.useState<Date | null>(null)
  const loadingRef = React.useRef(false)

  const load = React.useCallback(async () => {
    if (loadingRef.current) return
    loadingRef.current = true
    setBusy(true)
    const failures: string[] = []
    async function safe<T>(label: string, work: PromiseLike<T>, fallback: T): Promise<T> {
      try { return await work } catch (error) {
        failures.push(`${label}: ${error instanceof Error ? error.message : 'Could not load data'}`)
        return fallback
      }
    }
    try {
      const [tableChecks, storage, functionChecks, pending, requests, reviewReports, usageData, dashStats] = await Promise.all([
        Promise.all(['businesses', 'memberships', 'transactions', 'rewards', 'announcements', 'reviews', 'support_requests'].map(async (label) => {
          try {
            const { count, error } = await supabase.from(label).select('*', { head: true, count: 'exact' })
            return { label, ok: !error, count: error ? undefined : count ?? 0, targetTab: label === 'businesses' ? 'verifications' as const : label === 'support_requests' ? 'support' as const : undefined, detail: error ? error.message : `${count ?? 0} records reachable` }
          } catch { return { label, ok: false, detail: 'Could not reach this table' } }
        })),
        safe('Storage', supabase.storage.from('logos').list('', { limit: 1 }).then(({ error }) => ({ label: 'Storage', ok: !error, detail: error ? error.message : 'Logo storage bucket reachable' })), { label: 'Storage', ok: false, detail: 'Storage unavailable' }),
        safe('Platform health', fetchPlatformHealth(), [{ label: 'Platform health function', ok: false, detail: 'Health report unavailable' }]),
        safe('Business listings', fetchPendingVerifications(), []),
        safe('Owner support', fetchAdminSupportRequests(), []),
        safe('Reported reviews', fetchOpenReviewReports(), []),
        safe('Product analytics', (async () => {
          const { data, error } = await supabase.rpc('admin_usage_analytics', { _days: 30 })
          if (error) throw new Error(error.message)
          return (data || []) as UsageEvent[]
        })(), []),
        safe('Platform totals', fetchDashboardStats(), null as DashboardStats | null),
      ])
      setHealth([...tableChecks, storage, ...functionChecks, appleSignInHealth()])
      setVerifications(pending); setSupport(requests); setReports(reviewReports); setUsage(usageData); setStats(dashStats)
      setUpdatedAt(new Date())
    } catch (error) { failures.push(error instanceof Error ? error.message : 'Dashboard unavailable') }
    finally { setErrors(failures); setBusy(false); loadingRef.current = false }

  }, [])

  React.useEffect(() => { if (primaryRole === 'admin') void load() }, [primaryRole, load])
  if (loading || rolesLoading) return <BarePageSkeleton />
  if (!session) return <Navigate to="/login" replace />
  if (primaryRole !== 'admin') return <Navigate to="/dashboard" replace />

  const area = allAreas.find(item => item.tabs.includes(tab)) ?? allAreas[0]
  const openSupport = support.filter(item => item.status === 'open')
  const tabCount: Partial<Record<Tab, number>> = { verifications: verifications.length, support: openSupport.length, moderation: reports.length }
  const areaCount = (item: Area) => item.tabs.reduce((sum, key) => sum + (tabCount[key] ?? 0), 0)
  const analyticsFailed = errors.some(error => error.startsWith('Product analytics:'))
  const selfLoading = SELF_LOADING.includes(tab)
  const counts = Object.fromEntries(health.filter(item => item.count !== undefined).map(item => [item.label, item.count!]))

  function overview() {
    const failing = health.filter(item => !item.ok)
    const queues = [
      { key: 'verifications' as const, label: 'Business listings', count: verifications.length, source: 'Business listings:', hint: verifications.length === 1 ? '1 shop waiting for approval' : `${verifications.length} shops waiting for approval` },
      { key: 'support' as const, label: 'Owner support', count: openSupport.length, source: 'Owner support:', hint: openSupport.length === 1 ? '1 owner needs a reply' : `${openSupport.length} owners need a reply` },
      { key: 'moderation' as const, label: 'Reported reviews', count: reports.length, source: 'Reported reviews:', hint: reports.length === 1 ? '1 review to decide on' : `${reports.length} reviews to decide on` },
    ].map(q => ({ ...q, unavailable: errors.some(error => error.startsWith(q.source)) }))
    const activity: ActivityRow[] = [
      ...verifications.map(v => ({ id: 'v' + v.id, title: v.name, sub: 'New business listing', at: v.verification_submitted_at ?? '', pill: 'Pending' as const, tab: 'verifications' as const })),
      ...openSupport.map(r => ({ id: 's' + r.id, title: r.subject, sub: r.business?.name ?? 'Owner support', at: r.created_at, pill: 'Open' as const, tab: 'support' as const })),
      ...reports.map(r => ({ id: 'r' + r.id, title: REASON_LABELS[r.reason], sub: r.review?.business?.name ?? 'Reported review', at: r.created_at, pill: 'Reported' as const, tab: 'moderation' as const })),
    ].filter(r => r.at).sort((x, y) => y.at.localeCompare(x.at)).slice(0, 5)
    // Order of operations: act on the queues, check the pulse, read usage, then upkeep.
    return <div className="ag-flow">
      <NeedsYou queues={queues} failing={failing} onOpen={setTab} onOpenChecks={() => { setChecksOpen(true); requestAnimationFrame(() => document.getElementById('ag-checks')?.scrollIntoView({ behavior: 'smooth', block: 'center' })) }}/>
      <Pulse stats={stats} unavailable={errors.some(error => error.startsWith('Platform totals:'))} counts={counts}/>
      <Latest rows={activity} onOpen={setTab}/>
      <UsageSnapshot items={usage} unavailable={analyticsFailed} onOpenInsights={() => setTab('analytics')}/>
      <Housekeeping health={health} counts={counts} checksOpen={checksOpen} onChecksOpen={setChecksOpen} onRefresh={load} onOpen={setTab}/>
    </div>
  }

  return <div className="admin-panel ag">
    <aside className="ag-side">
        <Link to="/access" className="ag-brand"><img src="/favicon.svg" alt="" width={28} height={28}/><span>The Loyalty Loop<small>Admin</small></span></Link>
        <nav className="ag-nav" aria-label="Admin sections">
          {navGroups.map(group => <div className="ag-nav-group" key={group.label} role="group" aria-label={group.label}>
            <p className="ag-nav-label" aria-hidden="true">{group.label}</p>
            {group.areas.map(item => { const count = areaCount(item); const active = item.key === area.key
              return <button key={item.key} type="button" aria-current={active ? 'page' : undefined} onClick={() => setTab(item.tabs[0])} className={'ag-nav-item' + (active ? ' is-active' : '')}>
                <item.icon size={18} strokeWidth={1.5} aria-hidden="true"/>
                <span>{item.label}</span>
                {count > 0 && <span className="ag-count" aria-label={`${count} waiting`}>{count}</span>}
              </button>
            })}
          </div>)}
        </nav>
        <div className="ag-side-foot">
          <Link to="/dashboard"><ArrowUpRight size={16} strokeWidth={1.5} aria-hidden="true"/>Customer app</Link>
          <Link to="/owner"><ArrowUpRight size={16} strokeWidth={1.5} aria-hidden="true"/>Business app</Link>
          <button type="button" onClick={() => void signOut()}><LogOut size={16} strokeWidth={1.5} aria-hidden="true"/>Sign out</button>
        </div>
    </aside>
    <main className="ag-main">
      <div className="ag-topbar">
        <div className="ag-title"><h1>{area.tabs.length > 1 ? tabLabels[tab] : area.label}</h1><p>{tab === 'overview' ? new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : area.blurb}</p></div>
        <div className="ag-top-tools">
          {!selfLoading && <span className={'ag-chip ag-only-wide' + (errors.length ? ' is-bad' : '')}><i aria-hidden="true"/>{errors.length ? 'Some data missing' : updatedAt ? `Checked ${updatedAt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : 'Checking'}</span>}
          {!selfLoading && <button type="button" disabled={busy} onClick={() => void load()} className="ag-btn is-primary"><RefreshCw size={16} strokeWidth={2} className={busy ? 'ag-spin' : undefined} aria-hidden="true"/>{busy ? 'Refreshing' : 'Refresh'}</button>}
          <button type="button" onClick={() => void signOut()} className="ag-btn is-icon ag-only-narrow" aria-label="Sign out"><LogOut size={16} strokeWidth={1.75}/></button>
        </div>
      </div>
      {area.tabs.length > 1 && <div className="ag-tabs" role="tablist" aria-label={`${area.label} sections`}>
        {area.tabs.map(key => <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>{tabLabels[key]}{!!tabCount[key] && <span className="ag-count">{tabCount[key]}</span>}</button>)}
      </div>}
      {!!errors.length && !selfLoading && <div role="alert" className="ag-alert"><TriangleAlert size={18} strokeWidth={1.5} aria-hidden="true"/><div><strong>Some data could not be loaded</strong>{errors.map(error => <p key={error}>{error}</p>)}</div><button type="button" className="ag-btn is-sm" disabled={busy} onClick={() => void load()}>Retry</button></div>}
      <div className="ag-body">
        {tab === 'users' ? <Users/> : tab === 'businesses' ? <Businesses/> : tab === 'loyalty' ? <Loyalty/> : tab === 'audit' ? <Audit/> : tab === 'release-emails' ? <ReleaseEmails/> : tab === 'outreach' ? <Outreach/> : tab === 'demo' ? <DemoMode/>
          : busy && !updatedAt ? <div role="status" aria-label="Loading your dashboard" className="ag-loading"><span/><span/><span/></div>
          : tab === 'trending' ? <TrendingAdmin embedded/> : tab === 'shop-requests' ? <ShopRequests embedded/> : tab === 'controls' ? <AccessTools/>
          : tab === 'overview' ? overview()
          : tab === 'analytics' ? <><AdminCharts items={usage} unavailable={analyticsFailed}/>{!analyticsFailed && <ProductAnalytics items={usage}/>}</>
          : tab === 'verifications' ? <VerificationQueue items={verifications} refresh={load}/> : tab === 'support' ? <SupportQueue items={support} refresh={load}/> : tab === 'moderation' ? <ReviewReportsQueue items={reports} refresh={load}/> : tab === 'backups' ? <LaptopBackups/> : <PausedFeatures/>}
      </div>
    </main>
  </div>
}

function ProductAnalytics({ items }: { items: UsageEvent[] }) {
  const total = items.reduce((sum, item) => sum + Number(item.events), 0)
  const people = Math.max(0, ...items.map((item) => Number(item.people)))
  return <section>
    <div className="ag-pair"><article className="ag-card"><p>Tracked actions, last 30 days</p><strong>{total.toLocaleString('en-GB')}</strong></article><article className="ag-card"><p>Most people on one feature</p><strong>{people.toLocaleString('en-GB')}</strong></article></div>
    <div className="overflow-x-auto rounded-2xl border border-border"><table className="w-full min-w-[560px] text-left text-sm"><thead className="bg-background text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-4 py-3 font-semibold">Feature</th><th className="px-4 py-3 font-semibold">Where</th><th className="px-4 py-3 font-semibold">Uses</th><th className="px-4 py-3 font-semibold">People</th><th className="px-4 py-3 font-semibold">Last used</th></tr></thead><tbody>{items.length ? items.map((item) => <tr key={`${item.surface}-${item.event_name}`} className="border-t border-border"><td className="px-4 py-3 font-semibold">{item.event_name.replaceAll('_', ' ')}</td><td className="px-4 py-3 text-muted-foreground">{item.surface.replaceAll('_', ' ')}</td><td className="px-4 py-3 tabular-nums">{item.events}</td><td className="px-4 py-3 tabular-nums">{item.people}</td><td className="px-4 py-3 text-muted-foreground">{new Date(item.last_seen).toLocaleString('en-GB')}</td></tr>) : <tr><td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">No opted-in usage yet. It will appear here after people use the website or updated apps.</td></tr>}</tbody></table></div>
    <p className="ag-note">Only people who opt in are included. Events never include passwords, emails, QR codes or message content.</p>
  </section>
}

function RejectListingDialog({ name, onReject }: { name: string; onReject: (reason: string) => Promise<void> }) {
  const [open, setOpen] = React.useState(false)
  const [reason, setReason] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  async function submit() {
    if (!reason.trim()) return
    setBusy(true)
    try {
      await onReject(reason.trim())
      setOpen(false)
      setReason('')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button data-press-feedback className="rounded-xl border border-destructive-border/50 px-4 py-2 text-sm font-bold text-destructive">Reject</button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reject {name}?</DialogTitle>
          <DialogDescription>The owner will see this reason.</DialogDescription>
        </DialogHeader>
        <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Rejection reason" autoFocus />
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="destructive" disabled={!reason.trim() || busy} onClick={() => void submit()}>{busy ? 'Rejecting…' : 'Reject listing'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function VerificationQueue({ items, refresh }: { items: PendingVerification[]; refresh: () => Promise<void> }) {
  const [mode, setMode] = React.useState<'shadow' | 'live' | null>(null)
  const [checks, setChecks] = React.useState<VerificationCheck[]>([])
  const [spot, setSpot] = React.useState<VerificationCheck[]>([])
  const [busy, setBusy] = React.useState(false)
  const loadChecks = React.useCallback(async () => {
    const [m, all, toCheck] = await Promise.all([fetchVerificationMode(), fetchVerificationChecks(false), fetchVerificationChecks(true)])
    setMode(m); setChecks(all); setSpot(toCheck)
  }, [])
  React.useEffect(() => { loadChecks().catch(() => {}) }, [loadChecks, items])
  const latestFor = (businessId: string) => checks.find(c => c.business_id === businessId)
  async function act(fn: () => Promise<unknown>) {
    setBusy(true)
    try { await fn(); await Promise.all([refresh(), loadChecks()]) } catch (error) { toast.error(error instanceof Error ? error.message : 'Something went wrong.') } finally { setBusy(false) }
  }
  async function openDoc(path: string | null) {
    if (!path) return
    // Open the tab before the await, or pop-up blockers stop it.
    const tab = window.open('', '_blank')
    try { const url = await getVerificationDocUrl(path); if (tab) tab.location.href = url; else window.location.href = url } catch (error) { tab?.close(); toast.error(error instanceof Error ? error.message : 'Could not open the document.') }
  }
  function toggleMode() {
    if (!mode) return
    const question = mode === 'live'
      ? 'Switch back to shadow mode? New shops will go live without verification.'
      : 'Go live? New shops will be hidden until verified, and decisions will be applied automatically.'
    if (window.confirm(question)) void act(() => setVerificationMode(mode === 'live' ? 'shadow' : 'live'))
  }
  return <div className="grid gap-6">
    <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-bold">Automatic checks: {mode === 'live' ? 'Live' : mode === 'shadow' ? 'Shadow mode' : '…'}</p>
          <p className="mt-1 text-sm text-muted-foreground">{mode === 'live'
            ? 'New shops stay hidden until verified. The AI and register checks decide automatically, and AI approvals appear below for spot-checks.'
            : 'Checks run and are recorded, but you still decide every listing and new shops go live as before. Compare the AI result with your own decision.'}</p>
        </div>
        {mode && <button data-press-feedback disabled={busy} onClick={toggleMode} className="rounded-xl border border-border px-4 py-2 text-sm font-bold">{mode === 'live' ? 'Switch to shadow mode' : 'Go live'}</button>}
      </div>
    </section>

    <section>
      <p className="mb-3 font-bold">Waiting for a decision</p>
      <div className="grid gap-4">{items.length ? items.map((item) => {
        const c = latestFor(item.id)
        return <article key={item.id} className="rounded-2xl bg-card p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2"><p className="font-bold">{item.name}</p>{item.human_review_requested_at && <span className="rounded-full bg-warning/20 px-3 py-1 text-xs font-bold text-warning">Owner asked for a person</span>}</div><p className="break-all text-sm text-muted-foreground">{item.owner_email}</p>
          {item.human_review_requested_at && <p className="mt-2 rounded-xl border border-border p-3 text-sm"><span className="font-semibold">Owner's note: </span>{item.human_review_note ? <span className="whitespace-pre-wrap break-words">{item.human_review_note}</span> : <span className="text-muted-foreground">none</span>}<span className="block text-xs text-muted-foreground">Asked {new Date(item.human_review_requested_at).toLocaleString()}</span></p>}
          {c && <CheckSummary check={c} />}
          <div className="mt-3 flex flex-wrap gap-2">
            {item.verification_document_path && <button data-press-feedback onClick={() => void openDoc(item.verification_document_path)} className="rounded-xl border border-border px-4 py-2 text-sm font-bold">View document</button>}
            <button data-press-feedback disabled={busy} onClick={() => void act(() => reviewBusinessVerification(item.id, true))} className="rounded-xl bg-info text-info-foreground px-4 py-2 text-sm font-bold">Approve</button>
            <RejectListingDialog name={item.name} onReject={(reason) => act(() => reviewBusinessVerification(item.id, false, reason))} />
          </div>
        </article>
      }) : <p className="text-muted-foreground">No listings waiting.</p>}</div>
    </section>

    <section>
      <p className="mb-1 font-bold">AI approvals to spot-check</p>
      <p className="mb-3 text-sm text-muted-foreground">Approved without a register match. Nobody waits on these. Undoing one hides the shop again and tells the owner why.</p>
      <div className="grid gap-4">{spot.length ? spot.map(c => <article key={c.id} className="rounded-2xl bg-card p-4 sm:p-5">
        <p className="font-bold">{c.business_name}</p><p className="break-all text-sm text-muted-foreground">{c.owner_email}</p>
        <CheckSummary check={c} />
        <div className="mt-3 flex flex-wrap gap-2">
          <button data-press-feedback onClick={() => void openDoc(c.document_path)} className="rounded-xl border border-border px-4 py-2 text-sm font-bold">View document</button>
          <button data-press-feedback disabled={busy} onClick={() => void act(() => spotCheckVerification(c.id, true))} className="rounded-xl bg-info text-info-foreground px-4 py-2 text-sm font-bold">Looks right</button>
          <RejectListingDialog name={c.business_name} onReject={(reason) => act(() => spotCheckVerification(c.id, false, reason))} />
        </div>
      </article>) : <p className="text-muted-foreground">Nothing to spot-check.</p>}</div>
    </section>
  </div>
}

const CHECK_FIELDS = ['document_type', 'legal_name', 'trading_name', 'company_number', 'vat_number', 'postcode', 'document_date'] as const

function CheckSummary({ check }: { check: VerificationCheck }) {
  const e = check.extraction ?? {}
  const alt = check.extraction_alt && !('error' in check.extraction_alt) && !('skipped' in check.extraction_alt) ? check.extraction_alt : null
  const outcome = check.decision === 'needs_review' ? 'Could not decide' : check.decision === 'approved' ? 'Approve' : 'Reject'
  const label = check.mode === 'shadow' && check.decision !== 'needs_review' ? `Would ${outcome.toLowerCase()}` : outcome === 'Approve' ? 'Approved' : outcome === 'Reject' ? 'Rejected' : outcome
  const by = check.decided_by === 'ai' ? 'AI' : check.decided_by === 'rules' ? 'rules' : 'error'
  const show = (v: unknown) => (v === null || v === undefined || v === '' ? '–' : String(v))
  return <div className="mt-3 rounded-xl border border-border p-3 text-sm">
    <p className="font-semibold">{label} <span className="font-normal text-muted-foreground">by {by}, {check.register_checked ? 'register checked' : 'no register'} · {new Date(check.created_at).toLocaleString()}</span></p>
    {typeof e.summary_for_reviewer === 'string' && e.summary_for_reviewer && <p className="mt-1 text-muted-foreground">{e.summary_for_reviewer}</p>}
    <dl className="mt-2 grid grid-cols-[auto,1fr] gap-x-3 gap-y-0.5">{CHECK_FIELDS.map(k => <React.Fragment key={k}>
      <dt className="text-muted-foreground">{k.replaceAll('_', ' ')}</dt>
      <dd className="break-all">{show(e[k])}{alt && show(alt[k]) !== show(e[k]) ? <span className="text-warning"> (Groq: {show(alt[k])})</span> : null}</dd>
    </React.Fragment>)}</dl>
    {check.reasons.length > 0 && <p className="mt-2 text-muted-foreground">Why: {check.reasons.join(', ').replaceAll('_', ' ')}</p>}
    {check.owner_message && check.decision === 'rejected' && <p className="mt-1 text-muted-foreground">Owner sees: {check.owner_message}</p>}
  </div>
}

function SupportQueue({ items, refresh }: { items: SupportRequest[]; refresh: () => Promise<void> }) {
  const open = items.filter((item) => item.status === 'open')
  return <div className="grid gap-4">{open.length ? open.map((item) => <article key={item.id} className="rounded-2xl bg-card p-4 sm:p-5"><p className="font-bold">{item.subject}</p><p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted-foreground">{item.body}</p><button data-press-feedback onClick={async () => { await resolveSupportRequest(item.id); void refresh() }} className="mt-3 rounded-xl bg-info text-info-foreground px-4 py-2 text-sm font-bold">Resolve</button></article>) : <p className="text-muted-foreground">No open support requests.</p>}</div>
}

function ReviewReportsQueue({ items, refresh }: { items: ReviewReport[]; refresh: () => Promise<void> }) {
  const [busyId, setBusyId] = React.useState<string | null>(null)
  async function act(fn: () => Promise<void>, id: string) {
    setBusyId(id)
    try { await fn(); void refresh() } catch (error) { toast.error(error instanceof Error ? error.message : 'Something went wrong.') } finally { setBusyId(null) }
  }
  return <div className="grid gap-4">
    <p className="text-sm text-muted-foreground">Reviews a shopper flagged as objectionable. It’s already hidden from the person who reported it. Decide within 24 hours whether to remove it for everyone.</p>
    {items.length ? items.map((report) => <article key={report.id} className="rounded-2xl bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="rounded-full bg-destructive/20 px-3 py-1 text-xs font-bold text-destructive">{REASON_LABELS[report.reason]}</span>
        <span className="text-xs text-muted-foreground">reported {new Date(report.created_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
      </div>
      {report.review ? <>
        <p className="mt-3 text-sm text-muted-foreground">{report.review.business?.name ?? 'Unknown shop'} · {'★'.repeat(report.review.rating)}{'☆'.repeat(5 - report.review.rating)}</p>
        <p className="mt-1 whitespace-pre-wrap break-words text-muted-foreground">{report.review.body || <span className="italic text-muted-foreground">(rating only, no text)</span>}</p>
      </> : <p className="mt-3 text-sm italic text-muted-foreground">The review has already been deleted.</p>}
      {report.detail && <p className="mt-2 text-sm text-muted-foreground">Reporter added: “{report.detail}”</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        {report.review && <button data-press-feedback disabled={busyId === report.id} onClick={() => act(() => removeReportedReview(report.review_id), report.id)} className="rounded-xl bg-destructive text-destructive-foreground px-4 py-2 text-sm font-bold disabled:opacity-50">Remove review</button>}
        <button data-press-feedback disabled={busyId === report.id} onClick={() => act(() => dismissReviewReport(report.id), report.id)} className="rounded-xl border border-border px-4 py-2 text-sm font-bold disabled:opacity-50">Dismiss report</button>
      </div>
    </article>) : <p className="text-muted-foreground">No reported reviews. 🎉</p>}
  </div>
}

type LaptopBackup = {
  id: string
  created_at: string
  download_confirmed_at: string | null
  table_count: number
  record_count: number
  archive_bytes: number
  status: 'prepared' | 'download_confirmed'
}

type BackupArchive = {
  format: string
  format_version: number
  created_at: string
  recovery_notes: string
  tables: Record<string, unknown[]>
}

function toBase64(bytes: Uint8Array) {
  let result = ''
  for (let index = 0; index < bytes.length; index += 0x8000) result += String.fromCharCode(...bytes.subarray(index, index + 0x8000))
  return window.btoa(result)
}

async function encryptArchive(archive: BackupArchive, passphrase: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const keyMaterial = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey'])
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 600_000, hash: 'SHA-256' }, keyMaterial, { name: 'AES-GCM', length: 256 }, false, ['encrypt'])
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(archive)))
  return JSON.stringify({
    format: 'the-loyalty-loop-encrypted-backup',
    format_version: 1,
    created_at: archive.created_at,
    encryption: { algorithm: 'AES-GCM', key_derivation: 'PBKDF2-SHA-256', iterations: 600_000, salt: toBase64(salt), iv: toBase64(iv) },
    ciphertext: toBase64(new Uint8Array(encrypted)),
  })
}

function formatBytes(value: number) {
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} KB`
  return `${(value / (1024 * 1024)).toFixed(1)} MB`
}

function PausedFeatures() {
  return <div className="grid gap-4"><p className="text-sm text-muted-foreground">Built, shipped, then deliberately switched off. Nothing here was removed by accident, and none of it needs to be rebuilt to come back.</p>
    {PAUSED_FEATURES.map((feature) => <article key={feature.name} className="rounded-2xl border border-border bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><p className="font-bold">{feature.name}</p><p className="mt-1 text-sm text-muted-foreground">{feature.where}</p></div>
        <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-card px-3 py-1 text-xs font-bold text-muted-foreground"><PauseCircle className="h-3.5 w-3.5" />Paused</span>
      </div>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">{feature.detail}</p>
      <p className="mt-3 text-sm text-muted-foreground">To bring it back: {feature.toBringBack}</p>
    </article>)}
  </div>
}

function LaptopBackups() {
  const [history, setHistory] = React.useState<LaptopBackup[]>([])
  const [passphrase, setPassphrase] = React.useState('')
  const [confirmation, setConfirmation] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [message, setMessage] = React.useState<string | null>(null)
  const [error, setError] = React.useState<string | null>(null)

  const loadHistory = React.useCallback(async () => {
    const { data, error: historyError } = await supabase.from('admin_laptop_backups').select('id, created_at, download_confirmed_at, table_count, record_count, archive_bytes, status').order('created_at', { ascending: false }).limit(30)
    if (historyError) { setError(historyError.message); return }
    setHistory((data ?? []) as LaptopBackup[])
  }, [])

  React.useEffect(() => { void loadHistory() }, [loadHistory])

  async function createBackup() {
    setMessage(null)
    setError(null)
    if (passphrase.length < 12) { setError('Use an encryption password of at least 12 characters.'); return }
    if (passphrase !== confirmation) { setError('The two encryption passwords do not match.'); return }
    setBusy(true)
    try {
      const { data, error: exportError } = await supabase.functions.invoke<{ backup: LaptopBackup; archive: BackupArchive }>('export-platform-backup', { body: {} })
      if (exportError || !data?.archive || !data.backup) throw new Error(exportError?.message ?? 'The backup could not be prepared.')
      const encryptedArchive = await encryptArchive(data.archive, passphrase)
      const blob = new Blob([encryptedArchive], { type: 'application/json' })
      const downloadUrl = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = downloadUrl
      link.download = `the-loyalty-loop-backup-${data.archive.created_at.slice(0, 10)}.tllbackup`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(downloadUrl)
      const { error: confirmationError } = await supabase.functions.invoke('export-platform-backup', { body: { action: 'confirm_download', backup_id: data.backup.id } })
      if (confirmationError) setError('Download started, but backup history could not be updated. Check your downloads before trying again.')
      setMessage(`Encrypted backup download started. It contains ${data.backup.record_count.toLocaleString()} records from ${data.backup.table_count} tables.`)
      setPassphrase('')
      setConfirmation('')
      await loadHistory()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The backup could not be created.')
    } finally {
      setBusy(false)
    }
  }

  return <section className="max-w-3xl"><div className="rounded-2xl border border-border bg-card p-5 sm:p-7"><div className="flex gap-3"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-info text-info-foreground"><LockKeyhole className="h-5 w-5" /></span><div><h2 className="font-display text-2xl font-bold">Encrypted backup for this laptop</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">Create a recovery copy of the Loyalty Loop application data and save it on this device. The encryption password stays only with you. We cannot recover it.</p></div></div><div className="mt-6 grid gap-3 sm:grid-cols-2"><label className="text-sm font-semibold">Encryption password<input value={passphrase} onChange={(event) => setPassphrase(event.target.value)} type="password" autoComplete="new-password" className="mt-2 h-11 w-full rounded-xl border border-border bg-background px-3 text-foreground outline-none focus:border-info-border" placeholder="At least 12 characters" /></label><label className="text-sm font-semibold">Repeat password<input value={confirmation} onChange={(event) => setConfirmation(event.target.value)} type="password" autoComplete="new-password" className="mt-2 h-11 w-full rounded-xl border border-border bg-background px-3 text-foreground outline-none focus:border-info-border" placeholder="Repeat it exactly" /></label></div><p className="mt-4 text-xs leading-5 text-muted-foreground">Includes the recovery data needed for accounts, shops, loyalty cards, stamps, rewards, reviews and promotions. It deliberately excludes passwords, service secrets, uploaded file bytes, WhatsApp chats, push tokens and support messages. Keep the backup file and its password separately and securely.</p>{error && <p className="mt-4 text-sm text-destructive">{error}</p>}{message && <p className="mt-4 text-sm text-success">{message}</p>}<button data-press-feedback disabled={busy} onClick={() => void createBackup()} className="mt-5 inline-flex h-11 items-center gap-2 rounded-xl bg-info text-info-foreground px-5 text-sm font-bold disabled:opacity-60"><Download className="h-4 w-4" />{busy ? 'Preparing encrypted backup…' : 'Download encrypted backup'}</button></div><div className="mt-6"><h2 className="font-display text-xl font-semibold tracking-tight">Backup history</h2><p className="mt-1 text-sm text-muted-foreground">This shows exports prepared from the admin panel. “Download started” records initiation; check your downloads to confirm the file was saved.</p><div className="mt-4 overflow-hidden rounded-2xl border border-border">{history.length ? history.map((backup) => <div key={backup.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-4 last:border-b-0"><div><p className="font-semibold">{new Date(backup.created_at).toLocaleString()}</p><p className="mt-1 text-sm text-muted-foreground">{backup.record_count.toLocaleString()} records · {backup.table_count} tables · {formatBytes(backup.archive_bytes)}</p></div><span className={backup.status === 'download_confirmed' ? 'rounded-full bg-success-subtle px-3 py-1 text-xs font-bold text-success' : 'rounded-full bg-card px-3 py-1 text-xs font-bold text-muted-foreground'}>{backup.status === 'download_confirmed' ? 'Download started' : 'Prepared'}</span></div>) : <p className="p-5 text-sm text-muted-foreground">No laptop backups yet.</p>}</div></div></section>
}
