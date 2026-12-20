"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ExternalLink, MoreVertical, RefreshCw, Search, Star, X } from "lucide-react";
import clsx from "clsx";
import { LANGS, useI18n, type Dict } from "@/lib/i18n";
import { Button, Input, Menu, MenuLink, overlay } from "@/components/ui";
import { findName, snippetAround } from "@/lib/guidematch";

type Guide = { id: string; title: string; author: string; description: string; rating: number; image: string; snippet?: string };
type Video = { id: string; title: string; channel: string; avatar: string; views: string; published: string; length: string; description: string };
type VideoRes = { status: "loading" | "done" | "error"; videos: Video[] };
const videoCache = new Map<string, Video[]>();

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
  const [vids, setVids] = React.useState<VideoRes>({ status: "loading", videos: [] });
  const [playing, setPlaying] = React.useState<string | null>(null);
  const vseq = React.useRef(0);

  const loadVideos = React.useCallback(
    async (text: string) => {
      const phrase = `${gameName} ${text}${/achievement/i.test(text) ? "" : " achievement"} guide`;
      const key = `${lang}|${phrase}`;
      const mine = ++vseq.current;
      setPlaying(null);
      const hit = videoCache.get(key);
      if (hit) return setVids({ status: "done", videos: hit });
      setVids({ status: "loading", videos: [] });
      try {
        const r = await fetch(`/api/youtube?q=${encodeURIComponent(phrase)}&hl=${lang}`);
        const j = await r.json();
        if (!r.ok) throw new Error(j.code || "error");
        videoCache.set(key, j.videos);
        if (mine === vseq.current) setVids({ status: "done", videos: j.videos });
      } catch {
        if (mine === vseq.current) setVids({ status: "error", videos: [] });
      }
    },
    [gameName, lang]
  );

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
          loadVideos(mention ?? query);
        }
      }}
    >
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className={overlay} />
        <Dialog.Content className="pop fixed left-1/2 top-1/2 z-50 flex max-h-[85vh] w-[min(94vw,56rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-border-strong bg-surface shadow-2xl">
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
              if (topic) {
                run(topic, !!mention && topic === mention);
                loadVideos(topic);
              }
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
          
            <h3 className="mb-3 mt-6 text-[13px] font-medium">{t("ytTitle")}</h3>
            {vids.status === "loading" && (
              <div className="grid h-24 place-items-center text-subtle"><RefreshCw className="size-5 animate-spin" /></div>
            )}
            {vids.status === "error" && <p className="py-4 text-subtle">{t("ytError")}</p>}
            {vids.status === "done" && vids.videos.length === 0 && <p className="py-4 text-subtle">{t("ytNone")}</p>}
            {vids.videos.length > 0 && (
              <ul className="flex flex-col gap-5">
                {vids.videos.map((v) => (
                  <li key={v.id} className="flex flex-col gap-3 sm:flex-row sm:gap-4">
                    <div className="relative aspect-video w-full shrink-0 overflow-hidden rounded-xl bg-hover sm:w-64">
                      {playing === v.id ? (
                        <iframe
                          src={`https://www.youtube-nocookie.com/embed/${v.id}?autoplay=1&rel=0`}
                          title={v.title}
                          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                          allowFullScreen
                          className="absolute inset-0 size-full"
                        />
                      ) : (
                        <button onClick={() => setPlaying(v.id)} className="group absolute inset-0 block size-full" aria-label={v.title}>
                          <img src={`https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`} alt="" loading="lazy" className="size-full object-cover" />
                          {v.length && (
                            <span className="absolute bottom-1.5 right-1.5 rounded bg-black/80 px-1 py-px text-xs font-medium tabular-nums text-white">{v.length}</span>
                          )}
                        </button>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <button onClick={() => setPlaying(v.id)} className="text-left text-base font-medium leading-snug hover:underline">{v.title}</button>
                        <Menu
                          trigger={
                            <button aria-label={t("ytMore")} className="grid size-8 shrink-0 place-items-center rounded-full text-subtle hover:bg-hover hover:text-foreground">
                              <MoreVertical className="size-4" />
                            </button>
                          }
                        >
                          <MenuLink href={`https://www.youtube.com/watch?v=${v.id}`}>
                            <ExternalLink className="size-3.5 text-subtle" /> {t("ytOpen")}
                          </MenuLink>
                        </Menu>
                      </div>
                      <div className="mt-1 text-xs text-subtle">{[v.views, v.published].filter(Boolean).join(" • ")}</div>
                      <div className="mt-2.5 flex items-center gap-2 text-xs text-subtle">
                        {v.avatar ? (
                          <img src={v.avatar} alt="" loading="lazy" className="size-6 rounded-full" />
                        ) : (
                          <span className="size-6 rounded-full bg-hover" />
                        )}
                        <span className="truncate">{v.channel}</span>
                      </div>
                      {v.description && <p className="mt-2.5 line-clamp-2 text-xs text-subtle">{v.description}</p>}
                    </div>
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
