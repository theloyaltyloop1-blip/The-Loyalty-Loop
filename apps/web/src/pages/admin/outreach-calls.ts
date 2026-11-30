import { supabase } from '@/lib/supabase'
import type { OutreachData } from '@/pages/admin/outreach-data'

// The phone Call list. Nothing here sends anything. Shop details come from the
// `outreach_calls` table (imported from leads.csv by scripts/outreach-calls-import.mjs,
// already limited to independent shops with a phone in the five South West
// boroughs and no rival app). The rules that change over time are applied here,
// live, from the other outreach tables.

export const CALL_OUTCOMES = {
  'not-called': 'Not called', 'no-answer': 'No answer', callback: 'Call back', interested: 'Interested',
  'not-interested': 'Not interested', 'wrong-number': 'Wrong number',
} as const
export type CallOutcome = keyof typeof CALL_OUTCOMES

export const CALL_PITCH = 'A free digital stamp card for your shop. Customers scan with their phone, you see who comes back, and it takes ten minutes to set up with no extra hardware.'

export const CALL_SCRIPT = `OPENER
Hi, is that [shop name]? My name's Zahi, I'm a local founder, I grew up near Wimbledon. Have you got 30 seconds? I'll be quick, and if it's a bad time just say.

PITCH
${CALL_PITCH}

ASK
Would it be worth ten minutes this week? I can pop in, or send you the free sign-up link, whichever is easier.

IF THEY ASK "WHAT IS IT?"
It replaces the paper stamp card. A customer scans a code with their phone, gets a stamp, and you can see who comes back. Free to start, nothing to buy.

IF THEY ALREADY HAVE A LOYALTY CARD OR APP (for example Burdi, Brick Rewards or RWRD)
That's fine, thanks for telling me. Do you find regulars actually use it? We're free and there's no hardware, so some shops just try ours alongside for a month. Don't knock the other app and don't push. If they're happy with it, thank them and press Not interested. If they'd still try ours, press Interested. Either way, write "uses Burdi" (or the app's name) in the notes box so you can find them later.

IF "NOT INTERESTED" OR "STOP CALLING"
No problem at all, thanks for your time. (Press Not interested: if we have their email they are added to do-not-contact and never contacted again.)

IF "SEND ME AN EMAIL"
Happy to. What's the best address? (Only email people who ask you to. Write it in the notes box.)

IF THE OWNER ISN'T THERE
Ask when they're usually in, and note it with Call back plus a date.

RULES
Check the number against the TPS / CTPS (Telephone Preference Service) before you call: sole traders and partnerships are covered too. Be honest about who you are and why you're calling. Never pressure. Leave no voicemail pitch: just your name and "I'll try again".`

export type CallRow = {
  id: string; name: string; category: string; tier: number; address: string; street: string; phone: string; tel: string
  borough: string; rating: string; reviews: number; website: string; existingLoyalty: string; email: string
  outcome: CallOutcome; callbackDate: string; notes: string; calledAt: string
}
export type CallCounts = { imported: number; doNotContact: number; alreadyEmailed: number; kept: number }

type DbRow = {
  id: string; name: string; category: string; address: string; phone: string; borough: string; rating: string; reviews: number
  website: string; existing_loyalty: string; email: string; all_emails: string[]
  outcome: CallOutcome; callback_date: string | null; notes: string; called_at: string | null
}

export async function loadCalls(): Promise<DbRow[]> {
  const out: DbRow[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('outreach_calls')
      .select('id, name, category, address, phone, borough, rating, reviews, website, existing_loyalty, email, all_emails, outcome, callback_date, notes, called_at')
      .order('id').range(from, from + 999)
    if (error) throw new Error(error.message)
    out.push(...(data as DbRow[] ?? []))
    if (!data || data.length < 1000) return out
  }
}

