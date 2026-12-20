import { NextRequest, NextResponse } from "next/server";
import { fail } from "@/lib/steam";

type Video = {
  id: string; title: string; channel: string; avatar: string; views: string; published: string; length: string; description: string;
};

const runs = (o: { runs?: { text: string }[]; simpleText?: string } | undefined) =>
  o?.simpleText ?? o?.runs?.map((r) => r.text).join("") ?? "";

function collect(o: unknown, out: Record<string, any>[]) {
  if (Array.isArray(o)) o.forEach((x) => collect(x, out));
  else if (o && typeof o === "object") {
    const r = (o as Record<string, any>).videoRenderer;
    if (r?.videoId) out.push(r);
    for (const v of Object.values(o)) collect(v, out);
  }
}

// Video guidy z YouTube vyhľadávania (bez API kľúča: číta sa verejná stránka s výsledkami).
export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") || "").trim().slice(0, 160);
  const hl = ["en", "de", "ru", "es", "sk"].includes(req.nextUrl.searchParams.get("hl") || "")
    ? (req.nextUrl.searchParams.get("hl") as string)
    : "en";
  if (q.length < 2) return fail("bad_params", 400);

  try {
    const res = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&hl=${hl}`, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0 Safari/537.36",
        "Accept-Language": `${hl},en;q=0.8`,
      },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return fail("yt_unavailable", 502);
    const html = await res.text();
    const m = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
    if (!m) return fail("yt_unavailable", 502);
    const found: Record<string, any>[] = [];
    collect(JSON.parse(m[1]), found);

    const seen = new Set<string>();
    const videos: Video[] = [];
    for (const v of found) {
      if (seen.has(v.videoId)) continue;
      seen.add(v.videoId);
      videos.push({
        id: v.videoId,
        title: runs(v.title),
        channel: runs(v.ownerText),
        avatar:
          v.channelThumbnailSupportedRenderers?.channelThumbnailWithLinkRenderer?.thumbnail?.thumbnails?.[0]?.url ??
          v.avatar?.decoratedAvatarViewModel?.avatar?.avatarViewModel?.image?.sources?.[0]?.url ??
          "",
        views: runs(v.viewCountText),
        published: runs(v.publishedTimeText),
        length: runs(v.lengthText),
        description: (v.detailedMetadataSnippets ?? []).map((s: any) => runs(s.snippetText)).join(" ").slice(0, 240),
      });
      if (videos.length >= 10) break;
    }
    return NextResponse.json(
      { videos },
      { headers: { "Cache-Control": videos.length ? "public, s-maxage=21600, stale-while-revalidate=86400" : "no-store" } }
    );
  } catch {
    return fail("yt_unavailable", 502);
  }
}
