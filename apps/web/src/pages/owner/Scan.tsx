import * as React from 'react'
import { rewardWords } from '@/lib/shop-types'
import { pointsBalanceSentence, recordsSpend, standingFromSnapshot, type SnapshotStanding } from '@loyalty-loop/loyalty'
import { Navigate } from 'react-router-dom'
import { BrowserQRCodeReader } from '@zxing/browser'
import { Camera, CameraOff, Check, Gift } from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import { parseRewardQr } from '@/lib/reward-qr'
import { parseWinbackQr } from '@/lib/winback-qr'
import { OwnerLayout } from '@/components/owner-layout'
import { BarePageSkeleton } from '@/components/page-skeleton'
import { useOwner } from '@/lib/owner-context'
import {
  awardProgress,
  fetchBirthdayResult,
  sendVisitThankYou,
  sendUserPush,
  updateWalletPass,
  findRewardByCode,
  findRewardByToken,
  lookupUserByStampCode,
  fetchScannedMemberDetails,
  redeemReward,
  redeemWinbackCoupon,
  fetchSpendSummary,
  redeemPointsForCash,
  cashRedeemErrorMessage,
  recordManualSpend,
  undoManualSpend,
  fetchMyRecentSpend,
  spendErrorMessage,
  formatPounds,
  type RewardLookup,
  type ScannedMemberDetails,
  type SpendSummary,
  type RecentSpend,
} from '@/lib/businesses'
import { isPosConnected, recordPosScan, cancelPosScan, checkTillNow, fetchPosScanStatus } from '@/lib/pos'
import { PosReview } from '@/components/pos-review'
import { handleTask } from '@/lib/async'

type ScanMode = 'award' | 'redeem'

function CameraScanner({ onResult, active, scanCycle = 0 }: { onResult: (value: string) => void; active: boolean; scanCycle?: number }) {
  const videoRef = React.useRef<HTMLVideoElement>(null)
  const resultRef = React.useRef(onResult)
  const foundRef = React.useRef(false)
  const [error, setError] = React.useState<string | null>(null)
  const [running, setRunning] = React.useState(false)

  React.useEffect(() => { resultRef.current = onResult }, [onResult])
  React.useEffect(() => { foundRef.current = false }, [scanCycle])

  React.useEffect(() => {
    if (!active || !videoRef.current) return
    let cancelled = false
    let controls: { stop: () => void } | undefined
    const reader = new BrowserQRCodeReader()
    setError(null)
    setRunning(false)

    async function start() {
      try {
        controls = await reader.decodeFromConstraints(
          { audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } },
          videoRef.current!,
          (result) => {
            if (!result || foundRef.current || cancelled) return
            // Keep the camera warm after a match. Awarding re-arms it for the
            // next person without asking the device to start the camera again.
            foundRef.current = true
            resultRef.current(result.getText())
          },
        )
        if (cancelled) {
          controls.stop()
          return
        }
        setRunning(true)
      } catch {
        if (!cancelled) setError('Camera access was blocked or unavailable. Check your browser permission, then use the manual code below if needed.')
      }
    }
    void start()

    return () => {
      cancelled = true
      controls?.stop()
      setRunning(false)
    }
  }, [active])

  if (!active) return null

  return (
    <div className="relative mb-4 w-full overflow-hidden rounded-2xl bg-black aspect-[4/3]">
      <video ref={videoRef} muted playsInline className="w-full h-full object-cover" />
      {!running && !error && (
        <div className="absolute inset-0 flex items-center justify-center text-white text-sm bg-black/40">
          Starting camera…
        </div>
      )}
      {error && (
        <div className="absolute inset-0 flex items-center justify-center text-white text-sm bg-black/70 p-4 text-center">
          {error}
        </div>
      )}
    </div>
  )
}

