import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, accountsEnabled, cookieOptions, originOf, signSession } from "@/lib/session";

// Overí odpoveď zo Steam OpenID a vytvorí session cookie.
export async function GET(req: NextRequest) {
  const origin = originOf(req);
  const back = (q: string) => NextResponse.redirect(new URL(`/?auth=${q}`, origin));
  if (!accountsEnabled()) return back("disabled");

  const p = req.nextUrl.searchParams;
  const claimed = p.get("openid.claimed_id") || "";
  const id = claimed.match(/^https:\/\/steamcommunity\.com\/openid\/id\/(7656119\d{10})$/)?.[1];

  if (
    p.get("openid.mode") !== "id_res" ||
    p.get("openid.op_endpoint") !== "https://steamcommunity.com/openid/login" ||
    p.get("openid.return_to") !== `${origin}/api/auth/steam/callback` ||
    !id
  )
    return back("failed");

  // Steam sám potvrdí, že odpoveď je pravá (a zneplatní nonce proti opakovaniu).
  const body = new URLSearchParams();
  for (const [k, v] of p) if (k.startsWith("openid.")) body.set(k, v);
  body.set("openid.mode", "check_authentication");

  try {
    const res = await fetch("https://steamcommunity.com/openid/login", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
      cache: "no-store",
    });
    if (!/is_valid\s*:\s*true/.test(await res.text())) return back("failed");
  } catch {
    return back("failed");
  }

  const res = NextResponse.redirect(new URL("/", origin));
  res.cookies.set(SESSION_COOKIE, await signSession(id), cookieOptions(origin.startsWith("https")));
  return res;
}
