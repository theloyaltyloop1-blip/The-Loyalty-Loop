# Note for our solicitor: shop-website joins and shop announcements (draft, not sent)

Written 2026-12-08 for the owner to review and send. Claude has not sent it. This is a plain-English description of what the product does, with the questions we need answered. It is not legal advice.

## What we are adding

A local shop can put a "Join our loyalty card" button or link on its own website. A visitor who presses it lands on a page on the-loyalty-loop.com for that shop. They press Join, create a free Loyalty Loop account (or sign in), and are added to that shop's loyalty card. The page says, directly above the Join button:

> By joining, you create a free Loyalty Loop account (or use your existing one). [Shop] will be able to see your name and your progress on its card, and may send you offers by notification, which you can switch off for this shop in the app. You can leave any time. See our Terms and Privacy Notice.

Sign-up also shows our existing line: you agree to the Terms and Privacy Notice and confirm you are 16 or over. The button itself only opens our page. It does not read or send any customer data.

## What happens to announcements today

Each membership has a setting for the shop's announcements. It is **on by default**: a new member can receive that shop's offers as app notifications until they switch them off for that shop in the app. The same default applies to joins made inside the app. Shops can also send win-back emails to members who have gone quiet (a per-shop switch, on a daily schedule). Product news emails from us are separate.

We also record, for each new membership, whether it came from a website button, a QR code or a shared link (a label only, for the shop's "joins from your website" count).

## Questions

1. For a join that starts on a **shop's own website**, is it acceptable that the shop's announcements (app notifications, and win-back emails if relevant) start **switched on**, given the wording above? Or must the join page offer an unticked box (opt-in) for marketing from that shop?
2. If an opt-in box is needed for website joins, does the same apply to joins made inside the app and from our QR posters, or can those stay as they are?
3. Is the consent wording above enough, or should it say more (who the shop is, that the shop decides what it sends, how to withdraw)?
4. Who is the controller for the shop's announcements: the shop, us, or both? Does the join page need to say so, and does it change the wording in our Privacy Notice and Merchant Agreement?
5. We currently show no "I agree" tick on the join page itself, only links and the sign-up line. Is that enough for the shop seeing the member's name and card progress?
6. Do you want the page and the button to carry any extra wording (for example "Powered by The Loyalty Loop" is already shown on the script button)?

## Facts to give you

- Default-on announcements: `memberships.promos_opted_out` defaults to false.
- Switch-off is per shop, in the app (Settings on the shop page) and available at any time.
- Join page is hidden from search engines for now.
- Nothing from the website button identifies the visitor to the shop before they join.