function StampPanel({ businessId, unit }: { businessId: string; unit: string }) {
  const [cameraOn, setCameraOn] = React.useState(true)
  const [scanCycle, setScanCycle] = React.useState(0)
  const [code, setCode] = React.useState('')
  const [match, setMatch] = React.useState<ScannedMemberDetails | null>(null)
  const [matchedUserId, setMatchedUserId] = React.useState<string | null>(null)
  const [amount, setAmount] = React.useState(1)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [success, setSuccess] = React.useState<string | null>(null)

  function reset() {
    setCode('')
    setMatch(null)
    setMatchedUserId(null)
    setError(null)
  }

  async function handleLookup() {
    if (!code.trim()) return
    setCameraOn(false)
    setBusy(true)
    setError(null)
    setSuccess(null)
    try {
      const result = await lookupUserByStampCode(code)
      if (!result) {
        setError('No customer found with that code.')
        setMatch(null)
        setMatchedUserId(null)
        return
      }
      const details = await fetchScannedMemberDetails(businessId, result.id)
      if (!details) {
        setError('This customer has not joined this shop yet.')
        setMatch(null)
        setMatchedUserId(null)
        return
      }
      setMatch(details)
      setMatchedUserId(result.id)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Lookup failed')
    } finally {
      setBusy(false)
    }
  }

  async function handleQrResult(value: string) {
    const m = value.match(/^loyaltyloop:customer:(.+)$/)
    if (!m) {
      setError(parseWinbackQr(value)
        ? 'That is a win-back coupon. Switch to "Redeem reward" to use it.'
        : 'That QR code is not a Loyalty Loop customer card.')
      setScanCycle((cycle) => cycle + 1)
      return
    }
    setError(null)
    setSuccess(null)
    setBusy(true)
    try {
      const details = await fetchScannedMemberDetails(businessId, m[1])
      if (!details) {
        setMatchedUserId(null)
        setError('This customer has not joined this shop yet.')
        setScanCycle((cycle) => cycle + 1)
        return
      }
      setMatch(details)
      setMatchedUserId(m[1])
      // Stop the preview once a customer has been identified so the award
      // controls and their details stay clearly visible. It reopens after a
      // successful award for the next person in the queue.
      setCameraOn(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load customer details')
      setScanCycle((cycle) => cycle + 1)
    }
    finally { setBusy(false) }
  }

  async function handleAward() {
    if (!matchedUserId) return
    setBusy(true)
    setError(null)
    try {
      const clientRef = await awardProgress(businessId, matchedUserId, amount)
      void sendVisitThankYou(businessId, matchedUserId, amount)
      void sendUserPush(businessId, matchedUserId)
      void updateWalletPass(businessId, matchedUserId)
      const awarded = `Awarded ${amount} ${unit}${amount === 1 ? '' : 's'}.`
      setSuccess(awarded)
      const name = match?.first_name || 'the customer'
      void fetchBirthdayResult({ clientRef }).then(({ bonus, item }) => {
        if (item) setSuccess((current) => current === awarded ? `🎂 Happy birthday, ${name}! ${item} waiting. ${awarded}` : current)
        else if (bonus > 0) setSuccess((current) => current === awarded ? `🎂 Happy birthday, ${name}! Their birthday month added ${bonus} bonus ${unit}${bonus === 1 ? '' : 's'}. ${awarded}` : current)
      })
      reset()
      setScanCycle((cycle) => cycle + 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not award. Is this customer a member of your shop?')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="relative flex flex-col gap-4">
      <div className="flex items-center justify-center">
        <button data-press-feedback
          onClick={() => setCameraOn((c) => !c)}
          className="flex items-center gap-2 rounded-full px-4 h-10 font-semibold text-sm text-foreground ring-1 ring-foreground/15 transition-colors hover:bg-secondary"
        >
          {cameraOn ? <CameraOff className="h-4 w-4" /> : <Camera className="h-4 w-4" />}
          {cameraOn ? 'Camera ready' : 'Start camera'}
        </button>
      </div>

      <CameraScanner active={cameraOn} onResult={handleQrResult} scanCycle={scanCycle} />

      <div className="flex items-center gap-2">
        <div className="flex-1 h-px bg-border" />
        <span className="text-sm text-muted-foreground">or type the manual code</span>
        <div className="flex-1 h-px bg-border" />
      </div>

      <div className="flex items-center gap-2">
        <input
          className="h-12 min-w-0 flex-1 rounded-xl border border-input bg-background px-4 font-mono font-bold tracking-widest outline-none placeholder:font-sans placeholder:font-normal placeholder:tracking-normal focus:border-primary focus:ring-3 focus:ring-primary/20"
          placeholder="Customer's manual code"
          aria-label="Customer's manual code"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\s+/g, '').toUpperCase())}
          onKeyDown={(e) => e.key === 'Enter' && handleLookup()}
        />
        <button data-press-feedback
          onClick={handleLookup}
          disabled={busy || !code.trim()}
          className="h-12 shrink-0 rounded-full bg-foreground text-background font-semibold px-5 transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          Find
        </button>
      </div>

      {match && (
        <aside className="rounded-2xl bg-sage px-5 py-5 text-sage-ink lg:ml-auto lg:w-[19rem]">
          <p className="text-sm text-sage-ink/75">Member information</p>
          <p className="mt-1 font-display text-lg font-semibold tracking-tight">
            {match.first_name || match.last_name ? `${match.first_name ?? ''} ${match.last_name ?? ''}`.trim() : 'Customer found'}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-x-5 gap-y-2 text-sm text-foreground/70">
            <span>Email: {match.email ?? 'Not available'}</span><span>Joined: {new Date(match.joined_at).toLocaleDateString()}</span>
            <span>Last visit: {match.last_activity_at ? new Date(match.last_activity_at).toLocaleDateString() : 'Not yet'}</span><span>{match.stamp_count} stamps · {match.points_balance} points · {match.visit_count} visits</span>
          </div>
        </aside>
      )}

      {matchedUserId && (
        <>
          <div>
            <p className="text-sm font-semibold text-foreground mb-1.5">Amount to award</p>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={50}
                className="h-12 w-24 rounded-xl border border-input bg-background px-4 font-bold tabular-nums outline-none focus:border-primary focus:ring-3 focus:ring-primary/20"
                value={amount}
                onChange={(e) => setAmount(Math.max(1, Math.min(50, Number(e.target.value))))}
              />
              <span className="text-sm text-muted-foreground">{unit}{amount === 1 ? '' : 's'}</span>
            </div>
          </div>
          <button data-press-feedback
            onClick={handleAward}
            disabled={busy}
            className="h-12 rounded-full bg-primary hover:bg-primary-hover transition-colors text-primary-foreground font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Check className="h-4 w-4" /> {busy ? 'Awarding…' : `Award ${amount} ${unit}${amount === 1 ? '' : 's'}`}
          </button>
          <button data-press-feedback onClick={reset} className="text-sm font-semibold text-muted-foreground self-center">
            Cancel
          </button>
        </>
      )}

      {error && <p className="text-sm text-destructive text-center">{error}</p>}
      {success && <p className="text-sm text-fun-green font-semibold text-center">{success}</p>}
    </div>
  )
}


