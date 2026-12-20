import type { Achievement } from "@/lib/store";

export const TAGS = ["missable", "grind", "collectible", "challenge", "ngplus", "online"] as const;
export type Tag = (typeof TAGS)[number];

const RULES: Record<Tag, RegExp> = {
  missable: /missable|point of no return|permanently|cannot be (re)?obtained|can'?t be undone|before (you )?(finish|complete|leave|start|progress|advance|choosing|making)|only (once|one chance)/i,
  grind: /\b([1-9]\d{2,}|\d{1,3}(,\d{3})+)\b/,
  collectible: /\b(collect|find all|all (of )?the (collectibles|items|secrets|hidden|chests|artifacts|upgrades|trophies)|every (collectible|item|secret|chest|upgrade))\b|100%/i,
  challenge: /without (dying|taking|being|using|losing|getting)|no[- ]?(damage|hit|death|deaths|kills?)|flawless|deathless|ironman|permadeath|speedrun|under \d+ ?(minutes?|mins?|hours?|seconds?)|\bon (hard|harder|hardest|nightmare|insane|expert|master|legendary|veteran)\b|difficulty/i,
  ngplus: /new game ?\+|\bng\+|second playthrough|another playthrough|new game plus|replay|second time/i,
  online: /\b(online|multiplayer|co-?op|pvp|ranked|matchmaking|lobby|versus|with (a )?friends?)\b/i,
};

/** Návrh štítkov z textu achievementu (spoľahlivé pre anglické popisy). */
export function suggestTags(text: string): Tag[] {
  return TAGS.filter((t) => RULES[t].test(text));
}

/** Uložené štítky: bežný názov = zvolený ručne, "!názov" = zamietnutý návrh. */
export function splitTags(stored: string[] | undefined, a: Pick<Achievement, "name" | "description">) {
  const manual = (stored ?? []).filter((x): x is Tag => (TAGS as readonly string[]).includes(x));
  const dismissed = new Set((stored ?? []).filter((x) => x.startsWith("!")).map((x) => x.slice(1)));
  const suggested = suggestTags(`${a.name} ${a.description}`).filter((t) => !manual.includes(t) && !dismissed.has(t));
  return { manual, suggested, all: [...manual, ...suggested] };
}

export const GROUPS = ["missable", "quick", "collectible", "ngplus", "challenge", "online", "grind", "other"] as const;
export type Group = (typeof GROUPS)[number];

export function planGroup(tags: Tag[], percent?: number | null): Group {
  if (tags.includes("missable")) return "missable";
  const heavy = tags.some((t) => ["grind", "challenge", "ngplus", "online", "collectible"].includes(t));
  if (!heavy && (percent ?? 0) >= 25) return "quick";
  if (tags.includes("collectible")) return "collectible";
  if (tags.includes("ngplus")) return "ngplus";
  if (tags.includes("challenge")) return "challenge";
  if (tags.includes("online")) return "online";
  if (tags.includes("grind")) return "grind";
  return "other";
}
