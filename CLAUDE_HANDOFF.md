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
- Publish every OTA for shopper 1.0.1, 1.0.2, 1.0.3 and 1.0.4, and Business 1.0.1 and 1.0.2 (the review versions get OTAs too, so they are current when approved). Latest OTA: 2026-12-15 (afternoon), both apps, every runtime (shopper 1.0.1 to 1.0.4, Business 1.0.1 and 1.0.2), all from main 8c61add (wheel pickers, booking kinds, table booking emails, website booking API, wallet badges, bigger Hold button, used offer hidden, sheet panel and drag fixes; IDs in the log; every runtime and platform runs the same code). Previous OTA: 2026-12-15 morning from 5bb5943. Before that: 2026-12-09 from f882f56 (classes, join page and the 2026-12-08 shop page/designer redesigns removed; IDs in the log). Older OTA (2026-11-22, Business only: colour wheel in card designer from bb7b1fc; Business 1.0.2 and 1.0.1 are now one release ahead of the shopper app, which was not touched; IDs in the log). Earlier OTAs (2026-11-22, card page layout and win-back QR coupon from f2130a8, all update IDs in the log; every app version on phones is on the same main code): see log. Earlier OTAs (2026-11-22, card tiles, lag fix, photo cards, card designs, auto card colour from f198f99): see log. Earlier OTAs (2026-11-22, free birthday item from c58d7ef): shopper 1.0.3 `22b2ce31` / `a79bf80d`, 1.0.2 `e155ad0e` / `1a924080`, 1.0.1 `2ef5107f` / `e172315a`; Business 1.0.2 `5da220e6` / `a35944f4`, 1.0.1 `efd6a0b5` / `1fc49276` (android / ios). Earlier OTAs (2026-11-21, birthday rewards from 04dc5f9): shopper 1.0.3 `0d58e419` / `727c71b5`, 1.0.2 `d6e09b7d` / `4480f74c`, 1.0.1 `f5d3b503` / `15317d61`; Business 1.0.2 `313fa5b9` / `466cdc38`, 1.0.1 `fa4316cb` / `d5a731c3` (android / ios; automatic win-back from 2824456). Every app version on phones now runs the same main code (shopper 1.0.3 also picked up card-to-page with this release).
- Shopper 1.0.4 (shop join links, 2026-12-08): Android versionCode 137 submitted to Google Play; iOS build 21 SUBMITTED FOR REVIEW 2026-12-08 (status Waiting for Review; auto-release after approval, What's New text rewritten by Claude). 1.0.4 is a new runtime version: it needs its own OTAs after release (android and ios separately). Play App Signing SHA-256 still missing from `assetlinks.json`.
- Waiting for the next native build: predictive back and blurry image placeholders (2026-11-07 polish entry). Icons, splash, dark-mode native half and walk-past are already in the builds in review.
- Shops use stamps by default. Programme types live: `stamp_legacy`, `spend_threshold`, `tiers`, `points`, `custom` (AI-designed).
- Parked: Fidel card linking (hidden in the shopper app; spec in `ARCH_PLAN.md`), SumUp till link (live, only Test Shop connected), WhatsApp.
- Real usage on 2026-11-15: 7 approved shops including test shops, 6 memberships.

## 2. What is live

**Website** (`apps/web`): shopper pages, owner dashboard, admin at `/access` (rebuilt 2026-11-15), AI programme builder, "Try it" demo on the home page, dark mode, outage message (`apps/web/public/status.json`), phone visitors offered the app or the website (`src/components/mobile-app-gate.tsx`; phone-only web pages go in `WEB_ONLY_PATHS`), release-email admin tab (`/access?view=release-emails`).

**Email codes (2026-11-21):** sign-up and password reset use a 6-digit code typed in the app or website, not a link, everywhere. Supabase templates show the code and keep the link as a fallback (source in `supabase/templates/`). Email OTP length 6, expiry 3600 s.

**Both apps, by OTA:** design-audit fixes of 2026-11-17 (released 2026-11-21), dark mode, Whirl mascot and Ask Whirl assistant, stronger haptics, typo-tolerant search, outage banner with saved home screen, keyboard-aware text boxes, branded pop-ups (`showAlert`), AI programme builder, birthday rewards (bonus stamps/points, or a free item the shop names: `businesses.birthday_bonus` / `birthday_reward_item`).

**Shopper app:** whole-page map tab, quick cards and live balances on home, custom card designs, win-back coupons.

**Business app:** opening-hours editor (2026-11-21), stamps saved on the phone without signal and sent later (2026-11-21), app-first onboarding, map pin picker (OpenStreetMap tiles, no native map), QR poster, Help and FAQ, delete or hand over shop, business verification screens (shadow mode).

**Table bookings (2026-12-15):** shops can take tables, classes or appointments (Booking rules, kind), shoppers get push and email, staff see a booking when they scan the customer QR, and a restaurant's own website can take bookings through `booking-api` and the embed widget (key made in the owner site under Tools > Website booking).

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
### 2026-12-17 - Wallet badge moved under the QR code, centred (shop page) - LIVE, nothing seen on a phone
- What: on the shop page the Add to Apple/Google Wallet badge now sits centred inside the white code tile, directly under the QR, instead of in the row list below. Commit `02d033c` on main. Shopper only; JS only. `npx tsc --noEmit` passed. Not checked on a phone (tile height grows by about 64 pt; Tip text now sits under the badge).
- OTAs (production, `--environment production`, one platform at a time; group IDs android / ios): shopper 1.0.4 `1f6f64c9-a3e8-429c-b562-4ec38919c118` / `49fe95a7-8c7d-4871-b3ac-0d7ab176ed1a`; 1.0.3 `28b386a6-7143-4341-85d6-f6e67147404c` / `6ce64d00-63f5-4c9f-9e12-0f7d719eb632`; 1.0.2 `7a4c84a8-1caf-4958-a8e8-fa49d8bee4c7` / `16ed87cb-82cf-4691-a44b-9374e43e1793`; 1.0.1 `d99886fc-d71f-4712-bc56-f06a3e10e0ed` / `c8ef8432-a1ff-4380-9d2e-0d6bdae099e6`. Older runtimes used a temporary app.json version, restored. Bundle download check not done (asset CDN 403).
- Rollback: republish the 2026-12-15 official-badge groups (entry below) or `update:roll-back-to-embedded`.

### 2026-12-17 - Phone gate lets visitors choose app or website (no auto-redirect) - LIVE, checked with Playwright mobile UAs, not on a real phone
- What: `apps/web/src/components/mobile-app-gate.tsx`: removed the auto-redirect timer, `REDIRECT_DELAY_MS` and `REDIRECTED_KEY`. Sheet now says "Choose how to continue" / "{app.name} works great as an app, or you can carry on in your browser." with two equally sized buttons: primary "Open {store}" and secondary "Continue on the website" (existing session dismissal / `?web=1`). Business vs shopper app detection, `WEB_ONLY_PATHS`, crawler exclusion and animation unchanged. Header comment updated.
- Branch: `claude/mobile-gate-choice` from origin/main a5af5d3. Commit: `0e1c52d` on main (JS website only; no OTA, no app change).
- Checks run: `npm ci` (root and apps/web), `npm --prefix apps/web run build` (tsc -b + vite build) passes, using dummy `VITE_SUPABASE_*` values because none were available here. NOT run: any phone or emulator, live-site check on a mobile user-agent.
- Live check run: https://www.the-loyalty-loop.com with Playwright iPhone 13 and Pixel 7 UAs: sheet shows "Open App Store/Google Play" and "Continue on the website"; URL stayed on the site 4s after load (no auto-redirect). NOT checked: a real phone, the ?web=1 / dismiss flow, a Business page.
- Next (owner): open the site on a real phone and tap both buttons.
### 2026-12-15 - "Book a table" sheet panel fixed, and Sheet can no longer render a style without a background - LIVE, not seen on a phone
- What: the shopper's Book a table sheet passed `sheetStyle={ maxHeight: '88%' }`, so the default panel never applied and it looked see-through. `TableBooking.tsx` now has theme background, 28px top corners, a grab handle (as in `Offers.tsx`) and bottom safe-area padding; the content already sat in a ScrollView. Both `Sheet.tsx` files (shopper and retailer) now put the default panel colour and corners under any `sheetStyle` that sets no backgroundColor (`StyleSheet.flatten`; arrays and undefined handled). Skipped when `backdrop={false}`: that is the full-screen camera sheet (`flex: 1`), which renders as before. Callers that set a background are unchanged; the grab handle still shows only when no `sheetStyle` is passed.
- Other pop-ups audited: the remaining `Modal` uses (ReceiptPrinter, RewardCelebration, SuccessCheck in both apps, retailer MapPinPicker and the Help modal) draw their own surfaces. None are sheet-like without a background.
- Commits: fix `e3652e7` on main; published from `11136d2` (contains the fix and the wallet badge commit `cbf25c5`). JS only; no package.json, app.json, lockfile or native change.
- Checks run: real `npm ci`, `npx tsc --noEmit` passes in apps/shopper and apps/retailer (rerun on 11136d2). Served updates verified via u.expo.dev for all 12 runtime/platform pairs: each returns the group below. NOT checked: any phone or emulator, dark mode on the sheet.
- OTAs (production, `--environment production`, one platform at a time, message "Book a table sheet panel + default sheet background fallback, with wallet badges (main 11136d2)"; android / ios): shopper 1.0.4 `0e7e72f0-2c1f-4550-8a5d-d542af58040f` / `02c4a59a-e63c-4ee1-b2c4-616de2ddda4f`; 1.0.3 `91b4d632-3314-4fcb-a136-0eb719dd7442` / `19eceda9-0c01-419d-b9f7-523486978045`; 1.0.2 `810e2fa5-92cf-44e4-a7a5-e401e9f9fea3` / `49cbfcf2-d10b-43f7-b5d7-bf0333702a06`; 1.0.1 `f498d0fc-29a6-4820-971a-3bea478360e7` / `18791279-2e23-498d-a9ff-b550254a79c3`. Business 1.0.2 `1cb4c739-86e0-4c33-a0a8-657f64e04455` / `eb974770-9fcf-41da-a132-d13858e34f63`; 1.0.1 `ef0d0655-96b3-41ce-95b6-05293babdb95` / `a9cebb5c-c158-4a06-ab24-0251a1482338`. Older runtimes used a temporary app.json version, restored (git clean).
- Mistake to avoid: two chats published at once and interleaved, so the wallet chat's cbf25c5 OTAs overwrote my first set (e3652e7) on some runtimes. An earlier script of mine also kept running after TaskStop. Before publishing, check no `eas update` process and no group in the last few minutes, and republish all runtimes in one pass from a commit that contains everything.
- Rollback: republish the previous groups. Wallet badge OTAs (cbf25c5) are listed in the entry below; the combined-release 8c61add groups are listed in its entry (shopper 1.0.4 `1fcdcbb4-484d-4651-b208-0ce8c6c129d9` / `3d23e93b-de2c-4820-96f5-919edd296a0b`, and the others there). Use `eas update:republish --group <id>`.
- Next (owner): open each app twice, open Book a table on a shop with bookings switched on, and check the panel, the handle and scrolling on a small phone.
### 2026-12-15 - Website booking API: SQL tests on production (rolled back) - checked
- Already live from the combined release 8c61add (function, migration `20261215160000_booking_api`, widget, dashboard card). This entry adds the tests that release did not run.
- Run on production in one block that always raised at the end, so nothing was kept (checked afterwards: 0 website bookings, no settings row left for the test shop; the 2 key rows now present were made by someone else). Used the shop Squeezed Balham with bookings switched on inside the test only. Passed: key lookup (right key finds the shop, wrong key finds nothing); slots (none for a past day); request ok, email lowercased, only the token hash stored, no user; duplicate `already_requested`; party over the limit `party_too_big`; bad email `invalid_email`; bad phone `invalid_phone`; off-grid time `shop_closed`; past day `outside_window`; seat cap `slot_full` (seats left 0, then 4 after a guest cancel); a booking read with the wrong token or another shop's key finds nothing; cancel with a wrong token `not_found`; the owner's list shows the guest name and "Website booking: email · phone"; owner confirm works; seated before the time `too_early`; guest cancels own request ok; anon and signed-in users cannot run `api_request_table` or `create_booking_api_key` or read `booking_api_keys`, service role can.
- Not checked: a real email through Resend; the widget on a live page; making a key signed in as an owner; the shop-cancel email path.
### 2026-12-15 - Official Add to Apple/Google Wallet badges (from the owner's SVGs) - LIVE, nothing seen on a phone
- What: shop page wallet button is now the official badge image on both platforms (iPhone: US/UK Apple badge; Android: enGB Google badge), rendered from the owner's SVG packs to PNG (`apps/shopper/assets/wallet/`). Replaces the screenshot-based badges shipped in 8c61add. Commit `cbf25c5` on main (from 574068a). Shopper only; Business untouched.
- JS only (images bundled). Checks: `npx tsc --noEmit` passed. Not checked: on a phone (badge size 158x50 iOS, 181x50 Android is a guess); Apple SVG has embedded shadow images, so the PNG was checked by eye only.
- OTAs (production, `--environment production`, one platform at a time; group IDs android / ios): shopper 1.0.4 `44d77ffb-9382-40fb-b5e7-235fc424e028` / `f7d98100-7f65-47a3-b677-abe52aa5b014`; 1.0.3 `b69fc6a6-5f3e-43c2-8fad-e666f86c163f` / `e3438ab8-e8e6-4e78-b7c7-17d8e5045e11`; 1.0.2 `4011dbd8-68c3-4e9d-a65e-1874dd679829` (second try; first failed on a temp cache permission error, nothing published) / `0e2e227a-88ed-41da-bcc0-1f916787016e`; 1.0.1 `320779d9-4233-4ec3-8bd4-3d71cb33392c` / `417342e6-6e67-4d95-b09e-e41cc1215aff`. Older runtimes used a temporary app.json version, restored.
- Verified: all 8 runtime/platform pairs return a newer update id from u.expo.dev on the production channel. NOT done: bundle download check (asset CDN returns 403).
- Rollback: republish the 8c61add groups from the entry below, or `update:roll-back-to-embedded` (drops everything since the store build).
- Next: owner looks at the shop page on both phones after the second app launch.

### 2026-12-15 - COMBINED RELEASE 8c61add: wheels, booking kinds, table emails, website booking API, wallet badges, hold button, hide used offer, sheet fixes - LIVE, nothing seen on a phone
- What: one merged commit `8c61add` on main (branch `release/combined-2026-12-15` merged claude/wheel-selectors, claude/booking-kinds, claude/table-booking-comms, fix/hide-used-quiet-offer, wallet-badges, hold-button-bigger, claude/booking-api on top of origin/main b568d1d, which already had the sheet drag fix 66089d7 and the default Sheet panel c65f492). Dropped: fix/sheet-default-background (duplicate). Conflicts: handoff entries (kept all), `TableBookingsPage.tsx` (kept the panel-fix ScrollView and booking-kinds wording `K.one`), `supabase/config.toml` (kept both function entries).
- JS only: no change to package.json, app.json, lockfile or native config. The two wallet badge images are bundled assets.
- Backend, in this order, all on production project tgukdabfvvoywawmzbdo: (1) function `send-table-booking-email` deployed (`--no-verify-jwt`, matches config.toml); (2) function `booking-api` deployed (`--no-verify-jwt`); (3) migrations applied in one transaction each and recorded in `supabase_migrations.schema_migrations` with the file's own version: `20261215150000_table_booking_emails`, `20261215140000_booking_kinds`, `20261215160000_booking_api` (applied in that order; booking_api migration was already renamed from 140000 to 160000 by its session). Function secrets SHOP_REQUEST_NOTIFY_SECRET, RESEND_API_KEY, RESEND_FROM_EMAIL exist (names checked, values not read).
- Overlap check: the three migrations redefine different functions (booking_kinds: request_table, cancel_table_booking, respond_to_booking; table_booking_emails: new trigger and member_table_bookings; booking_api: shop_table_bookings and new api_* functions). booking_kinds' bodies match the live ones apart from push wording. Guest rows (user_id null) are safe in the pushes (`table_booking_push` returns for a null user) and the comms email function (no profile, nothing sent); `mark_seated` on a guest gives no stamp.
- SQL test on production before applying: all three migrations plus a test script inside one transaction that always aborted (throwaway users and shop, nothing left; leftover check = 0 users, 0 shops). Passed: existing shops stay kind `table`; stranger and bad kind refused for `set_booking_kind`; request, accept, cancel give pushes worded "class"; the three emails and four pushes queued (rolled back, nothing sent); QR scan list works for staff and is refused for a stranger; API key create/list owner only; authenticated and anon cannot run `api_*` or read `booking_api_keys`; key resolves, 47 slots listed, guest booking works, duplicate refused, guest reads own booking only with the right token; shop list shows app and guest bookings; guest confirm queues the comms and guest-email calls. Not tested: a real email send, a real browser on a restaurant site with the widget.
- Security advisors after: no new anon warnings. New "authenticated can run SECURITY DEFINER function" warnings for `set_booking_kind`, `member_table_bookings`, `create_booking_api_key`, `list_booking_api_keys`, `revoke_booking_api_key` (each checks the caller inside; same notice as the other app RPCs) and an INFO "RLS enabled, no policy" on `booking_api_keys` (intended: only the functions reach it).
- Website: pushed to main; Vercel deployed. https://www.the-loyalty-loop.com is up, `/booking-widget.js` is served as JavaScript, and the live Tools chunk contains the "Website booking" page. Not checked: signed in as an owner.
- OTAs (production, `--environment production`, one platform at a time, never in parallel, from 8c61add; message "Combined release: wheels, booking kinds, table emails, wallet badges, hold button, hide used offer, sheet fixes (8c61add)"; group IDs android / ios): shopper 1.0.4 `1fcdcbb4-484d-4651-b208-0ce8c6c129d9` / `3d23e93b-de2c-4820-96f5-919edd296a0b`; 1.0.3 `e5206fa4-b396-46d0-9aa8-9e59a53da5ca` / `0052a259-d927-43cc-a7e8-f5910beb7775`; 1.0.2 `b0e5cc5d-77e4-4b34-b66b-d6da2e719256` / `80ccfab4-3e3f-45eb-8dc8-e07ed471b248`; 1.0.1 `4a5e209b-3da6-47b2-8272-38b79dd8c2ba` / `b3c28591-4caf-4c25-b211-786c8f6b8b67`. Business 1.0.2 `816200a1-aa9f-447d-b9b2-a51e34dd174a` / `7d623ea0-0bfc-443b-ad42-f7a0fb9040d7`; 1.0.1 `76708391-a4ef-4475-9eb0-84614fe3db32` / `63c761e9-11f4-4bf0-ba40-c0dd22170441`. Older runtimes were published with a temporary app.json version, restored (git status clean).
- Verified: for all 12 runtime and platform pairs, GET https://u.expo.dev/<project id> with the production channel headers returns the new update id with the publish time. NOT done: downloading the bundle to look for the Supabase ref and new strings (the asset CDN returns 403 to anything but the app).
- Rollback: republish the previous groups (the 2026-12-15 sheet-drag-fix entry lists them: shopper 1.0.4 `0cbaead2-…` / `4cb86826-…`, and so on; each group re-published as a new update) or `npx eas-cli@24.11.0 update:roll-back-to-embedded --branch production --runtime-version <v> --platform <android|ios>`. Database: the new column and tables are additive; booking kind defaults to `table`; old apps keep working. To stop the website API, revoke keys or remove the `booking-api` function.
- Not checked: anything on a phone (wheels, booking kinds in both apps, amber QR card, wallet badges, hold button, used offer hidden, sheet drag and panels); a real table-booking email; a real API key on a restaurant site; Apple/Google review rules for the wallet badges.
- Next (owner): open both apps twice (the update shows on the second launch) and try the points above; set a shop's booking kind in Booking rules; create a website booking key in Tools > Website booking.
### 2026-12-15 - Sheets without a panel (Table bookings "Booking rules") fixed in Sheet itself - LIVE (c65f492 on main; OTAs in the combined release 8c61add), not checked on a phone
- Bug: on Android the Table bookings "Booking rules" sheet had no background panel, so the page showed through the title, steppers and Save button. Same class of bug as the programme picker (8a7f022). Cause: `<Sheet>` with no `sheetStyle` rendered a bare view.
- Fix: `Sheet` (shopper and Business `components/Sheet.tsx`) now gives a default panel when `sheetStyle` is not passed: theme `colors.background`, 28px top corners, grab handle, bottom safe-area padding, max height 90%, overflow hidden. Callers that pass `sheetStyle` are unchanged. Backdrop, per-Modal GestureHandlerRootView, `expandable` and the shopper blur backdrop kept. The two Sheet.tsx files already differed (shopper has the blur backdrop and 44px drag area); only the panel addition is shared.
- Callers without `sheetStyle` (now covered): Business `TableBookingsPage` (detail and rules sheets), Business `DemoBanner`, shopper `DemoBanner`. Every other `<Sheet` in both apps already passed `sheetStyle`. `TableBookingsPage` detail sheet now sits in a ScrollView so a long note scrolls.
- Files: apps/retailer/src/components/Sheet.tsx, apps/shopper/src/components/Sheet.tsx, apps/retailer/src/TableBookingsPage.tsx. JS only.
- Checks run: real `npm ci`, `npx tsc --noEmit` passes in apps/retailer and apps/shopper. NOT run: any phone or emulator; small-phone scrolling of the 5-stepper rules sheet, dark mode, and the shopper DemoBanner look are unseen.
- OTAs: none published here. A separate release session will merge other branches on top and publish shopper 1.0.1 to 1.0.4 and Business 1.0.1 and 1.0.2 (android and ios) once. Until then phones still run 66089d7.
- Next (Claude, release session): publish the combined OTAs; (owner): open Table bookings, tap Booking rules, check the panel.
### 2026-12-15 - Sheet handle drag fixed on Android (own gesture root inside the Modal) - LIVE, not checked on a phone
- Bug: on the owner's Android phone the shopper Settings sheet opened about halfway and the handle did nothing (no drag up, no drag down to close; only the backdrop tap closed it).
- Cause (from reading code and react-native-gesture-handler 2.28, not reproduced on a device): Android draws a React Native `Modal` in its own native window, outside the app's root `GestureHandlerRootView` in `App.tsx`, so the handle's pan never fired. The drag-to-close pan had the same flaw; the expand logic from 5bb5943 was not the cause.
- Fix: `apps/shopper/src/components/Sheet.tsx` and the identical `apps/retailer/src/components/Sheet.tsx` wrap the Modal content in their own `GestureHandlerRootView` (`flex: 1`, no layout change). Commit 66089d7 on main, on top of 5bb5943. Every Sheet user gets it (offer claim, table booking, Quick cards, Ask Whirl, Discover category, Business sheets); none was exercised.
- Decision: expandable sheets whose content fits under the 60% cap still do not grow (nothing to reveal, only blank space); they open and dismiss. Settings opens at the cap, so it should grow. Change `midHeight >= midCap - 1` in `Sheet.tsx` if the owner wants short sheets to grow too.
- Checks run: real `npm ci` at the repo root, `npx tsc --noEmit` passes in apps/shopper and apps/retailer. No package.json, app.json, lockfile or native change. NOT run: any phone, any emulator.
- OTAs (production, `--environment production`, one platform at a time, sequential, message "Sheet handle drag fix: gesture root inside Modal, main 66089d7"; group IDs android / ios): shopper 1.0.4 `0cbaead2-2c30-4f39-80fe-aa9e9917f265` / `4cb86826-70c8-42be-9848-2781aa9e17f4`; 1.0.3 `e1b344a2-3c95-4098-b16e-683418f0a545` / `3c4efede-5fd8-4f7e-9837-00967b64d099`; 1.0.2 `33c0d606-3aab-4481-9c60-d6c956ec3b94` / `31d03c4c-a312-4a40-9f0c-c6dd6050d786`; 1.0.1 `af9f7b1e-6f71-49a7-9188-7833e0d94899` / `e4e71681-2412-49b6-bc44-0a743a9e5442`. Business 1.0.2 `488fe7cd-516a-4999-9274-1340bbc52f16` / `3c368144-25f3-450b-bc38-424f7cbed6ca`; 1.0.1 `8d9e2120-fa95-4baa-a525-5f0f98bf3afb` / `da153d54-771c-4dbf-8846-07939ff65fa5`. Older versions (1.0.1 to 1.0.3 shopper, Business 1.0.1) were published with a temporary app.json version, restored (git status clean).
- Verified: for all 12 runtime/platform pairs `https://u.expo.dev/<project>` (channel production) returns a manifest whose runtime matches, and `eas update:list` shows my groups as the newest per runtime and platform. NOT verified: bundle contents (asset CDN returns 403 without EAS access, so the Supabase ref and new-code text were not checked).
- Note: shopper 1.0.4 android has a stray earlier update with message "x" (`c92d8fd8-0d6e-4cb6-976c-ea338f959fc0`); it is superseded by newer groups and harmless.
- Rollback: republish the 5bb5943 groups from the entry below, or `npx eas-cli@24.11.0 update:roll-back-to-embedded --branch production --runtime-version <version> --platform <android|ios>` (drops everything since the store build).
- Next (owner): open each app twice (update shows on the second launch), then drag the Settings sheet handle up and down on the Android phone. If it still does nothing, tell Claude; the next suspect is the touch strip (44 px) being covered by sheet content.
### 2026-12-15 - Every app version re-published from one commit (5bb5943) - LIVE
- Why: earlier today several sessions published OTAs minutes apart from different commits. Each OTA is a full bundle and phones get only the newest per runtime and platform, so later ones overwrote earlier ones: Business served quiet-hour offers (25779fd, 01:32 UTC) without the programme sheet fix (8a7f022, 01:28 UTC); shopper iOS 1.0.1 lacked 617c844; shopper 1.0.2 to 1.0.4 ran 9668b91 from a branch that was not on main. An unexplained shopper 1.0.4 android update with message "x" (group `c92d8fd8...`) also existed.
- What: cherry-picked 9668b91 (Sheet drag handle up, opt-in expandable) onto origin/main ac5fff4 with no conflicts; its parent was exactly ac5fff4 and it already contains 8a7f022 and 617c844. Pushed to main as 5bb5943. Code is one commit for every runtime.
- Checks run: real `npm ci` at the repo root (the apps are workspaces; per-app `npm ci` leaves modules missing); `npx tsc --noEmit` passes in apps/shopper and apps/retailer. No package.json, app.json, lockfile or native config change since f882f56 (the 2026-12-09 OTA), so OTA is valid.
- OTAs (production, `--environment production`, one platform at a time, sequential, message "... main 5bb5943"; group IDs android / ios): shopper 1.0.4 `62851c24-b5f0-4424-89fa-8d6d1e36539d` / `49036ef3-67ce-430e-a728-a2f9088af12b`; 1.0.3 `a3a823e0-331e-416a-b97f-323b82936e55` / `729375a8-6545-4e2c-b900-b43998f386c3`; 1.0.2 `f4f0a313-90f1-4a15-8543-1bd91d77cd2a` / `203a552e-de96-448b-8771-f5c716389662`; 1.0.1 `7b0f7f4b-a1b8-44b3-b5ca-6e58a2bbc496` / `c7b46a20-419c-4b45-8153-94a798f3973c`. Business 1.0.2 `b7300de7-f562-4ebe-9129-c5e02257c8c2` / `75fe359c-5152-4b00-802e-f683115e78b0`; 1.0.1 `1e1aadb9-8d7b-4b2b-9801-f58cedcdad82` / `f245408e-1200-4101-b919-83c16518667a`. Temporary app.json version used for every runtime other than the file's own; restored, git clean.
- Verified: for all 12 runtime/platform pairs, `https://u.expo.dev/<project>` with channel production returned my update ID (all created 12:01 to 12:22 UTC); `eas update:view` on shopper 1.0.4 android shows gitCommitHash 5bb5943. NOT verified: the bundle contents (the asset CDN returns 403 without EAS access, so the Supabase ref and new-code text could not be checked); not run or seen on a phone.
- Rollback: `npx eas-cli@24.11.0 update:roll-back-to-embedded --branch production --runtime-version <version> --platform <android|ios>` (drops everything since the store build), or republish an older commit's code per runtime and platform.
- Rule: publish OTAs only from the latest origin/main, never while another session is publishing, and `git fetch` first to confirm your commit contains origin/main.
- Next (owner): open each app twice (update shows on the second launch); try dragging a tall sheet up (shopper Settings, Discover category, Quick cards) and the Business programme picker.
### 2026-12-15 - Date and time pickers are spinning wheels, not dropdown lists - LIVE (merged in 8c61add, OTAs), not checked on a phone
- What: new `WheelSelect` (twin files `apps/retailer/src/components/WheelSelect.tsx`, `apps/shopper/src/components/WheelSelect.tsx`): snapping scroll columns with a highlight band and a tick haptic. Plain JS ScrollView, no new dependency, so it can go by OTA. Used in: Business opening-hours time sheet (hour + minute, was two dropdowns), Business quiet offers (From / Until time wheels replace the chip strips; "Ends" is now a day/month/year wheel with "Remove end date", was a typed YYYY-MM-DD box), shopper birthday picker (month + day wheels, was two dropdowns). Retailer `DropdownField.tsx` deleted (no users left).
- Branch `claude/wheel-selectors` from origin/main 5bb5943. Files: those above plus `OpeningHoursEditor.tsx`, `QuietOffers.tsx`, `Birthday.tsx`.
- Checks run: `npx tsc --noEmit` in `apps/shopper` and `apps/retailer`, both clean. Not run: on a phone or emulator (scroll snapping, initial position on Android, haptics unseen); web build (web untouched).
- Left alone: web pages (`Profile.tsx` birthday selects, desktop-only; `Settings.tsx` already uses native `type="time"`), shopper table-booking day strip and time slots (server availability, not free choice), `DemoMode` hours select (a duration, not a time).
- Behaviour to know: the birthday wheel starts on 1 January when none is saved, and Save saves what the wheel shows (button reads "Save 1 January").
- Next: owner yes to commit, merge and OTA (Claude); phone check by owner after the OTA.

## 9. Archive

- `docs/handoff-archive/2026-11-15-main.md`: the full log as it was on `main`, September to 15 November 2026.
- `docs/handoff-archive/2026-11-15-main-folder.md`: the main folder's copy from the same day. It differs: it has local-only entries (card design, trades directory, logo work, outreach bot, 90-day plan) and lacks some of main's.
- `docs/handoff-archive/2026-11-21.md`: the whole file on 21 November 2026, with every log entry from 15 to 21 November (email codes, outreach bot online, website unslop, clean-ups).
- `docs/handoff-archive/2026-11-22.md`: the whole file on 22 November 2026, with every log entry from 21 to 22 November (birthday rewards, opening hours, offline stamps, card designs, toggles, OTAs).
- `docs/handoff-archive/2026-12-15.md`: the whole file on 15 December 2026 after the combined release, with every log entry from 9 to 15 December (table bookings, Discover tab, quiet-hour offers, sheet fixes, booking kinds, table emails, website booking API, wheels and the rest).
- The two 2026-11-15 files mention Codex throughout. Codex is gone; read those entries as history.
- `docs/handoff-archive/2026-12-09.md`: the whole file on 9 December 2026, with log entries from 7 to 9 December (shopper shop page passes, free classes, join links, legal round 2, Demo Mode, verification).
- `docs/handoff-archive/2026-12-07.md`: the whole file on 7 December 2026, with log entries from 22 November to 1 December (card designer OTAs, marketing pack v2, website restyle, outreach call list, legal pages, verification, wallet passes).
- `docs/handoff-archive/2026-12-09.md`: the whole file on 9 December 2026, with log entries from 1 to 9 December (demo mode, class booking, join page and embed button, shopper deep links, legal fixes, shop page redesigns).
