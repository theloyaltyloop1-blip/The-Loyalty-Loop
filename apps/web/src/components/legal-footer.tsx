import { Link } from 'react-router-dom'

const LEGAL_LINKS = [
  { label: 'Terms of Service', href: '/legal/terms-of-service' },
  { label: 'Privacy Notice', href: '/legal/privacy-notice' },
  { label: 'Cookie Policy', href: '/legal/cookie-policy' },
  { label: 'Merchant Agreement', href: '/legal/merchant-agreement' },
  { label: 'Data Processing Addendum', href: '/legal/data-processing-addendum' },
  { label: 'Acceptable Use Policy', href: '/legal/acceptable-use-policy' },
]

/** Links to the legal pages (/legal/<name>), built from the same text as the
 * PDFs in /public/legal, which stay available as downloads. Shared between the public
 * marketing footer and the signed-in app footers so the link list only
 * needs to be kept in one place. */
export function LegalFooterLinks({ className = '' }: { className?: string }) {
  return (
    <nav aria-label="Legal" className={'flex flex-wrap items-center gap-x-4 gap-y-2 ' + className}>
      {LEGAL_LINKS.map((link) => (
        <Link
          key={link.href}
          to={link.href}
          className="inline-flex min-h-6 items-center underline decoration-current/30 underline-offset-2 hover:decoration-current"
        >
          {link.label}
        </Link>
      ))}
    </nav>
  )
}