/** Records a purchase in £ for the scanned customer (ARCH_PLAN.md §4.10–4.11).
 * The server enforces the shop's cap, the linked-card payment question and
 * the daily limits; clientRef makes a retry after a dropped connection safe. */
function SpendPanel({ businessId, staffUserId, isOwner }: { businessId: string; staffUserId: string; isOwner: boolean }) {
  const [cameraOn, setCameraOn] = React.useState(true)
  const [scanCycle, setScanCycle] = React.useState(0)
  const [code, setCode] = React.useState('')
  const [match, setMatch] = React.useState<ScannedMemberDetails | null>(null)
  const [matchedUserId, setMatchedUserId] = React.useState<string | null>(null)
  const [summary, setSummary] = React.useState<SpendSummary | null>(null)
  const summaryStanding = standingFromSnapshot(summary, formatPounds)
  const [amount, setAmount] = React.useState('')
  const [askPayment, setAskPayment] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [success, setSuccess] = React.useState<string | null>(null)
  const [recent, setRecent] = React.useState<RecentSpend[]>([])
  const [now, setNow] = React.useState(Date.now())
  const clientRef = React.useRef<string | null>(null)
  // When the shop's till is linked, the amount arrives from the till and staff
  // only scan. Manual entry stays available (cash sales, till outages).
  const [tillLinked, setTillLinked] = React.useState(false)
  const [manualOverride, setManualOverride] = React.useState(false)
  // Only one customer waits to pay at a time. `waiting` is that customer (or, when
  // `busy`, the one ahead of whoever was just scanned); `paid` is the confirmation.
  const [waiting, setWaiting] = React.useState<{ scanId: string; customerId: string; name: string; busy: boolean } | null>(null)
  const [paid, setPaid] = React.useState<{ name: string; amountPence: number } | null>(null)
  const [waitedLong, setWaitedLong] = React.useState(false)
  // Custom programmes with a cash value: how many steps (e.g. 3 points = £1) to take off.
  const [cashSteps, setCashSteps] = React.useState(1)
  const cashRef = React.useRef<string | null>(null)

  React.useEffect(() => {
    isPosConnected(businessId).then(setTillLinked).catch(() => setTillLinked(false))
  }, [businessId])

  // While a customer waits, ask the till for the sale every few seconds and
  // confirm on screen the moment it is credited.
  React.useEffect(() => {
    if (!waiting) return
    const current = waiting
    let stopped = false
    let timer: number | undefined
    const started = Date.now()
    const tick = async () => {
      await checkTillNow(businessId).catch(() => undefined)
      try {
        const status = await fetchPosScanStatus(current.scanId)
        if (stopped) return
        if (status.status === 'matched') {
          setPaid({ name: current.name, amountPence: status.amountPence ?? 0 })
          setWaiting(null)
          void sendUserPush(businessId, current.customerId)
          void updateWalletPass(businessId, current.customerId)
          return
        }
        if (status.status !== 'pending') {
          setWaiting(null)
          setError('That scan timed out. Please scan the customer again.')
          setCameraOn(true)
          setScanCycle((cycle) => cycle + 1)
          return
        }
        if (Date.now() - started > 120000) setWaitedLong(true)
      } catch {
        // Keep trying; a dropped connection must not lose the wait.
      }
      if (!stopped) timer = window.setTimeout(() => void tick(), Date.now() - started < 120000 ? 4000 : 15000)
    }
    timer = window.setTimeout(() => void tick(), 2500)
    return () => {
      stopped = true
      if (timer) window.clearTimeout(timer)
    }
  }, [waiting?.scanId, businessId])

  const loadRecent = React.useCallback(async () => {
    try {
      setRecent(await fetchMyRecentSpend(businessId, staffUserId))
    } catch {
      setRecent([])
    }
  }, [businessId, staffUserId])
  React.useEffect(() => { void loadRecent() }, [loadRecent])
  React.useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15000)
    return () => window.clearInterval(timer)
  }, [])

  const cleaned = amount.replace(/[£,\s]/g, '')
  const amountPence = /^\d+(\.\d{1,2})?$/.test(cleaned) ? Math.round(Number(cleaned) * 100) : 0
  const cap = summary?.manualMaxPence ?? 20000

  function reset() {
    setCode('')
    setMatch(null)
    setMatchedUserId(null)
    setSummary(null)
    setAmount('')
    setAskPayment(false)
    setError(null)
    setManualOverride(false)
    setWaiting(null)
    setPaid(null)
    setWaitedLong(false)
    setCashSteps(1)
    clientRef.current = null
    cashRef.current = null
  }

  async function handleCashOff() {
    const cash = summaryStanding?.kind === 'points' ? summaryStanding.cash : null
    if (!matchedUserId || !cash || summaryStanding?.kind !== 'points') return
    const maxSteps = Math.floor(cash.availablePoints / cash.points)
    const steps = Math.min(Math.max(1, cashSteps), maxSteps)
    const points = steps * cash.points
    const units = summaryStanding.units ?? { one: 'point', many: 'points' }
    const name = match?.first_name || 'this customer'
    if (!window.confirm(`Use ${points} ${points === 1 ? units.one : units.many} for ${formatPounds(steps * cash.pence)} off ${name}'s bill?`)) return
    cashRef.current = cashRef.current ?? crypto.randomUUID()
    setBusy(true)
    setError(null)
    try {
      const r = await redeemPointsForCash(businessId, matchedUserId, points, cashRef.current)
      cashRef.current = null
      setSuccess(`Take ${formatPounds(r.discountPence)} off the bill. ${name} has ${r.pointsBalance} ${r.pointsBalance === 1 ? units.one : units.many} left.`)
      setCashSteps(1)
      void sendUserPush(businessId, matchedUserId)
      void updateWalletPass(businessId, matchedUserId)
      setSummary(await fetchSpendSummary(businessId, matchedUserId))
    } catch (e) {
      const raw = (e as { message?: string } | null)?.message ?? ''
      if (/not_enough_points|above_visit_limit|points_not_a_whole_step|not_allowed|shop_has_no_cash_value|invalid_/.test(raw)) cashRef.current = null
      setError(cashRedeemErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function finishTillScan() {
    reset()
    setCameraOn(true)
    setScanCycle((cycle) => cycle + 1)
  }

  async function switchToManual() {
    // The scan was only meant for a till sale; withdraw it so it cannot attach
    // itself to someone else's card payment.
    const target = waiting && !waiting.busy ? waiting.customerId : matchedUserId
    if (target) {
      try {
        await cancelPosScan(businessId, target)
      } catch {
        setError('Could not switch to typing the amount. Please try again.')
        return
      }
    }
    setWaiting(null)
    setManualOverride(true)
  }

  async function cancelWaiting() {
    if (waiting) {
      try {
        await cancelPosScan(businessId, waiting.customerId)
      } catch {
        setError('Could not cancel that scan. Please try again.')
        return
      }
    }
    reset()
    setCameraOn(true)
    setScanCycle((cycle) => cycle + 1)
  }

  async function identify(userId: string) {
    const details = await fetchScannedMemberDetails(businessId, userId)
    if (!details) {
      setMatch(null)
      setMatchedUserId(null)
      setError('This customer has not joined this shop yet.')
      return false
    }
    setMatch(details)
    setMatchedUserId(userId)
    setSummary(await fetchSpendSummary(businessId, userId))
    if (tillLinked) {
      try {
        const scan = await recordPosScan(businessId, userId)
        if (scan.status === 'busy') {
          if (!scan.scanId) {
            setError('Another customer is waiting to pay. Try again in a moment.')
            return false
          }
          // Someone else is still paying: show them, and do not take a second customer.
          setWaiting({ scanId: scan.scanId, customerId: scan.customerId ?? '', name: scan.name ?? 'Another customer', busy: true })
          setMatch(null)
          setMatchedUserId(null)
          setSummary(null)
        } else if (scan.scanId) {
          setWaiting({ scanId: scan.scanId, customerId: userId, name: details.first_name || 'The customer', busy: false })
        }
      } catch {
        // Never block the sale: fall back to typing the amount.
        setManualOverride(true)
        setError('Could not link this scan to your till. You can type the amount instead.')
      }
    }
    return true
  }

  async function handleLookup() {
    if (!code.trim()) return
    setCameraOn(false)
    setBusy(true)
    setError(null)
    setSuccess(null)
    try {
      const result = await lookupUserByStampCode(code)
      if (!result) {
        setError('No customer found with that code.')
        setMatch(null)
        setMatchedUserId(null)
        return
      }
      await identify(result.id)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Lookup failed')
    } finally {
      setBusy(false)
    }
  }

  async function handleQrResult(value: string) {
    const m = value.match(/^loyaltyloop:customer:(.+)$/)
    if (!m) {
      setError(parseWinbackQr(value)
        ? 'That is a win-back coupon. Switch to "Redeem reward" to use it.'
        : 'That QR code is not a Loyalty Loop customer card.')
      setScanCycle((cycle) => cycle + 1)
      return
    }
    setError(null)
    setSuccess(null)
    setBusy(true)
    try {
      if (await identify(m[1])) setCameraOn(false)
      else setScanCycle((cycle) => cycle + 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load customer details')
      setScanCycle((cycle) => cycle + 1)
    } finally {
      setBusy(false)
    }
  }

  async function handleAdd(paymentMethod?: 'cash' | 'unlinked_card') {
    if (!matchedUserId || amountPence < 1) return
    if (amountPence > cap) {
      setError(`Each entry can be at most ${formatPounds(cap)}.`)
      return
    }
    if (summary?.linked && !paymentMethod) {
      setAskPayment(true)
      return
    }
    setAskPayment(false)
    const name = match?.first_name || 'this customer'
    const big = amountPence * 2 >= cap
    if (!window.confirm(big
      ? `${formatPounds(amountPence)} is a large amount for one purchase. Add it for ${name}?`
      : `Add ${formatPounds(amountPence)} for ${name}?`)) return
    clientRef.current = clientRef.current ?? crypto.randomUUID()
    setBusy(true)
    setError(null)
    try {
      const result = await recordManualSpend(businessId, matchedUserId, amountPence, paymentMethod ?? null, clientRef.current)
      clientRef.current = null
      if (result.status === 'recorded') {
        void fetchBirthdayResult({ transactionId: result.transactionId }).then(({ bonus, item }) => {
          if (item) setSuccess((current) => current ? `🎂 Happy birthday, ${name}! ${item} waiting. ${current}` : current)
          else if (bonus > 0) setSuccess((current) => current ? `🎂 Happy birthday, ${name}! Their birthday month added ${bonus} bonus point${bonus === 1 ? '' : 's'}. ${current}` : current)
        })
      }
      const left = Math.max(0, (result.thresholdPence ?? 0) - result.progressPence)
      const resultStanding = standingFromSnapshot(result, formatPounds)
      setSuccess(result.rewardsEarned
        ? `${formatPounds(amountPence)} added. ${name} earned ${result.rewardsEarned === 1 ? 'a reward' : `${result.rewardsEarned} rewards`}!`
        : resultStanding
          ? `${formatPounds(amountPence)} added. ${standingSentence(name, resultStanding)}`
          : `${formatPounds(amountPence)} added. ${name} is ${formatPounds(left)} from ${result.nextRewardTitle ?? 'their next reward'}.`)
      void sendUserPush(businessId, matchedUserId)
      void updateWalletPass(businessId, matchedUserId)
      void loadRecent()
      reset()
      setCameraOn(true)
      setScanCycle((cycle) => cycle + 1)
    } catch (e) {
      const message = spendErrorMessage(e)
      // A server refusal is final, so the next attempt is a new entry. Any other
      // failure (e.g. the connection dropped) keeps clientRef, so retrying can
      // never credit the purchase twice.
      const raw = (e as { message?: string } | null)?.message ?? ''
      if (/business is inactive|amount_out_of_range|not_a_member|shop_not_spend_based|linked_customer_payment_method_required|manual_daily_limit_reached|manual_too_soon|not_allowed|invalid_/.test(raw)) {
        clientRef.current = null
      }
      setError(message)
      if (matchedUserId) void fetchSpendSummary(businessId, matchedUserId).then(setSummary).catch(() => undefined)
    } finally {
      setBusy(false)
    }
  }

  async function handleUndo(entry: RecentSpend) {
    if (!window.confirm(`Undo ${formatPounds(entry.value)}? This takes it back off the customer's progress.`)) return
    try {
      await undoManualSpend(entry.id, 'Undone by staff')
      setSuccess(`${formatPounds(entry.value)} undone.`)
    } catch (e) {
      setError(spendErrorMessage(e))
    }
    void loadRecent()
  }

  return (
    <div className="relative flex flex-col gap-4">
      <div className="flex items-center justify-center">
        <button data-press-feedback
          onClick={() => setCameraOn((c) => !c)}
          className="flex items-center gap-2 rounded-full px-4 h-10 font-semibold text-sm text-foreground ring-1 ring-foreground/15 transition-colors hover:bg-secondary"
        >
          {cameraOn ? <CameraOff className="h-4 w-4" /> : <Camera className="h-4 w-4" />}
          {cameraOn ? 'Camera ready' : 'Start camera'}
        </button>
      </div>

      <CameraScanner active={cameraOn} onResult={handleQrResult} scanCycle={scanCycle} />

      <div className="flex items-center gap-2">
        <div className="flex-1 h-px bg-border" />
        <span className="text-sm text-muted-foreground">or type the manual code</span>
        <div className="flex-1 h-px bg-border" />
      </div>

      <div className="flex items-center gap-2">
        <input
          className="h-12 min-w-0 flex-1 rounded-xl border border-input bg-background px-4 font-mono font-bold tracking-widest outline-none placeholder:font-sans placeholder:font-normal placeholder:tracking-normal focus:border-primary focus:ring-3 focus:ring-primary/20"
          placeholder="Customer's manual code"
          aria-label="Customer's manual code"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\s+/g, '').toUpperCase())}
          onKeyDown={(e) => e.key === 'Enter' && handleLookup()}
        />
        <button data-press-feedback
          onClick={handleLookup}
          disabled={busy || !code.trim()}
          className="h-12 shrink-0 rounded-full bg-foreground text-background font-semibold px-5 transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          Find
        </button>
      </div>

      {match && (
        <aside className="rounded-2xl bg-sage px-5 py-5 text-sage-ink lg:ml-auto lg:w-[19rem]">
          <p className="text-sm text-sage-ink/75">Member information</p>
          <p className="mt-1 font-display text-lg font-semibold tracking-tight">
            {match.first_name || match.last_name ? `${match.first_name ?? ''} ${match.last_name ?? ''}`.trim() : 'Customer found'}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-x-5 gap-y-2 text-sm text-foreground/70">
            <span>Email: {match.email ?? 'Not available'}</span><span>Joined: {new Date(match.joined_at).toLocaleDateString()}</span>
            <span>Last visit: {match.last_activity_at ? new Date(match.last_activity_at).toLocaleDateString() : 'Not yet'}</span>
            {summaryStanding ? (
              <span className="col-span-2">
                {summaryStanding.kind === 'points'
                  ? summaryStanding.label
                  : `${summaryStanding.tierName ?? 'No level yet'}${summaryStanding.label ? ` · ${summaryStanding.label}` : ''}`}
                {summaryStanding.kind === 'tiers' && summaryStanding.perks.length ? <span className="block text-foreground/70">{summaryStanding.perks.join(' · ')}</span> : null}
                {summaryStanding.kind === 'points' && summaryStanding.levelPerks?.length ? <span className="block text-foreground/70">{summaryStanding.levelName}: {summaryStanding.levelPerks.join(' · ')}</span> : null}
              </span>
            ) : (
              <span>
                {summary?.thresholdPence
                  ? `${formatPounds(Math.max(0, summary.progressPence ?? 0))} of ${formatPounds(summary.thresholdPence)} towards ${summary.nextRewardTitle ?? 'the next reward'}`
                  : 'Loading progress…'}
                {summary?.redemptionBlocked ? ' · reward paused' : ''}
              </span>
            )}
          </div>
          {summaryStanding?.kind === 'points' && summaryStanding.cash && summaryStanding.cash.availablePoints >= summaryStanding.cash.points && (() => {
            const cash = summaryStanding.cash
            const maxSteps = Math.floor(cash.availablePoints / cash.points)
            const steps = Math.min(Math.max(1, cashSteps), maxSteps)
            const units = summaryStanding.units ?? { one: 'point', many: 'points' }
            return (
              <div className="mt-4 rounded-xl bg-card p-3">
                <p className="text-sm font-semibold text-foreground">Money off with {units.many}</p>
                <div className="mt-2 flex items-center gap-2">
                  <button data-press-feedback type="button" aria-label="Less" disabled={steps <= 1} onClick={() => setCashSteps(steps - 1)}
                    className="h-9 w-9 rounded-full ring-1 ring-foreground/15 font-bold disabled:opacity-30">−</button>
                  <span className="flex-1 text-center text-sm font-bold text-foreground tabular-nums">
                    {formatPounds(steps * cash.pence)} <span className="font-normal text-foreground/70">for {steps * cash.points} {units.many}</span>
                  </span>
                  <button data-press-feedback type="button" aria-label="More" disabled={steps >= maxSteps} onClick={() => setCashSteps(steps + 1)}
                    className="h-9 w-9 rounded-full ring-1 ring-foreground/15 font-bold disabled:opacity-30">+</button>
                </div>
                <button data-press-feedback type="button" onClick={handleTask(handleCashOff)} disabled={busy}
                  className="mt-2 h-10 w-full rounded-full bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-50">
                  Take {formatPounds(steps * cash.pence)} off
                </button>
              </div>
            )
          })()}
        </aside>
      )}

      {tillLinked && <PosReview businessId={businessId} isOwner={isOwner} />}

      {tillLinked && !manualOverride && (waiting || paid) && (
        <div className="flex flex-col gap-3 rounded-2xl bg-sage p-4 text-sage-ink">
          {paid ? (
            <>
              <p className="font-semibold text-foreground">{formatPounds(paid.amountPence)} added for {paid.name}. ✓</p>
              <button data-press-feedback onClick={handleTask(finishTillScan)}
                className="h-12 rounded-full bg-primary font-semibold text-primary-foreground transition-colors hover:bg-primary-hover">
                Scan next customer
              </button>
            </>
          ) : waiting && (
            <>
              <p className="font-semibold text-foreground">
                {waiting.busy
                  ? `${waiting.name} is still waiting to pay. Finish their payment before scanning someone else.`
                  : `Waiting for ${waiting.name}'s payment…`}
              </p>
              <p className="text-sm text-muted-foreground">
                {waitedLong
                  ? 'Nothing has come through from the till yet. Check the payment went through on the reader.'
                  : 'Take the payment on the SumUp reader. It shows up here in a few seconds.'}
              </p>
              <button data-press-feedback onClick={handleTask(cancelWaiting)}
                className="h-11 rounded-full bg-card font-semibold text-foreground transition-colors hover:bg-card/80">
                {waiting.busy ? `Cancel ${waiting.name}'s scan` : 'Cancel this scan'}
              </button>
              {!waiting.busy && (
                <button data-press-feedback onClick={handleTask(switchToManual)}
                  className="text-sm font-semibold text-muted-foreground self-center">
                  Paid another way (cash)? Type the amount instead
                </button>
              )}
            </>
          )}
        </div>
      )}

      {matchedUserId && (!tillLinked || manualOverride) && (
        <>
          <div>
            <p className="text-sm font-semibold text-foreground mb-1.5">Amount spent</p>
            <div className="flex items-center gap-2">
              <span className="text-lg font-bold text-muted-foreground">£</span>
              <input
                inputMode="decimal"
                className="h-12 w-36 rounded-xl border border-input bg-background px-4 font-bold tabular-nums outline-none focus:border-primary focus:ring-3 focus:ring-primary/20"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))}
                onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
              />
              <span className="text-sm text-muted-foreground">up to {formatPounds(cap)} per entry</span>
            </div>
          </div>
          {askPayment ? (
            <div className="rounded-2xl bg-peach p-4 text-peach-ink flex flex-col gap-2">
              <p className="font-semibold text-foreground">This customer has a linked card</p>
              <p className="text-sm text-muted-foreground">If they paid with it, their reward updates automatically, so there's nothing to do. How did they pay?</p>
              <button data-press-feedback onClick={() => handleAdd('cash')} disabled={busy} className="h-11 rounded-full bg-primary hover:bg-primary-hover transition-colors text-primary-foreground font-semibold disabled:opacity-50">Cash</button>
              <button data-press-feedback onClick={() => handleAdd('unlinked_card')} disabled={busy} className="h-11 rounded-full bg-primary hover:bg-primary-hover transition-colors text-primary-foreground font-semibold disabled:opacity-50">A different card</button>
              <button data-press-feedback onClick={() => setAskPayment(false)} className="h-11 rounded-full bg-card font-semibold text-foreground transition-colors hover:bg-card/80">They used their linked card</button>
              {summary && summary.manualToday > 0 && (
                <p className="text-xs text-muted-foreground text-center">{summary.manualToday} of 3 manual entries used today for this customer.</p>
              )}
            </div>
          ) : (
            <button data-press-feedback
              onClick={() => handleAdd()}
              disabled={busy || amountPence < 1}
              className="h-12 rounded-full bg-primary hover:bg-primary-hover transition-colors text-primary-foreground font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Check className="h-4 w-4" /> {busy ? 'Adding…' : amountPence ? `Add ${formatPounds(amountPence)}` : 'Type the amount'}
            </button>
          )}
          <button data-press-feedback onClick={reset} className="text-sm font-semibold text-muted-foreground self-center">
            Cancel
          </button>
        </>
      )}

      {error && <p className="text-sm text-destructive text-center">{error}</p>}
      {success && <p className="text-sm text-fun-green font-semibold text-center">{success}</p>}

      {recent.length > 0 && (
        <div className="rounded-2xl bg-secondary p-4">
          <p className="text-sm font-semibold text-foreground mb-2">Your recent entries</p>
          {recent.map((entry) => {
            const minutesLeft = Math.max(0, Math.ceil((10 * 60 * 1000 - (now - new Date(entry.created_at).getTime())) / 60000))
            return (
              <div key={entry.id} className="flex items-center gap-3 py-2 border-t border-border first:border-t-0">
                <span className="font-bold tabular-nums text-foreground w-20">{formatPounds(entry.value)}</span>
                <span className="flex-1 text-sm text-muted-foreground">
                  {new Date(entry.created_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                </span>
                {minutesLeft > 0 && (
                  <button data-press-feedback onClick={() => handleUndo(entry)} className="text-sm font-bold text-primary">
                    Undo · {minutesLeft} min
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function RedeemPanel({ businessId }: { businessId: string }) {
  const [cameraOn, setCameraOn] = React.useState(false)
  const [code, setCode] = React.useState('')
  const [reward, setReward] = React.useState<RewardLookup | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [success, setSuccess] = React.useState<string | null>(null)

  async function handleLookup() {
    if (!code.trim()) return
    setBusy(true)
    setError(null)
    setSuccess(null)
    try {
      const normalized = code.replace(/\s+/g, '').toUpperCase()
      if (normalized.startsWith('COMEBACK')) {
        await applyWinback(normalized)
        return
      }
      const result = await findRewardByCode(businessId, code)
      if (!result) {
        setError('No reward found with that code at this shop.')
        setReward(null)
        return
      }
      setReward(result)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Lookup failed')
    } finally {
      setBusy(false)
    }
  }

  /** Redeems a win-back coupon (scanned or typed). Throws a readable Error on failure. */
  async function applyWinback(winbackCode: string) {
    await redeemWinbackCoupon(businessId, winbackCode)
    setReward(null)
    setCode('')
    setSuccess('Win-back code accepted. Give the customer their welcome-back extra. The code is now used up.')
  }

  async function handleQrResult(value: string) {
    setCameraOn(false)
    const winbackCode = parseWinbackQr(value)
    if (winbackCode) {
      setBusy(true)
      setError(null)
      setSuccess(null)
      try {
        await applyWinback(winbackCode)
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not use this win-back code.')
      } finally {
        setBusy(false)
      }
      return
    }
    const token = parseRewardQr(value)
    if (!token) {
      setError('That QR code is not a Loyalty Loop reward.')
      return
    }
    setBusy(true)
    setError(null)
    setSuccess(null)
    try {
      const result = await findRewardByToken(businessId, token)
      if (!result) {
        setError('That reward was not found at this shop.')
        return
      }
      setReward(result)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Lookup failed')
    } finally {
      setBusy(false)
    }
  }

  async function handleRedeem() {
    if (!reward) return
    setBusy(true)
    setError(null)
    try {
      await redeemReward(reward.id)
      void sendUserPush(businessId, reward.user_id)
      void updateWalletPass(businessId, reward.user_id)
      setSuccess(`Redeemed: ${reward.title}`)
      setReward(null)
      setCode('')
    } catch (e) {
      setError(e instanceof Error && e.message.includes('business is inactive')
        ? 'This shop is inactive. Ask the owner to reactivate it before redeeming a reward.'
        : e instanceof Error ? e.message : 'Could not redeem this reward.')
    } finally {
      setBusy(false)
    }
  }

  const alreadyRedeemed = Boolean(reward?.redeemed_at)
  const expired = Boolean(reward?.expires_at && new Date(reward.expires_at) < new Date())

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-center">
        <button data-press-feedback
          onClick={() => setCameraOn((c) => !c)}
          className="flex items-center gap-2 rounded-full px-4 h-10 font-semibold text-sm text-foreground ring-1 ring-foreground/15 transition-colors hover:bg-secondary"
        >
          {cameraOn ? <CameraOff className="h-4 w-4" /> : <Camera className="h-4 w-4" />}
          {cameraOn ? 'Stop camera' : 'Scan reward QR'}
        </button>
      </div>

      <CameraScanner active={cameraOn} onResult={handleQrResult} />

      <div className="flex items-center gap-2">
        <div className="flex-1 h-px bg-border" />
        <span className="text-sm text-muted-foreground">or type the manual code</span>
        <div className="flex-1 h-px bg-border" />
      </div>

      <div className="flex items-center gap-2">
        <input
          className="h-12 min-w-0 flex-1 rounded-xl border border-input bg-background px-4 font-mono font-bold tracking-widest outline-none placeholder:font-sans placeholder:font-normal placeholder:tracking-normal focus:border-primary focus:ring-3 focus:ring-primary/20"
          placeholder="Reward or COMEBACK code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleLookup()}
        />
        <button data-press-feedback
          onClick={handleLookup}
          disabled={busy || !code.trim()}
          className="h-12 shrink-0 rounded-full bg-foreground text-background font-semibold px-5 transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          Find
        </button>
      </div>

      {reward && (
        <div className="rounded-2xl bg-amber px-4 py-3 text-amber-ink flex items-center gap-3">
          <Gift className="h-5 w-5 text-primary shrink-0" />
          <div>
            <p className="font-semibold text-foreground">{reward.title}</p>
            {alreadyRedeemed && <p className="text-xs text-destructive font-semibold">Already redeemed</p>}
            {!alreadyRedeemed && expired && <p className="text-xs text-destructive font-semibold">Expired</p>}
          </div>
        </div>
      )}

      {reward && !alreadyRedeemed && !expired && (
        <button data-press-feedback
          onClick={handleRedeem}
          disabled={busy}
          className="h-12 rounded-full bg-primary hover:bg-primary-hover transition-colors text-primary-foreground font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
        >
          <Check className="h-4 w-4" /> {busy ? 'Redeeming…' : 'Redeem reward'}
        </button>
      )}

      {error && <p className="text-sm text-destructive text-center">{error}</p>}
      {success && <p className="text-sm text-fun-green font-semibold text-center">{success}</p>}
    </div>
  )
}

export function OwnerScan() {
  const { session, loading } = useAuth()
  const { business, staffBusinesses } = useOwner()
  const [mode, setMode] = React.useState<ScanMode>('award')
  const [staffBizId, setStaffBizId] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (!business && staffBusinesses.length > 0 && !staffBizId) {
      setStaffBizId(staffBusinesses[0].business_id)
    }
  }, [business, staffBusinesses, staffBizId])

  const isOwner = Boolean(business)
  const activeStaff = !isOwner ? staffBusinesses.find((s) => s.business_id === staffBizId) ?? staffBusinesses[0] : null
  const activeBusinessId = isOwner ? business!.id : activeStaff?.business_id
  const loyaltyType = isOwner ? business!.loyalty_type : activeStaff?.business.loyalty_type
  const unit = rewardWords(loyaltyType).unit
  // £ spend, membership tiers and points shops all take a purchase amount.
  const spendShop = recordsSpend(isOwner ? business! : activeStaff?.business ?? {})
  const canScan = isOwner || Boolean(activeStaff?.can_scan_stamps)
  const canRedeem = isOwner || Boolean(activeStaff?.can_redeem_rewards)

  React.useEffect(() => {
    if (mode === 'award' && !canScan && canRedeem) setMode('redeem')
    else if (mode === 'redeem' && !canRedeem && canScan) setMode('award')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canScan, canRedeem])

  if (loading) return <BarePageSkeleton />
  if (!session) return <Navigate to="/login" replace />

  return (
    <OwnerLayout>

      <h1 className="text-3xl font-display font-bold tracking-tight text-foreground mb-6 sm:text-4xl">
        {spendShop ? 'Purchases & rewards' : 'Award & redeem'}
      </h1>

      {!activeBusinessId ? (
        <div className="rounded-3xl bg-sage px-6 py-12 text-center text-sage-ink">
          <p>
            {isOwner ? 'Set up a shop first.' : "You're not an active staff member at any shop yet."}
          </p>
        </div>
      ) : (
        <div className="max-w-lg">
          {!isOwner && staffBusinesses.length > 1 && (
            <select
              aria-label="Shop"
              className="h-11 w-full rounded-xl border border-input bg-card px-4 mb-4 font-semibold text-foreground outline-none focus:border-primary focus:ring-3 focus:ring-primary/20"
              value={activeBusinessId}
              onChange={(e) => setStaffBizId(e.target.value)}
            >
              {staffBusinesses.map((s) => (
                <option key={s.business_id} value={s.business_id}>
                  {s.business.name}
                </option>
              ))}
            </select>
          )}

          {!canScan && !canRedeem ? (
            <div className="rounded-3xl bg-sage px-6 py-10 text-center text-sage-ink">
              <p>You don't have permission to scan or redeem at this shop yet.</p>
            </div>
          ) : (
            <>
              <div className="flex gap-1 bg-card rounded-full p-1 mb-6 ring-1 ring-foreground/8">
                {(['award', 'redeem'] as const)
                  .filter((key) => (key === 'award' ? canScan : canRedeem))
                  .map((key) => (
                    <button data-press-feedback
                      key={key}
                      onClick={() => setMode(key)}
                      className={
                        'flex-1 h-10 rounded-full text-sm font-semibold transition-colors duration-200 ease-out flex items-center justify-center gap-1.5 ' +
                        (mode === key ? 'bg-peach text-peach-ink' : 'text-muted-foreground hover:text-foreground')
                      }
                    >
                      {key === 'award' ? <Check className="h-4 w-4" /> : <Gift className="h-4 w-4" />}
                      {key === 'award' ? (spendShop ? 'Add purchase' : `Add ${unit}`) : 'Redeem reward'}
                    </button>
                  ))}
              </div>

              <div className="rounded-3xl bg-card ring-1 ring-foreground/8 p-6 sm:p-7">
                {mode === 'award' && canScan && session && (spendShop
                  ? <SpendPanel businessId={activeBusinessId} staffUserId={session.user.id} isOwner={isOwner} />
                  : <StampPanel businessId={activeBusinessId} unit={unit} />)}
                {mode === 'redeem' && canRedeem && <RedeemPanel businessId={activeBusinessId} />}
              </div>
            </>
          )}
        </div>
      )}
    </OwnerLayout>
  )
}

// Scan result sentence for membership tiers and points shops (see standingFromSnapshot).
function standingSentence(name: string, standing: SnapshotStanding): string {
  if (standing.kind === 'points') return pointsBalanceSentence(name, standing)
  return `${name} is ${standing.tierName ? `at ${standing.tierName}` : 'not yet at a level'}${standing.label ? `, ${standing.label}` : ''}.`
}
