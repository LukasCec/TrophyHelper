import { NextRequest, NextResponse } from "next/server";
import { decodeEntities, fail, failFrom, fetchText } from "@/lib/steam";

type Guide = {
  id: string; title: string; author: string; description: string; rating: number; image: string; snippet?: string;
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

const norm = (s: string) => s.toLowerCase().replace(/[’'`]/g, "'").replace(/\s+/g, " ");

const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Pozícia názvu achievementu v texte. Krátke / jednoslovné názvy ("Protected", "Blessed") sú bežné slová,
 * preto sa pri nich vyžaduje presný zápis (veľké písmeno) a celé slovo, nech sa nechytajú náhodné vety.
 */
function findName(text: string, name: string): number {
  const short = name.split(/\s+/).length < 2 || name.length < 12;
  if (short) {
    const m = new RegExp(`(?<![\\p{L}\\p{N}])${esc(name)}(?![\\p{L}\\p{N}])`, "u").exec(text);
    return m ? m.index : -1;
  }
  return norm(text).indexOf(norm(name));
}

/** Nájde v texte guidu zmienku o achievemente a vráti okolitý úryvok. */
async function mention(g: Guide, name: string, lang: string): Promise<Guide | null> {
  try {
    const ctl = AbortSignal.timeout(6000);
    const res = await fetch(`https://steamcommunity.com/sharedfiles/filedetails/?id=${g.id}&l=${lang}`, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0 Safari/537.36" },
      cache: "no-store",
      signal: ctl,
    });
    if (!res.ok) return null;
    const html = await res.text();
    const body = html.split('class="subSection detailBox"').slice(1).map((x) => x.replace(/^[^<]*>/, "")).join(" ") || html;
    const text = decodeEntities(body.replace(/<br\s*\/?>/gi, " ").replace(/<\/(div|p|li|h\d)>/gi, " "));
    const at = findName(text, name);
    if (at < 0) return null;
    const from = Math.max(0, at - 120);
    const snippet = (from > 0 ? "…" : "") + text.slice(from, at + name.length + 280).trim() + "…";
    return { ...g, snippet };
  } catch {
    return null;
  }
}

// Guidy hry zo Steamu. S `mention` hľadá v texte najlepších guidov zmienku o konkrétnom achievemente.
export async function GET(req: NextRequest) {
  const appId = req.nextUrl.searchParams.get("appId") || "";
  const q = (req.nextUrl.searchParams.get("q") || "").trim().slice(0, 120);
  const name = (req.nextUrl.searchParams.get("mention") || "").trim().slice(0, 120);
  const l = req.nextUrl.searchParams.get("lang") || "";
  const lang = ["english", "german", "russian", "spanish"].includes(l) ? l : "english";
  if (!/^\d{1,9}$/.test(appId)) return fail("bad_params", 400);

  try {
    let guides: Guide[];
    if (name.length >= 3) {
      const [a, b, c] = await Promise.all([
        list(appId, name, lang).catch(() => []),
        list(appId, "achievement", lang).catch(() => []),
        list(appId, "100%", lang).catch(() => []),
      ]);
      const pool = new Map<string, Guide>();
      for (const g of [...a, ...b, ...c]) if (!pool.has(g.id)) pool.set(g.id, g);
      const found = (await Promise.all([...pool.values()].slice(0, 14).map((g) => mention(g, name, lang)))).filter(
        (g): g is Guide => !!g
      );
      guides = found.sort((x, y) => y.rating - x.rating).slice(0, 6);
    } else {
      guides = (await list(appId, q, lang)).slice(0, 8);
    }
    return NextResponse.json(
      { guides },
      { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } }
    );
  } catch (e) {
    return failFrom(e);
  }
}
