import * as React from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '@/lib/supabase'

/** Owner page "Grow your shop": a short card that points to the public /developer page,
 *  where the link, QR, image button and script button live. Shows how many members joined
 *  from the website button (hidden until the database has the join_source column). */
export function JoinButtonCard({ business }: { business: { id: string; name: string } }) {
  const [webJoins, setWebJoins] = React.useState<number | null>(null)
  React.useEffect(() => {
    let live = true
    void supabase.from('memberships').select('id', { count: 'exact', head: true }).eq('business_id', business.id).eq('join_source', 'web')
      .then(({ count, error }) => { if (live) setWebJoins(error ? null : count ?? 0) })
    return () => { live = false }
  }, [business.id])

  return (
    <article className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-card p-6 ring-1 ring-foreground/8">
      <div className="max-w-2xl">
        <h2 className="font-display text-xl font-semibold tracking-tight">Join button for your website</h2>
        <p className="mt-1 text-sm text-muted-foreground">Get a button, link or QR code that lets your website visitors join {business.name}’s card.</p>
        <Link to="/developer" className="mt-4 inline-flex h-11 items-center rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover">Get your button and link</Link>
      </div>
      {webJoins !== null && (
        <div className="rounded-2xl bg-sage px-4 py-2 text-center"><p className="font-display text-2xl font-bold tabular-nums">{webJoins}</p><p className="text-xs font-semibold">joined from your website</p></div>
      )}
    </article>
  )
}
