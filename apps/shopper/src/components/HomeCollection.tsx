import { shopSkin } from "../../../../packages/card-design/skin";
import { useRef, useState, type ReactNode } from 'react'
import { Image, Linking, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import Svg, { Circle, Path } from 'react-native-svg'
import { colors as c, fonts } from '../theme'
import { INK, NIGHT, PACIFIC, PAPER, SAGE, SANS_HEAVY, SANS_MEDIUM, SLATE } from './Poster'
import { homeProgress, type HomeShop, type HomeMember, type HomeTier } from '../home-progress'
import { shopMoney } from '../money'
import { ratingLabel } from '../ratings'
import { formatMiles, nearestFirst, pickFeatured, type Coords } from '../distance'
import { categoryRails, heroSlides, newestShops } from '../home-rails'
import type { LocationStatus } from '../use-user-location'
import { Tip } from './Tip'
import { markCardOrigin } from './CardGrow'
import { DesignedCardMini, hasDesign } from './DesignedCard'
import { colors, schemeColor, themed } from '@loyalty-loop/design-tokens'

// Home screen in delivery-app style: a hero carousel, then rows you swipe sideways.
const ROWS_PER_TAP = 8
const RAIL_GAP = 12

type RailShop = HomeShop & { lat?: number | null; lng?: number | null; created_at?: string | null }

function Arrow({ color = c.foreground }: { color?: string }) {
  return <Svg width={20} height={20} viewBox="0 0 24 24" fill="none"><Path d="M5 12h14m-6-6 6 6-6 6" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" /></Svg>
}

function Pin({ color = c.primary, size = 14 }: { color?: string; size?: number }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none"><Path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" /><Circle cx={12} cy={10} r={3} stroke={color} strokeWidth={2} /></Svg>
}

function LocationNote({ status, onUseLocation }: { status: LocationStatus; onUseLocation: () => void }) {
  if (status === 'ask' || status === 'unavailable') return <Pressable accessibilityRole="button" onPress={onUseLocation} style={({ pressed }) => [s.locationButton, pressed && s.pressed]}><Pin /><Text style={s.locationButtonText}>{status === 'ask' ? 'Show closest first' : 'Couldn’t find you. Try again'}</Text></Pressable>
  if (status === 'locating') return <Text accessibilityLiveRegion="polite" style={s.locationText}>Finding the closest shops{'…'}</Text>
  if (status === 'ready') return <View style={s.locationReady}><Pin /><Text style={s.locationReadyText}>Closest first</Text></View>
  if (status === 'denied') return <Pressable accessibilityRole="button" onPress={() => { void Linking.openSettings() }} style={({ pressed }) => [s.locationButton, pressed && s.pressed]}><Pin /><Text style={s.locationButtonText}>Turn on location for closest first</Text></Pressable>
  return null
}

function ShopMark({ shop }: { shop: HomeShop }) {
  const [failed, setFailed] = useState(false)
  const showLogo = !!shop.logo_url && !failed
  return <View style={[s.mark, !showLogo && shop.brand_color ? { backgroundColor: shop.brand_color } : null]}>{showLogo
    ? <Image accessibilityIgnoresInvertColors source={{ uri: shop.logo_url! }} style={StyleSheet.absoluteFill} resizeMode="contain" onError={() => setFailed(true)} />
    : <Text style={[s.markInitial, shop.brand_color ? { color: schemeColor('#fff', 'fg') } : null]}>{initialsOf(shop.name)}</Text>}</View>
}

function ShopPhoto({ shop, large = false, distance }: { shop: HomeShop; large?: boolean; distance?: string }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const url = shop.cover_url || shop.logo_url
  return <View style={[s.photo, large && s.largePhoto]}>
    {url && failedUrl !== url
      ? <Image accessibilityIgnoresInvertColors source={{ uri: url }} style={StyleSheet.absoluteFill} resizeMode={shop.cover_url ? 'cover' : 'contain'} onError={() => setFailedUrl(url)} />
      : <View style={s.photoFallback}><Text style={s.initial}>{shop.name.trim().charAt(0).toUpperCase()}</Text><Text style={s.fallbackCategory}>{shop.category || 'Local independent'}</Text></View>}
    {distance && <View style={s.distancePill}><Pin size={12} /><Text style={s.distanceText}>{distance}</Text></View>}
  </View>
}

/** Up to two initials ("Test Shop" → "TS") so different shops don't all show the same letter. */
function initialsOf(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() ?? '').join('') || '?'
}

