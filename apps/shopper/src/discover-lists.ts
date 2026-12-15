// What the Discover tab shows: category tiles and automatic lists of shops.
// Pure logic, no React, so it can be tested on its own (discover-lists.test.cjs).

// The website's category list (apps/web/src/lib/categories.ts), in the same order.
export const DISCOVER_CATEGORIES = ['Café', 'Restaurant', 'Barber', 'Salon', 'Bakery', 'Retail', 'Other'] as const
export type DiscoverCategory = (typeof DISCOVER_CATEGORIES)[number]

type Shop = { id: string; category?: string | null; created_at?: string | null }

/** A shop's category as one of the seven; anything else (or none) counts as Other. */
export function discoverCategory(shop: Shop): DiscoverCategory {
  const raw = shop.category?.trim().toLowerCase() ?? ''
  const match = DISCOVER_CATEGORIES.find(c => c.toLowerCase() === raw || (c === 'Café' && raw === 'cafe'))
  return match ?? 'Other'
}

/** Categories that have at least one shop, in the website's order, with their shops. */
export function categoryTiles<T extends Shop>(shops: T[]): { category: DiscoverCategory; shops: T[] }[] {
  return DISCOVER_CATEGORIES
    .map(category => ({ category, shops: shops.filter(shop => discoverCategory(shop) === category) }))
    .filter(tile => tile.shops.length > 0)
}

const DAY = 24 * 60 * 60 * 1000

/** Shops that joined in the last `days` days, newest first. */
export function newShops<T extends Shop>(shops: T[], now = Date.now(), days = 30, limit = 10): T[] {
  return shops
    .filter(shop => {
      const at = Date.parse(shop.created_at ?? '')
      return at > 0 && now - at <= days * DAY
    })
    .sort((a, b) => Date.parse(b.created_at!) - Date.parse(a.created_at!))
    .slice(0, limit)
}

/** Shops open right now, using the caller's opening-hours check. */
export function openNowShops<T extends Shop>(shops: T[], isOpen: (shop: T) => boolean, limit = 10): T[] {
  return shops.filter(isOpen).slice(0, limit)
}
