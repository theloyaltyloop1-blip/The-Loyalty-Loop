import { supabase } from './supabase'
import type { ProgrammeSnapshot, ShopRpcArgs } from '@loyalty-loop/loyalty'
import type { ProgrammeRules } from '@loyalty-loop/loyalty/programme-rules'

export interface LoyaltyConfig {
  stamps_required?: number
  stamp_icon?: string
  signup_reward_title?: string
  /** Points shops: points earned per £1 (1..1000). */
  points_per_pound?: number
}

export interface DayHours {
  closed: boolean
  open: string
  close: string
}

export type OpeningHours = Partial<Record<'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun', DayHours>>

export interface Business {
  id: string
  owner_id: string
  name: string
  slug: string
  category: string | null
  description: string | null
  address: string | null
  postcode: string | null
  lat: number | null
  lng: number | null
  website: string | null
  phone: string | null
  instagram: string | null
  tiktok: string | null
  youtube: string | null
  brand_color: string
  logo_url: string | null
  cover_url: string | null
  opening_hours: OpeningHours | null
  rating_avg?: number | null
  rating_count?: number | null
  loyalty_type: 'stamp_card' | 'points' | 'tiered'
  loyalty_config: LoyaltyConfig
  reward_model: 'stamp_legacy' | 'spend_threshold' | 'tiers' | 'points' | 'custom'
  /** Custom programmes only (reward_model = 'custom'). */
  programme_rules?: ProgrammeRules | null
  reward_threshold_pence: number | null
  /** Birthday bonus stamps/points (stamp and points shops); null = off; missing until the birthday migration is applied. */
  birthday_bonus?: number | null
  /** Free birthday item ("Free coffee"); null = off; exclusive with birthday_bonus; missing until the free-item migration is applied. */
  birthday_reward_item?: string | null
  /** Automatic win-back emails each morning; missing until the automatic win-back migration is applied. */
  winback_auto_enabled?: boolean
  /** Days without a visit before a member counts as gone quiet (7 to 365). */
  winback_threshold_days?: number
  manual_spend_max_pence: number
  features: string[] | null
  halal_certifier: string | null
  verification_status: 'unverified' | 'pending' | 'verified' | 'rejected'
  /** 'pending' while a new shop waits for verification (hidden from shoppers). */
  approval_status?: 'pending' | 'approved' | 'rejected'
  verification_submitted_at: string | null
  is_active: boolean
  whatsapp_onboarding_enabled: boolean
  trending: boolean
  trending_position: number | null
}

export interface RewardCatalogItem {
  id: string
  business_id: string
  title: string
  description: string | null
  stamp_threshold: number
  spend_threshold_pence: number | null
  sort_order: number
  points_cost?: number | null
}

export interface Membership {
  id: string
  user_id: string
  business_id: string
  stamp_count: number
  points_balance: number
  reward_progress_pence: number
  promos_opted_out: boolean
  visit_count?: number | null
  last_activity_at?: string | null
  current_tier_id?: string | null
  current_tier?: string | null
}

export interface MembershipTier {
  id: string
  business_id: string
  name: string
  spend_threshold_pence: number
  perks: string[] | null
  colour: string | null
  sort_order: number
}

export async function fetchBusinesses(): Promise<Business[]> {
  const { data, error } = await supabase.from('businesses').select('*').order('created_at')
  if (error) throw error
  return data as Business[]
}

export async function fetchBusinessBySlug(slug: string): Promise<Business | null> {
  const { data, error } = await supabase.from('businesses').select('*').eq('slug', slug).maybeSingle()
  if (error) throw error
  return data as Business | null
}

export async function fetchOwnedBusinesses(ownerId: string): Promise<Business[]> {
  const { data, error } = await supabase
    .from('businesses')
    .select('*')
    .eq('owner_id', ownerId)
    .order('created_at')
  if (error) throw error
  return data as Business[]
}

export async function updateBusiness(id: string, patch: Partial<Business>): Promise<Business> {
  const { data, error } = await supabase.from('businesses').update(patch).eq('id', id).select().single()
  if (error) throw error
  return data as Business
}

/** The edge function checks owner/admin access and cleans Storage after the RPC. */
export async function deleteOwnedBusiness(businessId: string, confirmationName: string) {
  const { data, error } = await supabase.functions.invoke('delete-business', {
    body: { business_id: businessId, confirmation_name: confirmationName.trim() },
  })
  if (error) {
    const context = (error as { context?: Response }).context
    const detail = context ? await context.json().catch(() => null) : null
    throw new Error(typeof detail?.error === 'string' && detail.error.trim() ? detail.error : 'Could not delete the shop. Please try again.')
  }
  if (data?.error) throw new Error(data.error)
  if (!data?.deleted) throw new Error('Could not confirm shop deletion.')
  if (data.leftovers?.length) {
    throw new Error(`Shop deleted, but some files could not be removed. Contact support with these paths: ${data.leftovers.join(', ')}`)
  }
}

/** Transfers a shop to an existing Loyalty Loop account. The database checks
 * that the caller owns the shop; owner IDs are never changed in the browser. */
export async function transferOwnedBusinessOwnership(businessId: string, newOwnerEmail: string) {
  const { error } = await supabase.rpc('transfer_owned_business_ownership', {
    _business_id: businessId,
    _new_owner_email: newOwnerEmail.trim(),
  })
  if (error) throw error
}

/** Admin-only: move a shop to an existing account and make that account a
 * business owner. The database function performs the permission check and
 * records the handoff in the platform audit log. */
export async function adminTransferBusinessOwnership(businessId: string, newOwnerEmail: string) {
  const { error } = await supabase.rpc('admin_transfer_business_ownership', {
    _business_id: businessId,
    _new_owner_email: newOwnerEmail.trim(),
  })
  if (error) throw error
}

/** Owner onboarding: creates the shop, its programme and its rewards or tiers in
 * ONE database transaction (create_shop_with_programme), so a failure can never
 * leave a half-created shop. The caller becomes the owner and the shop goes live
 * immediately. Build `args` with buildShopArgs from @loyalty-loop/loyalty. */
export async function createShopWithProgramme(
  values: { name: string; category: string; country_code: string; brand_color: string },
  args: ShopRpcArgs
): Promise<string> {
  const { data, error } = await supabase.rpc('create_shop_with_programme', {
    _name: values.name,
    _category: values.category,
    _country_code: values.country_code,
    _programme: args._programme,
    _brand_color: values.brand_color,
    _stamps_required: args._stamps_required,
    _points_per_pound: args._points_per_pound,
    _rewards: args._rewards,
    _tiers: args._tiers,
  })
  if (error) throw error
  return data as string
}

