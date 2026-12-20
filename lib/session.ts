import { SignJWT, jwtVerify } from "jose";
import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";

export const SESSION_COOKIE = "th_session";
const MAX_AGE = 60 * 60 * 24 * 30; // 30 dní

/**
 * Podpisový kľúč: SESSION_SECRET (min. 32 znakov), inak sa odvodí hashom z DATABASE_URL.
 * DATABASE_URL je tajné a nikdy neopustí server, takže netreba nastavovať ďalšie tajomstvo.
 */
const secret = () => {
  const s = process.env.SESSION_SECRET || "";
  if (s.length >= 32) return new TextEncoder().encode(s);
  const db = process.env.DATABASE_URL || process.env.POSTGRES_URL || "";
  if (!db) return null;
  return new Uint8Array(createHash("sha256").update(`trophyhelper-session-v1:${db}`).digest());
};

/** DB aj prihlásenie sú zapnuté len keď sú nastavené obe env premenné. */
export const dbUrl = () => process.env.DATABASE_URL || process.env.POSTGRES_URL || "";
export const accountsEnabled = () => !!dbUrl() && !!secret();

export async function signSession(steamId: string): Promise<string> {
  const key = secret();
  if (!key) throw new Error("SESSION_SECRET missing");
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(steamId)
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(key);
}

export const cookieOptions = (secure: boolean) => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure,
  path: "/",
  maxAge: MAX_AGE,
});

/** SteamID64 z cookie, alebo null ak nie je platná session. */
export async function getSteamId(): Promise<string | null> {
  const key = secret();
  if (!key) return null;
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key, { algorithms: ["HS256"] });
    return typeof payload.sub === "string" && /^7656119\d{10}$/.test(payload.sub) ? payload.sub : null;
  } catch {
    return null;
  }
}

/** Pôvodný origin aj za proxy (Vercel). */
export function originOf(req: NextRequest): string {
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || req.nextUrl.host;
  const proto = req.headers.get("x-forwarded-proto") || (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}
