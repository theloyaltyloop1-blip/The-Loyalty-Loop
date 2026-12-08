// A shop's join link opens that shop in the app: https://www.the-loyalty-loop.com/card/<slug>
// (universal link on iPhone, app link on Android), or loyaltyloop://card/<slug>.
// Pure text parsing, so it is safe to call on any URL the phone hands us. Only a valid
// shop slug is returned; anything else (other pages, the widget links, junk) gives null.
const CARD_URL = /^(?:https:\/\/(?:www\.)?the-loyalty-loop\.com|loyaltyloop:\/)\/card\/([a-z0-9-]{1,100})\/?(?:[?#].*)?$/i

export function cardSlugFromUrl(url: string | null | undefined): string | null {
  const match = url ? CARD_URL.exec(url.trim()) : null
  return match ? match[1].toLowerCase() : null
}
