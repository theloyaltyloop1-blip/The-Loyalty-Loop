# CLAUDE_HANDOFF.md: where The Loyalty Loop stands

Read this whole file before any work. Rules are in `CLAUDE.md`.

- Sections 1 to 7 are the standing picture. Correct them when a fact changes.
- Section 8 is the log. Add each new entry at the top of it.
- When this file passes 300 lines, archive it and start a new one. The steps are in `CLAUDE.md` under "When the handoff gets too big".
- The full history up to 7 December 2026 is in `docs/handoff-archive/` (see section 9). Search it before redoing something that may have been tried.

## 1. Current state (update on every release)

- Live code: `origin/main`. Vercel deploys the website on every push to `main`.
- Supabase project ref: `tgukdabfvvoywawmzbdo`.
- Shopper versions on phones: 1.0.1 and 1.0.2. In review at Apple and Google since 2026-11-15: 1.0.3 (iOS build 17, Android versionCode 135).
- Business versions on phones: 1.0.1. In review at Apple and Google since 2026-11-15: 1.0.2 (iOS build 15, Android versionCode 134).
- Publish every OTA for shopper 1.0.1, 1.0.2, 1.0.3 and 1.0.4, and Business 1.0.1 and 1.0.2 (the review versions get OTAs too, so they are current when approved). Latest OTA: 2026-12-09, both apps, every runtime including shopper 1.0.4, from f882f56 (classes, join page and the 2026-12-08 shop page/designer redesigns removed; IDs in the log). Older OTA (2026-11-22, Business only: colour wheel in card designer from bb7b1fc; Business 1.0.2 and 1.0.1 are now one release ahead of the shopper app, which was not touched; IDs in the log). Earlier OTAs (2026-11-22, card page layout and win-back QR coupon from f2130a8, all update IDs in the log; every app version on phones is on the same main code): see log. Earlier OTAs (2026-11-22, card tiles, lag fix, photo cards, card designs, auto card colour from f198f99): see log. Earlier OTAs (2026-11-22, free birthday item from c58d7ef): shopper 1.0.3 `22b2ce31` / `a79bf80d`, 1.0.2 `e155ad0e` / `1a924080`, 1.0.1 `2ef5107f` / `e172315a`; Business 1.0.2 `5da220e6` / `a35944f4`, 1.0.1 `efd6a0b5` / `1fc49276` (android / ios). Earlier OTAs (2026-11-21, birthday rewards from 04dc5f9): shopper 1.0.3 `0d58e419` / `727c71b5`, 1.0.2 `d6e09b7d` / `4480f74c`, 1.0.1 `f5d3b503` / `15317d61`; Business 1.0.2 `313fa5b9` / `466cdc38`, 1.0.1 `fa4316cb` / `d5a731c3` (android / ios; automatic win-back from 2824456). Every app version on phones now runs the same main code (shopper 1.0.3 also picked up card-to-page with this release).
- Shopper 1.0.4 (shop join links, 2026-12-08): Android versionCode 137 submitted to Google Play; iOS build 21 SUBMITTED FOR REVIEW 2026-12-08 (status Waiting for Review; auto-release after approval, What's New text rewritten by Claude). 1.0.4 is a new runtime version: it needs its own OTAs after release (android and ios separately). Play App Signing SHA-256 still missing from `assetlinks.json`.
- Waiting for the next native build: predictive back and blurry image placeholders (2026-11-07 polish entry). Icons, splash, dark-mode native half and walk-past are already in the builds in review.
- Shops use stamps by default. Programme types live: `stamp_legacy`, `spend_threshold`, `tiers`, `points`, `custom` (AI-designed).
- Parked: Fidel card linking (hidden in the shopper app; spec in `ARCH_PLAN.md`), SumUp till link (live, only Test Shop connected), WhatsApp.
- Real usage on 2026-11-15: 7 approved shops including test shops, 6 memberships.

## 2. What is live

**Website** (`apps/web`): shopper pages, owner dashboard, admin at `/access` (rebuilt 2026-11-15), AI programme builder, "Try it" demo on the home page, dark mode, outage message (`apps/web/public/status.json`), phone visitors sent to the apps (`src/components/mobile-app-gate.tsx`; phone-only web pages go in `WEB_ONLY_PATHS`), release-email admin tab (`/access?view=release-emails`).

**Email codes (2026-11-21):** sign-up and password reset use a 6-digit code typed in the app or website, not a link, everywhere. Supabase templates show the code and keep the link as a fallback (source in `supabase/templates/`). Email OTP length 6, expiry 3600 s.

**Both apps, by OTA:** design-audit fixes of 2026-11-17 (released 2026-11-21), dark mode, Whirl mascot and Ask Whirl assistant, stronger haptics, typo-tolerant search, outage banner with saved home screen, keyboard-aware text boxes, branded pop-ups (`showAlert`), AI programme builder, birthday rewards (bonus stamps/points, or a free item the shop names: `businesses.birthday_bonus` / `birthday_reward_item`).

**Shopper app:** whole-page map tab, quick cards and live balances on home, custom card designs, win-back coupons.

**Business app:** opening-hours editor (2026-11-21), stamps saved on the phone without signal and sent later (2026-11-21), app-first onboarding, map pin picker (OpenStreetMap tiles, no native map), QR poster, Help and FAQ, delete or hand over shop, business verification screens (shadow mode).

**Supabase:** edge functions `design-programme`, `ask-whirl`, `business-coach-chat`, `map-pin`, `verify-business` (shadow mode), wallet pass functions, four SumUp functions, `send-release-announcement`, `product-updates-unsubscribe`, `send-winback-emails` (automatic every morning about 10am UK by cron `winback-auto`, per-shop switch, since 2026-11-21). Migration `walk_past_alerts` is applied.

## 3. Open items

**Owner**
- Store review: watch Apple and Google for 1.0.3 and 1.0.2. Google's background-location review can ask for changes.
- Store listings: upload new store icons and screenshots; check the Play listing text for old place names; re-check App Store privacy answers for background location; publish the updated privacy notice.
- Ask Whirl: sign Groq's data agreement and confirm the UK transfer wording, set a monthly Groq spend limit, read `whirl-faq.ts`.
- Business verification: mode is `shadow` (checks recorded, nothing applied). The owner paused going live on 2026-11-10. Do not switch it on without asking again.
- Release emails: send the "TEST ONLY" draft to yourself from `/access?view=release-emails`, then discard it. Confirm the sign-up wording covers product news to shoppers.
- Logo: three vector concepts in `artifacts/logo-svg-exploration/` (main folder only) await a choice.
- Decide which unmerged branches and worktrees are finished (section 5).
- Change the GitHub default branch from `apps/web` to `main`.
- Owner voice line: Twilio number and secrets still to set up (2026-10-18 entry in the archive).

- Apple deadline: from April 2027 App Store Connect rejects uploads built with the iOS 26 SDK (warning ITMS-90725 on shopper 1.0.4 build 21, 2026-12-08). Before then, move the iOS builds to Xcode 27 / iOS 27 SDK (EAS image plus probably an Expo SDK upgrade, both apps). A native-build project; not urgent for 1.0.4.

**Claude, each on the owner's yes**
- Web CI lint fails on three un-awaited promises: `whirl-kit/whirl.tsx:68`, `owner-command-palette.tsx:45`, `owner-walkthrough.tsx:52`. A clean-up session started on 2026-11-15; its result is not recorded here.
- Apply migration `20261115120000_typo_tolerant_admin_search.sql` (in the repo, not applied).
- Deploy the sender fix for `send-visit-thank-you`, `send-owner-legal-documents` and `shop-request-notify` (committed, not deployed, as of 2026-11-14).
- The shopper app has no "Forgot password?" on its sign-in screen (website and Business app do).
- Once every app version on phones has the code screens, drop the fallback link from both Supabase email templates.
- Website staff Redeem panel does not show pounds or percent off for custom programmes.
- No admin page for `programme_requests`.
- Milestone rewards are not clawed back on a refund.
- SumUp tokens are not Vault-encrypted.
- Simplification: identical files copied across shopper, retailer and web; CORS headers hand-copied into about 27 edge functions; `apps/api/src` prototype and `apps/admin` stub unused; stale `test` profile in `apps/retailer/eas.json`.
- `ARCH_PLAN.md` and `IMPLEMENTATION_TIMELINE.md` still describe the Codex era. `.agents/skills/` is a stale Codex copy of `.claude/skills/`.

## 4. Never checked on a phone

Almost every release since 2026-11-07 was type-checked and bundled but not seen on a device. The owner should open each app twice (an update applies on the second launch) and look at:

- email code screens (shopper sign-up, Business shop sign-up, Business "Forgot password", signing in before confirming) and the design-audit fixes released 2026-11-21 (shopper home, shop page, QR; Business scan, customers; Android back in both)
- dark mode on home, a shop, scan and Settings; Whirl placements and the Ask Whirl sheet; sign-in, sign-out, offline launch and switching accounts
- Business Customers: the automatic win-back switch, days and next-run line
- Business opening-hours editor (Edit profile) and its time sheet; offline stamping (Scan with "Simulate outage" on and in aeroplane mode, the amber waiting pill, sending when back online, rewards refused offline)
- shopper Home layout, map tab, quick cards, live balances
- Business map pin picker, QR poster PDF, delete and hand-over screens, verification photo upload
- iOS rounded-corner patch (`src/smooth-corners.ts`); if corners look wrong, remove its import in `index.ts` and publish an OTA
- keyboard behaviour on Android in review replies and the AI chat; the website on a real iPhone and Android phone (should land in the store)

Also never run for real: a signed-in Ask Whirl question, a win-back send, a release email, the admin panel with a real admin login.

## 5. Work that is not on main

- **Branch `demo-mode`** (worktree `.claude/worktrees/demo-mode-371420`): Demo Mode, written and checked, not committed. Migration APPLIED and `demo-auth` / `demo-mode-admin` DEPLOYED 2026-12-01; four redeploys, website push and OTAs still wait for the owner's yes (2026-12-01 log entry).
- **Branch `release/card-layout-and-winback-qr`** (worktree `.claude/worktrees/release-card-winback`): card page layout plus win-back email and QR. SHIPPED 2026-11-22: pushed to main, migration `20261122130000_my_winback_coupons.sql` applied, `send-winback-emails` deployed (v42), OTAs published. Still open: owner's phone check and the first cron send (see the section 8 log).
- **Main folder** (`C:\Users\zahih\Downloads\The Loyalty Loop - for Claude`): moved to `main` on 2026-11-15. Its earlier state (21 edited files, 348 files in all) is saved in local branch `backup/main-folder-full-2026-11-15` (`a73869a`), not pushed because it holds lead contact details. Work that exists only in that snapshot: local trades directory mode (edits to `AccessPanel.tsx` and the shopper app) and the retailer country picker. Still loose in the folder, not in git: `plan.md` (90-day plan), `handoff.md`, `marketing/outreach-bot/`, `marketing/london-leads/`, `artifacts/`, three logo tool folders, the `watch` and `video-edit` skills, two orphan `Directory.tsx` files and migration `20261031120000`. The 5 old commits from local `main` are in `backup/local-main-2026-11-15`.
- **Branches with work whose status the owner has not confirmed:** `claude/reel-preview`, `claude/integration-review`, `claude/whirl-audit`, `business-verification`, `claude/reel-pitch-80b83f` (owner-pitch landing copy and pitch scripts, uncommitted, conflicts with the live landing page).
- About 50 worktrees exist under `.claude/worktrees/`; around 14 had uncommitted files on 2026-11-15.
- Cold outreach bot (`marketing/outreach-bot/`): built, 63 shops emailed in earlier batches, nothing sent by the bot. Online version on branch `claude/outreach-online` (2026-11-18 entry, now in `docs/handoff-archive/2026-11-21.md`), not shipped. Two outreach designs disagree; `plan.md` task T8 is a stop gate for all outreach.

## 6. Lessons already paid for

| What was tried | Result |
|---|---|
| View-based map markers on Android | Clipped to a corner under the New Architecture. Android pins are PNGs from the `map-pin` function; iOS keeps the view pin. Change pin design in both. |
| `try/catch` around `require()` of a missing native module | Android crash loop (7 Oct). Check `requireOptionalNativeModule('Name')` first. Test: `apps/shopper/location-guard.test.mjs`. |
| `eas update` without `--environment production` | Every phone showed "App configuration needed" (19 to 20 Oct). |
| `eas update --platform all` | Fails on web bundling of react-native-maps. |
| OTA published for one app version only | Phones on the other version never got it. |
| Republishing a crashing OTA on production to capture a log | Crash was live for everyone for about 40 minutes. Use a preview build. |
| Judging features from the stale main folder | A duplicate points wallet was built and applied to production, then removed. |
| Grey map on the Play Store install | Maps key lacked the Play signing SHA-1. It needs three: upload, Play, EAS preview. |
| App Store submission | `eas metadata:push` fails while the version is live (set `apple.version` in `store.config.json` first); an outdated Paid Apps Agreement blocks "Add for Review"; an empty copyright field only says "Version is not ready"; expedited review was already tried, do not suggest it. |
| Nominatim geocoding from the Business app | 403 without a custom User-Agent header. |
| Reel-lessons sessions built on a branch 102 commits behind | Most had to be redone. |
| Looks the owner rejected | Owner dashboards flattened to one card style ("boring", colours restored); an admin redesign with colour blobs and gradient chips ("AI slop"); every AI-generated logo direction. |
| Business app on an emulator | Failed: Expo Go version mismatch, JDK too new. |

## 7. Key details

- **EAS:** not installed globally. Run `npx --yes eas-cli@24.11.0 ...` from the app folder, in PowerShell. Channel and branch are both `production`. Runtime version equals the app version.
- **Project IDs:** shopper `474f40e3-c739-4317-8a94-12a73795ef04`, Business `de0702d2-219a-435b-8577-81546c5a097f`. App Store IDs: shopper `6809930346`, Business `6813259329`.
- **What a phone is served:** GET `https://u.expo.dev/<project id>` with headers `expo-runtime-version`, `expo-channel-name: production`, `expo-platform`.
- **Rollback, one step:** republish the previous update group. Group IDs for every release are in the archive.
- **Rollback, all the way:** `npx eas-cli@24.11.0 update:roll-back-to-embedded --branch production --runtime-version <version> --platform <android|ios>`. This drops everything since the store build, including dark mode and Whirl.
- **Ask Whirl kill switch, no app update needed:** set secret `WHIRL_ENABLED=false`.
- **Outage message:** edit `apps/web/public/status.json` and push.
- **Programme rules:** `packages/loyalty/src/programme-rules.ts` is copied byte for byte to `supabase/functions/_shared/programme-rules.ts`; a test enforces it. Change the SQL validator with them.
- **Errors worth recognising:** `App configuration needed` (OTA without env vars), `invalid_programme_rules`, `programme_locked`, `Version is not ready`, `Authorization failure` in `adb logcat` (Maps key). Postgres `23505` on `transactions_client_ref_key` counts as success.
- **Crash on Android:** owner enables USB debugging, then `adb logcat`, reproduce, search for `FATAL EXCEPTION`.
- **Dates:** Apple Sign-In secret expires 2027-03-10 (regenerate by hand). Apple Wallet pass certificate expires 2027-10-08.

## 8. Log (newest first)
### 2026-12-15 - Win-back QR accepted on the website scanner, plus a push when a coupon is issued - NOT shipped
- Bug: website Scan > "Redeem reward" only knew reward QRs, so a win-back QR (`loyaltyloop:winback:COMEBACK…`) showed "That QR code is not a Loyalty Loop reward." Fix: new `apps/web/src/lib/winback-qr.ts` (identical copy of the app files); `apps/web/src/lib/businesses.ts` adds `redeemWinbackCoupon` (RPC `redeem_winback_coupon(_business_id, _code)`) and `winbackCouponError` (same wording as the Business app); `apps/web/src/pages/owner/Scan.tsx` RedeemPanel checks the win-back prefix first (scan) and `COMEBACK` codes (typed; placeholder now "Reward or COMEBACK code"), success line "Win-back code accepted…". The two Add stamps/Add purchase scanners now say to switch to "Redeem reward" when shown a win-back QR.
- Checked, no change needed: Business app has one scanner (`apps/retailer/App.tsx` `parse`, camera at ~1517) and it already handles win-back QR and typed codes; the email QR (`send-winback-emails` line ~123) and shopper QR (`encodeWinbackQr`) use the same `loyaltyloop:winback:` format; sample values traced through the web parser.
- Push: `send-winback-emails` `sendOne` now, after a coupon is logged as sent (both "Send now" and the daily job; it is the only place coupons are created), inserts a `notifications` row kind `promo` ("<Shop> sent you a welcome-back reward" / "Open the app to use it…") and sends it with `sendPendingPushes` like `send-user-push`. `promo` obeys the shopper's offers switch; promo email opt-outs and demo accounts get no coupon, so no push. Tap opens the shop page (existing handler). No migration needed (`promo` is in `notification_kind`).
- Branch `claude/winback-qr-push`. Checks run: real `npm ci` (root and all three apps); `npm --prefix apps/web run build` passes (with placeholder VITE_SUPABASE_* values locally); `push.test.mjs` 4/4. Not run: the function under Deno, a real scan. Not checked on a phone.
- Next (owner yes for each): push the website to main; deploy `send-winback-emails`. No OTA needed (apps unchanged).
### 2026-12-15 - Table bookings phase 1 (request first, OpenTable-style) - NOT shipped
- What: shops (any category) can switch on table requests. Shopper shop page shows "Book a table" only when the shop's switch is on: a sheet with day chips, time slots (from opening hours, seats left per slot), party size and a note. Home shows "Your tables" as coloured cards with status and Cancel. Business Shop tab has a "Table bookings" tile (owner and staff): requests, today and coming-up as coloured cards with 2px borders; a sheet to Accept/Decline, then Seated/No-show/Cancel; owner-only switch and "Booking rules" sheet. Seated adds one stamp through the same `transactions` insert as a scan (client_ref = booking id); spend shops and non-members get no stamp and the owner is told why.
- Branch `claude/table-bookings-1f97c0` (reset to origin/main 55e2c98), NOT committed. Files: new `supabase/migrations/20261215120000_table_bookings.sql` (tables `table_settings`, `table_bookings`, read-only RLS; functions `set_table_settings`, `table_slots`, `request_table`, `my_table_bookings`, `cancel_table_booking`, `shop_table_bookings`, `respond_to_booking`, `mark_seated`, `mark_no_show`; settings row locked against overbooking); `supabase/functions/send-user-push/index.ts` (new `booking_notification_id` route); new `apps/shopper/src/components/TableBooking.tsx`, `apps/shopper/App.tsx`, `apps/shopper/src/components/HomeFeed.tsx` (new `bookings` prop); new `apps/retailer/src/TableBookingsPage.tsx`, `apps/retailer/src/owner-pages.tsx` (page `tables`), `apps/retailer/src/shop-pages.tsx` (tile).
- Push: notifications rows (kind `system`, link `table_booking:<id>`) sent via send-user-push with the vault `SHOP_REQUEST_NOTIFY_SECRET` (same as review prompts). Owner on new request and on a shopper cancelling a confirmed table; shopper on confirm, decline and shop cancel. No new enum value needed.
- Differences from the brief: shopper cancel is `cancel_table_booking` because `cancel_booking(uuid)` already exists for classes. "More ways to grow" no longer exists on main (removed in f882f56), so the tile sits beside Walk-past. A shop with no opening hours offers no slots (owner is warned on the page).
- Checks run: real `npm ci`; `npx tsc --noEmit` passes in apps/shopper and apps/retailer; `node --test supabase/functions/_shared/push.test.mjs` 4/4. NOT run: the SQL (no Postgres or Supabase branch used), the edge function under Deno, either app. Not checked on a phone.
- 2026-12-15 follow-up: reported lock bug in `cancel_table_booking` checked and not real: the booking is read (line 399) before the settings row is locked (line 404), then re-read `for update`. All functions take locks in the same order (settings, then booking), so no deadlock between them. Confirm/decline does not change seat counts (requests already count), so it needs no settings lock. No SQL change made. Supabase test branch NOT created: the create_branch call was refused by this session's permission check (auto mode), so the SQL tests were not run. Next (owner): allow branch creation in this session, or run the tests in another session.
- JS only in both apps (no package.json, app.json, lockfile or native change): OTA-able. Older app versions never call these tables. Apps hide everything if the migration is not applied.
- Order to release (each needs the owner's yes): deploy send-user-push, apply the migration, test on a Supabase branch or with a test shop, then commit, push, OTAs for every runtime.
- Next (owner): review and say yes to the steps above. Later phases not started: booking perks, deposits via Stripe, integrations.
### 2026-12-15 - Discover tab, phase 1 COMMITTED 7ae7d86 (not pushed, no migration, no OTA); welcome offer still design only
- Design doc `docs/design/discover-welcome-offer.md` (branch `discover-welcome-offer-design`, worktree `demo-mode-371420`). Owner decisions recorded in its section 9 ("Take recommendations").
- Phase 1, shopper app only, JS only (no `package.json`/`app.json` change): `apps/shopper/App.tsx` adds `ExploreTab` (tab id `explore`, labelled Discover) which takes the Map tab's place in the bottom bar (still 5 items). It has search, a map strip (taps open the full Map tab; Discover stays highlighted there; Android back from the map returns to Discover), category tiles in sage/peach/amber opening a `Sheet`, and automatic rails Trending (existing admin-picked `trendingShops`), Open now, New on The Loyalty Loop. States: skeleton while first loading, error tile with Try again, empty tile with "Ask a shop to join", location ask/denied line. New `src/discover-lists.ts` (+ `discover-lists.test.cjs`, 4 tests pass). `Business` type gains `created_at`. The old photo-feed `DiscoverTab` and `SHOW_DISCOVER_TAB = false` are untouched (kept for the video phase). The demo guide's "Open the map" still opens the Map tab.
- Checks: real `npm ci` in `apps/shopper`; `npx tsc --noEmit` passes; `node --test src/discover-lists.test.cjs` 4/4. NOT run in Expo, NOT checked on a phone, no screenshots (Expo web can't bundle react-native-maps).
- Known limits: the map strip centres on the first time it draws (it doesn't move when location arrives later); no offline note on the map strip itself (the app's outage banner and cached shops still show).
- Question 10 (pins): NOT done and cannot be done from postcodes. The two shops without coordinates are both "Meximo" (`a03299e0-9c8f-4ee4-a268-2fc804cdb7eb`, real, approval pending; `2be2fd59-4df4-4f94-8d0b-1289867d3188`, demo, approved) and both have no postcode and no address. The owner (or the shop) must set the pin in the Business app's map picker, or give an address; then the change is `update businesses set lat = <lat>, lng = <lng> where id = '<id>'`. Business dashboard nudge not built yet (Business app is outside phase 1).
- Next, each on the owner's yes: push to main; OTAs for shopper 1.0.1 to 1.0.4 (android and ios separately); then phase 2 (welcome offer migration + both apps).

### 2026-12-13 - Review prompt push about an hour after a card is used - LIVE (commit 5828e9a on main, function deployed, migrations applied, OTAs)
- What: about an hour after a shopper uses their card at a shop (any non-voided transaction), they get one push: "How was <shop>?" / "Tap to leave a quick review on The Loyalty Loop and Google ⭐". Tapping it opens the shop page and scrolls to Reviews. Reviews now has a "Review <shop> on Google" button: Google's write-a-review page when `businesses.google_place_id` is set, otherwise Google Maps searched to the shop's name and address. On 2026-12-13 none of the 4 approved shops had a place ID. Limit: one prompt per shopper per shop every 30 days, and none if they reviewed that shop in the app in the last 30 days. The push obeys no notification setting (same as other non-stamp, non-reward, non-offer kinds).
- Branch `feat/review-prompt`, not committed. Files: `supabase/migrations/20261213120000_review_prompt.sql` (new `sweep_review_prompts()`, service role only, plus cron job `review-prompt-sweep` every minute; looks at visits 60 to 75 minutes old; calls send-user-push with the existing `SHOP_REQUEST_NOTIFY_SECRET` from the vault); `supabase/functions/send-user-push/index.ts` (new `review_prompt_id` server route, sends only that unsent `review_prompt` row); `supabase/functions/_shared/push.ts` and `push.test.mjs` (push data now carries `kind`); `apps/shopper/App.tsx` (tap opens at Reviews, Google button, `google_place_id` on the Business type).
- Released with the owner's yes: send-user-push deployed (supabase CLI, `--use-api`); migration applied as `review_prompt`; then a fix applied as `review_prompt_kind` (file `20261213115900_review_prompt_kind.sql`): `notifications.kind` is the enum `notification_kind`, which lacked `review_prompt`, so the first cron run (15:15 UTC) failed with nothing sent. Runs from 15:23 UTC succeed. Lesson: check enum types, not only check constraints, before inserting a new kind.
- OTAs (production, `--environment production`, group IDs android / ios): shopper 1.0.4 `6cf404c3-69f3-4c76-8323-83d95448418f` / `66104e64-2982-4f6c-a4d0-60fe74cb0c92`; 1.0.3 `584ab3d0-809f-44fe-b1e7-55666e9a1c26` / `53a77e22-102c-45dd-ab21-c91e51ca09e4`; 1.0.2 `728857bc-0cf0-4cfa-9e56-7a12b8310e48` / `e2034fc4-dc4e-4615-94cd-5b8738ff1db2`; 1.0.1 `c566b54e-a82a-4622-bc8b-771fe849545a` / `93cddcac-9a74-4327-9414-f225e969af71`. Uploaded 1.0.1 ios bundle contains `tgukdabfvvoywawmzbdo` and `writereview`.
- Rollback: `select cron.unschedule('review-prompt-sweep');` stops the prompts. App: republish the 2346a7f groups (photo deck entry) per runtime and platform. Older app versions still open the shop page on tap, just not scrolled to Reviews.
- Checks run: `npx tsc --noEmit` in apps/shopper passed; `node --test supabase/functions/_shared/push.test.mjs` 4/4 passed. Live database read only: `google_place_id` readable by signed-in shoppers; the vault secret exists. Not run: the migration (not applied, SQL not executed), the function under Deno, the app. Not checked on a phone.
- Not yet seen end to end: as of 15:27 UTC no review_prompt row exists (no card use in the 60 to 75 minute window). Next (Claude, next session): after the next real card use, check `notifications` for a `review_prompt` row with `push_sent_at` set and no `push_error`. Owner: open the app twice; tap a review prompt when one arrives.

### 2026-12-13 - Shopper shop page: "From the shop" photos are a swipe deck - LIVE by OTA (commit 2346a7f on main)
- What: the members-only "From the shop" photos were a long vertical list of tall cards. They are now a stack: the top photo can be swiped left or right (it tilts and flies off), the next one moves up, and the swiped photo goes to the back so the deck loops. Counter "01 / 05" and the shop name stay on the card; the top card says "Swipe for more" when there is more than one photo. One photo shows on its own with no swipe. Screen readers can move to the next photo with the adjust action. Subheading now says "Swipe through their latest moments".
- Commit 2346a7f pushed to main.
- OTAs (owner's yes, production, `--environment production`, group IDs android / ios): shopper 1.0.4 `139c9e36-cbd6-46fb-a29f-d02b0b46295a` / `edaa24b8-4aa6-49e7-8721-431f7756c16a`; 1.0.3 `6b00f3fe-acad-4613-8c16-bfe79fb9bf2c` / `213e043b-e3c4-4afe-a48d-c1bcf8f6604e`; 1.0.2 `56d514f7-1e23-45b3-ac9d-f6f10b17e049` / `afd834ea-3515-47e7-b589-08bb8719e960`; 1.0.1 `3c5afaf6-b2f0-45f3-8d8f-9e7be3939227` / `d788783b-57db-4279-882d-817130e81151`. Rollback: republish the f046f3d groups (entry below) per runtime and platform. Files: new `apps/shopper/src/components/PhotoDeck.tsx` (gesture-handler Pan + Reanimated, the same libraries as `Sheet.tsx`); `apps/shopper/App.tsx` (ShopDetail uses it; unused `shortsFeed` style removed).
- Horizontal swipes only start after 12 px sideways and give way after 14 px up or down, so the page still scrolls normally over the deck.
- Checks run: `npx tsc --noEmit` in apps/shopper passed. Not run: the app. Not checked on a phone (swipe feel, flicker when a card goes to the back).
- JS only (no new packages): can ship by OTA.
- Next (owner): open the app twice, then swipe the photos on a shop you have joined.

### 2026-12-13 - Shopper shop page: star rating and review count in the top line - LIVE by OTA (commit f046f3d on main)
- What: the top line of the shop's card page now starts with "★ 4.6 · 12 reviews", followed by the category and open status. The old "Rating" row under the card is removed; it showed the count twice ("★ 4.6 (12) (12)"). Nothing is shown until the shop has a review. The rating comes from the reviews loaded on the page, so it updates when someone posts.
- Commit f046f3d pushed to main (branch `feat/card-page-rating`). File: `apps/shopper/App.tsx` (ShopDetail). Business app not touched.
- OTAs (owner's yes, production, `--environment production`, group IDs android / ios): shopper 1.0.4 `93190467-ae85-4e88-95f2-2a1e006ac135` / `53172959-1069-415b-b9b4-32e76453d90c`; 1.0.3 `2c3c47f8-aefd-4ffa-b006-3a20d9b6371c` / `aa5d0cfa-f691-4ae0-80e9-8bc4627a29a9`; 1.0.2 `fdc5a26c-1998-4e54-bf05-88199c443217` / `26ef8fae-b095-44c0-8ae3-6b6aa0259add`; 1.0.1 `16f69bdc-6c1f-497f-ba13-dfe89f145d2f` / `867b961f-5071-4914-89c7-ecaa673d0596`. `eas update:list` shows all 8 on production. app.json restored to 1.0.4.
- Bundle check: the last export (1.0.1 ios, Hermes bytecode) contains `tgukdabfvvoywawmzbdo`. The new label text could not be found by text search in the bytecode, so the new code in the bundle is not confirmed that way.
- Rollback: `npx --yes eas-cli@24.11.0 update:republish --group <previous group> --branch production` per runtime and platform; previous groups are in the f882f56 entry.
- Checks run: `npx tsc --noEmit` in apps/shopper passed. Not run: the app. Not checked on a phone. The top line is one line in small capitals; the rating comes first so a long category or opening-hours label is what gets cut off.
- JS only: can ship by OTA.
- Next (owner): open the shopper app twice, then look at a shop that has reviews.

### 2026-12-09 - Removed: shop page and card designer redesigns, free classes, join page/embed/developer page - LIVE (website and OTAs, commit f882f56)
- Owner's yes (relayed by the main session) for commit, push and every OTA. Pushed f882f56 to main; Vercel deployed. Checked live: `/card/test-shop` and `/developer` show "Page not found", `/embed/*` files gone, home and `/legal/terms` load, both `.well-known` files still served as JSON.
- OTAs (production, `--environment production`, one at a time, runtime read each time; group IDs android / ios): shopper 1.0.4 `f08262d3-3c43-4d46-8acc-b5f1a13217c3` / `af8fa3aa-ad4a-4c35-9815-a114196299dd`; 1.0.3 `460e79d7-0123-41a4-a875-3c5951b6ca83` / `0125e8dc-8155-417f-b6fc-10aaddf456c0`; 1.0.2 `6d4b16c6-1f4d-4aa6-9402-c0971bfe8035` / `ede3b055-c5f9-4726-b7e6-8d4bde3fe88c`; 1.0.1 `7cbc4f42-b31d-4008-a16d-352a538ff893` / `44df893c-748a-4e67-919e-4baae3d659ab`. Business 1.0.2 `253088a0-6adf-4548-a36b-c8a2c99a1754` / `30d6fd4a-9295-4d02-9f25-faa92e3694e4`; 1.0.1 `7305c04c-3759-4229-9acc-a3e4d83d7103` / `a9d5b930-36a6-4983-8d21-2b69508cdca3`. 1.0.4 was published on purpose: the accidental 2026-12-08 1.0.4 update carried the redesign code. app.json restored to 1.0.4 / 1.0.2 after each (git clean).
- Bundle check: all 12 runtimes serve the new update IDs. Launch assets return 403 from the CDN, so instead the uploaded 1.0.1 ios bundles (shopper and Business) were hashed and match the live manifest hash byte for byte; they contain `tgukdabfvvoywawmzbdo`, the kept "Shop not found" deep-link text, and no class RPCs, "More about this shop" or "Share link and button". Android bundles were not hashed (dist only keeps the last export).
- Rollback: `npx --yes eas-cli@24.11.0 update:republish --group <previous group> --branch production` per runtime and platform. Previous groups: shopper 1.0.1 to 1.0.3 in the 521d000 entry below, 1.0.4 `48c97654-2e3d-40c7-a22a-272b5d2b1f4e` / `dcb7c01c-42f2-4863-b53c-7a8b184579ea`; Business in the 8471d82 entry below. Website: `git revert f882f56` and push.
- Next (owner): open each app twice and look at a shop page, the Business Shop tab and the card designer. Decide later whether to drop the unused class tables, `send-class-reminders` and `join_source`.
- Owner asked to remove these and to let Claude commit, push and publish. Reverted (code only): 2cb61f5, 8471d82, 521d000, 85884b1, dfb1dde, e0c8e47 (shopper shop page, Business Shop tab and card designer back to their state before 2026-12-08's redesigns); b2979c6 (all class UI in both apps, `send-class-reminders` source and its config.toml entry, class tests); 74ba89a, 9c4e3ca, 044d9f1 (website `/card/<slug>`, `/developer`, embed files, owner Join button card, Business "Share link and button" row; poster QR back to the old link); the `/card/` phone-gate exemption of 5660ecf.
- Kept: dropdowns for birthday and opening hours (4558766), legal fixes, sign-up keeps the shop (for `/dashboard/shop/` links), home card count, Customers tile, Firecrawl, API keys. Native state frozen: shopper deep-link code (1e96b86), app.json, `apple-app-site-association`, `assetlinks.json` and their vercel.json headers, build numbers. No package.json, app.json, lockfile or native change. Migration files `20261209100000_class_booking.sql` and `20261208120000_memberships_join_source.sql` stay so the repo matches the database.
- What a `/card/<slug>` link does now: shopper 1.0.4 installed opens the shop in the app (deep link kept). Without the app, or on 1.0.1 to 1.0.3, the website opens: a phone is sent to the app store by the app gate (no longer exempt), a desktop sees the Not found page.
- Live but unused in Supabase (NOT touched, owner decides): tables `shop_classes` (1 row) and `class_bookings` (2 rows) with their RPCs; edge function `send-class-reminders` (v1, deployed); `memberships.join_source` column and trigger (1 row set). No cron job for classes exists.
- Checks run: `npx tsc --noEmit` in apps/shopper and apps/retailer pass; `npm --prefix apps/web run build` passes (with placeholder VITE_SUPABASE env values, compile check only). Leftover grep: only the kept deep-link code, app.json and AASA mention `/card/`. NOT checked on a phone.
### 2026-12-09 - Shopper shop page rebuilt as a one-screen pass with a "More about this shop" sheet - LIVE by OTA (commit 521d000 on main)
- Changed (`apps/shopper/App.tsx` only): the page is the shop card (QR, stamps, code, next reward; rating now in the line under the name) plus one button. The button opens a sheet with a list (Info and opening hours, Photos, Reviews, How it works; members also see Wallet and the News switch); each entry opens its own page inside the sheet with a back arrow. Replaces the tabs and calm-sheet versions below. Owner chose "option A" from three mockups.
- OTAs (owner's yes, production, `--environment production`): shopper 1.0.3 android `d8e21d19-21a0-4d98-964d-e95c3a3dd7af`, ios `d3f2bcc3-cdc3-4bdd-8b0b-ac1adad08b79`; 1.0.2 android `b6b242b9-60fe-4681-90d6-2705163be746`, ios `e3ff2707-b0a6-4d27-b168-e08126bf253e`; 1.0.1 android `522ee686-b9cf-4373-aefe-78a18d1972ea`, ios `abe3205c-a540-4262-85ff-35710d5736c0`.
- MISTAKE, said plainly: two publish scripts ran at once and raced on the temporary app.json version. Extra updates went out: duplicates for runtime 1.0.1 (android `e4d3959d-9746-47fa-b392-ec87d04ac23d`, ios `79f3df9e-1c9c-4586-99a4-8fc6b67efb38`, same code, harmless) and UNINTENDED updates for runtime 1.0.4 (android `48c97654-2e3d-40c7-a22a-272b5d2b1f4e`, ios `dcb7c01c-42f2-4863-b53c-7a8b184579ea`). 1.0.4 is not on phones yet; when it is released it will pick up this same code. Same code as main, so not harmful, but 1.0.4 is no longer "never published". app.json was restored to 1.0.4 (checked clean). Lesson: run publish scripts one at a time and read the runtime version printed for each.
- Checks run: `npx tsc --noEmit` passes. NOT checked: bundle contents, nothing seen on a phone (shopper cannot run in a browser); the tall sheet size/scroll, map in a sheet, review box with keyboard, Classes booking flow from the sheet.
- Rollback: `update:republish --group <previous group> --branch production` (previous groups in the calm-sheet entry below).
- Next: owner opens a shop page after the second launch and says what is still wrong (owner).
### 2026-12-09 - Business Shop tab simplified (Classes hidden under More ways to grow) - LIVE by OTA (commit 8471d82 on main)
- Changed (`apps/retailer/src/shop-pages.tsx` only): four tiles (Programme, Design your card, Staff, Reviews); QR poster and Share link are now plain rows (tour IDs kept); Walk-past offer and "Classes and tastings" sit behind a collapsed "More ways to grow" row, so a cafe never sees Classes unless it opens it.
- OTAs (owner's yes, production, one platform at a time; group IDs): Business 1.0.2 android `68c1c401-3986-4a24-868e-5e779e520694`, ios `1bc383e3-7938-4649-8911-679ad6764d47`; 1.0.1 android `9114f745-a75e-4636-9920-3bef12ca3925`, ios `3894b3df-2a35-4f48-ace5-01fbe6300235` (1.0.1 published by temporarily setting `app.json` version to 1.0.1, restored, not committed). Shows on the second launch.
- Checks run: `npx tsc --noEmit` passes; manifests are served on both runtimes. NOT checked: bundle contents (launch assets return 403, same as the 2026-12-08 note), nothing seen on a phone.
- OPEN: owner may want Classes shown automatically for gym or studio categories. Rollback: previous Business groups in the 2026-12-08 entries, `update:republish --group <id> --branch production`.
### 2026-12-09 - Business app card designer: pinned preview, tabs, pinned Save - LIVE by OTA (commit 2cb61f5 on main)
- Before / after: the "Your shop design" screen was one long scroll (preview at the top, about 12 option groups, Save at the bottom), so after changing something low down the owner had to scroll back up to see it. Now the live card preview sits pinned under a slim header (the real card at phone width, scaled to 62%, with "Replay opening"), a four-tab row sits under it, and only one tab shows at a time: Start ("Design it for me" as the big first button, suggestion preview, templates as one sideways row), Look (background, photo, card and gradient colour, typography), Card (stamp icon, layout, logo position, when the card opens with the reduced-motion note), Images (Storefront preview, Shop logo, Cover image, unchanged). Save card design (with Discard when changed) is pinned at the bottom above the tab bar. Helper text cut to one short line each.
- Not changed: what is saved, the design model, `suggest-card-design`, the save / photo / Design-it-for-me code, the Images sections' behaviour.
- Files: `apps/retailer/src/CardDesigner.tsx` (new layout, new props `onBack`, `imagesContent`), `apps/retailer/src/owner-pages.tsx` (`BrandingPage` passes the three image sections as the Images tab; its old `PageHeader` is gone), `apps/retailer/App.tsx` (the `branding` page renders in a non-scrolling `View`, `styles.pinnedPage`, instead of the app's outer scroll view; every other page is untouched). JS only, no package.json, app.json or native change.
- Checks run: real `npm ci`; `npx tsc --noEmit` in apps/retailer passes. NOT run: the screen on a phone, emulator or Expo web (no screenshot taken); keyboard behaviour with the colour field; small phones and large text; dark mode; Android back; photo upload; Save. Unseen risks: preview scale looks too small, bottom padding (104) not matching the floating tab bar height.
### 2026-12-09 - Shopper shop page: calm neutral sheet under the card - LIVE by OTA (commit 85884b1 on main)
- Changed (`apps/shopper/App.tsx` only): the tabs and their content sit on one plain rounded sheet in the app's normal colours (dark mode aware), no shop wash, pattern or font under the card. The card and backdrop keep the shop's design. Wallet and News became plain rows; tab underline is neutral. Owner said some shop pages looked busy.
- OTAs (owner's yes, production, `--environment production`, one platform at a time; group IDs): shopper 1.0.3 android `f6baed09-1942-4ca1-bbd4-fc4c375b8e46`, ios `6448e7c7-8d1c-4e15-9f7d-278bd189b356`; 1.0.2 android `929f29fe-f3b2-4109-8bf6-a03665cc7463`, ios `371e1561-0f7a-450d-ad22-821623b91323`; 1.0.1 android `b44edea5-7f4a-48ea-8b92-a9113310b290`, ios `cf5326de-0831-40b1-8a2d-468d87e008b1`. 1.0.4 NOT published. Shows on the second launch.
- Checks run: `npx tsc --noEmit` passes. NOT checked: bundle contents, nothing seen on a phone or emulator (shopper app cannot run in a browser).
- Rollback: `update:republish --group <id> --branch production` with the previous groups (tabs entry below).
- Next: owner looks at a busy shop and a calm shop after the second launch and says what is still wrong (owner).
### 2026-12-09 - Shopper shop page tabs (Card, Info, Photos, Reviews) - LIVE by OTA (commit dfb1dde on main); owner still unhappy with busy shop designs
- Changed (`apps/shopper/App.tsx` only): under the card, a tab row. Card = stamps, rewards, How it works, Wallet/News, classes; Info = map, Directions/Call/socials, hours; Photos = two-column grid; Reviews = rating, write box, list. Tabs with nothing to show are hidden. Replaces the compact-sections version of the entry below.
- OTAs (owner's yes, production, `--environment production`, one platform at a time; group IDs): shopper 1.0.3 android `dedfee41-910c-40b8-bb7d-d4da61169cbc`, ios `00f1f2c0-cbb0-433a-9fe5-1e2248f3f673`; 1.0.2 android `345f4a57-af28-4712-b059-d22e9356d74d`, ios `1e8e78a5-f4fe-426b-9fbd-4c3fbaf80abf`; 1.0.1 android `02cd8a8c-cd58-46c2-bad5-63d65d818e5a`, ios `bcc95984-0da9-4606-8118-927bc94bfeb8`. 1.0.4 NOT published. Shows on the second launch.
- Checks run: `npx tsc --noEmit` passes. NOT checked: bundle contents, nothing seen on a phone or emulator.
- OPEN: owner says some shop pages still look busy (likely the shop's own design wash and colours, not the layout). Needs a screenshot of a good page and a busy one. Rollback: previous groups in the entry below, `update:republish --group <id> --branch production`.
### 2026-12-09 - Shopper shop page made shorter (Visit card, photo row, collapsed reviews) - LIVE by OTA (commit on main)
- What changed (`apps/shopper/App.tsx` only): map, call/social list and opening hours became one "Visit" card (map 120px, Directions / Call / social pills, hours on one line that expands). Photos are a sideways row of small cards. Reviews: rating and count in the heading, "Write a review" button opens the box, two reviews shown, "Show all N" for the rest.
- OTAs (owner's yes, production, `--environment production`, one platform at a time; group IDs): shopper 1.0.3 android `4a88bb9a-4292-483f-b370-a9f69a4df4ae`, ios `9d2eaed4-e5c4-4756-8bab-a0a8dece7719`; 1.0.2 android `f1c769b5-429a-4f6c-bc91-84a2abf4fb50`, ios `3ec1de10-08b8-40c3-abf1-393750e17658`; 1.0.1 android `104b195b-24b3-417f-bd30-1bb2861831cb`, ios `c889fb05-e29c-4827-b054-4140b366aebb`. 1.0.2 and 1.0.1 by temporarily setting app.json version (restored). 1.0.4 NOT published (not released yet). Update shows on the second launch.
- Checks run: `npx tsc --noEmit` passes. Checked that the production channel serves update `01a25797-...` (1.0.3 android) to a phone-style request. NOT checked: bundle contents (asset download returns 403 without credentials), nothing seen on a phone or emulator, Business app untouched.
- Pushed to main after the owner's yes, so the next OTA from main keeps this change.
- Rollback: `npx --yes eas-cli@24.11.0 update:republish --group <previous group> --branch production` per runtime (previous groups: 2026-12-09 class booking entry), or `update:roll-back-to-embedded`.
- Next: owner looks at a shop page on a phone after the second launch; Claude pushes the branch on the owner's yes.

## 9. Archive

- `docs/handoff-archive/2026-11-15-main.md`: the full log as it was on `main`, September to 15 November 2026.
- `docs/handoff-archive/2026-11-15-main-folder.md`: the main folder's copy from the same day. It differs: it has local-only entries (card design, trades directory, logo work, outreach bot, 90-day plan) and lacks some of main's.
- `docs/handoff-archive/2026-11-21.md`: the whole file on 21 November 2026, with every log entry from 15 to 21 November (email codes, outreach bot online, website unslop, clean-ups).
- `docs/handoff-archive/2026-11-22.md`: the whole file on 22 November 2026, with every log entry from 21 to 22 November (birthday rewards, opening hours, offline stamps, card designs, toggles, OTAs).
- The two 2026-11-15 files mention Codex throughout. Codex is gone; read those entries as history.
- `docs/handoff-archive/2026-12-09.md`: the whole file on 9 December 2026, with log entries from 7 to 9 December (shopper shop page passes, free classes, join links, legal round 2, Demo Mode, verification).
- `docs/handoff-archive/2026-12-07.md`: the whole file on 7 December 2026, with log entries from 22 November to 1 December (card designer OTAs, marketing pack v2, website restyle, outreach call list, legal pages, verification, wallet passes).
- `docs/handoff-archive/2026-12-09.md`: the whole file on 9 December 2026, with log entries from 1 to 9 December (demo mode, class booking, join page and embed button, shopper deep links, legal fixes, shop page redesigns).