const shopLabel = (shop: HomeShop, miles: number | null) => `Explore ${shop.name}${shop.category ? `, ${shop.category}` : ''}${miles !== null ? `, ${formatMiles(miles)} away` : ''}`

// Full-width slides you swipe between, with dots underneath, like the banners in delivery apps.
function HeroCarousel<T extends RailShop>({ slides, label, catalog, onSelect }: { slides: T[]; label: (shop: T) => string | undefined; catalog: HomeTier[]; onSelect: (shop: T) => void }) {
  const { width } = useWindowDimensions()
  const [page, setPage] = useState(0)
  const slide = width - 40
  if (!slides.length) return null
  return <View>
    <ScrollView horizontal snapToInterval={slide + RAIL_GAP} snapToAlignment="start" decelerationRate="fast" showsHorizontalScrollIndicator={false} style={s.rail} contentContainerStyle={s.railContent}
      onMomentumScrollEnd={e => setPage(Math.round(e.nativeEvent.contentOffset.x / (slide + RAIL_GAP)))}>
      {slides.map(shop => {
        const offer = homeProgress(shop, undefined, catalog, shopMoney(shop.country_code)).offer
        return <Pressable key={shop.id} accessibilityRole="button" accessibilityLabel={`Explore ${shop.name}. ${offer}`} onPress={e => { markCardOrigin(shop.id, e.currentTarget, { color: c.olive, radius: 22 }); onSelect(shop) }} style={({ pressed }) => [s.hero, { width: slide }, pressed && s.pressed]}>
          <ShopPhoto shop={shop} large distance={label(shop)} />
          <View style={s.heroCopy}>
            <Text style={s.heroName} numberOfLines={1}>{shop.name}</Text>
            <Text style={s.heroDescription} numberOfLines={2}>{shop.description || shop.category || 'Discover a local favourite'}</Text>
            <View style={s.offer}><Text style={s.offerText} numberOfLines={1}>{offer}</Text><Arrow /></View>
          </View>
        </Pressable>
      })}
    </ScrollView>
    {slides.length > 1 && <View style={s.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{slides.map((shop, i) => <View key={shop.id} style={[s.dot, i === page && s.dotActive]} />)}</View>}
  </View>
}

// Row heading, with an optional "See all" or location control on the right.
function RailHeading({ title, action, onAction, right }: { title: string; action?: string; onAction?: () => void; right?: ReactNode }) {
  return <View style={s.headingRow}>
    <Text style={[s.heading, s.headingInRow]}>{title}</Text>
    {right}
    {action && onAction && <Pressable accessibilityRole="button" accessibilityLabel={`${action}: ${title}`} onPress={onAction} hitSlop={8} style={s.seeAll}><Text style={s.moreText}>{action}</Text><Arrow color={c.primary} /></Pressable>}
  </View>
}

// A swipeable row of photo tiles.
function ShopRail<T extends RailShop>({ items, onSelect, width }: { items: { shop: T; miles: number | null }[]; onSelect: (shop: T) => void; width: number }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} decelerationRate="fast" snapToInterval={width + RAIL_GAP} snapToAlignment="start" style={s.rail} contentContainerStyle={s.railContent}>
    {items.map(({ shop, miles }) => <Pressable accessibilityRole="button" accessibilityLabel={shopLabel(shop, miles)} key={shop.id} onPress={e => { markCardOrigin(shop.id, e.currentTarget, { color: c.card, radius: 18 }); onSelect(shop) }} style={({ pressed }) => [s.tile, { width }, pressed && s.pressed]}>
      <ShopPhoto shop={shop} distance={miles !== null ? formatMiles(miles) : undefined} />
      <View style={s.tileCopy}><Text style={s.tileName} numberOfLines={1}>{shop.name}</Text><Text style={s.tileCategory} numberOfLines={1}>{[ratingLabel(shop), shop.category || 'Local independent'].filter(Boolean).join(' · ')}</Text></View>
    </Pressable>)}
  </ScrollView>
}

