// "Join our loyalty card" flow for visitors who arrive from a shop's own website,
// a QR code or a shared link: https://www.the-loyalty-loop.com/card/<slug>?src=web
//
// One small marker lives in sessionStorage (this tab only, gone when it closes): the join
// intent, set only when the visitor presses "Join" on the card page while signed out. It lets
// the card page join them once, after they sign up or in. Where they go after sign-up is
// handled by lib/shop-next.ts (`/card/<slug>` is an accepted destination).

export const JOIN_SOURCES = ['web', 'qr', 'link'] as const
export type JoinSource = (typeof JOIN_SOURCES)[number]

const SLUG = '[a-z0-9-]{1,100}'
const SLUG_PATTERN = new RegExp(`^${SLUG}$`, 'i')

const INTENT_KEY = 'll-join-intent'
const INTENT_MAX_AGE_MS = 60 * 60 * 1000

/** A slug is lower-case letters, digits and dashes only. Checked before any query. */
export function isValidSlug(value: string | null | undefined): value is string {
  return !!value && SLUG_PATTERN.test(value)
}

/** Unknown or missing values count as a plain link. */
export function parseJoinSource(value: string | null | undefined): JoinSource {
  return (JOIN_SOURCES as readonly string[]).includes(value ?? '') ? (value as JoinSource) : 'link'
}

function read(key: string): string | null {
  try { return window.sessionStorage.getItem(key) } catch { return null }
}
function write(key: string, value: string) {
  try { window.sessionStorage.setItem(key, value) } catch { /* private mode: the visitor just taps Join again */ }
}
function remove(key: string) {
  try { window.sessionStorage.removeItem(key) } catch { /* nothing to remove */ }
}

export function rememberJoinIntent(slug: string, source: JoinSource) {
  write(INTENT_KEY, JSON.stringify({ slug, source, at: Date.now() }))
}

/** Returns the source once if the visitor pressed Join on this shop's card page
 *  in the last hour, then clears the marker, so a refresh can never join twice. */
export function takeJoinIntent(slug: string): JoinSource | null {
  const raw = read(INTENT_KEY)
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as { slug?: string; source?: string; at?: number }
    if (parsed.slug !== slug) return null // belongs to another shop: leave it alone
    remove(INTENT_KEY)
    if (typeof parsed.at !== 'number' || Date.now() - parsed.at > INTENT_MAX_AGE_MS) return null
    return parseJoinSource(parsed.source)
  } catch {
    remove(INTENT_KEY)
    return null
  }
}
