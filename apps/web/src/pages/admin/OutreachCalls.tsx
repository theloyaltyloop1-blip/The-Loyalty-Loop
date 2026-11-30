import * as React from 'react'
import { toast } from 'sonner'
import { Phone, Download, Check } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { OutreachData } from '@/pages/admin/outreach-data'
import { CALL_OUTCOMES, CALL_PITCH, CALL_SCRIPT, buildCallList, callListCsv, loadCalls, type CallOutcome, type CallRow } from '@/pages/admin/outreach-calls'

// The phone Call list tab of the admin Outreach page. Nothing here sends anything.

const errMsg = (e: unknown) => (e instanceof Error ? e.message : (e as { message?: string })?.message ?? 'Something went wrong')
const CALL_TONE: Record<CallOutcome, string> = {
  'not-called': '', 'no-answer': 'is-warn', callback: 'is-info', interested: 'is-ok', 'not-interested': 'is-bad', 'wrong-number': 'is-bad',
}

export function CallsTab({ data }: { data: OutreachData }) {
  const [rows, setRows] = React.useState<Awaited<ReturnType<typeof loadCalls>> | null>(null)
  const [error, setError] = React.useState('')
  const [borough, setBorough] = React.useState('')
  const [category, setCategory] = React.useState('')
  const [outcome, setOutcome] = React.useState('')
  const [script, setScript] = React.useState(false)
  const refresh = React.useCallback(async () => { try { setRows(await loadCalls()); setError('') } catch (e) { setError(errMsg(e)) } }, [])
  React.useEffect(() => { void refresh() }, [refresh])

  if (error) return <div role="alert" className="ag-alert"><div><strong>Couldn’t load the call list</strong><p>{error}</p></div><button type="button" className="ag-btn is-sm" onClick={() => void refresh()}>Retry</button></div>
  if (!rows) return <div role="status" aria-label="Loading the call list" className="ag-loading"><span/><span/><span/></div>
  if (!rows.length) return <p className="ag-card ag-sec ag-or-warn">The call list is empty. Import the shops first with <code>scripts/outreach-calls-import.mjs</code>.</p>

  const { rows: all, counts, callsToday } = buildCallList(rows, data)
  const shown = all.filter((r) => (!borough || r.borough === borough) && (!category || r.category === category) && (!outcome || r.outcome === outcome))
  const uniq = (k: 'borough' | 'category') => [...new Set(all.map((r) => r[k]))].sort()

  async function set(r: CallRow, next: CallOutcome, callbackDate: string, notes: string) {
    if (next === 'callback' && !callbackDate) return void toast.error('Pick a call-back date first, then press Call back')
    const { data: res, error } = await supabase.rpc('outreach_set_call_outcome', { _id: r.id, _outcome: next, _callback_date: next === 'callback' ? callbackDate : null, _notes: notes })
    if (error) return void toast.error(error.message)
    const j = res as { dnc?: boolean; noEmailOnFile?: boolean } | null
    toast.success(j?.dnc ? 'Saved. Added to do-not-contact' : j?.noEmailOnFile ? 'Saved. No email on file, so nothing added to do-not-contact' : 'Saved')
    await refresh()
  }
  async function saveNotes(r: CallRow, notes: string) {
    const { error } = await supabase.from('outreach_calls').update({ notes: notes.slice(0, 2000), updated_at: new Date().toISOString() }).eq('id', r.id)
    if (error) return void toast.error(error.message)
    toast.success('Saved')
    await refresh()
  }
  function download() {
    const url = URL.createObjectURL(new Blob([callListCsv(shown)], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a'); a.href = url; a.download = 'call-list.csv'; a.click(); URL.revokeObjectURL(url)
  }

  let street = ''
  return <div className="ag-or-stack">
    <section className="ag-card ag-sec">
      <div className="ag-sec-head"><div><h2>Call list <small>{shown.length} of {all.length}</small></h2><p>{CALL_PITCH}</p></div>
        <div className="ag-or-row"><span className="ag-tag is-info">{callsToday} called today</span>
          <button type="button" className="ag-btn is-sm" onClick={() => setScript(true)}>Call script</button>
          <button type="button" className="ag-btn is-sm" onClick={download}><Download size={14} aria-hidden="true"/>Download CSV</button></div></div>
      <div className="ag-or-row">
        <select className="ag-or-input" value={borough} onChange={(e) => setBorough(e.target.value)} aria-label="Borough"><option value="">All boroughs</option>{uniq('borough').map((b) => <option key={b}>{b}</option>)}</select>
        <select className="ag-or-input" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category"><option value="">All categories</option>{uniq('category').map((b) => <option key={b}>{b}</option>)}</select>
        <select className="ag-or-input" value={outcome} onChange={(e) => setOutcome(e.target.value)} aria-label="Outcome"><option value="">Any outcome</option>{Object.entries(CALL_OUTCOMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </div>
      <p className="ag-or-muted">Check each number against the TPS / CTPS before you call: sole traders and partnerships are covered too. From {counts.imported} imported shops, left out: {counts.doNotContact} do-not-contact or stopped, {counts.alreadyEmailed} already emailed. The import already left out chains, shops with a rival app, shops with no phone and anything outside Merton, Wandsworth, Kingston, Richmond and Sutton.</p>
    </section>
    {shown.length ? shown.map((r) => {
      const head = `${r.category} · ${r.borough} · ${r.street}`
      const newHead = head !== street
      street = head
      return <React.Fragment key={r.id}>
        {newHead && <h3 className="ag-or-muted">{head}</h3>}
        <CallCard r={r} onSet={set} onNotes={saveNotes}/>
      </React.Fragment>
    }) : <p className="ag-card ag-sec ag-or-muted">No shops match these filters.</p>}
    <Dialog open={script} onOpenChange={setScript}>
      <DialogContent className="admin-panel ag ag-or-dialog sm:max-w-2xl">
        <DialogHeader><DialogTitle>Call script</DialogTitle><DialogDescription>A guide, not a speech. Keep it friendly and short.</DialogDescription></DialogHeader>
        <pre className="ag-or-msg">{CALL_SCRIPT}</pre>
        <div className="flex flex-wrap gap-2"><button type="button" className="ag-btn is-sm" onClick={() => setScript(false)}>Close</button></div>
      </DialogContent>
    </Dialog>
  </div>
}

function CallCard({ r, onSet, onNotes }: {
  r: CallRow
  onSet: (r: CallRow, o: CallOutcome, date: string, notes: string) => Promise<void>
  onNotes: (r: CallRow, notes: string) => Promise<void>
}) {
  const [date, setDate] = React.useState(r.callbackDate)
  const [notes, setNotes] = React.useState(r.notes)
  React.useEffect(() => { setDate(r.callbackDate); setNotes(r.notes) }, [r.callbackDate, r.notes, r.outcome])
  return <article className={'ag-card ag-or-card is-call' + (r.outcome === 'not-called' ? '' : ' is-done')}>
    <header><span><b>{r.name}</b> <span className={`ag-tag ${CALL_TONE[r.outcome]}`}>{CALL_OUTCOMES[r.outcome]}{r.outcome === 'callback' && r.callbackDate ? ` ${r.callbackDate}` : ''}</span></span>
      <a className="ag-btn is-sm is-primary" href={`tel:${r.tel}`}><Phone size={14} aria-hidden="true"/>Call {r.phone}</a></header>
    <small>{r.address} · {r.borough}</small>
    <small>Google {r.rating || '?'}★ ({r.reviews} reviews) · {r.website ? <a href={r.website} target="_blank" rel="noopener noreferrer">website</a> : 'no website'} · Existing loyalty: {r.existingLoyalty}</small>
    <div className="ag-or-checks">
      {(Object.keys(CALL_OUTCOMES) as CallOutcome[]).map((k) => <button key={k} type="button" aria-pressed={r.outcome === k} onClick={() => void onSet(r, k, date, notes)}>{r.outcome === k && <Check size={14} aria-hidden="true"/>}{CALL_OUTCOMES[k]}</button>)}
      <input type="date" className="ag-or-input" value={date} onChange={(e) => { setDate(e.target.value); if (r.outcome === 'callback' && e.target.value) void onSet(r, 'callback', e.target.value, notes) }} aria-label="Call back date"/>
    </div>
    <textarea className="ag-or-input" rows={2} placeholder="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== r.notes && void onNotes(r, notes)} aria-label={`Notes for ${r.name}`}/>
  </article>
}