// Your loyalty cards as a swipeable row, the one closest to a reward first.
// Chunky tiles in the quiet palette: shop name, then the count, big.
// The coloured tiles keep their colour in both schemes, so each has its own fixed text
// colours (all 4.5:1 or more). The last tile is the paper one, so it follows the scheme
// (read lazily via themed()).
const TILE_TONES = themed(() => [
  { bg: SLATE, ink: '#FFFFFF', sub: '#E8EDF1' },
  { bg: PACIFIC, ink: '#0F1424', sub: INK },
  { bg: SAGE, ink: INK, sub: '#33384A' },
  { bg: colors.card, ink: colors.ink, sub: colors.muted },
])
const DESIGN_TILE_W = 180
function CardTile<T extends RailShop>({ shop, label, count, tone, onSelect, member, catalog }: { shop: T; label: string; count: { value: string; of: string } | null; tone: { bg: string; ink: string }; onSelect: (shop: T) => void; member?: HomeMember; catalog: HomeTier[] }) {
  const [failed, setFailed] = useState(false)
  // A shop that designed its own card: the tile is that card in miniature, with real progress.
  if (hasDesign(shop)) {
    const skin = shopSkin(shop)
    return <Pressable accessibilityRole="button" accessibilityLabel={`${shop.name}. ${label}. View your card`} onPress={e => { markCardOrigin(shop.id, e.currentTarget, { color: skin.bg, radius: 24 * DESIGN_TILE_W / 300, face: true }); onSelect(shop) }} style={({ pressed }) => [{ width: DESIGN_TILE_W }, pressed && s.pressed]}>
      <DesignedCardMini shop={shop} member={member} catalog={catalog} width={DESIGN_TILE_W} />
    </Pressable>
  }
  // A shop that designed its own card shows that design: its colour and typeface.
  const skin = shop.card_design ? shopSkin(shop) : null
  const face = skin ? { fontFamily: skin.font } : null
  const bg = skin ? skin.bg : shop.brand_color || tone.bg
  const ink = skin ? skin.ink : shop.brand_color ? '#FFFFFF' : tone.ink
  const showLogo = !!shop.logo_url && !failed
  return <Pressable accessibilityRole="button" accessibilityLabel={`${shop.name}. ${label}. View your card`} onPress={e => { markCardOrigin(shop.id, e.currentTarget, { color: bg, radius: 22 }); onSelect(shop) }} style={({ pressed }) => [s.cardTile, { backgroundColor: bg }, pressed && s.pressed]}>
    {showLogo
      ? <Image accessibilityIgnoresInvertColors source={{ uri: shop.logo_url!, cache: 'force-cache' }} style={s.cardTileLogo} resizeMode="contain" onError={() => setFailed(true)} />
      : <Text style={[s.cardTileName, { color: ink }, face]} numberOfLines={3} adjustsFontSizeToFit>{shop.name}</Text>}
    {count && <View style={s.cardTilePill}><Text style={[s.cardTilePillText, face]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{count.value}<Text style={s.cardTilePillOf}>{count.of}</Text></Text></View>}
  </Pressable>
}

export function CardRail<T extends RailShop>({ shops, memberships, catalog, onSelect }: { shops: T[]; memberships: HomeMember[]; catalog: HomeTier[]; onSelect: (shop: T) => void }) {
  const cards = shops.map(shop => ({ shop, progress: homeProgress(shop, memberships.find(m => m.business_id === shop.id), catalog, shopMoney(shop.country_code)) }))
    .sort((a, b) => b.progress.fraction - a.progress.fraction)
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} decelerationRate="fast" snapToInterval={cards.some(x => hasDesign(x.shop)) ? undefined : 156 + RAIL_GAP} snapToAlignment="start" style={s.rail} contentContainerStyle={s.railContent}>
    {cards.map(({ shop, progress }, i) => {
      const tone = TILE_TONES[i % TILE_TONES.length]
      const money = (v: number) => shopMoney(shop.country_code)(v).replace(/\.00$/, '')
      const value = progress.threshold === null ? null : progress.spend ? money(progress.value) : String(progress.value)
      const of = progress.threshold === null ? null : progress.spend ? `/${money(progress.threshold)}` : `/${progress.threshold}${progress.unit === 'points' ? ' pts' : ''}`
      return <CardTile key={shop.id} shop={shop} label={progress.label} count={value !== null && of !== null ? { value, of } : null} tone={tone} onSelect={onSelect} member={memberships.find(m => m.business_id === shop.id)} catalog={catalog} />
    })}
  </ScrollView>
}

const lowerFirst = (text: string) => /^[A-Z][a-z]/.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text

type HeroCard<T> = { shop: T; progress: ReturnType<typeof homeProgress> }

function EditGlyph({ pinned }: { pinned: boolean }) {
  return <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
    {pinned
      ? <Path d="M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4" stroke={colors.olive} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      : <Path d="M12 5v14M5 12h14" stroke={colors.olive} strokeWidth={2.2} strokeLinecap="round" />}
  </Svg>
}

