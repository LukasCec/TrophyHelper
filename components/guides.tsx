"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ExternalLink, RefreshCw, Search, Star, X } from "lucide-react";
import clsx from "clsx";
import { LANGS, useI18n, type Dict } from "@/lib/i18n";
import { Button, Input, overlay } from "@/components/ui";
import { findName, snippetAround } from "@/lib/guidematch";

type Guide = { id: string; title: string; author: string; description: string; rating: number; image: string; snippet?: string };
type Result = { status: "loading" | "done" | "error"; guides: Guide[]; error?: string };

// Cache výsledkov počas session, aby sa Steam zbytočne nezaťažoval.
const cache = new Map<string, Guide[]>();
// balík textov najlepších guidov hry (jeden na hru a jazyk)
const indexes = new Map<string, Promise<(Guide & { text: string })[]>>();

function loadIndex(appId: number, lang: string) {
  const key = `${appId}|${lang}`;
  let p = indexes.get(key);
  if (!p) {
    p = fetch(`/api/guides?v=3&index=1&appId=${appId}&lang=${lang}`)
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok || (j.total > 0 && j.guides.length === 0)) throw new Error(j.code || "busy");
        return j.guides as (Guide & { text: string })[];
      })
      .catch((e) => {
        indexes.delete(key); // nabudúce skúsiť znova
        throw e;
      });
    indexes.set(key, p);
  }
  return p;
}

export function GuidesDialog({
  appId, gameName, query, mention, title, trigger,
}: {
  appId: number;
  gameName: string;
  query: string;
  /** názov achievementu: hľadá sa jeho zmienka v texte guidov */
  mention?: string;
  title: string;
  trigger: React.ReactNode;
}) {
  const { t, lang } = useI18n();
  const steamLang = LANGS[lang].steam;
  const [open, setOpen] = React.useState(false);
  const [q, setQ] = React.useState(query);
  const [res, setRes] = React.useState<Result>({ status: "loading", guides: [] });
  const seq = React.useRef(0);

  const run = React.useCallback(
    async (text: string, byMention: boolean) => {
      const key = `${appId}|${steamLang}|${byMention ? "m:" : "q:"}${text}`;
      const mine = ++seq.current;
      const hit = cache.get(key);
      if (hit) return setRes({ status: "done", guides: hit });
      setRes({ status: "loading", guides: [] });
      try {
        let guides: Guide[];
        if (byMention) {
          const idx = await loadIndex(appId, steamLang);
          guides = [];
          for (const g of idx) {
            const at = findName(g.text, text);
            if (at < 0) continue;
            const { text: body, ...rest } = g;
            guides.push({ ...rest, snippet: snippetAround(body, at, text.length) });
          }
          guides = guides.sort((a, b) => b.rating - a.rating).slice(0, 6);
        } else {
          const r = await fetch(`/api/guides?appId=${appId}&q=${encodeURIComponent(text)}&lang=${steamLang}`);
          const j = await r.json();
          if (!r.ok) throw new Error(j.code || "error");
          guides = j.guides;
        }
        cache.set(key, guides);
        if (mine === seq.current) setRes({ status: "done", guides });
      } catch (e) {
        if (mine === seq.current) setRes({ status: "error", guides: [], error: (e as Error).message });
      }
    },
    [appId, steamLang]
  );

  const topic = q.trim();
  const phrase = `${gameName} ${topic}${/achievement/i.test(topic) ? "" : " achievement"} guide`;
  const links = [
    { label: t("guidesVideo"), url: `https://www.youtube.com/results?search_query=${encodeURIComponent(phrase)}` },
    { label: t("guidesSteamAll"), url: `https://steamcommunity.com/app/${appId}/guides/?searchText=${encodeURIComponent(topic)}` },
    { label: t("guidesGoogle"), url: `https://www.google.com/search?q=${encodeURIComponent(phrase)}` },
  ];

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setQ(mention ?? query);
          run(mention ?? query, !!mention);
        }
      }}
    >
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className={overlay} />
        <Dialog.Content className="pop fixed left-1/2 top-1/2 z-50 flex max-h-[85vh] w-[min(94vw,40rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-border-strong bg-surface shadow-2xl">
          <div className="flex items-start gap-3 border-b border-border p-5 pb-4">
            <div className="min-w-0 flex-1">
              <Dialog.Title className="truncate text-base font-semibold">{title}</Dialog.Title>
              <Dialog.Description className="mt-0.5 text-[13px] text-subtle">{t("guidesHint")}</Dialog.Description>
            </div>
            <Dialog.Close className="rounded-md p-1 text-subtle hover:bg-hover hover:text-foreground" aria-label="Close">
              <X className="size-4" />
            </Dialog.Close>
          </div>

          <form
            className="flex gap-2 px-5 pt-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (topic) run(topic, !!mention && topic === mention);
            }}
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-subtle" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("guidesSearchPlaceholder")} className="pl-8" />
            </div>
            <Button variant="primary">{t("searchBtn")}</Button>
          </form>

          <div className="min-h-32 flex-1 overflow-y-auto px-5 py-4">
            {res.status === "loading" && (
              <div className="grid h-28 place-items-center text-subtle"><RefreshCw className="size-5 animate-spin" /></div>
            )}
            {res.status === "error" && <p className="py-8 text-center text-subtle">{t("guidesError")}</p>}
            {res.status === "done" && res.guides.length === 0 && <p className="py-8 text-center text-subtle">{t("guidesNone")}</p>}
            {res.status === "done" && res.guides.length > 0 && (
              <ul className="flex flex-col gap-2.5">
                {res.guides.map((g) => (
                  <li key={g.id}>
                    <a
                      href={`https://steamcommunity.com/sharedfiles/filedetails/?id=${g.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="flex gap-3 rounded-lg border border-border p-3 transition-colors hover:border-border-strong hover:bg-hover/60"
                    >
                      {g.image && <img src={g.image} alt="" loading="lazy" className="size-14 shrink-0 rounded-md bg-hover object-cover" />}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-medium leading-snug">{g.title}</div>
                          <ExternalLink className="mt-0.5 size-3.5 shrink-0 text-subtle" />
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-xs text-subtle">
                          {g.author && <span className="truncate">{t("guidesBy", { a: g.author })}</span>}
                          {g.rating > 0 && (
                            <span className="inline-flex shrink-0 items-center gap-0.5 text-amber-500" title={`${g.rating}/5`}>
                              {Array.from({ length: 5 }, (_, i) => (
                                <Star key={i} className={clsx("size-3", i < g.rating ? "fill-current" : "opacity-30")} />
                              ))}
                            </span>
                          )}
                        </div>
                        {g.snippet ? (
                          <p className="mt-1.5 line-clamp-4 border-l-2 border-accent/60 pl-2 text-[13px]">{g.snippet}</p>
                        ) : (
                          g.description && <p className="mt-1 line-clamp-2 text-[13px] text-subtle">{g.description}</p>
                        )}
                      </div>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-border px-5 py-3 text-[13px]">
            {links.map((l) => (
              <a key={l.label} href={l.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-subtle transition-colors hover:text-foreground">
                <ExternalLink className="size-3.5" /> {l.label}
              </a>
            ))}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export type { Dict };
