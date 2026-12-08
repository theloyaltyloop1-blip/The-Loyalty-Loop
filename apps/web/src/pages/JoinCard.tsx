import * as React from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { QRCodeSVG } from 'qrcode.react'
import { programmeIdFor } from '@loyalty-loop/loyalty'
import loyaltyLoopLogo from '@/assets/loyalty-loop-mark.svg'
import { useAuth } from '@/lib/auth-context'
import { fetchBusinessBySlug, fetchMembership, joinBusinessFromCard, type Business } from '@/lib/businesses'
import { isValidSlug, parseJoinSource, rememberJoinIntent, takeJoinIntent, type JoinSource } from '@/lib/join-flow'
import { usePageMeta } from '@/lib/use-page-meta'
import { onBrandColor } from '@/lib/utils'
import { StoreBadges } from '@/components/store-badges'
import { SkeletonBlock } from '@/components/page-skeleton'

const pounds = (pence: number) => `£${pence % 100 === 0 ? pence / 100 : (pence / 100).toFixed(2)}`

/** One plain line about how the shop's card works, from fields a guest can read. */
function rewardLine(b: Business): string {
  const id = programmeIdFor(b)
  if (id === 'stamps') {
    const n = b.loyalty_config?.stamps_required ?? 10
    return `Collect ${n} stamps, then claim your reward.`
  }
  if (id === 'spend') {
    return b.reward_threshold_pence ? `Spend ${pounds(b.reward_threshold_pence)} here and earn your reward.` : 'Earn a reward as you spend.'
  }
  if (id === 'points') {
    const per = b.loyalty_config?.points_per_pound ?? 1
    return `Earn ${per} ${per === 1 ? 'point' : 'points'} for every £1 you spend.`
  }
  if (id === 'tiers') return 'The more you spend, the better your perks.'
  return 'Earn points and unlock this shop’s rewards.'
}

const buttonClass = 'inline-flex h-12 w-full items-center justify-center rounded-full bg-primary px-6 text-base font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-60'

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="mx-auto flex max-w-3xl items-center justify-between px-5 py-5">
        <Link to="/" className="flex items-center gap-2.5 font-display text-base font-bold tracking-tight" aria-label="The Loyalty Loop home">
          <img src={loyaltyLoopLogo} alt="" className="h-8 w-8 object-contain" />
          The Loyalty Loop
        </Link>
        <Link to="/help" className="text-sm font-semibold text-muted-foreground hover:text-foreground">Help</Link>
      </header>
      <main className="mx-auto max-w-3xl px-5 pb-16">{children}</main>
    </div>
  )
}

function Unavailable({ retry }: { retry?: () => void }) {
  return (
    <Shell>
      <div className="mt-10 rounded-3xl bg-card p-8 text-center ring-1 ring-foreground/8">
        <h1 className="font-display text-2xl font-bold tracking-tight">{retry ? 'We couldn’t load this card' : 'This loyalty card isn’t available'}</h1>
        <p className="mx-auto mt-3 max-w-md text-sm text-muted-foreground">
          {retry ? 'Check your connection and try again.' : 'The link may be out of date, or the shop may not be taking new members right now.'}
        </p>
        <div className="mx-auto mt-6 flex max-w-xs flex-col gap-3">
          {retry && <button type="button" data-press-feedback onClick={retry} className={buttonClass}>Try again</button>}
          <Link to="/" className="text-sm font-semibold text-primary hover:underline">Go to The Loyalty Loop</Link>
        </div>
      </div>
    </Shell>
  )
}