/** Creates a shop running an AI-designed custom programme (rules are re-checked by the database). */
export async function createShopWithCustomProgramme(
  values: { name: string; category: string; country_code: string; brand_color: string },
  rules: ProgrammeRules
): Promise<string> {
  const { data, error } = await supabase.rpc('create_shop_with_custom_programme', {
    _name: values.name,
    _category: values.category,
    _country_code: values.country_code,
    _rules: rules,
    _brand_color: values.brand_color,
  })
  if (error) throw error
  return data as string
}

/** Saves new custom rules for a shop (or moves a shop with no customer progress to custom). */
export async function setCustomProgramme(businessId: string, rules: ProgrammeRules): Promise<void> {
  const { error } = await supabase.rpc('set_custom_programme', { _business_id: businessId, _rules: rules })
  if (error) throw error
}

export interface DesignMessage { role: 'user' | 'assistant'; content: string }
export interface DesignAnswer {
  reply: string
  rules: ProgrammeRules | null
  unsupported: { request: string; closest: string }[]
}

/** One turn with the AI programme builder (edge function design-programme). */
export async function designProgramme(input: {
  messages: DesignMessage[]
  shop?: { name?: string; category?: string; currencySymbol?: string }
  businessId?: string
}): Promise<DesignAnswer> {
  const { data, error } = await supabase.functions.invoke('design-programme', {
    body: { messages: input.messages, shop: input.shop, business_id: input.businessId },
  })
  if (error) {
    let message = 'The programme builder could not answer. Try again.'
    try {
      const body = await (error as { context?: Response }).context?.json()
      if (body?.error) message = String(body.error)
    } catch { /* keep the default */ }
    throw new Error(message)
  }
  return data as DesignAnswer
}

const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
const FILE_EXTENSION_BY_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'application/pdf': 'pdf',
}

/**
 * File names and browser-reported MIME types can be forged. Check the leading
 * bytes as a user-friendly first line of defence; the Storage bucket and its
 * RLS policy enforce the same allow-list on the server for direct uploads.
 */
