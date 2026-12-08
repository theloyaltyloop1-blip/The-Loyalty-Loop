import * as React from 'react'
import { toast } from 'sonner'
import { QRCodeSVG } from 'qrcode.react'
import { Copy, Download } from 'lucide-react'
import { supabase } from '@/lib/supabase'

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
    <div className="mt-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">{title}</h3>
        <button type="button" data-press-feedback onClick={() => void copy(value, what)} className="flex h-9 items-center gap-1.5 rounded-full bg-primary px-3.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"><Copy className="h-4 w-4" />Copy</button>
      </div>
      <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>
      <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-all rounded-xl bg-muted p-3 text-xs leading-relaxed" tabIndex={0} aria-label={title}>{value}</pre>
    </div>
  )
}

/** Owner page "Grow your shop": the link, QR, image button and script button that bring
 *  a shop's website visitors into its Loyalty Loop card. Nothing here writes data: the
 *  button only opens the shop's public join page. */
export function JoinButtonCard({ business }: { business: { id: string; name: string; slug: string } }) {
  const link = `${SITE}/card/${business.slug}?src=link`
  const imageHtml = `<a href="${SITE}/card/${business.slug}?src=web" target="_blank" rel="noopener"><img src="${SITE}/embed/join-dark.svg" alt="Join our loyalty card" width="240" height="56"></a>`
  const scriptHtml = `<script async src="${SITE}/embed/v1/join.js" data-shop="${business.slug}"></script>`
  const qrBox = React.useRef<HTMLDivElement>(null)
  const [webJoins, setWebJoins] = React.useState<number | null>(null)

  // "Joins from your website": hidden until the database has the join_source column.
  React.useEffect(() => {
    let live = true
    void supabase.from('memberships').select('id', { count: 'exact', head: true }).eq('business_id', business.id).eq('join_source', 'web')
      .then(({ count, error }) => { if (live) setWebJoins(error ? null : count ?? 0) })
    return () => { live = false }
  }, [business.id])

  function downloadQr() {
    const svg = qrBox.current?.querySelector('svg')
    if (!svg) return
    const blob = new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${business.slug}-join-qr.svg`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <article className="rounded-3xl bg-card p-6 ring-1 ring-foreground/8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <h2 className="font-display text-xl font-semibold tracking-tight">Join button for your website</h2>
          <p className="mt-1 text-sm text-muted-foreground">Add a button, link or QR code to your own website, menu or Instagram. Visitors land on a page for {business.name}, create a free account and join your card. Nothing to install, and the button never sees your customers’ details.</p>
        </div>
        {webJoins !== null && (
          <div className="rounded-2xl bg-sage px-4 py-2 text-center"><p className="font-display text-2xl font-bold tabular-nums">{webJoins}</p><p className="text-xs font-semibold">joined from your website</p></div>
        )}
      </div>
      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_14rem]">
        <div>
          <div className="rounded-2xl bg-sage p-5">
            <p className="mb-3 text-xs font-semibold uppercase tracking-wide opacity-70">Preview</p>
            <div className="flex flex-wrap items-center gap-4">
              <img src="/embed/join-dark.svg" alt="Join our loyalty card button, dark" width={240} height={56} />
              <img src="/embed/join-light.svg" alt="Join our loyalty card button, light" width={240} height={56} />
            </div>
          </div>
          <Snippet title="Link" hint="Works anywhere: a menu, a bio, an email footer." value={link} what="Link" />
          <Snippet title="Button (image)" hint="Paste into your site’s HTML. Works on Wix, Squarespace and email too." value={imageHtml} what="Button code" />
          <Snippet title="Button (script)" hint="Optional. Adds a button that keeps its look whatever your site’s styles. If your site blocks scripts, use the image button instead." value={scriptHtml} what="Script code" />
          <p className="mt-3 text-xs text-muted-foreground">The script takes optional settings: <code>data-colour="#2B3A67"</code> for the button colour and <code>data-label="Join our rewards"</code> for the words (up to 40 characters).</p>
        </div>
        <div className="text-center">
          <div ref={qrBox} className="rounded-2xl bg-white p-3">
            <QRCodeSVG value={`${SITE}/card/${business.slug}?src=qr`} size={176} level="H" includeMargin title={`QR code to join ${business.name}`} />
          </div>
          <button type="button" data-press-feedback onClick={downloadQr} className="mt-3 inline-flex h-10 items-center gap-2 rounded-full border border-border px-4 text-sm font-semibold transition-colors hover:bg-muted"><Download className="h-4 w-4" />Download QR</button>
          <p className="mt-2 text-xs text-muted-foreground">For flyers and your website. Counts as a QR join.</p>
        </div>
      </div>
    </article>
  )
}
