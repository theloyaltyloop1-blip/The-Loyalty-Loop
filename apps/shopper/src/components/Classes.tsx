import { useCallback, useEffect, useRef, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { colors, schemeColor, themed } from '@loyalty-loop/design-tokens'
import { WhirlSpinner } from '../../../../packages/whirl/native'
import { Whirl } from '../Whirl'
import { haptic } from '../haptics'
import { supabase } from '../supabase'
import { showAlert } from './AppAlert'
import { Sheet } from './Sheet'
import { classErrorMessage, formatClassDay, formatClassRange, formatClassTime, formatClassWhen, looksOffline, ukTimeOfDay } from '../class-time'

// Free class booking, shopper app (stage 1): a shop's upcoming classes, a
// detail sheet to book or cancel, and "My bookings". Everything goes through
// server functions (migration 20261209100000_class_booking.sql). Until that is
// applied a shop page simply shows no classes section.

const OFFLINE_HELP = 'You seem to be offline. Check your connection and try again.'
const NOT_READY = /upcoming_classes|schema cache|could not find the function/i

export type ClassItem = {
  id: string
  title: string
  description: string | null
  starts_at: string
  ends_at: string
  capacity: number
  spaces_left: number
  cancel_cutoff_hours: number
  my_booking_id: string | null
  my_status: string | null
}

type Shop = { id: string; name: string }

/** Morning sage, afternoon amber, evening peach (the app's own tile colours). */
function tileFor(iso: string) {
  const hour = Number(ukTimeOfDay(iso).slice(0, 2))
  if (hour < 12) return { bg: schemeColor('#DCEBD9', 'bg'), fg: schemeColor('#2F7A3F', 'fg') }
  if (hour < 17) return { bg: schemeColor('#FBE7BF', 'bg'), fg: schemeColor('#8A5A00', 'fg') }
  return { bg: schemeColor('#FDE2D2', 'bg'), fg: colors.primaryText }
}

const cancelClosed = (startIso: string, cutoffHours: number) => new Date(startIso).getTime() - cutoffHours * 3600_000 <= Date.now()
const cutoffWords = (h: number) => (h === 0 ? 'until the class starts' : `up to ${h} ${h === 1 ? 'hour' : 'hours'} before`)

/** The "Classes" block on a shop page. Shows nothing for a shop with no upcoming classes. */
export function ClassesSection({ business, isMember, joinShop, onOpenBookings }: { business: Shop; isMember: boolean; joinShop: () => Promise<void>; onOpenBookings: () => void }) {
  const [items, setItems] = useState<ClassItem[] | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [hidden, setHidden] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const [all, setAll] = useState(false)
  const request = useRef(0)

  const load = useCallback(async () => {
    const mine = ++request.current
    setFailed(null)
    const { data, error } = await supabase.rpc('upcoming_classes', { _business_id: business.id, _limit: 30 })
    if (mine !== request.current) return
    if (error) {
      if (NOT_READY.test(error.message)) { setHidden(true); return }
      setFailed(looksOffline(error) ? OFFLINE_HELP : 'We couldn’t load the classes.')
      return
    }
    setItems((data ?? []) as ClassItem[])
  }, [business.id])

  useEffect(() => { setItems(null); setHidden(false); setAll(false); void load() }, [load])

  if (hidden) return null
  if (items && items.length === 0 && !failed) return null
  const shown = items ? (all ? items : items.slice(0, 4)) : []
  const current = items?.find((c) => c.id === open) ?? null

  return (
    <View style={styles.section}>
      <View style={styles.headRow}>
        <Text style={styles.sectionTitle}>Classes</Text>
        <Pressable accessibilityRole="button" onPress={onOpenBookings} hitSlop={10}><Text style={styles.link}>My bookings</Text></Pressable>
      </View>
      {failed ? (
        <View style={styles.errorBox}>
          <Text style={styles.muted}>{failed}</Text>
          <Pressable accessibilityRole="button" onPress={() => void load()} style={styles.retry}><Text style={styles.retryText}>Try again</Text></Pressable>
        </View>
      ) : items === null ? (
        <View style={{ gap: 10 }}>{[0, 1].map((i) => <View key={i} style={[styles.row, styles.skeleton]} />)}</View>
      ) : (
        <>
          {shown.map((c) => <ClassRow key={c.id} item={c} onPress={() => setOpen(c.id)} />)}
          {items.length > 4 && !all ? (
            <Pressable accessibilityRole="button" onPress={() => setAll(true)} style={styles.more}><Text style={styles.link}>Show all {items.length} classes</Text></Pressable>
          ) : null}
        </>
      )}
      <ClassSheet
        item={current}
        shop={business}
        isMember={isMember}
        joinShop={joinShop}
        onClose={() => setOpen(null)}
        onChanged={load}
      />
    </View>
  )
}

function ClassRow({ item, onPress }: { item: ClassItem; onPress: () => void }) {
  const tile = tileFor(item.starts_at)
  const booked = item.my_status === 'booked'
  const full = item.spaces_left === 0
  const status = booked ? 'Booked' : full ? 'Full' : item.spaces_left <= 3 ? `${item.spaces_left} left` : `${item.spaces_left} places`
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.title}, ${formatClassWhen(item.starts_at)}, ${booked ? 'you are booked' : full ? 'full' : `${item.spaces_left} places left`}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, { backgroundColor: tile.bg }, pressed && { opacity: 0.85 }]}
    >
      <View style={styles.when}>
        <Text style={[styles.whenDay, { color: tile.fg }]}>{formatClassDay(item.starts_at)}</Text>
        <Text style={styles.whenTime}>{formatClassTime(item.starts_at)}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle} numberOfLines={2}>{item.title}</Text>
        <Text style={styles.muted}>{formatClassRange(item.starts_at, item.ends_at)}</Text>
      </View>
      <View style={[styles.badge, booked && styles.badgeBooked, full && !booked && styles.badgeFull]}>
        <Text style={[styles.badgeText, booked && { color: schemeColor('#fff', 'fg') }]}>{status}</Text>
      </View>
    </Pressable>
  )
}