async function assertSafeUpload(file: File, allowedTypes: readonly string[], maxBytes: number, label: string) {
  if (!allowedTypes.includes(file.type)) {
    throw new Error(`Please choose an approved ${label} file type.`)
  }
  if (!file.size) {
    throw new Error('The selected file is empty.')
  }
  if (file.size > maxBytes) {
    throw new Error(`${label} must be ${Math.floor(maxBytes / 1024 / 1024)}MB or smaller.`)
  }

  const header = new Uint8Array(await file.slice(0, 16).arrayBuffer())
  const matches = (...bytes: number[]) => bytes.every((byte, index) => header[index] === byte)
  const ascii = (offset: number, value: string) => value.split('').every((char, index) => header[offset + index] === char.charCodeAt(0))
  const validSignature =
    (file.type === 'image/png' && matches(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) ||
    (file.type === 'image/jpeg' && matches(0xff, 0xd8, 0xff)) ||
    (file.type === 'image/webp' && ascii(0, 'RIFF') && ascii(8, 'WEBP')) ||
    (file.type === 'image/gif' && (ascii(0, 'GIF87a') || ascii(0, 'GIF89a'))) ||
    (file.type === 'application/pdf' && ascii(0, '%PDF-'))

  if (!validSignature) {
    throw new Error('This file does not match the selected file type. Please choose the original image or PDF file.')
  }
}

/** Uploads to the `logos`/`covers` public bucket at `{businessId}/{field}-{timestamp}.{ext}`,
 * then persists the resulting public URL onto the business row. Storage RLS
 * independently enforces that only the business owner can write into that
 * folder — this client-side check is just a fast, friendly failure. */
export async function uploadBusinessImage(
  businessId: string,
  field: 'logo_url' | 'cover_url',
  file: File
): Promise<Business> {
  await assertSafeUpload(file, ALLOWED_IMAGE_TYPES, MAX_IMAGE_BYTES, 'image')

  const bucket = field === 'logo_url' ? 'logos' : 'covers'
  const ext = FILE_EXTENSION_BY_MIME[file.type]
  const path = `${businessId}/${field}-${Date.now()}.${ext}`

  const { error: uploadError } = await supabase.storage.from(bucket).upload(path, file, {
    cacheControl: '3600',
    upsert: false,
    contentType: file.type,
  })
  if (uploadError) throw uploadError

  const { data: publicUrl } = supabase.storage.from(bucket).getPublicUrl(path)
  return updateBusiness(businessId, { [field]: publicUrl.publicUrl } as Partial<Business>)
}

export async function fetchMyMemberships(userId: string): Promise<Membership[]> {
  const { data, error } = await supabase.from('memberships').select('*').eq('user_id', userId)
  if (error) throw error
  return data as Membership[]
}

export async function fetchMembership(userId: string, businessId: string): Promise<Membership | null> {
  const { data, error } = await supabase
    .from('memberships')
    .select('*')
    .eq('user_id', userId)
    .eq('business_id', businessId)
    .maybeSingle()
  if (error) throw error
  return data as Membership | null
}

export async function joinBusiness(userId: string, businessId: string): Promise<Membership> {
  // Validate against Auth rather than trusting an ID held by an old browser
  // session. A deleted/expired account can otherwise produce a misleading
  // foreign-key failure when joining a card.
  const { data: authData, error: authError } = await supabase.auth.getUser()
  if (authError || !authData.user || authData.user.id !== userId) {
    throw new Error('Your session has expired. Please sign in again, then try joining this card.')
  }
  const { data, error } = await supabase
    .from('memberships')
    .upsert({ user_id: userId, business_id: businessId }, { onConflict: 'user_id,business_id' })
    .select()
    .single()
  if (error) throw error
  return data as Membership
}

/** Join from a shop's card page (`/card/<slug>?src=...`). Unlike joinBusiness this is a
 *  plain insert, so `join_source` is written once, when the membership is first made, and
 *  a member who joins again keeps their original row (and its source) untouched.
 *  If the database does not have the `join_source` column yet, it joins without it. */
export async function joinBusinessFromCard(userId: string, businessId: string, source: string): Promise<Membership> {
  const { data: authData, error: authError } = await supabase.auth.getUser()
  if (authError || !authData.user || authData.user.id !== userId) {
    throw new Error('Your session has expired. Please sign in again, then try joining this card.')
  }
  const existing = await fetchMembership(userId, businessId)
  if (existing) return existing
  const attempt = (row: Record<string, string>) => supabase.from('memberships').insert(row).select().single()
  let { data, error } = await attempt({ user_id: userId, business_id: businessId, join_source: source })
  if (error && /join_source/i.test(error.message + (error.details ?? ''))) {
    ;({ data, error } = await attempt({ user_id: userId, business_id: businessId }))
  }
  if (error) {
    // Joined in another tab a moment ago (unique user and shop): that membership is the answer.
    if (error.code === '23505') {
      const again = await fetchMembership(userId, businessId)
      if (again) return again
    }
    throw error
  }
  return data as Membership
}

/** The shop's membership levels, lowest first. Public to signed-in customers. */
export async function fetchMembershipTiers(businessId: string): Promise<MembershipTier[]> {
  const { data, error } = await supabase
    .from('membership_tiers')
    .select('id,business_id,name,spend_threshold_pence,perks,colour,sort_order')
    .eq('business_id', businessId)
    .order('spend_threshold_pence')
  if (error) throw error
  return data as MembershipTier[]
}

/** The customer's own £ spend at a shop over the last 12 months (they can read their own transactions). */
export async function fetchRollingSpendPence(userId: string, businessId: string): Promise<number> {
  const since = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString()
  const { data, error } = await supabase
    .from('transactions')
    .select('value')
    .eq('user_id', userId)
    .eq('business_id', businessId)
    .eq('type', 'spend')
    .is('voided_at', null)
    .gt('created_at', since)
  if (error) throw error
  return (data ?? []).reduce((sum, row) => sum + Number(row.value || 0), 0)
}

export async function fetchRewardCatalog(businessId: string): Promise<RewardCatalogItem[]> {
  const { data, error } = await supabase
    .from('reward_catalog')
    .select('*')
    .eq('business_id', businessId)
    .order('spend_threshold_pence', { nullsFirst: false })
  if (error) throw error
  return data as RewardCatalogItem[]
}

export async function addRewardCatalogItem(
  businessId: string,
  item: { title: string; description: string | null; stamp_threshold?: number; spend_threshold_pence?: number; points_cost?: number; sort_order: number }
): Promise<RewardCatalogItem> {
  const { data, error } = await supabase
    .from('reward_catalog')
    .insert({ business_id: businessId, stamp_threshold: 10, ...item })
    .select()
    .single()
  if (error) throw error
  return data as RewardCatalogItem
}

/** Resume path: a shop that exists but has no rewards or tiers yet. The shop's
 * programme is already fixed, so only its rewards or levels are added. */
export async function addProgrammeContent(businessId: string, args: ShopRpcArgs) {
  if (args._programme === 'tiers') {
    const { error } = await supabase.from('membership_tiers').insert(
      args._tiers.map((tier, index) => ({ business_id: businessId, ...tier, sort_order: index }))
    )
    if (error) throw error
    return
  }
  const { error } = await supabase.from('reward_catalog').insert(
    args._rewards.map((reward, index) => ({
      business_id: businessId,
      title: reward.title,
      description: reward.description || null,
      stamp_threshold: args._programme === 'stamps' ? reward.stamp_threshold : args._programme === 'spend' ? 10 : 1,
      spend_threshold_pence: reward.spend_threshold_pence ?? null,
      points_cost: reward.points_cost ?? null,
      sort_order: index,
    }))
  )
  if (error) throw error
}

/** Points shops: change a reward's title, details, points cost or order. */
export async function updateRewardCatalogItem(
  id: string,
  patch: { title: string; description: string | null; points_cost: number; sort_order: number },
) {
  const { error } = await supabase.from('reward_catalog').update(patch).eq('id', id)
  if (error) throw error
}

/**
 * Tiers shops: write the level ladder. Existing levels are updated in place
 * (so memberships keep pointing at them), new ones inserted, removed ones
 * deleted. The database recomputes every customer's level after the change.
 */
export async function saveMembershipTiers(
  businessId: string,
  levels: { id?: string; row: Record<string, unknown> }[],
  removedIds: string[],
) {
  for (const [index, level] of levels.entries()) {
    if (level.id) {
      const { error } = await supabase.from('membership_tiers').update({ ...level.row, sort_order: index }).eq('id', level.id)
      if (error) throw error
    } else {
      const { error } = await supabase.from('membership_tiers').insert({ business_id: businessId, ...level.row, sort_order: index })
      if (error) throw error
    }
  }
  if (removedIds.length) {
    const { error } = await supabase.from('membership_tiers').delete().in('id', removedIds)
    if (error) throw error
  }
}

export async function deleteRewardCatalogItem(id: string) {
  const { error } = await supabase.from('reward_catalog').delete().eq('id', id)
  if (error) throw error
}

export interface WinbackLogEntry {
  id: string
  business_id: string
  user_id: string
  recipient_email: string
  days_inactive: number
  coupon_code: string
  subject: string
  status: string
  error: string | null
  sent_at: string
}

export async function fetchWinbackLog(businessId: string): Promise<WinbackLogEntry[]> {
  const { data, error } = await supabase
    .from('winback_email_log')
    .select('*')
    .eq('business_id', businessId)
    .order('sent_at', { ascending: false })
    .limit(50)
  if (error) throw error
  return data as WinbackLogEntry[]
}

export async function triggerWinbackEmails(businessId: string, daysInactiveThreshold: number) {
  const { data, error } = await supabase.functions.invoke('send-winback-emails', {
    body: { business_id: businessId, days_inactive_threshold: daysInactiveThreshold },
  })
  if (error) throw error
  return data as { sent: number; skipped: number; errors: number; remaining?: number; message?: string }
}

export interface WinbackPreview {
  send_now: { would_send: number; skipped: number; waiting: number }
  automatic: { would_send: number; waiting: number }
}

/** Counts only, sends nothing. Uses preview_for, never business_id: the older function
 * ignored dry_run and would have sent, but rejects a body without business_id. Null when
 * the function can't answer (for example before the automatic win-back version is deployed). */
export async function previewWinbackEmails(businessId: string, daysInactiveThreshold: number): Promise<WinbackPreview | null> {
  const { data, error } = await supabase.functions.invoke('send-winback-emails', {
    body: { preview_for: businessId, days_inactive_threshold: daysInactiveThreshold },
  })
  if (error || !data || typeof data !== 'object' || !('automatic' in data)) return null
  return data as WinbackPreview
}

export interface WinbackAutoRun {
  run_on: string
  sent: number
  failed: number
  waiting: number
  finished_at: string | null
}

/** The latest automatic run for this shop, or null (none yet, or table not there yet). */
export async function fetchLastWinbackAutoRun(businessId: string): Promise<WinbackAutoRun | null> {
  const { data, error } = await supabase
    .from('winback_auto_runs')
    .select('run_on, sent, failed, waiting, finished_at')
    .eq('business_id', businessId)
    .order('run_on', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) return null
  return (data as WinbackAutoRun | null) ?? null
}

/** Owner/admin only — enforced by the transactions_insert_owner_or_admin RLS
 * policy, not by this function. Real staff/customer scanning UI lands
 * separately; this is what lets us prove handle_stamp_transaction() works
 * end-to-end before that UI exists. */
export interface StampCodeMatch {
  id: string
  first_name: string | null
  last_name: string | null
}

/** Resolves a customer's short manual code to their id/name via the
 * lookup_user_by_stamp_code RPC — rate-limited and owner/admin-gated
 * server-side, never a direct client select against profiles (RLS on
 * profiles is self-only). */
export async function lookupUserByStampCode(code: string): Promise<StampCodeMatch | null> {
  const { data, error } = await supabase.rpc('lookup_user_by_stamp_code', { _code: code.replace(/\s+/g, '').toUpperCase() })
  if (error) throw error
  return (data as StampCodeMatch[])[0] ?? null
}

/** Awards progress (a stamp / a point / a visit, depending on the shop's
 * loyalty_type — the transactions row is the same either way, the trigger
 * branches on loyalty_type). Enforced server-side by
 * transactions_insert_owner_or_admin: only the business owner/admin, and
 * only if the target customer already has a membership row. */
export async function awardProgress(businessId: string, userId: string, value = 1) {
  const clientRef = crypto.randomUUID()
  const { error } = await supabase
    .from('transactions')
    .insert({ user_id: userId, business_id: businessId, type: 'stamp', value, client_ref: clientRef })
  if (error) throw error
  return clientRef
}

/** What the database gave a just-saved visit for the member's birthday: bonus stamps/points
 * and/or a free item. Before the migrations the columns do not exist: the read falls back,
 * and nothing is returned for what is missing. */
export async function fetchBirthdayResult(find: { clientRef: string } | { transactionId: string }): Promise<{ bonus: number; item: string | null }> {
  const read = (columns: string) => {
    const query = supabase.from('transactions').select(columns)
    return ('clientRef' in find ? query.eq('client_ref', find.clientRef) : query.eq('id', find.transactionId)).maybeSingle()
  }
  let { data, error } = await read('birthday_bonus, birthday_item')
  if (error) ({ data, error } = await read('birthday_bonus'))
  if (error || !data) return { bonus: 0, item: null }
  const row = data as unknown as { birthday_bonus?: number; birthday_item?: string | null }
  return { bonus: Number(row.birthday_bonus ?? 0), item: row.birthday_item ?? null }
}

// ---------------------------------------------------------------------
// Spend (£) entry by staff (ARCH_PLAN.md §4.10–4.11)
// ---------------------------------------------------------------------

export interface SpendSummary extends ProgrammeSnapshot {
  rewardModel: string
  member: boolean
  progressPence: number | null
  redemptionBlocked: boolean
  thresholdPence: number | null
  nextRewardTitle: string | null
  manualMaxPence: number
  linked: boolean
  manualToday: number
  nextAllowedAt: string | null
}

export interface SpendResult extends ProgrammeSnapshot {
  status: 'recorded' | 'duplicate'
  transactionId: string
  amountPence: number
  progressPence: number
  thresholdPence: number | null
  nextRewardTitle: string | null
  rewardsEarned: number | null
}

export interface RecentSpend {
  id: string
  value: number
  created_at: string
}

export const formatPounds = (pence: number) => `£${(pence / 100).toFixed(2)}`

/** Parses what an owner typed ("20", "£20", "20.50") into pence (£1–£10,000), or null. */
export function parsePoundsToPence(value: string): number | null {
  const cleaned = value.replace(/[£,\s]/g, '')
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null
  const pence = Math.round(Number(cleaned) * 100)
  return pence >= 100 && pence <= 1_000_000 ? pence : null
}

/** Plain-English copy for the database's refusal codes. */
export function spendErrorMessage(error: unknown): string {
  const e = error as { message?: string; details?: string } | null
  const message = e?.message ?? ''
  if (message.includes('business is inactive')) return 'This shop is inactive. Ask the owner to reactivate it before adding a purchase.'
  if (message.includes('amount_out_of_range')) {
    const cap = Number(e?.details)
    return Number.isFinite(cap) && cap > 0
      ? `Each entry can be at most ${formatPounds(cap)}. The shop owner can change this limit.`
      : "That amount is outside this shop's limit."
  }
  if (message.includes('not_a_member')) return "This customer hasn't joined your shop yet."
  if (message.includes('shop_not_spend_based')) return "This shop isn't using spend rewards yet."
  if (message.includes('linked_customer_payment_method_required')) return 'Choose how the customer paid.'
  if (message.includes('manual_daily_limit_reached')) return 'This customer has had 3 manual entries here today.'
  if (message.includes('manual_too_soon')) {
    const at = e?.details ? new Date(e.details) : null
    return at && !Number.isNaN(at.getTime())
      ? `The next manual entry for this customer is allowed at ${at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' })}.`
      : 'Manual entries for this customer must be at least 30 minutes apart.'
  }
  if (message.includes('too_late')) return "It's too late to undo this entry. The shop owner can undo entries for 7 days."
  if (message.includes('already_undone')) return 'This entry has already been undone.'
  if (message.includes('not_allowed')) return "You don't have permission to do this."
  return message || 'Something went wrong. Please try again.'
}

/** Staff turn a customer's points into money off ("3 points = £1 off"). Custom programmes only. */
export async function redeemPointsForCash(
  businessId: string, customerId: string, points: number, clientRef: string
): Promise<{ status: 'redeemed' | 'duplicate'; pointsUsed: number; discountPence: number; pointsBalance: number }> {
  const { data, error } = await supabase.rpc('redeem_points_for_cash', {
    _business_id: businessId, _customer_id: customerId, _points: points, _client_ref: clientRef,
  })
  if (error) throw error
  return data as { status: 'redeemed' | 'duplicate'; pointsUsed: number; discountPence: number; pointsBalance: number }
}

export function cashRedeemErrorMessage(e: unknown): string {
  const raw = (e as { message?: string } | null)?.message ?? ''
  if (raw.includes('not_enough_points')) return "They don't have enough points for that."
  if (raw.includes('above_visit_limit')) return "That's more than this shop allows off in one visit."
  if (raw.includes('points_not_a_whole_step')) return 'Points come off in whole steps.'
  if (raw.includes('not_allowed')) return "You don't have permission to do that here."
  if (raw.includes('shop_has_no_cash_value')) return "This shop's programme doesn't turn points into money."
  return 'Could not take the points off. Try again.'
}

export async function fetchSpendSummary(businessId: string, userId: string): Promise<SpendSummary> {
  const { data, error } = await supabase.rpc('scanned_member_spend_summary', { _customer_id: userId, _business_id: businessId })
  if (error) throw error
  return data as SpendSummary
}

/** clientRef makes a retry after a dropped connection safe: the server never
 * credits the same purchase twice. */
export async function recordManualSpend(
  businessId: string,
  userId: string,
  amountPence: number,
  paymentMethod: 'cash' | 'unlinked_card' | null,
  clientRef: string,
): Promise<SpendResult> {
  const { data, error } = await supabase.rpc('record_manual_spend', {
    _business_id: businessId,
    _customer_id: userId,
    _amount_pence: amountPence,
    _payment_method: paymentMethod,
    _client_ref: clientRef,
  })
  if (error) throw error
  return data as SpendResult
}

export async function undoManualSpend(transactionId: string, reason: string) {
  const { error } = await supabase.rpc('undo_manual_spend', { _transaction_id: transactionId, _reason: reason })
  if (error) throw error
}

/** The signed-in staff member's own entries from the last 10 minutes. */
export async function fetchMyRecentSpend(businessId: string, userId: string): Promise<RecentSpend[]> {
  const { data, error } = await supabase
    .from('transactions')
    .select('id,value,created_at')
    .eq('business_id', businessId)
    .eq('type', 'spend')
    .eq('recorded_by', userId)
    .is('voided_at', null)
    .gte('created_at', new Date(Date.now() - 10 * 60 * 1000).toISOString())
    .order('created_at', { ascending: false })
    .limit(10)
  if (error) throw error
  return (data ?? []) as RecentSpend[]
}

/** Best-effort receipt email after a staff award. It never blocks awarding a stamp. */
export async function sendVisitThankYou(businessId: string, userId: string, amount: number) {
  await supabase.functions.invoke('send-visit-thank-you', { body: { business_id: businessId, user_id: userId, amount } })
}
export interface ScannedMemberDetails extends StampCodeMatch {
  email: string | null
  stamp_count: number
  points_balance: number
  visit_count: number
  joined_at: string
  last_activity_at: string | null
}
export async function fetchScannedMemberDetails(businessId: string, userId: string): Promise<ScannedMemberDetails | null> {
  const { data, error } = await supabase.rpc('get_scanned_member_details', { _business_id: businessId, _user_id: userId })
  if (error) throw error
  return (data as ScannedMemberDetails[])[0] ?? null
}

/** Best-effort native notification after an owner or staff member awards progress. */
export async function sendUserPush(businessId: string, userId: string) {
  await supabase.functions.invoke('send-user-push', { body: { business_id: businessId, user_id: userId } })
}

/** Pushes the customer's new stamp/points balance to their saved Google Wallet pass, if any. */
export async function updateWalletPass(businessId: string, userId: string) {
  await supabase.functions.invoke('update-wallet-pass', { body: { business_id: businessId, user_id: userId } })
}

export interface RewardLookup {
  id: string
  user_id: string
  title: string
  short_code: string
  redeemed_at: string | null
  expires_at: string | null
}

export interface CustomerReward {
  id: string
  user_id: string
  business_id: string
  title: string
  qr_token: string
  short_code: string
  expires_at: string | null
  redeemed_at: string | null
  created_at: string
  business: Pick<Business, 'name' | 'brand_color' | 'logo_url'> | null
}

export interface Announcement {
  id: string
  business_id: string
  title: string
  body: string | null
  is_active: boolean
  created_at: string
  updated_at: string
  business: Pick<Business, 'name' | 'brand_color' | 'logo_url'> | null
}

export interface ReviewReply {
  id: string
  review_id: string
  business_id: string
  owner_id: string
  body: string
  ai_generated?: boolean
  created_at: string
  updated_at: string
}

export interface ReviewReplyDraft {
  review_id: string
  status: 'queued' | 'generating' | 'ready' | 'failed' | 'posted' | 'dismissed'
  body: string | null
  updated_at: string
}

export interface ReviewAiSettings {
  enabled: boolean
  auto_post_positive: boolean
  sign_off: string | null
}

export const DEFAULT_REVIEW_AI_SETTINGS: ReviewAiSettings = { enabled: true, auto_post_positive: true, sign_off: null }

export interface ShopReview {
  id: string
  user_id: string
  business_id: string
  rating: number
  body: string | null
  created_at: string
  updated_at: string
  reply: ReviewReply | null
}

export async function fetchShopReviews(businessId: string): Promise<ShopReview[]> {
  const { data, error } = await supabase
    .from('reviews')
    .select('id,user_id,business_id,rating,body,created_at,updated_at,reply:review_replies(id,review_id,business_id,owner_id,body,ai_generated,created_at,updated_at)')
    .eq('business_id', businessId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []).map((row) => ({ ...row, reply: Array.isArray(row.reply) ? row.reply[0] ?? null : row.reply })) as ShopReview[]
}

export async function upsertReview(businessId: string, userId: string, rating: number, body: string) {
  const { data, error } = await supabase
    .from('reviews')
    .upsert({ business_id: businessId, user_id: userId, rating, body: body.trim() || null }, { onConflict: 'user_id,business_id' })
    .select()
    .single()
  if (error) throw error
  return data as ShopReview
}

export async function deleteReview(id: string) {
  const { error } = await supabase.from('reviews').delete().eq('id', id)
  if (error) throw error
}

// AI review replies. Posting goes through the database so the "written by
// AI" label is only kept when the draft is posted unchanged.
export async function fetchReviewDrafts(businessId: string): Promise<Record<string, ReviewReplyDraft>> {
  const { data, error } = await supabase
    .from('review_reply_drafts')
    .select('review_id,status,body,updated_at')
    .eq('business_id', businessId)
  if (error) throw error
  return Object.fromEntries(((data ?? []) as ReviewReplyDraft[]).map((draft) => [draft.review_id, draft]))
}

export async function fetchReviewAiSettings(businessId: string): Promise<ReviewAiSettings> {
  const { data, error } = await supabase
    .from('business_review_ai_settings')
    .select('enabled,auto_post_positive,sign_off')
    .eq('business_id', businessId)
    .maybeSingle()
  if (error) throw error
  return (data as ReviewAiSettings | null) ?? DEFAULT_REVIEW_AI_SETTINGS
}

export async function saveReviewAiSettings(businessId: string, settings: ReviewAiSettings) {
  const { error } = await supabase.rpc('set_review_ai_settings', {
    _business_id: businessId,
    _enabled: settings.enabled,
    _auto_post_positive: settings.auto_post_positive,
    _sign_off: settings.sign_off?.trim() || null,
  })
  if (error) throw error
}

export async function postReviewReply(reviewId: string, body: string) {
  const { error } = await supabase.rpc('post_review_reply_draft', { _review_id: reviewId, _body: body.trim() })
  if (error) throw error
}

export async function dismissReviewDraft(reviewId: string) {
  const { error } = await supabase.rpc('dismiss_review_reply_draft', { _review_id: reviewId })
  if (error) throw error
}

export async function writeReviewReplyWithAi(reviewId: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke('ai-review-reply', { body: { review_id: reviewId, mode: 'draft' } })
  if (error) {
    const context = (error as { context?: Response }).context
    const detail = context ? await context.json().catch(() => null) : null
    throw new Error(typeof detail?.error === 'string' ? detail.error : 'The AI couldn’t write a reply. Please try again.')
  }
  return (data as { body: string }).body
}

export async function fetchMyRewards(userId: string): Promise<CustomerReward[]> {
  const { data, error } = await supabase
    .from('rewards')
    .select('id,user_id,business_id,title,qr_token,short_code,expires_at,redeemed_at,created_at,business:businesses(name,brand_color,logo_url)')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []).map((row) => ({
    ...row,
    business: Array.isArray(row.business) ? row.business[0] ?? null : row.business,
  })) as CustomerReward[]
}

