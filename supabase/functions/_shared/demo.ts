// Demo Mode (migration 20261201150000_demo_mode.sql).
// Every demo account has a made-up address at this domain, which can never
// receive mail. Functions that send email skip these addresses, so nothing
// from a demo is ever sent. Keep in step with the SQL in demo_purge_account.
export const DEMO_EMAIL_DOMAIN = "demo.invalid";

export function isDemoAddress(email: unknown): boolean {
  return typeof email === "string" && email.trim().toLowerCase().endsWith(`@${DEMO_EMAIL_DOMAIN}`);
}

const encoder = new TextEncoder();

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * The made-up address used for a demo account. The same typed address always
 * gives the same demo address, so a person can sign in again with what they
 * typed. The typed address itself is never stored.
 */
export async function demoAddressFor(typed: string): Promise<string> {
  const clean = typed.trim().toLowerCase();
  const slug = clean.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || "demo";
  const hash = (await sha256Hex(`demo-mode:${clean}`)).slice(0, 10);
  return `${slug}-${hash}@${DEMO_EMAIL_DOMAIN}`;
}

/** A keyed hash of the caller's IP for rate limits. The IP itself is never stored. */
export async function ipKey(req: Request, secret: string): Promise<string> {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(`demo-auth-ip:${ip}`));
  return Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}