function ClassSheet({ item, shop, isMember, joinShop, onClose, onChanged }: { item: ClassItem | null; shop: Shop; isMember: boolean; joinShop: () => Promise<void>; onClose: () => void; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const shown = useRef<ClassItem | null>(null)
  if (item) shown.current = item // keep the content while the sheet slides away
  const c = item ?? shown.current
  if (!c) return <Sheet visible={false} onClose={onClose}><View /></Sheet>
  const booked = c.my_status === 'booked'
  const full = c.spaces_left === 0 && !booked
  const closed = booked && cancelClosed(c.starts_at, c.cancel_cutoff_hours)
  const tile = tileFor(c.starts_at)

  async function book() {
    if (busy) return
    setBusy(true)
    try {
      if (!isMember) await joinShop()
      const { error } = await supabase.rpc('book_class', { _class_id: c!.id })
      if (error) throw error
      haptic.success()
      await onChanged()
      showAlert('You’re booked', `${c!.title}, ${formatClassWhen(c!.starts_at)}. We’ll remind you a few hours before, and you can cancel from My bookings.`)
    } catch (e) {
      haptic.error()
      const message = (e as { message?: string })?.message
      showAlert('Couldn’t book', looksOffline(e as { message?: string }) ? OFFLINE_HELP : classErrorMessage(message, 'Nothing was booked. Check your connection and try again.'))
      void onChanged() // the class may have filled up meanwhile
    } finally {
      setBusy(false)
    }
  }

  function askCancel() {
    showAlert('Cancel your place?', `${c!.title}, ${formatClassWhen(c!.starts_at)}. Someone else can take it.`, [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Cancel booking',
        style: 'destructive',
        onPress: async () => {
          if (busy || !c!.my_booking_id) return
          setBusy(true)
          const { error } = await supabase.rpc('cancel_booking', { _booking_id: c!.my_booking_id })
          setBusy(false)
          if (error) {
            haptic.error()
            return showAlert('Couldn’t cancel', looksOffline(error) ? OFFLINE_HELP : classErrorMessage(error.message, 'Nothing was changed. Check your connection and try again.'))
          }
          haptic.warning()
          await onChanged()
          onClose()
        },
      },
    ])
  }

  return (
    <Sheet visible={item !== null} onClose={onClose} dragArea="handle" sheetStyle={styles.sheet}>
      <View style={styles.sheetHandle} />
      <View style={[styles.head, { backgroundColor: tile.bg }]}>
        <Text style={[styles.whenDay, { color: tile.fg }]}>{formatClassWhen(c.starts_at)} · {formatClassTime(c.ends_at)}</Text>
        <Text style={styles.sheetTitle}>{c.title}</Text>
        <Text style={styles.muted}>{shop.name}</Text>
      </View>
      {c.description ? <Text style={styles.description}>{c.description}</Text> : null}
      <Text style={styles.spaces}>
        {booked ? 'You have a place in this class.' : full ? 'This class is full.' : `${c.spaces_left} of ${c.capacity} ${c.spaces_left === 1 ? 'place' : 'places'} left`}
      </Text>
      <Text style={styles.muted}>Free to book. You can cancel {cutoffWords(c.cancel_cutoff_hours)}.</Text>
      {!isMember && !booked && !full ? <Text style={[styles.muted, { marginTop: 8 }]}>Booking adds {shop.name} to your cards, so you earn a stamp when you attend.</Text> : null}

      {booked ? (
        closed ? (
          <Text style={[styles.muted, { marginTop: 14 }]}>It’s too late to cancel online. Please contact the shop if you can’t come.</Text>
        ) : (
          <Pressable accessibilityRole="button" disabled={busy} onPress={askCancel} style={[styles.button, styles.buttonGhost, busy && { opacity: 0.6 }]}>
            {busy ? <WhirlSpinner size={20} /> : <Text style={[styles.buttonText, { color: schemeColor('#b54439', 'fg') }]}>Cancel my booking</Text>}
          </Pressable>
        )
      ) : (
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: full || busy }} disabled={full || busy} onPress={() => void book()} style={[styles.button, (full || busy) && { opacity: full ? 0.45 : 0.7 }]}>
          {busy ? <WhirlSpinner size={20} color={schemeColor('#fff', 'fg')} /> : <Text style={[styles.buttonText, { color: schemeColor('#fff', 'fg') }]}>{full ? 'Full' : isMember ? 'Book a place' : 'Join and book'}</Text>}
        </Pressable>
      )}
    </Sheet>
  )
}

