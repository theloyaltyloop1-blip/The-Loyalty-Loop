# CLAUDE_HANDOFF.md: where The Loyalty Loop stands

Read this whole file before any work. Rules are in `CLAUDE.md`.

- Sections 1 to 7 are the standing picture. Correct them when a fact changes.
- Section 8 is the log. Add each new entry at the top of it.
- When this file passes 300 lines, archive it and start a new one. The steps are in `CLAUDE.md` under "When the handoff gets too big".
- The full history up to 15 November 2026 is in `docs/handoff-archive/` (see section 9). Search it before redoing something that may have been tried.

## 1. Current state (update on every release)

- Live code: `origin/main`. Vercel deploys the website on every push to `main`.
- Supabase project ref: `tgukdabfvvoywawmzbdo`.
- Shopper versions on phones: 1.0.1 and 1.0.2. In review at Apple and Google since 2026-11-15: 1.0.3 (iOS build 17, Android versionCode 135).
- Business versions on phones: 1.0.1. In review at Apple and Google since 2026-11-15: 1.0.2 (iOS build 15, Android versionCode 134).
- Publish every OTA for shopper 1.0.1, 1.0.2 and 1.0.3, and Business 1.0.1 and 1.0.2 (the review versions get OTAs too, so they are current when approved). Latest OTA (2026-11-22, Business only: colour wheel in card designer from bb7b1fc; Business 1.0.2 and 1.0.1 are now one release ahead of the shopper app, which was not touched; IDs in the log). Earlier OTAs (2026-11-22, card page layout and win-back QR coupon from f2130a8, all update IDs in the log; every app version on phones is on the same main code): see log. Earlier OTAs (2026-11-22, card tiles, lag fix, photo cards, card designs, auto card colour from f198f99): see log. Earlier OTAs (2026-11-22, free birthday item from c58d7ef): shopper 1.0.3 `22b2ce31` / `a79bf80d`, 1.0.2 `e155ad0e` / `1a924080`, 1.0.1 `2ef5107f` / `e172315a`; Business 1.0.2 `5da220e6` / `a35944f4`, 1.0.1 `efd6a0b5` / `1fc49276` (android / ios). Earlier OTAs (2026-11-21, birthday rewards from 04dc5f9): shopper 1.0.3 `0d58e419` / `727c71b5`, 1.0.2 `d6e09b7d` / `4480f74c`, 1.0.1 `f5d3b503` / `15317d61`; Business 1.0.2 `313fa5b9` / `466cdc38`, 1.0.1 `fa4316cb` / `d5a731c3` (android / ios; automatic win-back from 2824456). Every app version on phones now runs the same main code (shopper 1.0.3 also picked up card-to-page with this release).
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
### 2026-12-01 - Demo Mode (admin switch for live shop demos) - PARTLY LIVE (migration and the two new functions live; redeploys, website, OTAs not shipped)
- Functions DEPLOYED on the owner's yes, 2026-12-01, through the Supabase MCP (no CLI here), from the worktree files: `demo-auth` v1 (verify_jwt false, files `demo-auth/index.ts` + `_shared/demo.ts`) and `demo-mode-admin` v1 (verify_jwt true, files `demo-mode-admin/index.ts` + `delete-business/cleanup.ts`). Checked live with demo off: `demo-auth` POST returns 403 `demo_off` and created nothing (0 demo accounts, 0 rate events, 0 `@demo.invalid` users, 0 demo shops); GET returns 405; CORS allows www.the-loyalty-loop.com. `demo-mode-admin` with no token: 401 at the gateway; with the public anon key (no user): 401 "Not signed in" from its own code, so it boots and its import resolves. Not yet run: a real demo sign-up (needs demo on), a reset with an admin login. Rollback: delete the two functions in the Supabase dashboard; nothing else calls them until the website and OTAs ship.
- Migration APPLIED to production on the owner's yes, 2026-12-01, as `demo_mode` (version 20261201234755). Checked before: no demo objects existed, all referenced tables, columns and functions present, live `lookup_user_by_stamp_code` identical to the copied body. Checked after: 3 tables (RLS on, no anon/authenticated access), restrictive policy `businesses_demo_scope`, 5 triggers, function grants as designed (anon may run only `demo_mode_status` and `demo_viewer_scope`; admin RPCs authenticated only; purge, rate-limit and `demo_mode_active` service role only), 0 demo shops of 4, switch off. As anon: 3 shops visible = the 3 approved active shops, so guests see the same as before; `demo_mode_status` returns off. Not yet run: switching it on, any demo account, the reset. Rollback: `drop policy businesses_demo_scope on public.businesses;` restores shop visibility exactly; the triggers do nothing while no demo account exists.
- What: /access > Demo mode: one click on (1 to 12 h, default 4, switches itself off), one click off, shows when it went on, by whom and when it expires, counts, and "Reset demo data". While on, sign-up screens (website, Business app shop sign-up, shopper app) show a "Use demo sign-up" button (opt-in, so real sign-ups are untouched): no email code. Demo accounts get a made-up `<slug>-<hash>@demo.invalid` address (the typed one is never stored; the same typed email signs in again). Shops made by a demo account are `businesses.is_demo`, approved at once, never verified (DB refuses verification changes and check rows for them), never linked to a Google place. Restrictive RLS policy `businesses_demo_scope`: demo accounts see only demo shops; guests and real accounts never see demo shops; admins see both. Triggers stop memberships, stamps and shop requests crossing demo/real; `lookup_user_by_stamp_code` never returns a real customer to a demo shop. Email guard: thank-you, win-back and release emails skip `@demo.invalid`; daily win-back skips demo shops; Ask Whirl and the WhatsApp bot never list demo shops. DEMO bar plus step-by-step guide sheet for demo accounts in both apps and on the website.
- Branch `demo-mode` (worktree `.claude/worktrees/demo-mode-371420`, from origin/main 289c5b4). NOT committed. Files: migration `supabase/migrations/20261201150000_demo_mode.sql`; new functions `demo-auth` (verify_jwt false) and `demo-mode-admin` (verify_jwt true) plus `_shared/demo.ts`, `config.toml`; changed `send-winback-emails`, `send-visit-thank-you`, `send-release-announcement`, `ask-whirl`, `whatsapp-webhook`, `whatsapp-handoff`; website `lib/demo-mode.ts`, `components/demo-banner.tsx`, `pages/admin/DemoMode.tsx`, `AccessPanel.tsx`, `admin/Overview.tsx`, `Signup.tsx`, `Login.tsx`, `App.tsx`; Business app `src/demo-mode.ts`, `src/components/DemoBanner.tsx`, `src/components/DemoSignInNote.tsx`, `App.tsx`, `src/shop-onboarding.tsx`; shopper app the same three new files and `App.tsx`. JS only (no package.json, app.json, lockfile or native change).
- Fails safe: if `demo_mode_status` cannot be read (including before the migration is applied) every app treats demo as off; `demo-auth` refuses unless `demo_mode_active()` is true.
- Checks run: real `npm ci` (root and apps/web); `npx tsc --noEmit` in apps/retailer and apps/shopper (both exit 0); `npm --prefix apps/web run build` (passes, placeholder Supabase env). Not run: the migration anywhere, `deno check` (deno not installed), either function, any screen in a browser or on a phone. NOT verified: that Supabase Auth accepts `@demo.invalid` in `admin.createUser` (if it refuses, change `DEMO_EMAIL_DOMAIN` in `_shared/demo.ts` and the `@demo.invalid` check in `demo_purge_account`).
- Order of release (each needs the owner's yes): (1) apply the migration (DONE); (2) deploy `demo-auth` (no JWT check) and `demo-mode-admin` (DONE); (3) redeploy `send-winback-emails`, `send-visit-thank-you`, `send-release-announcement`, `ask-whirl` (they read `is_demo`, so never before step 1); (4) commit and push to main (website); (5) OTA Business 1.0.2 and 1.0.1, shopper 1.0.3, 1.0.2 and 1.0.1. WhatsApp functions are paused; redeploy them only after step 1 if ever.
- Open: a win-back "Send now" in a demo shop logs demo customers as not sent; "test_to" still sends to the address the owner types. Demo accounts keep their sessions after switching off (isolated) until Reset.
- Next (owner): read the report, then say yes to each release step.
### 2026-12-01 - Business verification: "Ask a person to check this" (UK GDPR Article 22) - LIVE (website, migration, verify-business, Business OTA; not checked on a phone)
- What: a rejected or undecided owner can ask a person to check the AI result, with an optional note (500 characters). Migration `20261201130000_verification_human_review.sql` (applied to production 2026-12-01 as `verification_human_review`; checked afterwards: 4 new columns, 5 functions, `authenticated` can run the new RPC, `anon` cannot): owner RPC `request_human_verification_review(business, note)` (owner only; latest check rejected or needs_review for the document on file; not verified; one request per result; 3 per shop per 24 hours; audit-logged); `my_business_verification` and `admin_business_verification_checks` return the new fields; `admin_pending_business_verifications` also lists rejected shops with an open request, first; `admin_review_business_verification` closes the request. Owners write nothing to `businesses`, so `enforce_businesses_update_scope` is unchanged and owners still cannot set `verified` (tested).
- Screens: website Settings > Verification, Business app Verification page (`showAlert`), admin Business listings tab (badge, owner's note, AI summary). Rejection messages in `_shared/business-verification.ts` end "you can ask a person to check it". The SQL duplicate-number message in `apply_business_verification` was not changed.
- Commit 0953298 on origin/main (pushed on the owner's yes). Website: new Settings chunk on https://www.the-loyalty-loop.com contains "Ask a person to check this". `verify-business` deployed (v7, verify_jwt true, unchanged) with the new messages.
- OTA, Business only, published with `--channel production --environment production`, one platform at a time, from 6651217 (JS only: no change to package.json, app.json, lockfile or native config since 1609114). Group ID / update ID:
  - 1.0.2 android `d48dbdb1-809e-4eaf-b6e9-39dc82d9c34f` / `01a23342-8afe-7565-8e51-3baa917a3272`
  - 1.0.2 ios `2b8a1313-eece-45b9-b861-1cebdeac8823` / `01a23343-f576-7aca-bed3-24b01d567c05`
  - 1.0.1 android `58ced989-fda7-4c7f-8e29-0ea6ec987211` / `01a23345-1b72-762a-9d01-0098ea8efbed`
  - 1.0.1 ios `5971768e-f65c-458f-86a8-8aeda7c4f3b5` / `01a23346-11a4-74bc-87fe-cb66c46c5401`
  (1.0.1 was published by setting app.json version to 1.0.1 temporarily; restored to 1.0.2, tree clean.)
- Verified: `u.expo.dev` serves each of the four new update IDs for its runtime and platform. A local export from the same code with the production env contains the Supabase ref `tgukdabfvvoywawmzbdo` and "Ask a person to check this". NOT verified: the uploaded bundle itself (the asset CDN returns 403, and the SHA-256 of my local export did not equal the served launch-asset hash, so the local export is not proof of the uploaded file). Not checked on a phone.
- Checks run: website build, `tsc --noEmit` in `apps/retailer` (after rebase), 17 verification DB tests, 12 function tests. Not run: `deno check`, full API suite, any screen in a browser or phone, a real request through the live RPC.
- Rollback: OTA `npx eas-cli@24.11.0 update:roll-back-to-embedded --branch production --runtime-version <1.0.1|1.0.2> --platform <android|ios>` from `apps/retailer`, or republish the previous Business group (2026-11-22 colour wheel entry). Website: revert 0953298 and push. `verify-business`: redeploy from 84bdd2c. Migration: the new columns and RPC are additive; the changed functions can be restored from `20261109120000` and `20261022180000`.
- Open: no email goes to the owner when a person decides (outcome shows on the Verification page only). Mode is still `shadow`; going live stays the owner's separate decision.
- Next (owner): after the second launch, on a phone, reject a test shop's document and tap "Ask a person to check this", then see it in /access Business listings.

### 2026-12-01 - Legal documents as website pages (/legal/<name>) - LIVE (commit 63c33df)
- What: the six legal documents (terms-of-service, privacy-notice, cookie-policy, merchant-agreement, data-processing-addendum, acceptable-use-policy) now open as website pages at `/legal/<name>` instead of a PDF. The footer links (every footer that uses `LegalFooterLinks`) and the Help page privacy link point at the pages; each page has "Download as PDF". The PDFs stay at `/legal/<name>.pdf`, because the shopper and Business apps on phones, release emails and `send-owner-legal-documents` still use those URLs. Phones stay on the page (`/legal/` added to `WEB_ONLY_PATHS`).
- How: `node legal/generate.js` now also writes `apps/web/src/lib/legal-documents.json` (same text as the PDFs); `apps/web/src/pages/LegalDocument.tsx` renders it (web and email addresses become links). Change a document in `legal/documents-*.js`, run the generator, commit the JSON and PDFs together.
- Files: `legal/generate.js`, `apps/web/src/lib/legal-documents.json`, `apps/web/src/pages/LegalDocument.tsx`, `App.tsx`, `legal-footer.tsx`, `mobile-app-gate.tsx`, `Help.tsx`, this file.
- Checks run: website build passes (placeholder Supabase values); dev server in the browser pane: privacy page shows 6B and "Effective 1 December 2026", footer links go to the pages, PDF link correct, data-processing-addendum page loads at 375px with no sideways scroll. Not run: Safari or a real phone, the live site, the other four pages read through, dark and light look checked only in the pane's default.
- Open: the apps' Privacy notice rows still open the PDF (changing them needs an OTA; owner's call). Not added: sitemap entries.
- Pushed to main as 63c33df (rebased over 0953298; only the handoff conflicted). Live check: the site serves the new LegalDocument chunk containing section 6B. Not opened in a browser on the live URL.

### 2026-12-01 - Privacy notice: business verification (AI) disclosure, section 6B - LIVE (commit 9dc80c8)
- What: the privacy policy is a PDF (`apps/web/public/legal/privacy-notice.pdf`, linked from the website footer, Help, and both apps), built by `node legal/generate.js` from `legal/documents-privacy.js`. Added section "6B. Business verification (shop owners)": what is collected (document, route, company/VAT number, names, address, date, result), why (legitimate interests, fraud prevention), how it works (AI reads the document; fixed rules decide clear cases; a second AI step decides unclear ones; code overrides such as dissolved company, duplicate number, tampering flag; spot-checks; trial mode where a person decides), processors (Google Gemini or Anthropic Claude, whichever is configured; Groq image comparison in trial only; Companies House; Supabase), retention (file deleted about 90 days after the check, record kept until the shop is deleted), transfers (points to section 8), and how to ask for human review, access or deletion (help@the-loyalty-loop.com, or Help and support in the Business app; the "Ask a person" button is not built). Also touched sections 2, 3 (lawful basis), 4, 6 (providers list) and 10 (right to human review). Privacy notice date set to 1 December 2026 (new `PRIVACY_EFFECTIVE_DATE` in `generate.js`; the other five PDFs keep 7 October 2026 and were not regenerated into the commit).
- Branch claude/privacy-policy-ai-verification-fe5c3c (reset to origin/main 84bdd2c), pushed to main as 9dc80c8, live-checked (PDF shows 6B and Effective 1 December 2026). Files: `legal/documents-privacy.js`, `legal/generate.js`, `legal/privacy-notice.pdf`, `apps/web/public/legal/privacy-notice.pdf`, this file.
- Wording follows `supabase/functions/verify-business/index.ts` and `_shared/business-verification.ts`, not the older design doc (which says Claude only). Does not say HMRC VAT is checked (it is not connected).
- Checks run: `node legal/generate.js` runs; PDF text checked with pdftotext (section 6B, date, cross-references present); both PDF copies identical; website build, see below. Not run: reading the PDF visually (page layout), any live site check, a UK data-protection adviser review.
- Open: NOT legal advice; a UK data-protection adviser must check the wording. Not claimed because unverified: any processor contract terms (for example Gemini paid-tier data use, Groq data agreement still unsigned per section 3), a deletion-on-request process, a promise to answer within a set time. The legal controller name and address are still missing from the notice (README release review). Existing users are not re-asked to accept (`acceptLegal` still records version 2026-10-07). A published privacy notice also needs the App Store and Play privacy answers re-checked (section 3).
- Next (owner): read the new section 6B, say yes to commit and push (website deploys on push to main; PDFs are served from `apps/web/public/legal/`).

### 2026-12-01 - Wallet passes show on the lock screen near the shop - LIVE (functions deployed, commit 97c5e02; not checked on a phone)
- What: Apple and Google Wallet passes carry the shop's position (`businesses.lat`, `lng`), so Wallet can show the pass on the lock screen when the phone is near the shop. No notification permission, no app build. Apple: `locations` with `relevantText` "<shop>: show your card" in `create-apple-wallet-pass` (applies to newly added passes only: these passes are snapshots with no update service). Google: `locations` on the shop's loyalty class (`buildLoyaltyClass`), so passes already saved pick it up the next time the class is patched (any new save from `create-wallet-pass`). `walletLocations()` in `_shared/wallet-branding.ts` drops missing, out-of-range or 0,0 positions.
- Branch claude/wallet-nearby (worktree C:/wt-wallet), not committed. Files: `_shared/wallet-branding.ts` and its test, `create-apple-wallet-pass`, `create-wallet-pass`, `update-wallet-pass` (adds lat, lng to the shop select).
- Checks run: node tests for wallet-branding and wallet-progress (21 pass, 2 new). The 3 live shops all have a position. Not run: Deno type check (no deno here), any live Google or Apple call, a real phone (the lock-screen prompt cannot be checked without one).
- Release: pushed to main as 97c5e02; deployed create-apple-wallet-pass, create-wallet-pass and update-wallet-pass to production by CLI (verify_jwt not changed, config.toml has no override). Rollback: revert 97c5e02 and redeploy the three. Wallet decides when to show the prompt. Existing Apple passes need removing and re-adding.
- Next (owner): add a fresh pass for a test shop on a phone and walk to the shop to see the prompt.

### 2026-12-01 - Admin Outreach bot: Call list tab (phone outreach, nothing sent) - NOT shipped
- What: new "Call list" tab in /access Growth -> Outreach bot. Independent shops with a phone in Merton, Wandsworth, Kingston, Richmond and Sutton, cafes first, then barbers and salons, then bakeries and the rest, grouped by street, most reviews first. Click-to-call, outcome buttons (Not called, No answer, Call back + date, Interested, Not interested, Wrong number), notes, filters, calls-today count, CSV download, call script. "Not interested" on a shop with an email adds it to do-not-contact (via outreach_stop_lead). Do-not-contact, stopped and already-emailed shops are left out live from the existing outreach tables. The page reminds to check numbers against TPS / CTPS.
- Branch claude/admin-call-list (uncommitted in worktree C:/wt-call). Files: supabase/migrations/20261201120000_outreach_calls.sql (table outreach_calls + function outreach_set_call_outcome), scripts/outreach-calls-import.mjs, apps/web/src/pages/admin/OutreachCalls.tsx, outreach-calls.ts, Outreach.tsx, admin-glass.css.
- Checks run: tsc -b passes; vite build passes (placeholder Supabase env values, build check only); import script dry run reads 1448 rows and would import 270 shops.
- Not checked: the migration has not been applied or run anywhere; the tab has not been opened in a browser; the import has not been applied; outcome saving and do-not-contact have not been tested against the database.
- Open: migration, import (service role) and push each need the owner's yes. Until the import runs the tab shows "The call list is empty". The cloud bot is emailing the whole leads list, so call-list shops will drop off the list as they are emailed. plan.md T8 stop gate still stands.
- Next: owner says yes to migration, import and push; Claude then checks the tab live. The local-bot version (marketing/outreach-bot, commit e1cc02e) is separate and now redundant.

### 2026-11-26 - Website restyle: light living 3D city on home, Help, auth pages and 404 - LIVE at https://www.the-loyalty-loop.com (commit fde2ca9)
- Pushed to `main` on the owner's yes (branch `claude/web-3d-restyle-2f866e`, commit fde2ca9, from e9d7d6f). Live check: home loads with the city, real shops (Farm & Flynn, Milk Balham, Squeezed Balham) on the cards, no Try it section, no sideways scroll. Only console error is the existing inline theme script blocked by the CSP (not from this change). Rollback: revert fde2ca9. Visual restyle only; no behaviour changed. Home (`/`) and `/help` now sit on a live Three.js city (buildings rise, scroll flies the camera), restyled LIGHT after owner feedback that dark did not feel cosy: cream sky, sage-green buildings, frosted-white panels, one accent (logo olive `#5e6839`), Lenis smooth scroll, GSAP headline rise. Kept: all text and links, sign-in/sign-up routes, `mobile-app-gate`, outage banner, `/pack`, cookie banner. Dashboards, `/access` and signed-in pages untouched.
- Files: new `src/lib/city-scene.ts`, `src/lib/living-motion.ts`, `src/components/city-scene.tsx`, `src/living.css`; changed `Landing.tsx`, `Help.tsx`, `landing.css`, `landing-demo.tsx` (one class), `vite.config.ts` (three/gsap/lenis in own lazy chunks), `package.json` + lockfile (three 0.160.0, gsap 3.12.5, lenis 1.1.13, @types/three).
- Example cards on the home page now show real approved shops (new `src/lib/showcase-shops.ts`, one public read of `businesses`, same as the shop list; test/demo names filtered; neutral wording if none load). The invented names (Marlow Street Coffee, Fade & Co., Pip's Bakehouse) are gone. Text contrast raised after owner feedback.
- The "Try it" section was removed from the home page on the owner's request (component `landing-demo.tsx` left in the repo, unused).
- Changes the owner should know: the home page is now always light (the light/dark toggle is removed from the home nav; saved theme still applies everywhere else). Home hero headline is split into two animated lines (same words). Login, Signup, Forgot/Reset password, Unsubscribe (all via `AuthLayout`) and the 404 page were restyled too on the owner's yes, always light, same city; their forms and logic are unchanged and the old side panel with the invented "The usual, please." card is gone. Not restyled: signed-in pages, owner dashboard, `/access`, `/brand`, WhatsApp pages (paused).
- Checks run: `tsc -b` and `npm run build` pass (dummy Supabase env vars). Browser (in-app, 1440px and 375px): hero loads and city rises, scroll motion, pinned how-it-works, demo works to "Reward ready", all hrefs present, nav `#faq` link scrolls, sign-in link goes to /login, no sideways scroll at 375 on `/` and `/help`, Help accordion, no-WebGL fallback class shows glow. Not checked: real phone, Safari/Firefox, `prefers-reduced-motion` (code path only), screen reader, owner dashboard (untouched).
- Cost: three.js chunk 486 kB (121 kB gzip) and motion chunk 82 kB (31 kB gzip), both loaded only on `/` and `/help` after first paint, not in the main bundle; scene starts about 0.3 s after load on localhost. Screenshots in the session notes folder.
- Dashboards city background (0a6971b) was tried and REVERTED the same day at the owner's request (da2c664); dashboards are as before. Dashboard restyle, if wanted again, needs the owner to see it signed in first.
- Next: owner looks at the live site on a real phone and in Safari (owner).
### 2026-11-25 - Marketing pack v2 for shop owners and shoppers - LIVE at https://www.the-loyalty-loop.com/pack (commit dde0499)
- Published on the owner's yes: static copy in `apps/web/public/pack/` (absolute `/pack/assets/` paths, `pack.js` instead of inline scripts because the CSP blocks them, `noindex`, internal notes removed), plus a `/pack` rewrite in `vercel.json`. Pack source stays in `marketing/loyalty-loop-marketing-pack-v2/` (ed6c9f3). Website build passed with dummy Supabase env vars. Live check: /pack, assets and pack.js return 200. The owner wrote `the-loyalty-loop.co`; that domain does not resolve, the site is `.com`. Page is public to anyone with the link, not linked from the site. Copy buttons not tested live.
- Superseded status line below: committed, not 'not committed'.
- What: new `marketing/loyalty-loop-marketing-pack-v2/index.html` (+ `assets/`), one printable HTML page. Sections: shop owners (pitch, how it works, benefits, onboarding checklist, email and message copy, A4 flyer), shoppers (what it is, how to collect, social posts, captions, A4 flyer), brand (logo rules, palette, type, tone, Whirl). Built fresh from `origin/main` design: Twilight Indigo, warm paper, sage/mist/amber/teal tiles, Business 2px dark tile borders, Inter + Instrument Serif italic, web logo and mark files and Whirl SVGs copied unchanged. Old pack and the three .pptx decks left alone.
- Claims: only features on main (QR join, stamps/spend/points/tiers/AI builder, offline stamping, win-back emails, birthday rewards, card designer, coaching, map). "Free" comes from the Business app Help FAQ; no other pricing stated. No customer data, leads or credentials. Nothing sent.
- Branch `claude/marketing-pack-v2` (worktree `.claude/worktrees/marketing-pack-v2`), no commit yet.
- Checks: previewed over localhost in the browser pane at desktop and 375px mobile: all images load, no sideways scroll, flyers do not overflow. Print layout and the PDF export NOT checked (use the Print button). Website build not run (apps/web untouched). Fonts load from Google Fonts, so the page needs internet for Inter/Instrument Serif. Logo is the owner's existing mark; the app UI is now indigo, so the olive/orange logo sits on paper and white only.
- Next: owner - look and say yes to commit; Claude - commit on request, optional PDF export.

### 2026-11-24 - Outreach sender: dead addresses marked Bounced, not counted as failures - LIVE
- Why: one dead lead (550 invalid DNS MX) at the head of the queue failed 3 times and auto-send switched itself off.
- Change: `supabase/functions/outreach-send/index.ts` - a 5xx recipient rejection (nodemailer EENVELOPE) marks the lead Bounced via `outreach_apply_reply` (reply_by 'ai', the column allows only ai/owner) and skips it. Login, connection and 4xx errors still count towards the 3-in-a-row pause.
- Deployed outreach-send; branch claude/outreach-dead-address, commit 0030a37 (rebased onto main). The failed shop was marked Bounced, failures reset, auto-send switched back on by the owner's yes.
- Leads list: owner chose to email the whole 'leads' list (1,441); email_ok set true for all, old values kept in table `outreach_email_ok_backup_20261122` (restore = update from it). Owner was told about PECR consent for sole traders.
- Checks: fake SMTP returning the real 550 error -> recognised as dead; dropped connection -> still a fault. Supabase deploy bundled OK. No Deno typecheck (Deno not installed). Not yet seen on a real dead address in production.
- Next: Claude - check the log after the next rejected address.


### 2026-11-22 - OTA: Business colour wheel in card designer - LIVE
- Commit bb7b1fc (feature) on origin/main, published from 64b076e. Owner approved. Business app only; shopper not touched. Published with `--channel production --environment production`, one platform at a time, message "Colour wheel in card designer". JS only: no change to package.json, app.json, lockfile or native config since the store builds (last such commit 1609114). Update shows on the second app launch.
- Business, group ID / update ID:
  - 1.0.2 android `cadf2529-b9ef-4ac7-8d8c-efa08bac54b6` / `01a20590-0b79-7cdc-8abf-691374c0279c`
  - 1.0.2 ios `49a96cce-c022-47bc-bc55-376b8030bd23` / `01a20591-b19e-7bd7-bf44-0585b5f1c6ed`
  - 1.0.1 android `09a70d29-3ee6-4f80-a178-86e14be5a53a` / `01a20593-1129-7b96-91a5-903c0d23fcfd`
  - 1.0.1 ios `266144e3-be4e-4f7a-a6c8-c0420616b59a` / `01a20594-7e66-7395-8104-7a8d00b5cc22`
  (1.0.1 was published by temporarily setting app.json version to 1.0.1, then restored; it reads 1.0.2 again and the tree was clean.)
- Verified by hash: the asset CDN returns 403 to direct downloads, so for each update the `u.expo.dev` manifest (runtime and platform) served the new update ID and its launchAsset hash equals the SHA-256 of the local file `eas update` uploaded. All four MATCH. Each file contains Supabase ref `tgukdabfvvoywawmzbdo` and the new string "Colour wheel. Drag to choose a colour." (from ColourWheel.tsx). NOT downloaded from the live CDN. NOT checked on a phone.
- Rollback: `npx eas-cli@24.11.0 update:roll-back-to-embedded --branch production --runtime-version <1.0.1|1.0.2> --platform <android|ios>` from `apps/retailer`, or republish the previous Business group (2026-11-22 "card page layout and win-back QR" entry: 1.0.2 android `f29e4dc7-e48d-4ca0-9758-fa29f0663680`, ios `869a3c00-5e15-46c9-9ca4-aa1f8818a3a0`; 1.0.1 android `95f440e1-818f-40da-bede-f2a384d6e7da`, ios `cc0e8bae-8366-4ea7-8753-2d12b720087c`).
- Next: (owner) after the second launch, try the colour wheel on a phone (dragging, Android and iOS, dark mode).

### 2026-11-22 - Business app card designer: colour wheel instead of hex codes - PUSHED to main, NOT live (no OTA)
- Changed: "Card colour" and "Gradient colour" in `CardDesigner.tsx` were hex text boxes (the only two colour inputs in the designer). Each is now a swatch button that opens a pop-up sheet with a colour wheel (angle = hue, distance from centre = saturation), a brightness slider, a live swatch and the hex value. The card preview above updates as you drag. Saved value is still a `#RRGGBB` string in `card_design`, so existing cards and the shopper app are untouched; saved colours load into the wheel (also reloaded when a template is picked or changes are discarded).
- How: pure JS. New `apps/retailer/src/components/ColourWheel.tsx` draws the wheel with `react-native-svg` and handles touch with `PanResponder` (wheel sized to screen width, 200 to 320 px; 48 px slider). Uses the existing `Sheet`. No `package.json`, `app.json`, lockfile or native change, so it is OTA-safe.
- Branch: `card-colour-wheel` (from origin/main 021739b), committed and pushed to main as bb7b1fc (no OTA, no build, not checked on a phone). Files: `apps/retailer/src/CardDesigner.tsx`, `apps/retailer/src/components/ColourWheel.tsx`, this file.
- Checks run: `npx tsc --noEmit` in `apps/retailer` (clean, after a real `npm ci`); hex to HSV to hex round trip on 20,000 random colours (0 mismatches). Not run: any check on a phone or simulator (touch dragging, Android and iOS look, dark mode), shopper `tsc` (packages/card-design not touched), OTA.
- Next: owner to try it on a phone via a dev build or after OTA, then say yes to commit and OTA (Business 1.0.1 and 1.0.2). Owner decision.

### 2026-11-22 - OTA: card page layout and win-back QR - LIVE
- Commit f2130a83e1dfe781df8a86855def869bbcaf4b01 on origin/main. Owner approved. Published with `--channel production --environment production`, one platform at a time. Update shows on the second app launch.
- Shopper ("Card page layout and win-back QR coupon"), group ID / update ID:
  - 1.0.3 android `547c739f-8f83-4ee3-ac43-bb63726ce1d3` / `01a20555-276d-7852-ac4b-4f26683d9030`
  - 1.0.3 ios `122090e6-cc62-4203-9459-0c11f0c7959b` / `01a20557-598d-7528-ae1f-6a13d8252bb9`
  - 1.0.2 android `620a97dd-9530-435c-b367-ad8412f362b0` / `01a20558-adc4-73e2-a518-ce4cbe7246d9`
  - 1.0.2 ios `0930ce52-73ac-446a-b3fa-99c778b245c8` / `01a2055a-09e7-72b5-9239-ba8ebbb27903`
  - 1.0.1 android `b07e2454-0deb-4df4-9fc4-bdb366cd6a49` / `01a2055b-4bab-7d27-8519-1e7d643a3ff2`
  - 1.0.1 ios `be982f2a-89d7-4ab6-81b8-3e05eefe82fd` / `01a2055c-986e-7595-b2dc-5ce395e0a2ea`
- Business ("Win-back QR coupon"):
  - 1.0.2 android `f29e4dc7-e48d-4ca0-9758-fa29f0663680` / `01a2055e-0cc8-7c16-b29e-94fcf614c289`
  - 1.0.2 ios `869a3c00-5e15-46c9-9ca4-aa1f8818a3a0` / `01a2055f-31ba-7c26-b5c7-35baa7c11c2f`
  - 1.0.1 android `95f440e1-818f-40da-bede-f2a384d6e7da` / `01a20560-45a2-7020-8c6e-789e1eec8115`
  - 1.0.1 ios `cc0e8bae-8366-4ea7-8753-2d12b720087c` / `01a20561-5657-75c3-83a0-9acb727d439d`
- Verified by hash: the asset CDN returns 403 to direct downloads, so for each update the `u.expo.dev` manifest launchAsset hash was compared with the SHA-256 of the uploaded file. All MATCH. Each file contains Supabase ref `tgukdabfvvoywawmzbdo` and `loyaltyloop:winback:`; Shopper files also contain `Next reward`. NOT downloaded from the live CDN. NOT checked on a phone.
- Backend state: migration `my_winback_coupons` applied; `send-winback-emails` v42 live; cron `winback-auto` first uses it about 10:00 UTC on 2026-11-23. No test email was sent. The QR path under Deno is untested (it falls back to an email without QR). `deno check` was never run.
- Rollback: `npx eas-cli@24.11.0 update:roll-back-to-embedded --branch production --runtime-version <v> --platform <android|ios>` from the app folder, or republish the previous group.
- Next: (owner) after the second launch, check the card page, the Rewards tab and a scan on a phone; (Claude) check the first cron send in the function logs and `winback_email_log`.

### 2026-11-22 - send-winback-emails: owner test send (`test_to`) - LIVE (function v42; no test send made yet)
- Branch `claude/winback-test-to` from origin/main 6030c90 (deployed v41 code). Committed and pushed to origin/main as caa0ffc; deployed to production as v42 (verify_jwt false, entrypoint index.ts). Function not invoked, nothing sent.
- File: `supabase/functions/send-winback-emails/index.ts` only. New body param `test_to`: works only after the existing signed-in owner-or-admin-of-`business_id` check (same `owner_id`/`has_role admin` test as Send now); the cron path (`x-winback-secret`) rejects any body with `test_to` (403). One plain address only (regex, length cap, no whitespace/CRLF); otherwise 400. Skips candidates and batch logic, calls `sendOne` with one fake candidate, a generated COMEBACK<8> sample code, subject prefixed `[TEST]`, and writes no `winback_email_log` row and no coupon row (so the code cannot be redeemed). Returns `{ test, email_sent, qr_sent, qr_error, error }`. Same rate limit as Send now.
- Checks run: careful self-review of the diff only. Not run: deno check / tsc (deno not installed here), any invocation, any real send.
- Still pending: owner-approved test send to an address the owner chooses (Claude, after the owner's yes); OTAs for shopper 1.0.1/1.0.2/1.0.3 and Business 1.0.1/1.0.2 (owner's yes needed). Rollback: redeploy the v41 code (commit 6030c90) of this file.

### 2026-11-22 - Combined release branch: card page layout + win-back email and QR - PARTLY LIVE (on main, migration applied; function, OTAs pending)

- **Branch:** `release/card-layout-and-winback-qr` from origin/main 359d984, worktree `.claude/worktrees/release-card-winback`. Merges `fix/shopper-card-detail-layout` (commit 89fcc89) and `claude/winback-email-polish` (commit e889505). Only conflict was this file (both log entries kept, newest first); `apps/shopper/App.tsx` merged cleanly with both changes. **Pushed to origin/main as 08ab84b (fast-forward from 359d984), 2026-11-22.**
- **Checks run:** real `npm ci` then `npx tsc --noEmit` in apps/shopper and apps/retailer on the combined branch (both exit 0). **Not run:** any phone or emulator check, `deno check` (deno not installed), the migration, a test email, scanning the QR.
- **Migration applied** 2026-11-22 to tgukdabfvvoywawmzbdo as `my_winback_coupons` (version 20261122215005). Verified: function exists, security definer, anon and public cannot execute, authenticated can. Security advisor lists it once as an authenticated-callable security definer function; intended, it is limited to auth.uid().
- **State:** Edge function `send-winback-emails` DEPLOYED 2026-11-22 as version 41 (was 40), verify_jwt false (unchanged), entrypoint index.ts, status ACTIVE, from origin/main e1dd843; no shared files imported. Not invoked, no email sent. No qrcode load error visible, but the function has not run yet so the `npm:qrcode@1.5.4` import is unproven until the first real send. No OTA published.
- **Next (each needs the owner's yes):** (3) one test email to the owner only (no built-in way yet; see the deploy note: cron runs 09:00-10:45 UTC daily and emails real customers of shops with auto win-back on); (4) OTA for shopper 1.0.1, 1.0.2, 1.0.3 and Business 1.0.1, 1.0.2 (list in section 1), android and ios separately, `--environment production`.

### 2026-11-22 - Shopper card page layout (even stamp rows, bigger name and logo, richer background, tidy code area) - NOT shipped (OTA pending)

- **Branch:** `fix/shopper-card-detail-layout` from origin/main 359d984, worktree `.claude/worktrees/agent-af05d5daa89129149`. Nothing committed.
- **Cause (from the owner's screenshot and the code):** (1) the grid layout in `LoyaltyCard` let 8 stamps wrap 6 + 2; (2) the shop name and logo were card-sized (28pt, 38px) on a full page; (3) the page was one flat colour, same as the card, so nothing had depth; (4) "Your code" and "Next reward" (`fields` in `ShopPass`) sat after the QR with a large gap, so the screenshot ended with their labels and no values.
- **Change:** `packages/card-design/LoyaltyCard.tsx`: grid stamps share out evenly (8 gives 4 + 4, 10 gives 5 + 5); new `hero` prop (name 42pt, logo 84px) used only by the shop page (`apps/shopper/App.tsx`), tiles and Business previews unchanged. `skin.tsx`: `ShopBackdrop` is now a soft lighter-to-deeper wash with two faint accent glows, all derived from the shop's colour. `ShopPass.tsx`: root no longer paints a flat background; with a card, the caption sits closer to the QR, the QR tile is tighter, and "Your code / Next reward" get a hairline divider and less dead space.
- **Checks run:** `npx tsc --noEmit` in apps/shopper (passes; real `npm ci` run). **Not run:** Business app tsc (shared files changed), any phone or emulator, a screenshot of the result, the grow/shrink animation (the page card is now larger than the tile card, so the CardGrow end frame may differ slightly), shops using ring/jar/bar layouts.
- **Open:** the Your code and Next reward values are still below the QR and may need a scroll on short phones; decide if they should move above the QR.
- **Next:** (owner) look at a card page on a phone after an OTA; (Claude, on owner's yes) commit, run Business tsc, include in the OTA.

### 2026-11-22 - Win-back email redesign (logo band, coupon box, dark mode) - NOT shipped
- Problem (Gmail Android dark mode): the cream logo showed as a pasted box, the code was huge unstyled bold text running nearly edge to edge, and "COMEBACK" ran into the random part.
- Change: `supabase/functions/send-winback-emails/index.ts` only (the `html` in `sendOne`). Table-based, inline-styled, explicit `bgcolor`, `color-scheme` metas, `prefers-color-scheme` dark rules. Logo sits in a green (#4F6438) header band; the image fully covers its own cream cell so a client recolouring cells cannot show a mismatch. Code is in a dashed-border cream coupon box, monospace, shown as "COMEBACK KP28AWKZ" (display only; stored and redeemed code unchanged, no space; the Business app and `redeem_winback_coupon` strip whitespace, so typing it with the space works). Copy and footer wording unchanged. `body_preview` in `winback_email_log` is now a short plain text line (the old `html.slice(0, 300)` would have been just the doctype and styles).
- Branch: `claude/winback-email-polish` (from origin/main), worktree `.claude/worktrees/agent-a2777ce4b1623a8d6`. Not committed.
- Checks run: rendered the template to a local HTML file and screenshotted it in headless Edge at phone width, dark and light colours (both looked right). Checks not run: `deno check` (deno not installed), no email sent, not checked in real Gmail/Apple Mail/Outlook (Gmail Android does its own colour inversion; media queries are ignored there, so the explicit bgcolors carry it).
- Added (owner request): coupon QR. Payload `loyaltyloop:winback:<CODE>` (`src/winback-qr.ts` in both apps; email function inlines the same string). Email: QR PNG made in the function with `npm:qrcode@1.5.4` and sent as an inline CID attachment (`content_id: "coupon-qr"`) via Resend, so no third-party QR service sees codes; if generation fails the email goes without it. Business app (`apps/retailer/App.tsx`): `parse()` now accepts the win-back QR and redeems through the same `redeem_winback_coupon` path as typing the code (new `redeemWinback`). Shopper app (`apps/shopper/App.tsx` RewardsTab): shows unused win-back coupons as Tickets (shop colour) with the QR, read through new RPC `my_winback_coupons()` in migration `supabase/migrations/20261122130000_my_winback_coupons.sql` (security definer, own rows only, NOT applied; the app shows no coupons until it is). No Alert.alert used.
- Added checks: `npx tsc --noEmit` clean in apps/shopper and apps/retailer after real `npm ci`. Not run: Resend CID rendering, deno check, the migration, scanning on a phone, shopper tab on a phone; QR generation verified in Node only (not Deno).
- Open: edge function not deployed. Next action (owner yes needed): deploy `send-winback-emails`, then send one test to yourself from the Business app and look in Gmail dark and light.

### 2026-11-22 - Outreach bot: automatic reply checking with AI labels - LIVE

- **Commits on main:** 7964a94 (feature), b0b299d (dry run callable by scheduler secret/service key; schedule file renamed). Website confirmed live (AccessPanel bundle on www.the-loyalty-loop.com contains the new "replies need you" text).
- **What:** function `outreach-replies` (deployed) reads the outreach mailbox over IMAP read-only every 5 minutes, all day, independent of auto-send (pg_cron job `outreach-replies`, migration 20261122124052). Mailbox is IONOS (`imap.ionos.co.uk:993`, same OUTREACH_SMTP_* login). Opens only mail from a lead's address or bounces naming an address we emailed; nothing from other mail is stored. Groq (`openai/gpt-oss-120b`, GROQ_API_KEY) labels replies: Booked a call, Signed up, Interested, Said no, Out of office, Bounced (by address), Needs you (unclear, a question, AI under 60% sure, or AI failure). All labels except Out of office stop the sequence; Said no adds do-not-contact; Out of office can hold the next email until the return date. Never sends anything. `outreach-send` redeployed so it respects the hold.
- **Database:** migration 20261121185114_outreach_replies (reply columns on `outreach_lead_state`, table `outreach_replies`, `outreach_apply_reply`, `outreach_set_reply_label`, checker lock; do-not-contact rows deletable only through the owner's confirmed label change).
- **Admin page:** Leads tab shows label (+ "AI"), reason, first lines, Replies and Needs you filters, "Change" sheet with all 7 labels (asks before removing from do-not-contact). Overview: "N replies need you" bar, last check time, checker errors (never stop the sender).
- **Checks run:** website build passes; Deno check of both functions; node tests 12/12; local run against fake IMAP + fake DB (privacy, bounces, AI failure, re-run, mailbox down); real-inbox dry run 2026-11-22 (no writes): 4 lead replies in 30 days: naama Bounced, Anavrin Bounced, Bridge Baker Said no, Lash Lab by Dora Out of office (no return date). First scheduled run expected to apply those 4.
- **Not checked:** admin page clicked with a real admin login; not checked on a phone. Groq data agreement still unsigned (section 3) and reply text now goes to Groq.
- **Auto-send:** was OFF in the database on 2026-11-22 12:43 UTC. Owner to switch on for Monday 9:00 if wanted.
- **Rollback:** stop the checker: `select cron.unschedule('outreach-replies');` (sender unaffected). Undo a label: Leads tab → Change. Website: `git revert b0b299d 7964a94` and push. Sender's hold support is backward compatible; leave deployed.
- **Next:** (owner) open /access?view=outreach → Leads → Replies, check the 4 labels; switch auto-send on when ready.

### 2026-11-22 - Google Wallet passes use the shop's own branding - LIVE (functions deployed; not yet checked on a phone)
- Cause: each shop already had its own class, but the pass looked generic because (1) card_design.color and cover were ignored, so shops with no brand_color got the same orange, (2) any non-square logo was swapped for the Loyalty Loop logo, (3) no hero image, (4) programName was 'Stamp Card', (5) square logos were not padded, so Wallet's circle crop clipped them.
- Change: new `_shared/wallet-branding.ts` (pure, tested) and `_shared/wallet-images.ts` (Deno: builds a padded 660px logo and a 1032x336 hero from card image or cover, stores them in the `covers` bucket as `{shop}/wallet-*-<hash>.png`, upserts the class). `create-wallet-pass` uses them. `update-wallet-pass` now also PATCHes the shop's class on every stamp/redeem (existing passes pick up branding) and accepts a call with no user_id as a class-only refresh. Class: issuerName and programName = shop name, hexBackgroundColor = card colour, programLogo, wideProgramLogo for wide logos, heroImage.
- Checks run: node tests for wallet-branding and wallet-progress (19 pass). Not run: Deno type check (no deno here), any live Google call, a real phone.
- Release: merged to origin/main as 2c6715f (cherry-pick of 8ff74e9, no conflicts). Deployed create-wallet-pass (v34) and update-wallet-pass (v28) together to the production project, verify_jwt true as before. Deploy bundled all _shared imports without error and both show ACTIVE. Not checked: a boot log for these two functions (none seen), any live Google call, a real phone. No OTA/build (no app code). Apple Wallet untouched. Rollback: redeploy the previous commit faa3363 versions of both functions.
- Not changed: Apple Wallet (create-apple-wallet-pass) still embeds Loyalty Loop logo images (LOGO_1X/2X/3X); same problem, separate fix. WebP/GIF logos cannot be padded (used as-is).
- Next (Claude, after owner yes): deploy create-wallet-pass and update-wallet-pass, add a pass for a test shop, then check it in Wallet. Owner: confirm the issuer account allows class PATCH and Storage `covers` is public (it is).
## 9. Archive

- `docs/handoff-archive/2026-11-15-main.md`: the full log as it was on `main`, September to 15 November 2026.
- `docs/handoff-archive/2026-11-15-main-folder.md`: the main folder's copy from the same day. It differs: it has local-only entries (card design, trades directory, logo work, outreach bot, 90-day plan) and lacks some of main's.
- `docs/handoff-archive/2026-11-21.md`: the whole file on 21 November 2026, with every log entry from 15 to 21 November (email codes, outreach bot online, website unslop, clean-ups).
- `docs/handoff-archive/2026-11-22.md`: the whole file on 22 November 2026, with every log entry from 21 to 22 November (birthday rewards, opening hours, offline stamps, card designs, toggles, OTAs).
- The two 2026-11-15 files mention Codex throughout. Codex is gone; read those entries as history.
