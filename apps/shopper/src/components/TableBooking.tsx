import { useCallback, useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { colors, fonts, schemeColor, themed } from '@loyalty-loop/design-tokens'
import { supabase } from '../supabase'
import { haptic } from '../haptics'
import { showAlert } from './AppAlert'
import { Sheet } from './Sheet'

// Table bookings, phase 1 (supabase/migrations/20261215120000_table_bookings.sql).
// Request first: the shopper asks, the shop confirms or declines. Every write
// goes through a server function. If the tables are not there yet (migration
// not applied) the settings read fails and nothing is shown.

type Kind = 'table' | 'class' | 'appointment'
// Wording per kind. The server keeps one flow for all three (migration 20261215140000_booking_kinds.sql).
const KINDS: Record<Kind, { book: string; noun: string; heading: string; people: string; count: (n: number) => string; off: string; already: string }> = {
  table: { book: 'Book a table', noun: 'table', heading: 'Your tables', people: 'People', count: n => `${n} ${n === 1 ? 'person' : 'people'}`, off: 'This shop is not taking table requests right now.', already: 'You already asked for a table at that time.' },
  class: { book: 'Book a class', noun: 'class', heading: 'Your classes', people: 'Places', count: n => `${n} ${n === 1 ? 'place' : 'places'}`, off: 'This shop is not taking class bookings right now.', already: 'You already asked for a class at that time.' },
  appointment: { book: 'Book an appointment', noun: 'appointment', heading: 'Your appointments', people: 'People', count: n => `${n} ${n === 1 ? 'person' : 'people'}`, off: 'This shop is not taking appointment requests right now.', already: 'You already asked for an appointment at that time.' },
}
const kindOf = (k: unknown): Kind => (k === 'class' || k === 'appointment' ? k : 'table')

type Settings = { enabled: boolean; kind?: string; max_party_size: number; booking_window_days: number; cancel_cutoff_hours: number }
type Slot = { slot_time: string; starts_at: string; covers_left: number }
export type MyTableBooking = {
  id: string; business_id: string; business_name: string; starts_at: string; party_size: number; kind?: Kind
  note: string | null; status: string; cancel_cutoff_hours: number
}

const pad = (n: number) => String(n).padStart(2, '0')
const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const timeLabel = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}${m ? `:${pad(m)}` : ''}${h >= 12 ? 'pm' : 'am'}`
}
export const whenLabel = (iso: string) => {
  const d = new Date(iso)
  return `${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })} at ${timeLabel(`${d.getHours()}:${d.getMinutes()}`)}`
}

const ERRORS: Record<string, string> = {
  bookings_off: 'This shop is not taking table requests right now.',
  party_too_big: 'That party is bigger than this shop takes online. Call them instead.',
  outside_window: 'That day is too far ahead. Pick an earlier date.',
  shop_closed: 'The shop is closed at that time. Pick another slot.',
  slot_in_past: 'That time has already passed. Pick a later slot.',
  slot_full: 'That time just filled up. Pick another slot.',
  already_requested: 'You already asked for a table at that time.',
  too_many_requests: 'You already have 3 upcoming requests here. Cancel one first.',
  note_too_long: 'Keep the note under 300 characters.',
  too_late: 'It is too close to the time to cancel in the app. Please call the shop.',
}
function friendly(message: string | undefined, kind: Kind = 'table') {
  const key = Object.keys(ERRORS).find(k => message?.includes(k))
  if (key === 'bookings_off') return KINDS[kind].off
  if (key === 'already_requested') return KINDS[kind].already
  return key ? ERRORS[key] : 'Something went wrong. Check your connection and try again.'
}

/** "Book a table" on the shop page. Renders nothing unless the shop has bookings switched on. */
export function BookTable({ businessId, shopName, accent, ink }: { businessId: string; shopName: string; accent: string; ink: string }) {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [open, setOpen] = useState(false)
  const [day, setDay] = useState(isoDate(new Date()))
  const [slots, setSlots] = useState<Slot[] | null>(null)
  const [slotsFailed, setSlotsFailed] = useState(false)
  const [time, setTime] = useState<string | null>(null)
  const [party, setParty] = useState(2)
  const [note, setNote] = useState('')
  const [sending, setSending] = useState(false)
  const insets = useSafeAreaInsets()

  useEffect(() => {
    let active = true
    void (async () => {
      let res = await supabase.from('table_settings').select('enabled,kind,max_party_size,booking_window_days,cancel_cutoff_hours')
        .eq('business_id', businessId).maybeSingle()
      // Until the kind column exists the first read fails: ask for the old columns so tables keep working.
      if (res.error) res = await supabase.from('table_settings').select('enabled,max_party_size,booking_window_days,cancel_cutoff_hours')
        .eq('business_id', businessId).maybeSingle()
      if (active && !res.error && res.data?.enabled) setSettings(res.data as Settings)
    })()
    return () => { active = false }
  }, [businessId])

  useEffect(() => {
    if (!open) return
    let active = true
    setSlots(null); setSlotsFailed(false); setTime(null)
    void supabase.rpc('table_slots', { _business_id: businessId, _local_date: day }).then(({ data, error }) => {
      if (!active) return
      if (error) { setSlotsFailed(true); setSlots([]) } else setSlots((data ?? []) as Slot[])
    })
    return () => { active = false }
  }, [open, day, businessId])

  if (!settings) return null
  const K = KINDS[kindOf(settings.kind)]
  const maxParty = settings.max_party_size
  const days = Array.from({ length: Math.min(settings.booking_window_days + 1, 31) }, (_, i) => {
    const d = new Date(); d.setDate(d.getDate() + i); return d
  })

  const send = async () => {
    if (!time || sending) return
    setSending(true)
    const { error } = await supabase.rpc('request_table', {
      _business_id: businessId, _local_date: day, _local_time: time, _party_size: party, _note: note.trim() || null,
    })
    setSending(false)
    if (error) { haptic.error(); showAlert('Could not send your request', friendly(error.message, kindOf(settings.kind))); return }
    haptic.success()
    setOpen(false); setNote('')
    showAlert('Request sent', `${shopName} will confirm or decline soon. We will let you know, and you can see it on Home.`)
  }

  return <>
    <Pressable accessibilityRole="button" onPress={() => { haptic.tap(); setOpen(true) }}
      style={({ pressed }) => [s.cta, { backgroundColor: accent }, pressed && { opacity: 0.85 }]}>
      <Text style={[s.ctaText, { color: ink }]}>{K.book}</Text>
    </Pressable>
    <Sheet visible={open} onClose={() => setOpen(false)} sheetStyle={s.sheet}>
      <View style={s.handle} />
      <ScrollView contentContainerStyle={[s.body, { paddingBottom: 20 + insets.bottom }]} keyboardShouldPersistTaps="handled">
        <Text style={s.title}>{K.book}</Text>
        <Text style={s.sub}>{shopName} confirms every request. Nothing to pay.</Text>

        <Text style={s.label}>Day</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.row}>
          {days.map(d => {
            const key = isoDate(d); const on = key === day
            return <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => { haptic.tick(); setDay(key) }}
              style={[s.dayChip, on && s.chipOn]}>
              <Text style={[s.dayName, on && s.chipOnText]}>{d.toLocaleDateString('en-GB', { weekday: 'short' })}</Text>
              <Text style={[s.dayNum, on && s.chipOnText]}>{d.getDate()}</Text>
            </Pressable>
          })}
        </ScrollView>

        <Text style={s.label}>Time</Text>
        {slots === null ? <ActivityIndicator color={colors.primary} style={{ marginVertical: 18 }} />
          : slotsFailed ? <Text style={s.empty}>Could not load times. Check your connection and pick the day again.</Text>
          : slots.length === 0 ? <Text style={s.empty}>No times left that day. Try another day.</Text>
          : <View style={s.wrap}>
            {slots.map(slot => {
              const t = slot.slot_time.slice(0, 5); const full = slot.covers_left < party; const on = t === time
              return <Pressable key={t} disabled={full} accessibilityRole="button" accessibilityState={{ selected: on, disabled: full }}
                accessibilityLabel={`${timeLabel(t)}${full ? ', full' : ''}`}
                onPress={() => { haptic.tick(); setTime(t) }} style={[s.slot, on && s.chipOn, full && s.slotFull]}>
                <Text style={[s.slotText, on && s.chipOnText, full && s.slotFullText]}>{timeLabel(t)}</Text>
              </Pressable>
            })}
          </View>}

        <Text style={s.label}>{K.people}</Text>
        <View style={s.stepper}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Fewer ${K.people.toLowerCase()}`} disabled={party <= 1} onPress={() => { haptic.tick(); setParty(p => Math.max(1, p - 1)) }} style={[s.step, party <= 1 && { opacity: 0.4 }]}><Text style={s.stepText}>−</Text></Pressable>
          <Text style={s.party}>{party}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={`More ${K.people.toLowerCase()}`} disabled={party >= maxParty} onPress={() => { haptic.tick(); setParty(p => Math.min(maxParty, p + 1)) }} style={[s.step, party >= maxParty && { opacity: 0.4 }]}><Text style={s.stepText}>+</Text></Pressable>
          <Text style={s.hint}>Up to {maxParty} online</Text>
        </View>

        <Text style={s.label}>Note for the shop (optional)</Text>
        <TextInput value={note} onChangeText={setNote} maxLength={300} multiline placeholder="High chair, birthday, allergies…"
          placeholderTextColor={colors.muted} style={s.note} />

        <Pressable accessibilityRole="button" disabled={!time || sending} onPress={() => void send()}
          style={({ pressed }) => [s.send, (!time || sending) && { opacity: 0.5 }, pressed && { opacity: 0.85 }]}>
          <Text style={s.sendText}>{sending ? 'Sending…' : time ? `Ask for ${timeLabel(time)}, ${K.count(party)}` : 'Pick a time'}</Text>
        </Pressable>
        <Text style={s.small}>You can cancel in the app up to {settings.cancel_cutoff_hours} hours before a confirmed {K.noun}.</Text>
      </ScrollView>
    </Sheet>
  </>
}

