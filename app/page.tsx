"use client";

import { useEffect, useMemo, useState } from "react";
import * as ToggleGroup from "@radix-ui/react-toggle-group";
import clsx from "clsx";
import {
  AlertCircle, BookOpen, Check, CheckCheck, ChevronDown, EyeOff, ExternalLink, KeyRound, LayoutDashboard,
  Library as LibraryIcon, LogOut, Plus, RefreshCw, Search, Trophy, Undo2, X,
} from "lucide-react";
import { useStore, type Game, type Achievement, type Profile } from "@/lib/store";
import { LANGS, useI18n, type Dict } from "@/lib/i18n";
import { Bar, Button, Check2, ConfirmDialog, Input, KeyDialog, LangMenu, Menu, MenuLink, Tip } from "@/components/ui";

const header = (id: number) => `https://cdn.akamai.steamstatic.com/steam/apps/${id}/header.jpg`;
const google = (q: string) => `https://www.google.com/search?q=${encodeURIComponent(q)}`;
const KEY_RE = /^[A-Fa-f0-9]{32}$/;

function gameGuides(game: Game) {
  return [
    { label: "Steam Guides", url: `https://steamcommunity.com/app/${game.appId}/guides/` },
    { label: "TrueSteamAchievements", url: `https://truesteamachievements.com/searchresults.aspx?search=${encodeURIComponent(game.name)}` },
    { label: "SteamHunters", url: `https://steamhunters.com/apps/${game.appId}/achievements` },
    { label: "Completionist.me", url: `https://completionist.me/steam/app/${game.appId}` },
    { label: "Google", url: google(`${game.name} 100% achievement guide`) },
  ];
}

type DoneMap = Record<number, Record<string, true>>;
type AchMap = Record<number, { list: Achievement[] }>;

function progress(appId: number, achievements: AchMap, done: DoneMap) {
  const list = achievements[appId]?.list ?? [];
  const d = done[appId] ?? {};
  const n = list.filter((a) => d[a.id]).length;
  return { done: n, total: list.length, pct: list.length ? Math.round((n / list.length) * 100) : 0 };
}