// Only shops the shopper has actually joined — and hasn't opted out of
// promos from — otherwise every shop on the platform shows up here and the
// feed gets too busy to be useful.
export async function fetchAnnouncements(userId: string): Promise<Announcement[]> {
  const { data: memberships, error: membershipError } = await supabase
    .from('memberships')
    .select('business_id')
    .eq('user_id', userId)
    .not('promos_opted_out', 'is', true)
  if (membershipError) throw membershipError
  const businessIds = (memberships ?? []).map((row) => row.business_id)
  if (businessIds.length === 0) return []
  const { data, error } = await supabase
    .from('announcements')
    .select('id,business_id,title,body,is_active,created_at,updated_at,business:businesses(name,brand_color,logo_url)')
    .eq('is_active', true)
    .in('business_id', businessIds)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []).map((row) => ({
    ...row,
    business: Array.isArray(row.business) ? row.business[0] ?? null : row.business,
  })) as Announcement[]
}

export async function fetchOwnedAnnouncements(businessId: string): Promise<Announcement[]> {
  const { data, error } = await supabase
    .from('announcements')
    .select('id,business_id,title,body,is_active,created_at,updated_at,business:businesses(name,brand_color,logo_url)')
    .eq('business_id', businessId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []).map((row) => ({
    ...row,
    business: Array.isArray(row.business) ? row.business[0] ?? null : row.business,
  })) as Announcement[]
}

