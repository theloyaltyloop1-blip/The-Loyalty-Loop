import { WhirlSwitch } from '@/components/whirl-kit'
import * as React from 'react'
import { rewardWords } from '@/lib/shop-types'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { Store, Gift, Send, Shield, Users, CircleHelp, TriangleAlert, Plus, Trash2, Cake, Image as ImageIcon, FileCheck, Clock, BadgeCheck, XCircle, UserPlus, ScanLine, MessageSquare } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/auth-context'
import { OwnerLayout } from '@/components/owner-layout'
import { SumUpCard } from '@/components/sumup-card'
import { MagneticDropZone } from '@/components/MagneticDropZone'
import { useOwner } from '@/lib/owner-context'
import { handleTask } from '@/lib/async'
import { CATEGORIES, categoryCopy, categoryOptions } from '@/lib/categories'
import { buildShopArgs, PROGRAMMES, type DraftTier, type ProgrammeId } from '@loyalty-loop/loyalty'
import type { ProgrammeRules } from '@loyalty-loop/loyalty/programme-rules'
import { ProgrammeBuilder, RulesPreview } from '@/components/programme-builder'
import { setCustomProgramme } from '@/lib/businesses'
import { geocodeAddress } from '@/lib/geocode'
import { ShopMap, DEFAULT_MAP_CENTER } from '@/components/shop-map'
import { HALAL_CERTIFIERS, SHOP_FEATURES } from '@/lib/shop-features'
import {
  updateBusiness,
  uploadBusinessImage,
  addRewardCatalogItem,
  deleteRewardCatalogItem,
  fetchRewardCatalog,
  fetchWinbackLog,
  triggerWinbackEmails,
  previewWinbackEmails,
  fetchLastWinbackAutoRun,
  type WinbackPreview,
  type WinbackAutoRun,
  submitVerificationDocument,
  runVerificationCheck,
  fetchMyVerification,
  requestHumanVerificationReview,
  type MyVerification,
  type VerificationRoute,
  fetchBusinessPrivate,
  type BusinessPrivate,
  fetchStaffMembers,
  inviteStaffMember,
  setStaffStatus,
  updateStaffPermissions,
  deleteOwnedBusiness,
  fetchBusinessPhotos,
  uploadGalleryPhoto,
  deleteBusinessPhoto,
  transferOwnedBusinessOwnership,
  parsePoundsToPence,
  fetchMembershipTiers,
  saveMembershipTiers,
  updateRewardCatalogItem,
  type RewardCatalogItem,
  type WinbackLogEntry,
  type StaffMember,
  type BusinessPhoto,
  type OpeningHours,
  type DayHours,
} from '@/lib/businesses'
import { canDeleteCurrentAccount, requestAccountDeletion } from '@/lib/engagement'
import { BarePageSkeleton, SkeletonBlock } from '@/components/page-skeleton'
import { Switch } from '@/components/ui/switch'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'


const BRAND_COLORS = ['#8B7355', '#D9534F', '#3FA34D', '#3B82C4', '#8E5FC2', '#D6296B', '#1B3A4B', '#D98B4A']

const TABS = [
  { key: 'profile', label: 'Profile', icon: Store },
  { key: 'loyalty', label: 'Loyalty & rewards', icon: Gift },
  { key: 'winback', label: 'Win-back emails', icon: Send },
  { key: 'verification', label: 'Verification', icon: Shield },
  { key: 'staff', label: 'Staff', icon: Users },
  { key: 'help', label: 'Help & support', icon: CircleHelp },
  { key: 'danger', label: 'Danger zone', icon: TriangleAlert },
] as const

type TabKey = (typeof TABS)[number]['key']

function SectionCard({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <div className="rounded-3xl bg-card ring-1 ring-foreground/8 p-6 mb-5 sm:p-7">
      {title && <h3 className="font-display text-xl font-semibold tracking-tight text-foreground mb-5">{title}</h3>}
      {children}
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block mb-4">
      <span className="block text-sm font-semibold text-foreground mb-1.5">{label}</span>
      {children}
    </label>
  )
}

const inputClass =
  'h-12 w-full rounded-xl border border-input bg-background px-4 text-foreground placeholder:text-muted-foreground outline-none transition-[border-color,box-shadow] focus:border-primary focus:ring-3 focus:ring-primary/20'

