import * as React from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { QRCodeSVG } from 'qrcode.react'
import { toast } from 'sonner'
import { Copy, Download } from 'lucide-react'
import loyaltyLoopLogo from '@/assets/loyalty-loop-mark.svg'
import { useOwner } from '@/lib/owner-context'
import { fetchBusinessBySlug } from '@/lib/businesses'
import { isValidSlug } from '@/lib/join-flow'
import { usePageMeta } from '@/lib/use-page-meta'

const SITE = 'https://www.the-loyalty-loop.com'

async function copy(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(`${what} copied`)
  } catch {
    toast.error('Your browser would not let us copy. Select the text and copy it by hand.')
  }
}

function Snippet({ title, hint, value, what }: { title: string; hint: string; value: string; what: string }) {
  return (
    <div className="mt-6">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-base font-semibold">{title}</h3>
        <button type="button" data-press-feedback onClick={() => void copy(value, what)} className="flex h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"><Copy className="h-4 w-4" />Copy</button>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{hint}</p>
      <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-all rounded-xl bg-muted p-3 text-xs leading-relaxed" tabIndex={0} aria-label={title}>{value}</pre>
    </div>
  )
}

const card = 'rounded-3xl bg-card p-6 ring-1 ring-foreground/8 sm:p-8'

/** Public page: how a shop puts a "Join our loyalty card" button, link or QR on its own website. */
export function Developer() {
  const { business } = useOwner()
  const [slug, setSlug] = React.useState('')
  const filled = React.useRef(false)
  // A signed-in owner gets their own shop filled in once; anyone else types their shop's address.
  React.useEffect(() => {
    if (business?.slug && !filled.current) { filled.current = true; setSlug(business.slug) }
  }, [business?.slug])

  const clean = slug.trim().toLowerCase()
  const valid = isValidSlug(clean)
  const shop = useQuery({ queryKey: ['developer-shop', clean], queryFn: () => fetchBusinessBySlug(clean), enabled: valid, retry: 0, staleTime: 60_000 })
  const found = valid && !!shop.data
  const use = found ? clean : 'your-shop-address'

  const link = `${SITE}/card/${use}?src=link`
  const imageHtml = `<a href="${SITE}/card/${use}?src=web" target="_blank" rel="noopener"><img src="${SITE}/embed/join-dark.svg" alt="Join our loyalty card" width="240" height="56"></a>`
  const lightHtml = imageHtml.replace('join-dark.svg', 'join-light.svg')
  const scriptHtml = `<script async src="${SITE}/embed/v1/join.js" data-shop="${use}"></script>`
  const qrBox = React.useRef<HTMLDivElement>(null)

  function downloadQr() {
    const svg = qrBox.current?.querySelector('svg')
    if (!svg) return
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `${use}-join-qr.svg`
    a.click()
    URL.revokeObjectURL(url)
  }

  usePageMeta({
    title: 'Add a Join button to your website | The Loyalty Loop',
    description: 'Copy a link, QR code or button that lets your website visitors join your shop’s Loyalty Loop card. No coding needed.',
    path: '/developer',
  })

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="mx-auto flex max-w-3xl items-center justify-between px-5 py-5">
        <Link to="/" className="flex items-center gap-2.5 font-display text-base font-bold tracking-tight" aria-label="The Loyalty Loop home">
          <img src={loyaltyLoopLogo} alt="" className="h-8 w-8 object-contain" />
          The Loyalty Loop
        </Link>
        <Link to="/help" className="text-sm font-semibold text-muted-foreground hover:text-foreground">Help</Link>
      </header>

      <main className="mx-auto max-w-3xl space-y-6 px-5 pb-20">
        <div className="pt-4">
          <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">Add a Join button to your website</h1>
          <p className="mt-3 max-w-2xl text-muted-foreground">Put a button, link or QR code on your own website, menu or Instagram. Visitors land on a page for your shop, create a free account and join your loyalty card. You paste it once. Nothing to install and no coding.</p>
        </div>

        <section className={card} aria-labelledby="shop-heading">
          <h2 id="shop-heading" className="font-display text-xl font-semibold tracking-tight">1. Your shop</h2>
          <p className="mt-1 text-sm text-muted-foreground">Your shop’s address is the last part of its join link, for example <code>your-shop-name-ab12</code>. Owners signed in on this browser see theirs filled in. It is also in the Business app under Shop, Share link and button.</p>
          <label htmlFor="shop-slug" className="mt-4 block text-sm font-semibold">Shop address</label>
          <input id="shop-slug" value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="your-shop-address" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-describedby="shop-status" className="mt-2 h-12 w-full rounded-xl border border-input bg-background px-4 text-base outline-none focus:border-primary focus:ring-3 focus:ring-primary/20" />
          <p id="shop-status" role="status" className="mt-2 min-h-5 text-sm">
            {!clean ? null : !valid ? <span className="text-destructive">Use only lower-case letters, numbers and dashes.</span>
              : shop.isPending ? <span className="text-muted-foreground">Looking for your shop…</span>
              : shop.isError ? <span className="text-destructive">We couldn’t check that. Check your connection and try again.</span>
              : shop.data ? <span className="font-semibold text-fun-green">Found: {shop.data.name}</span>
              : <span className="text-destructive">No shop found at that address. Check it, or that your shop is approved and active.</span>}
          </p>
        </section>

        <section className={card} aria-labelledby="buttons-heading">
          <h2 id="buttons-heading" className="font-display text-xl font-semibold tracking-tight">2. Choose how to add it</h2>
          <div className="mt-4 rounded-2xl bg-sage p-5">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wide opacity-70">What visitors see</p>
            <div className="flex flex-wrap items-center gap-4">
              <img src="/embed/join-dark.svg" alt="Join our loyalty card button, dark" width={240} height={56} />
              <img src="/embed/join-light.svg" alt="Join our loyalty card button, light" width={240} height={56} />
            </div>
          </div>
          <Snippet title="Link" hint="Works anywhere: a menu, an Instagram bio, an email footer or a Linktree." value={link} what="Link" />
          <Snippet title="Button (image, dark)" hint="Paste into an HTML or embed block. Works on every site builder and in emails." value={imageHtml} what="Button code" />
          <Snippet title="Button (image, light)" hint="The same button for dark pages." value={lightHtml} what="Button code" />
          <Snippet title="Button (script, optional)" hint="Adds a button that keeps its look whatever your site’s styles. If your site blocks scripts, use the image button instead." value={scriptHtml} what="Script code" />
          <p className="mt-3 text-sm text-muted-foreground">Script options: <code>data-colour="#2B3A67"</code> sets the button colour (a six-digit hex colour), and <code>data-label="Join our rewards"</code> changes the words (up to 40 characters).</p>
          <div className="mt-8 flex flex-wrap items-center gap-6">
            <div ref={qrBox} className="rounded-2xl bg-white p-3">
              <QRCodeSVG value={`${SITE}/card/${use}?src=qr`} size={176} level="H" includeMargin title="QR code to join your shop’s card" />
            </div>
            <div>
              <h3 className="text-base font-semibold">QR code</h3>
              <p className="mt-1 max-w-xs text-sm text-muted-foreground">For flyers, shop windows and your website. Scans open the same join page.</p>
              <button type="button" data-press-feedback onClick={downloadQr} disabled={!found} className="mt-3 inline-flex h-10 items-center gap-2 rounded-full border border-border px-4 text-sm font-semibold transition-colors hover:bg-muted disabled:opacity-50"><Download className="h-4 w-4" />Download QR</button>
              {!found && <p className="mt-2 text-xs text-muted-foreground">Enter your shop above to download your own.</p>}
            </div>
          </div>
        </section>

        <section className={card} aria-labelledby="paste-heading">
          <h2 id="paste-heading" className="font-display text-xl font-semibold tracking-tight">3. Paste it into your site</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-muted-foreground">
            <li>Most website builders have an <strong className="text-foreground">Embed</strong>, <strong className="text-foreground">Custom HTML</strong> or <strong className="text-foreground">Code</strong> block. Add one where you want the button and paste the image button code.</li>
            <li>If you only have a text editor, paste the link and make it a normal link.</li>
            <li>For Instagram, TikTok or a Linktree, use the link.</li>
            <li>Not comfortable doing this? Send this page’s address to whoever looks after your website.</li>
          </ul>
        </section>

        <section className={card} aria-labelledby="facts-heading">
          <h2 id="facts-heading" className="font-display text-xl font-semibold tracking-tight">What the button does</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-muted-foreground">
            <li>It only opens your join page on The Loyalty Loop. It never sees or sends your visitors’ details.</li>
            <li>The script button makes no requests of its own, sets no cookies and stores nothing on your visitors’ devices.</li>
            <li>Visitors create their own free account, or sign in, and agree to join. We never add anyone without them.</li>
            <li>Your Business app shows how many people joined from your website button.</li>
            <li>Questions? See <Link className="underline" to="/help">Help</Link> or email <a className="underline" href="mailto:help@the-loyalty-loop.com">help@the-loyalty-loop.com</a>.</li>
          </ul>
        </section>
      </main>
    </div>
  )
}
