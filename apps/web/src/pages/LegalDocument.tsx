import { Fragment } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Download } from 'lucide-react'
import { LoopMark } from '@/components/loop-mark'
import { LegalFooterLinks } from '@/components/legal-footer'
import { usePageMeta } from '@/lib/use-page-meta'
import { NotFound } from '@/pages/NotFound'
import docs from '@/lib/legal-documents.json'

// The text comes from legal/documents-*.js (run `node legal/generate.js`), the
// same source as the PDFs, so the page and the PDF never disagree.
type Item = string | string[]
type Doc = { slug: string; title: string; effective: string; sections: [string, Item[]][] }
const DOCS = docs as unknown as Doc[]

const LINK = /(https?:\/\/[^\s)]+|[A-Za-z0-9._-]+@[A-Za-z0-9.-]+\.[a-z]{2,})/g

/** Turns web addresses and email addresses in plain text into links. */
function Linked({ text }: { text: string }) {
  return (
    <>
      {text.split(LINK).map((part, i) => {
        if (i % 2 === 0) return <Fragment key={i}>{part}</Fragment>
        const url = part.replace(/[.,;]+$/, '')
        const tail = part.slice(url.length)
        const href = url.includes('@') ? `mailto:${url}` : url
        return (
          <Fragment key={i}>
            <a href={href} {...(url.includes('@') ? {} : { target: '_blank', rel: 'noreferrer' })} className="underline underline-offset-2">{url}</a>
            {tail}
          </Fragment>
        )
      })}
    </>
  )
}

export function LegalDocument() {
  const { slug } = useParams()
  const doc = DOCS.find((d) => d.slug === slug)
  usePageMeta({
    title: doc ? `${doc.title} | The Loyalty Loop` : 'The Loyalty Loop',
    description: doc ? `${doc.title} for The Loyalty Loop. Effective ${doc.effective}.` : '',
    path: `/legal/${slug ?? ''}`,
  })
  if (!doc) return <NotFound />

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <a className="sr-only focus:not-sr-only" href="#main-content">Skip to content</a>
      <main id="main-content" className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="flex items-center justify-between gap-3">
          <Link to="/" className="inline-flex items-center gap-2 font-display font-semibold">
            <LoopMark className="h-8 w-8" />
            The Loyalty Loop
          </Link>
          <Link to="/" className="inline-flex items-center gap-1 text-sm underline underline-offset-2">
            <ArrowLeft className="h-4 w-4" />
            Home
          </Link>
        </div>

        <h1 className="mt-10 font-display text-3xl font-bold tracking-tight sm:text-4xl">{doc.title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">Effective {doc.effective}</p>
        <a
          href={`/legal/${doc.slug}.pdf`}
          target="_blank"
          rel="noreferrer"
          className="mt-3 inline-flex items-center gap-1.5 text-sm underline underline-offset-2"
        >
          <Download className="h-4 w-4" />
          Download as PDF
        </a>

        <div className="mt-8 space-y-8 [overflow-wrap:anywhere]">
          {doc.sections.map(([heading, items], i) => (
            <section key={i} aria-labelledby={`s${i}`}>
              <h2 id={`s${i}`} className="font-display text-xl font-semibold">{heading}</h2>
              <div className="mt-3 space-y-3 leading-relaxed">
                {items.map((item, j) =>
                  Array.isArray(item) ? (
                    <ul key={j} className="list-disc space-y-2 pl-6">
                      {item.map((b, k) => <li key={k}><Linked text={b} /></li>)}
                    </ul>
                  ) : (
                    <p key={j}><Linked text={item} /></p>
                  ),
                )}
              </div>
            </section>
          ))}
        </div>

        <footer className="mt-14 border-t border-border pt-6 text-sm text-muted-foreground">
          <LegalFooterLinks />
        </footer>
      </main>
    </div>
  )
}