function BrandImageUpload({
  label,
  field,
  businessId,
  currentUrl,
  onUploaded,
}: {
  label: string
  field: 'logo_url' | 'cover_url'
  businessId: string
  currentUrl: string | null
  onUploaded: (url: string) => void
}) {
  const [uploading, setUploading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  async function handleFile(file: File | undefined) {
    if (!file) return
    setUploading(true)
    setError(null)
    try {
      const updated = await uploadBusinessImage(businessId, field, file)
      onUploaded((updated[field] as string) ?? '')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed')
    } finally {
      setUploading(false)
    }
  }

  return (
    <div>
      <p className="text-sm font-semibold text-foreground mb-1.5">{label}</p>
      <MagneticDropZone
        accept="image/png,image/jpeg,image/webp,image/gif"
        currentUrl={currentUrl}
        uploading={uploading}
        onFile={(file) => void handleFile(file)}
        onReject={setError}
        hint={field === 'logo_url' ? 'Drag your logo here, or click to choose' : 'Drag a cover photo here, or click to choose'}
      />
      {error && <p className="text-xs text-destructive mt-1">{error}</p>}
    </div>
  )
}

const DAYS: { key: keyof OpeningHours; label: string }[] = [
  { key: 'mon', label: 'Monday' },
  { key: 'tue', label: 'Tuesday' },
  { key: 'wed', label: 'Wednesday' },
  { key: 'thu', label: 'Thursday' },
  { key: 'fri', label: 'Friday' },
  { key: 'sat', label: 'Saturday' },
  { key: 'sun', label: 'Sunday' },
]

const DEFAULT_HOURS: DayHours = { closed: false, open: '09:00', close: '17:00' }

function OpeningHoursEditor({ hours, onChange }: { hours: OpeningHours; onChange: (h: OpeningHours) => void }) {
  return (
    <div className="flex flex-col gap-2">
      {DAYS.map(({ key, label }) => {
        const day = hours[key] ?? { ...DEFAULT_HOURS, closed: true }
        return (
          <div key={key} className="flex items-center gap-3 flex-wrap">
            <span className="w-28 text-sm font-semibold text-foreground">{label}</span>
            <button data-press-feedback
              onClick={() => onChange({ ...hours, [key]: { ...day, closed: !day.closed } })}
              className={
                'rounded-full px-3 h-8 text-xs font-bold ' +
                (day.closed ? 'bg-secondary text-muted-foreground' : 'bg-sage text-sage-ink')
              }
            >
              {day.closed ? 'Closed' : 'Open'}
            </button>
            {!day.closed && (
              <>
                <input
                  type="time"
                  value={day.open}
                  onChange={(e) => onChange({ ...hours, [key]: { ...day, open: e.target.value } })}
                  className="h-9 rounded-lg border border-input bg-card px-2 text-sm"
                />
                <span className="text-muted-foreground">to</span>
                <input
                  type="time"
                  value={day.close}
                  onChange={(e) => onChange({ ...hours, [key]: { ...day, close: e.target.value } })}
                  className="h-9 rounded-lg border border-input bg-card px-2 text-sm"
                />
              </>
            )}
          </div>
        )
      })}
    </div>
  )
}

function GalleryTab({ businessId }: { businessId: string }) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const [photos, setPhotos] = React.useState<BusinessPhoto[]>([])
  const [loadingPhotos, setLoadingPhotos] = React.useState(true)
  const [uploading, setUploading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    fetchBusinessPhotos(businessId).then(setPhotos).catch(() => setError('We couldn’t load your gallery. Refresh to try again.')).finally(() => setLoadingPhotos(false))
  }, [businessId])

  async function handleUpload(file: File | undefined) {
    if (!file) return
    setUploading(true)
    setError(null)
    try {
      const photo = await uploadGalleryPhoto(businessId, file, photos.length)
      setPhotos([...photos, photo])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed')
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  async function handleDelete(id: string) {
    const before = photos
    setPhotos(photos.filter((p) => p.id !== id))
    setError(null)
    try { await deleteBusinessPhoto(id) } catch { setPhotos(before); setError('We couldn’t delete that photo. Please try again.') }
  }

  return (
    <SectionCard title="Gallery">
      <p className="text-sm text-muted-foreground mb-4">
        Extra photos shown on your shop page: your space, your food, your work. PNG, JPEG, WEBP or GIF, up to 5MB
        each.
      </p>
      {loadingPhotos ? (
        <div role="status" aria-label="Loading gallery" className="grid grid-cols-2 gap-3 sm:grid-cols-4"><span className="sr-only">Loading gallery</span><SkeletonBlock className="aspect-square" /><SkeletonBlock className="aspect-square" /></div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
          {photos.map((p) => (
            <div key={p.id} className="relative rounded-xl overflow-hidden aspect-square group">
              <img src={p.url} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
              <Tooltip>
                <TooltipTrigger asChild>
                  <button data-press-feedback
                    onClick={() => handleDelete(p.id)}
                    aria-label="Delete this photo"
                    className="absolute top-1.5 right-1.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity h-11 w-11 rounded-full bg-black/60 text-white flex items-center justify-center text-xs"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </TooltipTrigger>
                <TooltipContent>Delete this photo</TooltipContent>
              </Tooltip>
            </div>
          ))}
          <button data-press-feedback
            onClick={() => inputRef.current?.click()}
            disabled={uploading}
            className="rounded-xl border-2 border-dashed border-border aspect-square flex flex-col items-center justify-center gap-1 text-muted-foreground hover:border-primary/50 transition-colors duration-150 ease-out disabled:opacity-50"
          >
            <ImageIcon className="h-5 w-5" />
            <span className="text-xs font-semibold">{uploading ? 'Uploading…' : 'Add photo'}</span>
          </button>
        </div>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={(e) => handleUpload(e.target.files?.[0])}
      />
      {error && <p className="text-xs text-destructive">{error}</p>}
    </SectionCard>
  )
}

function ProfileTab() {
  const { business, updateLocalBusiness } = useOwner()
  const [form, setForm] = React.useState({
    name: business?.name ?? '',
    category: business?.category ?? CATEGORIES[0],
    description: business?.description ?? '',
    address: business?.address ?? '',
    postcode: business?.postcode ?? '',
    lat: business?.lat ?? null,
    lng: business?.lng ?? null,
    website: business?.website ?? '',
    phone: business?.phone ?? '',
    instagram: business?.instagram ?? '',
    tiktok: business?.tiktok ?? '',
    youtube: business?.youtube ?? '',
    features: business?.features ?? [],
    halal_certifier: business?.halal_certifier ?? null,
  })
  const [hours, setHours] = React.useState<OpeningHours>(business?.opening_hours ?? {})
  const [saving, setSaving] = React.useState(false)
  const [saved, setSaved] = React.useState(false)
  const [geocoding, setGeocoding] = React.useState(false)
  // Starts true so loading a shop that already has coordinates doesn't
  // immediately re-geocode and overwrite them — only a real edit to the
  // address/postcode fields (or the effect below) flips this back off.
  const [pinTouched, setPinTouched] = React.useState(true)

  React.useEffect(() => {
    if (!business) return
    setForm({
      name: business.name,
      category: business.category ?? CATEGORIES[0],
      description: business.description ?? '',
      address: business.address ?? '',
      postcode: business.postcode ?? '',
      lat: business.lat ?? null,
      lng: business.lng ?? null,
      website: business.website ?? '',
      phone: business.phone ?? '',
      instagram: business.instagram ?? '',
      tiktok: business.tiktok ?? '',
      youtube: business.youtube ?? '',
      features: business.features ?? [],
      halal_certifier: business.halal_certifier ?? null,
    })
    setHours(business.opening_hours ?? {})
    setPinTouched(true)
  }, [business?.id])

  React.useEffect(() => {
    if (pinTouched) return
    const query = [form.address, form.postcode].filter(Boolean).join(', ')
    if (query.trim().length < 4) return
    const handle = setTimeout(async () => {
      setGeocoding(true)
      try {
        const result = await geocodeAddress(query)
        if (result) setForm((f) => ({ ...f, lat: result.lat, lng: result.lng }))
      } finally {
        setGeocoding(false)
      }
    }, 900)
    return () => clearTimeout(handle)
  }, [form.address, form.postcode, pinTouched])

  if (!business) return null

  async function handleSave() {
    setSaving(true)
    try {
      await updateBusiness(business!.id, { ...form, halal_certifier: form.features.includes('halal') ? form.halal_certifier : null, opening_hours: hours })
      updateLocalBusiness({ ...form, opening_hours: hours })
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <SectionCard>
        <p className="text-sm font-semibold text-foreground mb-3">Storefront preview</p>
        <div className="rounded-2xl overflow-hidden border border-border">
          <div
            className="h-40 relative bg-cover bg-center"
            style={{
              backgroundColor: business.brand_color,
              backgroundImage: business.cover_url ? `url(${business.cover_url})` : undefined,
            }}
          >
            <span className="absolute -bottom-5 left-5 h-12 w-12 rounded-xl bg-card flex items-center justify-center shadow overflow-hidden">
              {business.logo_url ? (
                <img src={business.logo_url} alt="" className="h-full w-full object-cover" />
              ) : (
                <Store className="h-5 w-5" style={{ color: business.brand_color }} />
              )}
            </span>
          </div>
          <div className="bg-card pt-8 pb-4 px-5">
            <p className="font-display text-lg font-semibold tracking-tight text-foreground">{form.name || business.name}</p>
            <p className="text-sm text-muted-foreground">{form.category}</p>
          </div>
        </div>
      </SectionCard>

      <SectionCard title="Brand images">
        <p className="text-sm text-muted-foreground mb-4">
          A logo is shown as your shop's image across The Loyalty Loop (home feed, loyalty card, announcements).
        </p>
        <div className="grid sm:grid-cols-2 gap-4">
          <BrandImageUpload
            label="Logo"
            field="logo_url"
            businessId={business.id}
            currentUrl={business.logo_url}
            onUploaded={(url) => updateLocalBusiness({ logo_url: url })}
          />
          <BrandImageUpload
            label="Cover image"
            field="cover_url"
            businessId={business.id}
            currentUrl={business.cover_url}
            onUploaded={(url) => updateLocalBusiness({ cover_url: url })}
          />
        </div>
      </SectionCard>

      <SectionCard title="Basics">
        <Field label="Shop name *">
          <input className={inputClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field label="Category *">
          <select
            className={inputClass}
            value={form.category ?? ''}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
          >
            {categoryOptions(business?.category).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </Field>
        <Field label="What your shop offers">
          <p className="mb-2 text-sm text-muted-foreground">Customers can filter shops by these. Only tick what is true for your shop.</p>
          <div className="flex flex-wrap gap-2">
            {SHOP_FEATURES.map((feature) => {
              const active = form.features.includes(feature.id)
              return (
                <button
                  type="button"
                  key={feature.id}
                  aria-pressed={active}
                  onClick={() => setForm({ ...form, features: active ? form.features.filter((id) => id !== feature.id) : [...form.features, feature.id] })}
                  className={'min-h-11 rounded-full px-4 text-sm font-semibold transition-colors ' + (active ? 'bg-olive text-olive-ink' : 'bg-card text-foreground ring-1 ring-foreground/10 hover:bg-sage')}
                >
                  {feature.label}
                </button>
              )
            })}
          </div>
        </Field>
        {form.features.includes('halal') && (
          <Field label="Halal certification (optional)">
            <select
              className={inputClass}
              value={form.halal_certifier ?? ''}
              onChange={(e) => setForm({ ...form, halal_certifier: e.target.value || null })}
            >
              <option value="">Not certified</option>
              {HALAL_CERTIFIERS.map((c) => <option key={c} value={c}>Certified by {c}</option>)}
            </select>
          </Field>
        )}
        <Field label="Description">
          <textarea
            className={inputClass + ' h-24 py-3 resize-none'}
            value={form.description ?? ''}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </Field>
      </SectionCard>

      <SectionCard title="Location">
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Address">
            <input
              className={inputClass}
              value={form.address ?? ''}
              onChange={(e) => {
                setPinTouched(false)
                setForm({ ...form, address: e.target.value })
              }}
            />
          </Field>
          <Field label="Postcode">
            <input
              className={inputClass}
              value={form.postcode ?? ''}
              onChange={(e) => {
                setPinTouched(false)
                setForm({ ...form, postcode: e.target.value })
              }}
            />
          </Field>
        </div>

        <div className="mt-4">
          <span className="block text-sm font-semibold text-foreground mb-1.5">
            Pin location {geocoding && <span className="text-muted-foreground font-normal">(finding address…)</span>}
          </span>
          <ShopMap
            lat={form.lat ?? DEFAULT_MAP_CENTER.lat}
            lng={form.lng ?? DEFAULT_MAP_CENTER.lng}
            color={business.brand_color}
            zoom={form.lat != null ? 15 : 11}
            editable
            onChange={(lat, lng) => {
              setPinTouched(true)
              setForm((f) => ({ ...f, lat, lng }))
            }}
          />
          <p className="text-xs text-muted-foreground mt-1.5">
            {form.lat != null
              ? 'Drag the pin or click the map to fine-tune. This is what customers will see on your shop page.'
              : 'Enter an address above to auto-place the pin, or click the map to set it manually.'}
          </p>
        </div>
      </SectionCard>

      <SectionCard title="Contact">
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Website">
            <input
              className={inputClass}
              value={form.website ?? ''}
              onChange={(e) => setForm({ ...form, website: e.target.value })}
            />
          </Field>
          <Field label="Phone">
            <input
              className={inputClass}
              value={form.phone ?? ''}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
          </Field>
        </div>
        <div className="grid sm:grid-cols-3 gap-4">
          <Field label="Instagram"><input className={inputClass} placeholder="@yourshop" value={form.instagram ?? ''} onChange={(e) => setForm({ ...form, instagram: e.target.value })} /></Field>
          <Field label="TikTok"><input className={inputClass} placeholder="@yourshop" value={form.tiktok ?? ''} onChange={(e) => setForm({ ...form, tiktok: e.target.value })} /></Field>
          <Field label="YouTube"><input className={inputClass} placeholder="Channel URL" value={form.youtube ?? ''} onChange={(e) => setForm({ ...form, youtube: e.target.value })} /></Field>
        </div>
      </SectionCard>

      <SectionCard title="Opening hours">
        <OpeningHoursEditor hours={hours} onChange={setHours} />
      </SectionCard>

      <button data-press-feedback
        onClick={handleSave}
        disabled={saving}
        className="rounded-full bg-primary hover:bg-primary-hover transition-colors text-primary-foreground font-semibold px-6 h-12 disabled:opacity-50 mb-5"
      >
        {saving ? 'Saving…' : saved ? 'Saved' : 'Save changes'}
      </button>

      <GalleryTab businessId={business.id} />
    </>
  )
}

const poundsLabel = (pence: number) => `£${pence % 100 === 0 ? pence / 100 : (pence / 100).toFixed(2)}`

const STAMP_ICON_PRESETS = ['⭐', '🍩', '✂️', '🍕', '☕', '🧁', '🍰', '🍞', '🍔', '🍟', '🌮', '💅', '🎁', '❤️']


function StampLoyaltyTab() {
  const { business, updateLocalBusiness } = useOwner()
  const [loyaltyType, setLoyaltyType] = React.useState(business?.loyalty_type ?? 'stamp_card')
  const unit = rewardWords(loyaltyType).unit.replace(/^./, (c) => c.toUpperCase())
  const [brandColor, setBrandColor] = React.useState(business?.brand_color ?? BRAND_COLORS[0])
  const [stampsRequired, setStampsRequired] = React.useState(business?.loyalty_config.stamps_required ?? 10)
  const [stampIcon, setStampIcon] = React.useState(business?.loyalty_config.stamp_icon ?? '⭐')
  const [signupReward, setSignupReward] = React.useState(business?.loyalty_config.signup_reward_title ?? '')
  const [catalog, setCatalog] = React.useState<RewardCatalogItem[]>([])
  const [newReward, setNewReward] = React.useState({ title: '', description: '', stamp_threshold: 10 })
  const [saving, setSaving] = React.useState(false)
  const [saved, setSaved] = React.useState(false)
  const [catalogError, setCatalogError] = React.useState(false)

  React.useEffect(() => {
    if (!business) return
    setLoyaltyType(business.loyalty_type)
    setBrandColor(business.brand_color)
    setStampsRequired(business.loyalty_config.stamps_required ?? 10)
    setStampIcon(business.loyalty_config.stamp_icon ?? '⭐')
    setSignupReward(business.loyalty_config.signup_reward_title ?? '')
    setCatalogError(false)
    fetchRewardCatalog(business.id).then(setCatalog).catch(() => setCatalogError(true))
  }, [business?.id])

  if (!business) return null

  async function handleSave() {
    setSaving(true)
    try {
      await updateBusiness(business!.id, {
        loyalty_type: loyaltyType,
        brand_color: brandColor,
        loyalty_config: { stamps_required: stampsRequired, stamp_icon: stampIcon, signup_reward_title: signupReward },
      })
      updateLocalBusiness({ loyalty_type: loyaltyType, brand_color: brandColor })
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } finally {
      setSaving(false)
    }
  }

  async function handleAddReward() {
    if (!newReward.title.trim()) return
    const created = await addRewardCatalogItem(business!.id, {
      title: newReward.title,
      description: newReward.description || null,
      stamp_threshold: newReward.stamp_threshold,
      sort_order: catalog.length,
    })
    setCatalog([...catalog, created])
    setNewReward({ title: '', description: '', stamp_threshold: 10 })
  }

  async function handleDeleteReward(id: string) {
    await deleteRewardCatalogItem(id)
    setCatalog(catalog.filter((r) => r.id !== id))
  }

  return (
    <>
      {catalogError && <p role="alert" className="mb-4 rounded-2xl bg-destructive/10 p-4 text-sm font-medium text-destructive">We couldn’t load your rewards. Refresh the page before editing them so nothing is overwritten.</p>}
      <SectionCard title="Sign-up reward">
        <p className="text-sm text-muted-foreground mb-3">
          Something free just for joining your loyalty card, shown on your shop page so customers know what
          to expect before they sign up.
        </p>
        <input
          className={inputClass}
          placeholder={`e.g. ${categoryCopy(business?.category).signupReward}`}
          value={signupReward}
          onChange={(e) => setSignupReward(e.target.value)}
        />
      </SectionCard>

      <SectionCard title="Brand & loyalty">
        <p className="text-sm font-semibold text-foreground mb-1">Loyalty program type</p>
        <p className="text-sm text-muted-foreground mb-3">How will customers earn rewards? You can change this any time.</p>
        <div className="grid sm:grid-cols-3 gap-3 mb-6">
          {[
            { value: 'stamp_card' as const, title: 'Stamps', desc: 'Classic punch card. One stamp per visit, fills a grid.' },
            { value: 'points' as const, title: 'Points', desc: 'Award points per visit or spend. Best for variable rewards.' },
            { value: 'tiered' as const, title: 'Visits', desc: 'Just count visits. Simple and clean.' },
          ].map((opt) => (
            <button data-press-feedback
              key={opt.value}
              onClick={() => setLoyaltyType(opt.value)}
              className={
                'text-left rounded-xl border-2 p-4 transition-colors duration-150 ease-out ' +
                (loyaltyType === opt.value ? 'border-primary bg-card' : 'border-border bg-card/40')
              }
            >
              <p className="font-bold text-foreground mb-1">{opt.title}</p>
              <p className="text-xs text-muted-foreground">{opt.desc}</p>
            </button>
          ))}
        </div>

        <div className="grid sm:grid-cols-2 gap-8">
          <div>
            <Tooltip>
              <TooltipTrigger asChild>
                <p tabIndex={0} className="text-sm font-semibold text-foreground mb-2 w-fit underline decoration-dotted decoration-foreground/30 underline-offset-2 outline-none">Brand color</p>
              </TooltipTrigger>
              <TooltipContent side="right">Shows on your loyalty card, QR code and shop page in the shopper app</TooltipContent>
            </Tooltip>
            <div className="flex items-center gap-2 mb-3">
              <input
                type="color"
                value={brandColor}
                onChange={(e) => setBrandColor(e.target.value)}
                className="h-10 w-10 rounded-lg border border-border"
              />
              <input className={inputClass} value={brandColor} onChange={(e) => setBrandColor(e.target.value)} />
            </div>
            <div className="flex flex-wrap gap-2 mb-6">
              {BRAND_COLORS.map((c) => (
                <Tooltip key={c}>
                  <TooltipTrigger asChild>
                    <button data-press-feedback
                      onClick={() => setBrandColor(c)}
                      aria-label={`Use ${c} as the brand color`}
                      className="h-8 w-8 rounded-full border-2"
                      style={{ backgroundColor: c, borderColor: c === brandColor ? 'var(--color-foreground)' : 'transparent' }}
                    />
                  </TooltipTrigger>
                  <TooltipContent>{c}</TooltipContent>
                </Tooltip>
              ))}
            </div>

            <p className="text-sm font-semibold text-foreground mb-2">Card preview</p>
            <div className="rounded-xl border border-border bg-card p-4 max-w-[220px]">
              <div
                className="h-11 w-11 rounded-lg flex items-center justify-center text-white font-display font-bold mb-3"
                style={{ backgroundColor: brandColor }}
              >
                {business.name.charAt(0).toUpperCase()}
              </div>
              <p className="font-bold text-sm text-foreground">{business.name}</p>
              <p className="text-xs text-muted-foreground mb-2">{business.category}</p>
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1 text-muted-foreground">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: brandColor }} /> Tap to join
                </span>
                <span className="font-semibold text-primary">View →</span>
              </div>
            </div>
          </div>

          <div>
            <Field label={`${unit}s required for reward`}>
              <input
                type="number"
                min={1}
                className={inputClass}
                value={stampsRequired}
                onChange={(e) => setStampsRequired(Number(e.target.value))}
              />
              <span className="text-xs text-muted-foreground mt-1 block">
                Used for shops without a reward catalogue. If you add catalogue tiers below, customers earn
                each tier's reward instead.
              </span>
            </Field>

            <p className="text-sm font-semibold text-foreground mb-1.5">{unit} icon</p>
            <p className="text-xs text-muted-foreground mb-2">
              Pick a preset or type your own emoji. This is what fills each slot on the card.
            </p>
            <div className="flex flex-wrap gap-2 mb-2">
              {STAMP_ICON_PRESETS.map((icon) => (
                <button data-press-feedback
                  key={icon}
                  onClick={() => setStampIcon(icon)}
                  className={
                    'h-9 w-9 rounded-lg border-2 flex items-center justify-center text-lg ' +
                    (icon === stampIcon ? 'border-primary' : 'border-border')
                  }
                >
                  {icon}
                </button>
              ))}
            </div>
            <input
              className={inputClass + ' mb-3'}
              value={stampIcon}
              onChange={(e) => setStampIcon(e.target.value)}
            />

            <p className="text-sm font-semibold text-foreground mb-2">Card preview</p>
            <div className="flex gap-1.5 flex-wrap">
              {Array.from({ length: Math.min(stampsRequired, 5) }).map((_, i) => (
                <div
                  key={i}
                  className="h-9 w-9 rounded-full flex items-center justify-center text-base"
                  style={{ backgroundColor: i < 3 ? brandColor : 'transparent', border: i < 3 ? 'none' : '1px solid rgba(0,0,0,0.15)' }}
                >
                  {stampIcon}
                </div>
              ))}
            </div>
          </div>
        </div>
      </SectionCard>

      <SectionCard>
        <h3 className="font-display text-lg font-semibold tracking-tight text-foreground mb-1">Reward catalogue *</h3>
        <p className="text-sm text-muted-foreground mb-4">
          Tell customers what they can earn, shown on your shop page before they join. Required: add at
          least one reward here to unlock scanning.
        </p>

        {catalog.length > 0 && (
          <div className="flex flex-col gap-2 mb-4">
            {catalog.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between gap-4 rounded-xl border border-border bg-background px-4 py-3"
              >
                <div>
                  <p className="font-semibold text-foreground">{r.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {r.description} · {r.stamp_threshold} {unit.toLowerCase()}{r.stamp_threshold === 1 ? '' : 's'}
                  </p>
                </div>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button data-press-feedback onClick={() => handleDeleteReward(r.id)} aria-label={`Delete ${r.title}`} className="text-muted-foreground hover:text-destructive">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>Delete this reward</TooltipContent>
                </Tooltip>
              </div>
            ))}
          </div>
        )}

        <div className="grid sm:grid-cols-[1fr_1fr_auto_auto] gap-3 items-end">
          <Field label="Title">
            <input
              className={inputClass}
              placeholder={categoryCopy(business?.category).rewardTitle}
              value={newReward.title}
              onChange={(e) => setNewReward({ ...newReward, title: e.target.value })}
            />
          </Field>
          <Field label="Description">
            <input
              className={inputClass}
              placeholder="Any size, any time"
              value={newReward.description}
              onChange={(e) => setNewReward({ ...newReward, description: e.target.value })}
            />
          </Field>
          <Field label={`${unit}s`}>
            <input
              type="number"
              min={1}
              className={inputClass + ' w-24'}
              value={newReward.stamp_threshold}
              onChange={(e) => setNewReward({ ...newReward, stamp_threshold: Number(e.target.value) })}
            />
          </Field>
          <button data-press-feedback
            onClick={handleAddReward}
            className="h-12 rounded-full bg-primary hover:bg-primary-hover transition-colors text-primary-foreground font-semibold px-5 flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" /> Add
          </button>
        </div>
      </SectionCard>

      <button data-press-feedback
        onClick={handleSave}
        disabled={saving}
        className="rounded-full bg-primary hover:bg-primary-hover transition-colors text-primary-foreground font-semibold px-6 h-12 disabled:opacity-50"
      >
        {saving ? 'Saving…' : saved ? 'Saved' : 'Save changes'}
      </button>
    </>
  )
}


function LoyaltyTab() {
  const { business } = useOwner()
  if (business?.reward_model === 'custom') return <CustomProgrammeCard />
  const tab = business?.reward_model === 'spend_threshold' ? <SpendLoyaltyTab />
    : business?.reward_model === 'tiers' ? <TiersLoyaltyTab />
    : business?.reward_model === 'points' ? <PointsLoyaltyTab />
    : <StampLoyaltyTab />
  return <>{tab}<BirthdayRewardCard /><CustomProgrammeCard switching /></>
}

// Birthday reward: on a member's first visit in their birthday month, once a year, the
// shop gives either bonus stamps/points (businesses.birthday_bonus) or a free item the
// owner names (businesses.birthday_reward_item, added to the member's rewards until the
// end of that month). Owners never see birthdays. Hidden until the database has the column.
function BirthdayRewardCard() {
  const { business, updateLocalBusiness } = useOwner()
  const points = business?.reward_model === 'points' || business?.loyalty_type === 'points'
  const unit = points ? 'points' : rewardWords(business?.loyalty_type ?? 'stamp_card').units
  const max = business?.reward_model === 'points' ? 1000 : 10
  const canBonus = business?.reward_model === 'points' || business?.reward_model === 'stamp_legacy'
  const hasItemColumn = !!business && 'birthday_reward_item' in business
  const savedBonus = business?.birthday_bonus ?? null
  const savedItem = business?.birthday_reward_item ?? null
  const savedOn = savedBonus !== null || savedItem !== null
  const [on, setOn] = React.useState(savedOn)
  const [mode, setMode] = React.useState<'bonus' | 'item'>(savedItem !== null || !canBonus ? 'item' : 'bonus')
  const [amount, setAmount] = React.useState(String(savedBonus ?? (points ? 50 : 2)))
  const [item, setItem] = React.useState(savedItem ?? '')
  const [busy, setBusy] = React.useState(false)
  const [message, setMessage] = React.useState<{ ok: boolean; text: string } | null>(null)
  React.useEffect(() => {
    setOn(savedOn)
    setMode(savedItem !== null || !canBonus ? 'item' : 'bonus')
    setAmount(String(savedBonus ?? (points ? 50 : 2)))
    setItem(savedItem ?? '')
  }, [business?.id, savedBonus, savedItem, savedOn, canBonus, points])
  if (!business || !('birthday_bonus' in business)) return null
  // A shop that can only give a free item needs the free-item column to do anything.
  if (!canBonus && !hasItemColumn) return null
  const itemMode = mode === 'item' && hasItemColumn

  async function save(nextOn: boolean) {
    const value = Number(amount)
    const name = item.trim()
    if (nextOn && itemMode && (name.length < 2 || name.length > 40)) {
      return setMessage({ ok: false, text: 'Name the free item in 2 to 40 characters, for example Free coffee.' })
    }
    if (nextOn && !itemMode && (!Number.isInteger(value) || value < 1 || value > max)) {
      return setMessage({ ok: false, text: `Enter a whole number of ${unit} from 1 to ${max}.` })
    }
    setBusy(true)
    setMessage(null)
    try {
      const patch: { birthday_bonus: number | null; birthday_reward_item?: string | null } = { birthday_bonus: nextOn && !itemMode ? value : null }
      if (hasItemColumn) patch.birthday_reward_item = nextOn && itemMode ? name : null
      await updateBusiness(business!.id, patch)
      updateLocalBusiness(patch)
      setMessage({ ok: true, text: !nextOn ? 'Birthday reward switched off.' : itemMode
        ? `Saved. Customers who have added their birthday get “${name}” on their first visit in their birthday month. It appears in their rewards until the end of the month.`
        : `Saved. Customers who have added their birthday get ${value} bonus ${value === 1 ? unit.replace(/s$/, '') : unit} on their first visit in their birthday month.` })
    } catch {
      setOn(savedOn)
      setMessage({ ok: false, text: 'Could not save. Check the connection and try again.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mb-5 rounded-3xl bg-amber p-6 text-amber-ink sm:p-7">
      <div className="flex items-center justify-between gap-4">
        <h3 className="flex items-center gap-2 font-display text-xl font-semibold tracking-tight"><Cake className="h-5 w-5" /> Birthday reward</h3>
        <Switch
          checked={on}
          aria-label="Birthday reward"
          disabled={busy}
          onCheckedChange={(next) => { setOn(next); if (!next || !itemMode || item.trim().length >= 2) void save(next) }}
        />
      </div>
      <p className="mt-2 text-sm opacity-80">A treat on a customer’s first visit in their birthday month, once a year. You never see their birthday; it’s added automatically when they visit, and your staff see it on the scan.</p>
      {on && (
        <div className="mt-4">
          {canBonus && hasItemColumn && (
            <div role="radiogroup" aria-label="Birthday reward type" className="mb-4 inline-flex rounded-full bg-card/60 p-1">
              {(['bonus', 'item'] as const).map((value) => (
                <button key={value} data-press-feedback role="radio" aria-checked={mode === value} onClick={() => setMode(value)}
                  className={'h-9 rounded-full px-4 text-sm font-semibold transition-colors ' + (mode === value ? 'bg-primary text-primary-foreground' : 'text-amber-ink')}>
                  {value === 'bonus' ? `Bonus ${unit}` : 'Free item'}
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-end gap-3">
            {itemMode ? (
              <label className="text-sm font-semibold">Free item
                <input className={`${inputClass} mt-1.5 w-64 max-w-full`} maxLength={40} placeholder="e.g. Free coffee" value={item} onChange={(e) => setItem(e.target.value)} />
              </label>
            ) : (
              <label className="text-sm font-semibold">Bonus {unit}
                <input className={`${inputClass} mt-1.5 max-w-[8rem]`} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ''))} />
              </label>
            )}
            <button data-press-feedback onClick={() => void save(true)} disabled={busy} className="flex h-12 items-center rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-50">
              {busy ? 'Saving…' : 'Save birthday reward'}
            </button>
          </div>
        </div>
      )}
      {message && <p role={message.ok ? 'status' : 'alert'} className="mt-3 text-sm font-medium">{message.text}</p>}
    </div>
  )
}

// AI-designed programmes. For a custom shop: the rules and a chat to change them.
// For any other shop: an offer to switch, which the database allows only while
// no customer has progress (lock_programme_after_activity).
function CustomProgrammeCard({ switching = false }: { switching?: boolean }) {
  const { business, updateLocalBusiness } = useOwner()
  const [open, setOpen] = React.useState(false)
  const [draft, setDraft] = React.useState<ProgrammeRules | null>(null)
  const [saving, setSaving] = React.useState(false)
  const [message, setMessage] = React.useState<string | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  if (!business) return null
  const current = business.reward_model === 'custom' ? business.programme_rules ?? null : null

  async function save() {
    if (!business || !draft) return
    setSaving(true)
    setError(null)
    try {
      await setCustomProgramme(business.id, draft)
      updateLocalBusiness({ ...business, reward_model: 'custom', loyalty_type: 'points', programme_rules: draft })
      setMessage('Saved. Customers see the new programme straight away.')
      setOpen(false)
      setDraft(null)
    } catch (e) {
      const raw = (e as { message?: string } | null)?.message ?? ''
      setError(raw.includes('programme_locked')
        ? 'Customers already have progress on your current programme, so it can no longer be swapped. Contact support if you need to.'
        : raw.includes('invalid_programme_rules')
          ? 'Those rules could not be saved. Ask the AI to adjust them and try again.'
          : 'Could not save. Try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <SectionCard title={switching ? 'Want something different?' : 'Your programme'}>
      {current && !open && <RulesPreview rules={current} brandColor={business.brand_color} />}
      {switching && !open && (
        <p className="text-sm text-muted-foreground">
          Describe your own loyalty programme in your own words and our AI sets it up, for example "3 points is £1 off".
          You can only switch while no customer has progress yet.
        </p>
      )}
      {!open ? (
        <button data-press-feedback type="button" onClick={() => { setOpen(true); setMessage(null) }}
          className="mt-4 rounded-full bg-primary hover:bg-primary-hover transition-colors text-primary-foreground font-semibold px-6 h-11">
          {current ? 'Change with AI' : 'Design my own with AI'}
        </button>
      ) : (
        <div className="mt-2">
          <ProgrammeBuilder
            shop={{ name: business.name, category: business.category ?? undefined, currencySymbol: '£' }}
            businessId={business.id}
            initialRules={current}
            onRules={setDraft}
            brandColor={business.brand_color}
          />
          <div className="mt-4 flex flex-wrap gap-3">
            <button data-press-feedback type="button" onClick={handleTask(save)} disabled={!draft || saving}
              className="rounded-full bg-primary hover:bg-primary-hover transition-colors text-primary-foreground font-semibold px-6 h-11 disabled:opacity-50">
              {saving ? 'Saving…' : switching ? 'Switch to this programme' : 'Save these changes'}
            </button>
            <button data-press-feedback type="button" onClick={() => { setOpen(false); setDraft(null); setError(null) }}
              className="rounded-full ring-1 ring-foreground/15 font-semibold px-6 h-11 text-foreground">
              Cancel
            </button>
          </div>
          {current && draft && <p className="mt-2 text-xs text-muted-foreground">Points customers already have are kept.</p>}
        </div>
      )}
      {message && <p className="mt-3 text-sm font-semibold text-fun-green">{message}</p>}
      {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
    </SectionCard>
  )
}

// The programme type is fixed when the shop is created and locked once customers
// have progress (the database enforces the lock). Shown read-only here.
function ProgrammeLockNote({ programme }: { programme: ProgrammeId }) {
  const info = PROGRAMMES[programme]
  return (
    <SectionCard title={`Programme: ${info.name}`}>
      <p className="text-sm text-muted-foreground">
        {info.pitch} The programme type can’t be changed once customers have progress on this shop.
      </p>
    </SectionCard>
  )
}

type TierDraft = DraftTier & { id?: string }

function TiersLoyaltyTab() {
  const { business } = useOwner()
  const [levels, setLevels] = React.useState<TierDraft[]>([])
  const [removedIds, setRemovedIds] = React.useState<string[]>([])
  const [loadError, setLoadError] = React.useState(false)
  const [formError, setFormError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)
  const [saved, setSaved] = React.useState(false)

  React.useEffect(() => {
    if (!business) return
    setLoadError(false)
    setRemovedIds([])
    fetchMembershipTiers(business.id)
      .then((rows) => setLevels(rows.map((row) => ({
        id: row.id,
        name: row.name,
        amount: String(row.spend_threshold_pence / 100),
        perks: (row.perks ?? []).join('\n'),
        colour: row.colour ?? '#8F9BB3',
      }))))
      .catch(() => setLoadError(true))
  }, [business?.id])

  if (!business) return null

  const update = (index: number, patch: Partial<TierDraft>) =>
    setLevels(levels.map((level, i) => (i === index ? { ...level, ...patch } : level)))

  async function handleSave() {
    setFormError(null)
    const result = buildShopArgs('tiers', { pointsPerPound: '1', rewards: [], tiers: levels })
    if (!result.ok) return setFormError(result.message)
    setSaving(true)
    try {
      const keptIds = new Set(levels.map((level) => level.id).filter(Boolean))
      const removed = removedIds.filter((id) => !keptIds.has(id))
      await saveMembershipTiers(
        business!.id,
        levels.map((level, i) => ({ id: level.id, row: result.args._tiers[i] })),
        removed,
      )
      setRemovedIds([])
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } catch {
      setFormError('Could not save the levels. Check the connection and try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <ProgrammeLockNote programme="tiers" />
      {loadError && <p role="alert" className="mb-4 rounded-2xl bg-destructive/10 p-4 text-sm font-medium text-destructive">We couldn’t load your levels. Refresh the page before editing them so nothing is overwritten.</p>}
      <SectionCard title="Membership levels">
        <p className="text-sm text-muted-foreground mb-4">
          Customers move up a level when they have spent this much with you in the last 12 months. Up to 8 levels.
          Each level can list up to 6 perks, one per line.
        </p>
        <div className="flex flex-col gap-4">
          {levels.map((level, index) => (
            <div key={level.id ?? `new-${index}`} className="rounded-xl border border-border bg-card/40 p-4 grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-semibold text-foreground">Level name
                <input className={inputClass} maxLength={40} value={level.name} onChange={(e) => update(index, { name: e.target.value })} placeholder="e.g. Gold" />
              </label>
              <label className="text-sm font-semibold text-foreground">Spend in a year (£)
                <input className={inputClass} inputMode="decimal" value={level.amount} onChange={(e) => update(index, { amount: e.target.value })} placeholder="500" />
              </label>
              <label className="text-sm font-semibold text-foreground sm:col-span-2">Perks (one per line)
                <textarea className={inputClass} rows={3} value={level.perks} onChange={(e) => update(index, { perks: e.target.value })} placeholder={'Free gift wrapping\nEarly access to new arrivals'} />
              </label>
              <div className="flex items-center justify-between gap-3 sm:col-span-2">
                <label className="flex items-center gap-2 text-sm font-semibold text-foreground">Colour
                  <input type="color" value={level.colour} onChange={(e) => update(index, { colour: e.target.value })} className="h-9 w-9 rounded-lg border border-border" />
                </label>
                <button
                  type="button"
                  aria-label={`Remove ${level.name || 'this level'}`}
                  onClick={() => {
                    if (level.id) setRemovedIds([...removedIds, level.id])
                    setLevels(levels.filter((_, i) => i !== index))
                  }}
                  className="inline-flex items-center gap-1 text-sm font-semibold text-destructive"
                >
                  <Trash2 className="h-4 w-4" /> Remove
                </button>
              </div>
            </div>
          ))}
        </div>
        {levels.length < 8 && (
          <button
            type="button"
            onClick={() => setLevels([...levels, { name: '', amount: '', perks: '', colour: '#8F9BB3' }])}
            className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-primary"
          >
            <Plus className="h-4 w-4" /> Add a level
          </button>
        )}
        {formError && <p role="alert" className="mt-4 text-sm font-medium text-destructive">{formError}</p>}
        <div className="mt-6 flex items-center gap-3">
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving || loadError}
            className="h-11 rounded-full bg-foreground px-5 font-semibold text-background disabled:opacity-40"
          >
            {saving ? 'Saving…' : 'Save levels'}
          </button>
          {saved && <span className="text-sm font-semibold text-foreground">Saved</span>}
        </div>
      </SectionCard>
    </>
  )
}

type PointsRewardDraft = { id?: string; title: string; description: string; points: string }

function PointsLoyaltyTab() {
  const { business, updateLocalBusiness } = useOwner()
  const [pointsPerPound, setPointsPerPound] = React.useState(String(business?.loyalty_config.points_per_pound ?? 1))
  const [rewards, setRewards] = React.useState<PointsRewardDraft[]>([])
  const [loadError, setLoadError] = React.useState(false)
  const [formError, setFormError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)
  const [saved, setSaved] = React.useState(false)
  const [removedIds, setRemovedIds] = React.useState<string[]>([])
  const [newReward, setNewReward] = React.useState({ title: '', description: '', points: '' })

  React.useEffect(() => {
    if (!business) return
    setLoadError(false)
    setRemovedIds([])
    setPointsPerPound(String(business.loyalty_config.points_per_pound ?? 1))
    fetchRewardCatalog(business.id)
      .then((rows) => setRewards(rows.filter((row) => (row.points_cost ?? 0) > 0).map((row) => ({
        id: row.id,
        title: row.title,
        description: row.description ?? '',
        points: String(row.points_cost ?? ''),
      }))))
      .catch(() => setLoadError(true))
  }, [business?.id])

  if (!business) return null

  function addReward() {
    setFormError(null)
    if (!newReward.title.trim()) return setFormError('Give the reward a name, for example Free coffee.')
    setRewards([...rewards, { ...newReward }])
    setNewReward({ title: '', description: '', points: '' })
  }

  async function handleSave() {
    setFormError(null)
    const draft = {
      pointsPerPound,
      tiers: [],
      rewards: rewards.map((r) => ({ title: r.title, description: r.description, amount: r.points })),
    }
    const result = buildShopArgs('points', draft)
    if (!result.ok) return setFormError(result.message)
    setSaving(true)
    try {
      const keptIds = new Set(rewards.map((r) => r.id).filter(Boolean))
      const config = { ...business!.loyalty_config, points_per_pound: result.args._points_per_pound }
      await updateBusiness(business!.id, { loyalty_config: config })
      updateLocalBusiness({ loyalty_config: config })
      for (const [index, reward] of rewards.entries()) {
        const cost = result.args._rewards[index].points_cost as number
        const body = { title: reward.title.trim(), description: reward.description.trim() || null, points_cost: cost }
        if (reward.id) await updateRewardCatalogItem(reward.id, { ...body, sort_order: index })
        else await addRewardCatalogItem(business!.id, { ...body, stamp_threshold: 1, sort_order: index })
      }
      for (const id of removedIds) if (!keptIds.has(id)) await deleteRewardCatalogItem(id)
      setRemovedIds([])
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } catch {
      setFormError('Could not save. Check the connection and try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <ProgrammeLockNote programme="points" />
      {loadError && <p role="alert" className="mb-4 rounded-2xl bg-destructive/10 p-4 text-sm font-medium text-destructive">We couldn’t load your rewards. Refresh the page before editing them so nothing is overwritten.</p>}
      <SectionCard title="Points rate">
        <label className="text-sm font-semibold text-foreground">Points earned per £1 spent
          <input className={`${inputClass} max-w-[12rem]`} inputMode="numeric" value={pointsPerPound} onChange={(e) => setPointsPerPound(e.target.value)} />
        </label>
        <p className="mt-2 text-sm text-muted-foreground">Whole numbers from 1 to 1000. A refund takes back the points that purchase earned.</p>
      </SectionCard>
      <SectionCard title="Rewards">
        <p className="text-sm text-muted-foreground mb-4">Customers swap their points for these rewards in the app. Each reward needs its own points cost.</p>
        <div className="flex flex-col gap-3">
          {rewards.map((reward, index) => (
            <div key={reward.id ?? `new-${index}`} className="rounded-xl border border-border bg-card/40 p-4 grid gap-3 sm:grid-cols-3">
              <label className="text-sm font-semibold text-foreground sm:col-span-2">Reward
                <input className={inputClass} maxLength={80} value={reward.title} onChange={(e) => setRewards(rewards.map((r, i) => (i === index ? { ...r, title: e.target.value } : r)))} />
              </label>
              <label className="text-sm font-semibold text-foreground">Points
                <input className={inputClass} inputMode="numeric" value={reward.points} onChange={(e) => setRewards(rewards.map((r, i) => (i === index ? { ...r, points: e.target.value } : r)))} />
              </label>
              <div className="flex items-center justify-end sm:col-span-3">
                <button
                  type="button"
                  aria-label={`Remove ${reward.title || 'this reward'}`}
                  onClick={() => {
                    if (reward.id) setRemovedIds([...removedIds, reward.id])
                    setRewards(rewards.filter((_, i) => i !== index))
                  }}
                  className="inline-flex items-center gap-1 text-sm font-semibold text-destructive"
                >
                  <Trash2 className="h-4 w-4" /> Remove
                </button>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-4 rounded-xl border border-dashed border-border p-4 grid gap-3 sm:grid-cols-3">
          <input className={`${inputClass} sm:col-span-2`} placeholder="New reward, e.g. Free coffee" maxLength={80} value={newReward.title} onChange={(e) => setNewReward({ ...newReward, title: e.target.value })} />
          <input className={inputClass} inputMode="numeric" placeholder="Points" value={newReward.points} onChange={(e) => setNewReward({ ...newReward, points: e.target.value })} />
          <div className="sm:col-span-3 flex justify-end">
            <button type="button" onClick={addReward} className="inline-flex items-center gap-2 text-sm font-semibold text-primary">
              <Plus className="h-4 w-4" /> Add reward
            </button>
          </div>
        </div>
        {formError && <p role="alert" className="mt-4 text-sm font-medium text-destructive">{formError}</p>}
        <div className="mt-6 flex items-center gap-3">
          <button type="button" onClick={() => void handleSave()} disabled={saving || loadError} className="h-11 rounded-full bg-foreground px-5 font-semibold text-background disabled:opacity-40">
            {saving ? 'Saving…' : 'Save points and rewards'}
          </button>
          {saved && <span className="text-sm font-semibold text-foreground">Saved</span>}
        </div>
      </SectionCard>
    </>
  )
}

function SpendLoyaltyTab() {
  const { business, updateLocalBusiness } = useOwner()
  const [brandColor, setBrandColor] = React.useState(business?.brand_color ?? BRAND_COLORS[0])
  const [signupReward, setSignupReward] = React.useState(business?.loyalty_config.signup_reward_title ?? '')
  const [catalog, setCatalog] = React.useState<RewardCatalogItem[]>([])
  // Customers earn by spending; each reward unlocks at a £ amount (ARCH_PLAN.md §4.11).
  const [newReward, setNewReward] = React.useState({ title: '', description: '', amount: '20' })
  const [rewardError, setRewardError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)
  const [saved, setSaved] = React.useState(false)
  const [catalogError, setCatalogError] = React.useState(false)

  React.useEffect(() => {
    if (!business) return
    setBrandColor(business.brand_color)
    setSignupReward(business.loyalty_config.signup_reward_title ?? '')
    setCatalogError(false)
    fetchRewardCatalog(business.id).then(setCatalog).catch(() => setCatalogError(true))
  }, [business?.id])

  if (!business) return null

  async function handleSave() {
    setSaving(true)
    try {
      await updateBusiness(business!.id, {
        brand_color: brandColor,
        loyalty_config: { ...business!.loyalty_config, signup_reward_title: signupReward },
      })
      updateLocalBusiness({ brand_color: brandColor })
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } finally {
      setSaving(false)
    }
  }

  async function handleAddReward() {
    setRewardError(null)
    if (!newReward.title.trim()) return setRewardError('Give the reward a name.')
    const pence = parsePoundsToPence(newReward.amount)
    if (pence === null) return setRewardError('Enter an amount between £1 and £10,000.')
    if (catalog.some((r) => r.spend_threshold_pence === pence)) {
      return setRewardError(`You already have a reward at ${poundsLabel(pence)}. Pick a different amount.`)
    }
    try {
      const created = await addRewardCatalogItem(business!.id, {
        title: newReward.title.trim(),
        description: newReward.description.trim() || null,
        spend_threshold_pence: pence,
        sort_order: catalog.length,
      })
      setCatalog(
        [...catalog, created].sort((a, b) => (a.spend_threshold_pence ?? 0) - (b.spend_threshold_pence ?? 0))
      )
      setNewReward({ title: '', description: '', amount: '' })
    } catch {
      setRewardError('Could not add that reward. Please try again.')
    }
  }

  async function handleDeleteReward(id: string) {
    await deleteRewardCatalogItem(id)
    setCatalog(catalog.filter((r) => r.id !== id))
  }

  return (
    <>
      {catalogError && <p role="alert" className="mb-4 rounded-2xl bg-destructive/10 p-4 text-sm font-medium text-destructive">We couldn’t load your rewards. Refresh the page before editing them so nothing is overwritten.</p>}
      <SectionCard title="Sign-up reward">
        <p className="text-sm text-muted-foreground mb-3">
          Something free just for joining your loyalty card, shown on your shop page so customers know what
          to expect before they sign up.
        </p>
        <input
          className={inputClass}
          placeholder={`e.g. ${categoryCopy(business?.category).signupReward}`}
          value={signupReward}
          onChange={(e) => setSignupReward(e.target.value)}
        />
      </SectionCard>

      <SectionCard title="Brand">
        <div className="grid sm:grid-cols-2 gap-8">
          <div>
            <Tooltip>
              <TooltipTrigger asChild>
                <p tabIndex={0} className="text-sm font-semibold text-foreground mb-2 w-fit underline decoration-dotted decoration-foreground/30 underline-offset-2 outline-none">Brand color</p>
              </TooltipTrigger>
              <TooltipContent side="right">Shows on your loyalty card, QR code and shop page in the shopper app</TooltipContent>
            </Tooltip>
            <div className="flex items-center gap-2 mb-3">
              <input
                type="color"
                value={brandColor}
                onChange={(e) => setBrandColor(e.target.value)}
                className="h-10 w-10 rounded-lg border border-border"
              />
              <input className={inputClass} value={brandColor} onChange={(e) => setBrandColor(e.target.value)} />
            </div>
            <div className="flex flex-wrap gap-2 mb-6">
              {BRAND_COLORS.map((c) => (
                <Tooltip key={c}>
                  <TooltipTrigger asChild>
                    <button data-press-feedback
                      onClick={() => setBrandColor(c)}
                      aria-label={`Use ${c} as the brand color`}
                      className="h-8 w-8 rounded-full border-2"
                      style={{ backgroundColor: c, borderColor: c === brandColor ? 'var(--color-foreground)' : 'transparent' }}
                    />
                  </TooltipTrigger>
                  <TooltipContent>{c}</TooltipContent>
                </Tooltip>
              ))}
            </div>

            <p className="text-sm font-semibold text-foreground mb-2">Card preview</p>
            <div className="rounded-xl border border-border bg-card p-4 max-w-[220px]">
              <div
                className="h-11 w-11 rounded-lg flex items-center justify-center text-white font-display font-bold mb-3"
                style={{ backgroundColor: brandColor }}
              >
                {business.name.charAt(0).toUpperCase()}
              </div>
              <p className="font-bold text-sm text-foreground">{business.name}</p>
              <p className="text-xs text-muted-foreground mb-2">{business.category}</p>
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1 text-muted-foreground">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: brandColor }} /> Tap to join
                </span>
                <span className="font-semibold text-primary">View →</span>
              </div>
            </div>
          </div>

          <div>
            <p className="text-sm font-semibold text-foreground mb-1">How customers earn</p>
            <p className="text-sm text-muted-foreground">
              Customers earn by spending. Staff scan their QR code and enter what they spent, and linked cards
              count automatically where available. When they reach a reward's amount it's added to their
              wallet; after your biggest reward their progress starts a new round, carrying over anything extra.
            </p>
          </div>
        </div>
      </SectionCard>

      <SumUpCard businessId={business.id} />

      <SectionCard>
        <h3 className="font-display text-lg font-semibold tracking-tight text-foreground mb-1">Rewards *</h3>
        <p className="text-sm text-muted-foreground mb-4">
          What customers earn and how much they spend to unlock it, shown on your shop page before they
          join. Add a bigger reward at a higher amount if you like. Required: add at least one reward to
          unlock scanning.
        </p>

        {catalog.length > 0 && (
          <div className="flex flex-col gap-2 mb-4">
            {catalog.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between gap-4 rounded-xl border border-border bg-background px-4 py-3"
              >
                <div>
                  <p className="font-semibold text-foreground">{r.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {r.description ? `${r.description} · ` : ''}
                    {r.spend_threshold_pence != null
                      ? `Unlocks after spending ${poundsLabel(r.spend_threshold_pence)}`
                      : 'No amount set yet'}
                  </p>
                </div>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button data-press-feedback onClick={() => handleDeleteReward(r.id)} aria-label={`Delete ${r.title}`} className="text-muted-foreground hover:text-destructive">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>Delete this reward</TooltipContent>
                </Tooltip>
              </div>
            ))}
          </div>
        )}

        <div className="grid sm:grid-cols-[1fr_1fr_auto_auto] gap-3 items-end">
          <Field label="Title">
            <input
              className={inputClass}
              placeholder={categoryCopy(business?.category).rewardTitle}
              value={newReward.title}
              onChange={(e) => setNewReward({ ...newReward, title: e.target.value })}
            />
          </Field>
          <Field label="Description">
            <input
              className={inputClass}
              placeholder="Any size, any time"
              value={newReward.description}
              onChange={(e) => setNewReward({ ...newReward, description: e.target.value })}
            />
          </Field>
          <Field label="Spend (£)">
            <input
              inputMode="decimal"
              className={inputClass + ' w-24'}
              placeholder="20"
              value={newReward.amount}
              onChange={(e) => setNewReward({ ...newReward, amount: e.target.value.replace(/[^0-9.]/g, '') })}
            />
          </Field>
          <button data-press-feedback
            onClick={handleAddReward}
            className="h-12 rounded-full bg-primary hover:bg-primary-hover transition-colors text-primary-foreground font-semibold px-5 flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" /> Add
          </button>
        </div>
        {rewardError && <p className="text-sm text-destructive mt-3">{rewardError}</p>}
      </SectionCard>

      <button data-press-feedback
        onClick={handleSave}
        disabled={saving}
        className="rounded-full bg-primary hover:bg-primary-hover transition-colors text-primary-foreground font-semibold px-6 h-12 disabled:opacity-50"
      >
        {saving ? 'Saving…' : saved ? 'Saved' : 'Save changes'}
      </button>
    </>
  )
}

const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`

function WinbackTab() {
  const { business, updateLocalBusiness } = useOwner()
  const savedDays = business?.winback_threshold_days ?? 30
  const [threshold, setThreshold] = React.useState(savedDays)
  const [log, setLog] = React.useState<WinbackLogEntry[]>([])
  const [loadingLog, setLoadingLog] = React.useState(true)
  const [sending, setSending] = React.useState(false)
  const [result, setResult] = React.useState<string | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [logError, setLogError] = React.useState(false)
  const [preview, setPreview] = React.useState<WinbackPreview | null>(null)
  const [lastRun, setLastRun] = React.useState<WinbackAutoRun | null>(null)

  const loadLog = React.useCallback(() => {
    if (!business) return
    setLoadingLog(true)
    setLogError(false)
    fetchWinbackLog(business.id)
      .then(setLog)
      .catch(() => setLogError(true))
      .finally(() => setLoadingLog(false))
  }, [business?.id])

  React.useEffect(() => {
    loadLog()
    if (business) fetchLastWinbackAutoRun(business.id).then(setLastRun)
  }, [loadLog])

  React.useEffect(() => {
    setThreshold(savedDays)
  }, [business?.id, savedDays])

  // Counts only, nothing is sent: how many the next morning run and "Send now" would email.
  React.useEffect(() => {
    if (!business) return
    let live = true
    const timer = window.setTimeout(() => {
      previewWinbackEmails(business.id, threshold).then((p) => { if (live) setPreview(p) })
    }, 400)
    return () => { live = false; window.clearTimeout(timer) }
  }, [business?.id, threshold, savedDays, business?.winback_auto_enabled, log.length])

  if (!business) return null

  async function handleSend() {
    setSending(true)
    setResult(null)
    setError(null)
    try {
      const res = await triggerWinbackEmails(business!.id, threshold)
      setResult(
        res.message ?? `Sent ${res.sent} email${res.sent === 1 ? '' : 's'}` +
          (res.skipped ? `, skipped ${res.skipped} (already emailed recently)` : '') +
          (res.errors ? `, ${res.errors} failed` : '') +
          (res.remaining ? `. ${res.remaining} more waiting: press Send now again to email them.` : '')
      )
      loadLog()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to send win-back emails')
    } finally {
      setSending(false)
    }
  }

  return (
    <>
      {'winback_auto_enabled' in business && (
        <AutoWinbackCard
          businessId={business.id}
          on={business.winback_auto_enabled !== false}
          days={savedDays}
          preview={preview?.automatic ?? null}
          lastRun={lastRun}
          onSaved={updateLocalBusiness}
        />
      )}

      <SectionCard title="Send now">
        <p className="text-sm text-muted-foreground mb-4">
          Emails straight away everyone who hasn't visited for at least this many days, with a one-use comeback code.
          Skips anyone already emailed in the last 30 days or opted out of offers. Up to 100 at a time.
        </p>
        <div className="flex flex-wrap items-end gap-4">
          <Field label="Inactive for at least (days)">
            <input
              type="number"
              min={1}
              className={inputClass + ' w-40'}
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
            />
          </Field>
          <button data-press-feedback
            onClick={handleSend}
            disabled={sending}
            className="mb-4 h-12 rounded-full bg-primary hover:bg-primary-hover transition-colors text-primary-foreground font-semibold px-6 flex items-center gap-2 disabled:opacity-50"
          >
            <Send className="h-4 w-4" /> {sending ? 'Sending…' : 'Send now'}
          </button>
        </div>
        {preview && !result && (
          <p className="text-sm text-muted-foreground">
            {preview.send_now.would_send
              ? `${plural(preview.send_now.would_send, 'customer')} would get one now.`
              : 'Nobody is due one right now.'}
          </p>
        )}
        {result && <p className="text-sm text-fun-green font-semibold mt-3">{result}</p>}
        {error && <p className="text-sm text-destructive font-semibold mt-3">{error}</p>}
      </SectionCard>

      <SectionCard title="Send history">
        {loadingLog ? (
          <div role="status" aria-label="Loading email history" className="space-y-2"><span className="sr-only">Loading email history</span><SkeletonBlock className="h-14" /><SkeletonBlock className="h-14" /></div>
        ) : logError ? (
          <p role="alert" className="text-sm text-destructive">We couldn’t load your send history. <button type="button" onClick={loadLog} className="font-semibold underline">Try again</button></p>
        ) : log.length === 0 ? (
          <p className="text-sm text-muted-foreground">No win-back emails sent yet.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {log.map((entry) => (
              <div
                key={entry.id}
                className="flex items-center justify-between gap-4 rounded-xl border border-border bg-background px-4 py-3 text-sm"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-foreground break-all">{entry.recipient_email}</p>
                  <p className="text-xs text-muted-foreground">
                    {entry.days_inactive} days inactive · code {entry.coupon_code} ·{' '}
                    {new Date(entry.sent_at).toLocaleDateString()}
                  </p>
                </div>
                <span
                  className={
                    'text-xs font-bold px-2.5 py-1 rounded-full ' +
                    (entry.status === 'sent' ? 'bg-sage text-sage-ink' : 'bg-destructive/10 text-destructive')
                  }
                >
                  {entry.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </SectionCard>
    </>
  )
}

// Automatic win-back (businesses.winback_auto_enabled / winback_threshold_days). A daily
// job emails customers as they go quiet, at about 10am UK time. Hidden until the database
// has the columns.
function AutoWinbackCard({
  businessId,
  on,
  days,
  preview,
  lastRun,
  onSaved,
}: {
  businessId: string
  on: boolean
  days: number
  preview: WinbackPreview['automatic'] | null
  lastRun: WinbackAutoRun | null
  onSaved: (patch: { winback_auto_enabled?: boolean; winback_threshold_days?: number }) => void
}) {
  const [draft, setDraft] = React.useState(String(days))
  const [busy, setBusy] = React.useState(false)
  const [message, setMessage] = React.useState<{ ok: boolean; text: string } | null>(null)
  React.useEffect(() => setDraft(String(days)), [days, businessId])

  async function save(patch: { winback_auto_enabled?: boolean; winback_threshold_days?: number }, done: string) {
    setBusy(true)
    setMessage(null)
    try {
      await updateBusiness(businessId, patch)
      onSaved(patch)
      setMessage({ ok: true, text: done })
    } catch {
      setMessage({ ok: false, text: 'Could not save. Check the connection and try again.' })
    } finally {
      setBusy(false)
    }
  }

  function saveDays() {
    const value = Number(draft)
    if (!Number.isInteger(value) || value < 7 || value > 365) {
      return setMessage({ ok: false, text: 'Enter a whole number of days from 7 to 365.' })
    }
    void save({ winback_threshold_days: value }, `Saved. Customers now count as gone quiet after ${value} days.`)
  }

  const lastRunText = lastRun
    ? `Last morning run, ${new Date(lastRun.run_on + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}: ` +
      (lastRun.sent ? `${plural(lastRun.sent, 'email')} sent` : 'nobody was due') +
      (lastRun.failed ? `, ${lastRun.failed} didn’t go through (we try again the next morning)` : '') +
      (lastRun.waiting ? `, ${lastRun.waiting} kept for the next mornings` : '') + '.'
    : null

  return (
    <div className="mb-5 rounded-3xl bg-sage p-6 text-sage-ink sm:p-7">
      <div className="flex items-center justify-between gap-4">
        <h3 className="flex items-center gap-2 font-display text-xl font-semibold tracking-tight"><Clock className="h-5 w-5" /> Automatic win-back</h3>
        <Switch
          checked={on}
          aria-label="Automatic win-back emails"
          disabled={busy}
          onCheckedChange={() => void save(
            { winback_auto_enabled: !on },
            on ? 'Switched off. Nobody gets a win-back email unless you press Send now.' : 'Switched on. The next emails go out at about 10am.',
          )}
        />
      </div>
      {on ? (
        <>
          <p className="mt-2 text-sm opacity-80">
            Every morning at about 10am (UK time) we email customers who haven’t visited for {days} days, with a one-use comeback code
            that’s valid for 30 days. Each customer gets one when they go quiet, and not another until they’ve been back. Anyone who
            has turned off offers from your shop never gets one. Up to 50 a day; any more go out the next morning.
          </p>
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <label className="text-sm font-semibold">Counts as gone quiet after (days)
              <input className={`${inputClass} mt-1.5 max-w-[8rem]`} inputMode="numeric" value={draft} onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, ''))} />
            </label>
            {draft !== String(days) && (
              <button data-press-feedback onClick={saveDays} disabled={busy} className="flex h-12 items-center rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-50">
                {busy ? 'Saving…' : 'Save'}
              </button>
            )}
          </div>
          {preview && (
            <p className="mt-4 text-sm font-medium">
              {preview.would_send
                ? `Next run: ${plural(preview.would_send, 'customer')} due an email` + (preview.waiting ? `, ${preview.waiting} more on the mornings after.` : '.')
                : 'Next run: nobody is due an email yet.'}
            </p>
          )}
          {lastRunText && <p className="mt-1 text-sm opacity-80">{lastRunText}</p>}
        </>
      ) : (
        <p className="mt-2 text-sm opacity-80">Off. Nobody gets a win-back email unless you press Send now below.</p>
      )}
      {message && <p role={message.ok ? 'status' : 'alert'} className="mt-3 text-sm font-medium">{message.text}</p>}
    </div>
  )
}

const VERIFICATION_STATUS_META: Record<
  string,
  { label: string; color: string; bg: string; icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }> }
> = {
  unverified: { label: 'Not submitted', color: 'var(--color-muted-foreground)', bg: 'var(--color-muted)', icon: Shield },
  pending: { label: 'Pending review', color: 'var(--color-warning)', bg: 'var(--color-warning-subtle)', icon: Clock },
  verified: { label: 'Verified', color: 'var(--color-success)', bg: 'var(--color-success-subtle)', icon: BadgeCheck },
  rejected: { label: 'Rejected', color: 'var(--color-destructive)', bg: 'var(--color-destructive-subtle)', icon: XCircle },
}

const VERIFICATION_ROUTES: { id: VerificationRoute; title: string; hint: string; label: string }[] = [
  { id: 'company', title: 'Limited company', hint: 'Your certificate of incorporation, or any Companies House letter showing your company number.', label: 'Company document' },
  { id: 'vat', title: 'VAT registered', hint: 'Your VAT certificate, or an HMRC letter showing your VAT number.', label: 'VAT document' },
  { id: 'sole_trader', title: 'Sole trader or partnership', hint: "A business rates bill, business bank letter, premises licence or food registration letter from the last 12 months, showing your shop's name and address.", label: 'Proof of business address' },
]

function VerificationTab() {
  const { session } = useAuth()
  const { business, updateLocalBusiness } = useOwner()
  const inputRef = React.useRef<HTMLInputElement>(null)
  const [file, setFile] = React.useState<File | null>(null)
  const [route, setRoute] = React.useState<VerificationRoute | null>(null)
  const [postcode, setPostcode] = React.useState(() => business?.postcode ?? '')
  const [submitting, setSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [details, setDetails] = React.useState<BusinessPrivate | null>(null)
  const [latest, setLatest] = React.useState<MyVerification | null>(null)
  const [resultMessage, setResultMessage] = React.useState<string | null>(null)
  const [reviewNote, setReviewNote] = React.useState('')
  const [asking, setAsking] = React.useState(false)
  const [reviewError, setReviewError] = React.useState<string | null>(null)
  const businessId = business?.id
  const verificationStatus = business?.verification_status
  React.useEffect(() => {
    if (!businessId) return
    let active = true
    fetchBusinessPrivate(businessId).then(d => { if (active) setDetails(d) }).catch(() => {})
    fetchMyVerification(businessId).then(d => { if (active) setLatest(d) }).catch(() => {})
    return () => { active = false }
  }, [businessId, verificationStatus])

  if (!business || !session) return null

  const status = business.verification_status
  const meta = VERIFICATION_STATUS_META[status] ?? VERIFICATION_STATUS_META.unverified
  const StatusIcon = meta.icon
  const canSubmit = status === 'unverified' || status === 'rejected'
  const hidden = business.approval_status === 'pending'
  const chosen = VERIFICATION_ROUTES.find(r => r.id === route)
  // A person can check a rejected or undecided result (not while it is still being read).
  const canAskPerson = status !== 'verified' && !!latest && latest.decision !== 'approved' && !latest.human_review_requested_at && !submitting
  const personChecking = !!latest?.human_review_requested_at && !latest.human_review_resolved_at && status !== 'verified'

  async function handleAskPerson() {
    setAsking(true)
    setReviewError(null)
    try {
      await requestHumanVerificationReview(business!.id, reviewNote)
      setReviewNote('')
      const fresh = await fetchMyVerification(business!.id)
      setLatest(fresh)
    } catch (e) {
      setReviewError(e instanceof Error ? e.message : 'We could not send your request. Please try again.')
    } finally {
      setAsking(false)
    }
  }

  async function handleSubmit() {
    if (!file || !chosen || !postcode.trim()) return
    setSubmitting(true)
    setError(null)
    setResultMessage(null)
    try {
      // The check compares the document's postcode with the shop's, so save it first.
      const cleanPostcode = postcode.trim().toUpperCase()
      if (cleanPostcode !== (business!.postcode ?? '')) {
        await updateBusiness(business!.id, { postcode: cleanPostcode })
        updateLocalBusiness({ postcode: cleanPostcode })
      }
      const updated = await submitVerificationDocument(business!.id, session!.user.id, file, chosen.label)
      updateLocalBusiness({ verification_status: updated.verification_status, verification_submitted_at: updated.verification_submitted_at })
      setFile(null)
      if (inputRef.current) inputRef.current.value = ''
      const result = await runVerificationCheck(business!.id, chosen.id)
      setResultMessage(result.message)
      if (result.decision === 'approved') updateLocalBusiness({ verification_status: 'verified', approval_status: 'approved' })
      if (result.decision === 'rejected') updateLocalBusiness({ verification_status: 'rejected' })
      fetchBusinessPrivate(business!.id).then(setDetails).catch(() => {})
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Submission failed')
    } finally {
      setSubmitting(false)
    }
  }

  const statusLine =
    status === 'verified'
      ? details?.verification_document_label ? `Verified from ${details.verification_document_label}` : 'Your business is verified.'
      : status === 'pending'
        ? resultMessage ?? "Thanks. We're checking your document and will let you know."
        : status === 'rejected'
          ? resultMessage ?? (latest?.human_review_resolved_at ? details?.verification_rejection_reason : null) ?? latest?.owner_message ?? details?.verification_rejection_reason ?? 'We could not verify that document. Try another one below.'
          : hidden ? 'Upload one document to put your shop live.' : 'Upload a document to earn the verified badge.'

  return (
    <>
      <SectionCard>
        <div className="flex items-center gap-3 mb-4">
          <span className="h-10 w-10 rounded-full flex items-center justify-center shrink-0" style={{ backgroundColor: meta.bg }}>
            <StatusIcon className="h-5 w-5" style={{ color: meta.color }} />
          </span>
          <div>
            <p className="font-display text-lg font-semibold tracking-tight text-foreground">{meta.label}</p>
            <p className="text-xs text-muted-foreground">{statusLine}</p>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          {hidden
            ? "Your shop is hidden from customers until it's verified. Most shops are checked automatically within a few minutes."
            : 'A verified badge shows customers your shop is a real, checked business.'}
        </p>
      </SectionCard>

      {personChecking && (
        <SectionCard title="A person is checking this">
          <p className="text-sm text-muted-foreground">
            You asked for a person to check your result. A person will look at your document, and the outcome will show on this page. You do not need to do anything else.
          </p>
        </SectionCard>
      )}

      {canAskPerson && (
        <SectionCard title="Ask a person to check this">
          <p className="text-sm text-muted-foreground mb-3">
            Your document was checked automatically. If you think the result is wrong, a person can look at it instead. You can add a short note to help.
          </p>
          <textarea
            className={inputClass + ' min-h-[88px] py-2'}
            placeholder="Optional note, e.g. my shop trades under a different name"
            maxLength={500}
            value={reviewNote}
            onChange={(e) => setReviewNote(e.target.value)}
          />
          {reviewError && <p className="text-sm text-destructive mt-2">{reviewError}</p>}
          <button data-press-feedback
            onClick={handleAskPerson}
            disabled={asking}
            className="mt-3 rounded-full border-2 border-primary text-primary-hover font-semibold px-6 h-12 disabled:opacity-50"
          >
            {asking ? 'Sending…' : 'Ask a person to check this'}
          </button>
        </SectionCard>
      )}

      {canSubmit && (
        <SectionCard title="Prove your business is real">
          <p className="text-sm font-semibold text-foreground mb-2">Which describes your business?</p>
          <div className="grid gap-2 mb-4">
            {VERIFICATION_ROUTES.map(r => (
              <button data-press-feedback
                key={r.id}
                type="button"
                onClick={() => setRoute(r.id)}
                className={'text-left rounded-2xl border-2 px-4 py-3 transition-colors ' + (route === r.id ? 'border-primary bg-primary/10' : 'border-border')}
              >
                <span className="block text-sm font-semibold text-foreground">{r.title}</span>
                <span className="block text-xs text-muted-foreground mt-0.5">{r.hint}</span>
              </button>
            ))}
          </div>
          {chosen && (
            <>
              <Field label="Your shop's postcode">
                <input className={inputClass} placeholder="e.g. M4 1HN" value={postcode} onChange={(e) => setPostcode(e.target.value)} autoComplete="postal-code" />
              </Field>
              <p className="text-xs text-muted-foreground mb-3">
                PNG, JPEG, WEBP or PDF, up to 10MB. Make sure all four corners and the text are clear. Business documents only, never a passport or driving licence.
                It's stored privately, read automatically by AI to check it, and deleted 90 days after a decision.
              </p>
              <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp,application/pdf" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              <button data-press-feedback
                onClick={() => inputRef.current?.click()}
                className="flex items-center gap-2 rounded-full border border-border px-4 h-11 text-sm font-semibold text-foreground mb-4"
              >
                <FileCheck className="h-4 w-4" /> {file ? file.name : 'Choose file'}
              </button>
              {error && <p className="text-sm text-destructive mb-3">{error}</p>}
              <button data-press-feedback
                onClick={handleSubmit}
                disabled={submitting || !file || !postcode.trim()}
                className="rounded-full bg-primary hover:bg-primary-hover transition-colors text-primary-foreground font-semibold px-6 h-12 disabled:opacity-50"
              >
                {submitting ? 'Checking your document…' : 'Check my document'}
              </button>
            </>
          )}
        </SectionCard>
      )}
    </>
  )
}

function PermissionToggle({
  icon: Icon,
  label,
  active,
  onToggle,
}: {
  icon: React.ComponentType<{ className?: string }>
  label: string
  active: boolean
  onToggle: () => void
}) {
  return (
    <button data-press-feedback
      onClick={onToggle}
      className={
        'flex items-center gap-2 rounded-full border-2 px-3.5 h-9 text-sm font-semibold transition-colors duration-150 ease-out ' +
        (active ? 'border-primary bg-primary/10 text-primary-hover' : 'border-border text-muted-foreground')
      }
    >
      <Icon className="h-3.5 w-3.5" /> {label}
    </button>
  )
}

function InviteStaffForm({ businessId, onInvited }: { businessId: string; onInvited: (s: StaffMember) => void }) {
  const [form, setForm] = React.useState({ name: '', email: '', password: '' })
  const [perms, setPerms] = React.useState({ can_scan_stamps: true, can_redeem_rewards: true, can_respond_reviews: false })
  const [submitting, setSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  async function handleInvite() {
    if (!form.name.trim() || !form.email.trim() || form.password.length < 8) {
      setError('Name, email, and a password of at least 8 characters are required.')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      const staff = await inviteStaffMember(businessId, { ...form, ...perms })
      onInvited(staff)
      setForm({ name: '', email: '', password: '' })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add staff member')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <SectionCard title="Invite staff">
      <p className="text-sm text-muted-foreground mb-4">
        You set their initial password. They can sign in immediately with the same login screen as owners, no
        confirmation email needed. Re-inviting a revoked email reuses the same account.
      </p>
      <div className="grid sm:grid-cols-3 gap-4">
        <Field label="Name">
          <input className={inputClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field label="Email">
          <input
            type="email"
            className={inputClass}
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
        </Field>
        <Field label="Initial password">
          <input
            type="text"
            className={inputClass}
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            placeholder="min. 8 characters"
          />
        </Field>
      </div>
      <p className="text-sm font-semibold text-foreground mb-2">Permissions</p>
      <div className="flex flex-wrap gap-2 mb-5">
        <PermissionToggle
          icon={ScanLine}
          label="Record purchases"
          active={perms.can_scan_stamps}
          onToggle={() => setPerms({ ...perms, can_scan_stamps: !perms.can_scan_stamps })}
        />
        <PermissionToggle
          icon={Gift}
          label="Redeem rewards"
          active={perms.can_redeem_rewards}
          onToggle={() => setPerms({ ...perms, can_redeem_rewards: !perms.can_redeem_rewards })}
        />
        <PermissionToggle
          icon={MessageSquare}
          label="Respond to reviews"
          active={perms.can_respond_reviews}
          onToggle={() => setPerms({ ...perms, can_respond_reviews: !perms.can_respond_reviews })}
        />
      </div>
      {error && <p className="text-sm text-destructive mb-3">{error}</p>}
      <button data-press-feedback
        onClick={handleInvite}
        disabled={submitting}
        className="flex items-center gap-2 rounded-full bg-primary hover:bg-primary-hover transition-colors text-primary-foreground font-semibold px-6 h-12 disabled:opacity-50"
      >
        <UserPlus className="h-4 w-4" /> {submitting ? 'Adding…' : 'Add staff member'}
      </button>
    </SectionCard>
  )
}

function StaffRow({ staff, onChange }: { staff: StaffMember; onChange: (s: StaffMember) => void }) {
  const [busy, setBusy] = React.useState(false)

  async function toggleStatus() {
    setBusy(true)
    try {
      const next = staff.status === 'revoked' ? 'active' : 'revoked'
      onChange(await setStaffStatus(staff.id, next))
    } finally {
      setBusy(false)
    }
  }

  async function togglePermission(key: 'can_scan_stamps' | 'can_redeem_rewards' | 'can_respond_reviews') {
    onChange(await updateStaffPermissions(staff.id, { [key]: !staff[key] }))
  }

  const revoked = staff.status === 'revoked'

  return (
    <div className="rounded-xl border border-border bg-background px-4 py-3">
      <div className="flex items-center justify-between gap-4 flex-wrap mb-2">
        <div>
          <p className="font-semibold text-foreground">
            {staff.name} {revoked && <span className="text-xs font-semibold text-destructive ml-1">Revoked</span>}
          </p>
          <p className="text-xs text-muted-foreground">{staff.invited_email}</p>
        </div>
        <button data-press-feedback
          onClick={toggleStatus}
          disabled={busy}
          className={
            'rounded-full px-4 h-9 text-sm font-bold disabled:opacity-50 ' +
            (revoked ? 'bg-fun-green text-success-foreground' : 'border border-destructive/30 text-destructive')
          }
        >
          {revoked ? 'Reactivate' : 'Revoke access'}
        </button>
      </div>
      {!revoked && (
        <div className="flex flex-wrap gap-2">
          <PermissionToggle
            icon={ScanLine}
            label="Record purchases"
            active={staff.can_scan_stamps}
            onToggle={() => togglePermission('can_scan_stamps')}
          />
          <PermissionToggle
            icon={Gift}
            label="Redeem rewards"
            active={staff.can_redeem_rewards}
            onToggle={() => togglePermission('can_redeem_rewards')}
          />
          <PermissionToggle
            icon={MessageSquare}
            label="Respond to reviews"
            active={staff.can_respond_reviews}
            onToggle={() => togglePermission('can_respond_reviews')}
          />
        </div>
      )}
    </div>
  )
}

function StaffTab() {
  const { business } = useOwner()
  const [staff, setStaff] = React.useState<StaffMember[]>([])
  const [loadingStaff, setLoadingStaff] = React.useState(true)
  const [staffError, setStaffError] = React.useState(false)

  React.useEffect(() => {
    if (!business) return
    fetchStaffMembers(business.id).then(setStaff).catch(() => setStaffError(true)).finally(() => setLoadingStaff(false))
  }, [business?.id])

  if (!business) return null

  return (
    <>
      <InviteStaffForm businessId={business.id} onInvited={(s) => setStaff([s, ...staff.filter((x) => x.id !== s.id)])} />

      <SectionCard title="Staff">
        {loadingStaff ? (
          <div role="status" aria-label="Loading staff" className="space-y-3"><span className="sr-only">Loading staff</span><SkeletonBlock className="h-20" /><SkeletonBlock className="h-20" /></div>
        ) : staffError ? (
          <p role="alert" className="text-sm text-destructive">We couldn’t load your staff list. Refresh the page to try again.</p>
        ) : staff.length === 0 ? (
          <p className="text-sm text-muted-foreground">No staff added yet.</p>
        ) : (
          <div className="flex flex-col gap-3">
            {staff.map((s) => (
              <StaffRow key={s.id} staff={s} onChange={(updated) => setStaff((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))} />
            ))}
          </div>
        )}
      </SectionCard>
    </>
  )
}

function HelpTab() {
  const { business } = useOwner()

  return (
    <>
      <SectionCard title="Whirl"><WhirlSwitch /></SectionCard>
      <SectionCard title="Help & support">
        <p className="text-sm text-muted-foreground">Send a message straight to the Loyalty Loop team. You can choose a priority and follow replies from the same place.</p>
        <Link to="/owner/support" className="mt-4 inline-flex items-center gap-2 rounded-full bg-primary hover:bg-primary-hover transition-colors px-5 py-3 text-sm font-semibold text-primary-foreground">
          <MessageSquare className="h-4 w-4" /> Contact support
        </Link>
      </SectionCard>
      <SectionCard title="Quick answers">
        <div className="grid gap-3 text-sm text-muted-foreground">
          <p><strong className="text-foreground">Record a visit:</strong> open Scan from the owner menu, scan the customer QR code or enter their code, then add their stamp.</p>
          <p><strong className="text-foreground">Update your card:</strong> use Loyalty & rewards to change your rewards and how many stamps unlock them.</p>
          <p><strong className="text-foreground">Your shop:</strong> {business?.is_active ? 'Your shop is live for customers.' : 'Your shop is currently deactivated and hidden from customers.'}</p>
        </div>
      </SectionCard>
    </>
  )
}

function DangerTab() {
  const { business, businesses, updateLocalBusiness, refetch } = useOwner()
  const { signOut } = useAuth()
  const navigate = useNavigate()
  const [busy, setBusy] = React.useState(false)
  const [deleteName, setDeleteName] = React.useState('')
  const [error, setError] = React.useState<string | null>(null)
  const [activationSuccess, setActivationSuccess] = React.useState<string | null>(null)
  const [confirmingDelete, setConfirmingDelete] = React.useState(false)
  const [newOwnerEmail, setNewOwnerEmail] = React.useState('')
  const [transferring, setTransferring] = React.useState(false)
  const [deletingAccount, setDeletingAccount] = React.useState(false)

  if (!business) return null
  const shop = business

  async function setActive(isActive: boolean) {
    if (busy) return
    setError(null); setActivationSuccess(null)
    if (!window.confirm(isActive ? 'Reactivate your shop and make it visible to customers again?' : 'Deactivate your shop? It will be hidden from customers. Your data will be kept.')) return
    setBusy(true)
    try {
      const { data, error: rpcError } = await supabase.rpc(
        isActive ? 'reactivate_my_business' : 'deactivate_my_business',
        { _business_id: shop.id },
      )
      if (rpcError) throw new Error(rpcError.message)
      const updated = Array.isArray(data) ? data[0] : data
      if (!updated || updated.id !== shop.id || updated.is_active !== isActive) throw new Error('Could not confirm the shop activation change. Refresh and try again.')
      updateLocalBusiness(updated)
      setActivationSuccess(isActive ? 'Your shop is active again.' : 'Your shop has been deactivated.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update your shop.')
    } finally { setBusy(false) }
  }

  async function deleteShop() {
    if (deleteName.trim() !== shop.name) return
    setBusy(true); setError(null)
    try {
      await deleteOwnedBusiness(shop.id, deleteName)
      await refetch()
      void navigate('/owner')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete your shop.')
    } finally { setBusy(false) }
  }

  async function transferShop() {
    if (!newOwnerEmail.trim()) return
    setTransferring(true); setError(null)
    try {
      await transferOwnedBusinessOwnership(shop.id, newOwnerEmail)
      await refetch()
      void navigate('/owner/settings?tab=danger', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not transfer this shop.')
    } finally { setTransferring(false) }
  }

  async function deleteAccount() {
    setDeletingAccount(true); setError(null)
    try {
      const status = await canDeleteCurrentAccount()
      if (!status.can_delete) throw new Error(status.reason ?? 'Resolve your shops first.')
      if (!window.confirm('Delete your account and personal data? This cannot be undone.')) return
      await requestAccountDeletion()
      await signOut()
      void navigate('/', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete your account.')
    } finally { setDeletingAccount(false) }
  }

  return (
    <div className="space-y-5">
      <section className="rounded-3xl bg-amber/30 p-6 sm:p-7">
        <h3 className="font-display text-lg font-semibold tracking-tight text-foreground">{business.is_active ? 'Deactivate shop' : 'Reactivate shop'}</h3>
        <p className="mt-2 text-sm text-foreground/75">{business.is_active ? 'Deactivation hides your shop and stops new customer joins. Your data stays safely in place, and you can reactivate it at any time.' : 'Reactivating makes your shop available to customers again.'}</p>
        <button data-press-feedback onClick={() => setActive(!business.is_active)} disabled={busy} className="mt-4 rounded-full bg-card px-5 py-2.5 text-sm font-semibold text-foreground ring-1 ring-foreground/15 transition-colors hover:bg-secondary disabled:opacity-50">
          {busy ? 'Saving…' : business.is_active ? 'Deactivate shop' : 'Reactivate shop'}
        </button>
        {error && <p role="alert" className="mt-3 text-sm font-medium text-destructive">{error}</p>}
        {activationSuccess && <p role="status" className="mt-3 text-sm text-foreground">{activationSuccess}</p>}
      </section>

      <section className="rounded-3xl bg-destructive/8 p-6 ring-1 ring-destructive/20 sm:p-7">
        <h3 className="font-display text-lg font-semibold tracking-tight text-destructive">Delete shop permanently</h3>
        <p className="mt-2 text-sm text-foreground/75">This permanently removes the shop, its members’ loyalty activity, rewards, reviews and related shop data. This cannot be undone.</p>
        {!confirmingDelete ? (
          <button data-press-feedback onClick={() => setConfirmingDelete(true)} className="mt-4 rounded-full border border-destructive/30 px-4 py-2 text-sm font-semibold text-destructive transition-colors hover:bg-destructive/10">Delete shop…</button>
        ) : (
          <div className="mt-4 max-w-md">
            <label className="block text-sm font-semibold text-foreground">Type <span className="font-bold">{business.name}</span> to confirm</label>
            <input value={deleteName} onChange={(e) => setDeleteName(e.target.value)} className="mt-2 h-11 w-full rounded-xl border border-destructive/30 bg-card px-3.5 outline-none focus:border-destructive focus:ring-3 focus:ring-destructive/20" />
            <div className="mt-3 flex gap-2"><button data-press-feedback onClick={deleteShop} disabled={busy || deleteName.trim() !== business.name} className="rounded-full bg-destructive px-5 py-2.5 text-sm font-semibold text-destructive-foreground transition-opacity hover:opacity-90 disabled:opacity-40">{busy ? 'Deleting…' : 'Delete permanently'}</button><button data-press-feedback onClick={() => { setConfirmingDelete(false); setDeleteName('') }} disabled={busy} className="rounded-full px-4 py-2 text-sm font-semibold text-destructive transition-colors hover:bg-destructive/10">Cancel</button></div>
          </div>
        )}
        {error && <p className="mt-3 text-sm font-medium text-destructive">{error}</p>}
      </section>

      <section className="rounded-3xl bg-destructive/8 p-6 ring-1 ring-destructive/20 sm:p-7">
        <h3 className="font-display text-lg font-semibold tracking-tight text-destructive">Transfer shop, then delete account</h3>
        <p className="mt-2 text-sm text-foreground/75">You cannot delete an owner account while it owns a shop. Transfer this shop to an existing Loyalty Loop account, or delete the shop and its customer data above.</p>
        <label className="mt-4 block text-sm font-semibold text-foreground" htmlFor="new-owner-email">New owner’s account email</label>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <input id="new-owner-email" type="email" value={newOwnerEmail} onChange={(event) => setNewOwnerEmail(event.target.value)} placeholder="owner@example.com" className="h-11 flex-1 rounded-xl border border-destructive/30 bg-card px-3.5 outline-none focus:border-destructive focus:ring-3 focus:ring-destructive/20" />
          <button data-press-feedback onClick={transferShop} disabled={transferring || !newOwnerEmail.trim()} className="rounded-full border border-destructive/30 px-4 py-2 text-sm font-semibold text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-40">{transferring ? 'Transferring…' : 'Transfer shop'}</button>
        </div>
      </section>

      {businesses.length === 0 && <section className="rounded-3xl bg-destructive/8 p-6 ring-1 ring-destructive/20 sm:p-7">
        <h3 className="font-display text-lg font-semibold tracking-tight text-destructive">Delete account permanently</h3>
        <p className="mt-2 text-sm text-foreground/75">All shops have been resolved. This permanently deletes your login and personal account data.</p>
        <button data-press-feedback onClick={deleteAccount} disabled={deletingAccount} className="mt-4 rounded-full bg-destructive px-5 py-2.5 text-sm font-semibold text-destructive-foreground transition-opacity hover:opacity-90 disabled:opacity-40">{deletingAccount ? 'Deleting account…' : 'Delete account permanently'}</button>
      </section>}
    </div>
  )
}

export function OwnerSettings() {
  const { session, loading, signOut } = useAuth()
  const { business, businesses, loading: ownerLoading } = useOwner()
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedTab = searchParams.get('tab')
  const initialTab = TABS.some(({ key }) => key === requestedTab) ? (requestedTab as TabKey) : 'profile'
  const [tab, setTab] = React.useState<TabKey>(initialTab)

  function selectTab(nextTab: TabKey) {
    setTab(nextTab)
    setSearchParams({ tab: nextTab }, { replace: true })
  }

  if (loading) return <BarePageSkeleton />
  if (!session) return <Navigate to="/login" replace />
  if (ownerLoading || !business) {
    return (
      <OwnerLayout>
        <SkeletonBlock className="h-9 w-52 mb-2" />
        <SkeletonBlock className="h-5 w-40 mb-6" />
        <div className="flex gap-1.5 mb-7">
          {Array.from({ length: 6 }).map((_, i) => <SkeletonBlock key={i} className="h-8 w-24" />)}
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="rounded-2xl bg-card p-5 ring-1 ring-foreground/8">
              <SkeletonBlock className="h-5 w-2/3" />
              <SkeletonBlock className="mt-3 h-4 w-full" />
              <SkeletonBlock className="mt-2 h-4 w-4/5" />
            </div>
          ))}
        </div>
      </OwnerLayout>
    )
  }

  return (
    <OwnerLayout>
      <h1 className="text-3xl font-display font-bold tracking-tight text-foreground mb-6 sm:text-4xl">Shop settings</h1>

      <div role="tablist" aria-label="Settings sections" className="-mx-1 mb-7 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
        {TABS.map(({ key, label, icon: Icon }) => (
          <button data-press-feedback
            key={key}
            onClick={() => selectTab(key)}
            role="tab"
            aria-selected={tab === key}
            className={
              'flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-semibold transition-colors duration-200 ease-out ' +
              (tab === key
                ? key === 'danger' ? 'bg-destructive/12 text-destructive' : 'bg-peach text-peach-ink'
                : 'bg-card text-muted-foreground ring-1 ring-foreground/8 hover:text-foreground')
            }
          >
            <Icon className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>

      {ownerLoading ? null : !business ? (
        <section className="rounded-3xl bg-destructive/8 p-6 ring-1 ring-destructive/20 sm:p-7">
          <h2 className="font-display text-xl font-semibold tracking-tight text-destructive">Delete account</h2>
          <p className="mt-2 text-sm text-foreground/75">You have no shops assigned to this account. Deleting it permanently removes your login and personal data.</p>
          <button data-press-feedback onClick={async () => {
            const status = await canDeleteCurrentAccount()
            if (!status.can_delete) return window.alert(status.reason ?? 'Resolve ownership first.')
            if (!window.confirm('Delete your account and personal data? This cannot be undone.')) return
            await requestAccountDeletion(); await signOut()
          }} disabled={businesses.length > 0} className="mt-4 rounded-full bg-destructive px-5 py-2.5 text-sm font-semibold text-destructive-foreground transition-opacity hover:opacity-90 disabled:opacity-40">Delete account permanently</button>
        </section>
      ) : (
        <>
          {tab === 'profile' && <ProfileTab />}
          {tab === 'loyalty' && <LoyaltyTab />}
          {tab === 'winback' && <WinbackTab />}
          {tab === 'verification' && <VerificationTab />}
          {tab === 'staff' && <StaffTab />}
          {tab === 'help' && <HelpTab />}
          {tab === 'danger' && <DangerTab />}
        </>
      )}
    </OwnerLayout>
  )
}
