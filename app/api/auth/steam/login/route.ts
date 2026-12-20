import { NextRequest, NextResponse } from "next/server";
import { accountsEnabled, originOf } from "@/lib/session";

// Presmeruje na Steam OpenID prihlásenie.
export async function GET(req: NextRequest) {
  const origin = originOf(req);
  if (!accountsEnabled()) return NextResponse.redirect(new URL("/?auth=disabled", origin));

  const params = new URLSearchParams({
    "openid.ns": "http://specs.openid.net/auth/2.0",
    "openid.mode": "checkid_setup",
    "openid.return_to": `${origin}/api/auth/steam/callback`,
    "openid.realm": origin,
    "openid.identity": "http://specs.openid.net/auth/2.0/identifier_select",
    "openid.claimed_id": "http://specs.openid.net/auth/2.0/identifier_select",
  });
  return NextResponse.redirect(`https://steamcommunity.com/openid/login?${params}`);
}