export default function Home() {
  const { state, update, reset, ready } = useStore();
  const { t, lang } = useI18n();
  const [input, setInput] = useState("");
  const [keyInput, setKeyInput] = useState("");
  const [serverKey, setServerKey] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [view, setView] = useState<"tracked" | "library">("tracked");
  const [activeApp, setActiveApp] = useState<number | null>(null);

  useEffect(() => {
    fetch("/api/config").then((r) => r.json()).then((j) => setServerKey(!!j.serverKey)).catch(() => {});
  }, []);

  const { profile, library, tracked, achievements, done } = state;
  const gameById = useMemo(() => new Map(library.map((x) => [x.appId, x])), [library]);

  async function api<R>(url: string, key = state.apiKey): Promise<R> {
    const r = await fetch(url, { headers: { "x-steam-key": key } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const k = `err.${j.code}` as keyof Dict;
      const msg = j.code ? t(k) : "";
      throw new Error(msg && msg !== k ? msg : t("err.unknown"));
    }
    return j as R;
  }

  async function loadLibrary(p: Profile, key = state.apiKey) {
    const { games } = await api<{ games: Game[] }>(`/api/games?steamId=${p.steamId}`, key);
    update((s) => ({ ...s, library: games, libraryFetchedAt: Date.now() }));
  }

  async function connect(e?: React.FormEvent) {
    e?.preventDefault();
    if (!input.trim()) return;
    const key = (keyInput || state.apiKey).trim();
    if (!serverKey && !KEY_RE.test(key)) {
      setError(t("invalidKey"));
      return;
    }
    setBusy(true);
    setError("");
    try {
      update((s) => ({ ...s, apiKey: key }));
      const r = await api<Omit<Profile, "input">>(`/api/resolve?input=${encodeURIComponent(input.trim())}`, key);
      const p: Profile = { steamId: r.steamId, name: r.name, avatar: r.avatar, url: r.url, input: input.trim() };
      const changed = state.profile?.steamId !== p.steamId;
      update((s) => (changed ? { ...s, profile: p, library: [], tracked: [], achievements: {}, done: {} } : { ...s, profile: p }));
      await loadLibrary(p, key);
      setView("library");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function refreshLibrary() {
    if (!profile) return;
    setBusy(true);
    setError("");
    try {
      await loadLibrary(profile);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function fetchAchievements(appId: number) {
    if (!profile) return;
    const r = await api<{ achievements: Achievement[] }>(
      `/api/achievements?steamId=${profile.steamId}&appId=${appId}&lang=${LANGS[lang].steam}`
    );
    update((s) => {
      const d = { ...(s.done[appId] || {}) };
      for (const a of r.achievements) if (a.steamUnlocked) d[a.id] = true;
      return {
        ...s,
        achievements: { ...s.achievements, [appId]: { list: r.achievements, fetchedAt: Date.now() } },
        done: { ...s.done, [appId]: d },
      };
    });
  }

  async function toggleTrack(appId: number) {
    if (tracked.includes(appId)) {
      update((s) => ({ ...s, tracked: s.tracked.filter((x) => x !== appId) }));
      if (activeApp === appId) setActiveApp(null);
      return;
    }
    update((s) => ({ ...s, tracked: [...s.tracked, appId] }));
    if (!achievements[appId]) {
      try {
        await fetchAchievements(appId);
      } catch (err) {
        setError(`${gameById.get(appId)?.name ?? appId}: ${(err as Error).message}`);
        update((s) => ({ ...s, tracked: s.tracked.filter((x) => x !== appId) }));
      }
    }
  }

  function logout() {
    reset();
    setInput("");
    setActiveApp(null);
    setView("tracked");
  }

  if (!ready) return null;

  /* ---------- Úvodná obrazovka ---------- */
  if (!profile) {
    return (
      <main className="relative grid min-h-screen place-items-center px-5">
        <div className="absolute right-4 top-4"><LangMenu /></div>
        <div className="w-full max-w-md">
          <div className="mb-6 grid size-10 place-items-center rounded-lg border border-border-strong bg-surface">
            <Trophy className="size-5" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">TrophyHelper</h1>
          <p className="mt-2 leading-relaxed text-subtle">{t("tagline")}</p>

          <form onSubmit={connect} className="mt-8 flex flex-col gap-3">
            <Input autoFocus value={input} onChange={(e) => setInput(e.target.value)} placeholder={t("urlPlaceholder")} />
            {!serverKey && (
              <Input
                type="password"
                autoComplete="off"
                value={keyInput || state.apiKey}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder={t("keyPlaceholder")}
              />
            )}
            <Button variant="primary" disabled={busy || !input.trim()}>
              {busy && <RefreshCw className="size-4 animate-spin" />}
              {busy ? t("loading") : t("connect")}
            </Button>
          </form>

          {error && <ErrorBanner msg={error} onClose={() => setError("")} className="mt-4" />}

          <p className="mt-6 text-[13px] leading-relaxed text-subtle">
            {t("hintPublic")}
            {!serverKey && (
              <>
                {" "}{t("hintKeyPre")}{" "}
                <a className="text-foreground underline underline-offset-2" href="https://steamcommunity.com/dev/apikey" target="_blank" rel="noreferrer">
                  steamcommunity.com/dev/apikey
                </a>{" "}
                {t("hintKeyPost")}
              </>
            )}
          </p>
        </div>
      </main>
    );
  }

  const active = activeApp ? gameById.get(activeApp) : null;
  const navBtn = (on: boolean) =>
    clsx(
      "flex h-9 items-center gap-2.5 rounded-md px-2.5 text-left font-medium transition-colors",
      on ? "bg-hover text-foreground" : "text-subtle hover:bg-hover hover:text-foreground"
    );

  return (
    <div className="min-h-screen md:grid md:grid-cols-[264px_1fr]">
      <aside className="flex flex-col gap-4 border-b border-border p-4 md:sticky md:top-0 md:h-screen md:border-b-0 md:border-r">
        <div className="flex items-center gap-2 px-1 font-semibold tracking-tight">
          <Trophy className="size-4" /> TrophyHelper
        </div>

        <a href={profile.url} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-md border border-border bg-surface p-2.5 hover:border-border-strong">
          {profile.avatar && <img src={profile.avatar} alt="" className="size-9 rounded-full" />}
          <div className="min-w-0">
            <div className="truncate font-medium">{profile.name}</div>
            <div className="text-xs text-subtle">{t("libraryCount", { n: library.length })}</div>
          </div>
        </a>

        <nav className="flex flex-col gap-0.5">
          <button className={navBtn(view === "tracked" && !activeApp)} onClick={() => { setView("tracked"); setActiveApp(null); }}>
            <LayoutDashboard className="size-4" /> {t("overview")}
          </button>
          <button className={navBtn(view === "library" && !activeApp)} onClick={() => { setView("library"); setActiveApp(null); }}>
            <LibraryIcon className="size-4" /> {t("library")}
          </button>
        </nav>

        <div className="flex min-h-0 flex-1 flex-col">
          <div className="px-2.5 pb-1.5 text-xs font-medium uppercase tracking-wider text-subtle">
            {t("tracked", { n: tracked.length })}
          </div>
          <div className="flex min-h-0 flex-col gap-0.5 overflow-y-auto max-md:max-h-56">
            {tracked.length === 0 && <div className="px-2.5 py-2 text-[13px] text-subtle">{t("noneYet")}</div>}
            {tracked.map((id) => {
              const pr = progress(id, achievements, done);
              return (
                <button
                  key={id}
                  onClick={() => setActiveApp(id)}
                  className={clsx("rounded-md px-2.5 py-2 text-left transition-colors hover:bg-hover", activeApp === id && "bg-hover")}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-[13px]">{gameById.get(id)?.name ?? id}</span>
                    <span className="shrink-0 text-xs tabular-nums text-subtle">{pr.pct}%</span>
                  </div>
                  <Bar value={pr.pct} className="mt-1.5" />
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-0.5 border-t border-border pt-3">
          <Button variant="ghost" size="sm" className="justify-start" onClick={refreshLibrary} disabled={busy}>
            <RefreshCw className={clsx("size-4", busy && "animate-spin")} /> {t("refreshLibrary")}
          </Button>
          {!serverKey && (
            <KeyDialog
              title={t("changeKeyPrompt")}
              placeholder={t("keyPlaceholder")}
              saveLabel={t("save")}
              initial={state.apiKey}
              valid={(v) => KEY_RE.test(v)}
              onSave={(v) => update((s) => ({ ...s, apiKey: v }))}
              trigger={<Button variant="ghost" size="sm" className="justify-start"><KeyRound className="size-4" /> {t("changeKey")}</Button>}
            />
          )}
          <ConfirmDialog
            title={t("logoutConfirm")}
            confirmLabel={t("logout")}
            cancelLabel={t("cancel")}
            onConfirm={logout}
            trigger={<Button variant="danger" size="sm" className="justify-start"><LogOut className="size-4" /> {t("logout")}</Button>}
          />
          <div className="mt-1"><LangMenu /></div>
        </div>
      </aside>

      <main className="min-w-0 px-5 py-8 md:px-10">
        <div className="mx-auto max-w-5xl">
          {error && <ErrorBanner msg={error} onClose={() => setError("")} className="mb-6" />}

          {active ? (
            <GameView
              key={active.appId}
              game={active}
              data={achievements[active.appId]}
              doneMap={done[active.appId] || {}}
              onToggle={(id) =>
                update((s) => {
                  const d = { ...(s.done[active.appId] || {}) };
                  if (d[id]) delete d[id];
                  else d[id] = true;
                  return { ...s, done: { ...s.done, [active.appId]: d } };
                })
              }
              onBulk={(ids, value) =>
                update((s) => {
                  const d = { ...(s.done[active.appId] || {}) };
                  for (const id of ids) {
                    if (value) d[id] = true;
                    else delete d[id];
                  }
                  return { ...s, done: { ...s.done, [active.appId]: d } };
                })
              }
              onSync={async () => {
                setError("");
                try { await fetchAchievements(active.appId); } catch (e) { setError((e as Error).message); }
              }}
              onUntrack={() => toggleTrack(active.appId)}
            />
          ) : view === "library" ? (
            <LibraryView library={library} tracked={tracked} onToggle={toggleTrack} />
          ) : (
            <Overview tracked={tracked} gameById={gameById} achievements={achievements} done={done} open={setActiveApp} goLibrary={() => setView("library")} />
          )}
        </div>
      </main>
    </div>
  );
}

function ErrorBanner({ msg, onClose, className }: { msg: string; onClose: () => void; className?: string }) {
  return (
    <div role="alert" className={clsx("flex items-start gap-2.5 rounded-md border border-danger/40 bg-danger/10 p-3 text-[13px]", className)}>
      <AlertCircle className="mt-0.5 size-4 shrink-0 text-danger" />
      <span className="flex-1">{msg}</span>
      <button onClick={onClose} className="text-subtle hover:text-foreground" aria-label="Close"><X className="size-4" /></button>
    </div>
  );
}

/* ---------- Prehľad ---------- */
function Overview({
  tracked, gameById, achievements, done, open, goLibrary,
}: {
  tracked: number[]; gameById: Map<number, Game>; achievements: AchMap; done: DoneMap;
  open: (id: number) => void; goLibrary: () => void;
}) {
  const { t } = useI18n();
  const totals = tracked.reduce(
    (acc, id) => {
      const p = progress(id, achievements, done);
      return { done: acc.done + p.done, total: acc.total + p.total, complete: acc.complete + (p.total && p.done === p.total ? 1 : 0) };
    },
    { done: 0, total: 0, complete: 0 }
  );

  if (tracked.length === 0)
    return (
      <div className="mx-auto mt-16 flex max-w-sm flex-col items-center text-center">
        <div className="mb-4 grid size-10 place-items-center rounded-lg border border-border-strong bg-surface"><Trophy className="size-5 text-subtle" /></div>
        <h2 className="text-base font-semibold">{t("emptyTitle")}</h2>
        <p className="mt-1.5 text-subtle">{t("emptyText")}</p>
        <Button variant="primary" className="mt-5" onClick={goLibrary}>{t("pickGames")}</Button>
      </div>
    );

  const stats: [string, string][] = [
    [String(tracked.length), t("statGames")],
    [`${totals.done}/${totals.total}`, t("statAch")],
    [String(totals.complete), t("statComplete")],
    [`${totals.total ? Math.round((totals.done / totals.total) * 100) : 0}%`, t("statProgress")],
  ];

  return (
    <>
      <h1 className="mb-6 text-xl font-semibold tracking-tight">{t("overview")}</h1>
      <div className="grid grid-cols-2 divide-border rounded-lg border border-border bg-surface md:grid-cols-4 md:divide-x">
        {stats.map(([v, l], i) => (
          <div key={l} className={clsx("p-4", i < 2 && "max-md:border-b max-md:border-border", i % 2 === 0 && "max-md:border-r max-md:border-border")}>
            <div className="text-2xl font-semibold tabular-nums tracking-tight">{v}</div>
            <div className="mt-0.5 text-xs text-subtle">{l}</div>
          </div>
        ))}
      </div>

      <div className="mt-8 grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-4">
        {tracked.map((id) => {
          const p = progress(id, achievements, done);
          return (
            <button key={id} onClick={() => open(id)} className="overflow-hidden rounded-lg border border-border bg-surface text-left transition-colors hover:border-border-strong">
              <img src={header(id)} alt="" className="aspect-[460/215] w-full object-cover" />
              <div className="p-3.5">
                <div className="truncate font-medium">{gameById.get(id)?.name ?? id}</div>
                <Bar value={p.pct} className="my-2.5" />
                <div className="flex justify-between text-xs tabular-nums text-subtle">
                  <span>{p.done} / {p.total}</span>
                  <span className={p.pct === 100 ? "text-success" : ""}>{p.pct}%</span>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </>
  );
}

/* ---------- Knižnica ---------- */
function LibraryView({ library, tracked, onToggle }: { library: Game[]; tracked: number[]; onToggle: (id: number) => void }) {
  const { t } = useI18n();
  const [q, setQ] = useState("");
  const [onlyTracked, setOnlyTracked] = useState(false);
  const list = library.filter((x) => x.name.toLowerCase().includes(q.toLowerCase()) && (!onlyTracked || tracked.includes(x.appId)));

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-xl font-semibold tracking-tight">
          {t("library")} <span className="ml-1 text-sm font-normal text-subtle">{list.length}</span>
        </h1>
        <SearchBox value={q} onChange={setQ} placeholder={t("searchGame")} />
        <label className="flex cursor-pointer items-center gap-2 text-[13px] text-subtle">
          <Check2 checked={onlyTracked} onCheckedChange={setOnlyTracked} label={t("onlyTracked")} />
          {t("onlyTracked")}
        </label>
      </div>

      <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4">
        {list.map((x) => {
          const on = tracked.includes(x.appId);
          return (
            <button
              key={x.appId}
              onClick={() => onToggle(x.appId)}
              className={clsx(
                "group relative overflow-hidden rounded-lg border bg-surface text-left transition-colors",
                on ? "border-success/60" : "border-border hover:border-border-strong"
              )}
            >
              <img src={header(x.appId)} alt="" loading="lazy" className="aspect-[460/215] w-full object-cover" onError={(e) => ((e.target as HTMLImageElement).style.visibility = "hidden")} />
              <span
                className={clsx(
                  "absolute right-2 top-2 grid size-6 place-items-center rounded-full",
                  on ? "bg-success text-background" : "bg-background/80 text-foreground opacity-0 transition-opacity group-hover:opacity-100"
                )}
                title={on ? t("trackedBadge") : t("trackBadge")}
              >
                {on ? <Check className="size-3.5" strokeWidth={3} /> : <Plus className="size-3.5" />}
              </span>
              <div className="p-3">
                <div className="truncate font-medium">{x.name}</div>
                <div className="mt-0.5 text-xs tabular-nums text-subtle">{x.hours} h</div>
              </div>
            </button>
          );
        })}
      </div>
    </>
  );
}

function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative w-full sm:w-64">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-subtle" />
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="pl-8" />
    </div>
  );
}

/* ---------- Detail hry ---------- */
function GameView({
  game, data, doneMap, onToggle, onBulk, onSync, onUntrack,
}: {
  game: Game;
  data?: { list: Achievement[]; fetchedAt: number };
  doneMap: Record<string, true>;
  onToggle: (id: string) => void;
  onBulk: (ids: string[], value: boolean) => void;
  onSync: () => Promise<void>;
  onUntrack: () => void;
}) {
  const { t, lang } = useI18n();
  const [filter, setFilter] = useState<"all" | "todo" | "done">("all");
  const [q, setQ] = useState("");
  const [syncing, setSyncing] = useState(false);
  const list = data?.list ?? [];
  const doneCount = list.filter((a) => doneMap[a.id]).length;
  const pct = list.length ? Math.round((doneCount / list.length) * 100) : 0;

  const shown = list.filter((a) => {
    if (filter === "done" && !doneMap[a.id]) return false;
    if (filter === "todo" && doneMap[a.id]) return false;
    const s = q.toLowerCase();
    return !s || a.name.toLowerCase().includes(s) || a.description.toLowerCase().includes(s);
  });

  return (
    <>
      <div className="flex flex-col gap-5 sm:flex-row">
        <img src={header(game.appId)} alt="" className="aspect-[460/215] w-full rounded-lg border border-border object-cover sm:w-56" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-semibold tracking-tight">{game.name}</h1>
          <div className="mt-1 text-subtle tabular-nums">{t("achCount", { d: doneCount, t: list.length, p: pct })}</div>
          <Bar value={pct} className="mt-3 h-1.5" />
          <div className="mt-4 flex flex-wrap gap-2">
            <Menu
              align="start"
              trigger={<Button size="sm"><BookOpen className="size-4" /> {t("guides").replace(/:$/, "")} <ChevronDown className="size-3.5 opacity-60" /></Button>}
            >
              {gameGuides(game).map((l) => (
                <MenuLink key={l.label} href={l.url}>
                  <ExternalLink className="size-3.5 text-subtle" /> {l.label}
                </MenuLink>
              ))}
            </Menu>
            <Button size="sm" disabled={syncing} onClick={async () => { setSyncing(true); await onSync(); setSyncing(false); }}>
              <RefreshCw className={clsx("size-4", syncing && "animate-spin")} /> {syncing ? t("syncing") : t("sync")}
            </Button>
            <Button size="sm" variant="danger" onClick={onUntrack}><X className="size-4" /> {t("untrack")}</Button>
          </div>
        </div>
      </div>

      <div className="mb-3 mt-8 flex flex-wrap items-center gap-3">
        <ToggleGroup.Root
          type="single"
          value={filter}
          onValueChange={(v) => v && setFilter(v as typeof filter)}
          className="inline-flex rounded-md border border-border-strong bg-surface p-0.5"
        >
          {(["all", "todo", "done"] as const).map((f) => (
            <ToggleGroup.Item
              key={f}
              value={f}
              className="h-7 rounded px-3 text-[13px] text-subtle transition-colors data-[state=on]:bg-hover data-[state=on]:text-foreground"
            >
              {t(f === "all" ? "fAll" : f === "todo" ? "fTodo" : "fDone")}
            </ToggleGroup.Item>
          ))}
        </ToggleGroup.Root>
        <SearchBox value={q} onChange={setQ} placeholder={t("searchAch")} />
        <div className="ml-auto flex gap-1">
          <Button size="sm" variant="ghost" onClick={() => onBulk(shown.map((a) => a.id), true)}><CheckCheck className="size-4" /> {t("markShown")}</Button>
          <Button size="sm" variant="ghost" onClick={() => onBulk(shown.map((a) => a.id), false)}><Undo2 className="size-4" /> {t("unmarkShown")}</Button>
        </div>
      </div>

      <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
        {shown.map((a) => {
          const d = !!doneMap[a.id];
          return (
            <div key={a.id} className="flex items-center gap-4 px-4 py-3 transition-colors hover:bg-hover/60">
              <img src={a.icon || a.iconLocked} alt="" loading="lazy" className={clsx("size-12 shrink-0 rounded-md", !d && "opacity-50 grayscale")} />
              <div className="min-w-0 flex-1">
                <div className="font-medium">{a.name}</div>
                {a.description ? (
                  <div className="text-[13px] text-subtle">{a.description}</div>
                ) : (
                  <div className="flex items-center gap-1.5 text-[13px] italic text-subtle"><EyeOff className="size-3.5" /> {t("hidden")}</div>
                )}
                {a.unlockTime && a.steamUnlocked && (
                  <div className="mt-0.5 text-xs text-subtle/80">{t("unlockedOn", { date: new Date(a.unlockTime * 1000).toLocaleDateString(LANGS[lang].locale) })}</div>
                )}
              </div>
              <Tip label={t("guide")}>
                <a
                  href={google(`${game.name} "${a.name}" achievement guide`)}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={t("guide")}
                  className="grid size-8 place-items-center rounded-md text-subtle transition-colors hover:bg-hover hover:text-foreground"
                >
                  <BookOpen className="size-4" />
                </a>
              </Tip>
              <Check2 checked={d} onCheckedChange={() => onToggle(a.id)} label={t("markDone")} />
            </div>
          );
        })}
        {shown.length === 0 && <div className="p-6 text-center text-subtle">{t("noAch")}</div>}
      </div>
    </>
  );
}
