import { NextRequest, NextResponse } from "next/server";
import { fail, failFrom, fetchJson, fetchText, getKey, isSteamId64 } from "@/lib/steam";

type Schema = {
  game?: {
    gameName?: string;
    availableGameStats?: {
      achievements?: { name: string; displayName: string; hidden: number; description?: string; icon: string; icongray: string }[];
    };
  };
};
type Player = {
  playerstats?: { success?: boolean; achievements?: { apiname: string; achieved: number; unlocktime: number; description?: string }[] };
};

// Achievementy hry (ikona, názov, popis) + stav odomknutia na Steame.
export async function GET(req: NextRequest) {
  const steamId = req.nextUrl.searchParams.get("steamId") || "";
  const appId = req.nextUrl.searchParams.get("appId") || "";
  if (!isSteamId64(steamId) || !/^\d+$/.test(appId))
    return fail("bad_params", 400);
  const lang = ["english", "german", "russian", "spanish"].includes(req.nextUrl.searchParams.get("lang") || "")
    ? req.nextUrl.searchParams.get("lang")
    : "english";
  const key = getKey(req);
  if (!key) return fail("no_key", 401);

  try {
    const schema = await fetchJson<Schema>(
      `https://api.steampowered.com/ISteamUserStats/GetSchemaForGame/v2/?key=${key}&appid=${appId}&l=${lang}`
    );
    const defs = schema.game?.availableGameStats?.achievements ?? [];
    if (defs.length === 0)
      return fail("no_ach", 404);

    // Stav odomknutia – ak je profil/hra súkromná, necháme všetko ako nesplnené.
    const unlocked = new Map<string, number>();
    const playerDesc = new Map<string, string>();
    let playerOk = true;
    try {
      const p = await fetchJson<Player>(
        `https://api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v1/?key=${key}&steamid=${steamId}&appid=${appId}&l=${lang}`
      );
      for (const a of p.playerstats?.achievements ?? []) {
        if (a.achieved) unlocked.set(a.apiname, a.unlocktime);
        // Schéma skrýva popis tajných achievementov, hráčov endpoint ho zvyčajne vráti.
        if (a.description) playerDesc.set(a.apiname, a.description);
      }
    } catch {
      playerOk = false;
    }

    // Popisy skrytých achievementov API nevracia; verejná stránka hry ich má vložené v JSON.
    const pageDesc = new Map<string, string>();
    if (defs.some((d) => !(d.description || playerDesc.get(d.name)))) {
      try {
        const html = await fetchText(`https://steamcommunity.com/stats/${appId}/achievements/?l=${lang}`);
        const re =
          /\\?"api_name\\?":\\?"([^"\\]+)\\?",\\?"name\\?":\\?"(?:(?!api_name)[\s\S])*?\\?",\\?"description\\?":\\?"((?:(?!api_name)[\s\S])*?)\\?",\\?"hidden\\?"/g;
        let m: RegExpExecArray | null;
        while ((m = re.exec(html))) {
          const text = m[2]
            .replace(/\\+"/g, '"')
            .replace(/\\+u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
            .replace(/\\+[nr]/g, " ")
            .replace(/\\+\//g, "/")
            .trim();
          if (text) pageDesc.set(m[1], text);
        }
      } catch {}
    }

    // Globálna vzácnosť (verejný endpoint bez kľúča).
    const percent = new Map<string, number>();
    try {
      const g = await fetchJson<{ achievementpercentages?: { achievements?: { name: string; percent: number | string }[] } }>(
        `https://api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/?gameid=${appId}`
      );
      for (const a of g.achievementpercentages?.achievements ?? []) percent.set(a.name, Number(a.percent));
    } catch {}

    return NextResponse.json({
      playerOk,
      achievements: defs.map((d) => ({
        id: d.name,
        name: d.displayName,
        description: d.description || playerDesc.get(d.name) || pageDesc.get(d.name) || "",
        percent: percent.has(d.name) ? Math.round((percent.get(d.name) as number) * 10) / 10 : null,
        hidden: !!d.hidden,
        icon: d.icon,
        iconLocked: d.icongray,
        steamUnlocked: unlocked.has(d.name),
        unlockTime: unlocked.get(d.name) || null,
      })),
    });
  } catch (e) {
    return failFrom(e);
  }
}