export async function createAnnouncement(businessId: string, values: Pick<Announcement, 'title' | 'body' | 'is_active'>) {
  const { data, error } = await supabase.from('announcements').insert({ business_id: businessId, ...values }).select().single()
  if (error) throw error
  return data as Announcement
}

export async function updateAnnouncement(id: string, values: Partial<Pick<Announcement, 'title' | 'body' | 'is_active'>>) {
  const { data, error } = await supabase.from('announcements').update(values).eq('id', id).select().single()
  if (error) throw error
  return data as Announcement
}

export async function deleteAnnouncement(id: string) {
  const { error } = await supabase.from('announcements').delete().eq('id', id)
  if (error) throw error
}

/** Looks up a reward by its own short manual code, scoped to the given
 * business — RLS additionally enforces the caller owns that business. */
export async function findRewardByCode(businessId: string, code: string): Promise<RewardLookup | null> {
  const { data, error } = await supabase
    .from('rewards')
    .select('id, user_id, title, short_code, redeemed_at, expires_at')
    .eq('business_id', businessId)
    .eq('short_code', code.replace(/\s+/g, '').toUpperCase())
    .maybeSingle()
  if (error) throw error
  return data as RewardLookup | null
}

export async function findRewardByToken(businessId: string, qrToken: string): Promise<RewardLookup | null> {
  const { data, error } = await supabase
    .from('rewards')
    .select('id, user_id, title, short_code, redeemed_at, expires_at')
    .eq('business_id', businessId)
    .eq('qr_token', qrToken)
    .maybeSingle()
  if (error) throw error
  return data as RewardLookup | null
}

