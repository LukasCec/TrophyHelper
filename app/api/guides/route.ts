import { NextRequest, NextResponse } from "next/server";
import { decodeEntities, fail, failFrom, fetchText } from "@/lib/steam";

type Guide = { id: string; title: string; author: string; description: string; rating: number; image: string };

// Najlepšie komunitné guidy hry zo Steamu (voliteľne podľa hľadaného výrazu).
export async function GET(req: NextRequest) {
  const appId = req.nextUrl.searchParams.get("appId") || "";
  const q = (req.nextUrl.searchParams.get("q") || "").trim().slice(0, 120);
  const l = req.nextUrl.searchParams.get("lang") || "";
  const lang = ["english", "german", "russian", "spanish"].includes(l) ? l : "english";
  if (!/^\d{1,9}$/.test(appId)) return fail("bad_params", 400);

  try {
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
      if (guides.length >= 8) break;
    }
    return NextResponse.json(
      { guides },
      { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } }
    );
  } catch (e) {
    return failFrom(e);
  }
}
