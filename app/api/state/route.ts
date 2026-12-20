import { NextRequest, NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { accountsEnabled, getSteamId } from "@/lib/session";

export const dynamic = "force-dynamic";
const MAX_BYTES = 900_000;

type Row = { data: unknown; revision: number };

async function current(steamId: string): Promise<Row | null> {
  const q = await sql();
  const rows = (await q`SELECT data, revision FROM user_state WHERE steam_id = ${steamId}`) as Row[];
  return rows[0] ?? null;
}

// Načíta uložený stav prihláseného používateľa.
export async function GET() {
  if (!accountsEnabled()) return NextResponse.json({ code: "disabled" }, { status: 404 });
  const steamId = await getSteamId();
  if (!steamId) return NextResponse.json({ code: "unauthorized" }, { status: 401 });
  try {
    const row = await current(steamId);
    return NextResponse.json({ data: row?.data ?? null, revision: row?.revision ?? 0 });
  } catch {
    return NextResponse.json({ code: "db" }, { status: 500 });
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

// Uloží stav; pri nesúlade verzií vráti 409 s aktuálnymi dátami.
export async function PUT(req: NextRequest) {
  if (!accountsEnabled()) return NextResponse.json({ code: "disabled" }, { status: 404 });
  if (!(req.headers.get("content-type") || "").includes("application/json"))
    return NextResponse.json({ code: "bad_request" }, { status: 415 });
  const steamId = await getSteamId();
  if (!steamId) return NextResponse.json({ code: "unauthorized" }, { status: 401 });

  const raw = await req.text();
  if (raw.length > MAX_BYTES) return NextResponse.json({ code: "too_large" }, { status: 413 });

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ code: "bad_request" }, { status: 400 });
  }
  if (!isObj(body) || !isObj(body.data) || typeof body.baseRevision !== "number")
    return NextResponse.json({ code: "bad_request" }, { status: 400 });
  const { tracked, done, notes } = body.data;
  const doneAt = isObj(body.data.doneAt) ? body.data.doneAt : {};
  const tags = isObj(body.data.tags) ? body.data.tags : {};
  if (!Array.isArray(tracked) || !tracked.every((x) => Number.isInteger(x)) || !isObj(done) || !isObj(notes))
    return NextResponse.json({ code: "bad_request" }, { status: 400 });

  // Ukladáme len známe polia (bez API kľúča, knižnice a cache achievementov).
  const data = JSON.stringify({ tracked, done, notes, doneAt, tags });
  const base = Math.max(0, Math.floor(body.baseRevision));

  try {
    const q = await sql();
    let rows: { revision: number }[];
    if (base === 0) {
      rows = (await q`
        INSERT INTO user_state (steam_id, data, revision) VALUES (${steamId}, ${data}::jsonb, 1)
        ON CONFLICT (steam_id) DO NOTHING RETURNING revision`) as { revision: number }[];
    } else {
      rows = (await q`
        UPDATE user_state SET data = ${data}::jsonb, revision = revision + 1, updated_at = now()
        WHERE steam_id = ${steamId} AND revision = ${base} RETURNING revision`) as { revision: number }[];
    }
    if (rows[0]) return NextResponse.json({ revision: rows[0].revision });

    const row = await current(steamId);
    return NextResponse.json({ code: "conflict", data: row?.data ?? null, revision: row?.revision ?? 0 }, { status: 409 });
  } catch {
    return NextResponse.json({ code: "db" }, { status: 500 });
  }
}
