# Design: Discover tab and first-visit welcome offer

Status: **design only**. Nothing here is built, committed, migrated or released. Written 2026-12-15 from `origin/main` at `55e2c98` and a read-only look at the live Supabase project `tgukdabfvvoywawmzbdo`.

Scope agreed with the owner: discovery plus a first-visit welcome deal, in the spirit of Neo Taste. **Not** a paid shopper subscription (owners pay, shoppers are free). Short shop videos are a possible later phase and are out of scope.

---

## 1. What exists today (checked on `origin/main` and the live database)

### Shopper app (`apps/shopper`, Expo SDK 54, version 1.0.4)

- **A map already ships.** `react-native-maps` 1.20.1 and `expo-location` ~19.0.8 are in `package.json`; `app.json` has the location permission texts. `App.tsx` has a full-page `MapTab` (line ~2169: search, nearest-first cards, "go to me", fit all pins) and a second small map on the shop page (~1804). Android pins are PNGs from the `map-pin` edge function (handoff section 6: view markers clip on Android).
- **A Discover tab already exists but is hidden.** `type Tab = 'home' | 'discover' | 'map' | …` and `const SHOW_DISCOVER_TAB = false` (~2676, hidden 2026-09-12 at the owner's request). The hidden `DiscoverTab` (~2470) is a full-screen photo feed from `business_photos`, not a map/category browser. The new design replaces what is behind that tab.
- Shops are loaded once in the main loader: `businesses.select('*').eq('is_active', true)` (~2841), so every column of `businesses` is already on the phone. Search uses `fuzzyFilter` (`src/fuzzy-search.ts`), distance uses `src/distance.ts` / `use-user-location.ts`.
- Joining a shop is a client upsert into `memberships` (`onConflict: 'user_id,business_id'`, ~1592, ~3119, ~3183).
- The shopper's QR is `profiles.stamp_code`; staff scan it.
- Pop-ups use `showAlert` (`src/components/AppAlert.tsx`), sheets use `src/components/Sheet.tsx`.

**No `Directory` component exists on `origin/main`** in either app (`git grep Directory` finds only the admin "Directory" group label in `apps/web/src/pages/AccessPanel.tsx`). The loose `apps/shopper/src/components/Directory.tsx` and `apps/web/src/pages/admin/Directory.tsx` in the main folder are not on main; they were not used for this design beyond being noted.

### Business app (`apps/retailer`, version 1.0.2)

- **No map library** (`react-native-maps` absent); the pin picker uses OpenStreetMap tiles. Not needed for this feature.
- Scan flow (`App.tsx` ~1185–1260): staff scan or type a code → `lookup_user_by_stamp_code` → `loadMemberDetails(userId)` (calls `get_scanned_member_details`) → member panel where staff add stamps. Typed codes starting `COMEBACK` go to `redeem_winback_coupon`. Reward QR codes go through `rewards.short_code`.
- Shop settings with one-off offers already exist as a pattern: birthday reward card in `src/owner-pages.tsx` (~1580–1666) writing `businesses.birthday_bonus` / `birthday_reward_item`.
- Offline stamping exists (stamps queued on the phone); rewards are refused offline.

### Database (live, read-only)

| Thing | Fact |
|---|---|
| `businesses` | Has `lat`, `lng` (double), `category` (free text), `features` (array), `trending`, `trending_position`, `nearby_offer`, `birthday_reward_item`, `is_demo`, `approval_status`, `is_active`. |
| Coordinates | 5 shops, all active; **3 have `lat`/`lng`, 2 do not**. |
| Categories | All 5 have a category; values in use: `Café`, `Restaurant`. The website's list is `CATEGORIES = ['Café','Restaurant','Barber','Salon','Bakery','Retail','Other']` (`apps/web/src/lib/categories.ts`). |
| `memberships` | Unique per `(user_id, business_id)`; has `join_source` (live; check allows `web`,`qr`,`link`; trigger `memberships_keep_join_source` freezes it after insert). Insert policy: `user_id = auth.uid()`. |
| `transactions` | Insert only by owner/staff/admin of an active shop; `client_ref` unique (`transactions_client_ref_key`, a 23505 on it counts as success). |
| `rewards` | Shopper-owned reward rows with `qr_token`, `short_code`, `redeemed_at`; update only by owner/staff/admin. |
| Precedent RPC | `redeem_winback_coupon(_business_id, _code)`: `SECURITY DEFINER`, `search_path ''`, checks `can_record_manual_spend(_business_id, auth.uid())`, `SELECT … FOR UPDATE`, raises `coupon_already_used` / `coupon_expired`. The welcome offer copies this shape. |
| Rate limit helper | `check_rate_limit(name, n, seconds)` used by `lookup_user_by_stamp_code`. |
| Demo isolation | `businesses_demo_scope` policy and `is_demo_account()`; new tables must respect it. |

---

## 2. Native-build verdict

**Both features can ship as JavaScript-only OTAs plus one database migration. No store build is needed.**

- The Discover map reuses `react-native-maps` and `expo-location`, which are already compiled into every shopper build on phones (1.0.1–1.0.4). No new permission text, no `app.json` change.
- The welcome offer needs no native code: new screens, a new table and RPCs.
- **Condition:** do not add any new library with native code (e.g. clustering libraries that ship native parts, a new bottom-sheet library, Mapbox/MapLibre). Marker clustering, if wanted, is done in JS. If a later phase wants one of those, it becomes a store build for every runtime.
- OTA rule still applies: publish for shopper 1.0.1, 1.0.2, 1.0.3, 1.0.4 and Business 1.0.1, 1.0.2, each platform separately, with `--environment production`.

---

## 3. Feature 1: Discover tab

### Before / after

- **Shopper before:** Home shows nearby shops and the Map tab shows pins; there is no way to browse by type ("show me bakeries") or see hand-picked lists.
- **Shopper after:** a Discover tab (re-enabled in the bottom bar) with a map strip, category tiles and curated lists ("New this month", "Free coffee on your first visit", "Open now"). Each shop card shows its welcome offer when it has one.
- **Owner before / after:** nothing to do except choose a category (already in the profile) and place a pin. Shops without a pin are still listed, just not on the map. Admin curates lists on the website (phase 2).

### Screen layout (follows the coloured-tile style)

1. Header "Discover" with the search box (same `fuzzyFilter` as Map).
2. **Map strip** (about 180pt tall, `react-native-maps`, same pins as `MapTab`); tapping it opens the existing Map tab, so there is one full map, not two.
3. **Category tiles**: a 2- or 3-column grid of coloured tiles (sage, peach, amber in rotation, theme values), icon + name + count. Only categories with at least one shop are shown. Tapping opens a **pop-up sheet** (`Sheet.tsx`) listing shops of that category, nearest first.
4. **Curated rails**: horizontal rows of shop cards. Phase 1 lists are computed in the app (no admin work): "Welcome offers near you", "New on The Loyalty Loop" (approved in the last 30 days), "Trending" (`trending`/`trending_position`, existing), "Open now" (`opening_hours`). Phase 2 adds admin-made lists from a table.
5. Shop card: cover/logo, name, category, distance, an amber "Welcome: Free coffee" ribbon when an offer is live, heart to save (existing `favourites`).

### States

| State | What the shopper sees |
|---|---|
| Loading, first time | Skeleton tiles and rail placeholders (`Skeleton.tsx`) at final size; no layout jump. |
| Loading, later | The last saved list from `home-cache` at once, refreshed in the background. |
| Empty (no shops in the area / country) | Whirl illustration, "No shops here yet. Know a great local spot?" and the existing shop-request button (`ShopRequests.tsx`). |
| Category with no shops | Tile not shown. |
| Rail with no shops | Rail not shown (never an empty row). |
| Location off / refused | Map strip centres on the shops; rails sorted by name/newest; a small "Turn on location to see the closest first" line with a button (existing `useUserLocation` flow). No system-style alert. |
| Shops without coordinates | Listed in tiles and rails, absent from the map strip; distance hidden. |
| Error | Tile-shaped message "We couldn't load shops. Check your connection." with a Try again button. |
| Offline | Outage/offline banner (existing) plus cached data; map tiles may be grey, so the strip shows "Map needs a connection" over it. |
| Signed out (guest) | Same tab, reads public shops (`businesses_select_public` already allows `anon`). Claiming an offer asks to sign in via `showAlert` with a "Sign in" button. |
| Demo accounts | Only demo shops (existing `businesses_demo_scope`). |

### Data

- **Coordinates:** 2 of 5 shops lack `lat`/`lng`. Use the Business app pin picker (exists) and, once, an admin backfill by geocoding the postcode (postcodes.io for UK postcodes needs no key; Nominatim needs a custom User-Agent, see handoff lesson). Add a "Put your shop on the map" nudge tile on the Business dashboard when `lat` is null.
- **Categories:** keep `businesses.category` as text, but standardise on the website list (`Café, Restaurant, Barber, Salon, Bakery, Retail, Other`). Copy that list into the shopper app (as the other shared files are copied today). No migration needed for phase 1; an optional check constraint later, after cleaning values.
- **Curated lists (phase 2):** new tables `discover_lists` and `discover_list_items` (SQL below), public read, admin write.

---

## 4. Feature 2: First-visit welcome offer

### Before / after

- **Owner before:** can set a birthday treat and win-back coupons, but has no hook for people who have never visited.
- **Owner after:** in Business app → Loyalty settings, a "Welcome offer" card (same pattern as the birthday card): switch on, write the offer ("Free coffee", up to 60 characters), optional small print, optional daily limit. Preview of how it looks in Discover. Staff see "Welcome offer available" on the scan and confirm with one button.
- **Shopper before:** has to join a card and come back several times before getting anything.
- **Shopper after:** sees "Free coffee on your first visit" on the shop card and shop page. In the shop they tap **Use welcome offer**, a sheet shows their normal QR with the offer title above it. Staff scan and tap **Give welcome offer**. The shopper gets a celebration (existing `RewardCelebration`), the offer is marked used, and they are now a member of that shop's card.

### Redemption at the counter (follows the existing stamp flow)

Chosen: **staff confirm after the normal scan.** The shopper cannot redeem on their own phone; only staff can, which is the main anti-fraud control and matches how win-back coupons and rewards work.

1. Shopper opens the shop page, taps "Use welcome offer". Sheet shows the existing stamp QR (`profiles.stamp_code`) and "Show this to staff". No server call is needed to show it, so it works on a weak signal.
2. Staff scan (or type the code) in the Business app as for a stamp. `lookup_user_by_stamp_code` → member panel.
3. The member panel calls the new `welcome_offer_status(_business_id, _user_id)` (or `get_scanned_member_details` gets a new field; a new RPC is safer for old app versions). If eligible, an amber tile appears: "Welcome offer: Free coffee — first visit" with **Give welcome offer**.
4. Staff tap it → `redeem_welcome_offer(_business_id, _user_id, _client_ref)`. Button shows a spinner and cannot fire twice; `_client_ref` makes a retry safe.
5. Server, in one transaction: checks staff permission, locks, checks eligibility, inserts the redemption, creates the membership if missing with `join_source = 'welcome'`, returns the offer title. Business app shows `showAlert("Welcome offer given", "Give them: Free coffee. They're now on your loyalty card.")`. Staff can then add today's stamp as usual (or the server adds it, see open question 2).
6. Shopper's app picks it up on next refresh (and via the existing reward push if wired): the offer changes to "Used on 15 Dec" and the card appears in their wallet.

Not chosen: a separate welcome-offer QR (like reward QR codes). It adds a second code type and a new token table for no extra safety, since staff still confirm.

**Offline:** like rewards, refused offline in the Business app ("Welcome offers need a connection so they can only be used once"). It is never queued.

### "First visit" rule

Eligible when, for that shop: the offer is on; the shopper has **no row** in `welcome_offer_redemptions` for it; and the shopper has **no non-voided transaction** at that shop (so an existing regular cannot claim it). An existing membership with no visits (joined online, never came) still counts as a first visit.

### Abuse and double redemption (all enforced on the server)

| Risk | Control |
|---|---|
| Same shopper twice at one shop | `unique (business_id, user_id)` on `welcome_offer_redemptions`; `FOR UPDATE` on the offer row; check of earlier transactions. |
| Double tap / network retry | `_client_ref uuid unique`; a repeat with the same ref returns the first result, not an error. |
| Shopper redeems themselves | Only `can_record_manual_spend(_business_id, auth.uid())` callers (owner/active staff/admin) may call it. No insert policy for shoppers. |
| Many fake accounts | Account must have a confirmed email (`auth.users.email_confirmed_at`), not be a demo account unless the shop is a demo shop, and staff see the shopper's name on the scan. Optional per-shop `daily_limit`. Rate limit `check_rate_limit('redeem_welcome_offer', 30, 60)`. |
| Owner edits the offer after it was given | Redemption stores `offer_title` as given. |
| Staff misuse (giving many) | Every redemption records `redeemed_by`; owner sees a list in the Business app; void within 24 h by owner only (`voided_at`), which does **not** reopen the offer. |
| Old app versions | Old Business apps never see the tile, so they never redeem; the offer is simply unused there. Old shopper apps ignore the new table. All get the OTA. |

### Business app screens and states

- **Welcome offer card** in Loyalty settings: off (default) / on with text. Empty text blocks saving with an inline message. Saving shows a spinner; failure uses `showAlert` with Try again. First time: short explainer "New customers see this in Discover and get it once, on their first visit."
- **Scan panel tile:** loading (placeholder at tile size), eligible (amber tile + button), already used ("Welcome offer used on 3 Dec" in muted text), not eligible because they have visited before (no tile), offline (tile with "Needs a connection"), error (tile with Try again).
- **Owner list** (phase 2): "Welcome offers given" with date, customer first name, staff name, void button for 24 h.

### Shopper app screens and states

- Shop card / shop page ribbon: shown only when offer is on and the shopper has not used it.
- "Use welcome offer" sheet: QR + offer + small print. Signed out → `showAlert` asking to sign in. Already used → ribbon reads "Used on …" and the button is gone. Offline → the sheet still shows the QR (it is static) with a note that staff need a connection.
- After redemption: celebration, membership card appears; the Discover "Welcome offers near you" rail drops that shop.

---

## 5. Proposed migration (text only, NOT applied)

File name when built: `supabase/migrations/2026121xxxxxxx_welcome_offers_discover.sql`. Additive only; safe for every app version on phones.

```sql
-- Welcome offers and discover lists. NOT APPLIED. Design 2026-12-15.
begin;

-- 1. One welcome offer per shop.
create table if not exists public.welcome_offers (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  title       text not null check (char_length(trim(title)) between 2 and 60),
  small_print text check (small_print is null or char_length(small_print) <= 200),
  enabled     boolean not null default false,
  daily_limit integer check (daily_limit is null or daily_limit between 1 and 500),
  updated_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id)
);
alter table public.welcome_offers enable row level security;

-- Anyone may read live offers of shops they can see (businesses RLS applies in the subquery).
create policy welcome_offers_select_public on public.welcome_offers
  for select to anon, authenticated
  using (enabled and exists (select 1 from public.businesses b where b.id = business_id));
create policy welcome_offers_select_owner on public.welcome_offers
  for select to authenticated
  using (exists (select 1 from public.businesses b where b.id = business_id and b.owner_id = (select auth.uid()))
         or public.has_role((select auth.uid()), 'admin'));
create policy welcome_offers_write_owner on public.welcome_offers
  for all to authenticated
  using (exists (select 1 from public.businesses b where b.id = business_id and b.owner_id = (select auth.uid()))
         or public.has_role((select auth.uid()), 'admin'))
  with check (exists (select 1 from public.businesses b where b.id = business_id and b.owner_id = (select auth.uid()))
         or public.has_role((select auth.uid()), 'admin'));

-- 2. Redemptions: written only by the RPC below.
create table if not exists public.welcome_offer_redemptions (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  offer_title text not null,
  redeemed_at timestamptz not null default now(),
  redeemed_by uuid not null references auth.users(id),
  client_ref  uuid not null unique,
  voided_at   timestamptz,
  voided_by   uuid references auth.users(id),
  unique (business_id, user_id)
);
create index if not exists welcome_offer_redemptions_user_idx on public.welcome_offer_redemptions(user_id);
alter table public.welcome_offer_redemptions enable row level security;

create policy welcome_redemptions_select on public.welcome_offer_redemptions
  for select to authenticated
  using (user_id = (select auth.uid())
         or exists (select 1 from public.businesses b where b.id = business_id and b.owner_id = (select auth.uid()))
         or public.is_active_staff_of(business_id, (select auth.uid()))
         or public.has_role((select auth.uid()), 'admin'));
-- No insert/update/delete policies: only SECURITY DEFINER functions write.

-- 3. Allow the new join source.
alter table public.memberships drop constraint if exists memberships_join_source_check;
alter table public.memberships add constraint memberships_join_source_check
  check (join_source is null or join_source in ('web', 'qr', 'link', 'welcome'));

-- 4. Status for the scan panel.
create or replace function public.welcome_offer_status(_business_id uuid, _user_id uuid)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare _offer public.welcome_offers; _used public.welcome_offer_redemptions;
begin
  if not public.can_record_manual_spend(_business_id, auth.uid()) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into _offer from public.welcome_offers where business_id = _business_id and enabled;
  if not found then return jsonb_build_object('state', 'none'); end if;
  select * into _used from public.welcome_offer_redemptions where business_id = _business_id and user_id = _user_id;
  if found then return jsonb_build_object('state', 'used', 'redeemed_at', _used.redeemed_at); end if;
  if exists (select 1 from public.transactions t where t.business_id = _business_id and t.user_id = _user_id and t.voided_at is null) then
    return jsonb_build_object('state', 'visited_before');
  end if;
  return jsonb_build_object('state', 'eligible', 'title', _offer.title, 'small_print', _offer.small_print);
end $$;

-- 5. Redeem (staff only), idempotent on _client_ref.
create or replace function public.redeem_welcome_offer(_business_id uuid, _user_id uuid, _client_ref uuid)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare _caller uuid := auth.uid(); _offer public.welcome_offers; _prev public.welcome_offer_redemptions;
begin
  if _business_id is null or _user_id is null or _client_ref is null then raise exception 'invalid_arguments'; end if;
  if not public.can_record_manual_spend(_business_id, _caller) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not public.check_rate_limit('redeem_welcome_offer', 30, 60) then raise exception 'rate_limited'; end if;

  select * into _prev from public.welcome_offer_redemptions where client_ref = _client_ref;
  if found then return jsonb_build_object('title', _prev.offer_title, 'repeat', true); end if;

  select * into _offer from public.welcome_offers where business_id = _business_id and enabled for update;
  if not found then raise exception 'welcome_offer_off'; end if;
  if not exists (select 1 from auth.users u where u.id = _user_id and u.email_confirmed_at is not null) then
    raise exception 'account_not_confirmed';
  end if;
  if public.is_demo_account(_user_id) <> coalesce((select is_demo from public.businesses where id = _business_id), false) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if exists (select 1 from public.welcome_offer_redemptions where business_id = _business_id and user_id = _user_id) then
    raise exception 'welcome_already_used';
  end if;
  if exists (select 1 from public.transactions t where t.business_id = _business_id and t.user_id = _user_id and t.voided_at is null) then
    raise exception 'welcome_not_first_visit';
  end if;
  if _offer.daily_limit is not null and (select count(*) from public.welcome_offer_redemptions r
        where r.business_id = _business_id and r.redeemed_at >= date_trunc('day', now())) >= _offer.daily_limit then
    raise exception 'welcome_daily_limit';
  end if;

  insert into public.welcome_offer_redemptions (business_id, user_id, offer_title, redeemed_by, client_ref)
  values (_business_id, _user_id, _offer.title, _caller, _client_ref);

  insert into public.memberships (user_id, business_id, join_source)
  values (_user_id, _business_id, 'welcome')
  on conflict (user_id, business_id) do nothing;

  return jsonb_build_object('title', _offer.title, 'repeat', false);
end $$;

revoke all on function public.welcome_offer_status(uuid, uuid) from public, anon;
revoke all on function public.redeem_welcome_offer(uuid, uuid, uuid) from public, anon;
grant execute on function public.welcome_offer_status(uuid, uuid) to authenticated;
grant execute on function public.redeem_welcome_offer(uuid, uuid, uuid) to authenticated;

-- 6. Phase 2: curated discover lists (admin-made).
create table if not exists public.discover_lists (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 2 and 40),
  country_code text,
  position smallint not null default 0,
  is_published boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.discover_list_items (
  list_id uuid not null references public.discover_lists(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  position smallint not null default 0,
  primary key (list_id, business_id)
);
alter table public.discover_lists enable row level security;
alter table public.discover_list_items enable row level security;
create policy discover_lists_read on public.discover_lists for select to anon, authenticated using (is_published);
create policy discover_lists_admin on public.discover_lists for all to authenticated
  using (public.has_role((select auth.uid()), 'admin')) with check (public.has_role((select auth.uid()), 'admin'));
create policy discover_items_read on public.discover_list_items for select to anon, authenticated
  using (exists (select 1 from public.discover_lists l where l.id = list_id and l.is_published));
create policy discover_items_admin on public.discover_list_items for all to authenticated
  using (public.has_role((select auth.uid()), 'admin')) with check (public.has_role((select auth.uid()), 'admin'));

commit;
```

Things to confirm before applying: the exact signatures of `can_record_manual_spend`, `is_active_staff_of`, `is_demo_account` and `check_rate_limit` (read from live, not assumed); that the membership insert triggers (`enforce_membership_insert_defaults`) accept a row inserted from a definer function for another user; and that the `memberships_join_source_check` swap holds a lock only briefly (5 shops, 6 memberships: trivial today).

No edge function is needed. The existing reward push (`notify_reward_redeemed`) could be reused later to tell the shopper.

---

## 6. Compatibility with apps already on phones

- All changes are new tables, new functions and one widened check constraint. Nothing is renamed or dropped; no existing column changes type.
- Old shopper apps: ignore the new tables; Discover stays hidden in them until the OTA flips `SHOW_DISCOVER_TAB`.
- Old Business apps: never call the new RPCs, so they never show or give the offer. Harmless; staff on old versions just cannot give it. All versions receive the same OTA.
- The welcome offer adds a membership server-side: old shopper apps already handle a membership they did not create (staff-side joins exist today).
- Rollback: republish the previous OTA group; the tables can stay (unused) or be dropped in a later migration.

---

## 7. Phased plan

| Phase | What | Ships as |
|---|---|---|
| 0 | Owner answers the open questions. Fill missing pins for the 2 shops; standardise category values. | Data edits (owner's yes) |
| 1 | Discover tab: map strip, category tiles + sheet, computed rails, all states. Re-enable tab. | Shopper OTA, all runtimes |
| 2 | Welcome offer: migration (sections 1–5), Business settings card + scan tile, shopper ribbon + sheet, "Welcome offers near you" rail. Website owner settings twin (`apps/web/src/pages/owner/Settings.tsx`). | Migration, then OTAs for both apps, website push |
| 3 | Curated lists: migration part 6, admin editor on `/access`, rails read from the tables. Owner "welcome offers given" list with void. | Migration, website, shopper OTA |
| Later | Short shop videos (out of scope). | |

Each phase: worktree from `origin/main`, real `npm ci`, `npx tsc --noEmit` in each app, `npm --prefix apps/web run build`, handoff entry, owner's yes before commit/migration/OTA.

---

## 8. How each piece would be checked

- **Migration:** apply on a Supabase branch first; as an anon, a shopper, an owner of shop A, staff of shop A and an owner of shop B, run selects and RPC calls: shopper cannot insert a redemption; owner B cannot redeem at A; a second redeem raises `welcome_already_used`; same `_client_ref` twice returns `repeat: true`; a shopper with a past transaction gets `welcome_not_first_visit`; daily limit trips; unconfirmed email refused; demo/real mismatch refused. `get_advisors` (security) shows no new warnings.
- **Integration test:** add `apps/api/test/integration/welcome-offer.test.mjs` beside `birthday-rewards.test.mjs`.
- **Apps:** `npx tsc --noEmit` in both apps; walk the first, loaded and failed render of every new component by hand; run in Expo on a phone for each state in the tables above (location off, offline, signed out, shop without pin, empty category).
- **Counter flow:** with Test Shop, a test shopper and the Business app on two phones: claim, scan, give, then try again (refused), try in aeroplane mode (refused with message), tap Give twice quickly (one redemption).
- **OTA:** verify each uploaded bundle contains the project ref and a new text string (release checklist step 6).
- **Not checkable without a phone:** map strip look on Android (PNG pins), sheet gestures, celebration. The report must say "not checked on a phone" until the owner looks.

---

## 9. Owner decisions (2026-12-15)

The owner said "Take recommendations"; where the doc gave none, the main chat's defaults were used.

1. **Every shop** can create a welcome offer (verification is shadow-only, gating would block everyone).
2. **Offer only.** Staff add the stamp as normal.
3. **Yes**, a shopper who joined online but never visited counts as a first visit.
4. Confirmed email plus staff confirmation, and a **daily limit per shop ON by default** (owner can change it). No minimum account age. → In the migration, `welcome_offers.daily_limit` gets a default (value to pick when phase 2 is built, e.g. 20).
5. **Discover replaces the Map tab** in the bottom bar (stays at 5 items); the map strip opens the full map.
6. **Automatic lists first**, admin-made lists later.
7. **Keep the website's seven categories.**
8. **Yes**, suggest wording per category, reusing the website's example copy (`signupReward` in `apps/web/src/lib/categories.ts`).
9. **Keep** the old photo-feed Discover code for the later video phase.
10. **Yes**, geocode the two shops without a pin from their postcodes and add the Business dashboard nudge. Checked 2026-12-15: both shops without a pin ("Meximo", one real and pending, one demo) have **no postcode and no address**, so they cannot be geocoded. They need a pin set in the Business app's map picker or an address from the owner first.

## Original open questions

1. **Who may create a welcome offer?** Every shop, or only approved/verified shops (verification is in shadow mode)?
2. **Does redeeming also give the first stamp/points?** Options: (a) offer only, staff add the stamp as normal (recommended, keeps one rule per action); (b) the server adds one stamp automatically.
3. **Does a shopper who already joined online but never visited still count as "first visit"?** Recommended yes.
4. **Fraud limits:** is a confirmed email plus staff confirmation enough, or do you want a daily limit per shop switched on by default, or a minimum account age (e.g. 24 h)?
5. **Discover tab placement:** replace the Map tab (map strip inside Discover opens full map), or add Discover as a sixth bar item? The bar already has Home, Map, News, Rewards, Saved.
6. **Curated lists:** happy with automatic lists first (new, trending, welcome offers, open now) and admin-made lists later?
7. **Categories:** keep the website's seven (`Café, Restaurant, Barber, Salon, Bakery, Retail, Other`) or add more (e.g. Takeaway, Gym, Beauty)?
8. **Offer wording limits:** should the app suggest offers per category (the website already has example copy such as "Free coffee just for joining")?
9. **Should the old photo-feed Discover code be removed** when the new tab ships, or kept for the later video phase?
10. **Map backfill:** OK to geocode the two shops without pins from their postcodes, and to show a "put your shop on the map" nudge on the Business dashboard?
