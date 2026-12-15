// Shopper app: Quiet-hour offers. The "Offers now" row on Home, offer cards on a
// shop page, one claim sheet (claim, then code + QR, or give the place back) and
// "My offers" on the Rewards tab. Database:
// supabase/migrations/20261215130000_quiet_hour_offers.sql
// Every read fails quietly to "nothing to show", so older databases (before
// the migration) and a bad connection never break the screens around them.
import { useCallback, useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import QRCode from 'react-native-qrcode-svg'
import { colors, schemeColor, themed } from '@loyalty-loop/design-tokens'
import { Sheet } from './Sheet'
import { showAlert } from './AppAlert'
import { supabase } from '../supabase'
import { formatMiles, milesBetween, type Coords } from '../distance'
import { dealLabel, encodeOfferQr, hoursLabel, offerErrorMessage, whenLabel, type OfferDealType } from '../offers'

export interface LiveOffer {
  id: string
  business_id: string
  title: string
  deal_type: OfferDealType
  deal_value: number | null
  item_text: string | null
  days: number[]
  start_time: string
  end_time: string
  valid_until: string | null
  places_per_day: number
  runs_today: boolean
  places_left: number
  my_claim_id: string | null
  my_code: string | null
  my_status: 'claimed' | 'used' | 'expired' | null
}

interface MyClaim {
  id: string
  offer_id: string
  business_id: string
  shop_name: string
  title: string
  deal_type: OfferDealType
  deal_value: number | null
  item_text: string | null
  start_time: string
  end_time: string
  claim_date: string
  code: string
  status: 'claimed' | 'used' | 'expired'
}

type OfferShop = { id: string; name: string; lat?: number | null; lng?: number | null }

// Card colours, in turn: the app's warm tile colours.
const TINTS = themed(() => [
  { bg: schemeColor('#FBE7BF', 'bg'), fg: schemeColor('#8A5A00', 'fg') },
  { bg: schemeColor('#FDE2D2', 'bg'), fg: schemeColor('#C4531F', 'fg') },
  { bg: schemeColor('#DCEBD9', 'bg'), fg: schemeColor('#2F7A3F', 'fg') },
  { bg: schemeColor('#DBE7FF', 'bg'), fg: schemeColor('#2B3A67', 'fg') },
])

/** Live offers, all shops or one. Refreshes when `reloadKey` changes. */
export function useLiveOffers(businessId: string | null, reloadKey = 0) {
  const [offers, setOffers] = useState<LiveOffer[]>([])
  const reload = useCallback(async () => {
    const { data, error } = await supabase.rpc('live_offers', businessId ? { _business_id: businessId } : {})
    setOffers(error ? [] : ((data || []) as LiveOffer[]))
  }, [businessId])
  useEffect(() => { void reload() }, [reload, reloadKey])
  return { offers, reload }
}

function timeLine(o: LiveOffer): string {
  if (o.runs_today) return `${hoursLabel(o.start_time, o.end_time)} today`
  return whenLabel(o)
}

function placesLine(o: LiveOffer): string {
  if (o.my_status === 'claimed') return 'Your place is saved'
  if (o.my_status === 'used') return 'Used today'
  if (!o.runs_today) return `${o.places_per_day} places a day`
  if (o.places_left <= 0) return 'Full today'
  return `${o.places_left} place${o.places_left === 1 ? '' : 's'} left`
}

function OfferCard({ offer, shopName, miles, index, onPress, wide = false }: {
  offer: LiveOffer; shopName?: string; miles?: number | null; index: number; onPress: () => void; wide?: boolean
}) {
  const tint = TINTS[index % TINTS.length]
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${dealLabel(offer)}${shopName ? ` at ${shopName}` : ''}, ${timeLine(offer)}, ${placesLine(offer)}`}
      onPress={onPress}
      style={({ pressed }) => [s.card, wide ? s.cardWide : s.cardRail, { backgroundColor: tint.bg }, pressed && s.pressed]}
    >
      {shopName ? <Text style={s.cardShop} numberOfLines={1}>{shopName}{miles != null ? ` · ${formatMiles(miles)}` : ''}</Text> : null}
      <Text style={[s.cardDeal, { color: tint.fg }]} numberOfLines={2}>{dealLabel(offer)}</Text>
      <Text style={s.cardTitle} numberOfLines={1}>{offer.title}</Text>
      <Text style={s.cardWhen} numberOfLines={1}>{timeLine(offer)}</Text>
      <View style={[s.cardPill, offer.my_status === 'claimed' && s.cardPillMine]}>
        <Text style={[s.cardPillText, offer.my_status === 'claimed' && s.cardPillTextMine]}>{placesLine(offer)}</Text>
      </View>
    </Pressable>
  )
}

/** Home: "Offers now", nearest first. Shows nothing when there are no offers. */
export function OffersNowRow({ shops, location, onOpenShop }: {
  shops: OfferShop[]; location: Coords | null; onOpenShop: (businessId: string) => void
}) {
  const [reloadKey, setReloadKey] = useState(0)
  const { offers } = useLiveOffers(null, reloadKey)
  const [open, setOpen] = useState<LiveOffer | null>(null)
  const ranked = offers
    .map(offer => {
      const shop = shops.find(x => x.id === offer.business_id)
      const at = shop && typeof shop.lat === 'number' && typeof shop.lng === 'number' && !(shop.lat === 0 && shop.lng === 0)
        ? { lat: shop.lat, lng: shop.lng } : null
      return { offer, shop, miles: location && at ? milesBetween(location, at) : null }
    })
    .filter(r => r.shop && r.offer.my_status !== 'used' && (r.miles === null || r.miles <= 15))
    .sort((a, b) => {
      if (a.offer.runs_today !== b.offer.runs_today) return a.offer.runs_today ? -1 : 1
      if (a.miles === null && b.miles === null) return 0
      if (a.miles === null) return 1
      if (b.miles === null) return -1
      return a.miles - b.miles
    })
    .slice(0, 12)
  if (!ranked.length) return null
  return (
    <View style={s.section}>
      <View style={s.headingRow}>
        <Text accessibilityRole="header" style={s.heading}>Offers now</Text>
        <Text style={s.headingNote}>Quiet-hour deals</Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.rail}>
        {ranked.map(({ offer, shop, miles }, i) => (
          <OfferCard key={offer.id} offer={offer} shopName={shop?.name} miles={miles} index={i} onPress={() => setOpen(offer)} />
        ))}
      </ScrollView>
      <OfferSheet
        offer={open}
        shopName={open ? shops.find(x => x.id === open.business_id)?.name : undefined}
        onClose={() => setOpen(null)}
        onChanged={() => setReloadKey(k => k + 1)}
        onOpenShop={open ? () => { const id = open.business_id; setOpen(null); onOpenShop(id) } : undefined}
      />
    </View>
  )
}

/** Shop page: this shop's offers. Shows nothing when it has none. */
export function ShopOffers({ businessId, shopName }: { businessId: string; shopName: string }) {
  const [reloadKey, setReloadKey] = useState(0)
  const { offers } = useLiveOffers(businessId, reloadKey)
  const [open, setOpen] = useState<LiveOffer | null>(null)
  if (!offers.length) return null
  return (
    <View style={s.shopSection}>
      <Text accessibilityRole="header" style={s.heading}>Quiet-hour offers</Text>
      {offers.map((offer, i) => (
        <OfferCard key={offer.id} offer={offer} index={i} wide onPress={() => setOpen(offer)} />
      ))}
      <OfferSheet offer={open} shopName={shopName} onClose={() => setOpen(null)} onChanged={() => setReloadKey(k => k + 1)} />
    </View>
  )
}

/** The one sheet: claim a place, then show the code and QR, or give the place back. */
function OfferSheet({ offer, shopName, onClose, onChanged, onOpenShop }: {
  offer: LiveOffer | null; shopName?: string; onClose: () => void; onChanged: () => void; onOpenShop?: () => void
}) {
  const [shown, setShown] = useState<LiveOffer | null>(offer)
  const [claim, setClaim] = useState<{ id: string; code: string; status: string } | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!offer) return
    setShown(offer)
    setClaim(offer.my_claim_id && offer.my_code ? { id: offer.my_claim_id, code: offer.my_code, status: offer.my_status ?? 'claimed' } : null)
  }, [offer])

  async function claimPlace() {
    if (!shown || busy) return
    setBusy(true)
    const { data, error } = await supabase.rpc('claim_offer', { _offer_id: shown.id })
    setBusy(false)
    if (error) return showAlert('Could not claim a place', offerErrorMessage(error.message))
    const r = data as { claim_id: string; code: string; status: string }
    setClaim({ id: r.claim_id, code: r.code, status: r.status })
    onChanged()
  }

  function giveBack() {
    if (!claim) return
    showAlert('Give your place back?', 'Someone else can claim it. You can claim again later today if places are left.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Give it back',
        style: 'destructive',
        onPress: async () => {
          setBusy(true)
          const { error } = await supabase.rpc('cancel_offer_claim', { _claim_id: claim.id })
          setBusy(false)
          if (error) return showAlert('Could not give it back', offerErrorMessage(error.message))
          setClaim(null)
          onChanged()
          onClose()
        },
      },
    ])
  }

  const o = shown
  const canClaim = !!o && o.runs_today && o.places_left > 0
  return (
    <Sheet visible={!!offer} onClose={onClose} sheetStyle={s.sheet}>
      <SafeAreaView edges={['bottom']}>
        <View style={s.handle} />
        {o ? (
          <View style={s.sheetBody}>
            {shopName ? <Text style={s.sheetShop}>{shopName}</Text> : null}
            <Text style={s.sheetDeal}>{dealLabel(o)}</Text>
            <Text style={s.sheetTitle}>{o.title}</Text>
            <Text style={s.sheetWhen}>{whenLabel(o)}{o.valid_until ? ` · until ${o.valid_until}` : ''}</Text>

            {claim && claim.status === 'claimed' ? (
              <>
                <View style={s.qrBox}>
                  <QRCode value={encodeOfferQr(claim.code)} size={170} />
                </View>
                <Text style={s.code} selectable>{claim.code}</Text>
                <Text style={s.help}>Show this at the till between {hoursLabel(o.start_time, o.end_time)} today. The shop gives you the discount and you get a stamp.</Text>
                <Pressable accessibilityRole="button" disabled={busy} onPress={giveBack} style={({ pressed }) => [s.secondary, pressed && s.pressed]}>
                  <Text style={s.secondaryText}>Give my place back</Text>
                </Pressable>
              </>
            ) : claim && claim.status === 'used' ? (
              <Text style={s.help}>You used this offer today. Thanks for visiting!</Text>
            ) : (
              <>
                <Text style={s.help}>
                  {canClaim
                    ? `${o.places_left} place${o.places_left === 1 ? '' : 's'} left today. Claiming is free: you get a code to show at the till.`
                    : o.runs_today ? 'All of today\'s places have gone. Try again another day.' : `On ${whenLabel(o)}. Come back then to claim a place.`}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !canClaim || busy }}
                  disabled={!canClaim || busy}
                  onPress={() => void claimPlace()}
                  style={({ pressed }) => [s.primary, (!canClaim || busy) && s.disabled, pressed && s.pressed]}
                >
                  <Text style={s.primaryText}>{busy ? 'Claiming…' : 'Claim my place'}</Text>
                </Pressable>
              </>
            )}
            {onOpenShop ? (
              <Pressable accessibilityRole="button" onPress={onOpenShop} style={({ pressed }) => [s.link, pressed && s.pressed]}>
                <Text style={s.linkText}>See the shop</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </SafeAreaView>
    </Sheet>
  )
}

/** Rewards tab: today's claimed offers with their code, newest first. */
export function MyOffers({ reloadKey = 0 }: { reloadKey?: number }) {
  const [claims, setClaims] = useState<MyClaim[]>([])
  const [open, setOpen] = useState<LiveOffer | null>(null)
  const [openShop, setOpenShop] = useState<string | undefined>()
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let alive = true
    void (async () => {
      const { data, error } = await supabase.rpc('my_offer_claims')
      if (alive) setClaims(error ? [] : ((data || []) as MyClaim[]).filter(c => c.status === 'claimed'))
    })()
    return () => { alive = false }
  }, [reloadKey, tick])
  if (!claims.length) return null
  return (
    <View style={s.mySection}>
      <Text accessibilityRole="header" style={s.heading}>My offers</Text>
      {claims.map((c, i) => {
        const tint = TINTS[i % TINTS.length]
        return (
          <Pressable
            key={c.id}
            accessibilityRole="button"
            accessibilityLabel={`${dealLabel(c)} at ${c.shop_name}, code ${c.code}`}
            onPress={() => {
              setOpenShop(c.shop_name)
              setOpen({
                id: c.offer_id, business_id: c.business_id, title: c.title, deal_type: c.deal_type, deal_value: c.deal_value,
                item_text: c.item_text, days: [], start_time: c.start_time, end_time: c.end_time, valid_until: null,
                places_per_day: 0, runs_today: true, places_left: 0, my_claim_id: c.id, my_code: c.code, my_status: c.status,
              })
            }}
            style={({ pressed }) => [s.myRow, { backgroundColor: tint.bg }, pressed && s.pressed]}
          >
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.cardShop} numberOfLines={1}>{c.shop_name}</Text>
              <Text style={[s.myDeal, { color: tint.fg }]} numberOfLines={1}>{dealLabel(c)}</Text>
              <Text style={s.cardWhen}>{hoursLabel(c.start_time, c.end_time)} today</Text>
            </View>
            <Text style={s.myCode}>{c.code}</Text>
          </Pressable>
        )
      })}
      <OfferSheet offer={open} shopName={openShop} onClose={() => setOpen(null)} onChanged={() => setTick(t => t + 1)} />
    </View>
  )
}

const s = themed(() => StyleSheet.create({
  section: { marginTop: 4, marginBottom: 20 },
  shopSection: { marginTop: 16, gap: 10 },
  mySection: { marginBottom: 18, gap: 10 },
  headingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 40, marginBottom: 8 },
  heading: { fontSize: 17, fontWeight: '600', letterSpacing: -0.2, color: colors.ink },
  headingNote: { fontSize: 13, color: colors.muted },
  rail: { gap: 10, paddingRight: 16 },
  card: { borderRadius: 22, padding: 16, gap: 3 },
  cardRail: { width: 200 },
  cardWide: {},
  cardShop: { fontSize: 13, fontWeight: '600', color: schemeColor('#1A2138', 'fg') },
  cardDeal: { fontSize: 26, fontWeight: '800', letterSpacing: -0.6, marginTop: 2 },
  cardTitle: { fontSize: 14, fontWeight: '600', color: schemeColor('#1A2138', 'fg') },
  cardWhen: { fontSize: 13, color: schemeColor('#3A3F4E', 'fg') },
  cardPill: { alignSelf: 'flex-start', marginTop: 8, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: 'rgba(255,255,255,0.7)' },
  cardPillMine: { backgroundColor: schemeColor('#1A2138', 'bg') },
  cardPillText: { fontSize: 12, fontWeight: '700', color: schemeColor('#1A2138', 'fg') },
  cardPillTextMine: { color: schemeColor('#FFFFFF', 'fg') },
  sheet: { backgroundColor: colors.background, borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: schemeColor('#D2CCC2', 'border'), marginTop: 10, marginBottom: 8 },
  sheetBody: { paddingHorizontal: 22, paddingBottom: 18, alignItems: 'center' },
  sheetShop: { fontSize: 14, fontWeight: '600', color: colors.muted },
  sheetDeal: { fontSize: 40, fontWeight: '800', letterSpacing: -1, color: colors.ink, textAlign: 'center', marginTop: 4 },
  sheetTitle: { fontSize: 17, fontWeight: '600', color: colors.ink, textAlign: 'center' },
  sheetWhen: { fontSize: 14, color: colors.muted, marginTop: 4, textAlign: 'center' },
  qrBox: { marginTop: 18, padding: 14, borderRadius: 20, backgroundColor: '#FFFFFF' },
  code: { marginTop: 12, fontSize: 28, fontWeight: '800', letterSpacing: 4, color: colors.ink },
  help: { marginTop: 14, fontSize: 14, lineHeight: 20, color: colors.muted, textAlign: 'center' },
  primary: { marginTop: 18, alignSelf: 'stretch', minHeight: 52, borderRadius: 999, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  secondary: { marginTop: 14, alignSelf: 'stretch', minHeight: 48, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth, borderColor: schemeColor('rgba(26,33,56,0.25)', 'border'), alignItems: 'center', justifyContent: 'center' },
  secondaryText: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  link: { marginTop: 8, minHeight: 44, justifyContent: 'center' },
  linkText: { color: colors.primaryText, fontSize: 15, fontWeight: '600' },
  myRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 22, padding: 16 },
  myDeal: { fontSize: 20, fontWeight: '800', letterSpacing: -0.4 },
  myCode: { fontSize: 18, fontWeight: '800', letterSpacing: 2, color: schemeColor('#1A2138', 'fg') },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.8 },
}))