// "36, 38 Fulham Palace Rd, London W6 9PH" -> "Fulham Palace Rd"
export function streetOf(address: string): string {
  const PC = /\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/i
  const segs = String(address || '').split(',').map((x) => {
    const t = x.trim()
    const bare = t.replace(PC, '').trim()
    // a part that is only a town / "London" / "Greater London" (with or without the postcode) is not the street
    return !bare || /^(london|greater.*)$/i.test(bare) || (PC.test(t) && !/\d/.test(bare)) ? '' : bare
  }).filter((x) => x && !/^\d+[a-z]?$/i.test(x) && !/^\d+(st|nd|rd|th) floor$/i.test(x))
  // the part that starts with a house number is the street; otherwise the last remaining part
  let st = segs.find((x) => /^\d/.test(x)) ?? segs[segs.length - 1] ?? ''
  let prev: string
  do {
    prev = st
    st = st.replace(/^(unit|flat|suite|shop|ground floor|first floor|basement)\s+\w+\s+/i, '')
      .replace(/^\d+[a-z]?(\s*[-–/&]\s*\d+[a-z]?)?\.?\s+(?=\D)/i, '')
  } while (st !== prev)
  st = st.replace(/\./g, '').replace(/\s+/g, ' ').trim()
  // the same street written two ways ("GARRATT LANE" / "Garratt Ln") groups together
  st = st.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase())
    .replace(/\bRoad\b/g, 'Rd').replace(/\bLane\b/g, 'Ln').replace(/\bStreet\b/g, 'St').replace(/\bAvenue\b/g, 'Ave')
  return st || 'Unknown street'
}

// cafes first, then barbers and salons, then bakeries, then the rest
const tierOf = (cat: string) => (/coffee|caf/i.test(cat) ? 0 : /barber|hair|nail|beauty|brow|lash/i.test(cat) ? 1 : /bakery|dessert|bubble/i.test(cat) ? 2 : 3)

export function buildCallList(rows: DbRow[], d: OutreachData): { rows: CallRow[]; counts: CallCounts; callsToday: number } {
  const counts: CallCounts = { imported: rows.length, doNotContact: 0, alreadyEmailed: 0, kept: 0 }
  const out: CallRow[] = []
  for (const r of rows) {
    const emails = r.all_emails.length ? r.all_emails : r.email ? [r.email] : []
    // a shop marked "Not interested" on this list stays visible so the outcome can be seen or changed
    if (r.outcome !== 'not-interested' && emails.some((e) => d.blocked.has(e) || d.state[e]?.stopped)) { counts.doNotContact++; continue }
    if (emails.some((e) => d.excluded.has(e) || d.state[e]?.steps.length)) { counts.alreadyEmailed++; continue }
    out.push({
      id: r.id, name: r.name, category: r.category, tier: tierOf(r.category), address: r.address, street: streetOf(r.address),
      phone: r.phone, tel: r.phone.replace(/[^\d+]/g, ''), borough: r.borough, rating: r.rating, reviews: r.reviews,
      website: r.website, existingLoyalty: r.existing_loyalty || 'unknown', email: r.email,
      outcome: r.outcome, callbackDate: r.callback_date ?? '', notes: r.notes, calledAt: r.called_at ?? '',
    })
  }
  counts.kept = out.length
  // tier first; inside a tier the streets holding the most-reviewed shop first; inside a street, most reviews first
  const top: Record<string, number> = {}
  for (const x of out) { const k = `${x.tier}|${x.borough}|${x.street}`; top[k] = Math.max(top[k] || 0, x.reviews) }
  out.sort((a, b) => a.tier - b.tier
    || top[`${b.tier}|${b.borough}|${b.street}`] - top[`${a.tier}|${a.borough}|${a.street}`]
    || a.borough.localeCompare(b.borough) || a.street.localeCompare(b.street) || b.reviews - a.reviews)
  const today = new Date().toLocaleDateString('en-GB', { timeZone: 'Europe/London' })
  const callsToday = out.filter((x) => x.calledAt && new Date(x.calledAt).toLocaleDateString('en-GB', { timeZone: 'Europe/London' }) === today).length
  return { rows: out, counts, callsToday }
}

const cell = (v: unknown) => { const s = String(v ?? '').replace(/[\r\n]+/g, ' '); return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
export function callListCsv(rows: CallRow[]): string {
  const head = ['Name', 'Category', 'Address', 'Street', 'Phone', 'Borough', 'Google rating', 'Review count', 'Website', 'Existing loyalty', 'Outcome', 'Call back on', 'Notes']
  const body = rows.map((r) => [r.name, r.category, r.address, r.street, r.phone, r.borough, r.rating, r.reviews, r.website, r.existingLoyalty, CALL_OUTCOMES[r.outcome], r.callbackDate, r.notes].map(cell).join(','))
  return '﻿' + [head.join(','), ...body].join('\r\n') + '\r\n'
}
