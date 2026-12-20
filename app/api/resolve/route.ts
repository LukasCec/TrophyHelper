import { NextRequest, NextResponse } from "next/server";
import { fetchJson, fetchText, getKey, isSteamId64, tag } from "@/lib/steam";

// Z URL / vanity mena / SteamID64 vyrobí profil (steamId, meno, avatar).
export async function GET(req: NextRequest) {
  const input = (req.nextUrl.searchParams.get("input") || "").trim();
  if (!input) return NextResponse.json({ error: "Zadaj URL profilu." }, { status: 400 });

  let steamId: string | null = null;
  let vanity: string | null = null;
  const prof = input.match(/steamcommunity\.com\/profiles\/(\d{17})/i);
  const van = input.match(/steamcommunity\.com\/id\/([^/?#\s]+)/i);

  if (prof) steamId = prof[1];
  else if (van) vanity = decodeURIComponent(van[1]);
  else if (isSteamId64(input)) steamId = input;
  else if (/^[A-Za-z0-9_-]{2,64}$/.test(input)) vanity = input;

  if (!steamId && !vanity)
    return NextResponse.json(
      { error: "Neplatná URL. Použi napr. https://steamcommunity.com/id/meno alebo /profiles/7656119..." },
      { status: 400 }
    );

  try {
    // Vanity -> SteamID64 cez verejný XML profil (nepotrebuje kľúč), s fallbackom na Web API.
    if (!steamId && vanity) {
      try {
        const xml = await fetchText(`https://steamcommunity.com/id/${encodeURIComponent(vanity)}/?xml=1`);
        steamId = tag(xml, "steamID64") || null;
      } catch {}
      const key = getKey(req);
      if (!steamId && key) {
        const r = await fetchJson<{ response: { success: number; steamid?: string } }>(
          `https://api.steampowered.com/ISteamUser/ResolveVanityURL/v1/?key=${key}&vanityurl=${encodeURIComponent(vanity)}`
        );
        if (r.response.success === 1) steamId = r.response.steamid ?? null;
      }
    }
    if (!steamId) return NextResponse.json({ error: "Profil sa nenašiel." }, { status: 404 });

    let name = steamId;
    let avatar = "";
    try {
      const xml = await fetchText(`https://steamcommunity.com/profiles/${steamId}/?xml=1`);
      name = tag(xml, "steamID") || name;
      avatar = tag(xml, "avatarFull") || tag(xml, "avatarMedium");
    } catch {
      const key = getKey(req);
      if (key) {
        const r = await fetchJson<{ response: { players: { personaname: string; avatarfull: string }[] } }>(
          `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key=${key}&steamids=${steamId}`
        );
        const p = r.response.players[0];
        if (p) {
          name = p.personaname;
          avatar = p.avatarfull;
        }
      }
    }

    return NextResponse.json({
      steamId,
      name,
      avatar,
      url: `https://steamcommunity.com/profiles/${steamId}`,
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
