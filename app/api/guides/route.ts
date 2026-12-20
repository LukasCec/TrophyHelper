import { NextRequest, NextResponse } from "next/server";
import { decodeEntities, fail, failFrom, fetchText } from "@/lib/steam";

type Guide = {
  id: string; title: string; author: string; description: string; rating: number; image: string; text?: string;
};

async function list(appId: string, q: string, lang: string): Promise<Guide[]> {
  const html = await fetchText(
    `https://steamcommunity.com/app/${appId}/guides/?searchText=${encodeURIComponent(q)}&browsefilter=trend&l=${lang}`
  );
  const guides: Guide[] = [];
  const seen = new Set<string>();
  for (const part of html.split('class="workshopItemCollectionContainer"').slice(1)) {
    const id = part.match(/filedetails\/\?id=(\d+)/)?.[1];
    const title = part.match(/class="workshopItemTitle">([\s\S]*?)<\/div>/)?.[1];
    if (!id || !title || seen.has(id)) continue;
    seen.add(id);
    guides.push({
      id,
      title: decodeEntities(title),
      author: decodeEntities(part.match(/class="workshopItemAuthorName">([\s\S]*?)<\/span>/)?.[1] ?? ""),
      description: decodeEntities(part.match(/class="workshopItemShortDesc">([\s\S]*?)<\/div>/)?.[1] ?? "").slice(0, 220),
      rating: Number(part.match(/fileRating"[^>]*\/(\d)-star/)?.[1] ?? 0),
      image: part.match(/workshopItemPreviewImage"\s+src="([^"]+)"/)?.[1]?.replace(/&amp;/g, "&") ?? "",
    });
  }
  return guides;
}

async function guideText(id: string, lang: string): Promise<string | null> {
  try {
    const res = await fetch(`https://steamcommunity.com/sharedfiles/filedetails/?id=${id}&l=${lang}`, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0 Safari/537.36" },
      cache: "no-store",
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return null;
    const html = await res.text();
    const body = html.split('class="subSection detailBox"').slice(1).map((x) => x.replace(/^[^<]*>/, "")).join(" ") || html;
    return decodeEntities(body.replace(/<br\s*\/?>/gi, " ").replace(/<\/(div|p|li|h\d)>/gi, " ")).slice(0, 120_000);
  } catch {
    return null;
  }
}

/**
 * index=1: texty najlepších guidov hry (jeden balík na hru). Klient v ňom hľadá achievementy sám,
 * takže Steam dostane len pár požiadaviek na hru a deň (odpoveď sa drží v cache na CDN).
 * inak: bežný zoznam guidov podľa hľadaného výrazu.
 */
export async function GET(req: NextRequest) {
  const appId = req.nextUrl.searchParams.get("appId") || "";
  const q = (req.nextUrl.searchParams.get("q") || "").trim().slice(0, 120);
  const l = req.nextUrl.searchParams.get("lang") || "";
  const lang = ["english", "german", "russian", "spanish"].includes(l) ? l : "english";
  if (!/^\d{1,9}$/.test(appId)) return fail("bad_params", 400);

  try {
    if (req.nextUrl.searchParams.get("index") !== "1") {
      const guides = (await list(appId, q, lang)).slice(0, 8);
      return NextResponse.json({ guides }, { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } });
    }

    const [a, b] = await Promise.all([list(appId, "achievement", lang), list(appId, "100%", lang).catch(() => [])]);
    const pool = new Map<string, Guide>();
    for (const g of [...a, ...b]) if (!pool.has(g.id)) pool.set(g.id, g);
    const ranked = [...pool.values()].sort((x, y) => y.rating - x.rating).slice(0, 8);

    let next = 0, failed = 0;
    await Promise.all(
      [0, 1].map(async () => {
        while (next < ranked.length) {
          const g = ranked[next++];
          g.text = (await guideText(g.id, lang)) ?? undefined;
          if (g.text === undefined) failed++;
        }
      })
    );
    const guides = ranked.filter((g) => g.text);
    // úplný neúspech sa necachuje
    const bad = ranked.length > 0 && guides.length === 0;
    return NextResponse.json(
      { guides, total: ranked.length, failed },
      { headers: { "Cache-Control": bad ? "no-store" : "public, s-maxage=86400, stale-while-revalidate=604800" } }
    );
  } catch (e) {
    return failFrom(e);
  }
}
