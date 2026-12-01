import * as React from 'react'
import { Link } from 'react-router-dom'
import { Presentation, X } from 'lucide-react'
import { formatDemoExpiry, useDemoStatus } from '@/lib/demo-mode'

/** On sign-up and log-in while Demo Mode is on. On sign-up, demo sign-up is
 * opt-in (one tap), so a real person signing up at the same time is not
 * turned into a demo account. */
export function DemoSignInNote({ expiresAt, chosen, onChoose }: { expiresAt: string | null; chosen?: boolean; onChoose?: (next: boolean) => void }) {
  return (
    <div role="note" className={'rounded-2xl border-2 border-[#1A2138] p-4 text-sm text-[#1A2138] ' + (chosen ? 'bg-[#FFB547]' : 'bg-[#FFE7B8]')}>
      <p className="font-bold">Demo mode is on{expiresAt ? ` until ${formatDemoExpiry(expiresAt)}` : ''}</p>
      {onChoose ? (
        <>
          <p className="mt-1">{chosen
            ? 'Demo sign-up: no email code. You get a demo account that only sees demo shops, and nothing is emailed. The email you type is never stored.'
            : 'Showing The Loyalty Loop to a shop? Use demo sign-up: no email code.'}</p>
          <button type="button" onClick={() => onChoose(!chosen)} aria-pressed={chosen} className="mt-3 h-10 rounded-full border-2 border-[#1A2138] bg-white px-4 font-bold">
            {chosen ? 'Use normal sign-up instead' : 'Use demo sign-up'}
          </button>
        </>
      ) : (
        <p className="mt-1">Demo accounts sign in here with the email and password they were made with.</p>
      )}
    </div>
  )
}

const OWNER_STEPS: { title: string; body: string; to?: string; link?: string }[] = [
  { title: 'Create your shop and programme', body: 'Sign up as a shop, name it and pick stamps, points, tiers or “Design my own with AI”. In demo mode it goes live at once, with no verification.', to: '/owner/onboarding', link: 'Set up the shop' },
  { title: 'Show the QR poster', body: 'Tools has the poster. A customer scans it with their phone camera to join.', to: '/owner/tools', link: 'Open Tools' },
  { title: 'Scan a customer and give a stamp', body: 'On a phone, open the shopper app, tap “Use demo sign-up” (no code) and open a card to show “Your code”. Then scan it here.', to: '/owner/scan', link: 'Open Scan' },
  { title: 'Redeem a reward', body: 'Give stamps until the reward is ready, then scan the customer again and redeem it.', to: '/owner/scan', link: 'Open Scan' },
  { title: 'See the dashboard', body: 'Customers, visits and returning customers update straight away.', to: '/owner', link: 'Open the dashboard' },
  { title: 'Win-back and birthday rewards', body: 'Settings has automatic win-back for quiet customers and a birthday reward. Demo accounts are never emailed.', to: '/owner/settings', link: 'Open Settings' },
]

/** A fixed DEMO marker with a step-by-step guide, shown to demo accounts only. */
export function DemoBanner() {
  const demo = useDemoStatus()
  const [open, setOpen] = React.useState(false)
  const [done, setDone] = React.useState<Set<number>>(() => new Set())
  if (!demo.demoAccount) return null
  return (
    <div className="fixed bottom-4 left-4 z-[60] flex max-w-[calc(100vw-2rem)] flex-col items-start gap-2">
      {open && (
        <section aria-label="Demo guide" className="w-[min(380px,calc(100vw-2rem))] rounded-3xl border-2 border-[#1A2138] bg-[#FFF6E5] p-4 text-[#1A2138] shadow-xl">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-lg font-bold">Demo guide</p>
              <p className="text-sm">Tap a step when it is done.{demo.active ? ` Demo mode is on until ${formatDemoExpiry(demo.expiresAt)}.` : ' Demo mode is off: this account still only sees demo shops.'}</p>
            </div>
            <button type="button" aria-label="Close the demo guide" onClick={() => setOpen(false)} className="rounded-full p-1.5 hover:bg-black/5"><X size={18} /></button>
          </div>
          <ol className="mt-3 grid gap-2">
            {OWNER_STEPS.map((step, i) => {
              const isDone = done.has(i)
              return (
                <li key={step.title} className={'rounded-2xl p-3 ' + (isDone ? 'bg-[#DDEBCB]' : i % 3 === 0 ? 'bg-[#F8E1D2]' : i % 3 === 1 ? 'bg-[#E3ECD5]' : 'bg-[#FFE7B8]')}>
                  <button type="button" onClick={() => setDone((prev) => { const next = new Set(prev); if (next.has(i)) next.delete(i); else next.add(i); return next })} className="flex w-full items-start gap-3 text-left" aria-pressed={isDone}>
                    <span className={'grid h-7 w-7 shrink-0 place-items-center rounded-full border-2 border-[#1A2138] text-sm font-bold ' + (isDone ? 'bg-[#1A2138] text-white' : 'bg-white')}>{isDone ? '✓' : i + 1}</span>
                    <span><span className="block font-bold">{step.title}</span><span className="block text-sm">{step.body}</span></span>
                  </button>
                  {step.to && <Link to={step.to} onClick={() => setOpen(false)} className="ml-10 mt-1 inline-block text-sm font-bold underline">{step.link}</Link>}
                </li>
              )
            })}
          </ol>
        </section>
      )}
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex items-center gap-2 rounded-full border-2 border-[#1A2138] bg-[#FFB547] px-4 py-2 text-sm font-bold text-[#1A2138] shadow-lg">
        <Presentation size={16} aria-hidden="true" />DEMO<span className="font-semibold">· {open ? 'Hide guide' : 'Guide'}</span>
      </button>
    </div>
  )
}
