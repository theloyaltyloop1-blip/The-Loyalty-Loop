// Quiet-hour offers: wording and QR format shared by the shopper app and the Business app.
// Keep the two copies identical (apps/shopper/src/offers.ts, apps/retailer/src/offers.ts).
// Database: supabase/migrations/20261215130000_quiet_hour_offers.sql

export type OfferDealType = 'percent' | 'amount' | 'free_item'

export interface OfferDeal {
  deal_type: OfferDealType
  deal_value: number | null
  item_text: string | null
}

export interface OfferTimes {
  days: number[]
  start_time: string
  end_time: string
}

export const OFFER_QR_PREFIX = 'loyaltyloop:offer:'
const OFFER_CODE = /^QH[A-Z0-9]{5}$/

export function encodeOfferQr(code: string): string {
  return `${OFFER_QR_PREFIX}${code}`
}

/** Reads a scanned value. Returns the offer code, or null if it is not an offer QR. */
export function parseOfferQr(value: string): string | null {
  const v = value.trim()
  if (!v.toLowerCase().startsWith(OFFER_QR_PREFIX)) return null
  const code = v.slice(OFFER_QR_PREFIX.length).replace(/\s+/g, '').toUpperCase()
  return OFFER_CODE.test(code) ? code : null
}

/** True for a typed offer code such as "QH7KM4P" (spaces ignored). */
export function looksLikeOfferCode(typed: string): boolean {
  return OFFER_CODE.test(typed.replace(/\s+/g, '').toUpperCase())
}

/** "25% off", "£2 off", "Free cake". */
export function dealLabel(deal: OfferDeal): string {
  if (deal.deal_type === 'percent') return `${deal.deal_value ?? 0}% off`
  if (deal.deal_type === 'amount') {
    const pence = deal.deal_value ?? 0
    return `£${pence % 100 === 0 ? pence / 100 : (pence / 100).toFixed(2)} off`
  }
  const item = (deal.item_text ?? '').trim()
  return item ? `Free ${item.charAt(0).toLowerCase()}${item.slice(1)}` : 'Free item'
}

const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
export const OFFER_DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

/** ISO days (1 = Monday) to "Every day", "Mon-Fri", "Tue-Thu" or "Mon, Wed, Fri". */
export function daysLabel(days: number[]): string {
  const sorted = [...new Set(days)].filter((d) => d >= 1 && d <= 7).sort((a, b) => a - b)
  if (sorted.length === 7) return 'Every day'
  if (!sorted.length) return 'No days'
  const run = sorted.every((d, i) => i === 0 || d === sorted[i - 1] + 1)
  if (run && sorted.length >= 3) return `${DAY_SHORT[sorted[0] - 1]}-${DAY_SHORT[sorted[sorted.length - 1] - 1]}`
  return sorted.map((d) => DAY_SHORT[d - 1]).join(', ')
}

/** "15:00:00" to "3pm", "15:30" to "3:30pm". */
export function timeLabel(time: string): string {
  const [h = 0, m = 0] = time.split(':').map((n) => Number(n))
  const suffix = h >= 12 ? 'pm' : 'am'
  const hour = h % 12 === 0 ? 12 : h % 12
  return m ? `${hour}:${String(m).padStart(2, '0')}${suffix}` : `${hour}${suffix}`
}

/** "3-5pm" or "11am-2pm". */
export function hoursLabel(start: string, end: string): string {
  const a = timeLabel(start)
  const b = timeLabel(end)
  if (a.slice(-2) === b.slice(-2)) return `${a.slice(0, -2)}-${b}`
  return `${a}-${b}`
}

/** "Tue-Thu, 3-5pm". */
export function whenLabel(times: OfferTimes): string {
  return `${daysLabel(times.days)}, ${hoursLabel(times.start_time, times.end_time)}`
}

/** Start times offered in the create sheet: 6am to 11pm every half hour, as "HH:MM". */
export const OFFER_TIME_STEPS: string[] = Array.from({ length: 35 }, (_, i) => {
  const minutes = 6 * 60 + i * 30
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
})

/** Readable message for an error from the offer functions. */
export function offerErrorMessage(message: string | undefined): string {
  const m = message ?? ''
  if (m.includes('offer_full')) return 'All of today\'s places have been taken. Try again another day.'
  if (m.includes('offer_not_today')) return 'This offer isn\'t on right now. Check the days and times.'
  if (m.includes('offer_paused')) return 'The shop has paused this offer.'
  if (m.includes('offer_not_found')) return 'This offer has ended.'
  if (m.includes('own_shop')) return 'This is your own shop\'s offer.'
  if (m.includes('offer_code_not_found')) return 'No offer with that code at this shop. Check the letters and try again.'
  if (m.includes('offer_code_already_used')) return 'This offer code has already been used.'
  if (m.includes('offer_code_cancelled')) return 'The customer gave this place back, so the code no longer works.'
  if (m.includes('offer_code_expired')) return 'This code was for an earlier day and has expired.'
  if (m.includes('too_many_offers')) return 'You can have up to 10 offers. End one to add another.'
  if (m.includes('offer_end_in_past')) return 'The end date is in the past.'
  if (m.includes('claim_not_open')) return 'This place has already been used.'
  if (m.includes('Demo accounts')) return 'Demo accounts can only use demo shops.'
  if (m.includes('not_allowed')) return 'You don\'t have permission to do that.'
  if (m.includes('check constraint') || m.includes('invalid_arguments')) return 'Some details aren\'t right. Check them and try again.'
  return 'Something went wrong. Check your connection and try again.'
}
