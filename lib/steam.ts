// Pomocné funkcie pre server (API routes).
import type { NextRequest } from "next/server";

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
  constructor(status: number) {
    super(
      status === 401 || status === 403
        ? "Steam odmietol požiadavku (neplatný API kľúč alebo súkromný profil)."
        : status === 400
        ? "Steam vrátil chybu 400 (nesprávne parametre alebo hra bez dát)."
        : `Steam vrátil HTTP ${status}`
    );
    this.status = status;
  }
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
