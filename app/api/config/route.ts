import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Povie klientovi, či má server vlastný API kľúč (env STEAM_API_KEY).
export async function GET() {
  return NextResponse.json({ serverKey: !!process.env.STEAM_API_KEY });
}