function RewardHeroCard<T extends RailShop>({ card, onSelect, onEdit, pinned, width, teach = false }: { card: HeroCard<T>; onSelect: (shop: T) => void; onEdit?: () => void; pinned: boolean; width?: number; teach?: boolean }) {
  const { shop, progress } = card
  const threshold = progress.threshold
  const money = (value: number) => shopMoney(shop.country_code)(value).replace(/\.00$/, '')
  const ready = threshold != null && progress.fraction >= 1
  const left = threshold != null ? Math.max(0, threshold - progress.value) : 0
  const reward = progress.title ? lowerFirst(progress.title) : 'your next reward'
  // A chosen card can belong to a shop with no reward target to count down to.
  const big = threshold == null ? 'Your card' : ready ? 'Ready!' : progress.spend ? money(left) : progress.unit === 'points' ? `${left} pts` : `${left} more`
  const line = threshold == null ? `${progress.offer || progress.label}.`.replace(/\.\.$/, '.') : ready ? `${progress.title || 'Your reward'} is waiting.` : progress.spend || progress.unit === 'points' ? `to go for ${reward}.` : `for ${reward}.`
  const dots = threshold != null && !progress.spend && progress.unit !== 'points' && threshold <= 8
  // The whole card grows into the page, not just its button.
  const cardRef = useRef<View>(null)
  return <View ref={cardRef} style={[s.nextCard, width != null && { width, marginBottom: 0 }]}>
    <View style={s.nextShop}>
      <View style={s.nextLogo}>{shop.logo_url ? <Image accessibilityIgnoresInvertColors source={{ uri: shop.logo_url }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <Text style={s.nextLogoText}>{shop.name.trim().charAt(0).toUpperCase()}</Text>}</View>
      <Text style={s.nextShopName} numberOfLines={1}>{shop.name}</Text>
      {onEdit && <Pressable accessibilityRole="button" accessibilityLabel={pinned ? 'Edit quick cards' : 'Choose quick cards for the top of home'} onPress={onEdit} hitSlop={8} style={({ pressed }) => [s.nextEdit, pressed && s.pressed]}>
        <EditGlyph pinned={pinned} />
      </Pressable>}
    </View>
    {teach ? <View style={{ marginTop: -12, marginBottom: -6 }}><Tip id="quick-cards" align="right" text="Tap + to pin the cards you use most" /></View> : null}
    <View accessible accessibilityLabel={`${shop.name}: ${big} ${line}`}>
      <Text style={s.nextBig} numberOfLines={1} adjustsFontSizeToFit>{big}</Text>
      <Text style={s.nextLine} numberOfLines={2}>{line}</Text>
    </View>
    {threshold == null ? null : dots
      ? <View style={s.nextDots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{Array.from({ length: threshold }, (_, i) => <View key={i} style={[s.nextDot, i < progress.value && s.nextDotOn]} />)}</View>
      : <View style={s.nextTrack} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><View style={[s.nextFill, { width: `${Math.round(Math.min(1, progress.fraction) * 100)}%` }]} /></View>}
    {threshold != null && !dots && <Text style={s.nextCount} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{progress.spend ? `${money(progress.value)} / ${money(threshold)}` : `${progress.value} / ${threshold}${progress.unit === 'points' ? ' pts' : ''}`}</Text>}
    <Pressable accessibilityRole="button" accessibilityLabel={`Show my ${shop.name} card`} onPress={() => { markCardOrigin(shop.id, cardRef.current, { color: schemeColor('#FFFFFF', 'bg'), radius: 28 }); onSelect(shop) }} style={({ pressed }) => [s.nextButton, pressed && s.pressed]}>
      <Text style={s.nextButtonText}>{ready ? 'Use it now' : 'Show my card'}</Text><Arrow color={PAPER} />
    </Pressable>
  </View>
}

// The one thing that matters on home. Shoppers can pick "quick cards" to keep
// here (swipe between them); with none picked it's the joined card closest to
// its next reward. Hidden until you've joined a shop.
export function NextRewardHero<T extends RailShop>({ shops, memberships, catalog, onSelect, quickIds = [], onEditQuick }: {
  shops: T[]; memberships: HomeMember[]; catalog: HomeTier[]; onSelect: (shop: T) => void
  /** Shop ids the shopper picked, in order. Empty = automatic. */
  quickIds?: string[]
  onEditQuick?: () => void
}) {
  const [width, setWidth] = useState(0)
  const [page, setPage] = useState(0)
  const joined: HeroCard<T>[] = shops.flatMap(shop => {
    const member = memberships.find(m => m.business_id === shop.id)
    return member ? [{ shop, progress: homeProgress(shop, member, catalog, shopMoney(shop.country_code)) }] : []
  })
  if (!joined.length) return null
  // Picks for shops since left are skipped, so a stale choice never blanks the card.
  const picked = quickIds.flatMap(id => joined.filter(card => card.shop.id === id))
  const pinned = picked.length > 0
  const auto = joined.filter(card => card.progress.threshold).sort((a, b) => b.progress.fraction - a.progress.fraction).slice(0, 1)
  const cards = pinned ? picked : auto
  if (!cards.length) {
    // Joined, but nothing has a target yet: still offer the choice.
    return onEditQuick ? <Pressable accessibilityRole="button" onPress={onEditQuick} style={({ pressed }) => [s.quickEmpty, pressed && s.pressed]}>
      <Text style={s.quickEmptyText}>+ Choose quick cards for the top of home</Text>
    </Pressable> : null
  }
  // Taught the first time there are two cards to choose between, not in a tour.
  const teach = Boolean(onEditQuick) && joined.length > 1 && !pinned
  if (cards.length === 1) return <RewardHeroCard card={cards[0]} onSelect={onSelect} onEdit={onEditQuick} pinned={pinned} teach={teach} />
  return <View style={s.quickWrap} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
    {width > 0 && <ScrollView
      horizontal
      pagingEnabled
      showsHorizontalScrollIndicator={false}
      onMomentumScrollEnd={e => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
    >
      {cards.map(card => <RewardHeroCard key={card.shop.id} card={card} onSelect={onSelect} onEdit={onEditQuick} pinned width={width} />)}
    </ScrollView>}
    <View style={s.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {cards.map((card, i) => <View key={card.shop.id} style={[s.dot, i === Math.min(page, cards.length - 1) && s.dotActive]} />)}
    </View>
  </View>
}

// Round category buttons you swipe through, like the cuisine row in delivery apps.
const CIRCLE_TONES = themed(() => [c.peach, c.sage, schemeColor('#E4DCF0', 'bg'), schemeColor('#F5E7B8', 'bg'), schemeColor('#D6E6EE', 'bg')])
export function CategoryCircles({ categories, selected, onSelect }: { categories: [string, number][]; selected: string | null; onSelect: (category: string | null) => void }) {
  if (categories.length < 2) return null
  const item = (key: string | null, name: string, index: number) => {
    const active = selected === key
    return <Pressable key={key ?? '__all'} accessibilityRole="button" accessibilityState={{ selected: active }} accessibilityLabel={key ? `${name} shops` : 'All shops'} onPress={() => onSelect(active && key ? null : key)} style={({ pressed }) => [s.circleItem, pressed && s.pressed]}>
      <View style={[s.circle, { backgroundColor: key ? CIRCLE_TONES[index % CIRCLE_TONES.length] : c.olive }, active && s.circleActive]}>
        <Text style={[s.circleLetter, !key && { color: c.oliveInk, fontSize: 18 }]}>{key ? name.trim().charAt(0).toUpperCase() : 'All'}</Text>
      </View>
      <Text style={[s.circleLabel, active && { color: c.primary }]} numberOfLines={1}>{name}</Text>
    </Pressable>
  }
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.rail} contentContainerStyle={[s.railContent, { gap: 12 }]}>
    {item(null, 'All', 0)}
    {categories.map(([name], index) => item(name, name, index))}
  </ScrollView>
}

function ShopRow<T extends RailShop>({ shop, miles, onSelect }: { shop: T; miles: number | null; onSelect: (shop: T) => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={shopLabel(shop, miles)} onPress={e => { markCardOrigin(shop.id, e.currentTarget, { color: c.card, radius: 16 }); onSelect(shop) }} style={({ pressed }) => [s.row, pressed && s.pressed]}>
    <ShopMark shop={shop} /><View style={s.rowCopy}><Text style={s.rowName} numberOfLines={1}>{shop.name}</Text><Text style={s.rowMeta} numberOfLines={1}>{[ratingLabel(shop), shop.category || 'Local independent', miles !== null ? formatMiles(miles) : null].filter(Boolean).join(' · ')}</Text></View><Arrow color={c.primary} />
  </Pressable>
}

export function HomeCollection<T extends RailShop>({ shops, featured, memberships, catalog, filtered, onSelect, onCategory, location, locationStatus, onUseLocation }: {
  shops: T[]; featured: T[]; memberships: HomeMember[]; catalog: HomeTier[]; filtered: boolean; onSelect: (shop: T) => void; onCategory: (category: string) => void;
  location: Coords | null; locationStatus: LocationStatus; onUseLocation: () => void;
}) {
  const [moreRows, setMoreRows] = useState(0)
  const { width } = useWindowDimensions()
  // Tiles a bit wider than half the screen, so the next one peeks in and invites a swipe.
  const railCard = Math.min(240, Math.round((width - 40) * 0.6))
  const ranked = (list: T[]) => location ? nearestFirst(list, location) : list.map(shop => ({ shop, miles: null as number | null }))
  const milesOf = (shop: T) => location ? nearestFirst([shop], location)[0].miles : null
  const withMiles = (list: T[]) => list.map(shop => ({ shop, miles: milesOf(shop) }))

  // Search or a category is on: one plain list of what matches, nearest first.
  if (filtered) {
    return <View style={s.section}>
      <RailHeading title={shops.length ? `${shops.length} matching ${shops.length === 1 ? 'shop' : 'shops'}` : 'No shops found'} right={<LocationNote status={locationStatus} onUseLocation={onUseLocation} />} />
      {shops.length ? <View style={s.rows}>{ranked(shops).map(({ shop, miles }) => <ShopRow key={shop.id} shop={shop} miles={miles} onSelect={onSelect} />)}</View>
        : <Text style={s.emptyText}>Try another name or category, or ask your favourite shop to join below.</Text>}
    </View>
  }
  if (!shops.length) return <View style={s.empty}><Text style={s.heading}>Local favourites are on their way</Text><Text style={s.emptyText}>Pull down to refresh, or ask a shop to join below.</Text></View>

  // Top slide: the shop you visit most, else the closest, then the admin's Trending picks.
  const personal = pickFeatured(shops, memberships, location)
  const slides = heroSlides(personal?.shop, featured, shops)
  const slideLabel = (shop: T) => {
    if (shop.id !== personal?.shop.id) return featured.some(f => f.id === shop.id) ? 'Trending' : undefined
    const miles = milesOf(shop)
    return personal.reason === 'visited' ? 'Your most visited' : miles !== null ? `Closest to you · ${formatMiles(miles)}` : undefined
  }
  const joined = shops.filter(shop => memberships.some(member => member.business_id === shop.id))
  const nearby = ranked(shops).slice(0, 10)
  const trending = featured.filter(shop => !slides.some(slide => slide.id === shop.id))
  const newest = newestShops(shops)
  const categories = categoryRails(shops)
  const all = ranked(shops)
  const hiddenRows = Math.max(0, all.length - moreRows)
  const nextBatch = Math.min(ROWS_PER_TAP, hiddenRows)

  return <>
    <HeroCarousel slides={slides} label={slideLabel} catalog={catalog} onSelect={onSelect} />

    {joined.length > 0 && <View style={s.section}>
      <RailHeading title="Your cards" />
      <CardRail shops={joined} memberships={memberships} catalog={catalog} onSelect={onSelect} />
    </View>}

    <View style={s.section}>
      <RailHeading title={location ? 'Near you' : 'Find your next favourite'} right={<LocationNote status={locationStatus} onUseLocation={onUseLocation} />} />
      <ShopRail items={nearby} onSelect={onSelect} width={railCard} />
    </View>

    {trending.length > 0 && <View style={s.section}>
      <RailHeading title="Trending on the Loop" />
      <ShopRail items={withMiles(trending)} onSelect={onSelect} width={railCard} />
    </View>}

    {newest.length > 0 && <View style={s.section}>
      <RailHeading title="New on the Loop" />
      <ShopRail items={withMiles(newest)} onSelect={onSelect} width={railCard} />
    </View>}

    {categories.map(rail => <View key={rail.category} style={s.section}>
      <RailHeading title={rail.category} action="See all" onAction={() => onCategory(rail.category)} />
      <ShopRail items={ranked(rail.shops)} onSelect={onSelect} width={railCard} />
    </View>)}

    <View style={s.section}>
      <RailHeading title="All shops" />
      {moreRows > 0 && <View style={s.rows}>{all.slice(0, moreRows).map(({ shop, miles }) => <ShopRow key={shop.id} shop={shop} miles={miles} onSelect={onSelect} />)}</View>}
      {hiddenRows > 0 && <Pressable accessibilityRole="button" onPress={() => setMoreRows(count => count + ROWS_PER_TAP)} style={({ pressed }) => [s.showMore, pressed && s.pressed]}><Text style={s.moreText}>{moreRows === 0 ? `Browse all ${all.length} shops` : `Show ${nextBatch} more ${nextBatch === 1 ? 'shop' : 'shops'}`}</Text><Arrow color={c.primary} /></Pressable>}
    </View>
  </>
}

export const homeStyles = themed(() => StyleSheet.create({
  title: { fontFamily: SANS_HEAVY, fontSize: 46, lineHeight: 46, letterSpacing: -2.4, color: c.foreground, marginTop: 22, marginBottom: 24 },
  searchTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, marginBottom: 16 },
  searchTitle: { fontFamily: SANS_HEAVY, fontSize: 32, letterSpacing: -1.4, color: c.foreground },
  searchDone: { fontSize: 16, fontFamily: SANS_MEDIUM, color: c.primary },
  sectionHeading: { fontFamily: fonts.nativeDisplaySemibold, fontSize: 23, color: c.foreground, marginTop: 32, marginBottom: 16 },
}))
const s = themed(() => StyleSheet.create({
  // Ink on white: sapphire is kept for the things you tap (the button, the edit control).
  nextCard: { backgroundColor: schemeColor('#FFFFFF', 'bg'), borderRadius: 28, padding: 24, gap: 18, marginBottom: 24, shadowColor: INK, shadowOpacity: 0.1, shadowRadius: 24, shadowOffset: { width: 0, height: 12 }, elevation: 4 },
  nextShop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  nextLogo: { width: 30, height: 30, borderRadius: 15, backgroundColor: schemeColor('#ECE7DC', 'bg'), alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  nextLogoText: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  nextShopName: { flex: 1, color: schemeColor('rgba(26,33,56,0.7)', 'fg'), fontSize: 14, fontWeight: '600' },
  nextEdit: { width: 34, height: 34, borderRadius: 17, backgroundColor: schemeColor('rgba(43,58,103,0.1)', 'bg'), alignItems: 'center', justifyContent: 'center' },
  quickWrap: { marginBottom: 24 },
  quickEmpty: { marginBottom: 24, borderRadius: 22, borderWidth: 1.5, borderStyle: 'dashed', borderColor: schemeColor('rgba(43,58,103,0.35)', 'border'), paddingVertical: 18, alignItems: 'center' },
  quickEmptyText: { color: colors.primaryText, fontFamily: SANS_MEDIUM, fontSize: 15 },
  nextBig: { color: colors.ink, fontFamily: SANS_HEAVY, fontSize: 88, lineHeight: 88, letterSpacing: -5, includeFontPadding: false },
  nextLine: { color: schemeColor('rgba(26,33,56,0.7)', 'fg'), fontSize: 15, lineHeight: 20, fontFamily: SANS_MEDIUM, marginTop: 8 },
  cardTile: { width: 156, height: 156, borderRadius: 22, borderWidth: 2, borderColor: '#0F2A3A', padding: 14, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  cardTileLogo: { width: '100%', height: '100%' },
  cardTileName: { fontFamily: SANS_HEAVY, fontSize: 22, lineHeight: 26, letterSpacing: -0.5, textAlign: 'center' },
  cardTilePill: { position: 'absolute', right: 8, bottom: 8, maxWidth: 136, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, backgroundColor: '#0F2A3A' },
  cardTilePillText: { color: '#FFFFFF', fontFamily: SANS_HEAVY, fontSize: 18, lineHeight: 24, fontVariant: ['tabular-nums'] },
  cardTilePillOf: { fontFamily: SANS_MEDIUM, fontSize: 12, opacity: 0.85 },
  nextDots: { flexDirection: 'row', gap: 6 },
  nextDot: { flex: 1, aspectRatio: 1, maxWidth: 26, borderRadius: 999, borderWidth: 1.5, borderColor: schemeColor('rgba(26,33,56,0.2)', 'border') },
  nextDotOn: { backgroundColor: schemeColor('#1A2138', 'bg'), borderColor: schemeColor('#1A2138', 'bg') },
  nextCount: { marginTop: -10, color: schemeColor('rgba(26,33,56,0.65)', 'fg'), fontSize: 13, fontWeight: '600' },
  nextTrack: { height: 4, borderRadius: 2, backgroundColor: schemeColor('rgba(26,33,56,0.1)', 'bg'), overflow: 'hidden' },
  nextFill: { height: '100%', backgroundColor: schemeColor('#1A2138', 'bg') },
  nextButton: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, height: 50, paddingHorizontal: 22, borderRadius: 999, backgroundColor: colors.olive, shadowColor: NIGHT, shadowOpacity: 0.3, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 4 },
  nextButtonText: { color: PAPER, fontFamily: SANS_MEDIUM, fontSize: 14 },
  pressed: { opacity: 0.78 },
  hero: { borderRadius: 22, overflow: 'hidden', backgroundColor: c.olive },
  photo: { height: 128, backgroundColor: c.sage, overflow: 'hidden' },
  largePhoto: { height: 200 },
  photoFallback: { flex: 1, padding: 20, justifyContent: 'center', alignItems: 'center' },
  initial: { fontFamily: fonts.nativeDisplay, fontSize: 56, color: c.sageInk },
  fallbackCategory: { fontSize: 13, color: c.sageInk, textAlign: 'center' },
  heroCopy: { padding: 20, gap: 8 },
  heroName: { fontFamily: fonts.nativeDisplay, fontSize: 27, color: c.oliveInk, letterSpacing: -0.6 },
  heroDescription: { fontSize: 15, lineHeight: 21, color: c.oliveInk },
  offer: { marginTop: 8, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 24, backgroundColor: c.sage, flexDirection: 'row', alignItems: 'center', gap: 12 },
  offerText: { flex: 1, fontSize: 14, fontWeight: '600', color: c.sageInk },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: 12 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: c.border },
  dotActive: { width: 20, backgroundColor: c.primary },
  section: { marginTop: 28 },
  heading: { fontFamily: fonts.nativeDisplaySemibold, fontSize: 22, color: c.foreground, letterSpacing: -0.4, marginBottom: 16 },
  headingRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, rowGap: 8, marginBottom: 12 },
  headingInRow: { marginBottom: 0, flexShrink: 1 },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  loyaltyCard: { padding: 20, borderRadius: 20, gap: 12 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cardName: { fontFamily: fonts.nativeDisplay, fontSize: 21, letterSpacing: -0.4 },
  cardReward: { fontSize: 14, lineHeight: 20 },
  progressTrack: { height: 8, borderRadius: 4, overflow: 'hidden', marginVertical: 4 },
  progressFill: { height: 8, borderRadius: 4 },
  cardFooter: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12, justifyContent: 'space-between' },
  cardCount: { fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
  readyPill: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12, backgroundColor: c.primary },
  readyText: { color: schemeColor('#FFFFFF', 'fg'), fontSize: 12, fontWeight: '700' },
  moreText: { color: c.primary, fontSize: 15, fontWeight: '600' },
  locationButton: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 16, borderRadius: 22, backgroundColor: c.card, borderWidth: 1, borderColor: c.border },
  locationButtonText: { color: c.foreground, fontSize: 14, fontWeight: '600' },
  locationText: { color: c.muted, fontSize: 14 },
  locationReady: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  locationReadyText: { color: c.muted, fontSize: 14, fontWeight: '600' },
  rail: { marginHorizontal: -20 },
  railContent: { paddingHorizontal: 20, gap: RAIL_GAP, paddingBottom: 4 },
  tile: { backgroundColor: c.card, borderRadius: 18, overflow: 'hidden' },
  tileCopy: { padding: 12, gap: 3 },
  tileName: { fontFamily: fonts.nativeDisplaySemibold, fontSize: 17, color: c.foreground },
  tileCategory: { fontSize: 13, color: c.muted },
  distancePill: { position: 'absolute', left: 10, top: 10, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 14, backgroundColor: schemeColor('rgba(252,252,250,0.95)', 'bg') },
  distanceText: { color: c.foreground, fontSize: 12, fontWeight: '600' },
  circleItem: { width: 72, alignItems: 'center', gap: 8 },
  circle: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'transparent' },
  circleActive: { borderColor: c.primary },
  circleLetter: { fontFamily: fonts.nativeDisplay, fontSize: 24, color: c.foreground },
  circleLabel: { fontSize: 12, fontWeight: '600', color: c.foreground, textAlign: 'center' },
  rows: { gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 72, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 16, backgroundColor: c.card },
  mark: { width: 48, height: 48, borderRadius: 14, flexShrink: 0, backgroundColor: c.olive, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  markInitial: { fontFamily: fonts.nativeDisplay, fontSize: 18, lineHeight: 22, color: c.oliveInk, textAlign: 'center', includeFontPadding: false, textAlignVertical: 'center' },
  rowCopy: { flex: 1, gap: 3 },
  rowName: { fontFamily: fonts.nativeDisplaySemibold, fontSize: 16, color: c.foreground },
  rowMeta: { fontSize: 13, color: c.muted },
  showMore: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 12, minHeight: 48, marginTop: 4, paddingHorizontal: 20, borderRadius: 24, backgroundColor: c.card, borderWidth: 1, borderColor: c.border },
  empty: { paddingVertical: 24 },
  emptyText: { color: c.muted, fontSize: 16, lineHeight: 24 },
}))