/** Marks a reward redeemed. enforce_rewards_update_scope additionally
 * guarantees this can only move forward once (can't redeem twice, can't
 * un-redeem, can't redeem past expiry). */
export async function redeemReward(rewardId: string) {
  const { error } = await supabase.from('rewards').update({ redeemed_at: new Date().toISOString() }).eq('id', rewardId)
  if (error) throw error
}

const MAX_DOC_BYTES = 10 * 1024 * 1024
const ALLOWED_DOC_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf']

/** Owner/admin-only shop details, kept out of the publicly readable shop row. */
export interface BusinessPrivate {
  verification_document_label: string | null
  verification_rejection_reason: string | null
}

export async function fetchBusinessPrivate(businessId: string): Promise<BusinessPrivate | null> {
  const { data, error } = await supabase
    .from('business_private')
    .select('verification_document_label,verification_rejection_reason')
    .eq('business_id', businessId)
    .maybeSingle()
  if (error) throw error
  return data
}

/** Uploads a proof-of-business document to the private
 * owner_verification_docs bucket at `{auth.uid()}/{businessId}-{timestamp}.{ext}`
 * (folder-scoped — storage RLS only lets the uploader and admins read it),
 * then calls submit_business_verification to move the shop to 'pending'. */
export async function submitVerificationDocument(
  businessId: string,
  userId: string,
  file: File,
  label: string
): Promise<Business> {
  await assertSafeUpload(file, ALLOWED_DOC_TYPES, MAX_DOC_BYTES, 'verification document')

  const ext = FILE_EXTENSION_BY_MIME[file.type]
  const path = `${userId}/${businessId}-${Date.now()}.${ext}`

  const { error: uploadError } = await supabase.storage.from('owner_verification_docs').upload(path, file, {
    cacheControl: '3600',
    upsert: false,
    contentType: file.type,
  })
  if (uploadError) throw uploadError

  const { data, error } = await supabase.rpc('submit_business_verification', {
    _business_id: businessId,
    _doc_path: path,
    _doc_label: label,
  })
  if (error) throw error
  return data as Business
}

export type VerificationRoute = 'company' | 'vat' | 'sole_trader'

export interface VerificationResult {
  /** 'pending' means a person (or shadow mode) will decide. */
  decision: 'approved' | 'rejected' | 'pending'
  message: string
  mode: 'shadow' | 'live'
}

/** Runs the automatic check on the document submitted with submitVerificationDocument. */
export async function runVerificationCheck(businessId: string, route: VerificationRoute): Promise<VerificationResult> {
  const { data, error } = await supabase.functions.invoke('verify-business', {
    body: { business_id: businessId, route },
  })
  if (error) {
    // The function sends a friendly message in the body for 4xx answers.
    const context = (error as { context?: Response }).context
    const body = context ? await context.json().catch(() => null) : null
    throw new Error(body?.error ?? 'We could not check your document. Please try again.')
  }
  return data as VerificationResult
}

export interface MyVerification {
  decision: 'approved' | 'rejected' | 'needs_review'
  owner_message: string | null
  created_at: string
  mode: 'shadow' | 'live'
  human_review_requested_at: string | null
  human_review_resolved_at: string | null
}