export function JoinCard() {
  const { slug: rawSlug } = useParams()
  const slug = isValidSlug(rawSlug) ? rawSlug.toLowerCase() : null
  const [params] = useSearchParams()
  const source: JoinSource = parseJoinSource(params.get('src'))
  const navigate = useNavigate()
  const { session, loading: authLoading } = useAuth()
  const userId = session?.user?.id ?? null

  const shop = useQuery({ queryKey: ['card-shop', slug], queryFn: () => fetchBusinessBySlug(slug as string), enabled: !!slug, retry: 1, staleTime: 60_000 })
  const business = shop.data ?? null
  const membership = useQuery({
    queryKey: ['card-membership', userId, business?.id],
    queryFn: () => fetchMembership(userId as string, (business as Business).id),
    enabled: !!userId && !!business,
    retry: 1,
  })

  const [joining, setJoining] = React.useState(false)
  const [joinError, setJoinError] = React.useState<string | null>(null)
  const [justJoined, setJustJoined] = React.useState(false)

  const join = React.useCallback(async (from: JoinSource) => {
    if (!userId || !business) return
    setJoining(true)
    setJoinError(null)
    try {
      await joinBusinessFromCard(userId, business.id, from)
      setJustJoined(true)
      await membership.refetch()
      setJoining(false)
    } catch (error) {
      setJoinError(error instanceof Error ? error.message : 'We couldn’t add you to this card. Please try again.')
      setJoining(false)
    }
  }, [userId, business, membership])

  // Signed up or in after pressing Join: add them once. The marker is cleared as it is
  // read, so a refresh or a second effect run cannot join them twice.
  const autoJoinChecked = React.useRef(false)
  React.useEffect(() => {
    if (autoJoinChecked.current || !slug || !business || !userId || membership.isPending) return
    autoJoinChecked.current = true
    const intent = takeJoinIntent(slug)
    if (intent && !membership.data && business.owner_id !== userId) void join(intent)
  }, [slug, business, userId, membership.isPending, membership.data, join])

  const name = business?.name ?? 'Loyalty card'
  usePageMeta({
    title: business ? `Join ${name}’s loyalty card | The Loyalty Loop` : 'Loyalty card | The Loyalty Loop',
    description: business ? `Join ${name}’s free digital loyalty card on The Loyalty Loop.` : 'Join a local shop’s free digital loyalty card.',
    path: slug ? `/card/${slug}` : '/card',
    robots: 'noindex,nofollow',
  })

  if (!slug) return <Unavailable />
  if (shop.isPending || authLoading) {
    return (
      <Shell>
        <div role="status" aria-live="polite" aria-label="Loading this loyalty card" className="mt-8 space-y-5">
          <span className="sr-only">Loading this loyalty card</span>
          <SkeletonBlock className="h-56 w-full rounded-3xl" />
          <SkeletonBlock className="h-6 w-2/3" />
          <SkeletonBlock className="h-12 w-full rounded-full" />
        </div>
      </Shell>
    )
  }
  if (shop.isError) return <Unavailable retry={() => void shop.refetch()} />
  if (!business) return <Unavailable />

  const brand = business.brand_color || '#2B3A67'
  const ink = onBrandColor(brand)
  const place = [business.category, business.address?.split(',').slice(-2)[0]?.trim()].filter(Boolean).join(' · ')
  const isMember = !!membership.data
  const isOwner = !!userId && business.owner_id === userId
  const checkingMembership = !!userId && membership.isPending
  const shopHref = `/dashboard/shop/${business.slug}`

  function pressJoin() {
    if (!userId) {
      // Signed out: remember that they asked to join, then sign up. They come back here.
      rememberJoinIntent(business!.slug, source)
      void navigate(`/signup?next=${encodeURIComponent(`/card/${business!.slug}`)}`)
      return
    }
    void join(source)
  }

  return (
    <Shell>
      <section className="mt-4 overflow-hidden rounded-3xl shadow-sm ring-1 ring-foreground/8" aria-label={`${business.name} loyalty card`}>
        <div className="flex flex-col items-start gap-4 p-6 sm:p-8" style={{ backgroundColor: brand, color: ink }}>
          <div className="flex items-center gap-4">
            {business.logo_url ? (
              <img src={business.logo_url} alt={`${business.name} logo`} className="h-16 w-16 rounded-2xl bg-white object-contain p-1.5" />
            ) : (
              <span aria-hidden="true" className="grid h-16 w-16 place-items-center rounded-2xl bg-white/90 font-display text-3xl font-bold" style={{ color: brand }}>{business.name.charAt(0).toUpperCase()}</span>
            )}
            <div className="min-w-0">
              <h1 className="font-display text-2xl font-bold leading-tight tracking-tight sm:text-3xl">{business.name}</h1>
              {place && <p className="mt-0.5 text-sm opacity-85">{place}</p>}
            </div>
          </div>
          <p className="text-lg font-semibold leading-snug">{rewardLine(business)}</p>
          {business.loyalty_config?.signup_reward_title && (
            <p className="rounded-full bg-white/20 px-3 py-1 text-sm font-semibold">Welcome reward: {business.loyalty_config.signup_reward_title}</p>
          )}
        </div>
      </section>

      <section className="mt-6 grid gap-6 md:grid-cols-[1fr_auto] md:items-start">
        <div>
          {isOwner ? (
            <div className="rounded-2xl bg-card p-5 ring-1 ring-foreground/8">
              <p className="font-semibold">This is your own shop’s card page.</p>
              <p className="mt-1 text-sm text-muted-foreground">It is what your customers see when they follow your link. Get your link and button on the Grow your shop page.</p>
              <Link to="/owner/tools" className="mt-3 inline-block text-sm font-semibold text-primary hover:underline">Open Grow your shop</Link>
            </div>
          ) : isMember ? (
            <div className="rounded-2xl bg-card p-5 ring-1 ring-foreground/8" role="status">
              <p className="font-display text-lg font-bold">{justJoined ? `You’ve joined ${business.name}’s card.` : `You’re already on ${business.name}’s card.`}</p>
              <p className="mt-1 text-sm text-muted-foreground">{justJoined ? 'Show your card when you pay and your stamps and rewards will build up here. They are saved to your account.' : 'Your stamps and rewards are saved to your account.'}</p>
              <Link to={`${shopHref}?web=1`} className={buttonClass + ' mt-4'}>Open my card</Link>
            </div>
          ) : (
            <>
              <p className="mb-4 text-sm leading-relaxed text-muted-foreground">
                By joining, you create a free Loyalty Loop account (or use your existing one). {business.name} will be able to see your name and your progress on its card, and may send you offers by notification, which you can switch off for this shop in the app. You can leave any time. See our{' '}
                <Link className="underline" to="/legal/terms-of-service">Terms</Link> and <Link className="underline" to="/legal/privacy-notice">Privacy Notice</Link>.
              </p>
              <button type="button" data-press-feedback onClick={pressJoin} disabled={joining || checkingMembership} className={buttonClass}>
                {joining ? 'Adding you…' : checkingMembership ? 'Checking…' : userId ? `Join ${business.name}’s card` : 'Join on the web'}
              </button>
              {joinError && <p role="alert" className="mt-3 text-sm font-medium text-destructive">{joinError}</p>}
              {!userId && (
                <p className="mt-3 text-center text-sm text-muted-foreground">
                  Already have an account?{' '}
                  <Link
                    className="font-semibold text-primary hover:underline"
                    to={`/login?next=${encodeURIComponent(`/card/${business.slug}`)}`}
                    onClick={() => rememberJoinIntent(business.slug, source)}
                  >Log in to join</Link>
                </p>
              )}
            </>
          )}

          <div className="mt-8 rounded-2xl bg-card p-5 ring-1 ring-foreground/8">
            <p className="font-semibold">Prefer the app?</p>
            <p className="mt-1 text-sm text-muted-foreground">Get The Loyalty Loop, sign in, and search for {business.name}. The website and the app use the same account.</p>
            <StoreBadges className="mt-3" />
          </div>
        </div>

        <div className="hidden w-52 rounded-2xl bg-card p-4 text-center ring-1 ring-foreground/8 md:block">
          <div className="rounded-xl bg-white p-2">
            <QRCodeSVG value={`https://www.the-loyalty-loop.com/card/${business.slug}?src=qr`} size={176} level="M" title={`QR code to join ${business.name}`} />
          </div>
          <p className="mt-3 text-sm font-semibold">Continue on your phone</p>
          <p className="mt-1 text-xs text-muted-foreground">Scan to open this card on your phone.</p>
        </div>
      </section>
    </Shell>
  )
}
