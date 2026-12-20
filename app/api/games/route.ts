import { NextRequest, NextResponse } from "next/server";
import { fetchJson, getKey, isSteamId64 } from "@/lib/steam";

// Zoznam vlastnených hier (vyžaduje API kľúč a verejné "Game details").
export async function GET(req: NextRequest) {
  const steamId = req.nextUrl.searchParams.get("steamId") || "";
  if (!isSteamId64(steamId)) return NextResponse.json({ error: "Neplatné SteamID." }, { status: 400 });
  const key = getKey(req);
  if (!key) return NextResponse.json({ error: "Chýba Steam Web API kľúč." }, { status: 401 });

  try {
    const r = await fetchJson<{
      response: { games?: { appid: number; name?: string; playtime_forever: number }[] };
    }>(
      `https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?key=${key}&steamid=${steamId}&include_appinfo=1&include_played_free_games=1&format=json`
    );
    const games = (r.response.games ?? [])
      .filter((x) => x.name)
      .map((x) => ({ appId: x.appid, name: x.name as string, hours: Math.round((x.playtime_forever / 60) * 10) / 10 }))
      .sort((a, b) => a.name.localeCompare(b.name));

    if (games.length === 0)
      return NextResponse.json(
        {
          error:
            "Nenašli sa žiadne hry. Na Steame nastav Profil → Upraviť → Súkromie → „Game details“ na Public.",
        },
        { status: 403 }
      );
    return NextResponse.json({ games });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
