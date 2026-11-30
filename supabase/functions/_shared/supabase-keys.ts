// Supabase API keys for edge functions, backward compatible.
//
// New keys: SUPABASE_SECRET_KEYS / SUPABASE_PUBLISHABLE_KEYS are JSON objects keyed by
// key name (the one created first is named "default"). Legacy keys: SUPABASE_SERVICE_ROLE_KEY
// and SUPABASE_ANON_KEY (plain strings, JWTs). Every helper prefers the new key and falls
// back to the legacy one, so both work while the project moves over.
//
// Secret and publishable keys are NOT JWTs. Send them on the `apikey` header only, never as
// `Authorization: Bearer`, or the platform rejects the call with "Invalid JWT".

export type EnvReader = (name: string) => string | undefined;
const denoEnv: EnvReader = (name) => Deno.env.get(name);

function keyMap(raw: string | undefined): Record<string, string> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, string> = {};
    for (const [name, value] of Object.entries(parsed)) {
      if (typeof value === "string" && value) out[name] = value;
    }
    return out;
  } catch {
    return {};
  }
}

function pick(map: Record<string, string>): string | undefined {
  return map["default"] ?? Object.values(map)[0];
}

/** Secret key (bypasses RLS). New `default` secret key first, legacy service_role key second. */
export function secretKey(env: EnvReader = denoEnv): string {
  return pick(keyMap(env("SUPABASE_SECRET_KEYS"))) ?? env("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}

/** Publishable key (respects RLS). New `default` key first, legacy anon key second. */
export function publishableKey(env: EnvReader = denoEnv): string {
  return pick(keyMap(env("SUPABASE_PUBLISHABLE_KEYS"))) ?? env("SUPABASE_ANON_KEY") ?? "";
}

/** True for a legacy JWT-style key (eyJ...). New sb_secret_ / sb_publishable_ keys are false. */
export function isJwtKey(key: string): boolean {
  return key.startsWith("eyJ");
}

/**
 * Headers for a server-to-server call to this project's API or another edge function.
 * New key: `apikey` only. Legacy key: also `Authorization: Bearer`, which the old gateway needs.
 */
export function serviceHeaders(env: EnvReader = denoEnv): Record<string, string> {
  const key = secretKey(env);
  return isJwtKey(key) ? { apikey: key, Authorization: `Bearer ${key}` } : { apikey: key };
}

function sameKey(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  const length = Math.max(x.length, y.length);
  for (let i = 0; i < length; i += 1) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/**
 * True when the caller presented one of this project's secret keys (any named secret key,
 * or the legacy service_role key) on the `apikey` header or as a Bearer token. Use in
 * functions with verify_jwt = false that should accept service callers.
 */
export function isServiceCaller(req: Request, env: EnvReader = denoEnv): boolean {
  const presented = [
    req.headers.get("apikey") ?? "",
    (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, ""),
  ].filter(Boolean);
  if (!presented.length) return false;
  const valid = [...Object.values(keyMap(env("SUPABASE_SECRET_KEYS"))), env("SUPABASE_SERVICE_ROLE_KEY") ?? ""].filter(Boolean);
  let ok = false;
  for (const candidate of presented) for (const key of valid) if (sameKey(key, candidate)) ok = true;
  return ok;
}

/**
 * Unsubscribe links in release emails are HMAC-signed. They used to be signed with the
 * service_role key, so moving to a secret key would silently invalidate every link already
 * sent. Sign with a dedicated UNSUBSCRIBE_SIGNING_SECRET when it is set; until then keep
 * signing with the legacy key so links stay stable. Verification accepts every candidate.
 */
export function unsubscribeSigningSecrets(env: EnvReader = denoEnv): string[] {
  const candidates = [env("UNSUBSCRIBE_SIGNING_SECRET"), env("SUPABASE_SERVICE_ROLE_KEY"), secretKey(env)];
  return [...new Set(candidates.filter((v): v is string => !!v))];
}