/** Owner asks a person to check the latest automatic result (UK GDPR Article 22). */
export async function requestHumanVerificationReview(businessId: string, note?: string): Promise<void> {
  const { error } = await supabase.rpc('request_human_verification_review', { _business_id: businessId, _note: note?.trim() || null })
  if (error) throw new Error(error.message)
}

export async function fetchMyVerification(businessId: string): Promise<MyVerification | null> {
  const { data, error } = await supabase.rpc('my_business_verification', { _business_id: businessId })
  if (error) throw error
  return ((data as MyVerification[] | null) ?? [])[0] ?? null
}

export interface VerificationCheck {
  id: string
  business_id: string
  business_name: string
  owner_email: string | null
  document_path: string
  route: VerificationRoute
  mode: 'shadow' | 'live'
  decision: 'approved' | 'rejected' | 'needs_review'
  decided_by: 'rules' | 'ai' | 'error'
  reasons: string[]
  owner_message: string | null
  extraction: Record<string, unknown> | null
  extraction_alt: Record<string, unknown> | null
  register_result: Record<string, unknown> | null
  ai_decision: { decision: string; reason: string } | null
  register_checked: boolean
  spot_check: boolean
  spot_checked_at: string | null
  spot_check_ok: boolean | null
  applied_at: string | null
  created_at: string
  human_review_requested_at: string | null
  human_review_note: string | null
  human_review_resolved_at: string | null
}

/** Admin-only. `spotCheckOnly` lists automatic approvals nobody has looked at yet. */
export async function fetchVerificationChecks(spotCheckOnly = false): Promise<VerificationCheck[]> {
  const { data, error } = await supabase.rpc('admin_business_verification_checks', { _only_spot_check: spotCheckOnly, _limit: 100 })
  if (error) throw error
  return (data ?? []) as VerificationCheck[]
}

export async function spotCheckVerification(checkId: string, ok: boolean, reason?: string) {
  const { error } = await supabase.rpc('admin_spot_check_business_verification', { _check_id: checkId, _ok: ok, _reason: reason ?? null })
  if (error) throw error
}

export async function fetchVerificationMode(): Promise<'shadow' | 'live'> {
  const { data, error } = await supabase.from('business_verification_settings').select('mode').maybeSingle()
  if (error) throw error
  return data?.mode === 'live' ? 'live' : 'shadow'
}

export async function setVerificationMode(mode: 'shadow' | 'live') {
  const { error } = await supabase.rpc('admin_set_business_verification_mode', { _mode: mode })
  if (error) throw error
}

export interface PendingVerification {
  id: string
  name: string
  slug: string
  category: string | null
  owner_id: string
  owner_email: string | null
  verification_document_path: string | null
  verification_document_label: string | null
  verification_submitted_at: string | null
  human_review_requested_at: string | null
  human_review_note: string | null
}

/** Admin-only — enforced by the admin_pending_business_verifications RPC. */
export async function fetchPendingVerifications(): Promise<PendingVerification[]> {
  const { data, error } = await supabase.rpc('admin_pending_business_verifications')
  if (error) throw error
  return data as PendingVerification[]
}

/** Signed URL to the private document, valid briefly — admin/owner-only per
 * the owner_verification_docs storage RLS policy. */
export async function getVerificationDocUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from('owner_verification_docs').createSignedUrl(path, 300)
  if (error) throw error
  return data.signedUrl
}

/** Admin-only — enforced by the admin_review_business_verification RPC. */
export async function reviewBusinessVerification(businessId: string, approve: boolean, reason?: string) {
  const { data, error } = await supabase.rpc('admin_review_business_verification', {
    _business_id: businessId,
    _approve: approve,
    _reason: reason ?? null,
  })
  if (error) throw error
  return data as Business
}

export interface SupportRequest {
  id: string
  business_id: string
  user_id: string
  subject: string
  body: string
  priority: 'low' | 'normal' | 'high'
  status: 'open' | 'resolved'
  admin_response: string | null
  resolved_at: string | null
  resolved_by: string | null
  created_at: string
  business: Pick<Business, 'name'> | null
}

export async function createSupportRequest(businessId: string, userId: string, values: Pick<SupportRequest, 'subject' | 'body' | 'priority'>) {
  const { data, error } = await supabase.from('support_requests').insert({ business_id: businessId, user_id: userId, ...values }).select().single()
  if (error) throw error
  return data as SupportRequest
}

export async function fetchMySupportRequests(businessId: string): Promise<SupportRequest[]> {
  const { data, error } = await supabase.from('support_requests').select('*').eq('business_id', businessId).order('created_at', { ascending: false })
  if (error) throw error
  return data as SupportRequest[]
}

export async function fetchAdminSupportRequests(): Promise<SupportRequest[]> {
  const { data, error } = await supabase.from('support_requests').select('*,business:businesses(name)').order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []).map((row) => ({ ...row, business: Array.isArray(row.business) ? row.business[0] ?? null : row.business })) as SupportRequest[]
}

export async function resolveSupportRequest(id: string, response = '') {
  const { data, error } = await supabase.from('support_requests').update({ status: 'resolved', admin_response: response.trim() || null, resolved_at: new Date().toISOString() }).eq('id', id).select().single()
  if (error) throw error
  return data as SupportRequest
}

// ---------------------------------------------------------------------
// Review moderation (admin) — a shopper flags an objectionable review from
// the app; these land here for a moderator to remove or dismiss within 24h.

export interface ReviewReport {
  id: string
  review_id: string
  reason: 'spam' | 'offensive' | 'harassment' | 'off_topic' | 'other'
  detail: string | null
  status: 'open' | 'actioned' | 'dismissed'
  created_at: string
  review: { id: string; rating: number; body: string | null; created_at: string; business: { name: string } | null } | null
}

export async function fetchOpenReviewReports(): Promise<ReviewReport[]> {
  const { data, error } = await supabase
    .from('review_reports')
    .select('id,review_id,reason,detail,status,created_at,review:reviews(id,rating,body,created_at,business:businesses(name))')
    .eq('status', 'open')
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []).map((row) => ({
    ...row,
    review: Array.isArray(row.review) ? row.review[0] ?? null : row.review,
  })).map((row) => ({
    ...row,
    review: row.review ? { ...row.review, business: Array.isArray(row.review.business) ? row.review.business[0] ?? null : row.review.business } : null,
  })) as ReviewReport[]
}

/** Delete the offending review and mark every report against it "actioned". */
export async function removeReportedReview(reviewId: string) {
  const { error: delError } = await supabase.from('reviews').delete().eq('id', reviewId)
  if (delError) throw delError
  const { error } = await supabase.from('review_reports').update({ status: 'actioned', resolved_at: new Date().toISOString() }).eq('review_id', reviewId)
  if (error) throw error
}

/** Keep the review, close this one report. */
export async function dismissReviewReport(id: string) {
  const { error } = await supabase.from('review_reports').update({ status: 'dismissed', resolved_at: new Date().toISOString() }).eq('id', id)
  if (error) throw error
}

