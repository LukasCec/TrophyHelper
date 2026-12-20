import { NextResponse } from "next/server";
import { accountsEnabled, getSteamId } from "@/lib/session";

export const dynamic = "force-dynamic";

// Konfigurácia pre klienta: má server vlastný Steam kľúč, sú zapnuté účty a kto je prihlásený.
export async function GET() {
  return NextResponse.json({
    serverKey: !!process.env.STEAM_API_KEY,
    dbEnabled: accountsEnabled(),
    user: await getSteamId(),
  });
}
