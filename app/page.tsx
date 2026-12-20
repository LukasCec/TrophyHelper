"use client";

import { useEffect, useMemo, useState } from "react";
import * as ToggleGroup from "@radix-ui/react-toggle-group";
import clsx from "clsx";
import {
  AlertCircle, ArrowRight, ArrowUpDown, BarChart3, BookOpen, Check, CheckCheck, ChevronDown, Eye, EyeOff, ExternalLink, Gem,
  Cloud, CloudOff, KeyRound, LayoutDashboard, Library as LibraryIcon, LogIn, LogOut, Play, Plus, RefreshCw, Search, StickyNote, Target,
  Trophy, Undo2, X, ListChecks, Tag as TagIcon,
} from "lucide-react";
import { useStore, type Game, type Achievement, type Note, type Profile } from "@/lib/store";
import { LANGS, useI18n, type Dict } from "@/lib/i18n";
import { useAccountSync } from "@/lib/sync";
import {
  Bar, Button, Check2, ConfirmDialog, Input, KeyDialog, LangMenu, Menu, MenuCheckboxItem, MenuLink, MenuRadioGroup, MenuRadioItem,
  NoteDialog, Tip, normalizeUrl,
} from "@/components/ui";
import { StatsView } from "@/components/stats";
import { GuidesDialog } from "@/components/guides";
import { GROUPS, TAGS, planGroup, splitTags, type Group, type Tag } from "@/lib/tags";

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
  const [cfg, setCfg] = useState<{ serverKey: boolean; dbEnabled: boolean; user: string | null } | null>(null);
  const serverKey = !!cfg?.serverKey;
  const user = cfg?.user ?? null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [view, setView] = useState<"tracked" | "library" | "stats">("tracked");
  const [activeApp, setActiveApp] = useState<number | null>(null);

  useEffect(() => {
    fetch("/api/config")
      .then((r) => r.json())
      .then((j) => setCfg({ serverKey: !!j.serverKey, dbEnabled: !!j.dbEnabled, user: j.user ?? null }))
      .catch(() => setCfg({ serverKey: false, dbEnabled: false, user: null }));
    const a = new URLSearchParams(location.search).get("auth");
    if (a) {
      if (a === "failed") setError(t("authFailed"));
      history.replaceState(null, "", "/");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { profile, library, tracked, achievements, done } = state;
  const gameById = useMemo(() => new Map(library.map((x) => [x.appId, x])), [library]);
  const sync = useAccountSync({ ready, user, state, update });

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
      update((s) => (changed ? { ...s, profile: p, library: [], tracked: [], achievements: {}, done: {}, notes: {}, doneAt: {}, tags: {} } : { ...s, profile: p }));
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

  async function logout() {
    if (user) {
      await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
      setCfg((c) => (c ? { ...c, user: null } : c));
    }
    reset();
    setInput("");
    setActiveApp(null);
    setView("tracked");
  }

  // Po prihlásení cez Steam: doplní profil a knižnicu.
  useEffect(() => {
    if (!user || !sync.loaded) return;
    if (profile?.steamId === user) {
      if (library.length === 0 && (serverKey || state.apiKey))
        loadLibrary(profile).catch((e) => setError((e as Error).message));
      return;
    }
    (async () => {
      setBusy(true);
      try {
        const r = await api<Omit<Profile, "input">>(`/api/resolve?input=${user}`);
        const p: Profile = { steamId: r.steamId, name: r.name, avatar: r.avatar, url: r.url, input: user };
        update((s) => ({ ...s, profile: p }));
        if (serverKey || state.apiKey) await loadLibrary(p);
        setView(tracked.length ? "tracked" : "library");
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, sync.loaded, profile?.steamId]);

  // Sledované hry bez načítaných achievementov (napr. nové zariadenie) sa dotiahnu zo Steamu.
  useEffect(() => {
    if (!ready || !profile || (user && !sync.loaded)) return;
    if (!serverKey && !state.apiKey) return;
    const missing = tracked.filter((id) => !achievements[id]);
    if (!missing.length) return;
    (async () => {
      for (const id of missing) await fetchAchievements(id).catch(() => {});
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, profile?.steamId, sync.loaded, tracked.length]);

  if (!ready || !cfg) return null;

  if (!profile && user)
    return (
      <main className="grid min-h-screen place-items-center text-subtle">
        <RefreshCw className="size-5 animate-spin" />
      </main>
    );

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

          {cfg.dbEnabled && (
            <div className="mt-8">
              <a
                href="/api/auth/steam/login"
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-foreground font-medium text-background transition-opacity hover:opacity-90"
              >
                <LogIn className="size-4" /> {t("signIn")}
              </a>
              <p className="mt-2.5 text-[13px] leading-relaxed text-subtle">{t("signInHint")}</p>
              <div className="my-6 flex items-center gap-3 text-xs uppercase tracking-wider text-subtle">
                <span className="h-px flex-1 bg-border" /> {t("orLocal")} <span className="h-px flex-1 bg-border" />
              </div>
            </div>
          )}

          <form onSubmit={connect} className={clsx("flex flex-col gap-3", cfg.dbEnabled ? "mt-0" : "mt-8")}>
            <Input autoFocus={!cfg.dbEnabled} value={input} onChange={(e) => setInput(e.target.value)} placeholder={t("urlPlaceholder")} />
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

        {cfg.dbEnabled &&
          (user ? (
            <div className="-mt-2 flex items-center gap-1.5 px-1 text-xs text-subtle">
              {sync.status === "error" ? <CloudOff className="size-3.5 text-danger" /> : <Cloud className="size-3.5" />}
              {t(sync.status === "error" ? "syncError" : sync.status === "saved" ? "syncSaved" : "syncSaving")}
            </div>
          ) : (
            <a href="/api/auth/steam/login" className="-mt-2 flex items-center gap-1.5 px-1 text-xs text-accent hover:underline">
              <LogIn className="size-3.5" /> {t("signInToSync")}
            </a>
          ))}

        <nav className="flex flex-col gap-0.5">
          <button className={navBtn(view === "tracked" && !activeApp)} onClick={() => { setView("tracked"); setActiveApp(null); }}>
            <LayoutDashboard className="size-4" /> {t("overview")}
          </button>
          <button className={navBtn(view === "library" && !activeApp)} onClick={() => { setView("library"); setActiveApp(null); }}>
            <LibraryIcon className="size-4" /> {t("library")}
          </button>
          <button className={navBtn(view === "stats" && !activeApp)} onClick={() => { setView("stats"); setActiveApp(null); }}>
            <BarChart3 className="size-4" /> {t("stats")}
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
            title={user ? t("signOutConfirm") : t("logoutConfirm")}
            confirmLabel={user ? t("signOut") : t("logout")}
            cancelLabel={t("cancel")}
            onConfirm={logout}
            trigger={<Button variant="danger" size="sm" className="justify-start"><LogOut className="size-4" /> {user ? t("signOut") : t("logout")}</Button>}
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
              notes={state.notes[active.appId] || {}}
              tags={state.tags[active.appId] || {}}
              onTags={(id, list) =>
                update((s) => {
                  const m = { ...(s.tags[active.appId] || {}) };
                  if (list.length) m[id] = list;
                  else delete m[id];
                  return { ...s, tags: { ...s.tags, [active.appId]: m } };
                })
              }
              onNote={(id, note) =>
                update((s) => {
                  const n = { ...(s.notes[active.appId] || {}) };
                  if (note) n[id] = note;
                  else delete n[id];
                  return { ...s, notes: { ...s.notes, [active.appId]: n } };
                })
              }
              onToggle={(id) =>
                update((s) => {
                  const d = { ...(s.done[active.appId] || {}) };
                  const at = { ...(s.doneAt[active.appId] || {}) };
                  if (d[id]) {
                    delete d[id];
                    delete at[id];
                  } else {
                    d[id] = true;
                    at[id] = Date.now();
                  }
                  return { ...s, done: { ...s.done, [active.appId]: d }, doneAt: { ...s.doneAt, [active.appId]: at } };
                })
              }
              onBulk={(ids, value) =>
                update((s) => {
                  const d = { ...(s.done[active.appId] || {}) };
                  const at = { ...(s.doneAt[active.appId] || {}) };
                  for (const id of ids) {
                    if (value) {
                      if (!d[id]) at[id] = Date.now();
                      d[id] = true;
                    } else {
                      delete d[id];
                      delete at[id];
                    }
                  }
                  return { ...s, done: { ...s.done, [active.appId]: d }, doneAt: { ...s.doneAt, [active.appId]: at } };
                })
              }
              onSync={async () => {
                setError("");
                try { await fetchAchievements(active.appId); } catch (e) { setError((e as Error).message); }
              }}
              onUntrack={() => toggleTrack(active.appId)}
            />
          ) : view === "stats" ? (
            <StatsView tracked={tracked} gameById={gameById} achievements={achievements} done={done} doneAt={state.doneAt} />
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
type GameSort = "remaining" | "progress" | "name";

function Overview({
  tracked, gameById, achievements, done, open, goLibrary,
}: {
  tracked: number[]; gameById: Map<number, Game>; achievements: AchMap; done: DoneMap;
  open: (id: number) => void; goLibrary: () => void;
}) {
  const { t } = useI18n();
  const [sort, setSort] = useState<GameSort>("remaining");

  const rows = tracked.map((id) => {
    const p = progress(id, achievements, done);
    const left = p.total - p.done;
    // dokončené a nenačítané hry idú pri "najmenej chýba" na koniec
    const rank = p.total === 0 ? 1e9 + 1 : left === 0 ? 1e9 : left;
    return { id, name: gameById.get(id)?.name ?? String(id), p, left, rank };
  });

  const totals = rows.reduce(
    (acc, r) => ({ done: acc.done + r.p.done, total: acc.total + r.p.total, complete: acc.complete + (r.p.total && r.left === 0 ? 1 : 0) }),
    { done: 0, total: 0, complete: 0 }
  );

  const sorted = [...rows].sort((a, b) =>
    sort === "name" ? a.name.localeCompare(b.name)
    : sort === "progress" ? b.p.pct - a.p.pct || a.rank - b.rank
    : a.rank - b.rank || b.p.pct - a.p.pct
  );

  // najbližšia hra k 100 %
  const next = rows.filter((r) => r.p.total > 0 && r.left > 0).sort((a, b) => a.left - b.left || b.p.pct - a.p.pct)[0];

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

      {next && (
        <button
          onClick={() => open(next.id)}
          className="mt-6 flex w-full items-center gap-4 rounded-lg border border-accent/40 bg-accent/5 p-3 text-left transition-colors hover:bg-accent/10"
        >
          <img src={header(next.id)} alt="" className="hidden aspect-[460/215] w-36 rounded-md object-cover sm:block" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-accent">
              <Target className="size-3.5" /> {t("nextUp")}
            </div>
            <div className="mt-1 truncate text-base font-semibold">{next.name}</div>
            <div className="mt-0.5 text-[13px] text-subtle">{t("nextUpLeft", { n: next.left })}</div>
            <Bar value={next.p.pct} className="mt-2.5 max-w-sm" />
          </div>
          <span className="hidden items-center gap-1 text-[13px] font-medium sm:flex">{t("open")} <ArrowRight className="size-4" /></span>
        </button>
      )}

      <div className="mb-3 mt-8 flex items-center justify-between">
        <div className="text-xs font-medium uppercase tracking-wider text-subtle">{t("statGames")}</div>
        <Menu
          trigger={
            <Button variant="ghost" size="sm">
              <ArrowUpDown className="size-4" /> {t("sortGames")}:{" "}
              {t(sort === "remaining" ? "sortRemaining" : sort === "progress" ? "sortProgress" : "sortName")}
              <ChevronDown className="size-3.5 opacity-60" />
            </Button>
          }
        >
          <MenuRadioGroup value={sort} onValueChange={(v) => setSort(v as GameSort)}>
            <MenuRadioItem value="remaining">{t("sortRemaining")}</MenuRadioItem>
            <MenuRadioItem value="progress">{t("sortProgress")}</MenuRadioItem>
            <MenuRadioItem value="name">{t("sortName")}</MenuRadioItem>
          </MenuRadioGroup>
        </Menu>
      </div>

      <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-4">
        {sorted.map(({ id, name, p, left }) => (
          <button key={id} onClick={() => open(id)} className="overflow-hidden rounded-lg border border-border bg-surface text-left transition-colors hover:border-border-strong">
            <img src={header(id)} alt="" className="aspect-[460/215] w-full object-cover" />
            <div className="p-3.5">
              <div className="truncate font-medium">{name}</div>
              <Bar value={p.pct} className="my-2.5" />
              <div className="flex justify-between text-xs tabular-nums text-subtle">
                <span>{p.done} / {p.total}{p.total > 0 && left > 0 && ` · ${t("remaining", { n: left })}`}</span>
                <span className={p.pct === 100 ? "text-success" : ""}>{p.pct}%</span>
              </div>
            </div>
          </button>
        ))}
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
type AchSort = "default" | "rarest" | "common";

function RarityBadge({ percent }: { percent: number }) {
  const { t } = useI18n();
  const ultra = percent < 5;
  const rare = percent < 15;
  return (
    <span
      title={t("percent", { p: percent })}
      className={clsx(
        "inline-flex items-center gap-1 rounded-full border px-1.5 py-px text-[11px] font-medium tabular-nums",
        ultra ? "border-amber-500/50 bg-amber-500/10 text-amber-500" : rare ? "border-accent/40 bg-accent/10 text-accent" : "border-border text-subtle"
      )}
    >
      {ultra && <Gem className="size-3" />}
      {percent}%{ultra ? ` · ${t("rareUltra")}` : rare ? ` · ${t("rareRare")}` : ""}
    </span>
  );
}

function GameView({
  game, data, doneMap, notes, tags, onTags, onToggle, onBulk, onNote, onSync, onUntrack,
}: {
  game: Game;
  data?: { list: Achievement[]; fetchedAt: number };
  doneMap: Record<string, true>;
  notes: Record<string, Note>;
  tags: Record<string, string[]>;
  onTags: (id: string, tags: string[]) => void;
  onToggle: (id: string) => void;
  onBulk: (ids: string[], value: boolean) => void;
  onNote: (id: string, note: Note | null) => void;
  onSync: () => Promise<void>;
  onUntrack: () => void;
}) {
  const { t, lang } = useI18n();
  const [filter, setFilter] = useState<"all" | "todo" | "done">("all");
  const [sort, setSort] = useState<AchSort>("default");
  const [q, setQ] = useState("");
  const [plan, setPlan] = useState(false);
  const [tagFilter, setTagFilter] = useState<Tag | "all">("all");
  const [syncing, setSyncing] = useState(false);
  const [revealed, setRevealed] = useState<Record<string, true>>({});
  const list = data?.list ?? [];
  const doneCount = list.filter((a) => doneMap[a.id]).length;
  const pct = list.length ? Math.round((doneCount / list.length) * 100) : 0;
  const hasRarity = list.some((a) => typeof a.percent === "number");

  // štítky: pri skrytých (neodkrytých) nenavrhujeme nič z popisu
  const tagInfo = (a: Achievement) => {
    const hiddenNow = !!a.hidden && !doneMap[a.id] && !revealed[a.id];
    const r = splitTags(tags[a.id], hiddenNow ? { name: "", description: "" } : a);
    return r;
  };
  const toggleTag = (a: Achievement, tag: Tag, on: boolean) => {
    const cur = tags[a.id] ?? [];
    const { suggested } = tagInfo(a);
    let next = cur.filter((x) => x !== tag && x !== `!${tag}`);
    if (on) next = [...next, tag];
    else if (suggested.includes(tag) || cur.includes(tag)) next = [...next, `!${tag}`];
    onTags(a.id, next);
  };

  const shown = list
    .filter((a) => {
      if (plan) {
        if (doneMap[a.id]) return false;
      } else {
        if (filter === "done" && !doneMap[a.id]) return false;
        if (filter === "todo" && doneMap[a.id]) return false;
      }
      if (tagFilter !== "all" && !tagInfo(a).all.includes(tagFilter)) return false;
      const s = q.toLowerCase();
      return !s || a.name.toLowerCase().includes(s) || a.description.toLowerCase().includes(s);
    })
    .sort((a, b) => {
      if (plan) return (b.percent ?? 0) - (a.percent ?? 0); // najľahšie (najbežnejšie) prvé
      if (sort === "default") return 0;
      const pa = a.percent ?? Infinity, pb = b.percent ?? Infinity; // bez dát nakoniec
      if (pa === pb) return 0;
      if (pa === Infinity) return 1;
      if (pb === Infinity) return -1;
      return sort === "rarest" ? pa - pb : pb - pa;
    });

  const sections: { key: string; items: Achievement[] }[] = plan
    ? GROUPS.map((g: Group) => ({
        key: g,
        items: shown.filter((a) => planGroup(tagInfo(a).all, a.percent) === g),
      })).filter((g) => g.items.length)
    : [{ key: "all", items: shown }];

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
            <GuidesDialog
              appId={game.appId}
              gameName={game.name}
              query="100% achievement"
              title={`${t("bestGuides")} · ${game.name}`}
              trigger={<Button size="sm"><Search className="size-4" /> {t("bestGuides")}</Button>}
            />
            <Button size="sm" disabled={syncing} onClick={async () => { setSyncing(true); await onSync(); setSyncing(false); }}>
              <RefreshCw className={clsx("size-4", syncing && "animate-spin")} /> {syncing ? t("syncing") : t("sync")}
            </Button>
            <Button size="sm" variant="danger" onClick={onUntrack}><X className="size-4" /> {t("untrack")}</Button>
          </div>
        </div>
      </div>

      <div className="mb-3 mt-8 flex flex-wrap items-center gap-3">
        <Button size="sm" variant={plan ? "primary" : "secondary"} onClick={() => setPlan((v) => !v)} aria-pressed={plan}>
          <ListChecks className="size-4" /> {t("planOn")}
        </Button>
        {!plan && <ToggleGroup.Root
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
        </ToggleGroup.Root>}
        <SearchBox value={q} onChange={setQ} placeholder={t("searchAch")} />
        <Menu
          align="start"
          trigger={
            <Button size="sm">
              <TagIcon className="size-4" /> {tagFilter === "all" ? t("tagFilterAll") : t(`tag_${tagFilter}` as keyof Dict)}
              <ChevronDown className="size-3.5 opacity-60" />
            </Button>
          }
        >
          <MenuRadioGroup value={tagFilter} onValueChange={(v) => setTagFilter(v as Tag | "all")}>
            <MenuRadioItem value="all">{t("tagFilterAll")}</MenuRadioItem>
            {TAGS.map((x) => <MenuRadioItem key={x} value={x}>{t(`tag_${x}` as keyof Dict)}</MenuRadioItem>)}
          </MenuRadioGroup>
        </Menu>
        {hasRarity && !plan && (
          <Menu
            align="start"
            trigger={
              <Button size="sm">
                <ArrowUpDown className="size-4" />
                {t(sort === "default" ? "sortDefault" : sort === "rarest" ? "sortRarest" : "sortCommon")}
                <ChevronDown className="size-3.5 opacity-60" />
              </Button>
            }
          >
            <MenuRadioGroup value={sort} onValueChange={(v) => setSort(v as AchSort)}>
              <MenuRadioItem value="default">{t("sortDefault")}</MenuRadioItem>
              <MenuRadioItem value="rarest">{t("sortRarest")}</MenuRadioItem>
              <MenuRadioItem value="common">{t("sortCommon")}</MenuRadioItem>
            </MenuRadioGroup>
          </Menu>
        )}
        <div className="ml-auto flex gap-1">
          <Button size="sm" variant="ghost" onClick={() => onBulk(shown.map((a) => a.id), true)}><CheckCheck className="size-4" /> {t("markShown")}</Button>
          <Button size="sm" variant="ghost" onClick={() => onBulk(shown.map((a) => a.id), false)}><Undo2 className="size-4" /> {t("unmarkShown")}</Button>
        </div>
      </div>

      {plan && <p className="mb-4 text-[13px] text-subtle">{t("planHint")}</p>}
      {sections.map((sec) => (
      <section key={sec.key} className="mb-6">
        {plan && (
          <h2 className="mb-2 flex items-baseline gap-2 text-[13px] font-medium">
            {t(`group_${sec.key}` as keyof Dict)} <span className="tabular-nums text-subtle">{sec.items.length}</span>
          </h2>
        )}
      <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
        {sec.items.map((a) => {
          const d = !!doneMap[a.id];
          const note = notes[a.id];
          const concealed = !!a.hidden && !d && !revealed[a.id];
          const videoUrl = note?.url ? normalizeUrl(note.url) : null;
          return (
            <div key={a.id} className="flex items-center gap-4 px-4 py-3 transition-colors hover:bg-hover/60">
              <img src={a.icon || a.iconLocked} alt="" loading="lazy" className={clsx("size-12 shrink-0 rounded-md", !d && "opacity-50 grayscale")} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-medium">{a.name}</span>
                  {typeof a.percent === "number" && <RarityBadge percent={a.percent} />}
                  {tagInfo(a).manual.map((x) => (
                    <span key={x} className="rounded-full border border-border-strong px-1.5 py-px text-[11px] text-foreground/80">{t(`tag_${x}` as keyof Dict)}</span>
                  ))}
                  {tagInfo(a).suggested.map((x) => (
                    <button
                      key={x}
                      title={t("tagSuggested")}
                      onClick={() => toggleTag(a, x, true)}
                      className="rounded-full border border-dashed border-border-strong px-1.5 py-px text-[11px] text-subtle transition-colors hover:border-accent hover:text-foreground"
                    >
                      {t(`tag_${x}` as keyof Dict)}
                    </button>
                  ))}
                </div>

                {concealed ? (
                  <div className="mt-0.5 flex items-center gap-2 text-[13px] text-subtle">
                    <EyeOff className="size-3.5" />
                    <span className="italic">{t("hidden")}</span>
                    <button
                      onClick={() => setRevealed((r) => ({ ...r, [a.id]: true }))}
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium text-foreground hover:bg-hover"
                    >
                      <Eye className="size-3.5" /> {t("reveal")}
                    </button>
                  </div>
                ) : a.description ? (
                  <div className="text-[13px] text-subtle">{a.description}</div>
                ) : a.hidden ? (
                  <div className="text-[13px] italic text-subtle">{t("noDescription")}</div>
                ) : null}

                {note?.text && (
                  <div className="mt-1.5 flex items-start gap-1.5 border-l-2 border-accent/60 pl-2 text-[13px]">
                    <StickyNote className="mt-0.5 size-3.5 shrink-0 text-accent" />
                    <span className="whitespace-pre-wrap break-words">{note.text}</span>
                  </div>
                )}
                {a.unlockTime && a.steamUnlocked && (
                  <div className="mt-0.5 text-xs text-subtle/80">{t("unlockedOn", { date: new Date(a.unlockTime * 1000).toLocaleDateString(LANGS[lang].locale) })}</div>
                )}
              </div>

              {videoUrl && (
                <Tip label={t("openVideo")}>
                  <a
                    href={videoUrl}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={t("openVideo")}
                    className="grid size-8 place-items-center rounded-md text-accent transition-colors hover:bg-hover"
                  >
                    <Play className="size-4" />
                  </a>
                </Tip>
              )}
              <Menu
                align="end"
                trigger={
                  <button
                    aria-label={t("tagsMenu")}
                    title={t("tagsMenu")}
                    className={clsx(
                      "grid size-8 place-items-center rounded-md transition-colors hover:bg-hover",
                      tagInfo(a).manual.length ? "text-accent" : "text-subtle hover:text-foreground"
                    )}
                  >
                    <TagIcon className="size-4" />
                  </button>
                }
              >
                {TAGS.map((x) => (
                  <MenuCheckboxItem key={x} checked={tagInfo(a).all.includes(x)} onCheckedChange={(v) => toggleTag(a, x, v)}>
                    {t(`tag_${x}` as keyof Dict)}
                  </MenuCheckboxItem>
                ))}
              </Menu>
              <NoteDialog
                title={note ? t("editNote") : t("addNote")}
                subtitle={`${game.name} · ${a.name}`}
                initial={note}
                labels={{
                  text: t("noteText"), placeholder: t("notePlaceholder"), url: t("noteUrl"),
                  save: t("save"), cancel: t("cancel"), del: t("delete"), invalidUrl: t("invalidUrl"),
                }}
                onSave={(n) => onNote(a.id, n)}
                trigger={
                  <button
                    aria-label={note ? t("editNote") : t("addNote")}
                    title={note ? t("editNote") : t("addNote")}
                    className={clsx(
                      "grid size-8 place-items-center rounded-md transition-colors hover:bg-hover",
                      note ? "text-accent" : "text-subtle hover:text-foreground"
                    )}
                  >
                    <StickyNote className="size-4" />
                  </button>
                }
              />
              <GuidesDialog
                appId={game.appId}
                gameName={game.name}
                query={a.name}
                mention={a.name}
                title={`${a.name} · ${game.name}`}
                trigger={
                  <button
                    aria-label={t("findGuides")}
                    title={t("findGuides")}
                    className="grid size-8 place-items-center rounded-md text-subtle transition-colors hover:bg-hover hover:text-foreground"
                  >
                    <BookOpen className="size-4" />
                  </button>
                }
              />
              <Check2 checked={d} onCheckedChange={() => onToggle(a.id)} label={t("markDone")} />
            </div>
          );
        })}
      </div>
      </section>
      ))}
      {shown.length === 0 && (
        <div className="rounded-lg border border-border bg-surface p-6 text-center text-subtle">
          {plan && !q && tagFilter === "all" ? t("planEmpty") : t("noAch")}
        </div>
      )}
    </>
  );
}
