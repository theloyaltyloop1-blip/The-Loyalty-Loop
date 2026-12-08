// Class times for free class booking. Times are stored in UTC; people read UK
// time (Europe/London, which follows the clock change). Identical copy in
// apps/retailer/src and apps/shopper/src: change both.

const TZ = 'Europe/London'

type Fmt = Intl.DateTimeFormatOptions

function fmt(date: Date, options: Fmt): string {
  try {
    return new Intl.DateTimeFormat('en-GB', { timeZone: TZ, ...options }).format(date)
  } catch {
    // No time zone data on this phone: fall back to the phone's own clock.
    return new Intl.DateTimeFormat('en-GB', options).format(date)
  }
}

/** "2027-03-28": the UK calendar date of this moment. */
export function ukDateKey(value: Date | string): string {
  const d = typeof value === 'string' ? new Date(value) : value
  const p = fmt(d, { year: 'numeric', month: '2-digit', day: '2-digit' }) // "28/03/2027"
  return `${p.slice(6, 10)}-${p.slice(3, 5)}-${p.slice(0, 2)}`
}

/** Date key plus n whole days (calendar arithmetic, no clock-change surprises). */
export function addDaysToKey(key: string, days: number): string {
  const d = new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10)) + days))
  return d.toISOString().slice(0, 10)
}

/** "6:30pm" */
export function formatClassTime(iso: string): string {
  return fmt(new Date(iso), { hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\s/g, '').toLowerCase()
}

/** "6:30pm to 7:30pm" */
export function formatClassRange(startIso: string, endIso: string): string {
  return `${formatClassTime(startIso)} to ${formatClassTime(endIso)}`
}

/** "Today", "Tomorrow" or "Tue 9 Dec". */
export function formatClassDay(iso: string, now: Date = new Date()): string {
  const key = ukDateKey(iso)
  const today = ukDateKey(now)
  if (key === today) return 'Today'
  if (key === addDaysToKey(today, 1)) return 'Tomorrow'
  return fmt(new Date(iso), { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '')
}

/** "Tue 9 Dec" for a date key (used by the date chips). */
export function formatDateKey(key: string): string {
  const d = new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10)), 12))
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(d).replace(',', '')
}

/** "Tue 9 Dec, 6:30pm" */
export function formatClassWhen(iso: string): string {
  return `${fmt(new Date(iso), { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '')}, ${formatClassTime(iso)}`
}

/** "HH:MM" (24 hour) of this moment in UK time. */
export function ukTimeOfDay(iso: string): string {
  return fmt(new Date(iso), { hour: '2-digit', minute: '2-digit', hour12: false }).replace('24:', '00:')
}

/** Plain words for what the booking functions refuse with. Anything unknown gets the fallback. */
export function classErrorMessage(message: string | null | undefined, fallback: string): string {
  const m = message ?? ''
  const known: [string, string][] = [
    ['class_full', 'Sorry, that class just filled up.'],
    ['already_booked', 'You already have a place in this class.'],
    ['class_started', 'This class has already started.'],
    ['class_cancelled', 'This class has been cancelled.'],
    ['class_not_found', 'This class is no longer available.'],
    ['not_a_member', 'Join this shop first, then book.'],
    ['too_late', 'It is too late to cancel this booking online. Please contact the shop.'],
    ['not_signed_in', 'Please sign in to book.'],
    ['class_in_past', 'Pick a time in the future.'],
    ['capacity_below_booked', 'More people than that have already booked. Pick a higher number.'],
    ['too_many_classes', 'That is a lot of upcoming classes. Cancel some first.'],
    ['class_not_started', 'You can mark attendance once the class has started.'],
    ['already_attended', 'This person is already marked as attended.'],
    ['booking_cancelled', 'This booking was cancelled.'],
  ]
  for (const [code, words] of known) if (m.includes(code)) return words
  return fallback
}

/** True when the failure is the phone having no usable connection. */
export function looksOffline(error: { message?: string; status?: number } | null | undefined): boolean {
  if (!error) return false
  const m = (error.message ?? '').toLowerCase()
  return m.includes('network request failed') || m.includes('failed to fetch') || m.includes('network error') || m.includes('timed out')
}
