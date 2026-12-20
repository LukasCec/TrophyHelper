// Pomocné funkcie pre server (API routes).
import { NextResponse, type NextRequest } from "next/server";

export const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

export async function fetchText(url: string): Promise<string> {
  const res = await fetch(url, { headers: { "User-Agent": UA }, cache: "no-store" });
  if (!res.ok) throw new SteamHttpError(res.status);
  return res.text();
}

export async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { "User-Agent": UA }, cache: "no-store" });
  if (!res.ok) throw new SteamHttpError(res.status);
  return (await res.json()) as T;
}

export class SteamHttpError extends Error {
  status: number;
  code: string;
  constructor(status: number) {
    super(`Steam HTTP ${status}`);
    this.status = status;
    this.code = status === 401 || status === 403 ? "steam_denied" : status === 400 ? "steam_400" : "steam_http";
  }
}

/** Chyba pre klienta: len strojový kód, preklad rieši UI. */
export function fail(code: string, status: number) {
  return NextResponse.json({ code }, { status });
}
export function failFrom(e: unknown) {
  return fail(e instanceof SteamHttpError ? e.code : "steam_http", 502);
}

/** Kľúč z hlavičky (zadáva sa v UI a drží v localStorage) alebo z .env.local. */
export function getKey(req: NextRequest): string {
  return (req.headers.get("x-steam-key") || process.env.STEAM_API_KEY || "").trim();
}

export function tag(block: string, name: string): string {
  const m = block.match(
    new RegExp(`<${name}>\\s*(?:<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>|([\\s\\S]*?))\\s*</${name}>`, "i")
  );
  return m ? (m[1] ?? m[2] ?? "").trim() : "";
}

export const isSteamId64 = (s: string) => /^7656119\d{10}$/.test(s);

export function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