const STATUS: Record<string, { label: string; bg: string; fg: string }> = {
  requested: { label: 'Waiting for the shop', bg: '#F2B544', fg: '#2A2410' },
  confirmed: { label: 'Confirmed', bg: '#B9E4B4', fg: '#123D12' },
  declined: { label: 'Not available', bg: '#F6C9C0', fg: '#5A1A10' },
  cancelled: { label: 'Cancelled', bg: '#E3E1D2', fg: '#1A2138' },
  seated: { label: 'Enjoyed', bg: '#DCE7E7', fg: '#1A2138' },
  no_show: { label: 'Missed', bg: '#E3E1D2', fg: '#1A2138' },
}

/** Upcoming table bookings on Home, with status and cancel. Nothing when there are none. */
export function MyTableBookings({ userId, onOpenShop }: { userId: string; onOpenShop?: (businessId: string) => void }) {
  const [items, setItems] = useState<MyTableBooking[]>([])
  const [cancelling, setCancelling] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('my_table_bookings')
    if (error) return
    const rows = ((data ?? []) as MyTableBooking[]).filter(b => b.status === 'requested' || b.status === 'confirmed' || new Date(b.starts_at).getTime() > Date.now())
    // The kind lives on the shop's settings row. If it cannot be read, show tables as before.
    const ids = [...new Set(rows.map(b => b.business_id))]
    const kinds = new Map<string, Kind>()
    if (ids.length) {
      const { data: ks } = await supabase.from('table_settings').select('business_id,kind').in('business_id', ids)
      for (const k of (ks ?? []) as { business_id: string; kind: string }[]) kinds.set(k.business_id, kindOf(k.kind))
    }
    setItems(rows.map(b => ({ ...b, kind: kinds.get(b.business_id) ?? 'table' })))
  }, [])
  useEffect(() => { void load() }, [load, userId])

  const cancel = (b: MyTableBooking) => showAlert(`Cancel this ${KINDS[kindOf(b.kind)].noun}?`, `${b.business_name}, ${whenLabel(b.starts_at)}, ${KINDS[kindOf(b.kind)].count(b.party_size)}.`, [
    { text: 'Keep it', style: 'cancel' },
    { text: `Cancel ${KINDS[kindOf(b.kind)].noun}`, style: 'destructive', onPress: () => void (async () => {
      setCancelling(b.id)
      const { error } = await supabase.rpc('cancel_table_booking', { _booking_id: b.id })
      setCancelling(null)
      if (error) { haptic.error(); showAlert('Could not cancel', friendly(error.message, kindOf(b.kind))); return }
      haptic.success(); void load()
    })() },
  ])

  if (!items.length) return null
  const kinds = new Set(items.map(b => kindOf(b.kind)))
  const heading = kinds.size === 1 ? KINDS[[...kinds][0]].heading : 'Your bookings'
  return <View style={s.list}>
    <Text accessibilityRole="header" style={s.listTitle}>{heading}</Text>
    {items.map(b => {
      const st = STATUS[b.status] ?? STATUS.cancelled
      const live = b.status === 'requested' || b.status === 'confirmed'
      return <Pressable key={b.id} accessibilityRole="button" onPress={() => onOpenShop?.(b.business_id)} style={[s.card, { backgroundColor: schemeColor(st.bg) }]}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={[s.cardShop, { color: schemeColor(st.fg, 'fg') }]} numberOfLines={1}>{b.business_name}</Text>
          <Text style={[s.cardWhen, { color: schemeColor(st.fg, 'fg') }]}>{whenLabel(b.starts_at)} · {KINDS[kindOf(b.kind)].count(b.party_size)}</Text>
          <Text style={[s.cardStatus, { color: schemeColor(st.fg, 'fg') }]}>{st.label}</Text>
        </View>
        {live ? <Pressable accessibilityRole="button" accessibilityLabel={`Cancel ${KINDS[kindOf(b.kind)].noun} at ${b.business_name}`} disabled={cancelling === b.id} hitSlop={8}
          onPress={() => cancel(b)} style={s.cancel}>
          <Text style={s.cancelText}>{cancelling === b.id ? '…' : 'Cancel'}</Text>
        </Pressable> : null}
      </Pressable>
    })}
  </View>
}