type BookingRow = {
  id: string
  status: 'booked' | 'cancelled' | 'attended' | 'no_show'
  cancelled_by: 'shopper' | 'shop' | null
  shop_classes: { id: string; title: string; starts_at: string; ends_at: string; cancel_cutoff_hours: number; cancelled_at: string | null; businesses: { name: string } | null } | null
}

/** Every booking of the signed-in shopper: upcoming first, with cancel; then earlier ones. */
export function MyBookingsSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [rows, setRows] = useState<BookingRow[] | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const request = useRef(0)

  const load = useCallback(async () => {
    const mine = ++request.current
    setFailed(null)
    const { data, error } = await supabase
      .from('class_bookings')
      .select('id,status,cancelled_by,shop_classes(id,title,starts_at,ends_at,cancel_cutoff_hours,cancelled_at,businesses(name))')
      .order('booked_at', { ascending: false })
      .limit(80)
    if (mine !== request.current) return
    if (error) {
      if (/class_bookings|schema cache/i.test(error.message)) { setRows([]); return }
      setFailed(looksOffline(error) ? OFFLINE_HELP : 'We couldn’t load your bookings.')
      return
    }
    setRows((data ?? []) as unknown as BookingRow[])
  }, [])

  useEffect(() => { if (visible) { setRows(null); void load() } }, [visible, load])

  const now = Date.now()
  const upcoming = (rows ?? []).filter((r) => r.status === 'booked' && r.shop_classes && new Date(r.shop_classes.starts_at).getTime() > now)
    .sort((a, b) => a.shop_classes!.starts_at.localeCompare(b.shop_classes!.starts_at))
  const earlier = (rows ?? []).filter((r) => r.shop_classes && !upcoming.includes(r))
    .sort((a, b) => b.shop_classes!.starts_at.localeCompare(a.shop_classes!.starts_at)).slice(0, 20)

  function askCancel(r: BookingRow) {
    const c = r.shop_classes!
    showAlert('Cancel your place?', `${c.title}, ${formatClassWhen(c.starts_at)}. Someone else can take it.`, [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Cancel booking',
        style: 'destructive',
        onPress: async () => {
          if (busyId) return
          setBusyId(r.id)
          const { error } = await supabase.rpc('cancel_booking', { _booking_id: r.id })
          setBusyId(null)
          if (error) {
            haptic.error()
            return showAlert('Couldn’t cancel', looksOffline(error) ? OFFLINE_HELP : classErrorMessage(error.message, 'Nothing was changed. Check your connection and try again.'))
          }
          haptic.warning()
          void load()
        },
      },
    ])
  }

  const word = (r: BookingRow) =>
    r.status === 'attended' ? 'You came' : r.status === 'no_show' ? 'Missed' : r.status === 'cancelled' ? (r.cancelled_by === 'shop' ? 'Cancelled by the shop' : 'You cancelled') : 'Done'

  return (
    <Sheet visible={visible} onClose={onClose} dragArea="handle" sheetStyle={styles.sheet}>
      <View style={styles.sheetHandle} />
      <Text style={styles.sheetTitle}>My bookings</Text>
      <ScrollView style={{ maxHeight: 520 }} showsVerticalScrollIndicator={false}>
        {failed ? (
          <View style={styles.errorBox}>
            <Text style={styles.muted}>{failed}</Text>
            <Pressable accessibilityRole="button" onPress={() => void load()} style={styles.retry}><Text style={styles.retryText}>Try again</Text></Pressable>
          </View>
        ) : rows === null ? (
          <View style={{ gap: 10, marginTop: 12 }}>{[0, 1, 2].map((i) => <View key={i} style={[styles.row, styles.skeleton]} />)}</View>
        ) : upcoming.length === 0 && earlier.length === 0 ? (
          <View style={{ paddingVertical: 28 }}>
            <View style={{ alignItems: 'center' }}>
              <Whirl pose="sleepy" size={96} />
              <Text style={[styles.sheetTitle, { textAlign: 'center', marginTop: 10 }]}>No bookings yet</Text>
              <Text style={[styles.muted, { textAlign: 'center', marginTop: 6 }]}>When a shop you follow has classes, you’ll find them on their page. Book a place and it shows up here.</Text>
            </View>
          </View>
        ) : (
          <>
            {upcoming.length ? <Text style={styles.groupTitle}>Coming up</Text> : null}
            {upcoming.map((r) => {
              const c = r.shop_classes!
              const tile = tileFor(c.starts_at)
              const closed = cancelClosed(c.starts_at, c.cancel_cutoff_hours)
              return (
                <View key={r.id} style={[styles.row, { backgroundColor: tile.bg }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.whenDay, { color: tile.fg }]}>{formatClassWhen(c.starts_at)}</Text>
                    <Text style={styles.rowTitle} numberOfLines={2}>{c.title}</Text>
                    <Text style={styles.muted}>{c.businesses?.name ?? ''}</Text>
                  </View>
                  {closed ? (
                    <Text style={[styles.muted, { maxWidth: 96, textAlign: 'right' }]}>Cancelling has closed</Text>
                  ) : (
                    <Pressable accessibilityRole="button" accessibilityLabel={`Cancel ${c.title}`} disabled={busyId === r.id} onPress={() => askCancel(r)} style={[styles.badge, styles.cancelBadge]}>
                      {busyId === r.id ? <WhirlSpinner size={16} /> : <Text style={[styles.badgeText, { color: schemeColor('#b54439', 'fg') }]}>Cancel</Text>}
                    </Pressable>
                  )}
                </View>
              )
            })}
            {earlier.length ? <Text style={styles.groupTitle}>Earlier</Text> : null}
            {earlier.map((r) => (
              <View key={r.id} style={[styles.row, styles.rowPlain]}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle} numberOfLines={1}>{r.shop_classes!.title}</Text>
                  <Text style={styles.muted}>{r.shop_classes!.businesses?.name ?? ''} · {formatClassWhen(r.shop_classes!.starts_at)}</Text>
                </View>
                <Text style={styles.muted}>{word(r)}</Text>
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </Sheet>
  )
}

const styles = themed(() => StyleSheet.create({
  section: { marginTop: 28 },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  sectionTitle: { fontSize: 17, fontWeight: '800', color: colors.foreground },
  link: { fontSize: 14, fontWeight: '700', color: colors.primary },
  muted: { fontSize: 13, lineHeight: 18, color: schemeColor('#6F6B64', 'fg') },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 20, marginBottom: 10 },
  rowPlain: { backgroundColor: schemeColor('#EFEBE3', 'bg') },
  skeleton: { height: 72, backgroundColor: schemeColor('#EFEBE3', 'bg') },
  when: { minWidth: 64 },
  whenDay: { fontSize: 12, fontWeight: '800' },
  whenTime: { fontSize: 20, fontWeight: '900', color: colors.foreground },
  rowTitle: { fontSize: 16, fontWeight: '800', color: colors.foreground },
  badge: { minHeight: 36, paddingHorizontal: 12, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: schemeColor('#FCFCFA', 'bg') },
  badgeBooked: { backgroundColor: schemeColor('#2F7A3F', 'bg') },
  badgeFull: { backgroundColor: schemeColor('#f8dcd8', 'bg') },
  cancelBadge: { minHeight: 44, minWidth: 72 },
  badgeText: { fontSize: 13, fontWeight: '800', color: colors.foreground },
  more: { alignItems: 'center', paddingVertical: 10, minHeight: 44, justifyContent: 'center' },
  errorBox: { padding: 14, borderRadius: 16, backgroundColor: schemeColor('#EFEBE3', 'bg'), gap: 10 },
  retry: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 999, backgroundColor: colors.primary },
  retryText: { color: schemeColor('#fff', 'fg'), fontWeight: '800' },
  sheet: { backgroundColor: colors.background, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 24, paddingTop: 12, paddingBottom: 28, maxHeight: '90%' },
  sheetHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: schemeColor('rgba(0,0,0,0.15)', 'bg'), alignSelf: 'center', marginBottom: 16 },
  sheetTitle: { fontSize: 22, fontWeight: '900', color: colors.foreground },
  head: { padding: 16, borderRadius: 20, gap: 4, marginBottom: 14 },
  description: { fontSize: 15, lineHeight: 21, color: colors.foreground, marginBottom: 12 },
  spaces: { fontSize: 16, fontWeight: '800', color: colors.foreground, marginBottom: 4 },
  button: { minHeight: 52, borderRadius: 999, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: 18 },
  buttonGhost: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: schemeColor('#b54439', 'border') },
  buttonText: { fontSize: 16, fontWeight: '800' },
  groupTitle: { fontSize: 14, fontWeight: '800', color: colors.foreground, marginTop: 16, marginBottom: 10 },
}))
