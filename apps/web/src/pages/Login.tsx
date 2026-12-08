import * as React from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { AUTH_REDIRECT_URL, supabase, setRememberMe, signInWithGoogle, signInWithApple } from '@/lib/supabase'
import { AuthLayout, AuthInput, AuthLinks, AuthLinkLine, AuthMinorLink, GoogleButton, AppleButton, AuthDivider } from '@/components/auth-layout'
import { EmailCodeStep } from '@/components/email-code-step'
import { codeErrorMessage, isUnconfirmedEmail } from '@/lib/email-code'
import { demoAuth, useDemoStatus } from '@/lib/demo-mode'
import { DemoSignInNote } from '@/components/demo-banner'
import { safeShopNext, stashShopNext, takeShopNext, withShopNext } from '@/lib/shop-next'

export function Login() {
  const navigate = useNavigate()
  // A signed-out visitor sent here from a shop page goes back to that shop.
  // Only shop pages are accepted, so the link cannot send people elsewhere.
  const [params] = useSearchParams()
  const next = safeShopNext(params.get('next'))
  // Kept for social sign-in and the email-code step, which return via /auth/callback.
  React.useEffect(() => stashShopNext(next), [next])
  const [email, setEmail] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [remember, setRemember] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [loading, setLoading] = React.useState(false)
  const [confirming, setConfirming] = React.useState(false)
  const demo = useDemoStatus()

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    setLoading(true)
    setRememberMe(remember)
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })
    setLoading(false)

    if (error && demo.active && /invalid/i.test(error.message)) {
      // Demo Mode: not a real account; it may be a demo account made with this email.
      setLoading(true)
      try {
        await demoAuth({ action: 'signin', email, password })
        setLoading(false)
        navigate('/auth/callback', { replace: true })
        return
      } catch {
        setLoading(false) // fall through to the original error
      }
    }

    if (error) {
      if (isUnconfirmedEmail(error.message)) {
        // Never confirmed the email: send a fresh code and let them type it here.
        const { error: sendError } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: `${AUTH_REDIRECT_URL}/auth/callback` } })
        if (sendError && !/security purposes|rate limit/i.test(sendError.message)) setError(codeErrorMessage(sendError.message))
        else setConfirming(true)
        return
      }
      setError(error.message)
      return
    }
    takeShopNext()
    await supabase.rpc('ensure_current_user_bootstrap')
    const { data: roles } = await supabase.from('user_roles').select('role').eq('user_id', data.user.id)
    void navigate(
      roles?.some((role) => role.role === 'admin')
        ? '/access'
        : roles?.some((role) => role.role === 'staff')
          ? '/owner/scan'
          : roles?.some((role) => role.role === 'brand_head')
            ? '/brand'
          : roles?.some((role) => role.role === 'business_owner')
            ? '/owner'
            : next ?? '/dashboard'
    )
  }

  if (confirming) {
    return (
      <AuthLayout mascot="think" title="Confirm your email">
        <EmailCodeStep
          email={email}
          purpose="signup"
          redirectTo={`${AUTH_REDIRECT_URL}/auth/callback`}
          onVerified={() => navigate('/auth/callback', { replace: true })}
          onChangeEmail={() => setConfirming(false)}
        />
      </AuthLayout>
    )
  }

  return (
    <AuthLayout title="Log in" subtitle={next ? 'Log in to see your card for this shop.' : undefined}>
      <AppleButton onClick={() => signInWithApple().catch((e) => setError(e instanceof Error ? e.message : 'Could not sign in with Apple.'))} />
      <GoogleButton onClick={() => signInWithGoogle().catch((e) => setError(e instanceof Error ? e.message : 'Could not sign in with Google.'))} />
      <AuthDivider />
      {demo.active && <DemoSignInNote expiresAt={demo.expiresAt} />}
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <AuthInput
          type="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          autoComplete="email"
        />
        <AuthInput
          type="password"
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          autoComplete="current-password"
        />
        <label className="flex items-center gap-2 -mt-1 text-sm font-semibold text-foreground/70 select-none">
          <input
            type="checkbox"
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
            className="h-4 w-4 rounded accent-foreground"
          />
          Remember me for 6 months
        </label>
        {error && <p className="text-sm font-medium text-destructive">{error}</p>}
        <button data-press-feedback
          type="submit"
          disabled={loading}
          className="h-12 rounded-full bg-primary text-primary-foreground font-semibold text-base transition-colors hover:bg-primary-hover disabled:opacity-50"
        >
          {loading ? 'Signing in…' : 'Log in'}
        </button>
      </form>

      <AuthLinks>
        <AuthLinkLine prompt="New here?" linkText="Sign up as a customer" to={withShopNext('/signup', next)} />
        <AuthLinkLine prompt="Run a shop?" linkText="Sign up your shop" to="/signup/owner" />
        <AuthMinorLink linkText="Forgot your password?" to="/forgot-password" />
      </AuthLinks>
    </AuthLayout>
  )
}