const s = themed(() => StyleSheet.create({
  cta: { marginTop: 16, borderRadius: 999, paddingVertical: 15, alignItems: 'center' },
  ctaText: { fontFamily: fonts.nativeDisplay, fontSize: 16 },
  sheet: { backgroundColor: colors.background, borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: '88%' },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: schemeColor('#D2CCC2', 'border'), marginTop: 10, marginBottom: 4 },
  body: { padding: 20, paddingTop: 8, gap: 10, paddingBottom: 20 },
  title: { fontFamily: fonts.nativeDisplay, fontSize: 24, color: colors.foreground },
  sub: { color: colors.muted, fontSize: 14 },
  label: { marginTop: 10, fontFamily: fonts.nativeDisplaySemibold, fontSize: 14, color: colors.foreground },
  row: { gap: 8, paddingVertical: 2 },
  dayChip: { width: 56, paddingVertical: 10, borderRadius: 16, alignItems: 'center', backgroundColor: colors.sage },
  dayName: { fontSize: 12, color: colors.sageInk },
  dayNum: { fontFamily: fonts.nativeDisplay, fontSize: 18, color: colors.sageInk },
  chipOn: { backgroundColor: colors.primary },
  chipOnText: { color: colors.onPrimary },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  slot: { minWidth: 76, minHeight: 44, paddingHorizontal: 12, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.peach },
  slotText: { fontFamily: fonts.nativeDisplaySemibold, color: colors.peachInk },
  slotFull: { backgroundColor: colors.fill },
  slotFullText: { color: colors.muted, textDecorationLine: 'line-through' },
  empty: { color: colors.muted, paddingVertical: 10 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  step: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.amber, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontSize: 22, color: colors.amberInk, fontFamily: fonts.nativeDisplay },
  party: { fontFamily: fonts.nativeDisplay, fontSize: 22, color: colors.foreground, minWidth: 28, textAlign: 'center' },
  hint: { color: colors.muted, fontSize: 13 },
  note: { minHeight: 70, borderRadius: 14, padding: 12, backgroundColor: colors.fill, color: colors.foreground, textAlignVertical: 'top' },
  send: { marginTop: 14, backgroundColor: colors.primary, borderRadius: 999, paddingVertical: 16, alignItems: 'center' },
  sendText: { color: colors.onPrimary, fontFamily: fonts.nativeDisplay, fontSize: 16 },
  small: { color: colors.muted, fontSize: 12, textAlign: 'center' },
  list: { gap: 10, marginTop: 22 },
  listTitle: { fontFamily: fonts.nativeDisplay, fontSize: 20, color: colors.foreground },
  card: { flexDirection: 'row', alignItems: 'center', borderRadius: 20, padding: 16, gap: 12 },
  cardShop: { fontFamily: fonts.nativeDisplay, fontSize: 17 },
  cardWhen: { fontSize: 14 },
  cardStatus: { fontFamily: fonts.nativeDisplaySemibold, fontSize: 13 },
  cancel: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.7)' },
  cancelText: { fontFamily: fonts.nativeDisplaySemibold, color: '#1A2138' },
}))