// ---------------------------------------------------------------------
// Favourites

export async function fetchFavouriteIds(userId: string): Promise<Set<string>> {
  const { data, error } = await supabase.from('favourites').select('business_id').eq('user_id', userId)
  if (error) throw error
  return new Set((data ?? []).map((r) => r.business_id as string))
}

export async function fetchFavouriteBusinesses(userId: string): Promise<Business[]> {
  const { data, error } = await supabase
    .from('favourites')
    .select('business:businesses(*)')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []).map((row) => (Array.isArray(row.business) ? row.business[0] : row.business)).filter(Boolean) as Business[]
}

export async function addFavourite(userId: string, businessId: string) {
  const { error } = await supabase.from('favourites').insert({ user_id: userId, business_id: businessId })
  if (error) throw error
}

export async function removeFavourite(userId: string, businessId: string) {
  const { error } = await supabase.from('favourites').delete().eq('user_id', userId).eq('business_id', businessId)
  if (error) throw error
}

// ---------------------------------------------------------------------
// Staff accounts

export interface StaffMember {
  id: string
  business_id: string
  user_id: string | null
  invited_email: string
  name: string
  status: 'invited' | 'active' | 'revoked'
  can_scan_stamps: boolean
  can_redeem_rewards: boolean
  can_respond_reviews: boolean
  created_at: string
  activated_at: string | null
}

export async function fetchStaffMembers(businessId: string): Promise<StaffMember[]> {
  const { data, error } = await supabase
    .from('staff_members')
    .select('*')
    .eq('business_id', businessId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return data as StaffMember[]
}

/** Owner-only — enforced server-side (create-staff-account edge function
 * re-checks owner_id = auth.uid() OR admin). Sets the initial password
 * directly; re-inviting a revoked email reuses the same auth account and
 * resets its password rather than erroring. */
export async function inviteStaffMember(
  businessId: string,
  values: {
    email: string
    name: string
    password: string
    can_scan_stamps: boolean
    can_redeem_rewards: boolean
    can_respond_reviews: boolean
  }
): Promise<StaffMember> {
  const { data, error } = await supabase.functions.invoke('create-staff-account', {
    body: {
      business_id: businessId,
      email: values.email,
      name: values.name,
      password: values.password,
      permissions: {
        can_scan_stamps: values.can_scan_stamps,
        can_redeem_rewards: values.can_redeem_rewards,
        can_respond_reviews: values.can_respond_reviews,
      },
    },
  })
  if (error) throw error
  const result = data as { staff?: StaffMember; error?: string }
  if (result.error) throw new Error(result.error)
  return result.staff as StaffMember
}

/** Revoking is a plain table update — staff_members RLS already grants the
 * owner full CRUD on their own shop's staff rows, no RPC needed. Their
 * permissions stop working immediately (every scan/redeem/reply check reads
 * status = 'active' live), and the invite can be reissued later. */
export async function setStaffStatus(id: string, status: 'active' | 'revoked') {
  const { data, error } = await supabase.from('staff_members').update({ status }).eq('id', id).select().single()
  if (error) throw error
  return data as StaffMember
}

export async function updateStaffPermissions(
  id: string,
  permissions: Partial<Pick<StaffMember, 'can_scan_stamps' | 'can_redeem_rewards' | 'can_respond_reviews'>>
) {
  const { data, error } = await supabase.from('staff_members').update(permissions).eq('id', id).select().single()
  if (error) throw error
  return data as StaffMember
}

export interface MyStaffMembership {
  business_id: string
  can_scan_stamps: boolean
  can_redeem_rewards: boolean
  can_respond_reviews: boolean
  business: Pick<Business, 'id' | 'name' | 'slug' | 'brand_color' | 'logo_url' | 'loyalty_type' | 'reward_model'>
}

/** The shops the current user is an active staff member of — self-select is
 * allowed by staff_members RLS regardless of who owns the shop. */
export async function fetchMyStaffBusinesses(userId: string): Promise<MyStaffMembership[]> {
  const { data, error } = await supabase
    .from('staff_members')
    .select('business_id,can_scan_stamps,can_redeem_rewards,can_respond_reviews,business:businesses(id,name,slug,brand_color,logo_url,loyalty_type,reward_model)')
    .eq('user_id', userId)
    .eq('status', 'active')
  if (error) throw error
  return (data ?? []).map((row) => ({
    ...row,
    business: Array.isArray(row.business) ? row.business[0] : row.business,
  })) as MyStaffMembership[]
}

// ---------------------------------------------------------------------
// Gallery

export interface BusinessPhoto {
  id: string
  business_id: string
  url: string
  sort_order: number
}

export async function fetchBusinessPhotos(businessId: string): Promise<BusinessPhoto[]> {
  const { data, error } = await supabase
    .from('business_photos')
    .select('*')
    .eq('business_id', businessId)
    .order('sort_order')
  if (error) throw error
  return data as BusinessPhoto[]
}

export interface GalleryFeedItem {
  id: string
  url: string
  created_at: string
  business: Business
}

/** Newest-first cross-shop gallery feed for the Discover page — RLS on
 * business_photos already restricts this to active/approved shops. */
export async function fetchGalleryFeed(limit = 60): Promise<GalleryFeedItem[]> {
  const { data, error } = await supabase
    .from('business_photos')
    .select('id,url,created_at,business:businesses(*)')
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  return (data ?? [])
    .map((row) => ({ ...row, business: Array.isArray(row.business) ? row.business[0] : row.business }))
    .filter((row) => row.business) as GalleryFeedItem[]
}

const MAX_GALLERY_BYTES = 5 * 1024 * 1024
const ALLOWED_GALLERY_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']

export async function uploadGalleryPhoto(businessId: string, file: File, sortOrder: number): Promise<BusinessPhoto> {
  await assertSafeUpload(file, ALLOWED_GALLERY_TYPES, MAX_GALLERY_BYTES, 'image')

  const ext = FILE_EXTENSION_BY_MIME[file.type]
  const path = `${businessId}/${Date.now()}.${ext}`

  const { error: uploadError } = await supabase.storage.from('gallery').upload(path, file, {
    cacheControl: '3600',
    upsert: false,
    contentType: file.type,
  })
  if (uploadError) throw uploadError

  const { data: publicUrl } = supabase.storage.from('gallery').getPublicUrl(path)

  const { data, error } = await supabase
    .from('business_photos')
    .insert({ business_id: businessId, url: publicUrl.publicUrl, sort_order: sortOrder })
    .select()
    .single()
  if (error) throw error
  return data as BusinessPhoto
}

export async function deleteBusinessPhoto(id: string) {
  const { error } = await supabase.from('business_photos').delete().eq('id', id)
  if (error) throw error
}
