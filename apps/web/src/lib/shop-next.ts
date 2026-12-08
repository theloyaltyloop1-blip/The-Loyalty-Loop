// A visitor sent to sign in or sign up from a shop page, or from a shop's join card
// (/card/<slug>), goes back there. Only those two page types are accepted, so a crafted
// link cannot send people elsewhere.
const SHOP_NEXT = /^\/(?:dashboard\/shop|card)\/[a-z0-9-]{1,100}$/i

// OAuth and email-code sign-up leave the page and come back through
// /auth/callback, so the destination is kept for the tab in sessionStorage.
export const SHOP_NEXT_KEY = 'll-shop-next'

export function safeShopNext(value: string | null | undefined): string | null {
  return value && SHOP_NEXT.test(value) ? value : null
}

/** Keeps `next`, or clears an old one when this visit has none. */
export function stashShopNext(next: string | null) {
  try {
    if (next) sessionStorage.setItem(SHOP_NEXT_KEY, next)
    else sessionStorage.removeItem(SHOP_NEXT_KEY)
  } catch {
    /* storage blocked: the visitor just lands on the dashboard */
  }
}

/** Reads and clears the stashed destination. Re-validated on the way out. */
export function takeShopNext(): string | null {
  try {
    const value = safeShopNext(sessionStorage.getItem(SHOP_NEXT_KEY))
    sessionStorage.removeItem(SHOP_NEXT_KEY)
    return value
  } catch {
    return null
  }
}

/** `/signup` or `/login` with the validated next carried along. */
export function withShopNext(path: string, next: string | null) {
  return next ? `${path}?next=${encodeURIComponent(next)}` : path
}
