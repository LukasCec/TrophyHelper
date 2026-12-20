import { NextRequest, NextResponse } from "next/server";
import { fetchJson, getKey, isSteamId64 } from "@/lib/steam";

type Schema = {
  game?: {
    gameName?: string;
    availableGameStats?: {
      achievements?: { name: string; displayName: string; hidden: number; description?: string; icon: string; icongray: string }[];
    };
  };
};
type Player = {
  playerstats?: { success?: boolean; achievements?: { apiname: string; achieved: number; unlocktime: number }[] };
};

// Achievementy hry (ikona, názov, popis) + stav odomknutia na Steame.
export async function GET(req: NextRequest) {
  const steamId = req.nextUrl.searchParams.get("steamId") || "";
  const appId = req.nextUrl.searchParams.get("appId") || "";
  if (!isSteamId64(steamId) || !/^\d+$/.test(appId))
    return NextResponse.json({ error: "Neplatné parametre." }, { status: 400 });
  const key = getKey(req);
  if (!key) return NextResponse.json({ error: "Chýba Steam Web API kľúč." }, { status: 401 });

  try {
    const schema = await fetchJson<Schema>(
      `https://api.steampowered.com/ISteamUserStats/GetSchemaForGame/v2/?key=${key}&appid=${appId}&l=english`
    );
    const defs = schema.game?.availableGameStats?.achievements ?? [];
    if (defs.length === 0)
      return NextResponse.json({ error: "Táto hra nemá žiadne achievementy." }, { status: 404 });

    // Stav odomknutia – ak je profil/hra súkromná, necháme všetko ako nesplnené.
    const unlocked = new Map<string, number>();
    let playerOk = true;
    try {
      const p = await fetchJson<Player>(
        `https://api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v1/?key=${key}&steamid=${steamId}&appid=${appId}&l=english`
      );
      for (const a of p.playerstats?.achievements ?? []) if (a.achieved) unlocked.set(a.apiname, a.unlocktime);
    } catch {
      playerOk = false;
    }

    return NextResponse.json({
      playerOk,
      achievements: defs.map((d) => ({
        id: d.name,
        name: d.displayName,
        description: d.description || (d.hidden ? "Skrytý achievement" : ""),
        icon: d.icon,
        iconLocked: d.icongray,
        steamUnlocked: unlocked.has(d.name),
        unlockTime: unlocked.get(d.name) || null,
      })),
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
