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
### 2026-12-07 - Firecrawl v1 to v2 search migration (deep-business-report) - LIVE (function v32 deployed 2026-12-08; commit cdbbbe5)
- Why: Firecrawl's v1 API returns HTTP 410 from Thu 10 Dec 2026, 15:00 UTC (per its migrate-to-v2 guide). Until the function is redeployed, the owner-only Deep AI Business Report would return no web results after that time.
- What: the only live v1 call in the repo was `firecrawlSearch()` in `supabase/functions/deep-business-report/index.ts`. Two lines changed: URL `/v1/search` to `/v2/search`; result read from `json.data ?? []` to `json.data?.web ?? []`. Body (`query`, `limit: 5`, `scrapeOptions.formats: ["markdown"]`), Bearer auth, `FIRECRAWL_API_KEY` handling and the `FirecrawlResult` shape are unchanged. Docs checked 2026-12-07: v2 returns `data.web`, results keep url/title/description/markdown, string formats still valid, default limit is now 10 (we pass 5), Bearer header unchanged. Cost note: 2 credits per 10 results plus 1 per scraped page.
- Checked every other Firecrawl mention on origin/main: `platform-health` (secret present check), `apps/web/src/lib/analytics.ts` (comments; calls our own function), docs and migrations. No /v1/extract, /v1/deep-research or /v1/llmstxt anywhere.
- Branch `firecrawl-v2-search` (worktree `../loyalty-loop-firecrawl-v2`, from origin/main de6df67). NOT committed. Files: that one function file, plus this handoff (archive copy `docs/handoff-archive/2026-12-07.md` made because the file passed 300 lines).
- Checks run: grep of origin/main; docs read. NOT run: `deno check` (Deno not installed), the function live, any real Firecrawl call, any app build (no app code touched).
- DEPLOYED 2026-12-08 on the owner's yes via Supabase MCP as v32 (verify_jwt true); read back and the live source shows `/v2/search` and `data?.web`. IMPORTANT: the live v31 was NOT the same as main: it imported `../_shared/supabase-keys.ts` (commit ad0cf35, not on main), so I deployed v31's source plus only the two v2 lines, with that shared file. The file in git (cdbbbe5) is the older main version without it: never redeploy `deep-business-report` from main until ad0cf35 is merged, or the key handling regresses. Not run: a real report as an owner, so v2 results are not yet seen working. Rollback: redeploy v31 source.
- Next (owner): run one Deep AI Business Report as a shop owner and confirm sources appear. Next (Claude): decide whether to merge ad0cf35 so git matches the live function.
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


## 9. Archive

- `docs/handoff-archive/2026-11-15-main.md`: the full log as it was on `main`, September to 15 November 2026.
- `docs/handoff-archive/2026-11-15-main-folder.md`: the main folder's copy from the same day. It differs: it has local-only entries (card design, trades directory, logo work, outreach bot, 90-day plan) and lacks some of main's.
- `docs/handoff-archive/2026-11-21.md`: the whole file on 21 November 2026, with every log entry from 15 to 21 November (email codes, outreach bot online, website unslop, clean-ups).
- `docs/handoff-archive/2026-11-22.md`: the whole file on 22 November 2026, with every log entry from 21 to 22 November (birthday rewards, opening hours, offline stamps, card designs, toggles, OTAs).
- The two 2026-11-15 files mention Codex throughout. Codex is gone; read those entries as history.
- `docs/handoff-archive/2026-12-07.md`: the whole file on 7 December 2026, with log entries from 22 November to 1 December (card designer OTAs, marketing pack v2, website restyle, outreach call list, legal pages, verification, wallet passes).
