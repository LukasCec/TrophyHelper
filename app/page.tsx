"use client";

import { useEffect, useMemo, useState } from "react";
import { useStore, type Game, type Achievement, type Profile } from "@/lib/store";

const header = (id: number) => `https://cdn.akamai.steamstatic.com/steam/apps/${id}/header.jpg`;
const g = (q: string) => `https://www.google.com/search?q=${encodeURIComponent(q)}`;

function gameGuides(game: Game) {
  return [
    { label: "Steam Guides", url: `https://steamcommunity.com/app/${game.appId}/guides/` },
    {
      label: "TrueSteamAchievements",
      url: `https://truesteamachievements.com/searchresults.aspx?search=${encodeURIComponent(game.name)}`,
    },
    { label: "SteamHunters", url: `https://steamhunters.com/apps/${game.appId}/achievements` },
    { label: "Completionist.me", url: `https://completionist.me/steam/app/${game.appId}` },
    { label: "Google guide", url: g(`${game.name} 100% achievement guide`) },
  ];
}

export default function Home() {
  const { state, update, reset, ready } = useStore();
  const [input, setInput] = useState("");
  const [keyInput, setKeyInput] = useState("");
  const [serverKey, setServerKey] = useState(false);
  useEffect(() => {
    fetch("/api/config").then((r) => r.json()).then((j) => setServerKey(!!j.serverKey)).catch(() => {});
  }, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [view, setView] = useState<"tracked" | "library">("tracked");
  const [activeApp, setActiveApp] = useState<number | null>(null);

  const { profile, library, tracked, achievements, done } = state;
  const gameById = useMemo(() => new Map(library.map((x) => [x.appId, x])), [library]);

  async function api<T>(url: string, key = state.apiKey): Promise<T> {
    const r = await fetch(url, { headers: { "x-steam-key": key } });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || "Chyba požiadavky");
    return j as T;
  }

  async function loadLibrary(p: Profile, key = state.apiKey) {
    const { games } = await api<{ games: Game[] }>(`/api/games?steamId=${p.steamId}`, key);
    update((s) => ({ ...s, library: games, libraryFetchedAt: Date.now() }));
  }

  async function connect(e?: React.FormEvent) {
    e?.preventDefault();
    if (!input.trim()) return;
    const key = (keyInput || state.apiKey).trim();
    if (!serverKey && !/^[A-Fa-f0-9]{32}$/.test(key)) {
      setError("Zadaj platný Steam Web API kľúč (32 znakov).");
      return;
    }
    setBusy(true);
    setError("");
    try {
      update((s) => ({ ...s, apiKey: key }));
      const r = await api<Omit<Profile, "input"> & { isPublic: boolean }>(
        `/api/resolve?input=${encodeURIComponent(input.trim())}`,
        key
      );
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

  async function fetchAchievements(appId: number, syncDone = true) {
    if (!profile) return;
    const r = await api<{ achievements: Achievement[] }>(
      `/api/achievements?steamId=${profile.steamId}&appId=${appId}`
    );
    update((s) => {
      const d = { ...(s.done[appId] || {}) };
      if (syncDone) for (const a of r.achievements) if (a.steamUnlocked) d[a.id] = true;
      return {
        ...s,
        achievements: { ...s.achievements, [appId]: { list: r.achievements, fetchedAt: Date.now() } },
        done: { ...s.done, [appId]: d },
      };
    });
  }

  async function toggleTrack(appId: number) {
    const isTracked = tracked.includes(appId);
    if (isTracked) {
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
    if (confirm("Odhlásiť profil a zmazať všetky lokálne dáta (sledované hry a splnené achievementy)?")) {
      reset();
      setInput("");
      setActiveApp(null);
      setView("tracked");
    }
  }

  if (!ready) return null;

  // ---------- Úvodná obrazovka ----------
  if (!profile) {
    return (
      <main className="hero">
        <div className="hero-card glass">
          <div className="logo">🏆</div>
          <h1>TrophyHelper</h1>
          <p className="muted">
            Sleduj achievementy vo svojich Steam hrách. Vlož URL svojho Steam profilu – všetko sa ukladá len
            lokálne v tvojom prehliadači.
          </p>
          <form onSubmit={connect} className="form">
            <input
              autoFocus
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="https://steamcommunity.com/id/tvoje-meno"
            />
            {!serverKey && (
              <input
                type="password"
                value={keyInput || state.apiKey}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder="Steam Web API kľúč"
                autoComplete="off"
              />
            )}
            <button className="btn primary" disabled={busy}>
              {busy ? "Načítavam…" : "Pripojiť"}
            </button>
          </form>
          {error && <div className="alert">{error}</div>}
          <p className="hint">
            Profil a „Game details“ musia byť na Steame nastavené na <b>Public</b>.
            {!serverKey && <> Bezplatný API kľúč získaš na{" "}
            <a className="link" href="https://steamcommunity.com/dev/apikey" target="_blank" rel="noreferrer">
              steamcommunity.com/dev/apikey
            </a>{" "}
            (do domény napíš čokoľvek, napr. localhost). Kľúč sa ukladá len v tvojom prehliadači.</>}
          </p>
        </div>
      </main>
    );
  }

  const active = activeApp ? gameById.get(activeApp) : null;

  return (
    <div className="layout">
      <aside className="sidebar glass">
        <div className="profile">
          {profile.avatar && /* eslint-disable-next-line @next/next/no-img-element */ <img src={profile.avatar} alt="" />}
          <div>
            <a href={profile.url} target="_blank" rel="noreferrer" className="pname">
              {profile.name}
            </a>
            <div className="muted small">{library.length} hier v knižnici</div>
          </div>
        </div>

        <nav className="tabs">
          <button className={view === "tracked" && !activeApp ? "on" : ""} onClick={() => { setView("tracked"); setActiveApp(null); }}>
            📊 Prehľad
          </button>
          <button className={view === "library" && !activeApp ? "on" : ""} onClick={() => { setView("library"); setActiveApp(null); }}>
            🎮 Knižnica
          </button>
        </nav>

        <div className="side-title">Sledované hry ({tracked.length})</div>
        <div className="side-list">
          {tracked.length === 0 && <div className="muted small pad">Zatiaľ žiadne. Vyber hry v knižnici.</div>}
          {tracked.map((id) => {
            const gm = gameById.get(id);
            const pr = progress(id, achievements, done);
            return (
              <button key={id} className={`side-game ${activeApp === id ? "on" : ""}`} onClick={() => setActiveApp(id)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={header(id)} alt="" />
                <div className="sg-info">
                  <span className="sg-name">{gm?.name ?? id}</span>
                  <div className="bar"><i style={{ width: `${pr.pct}%` }} /></div>
                  <span className="muted tiny">{pr.done}/{pr.total} · {pr.pct}%</span>
                </div>
              </button>
            );
          })}
        </div>

        <div className="side-foot">
          <button className="btn ghost" onClick={refreshLibrary} disabled={busy}>↻ Obnoviť knižnicu</button>
          {!serverKey && <button
            className="btn ghost"
            onClick={() => {
              const k = prompt("Nový Steam Web API kľúč:", state.apiKey);
              if (k && /^[A-Fa-f0-9]{32}$/.test(k.trim())) update((s) => ({ ...s, apiKey: k.trim() }));
            }}
          >
            🔑 Zmeniť API kľúč
          </button>}
          <button className="btn ghost danger" onClick={logout}>Odhlásiť</button>
        </div>
      </aside>

      <main className="content">
        {error && (
          <div className="alert" onClick={() => setError("")}>
            {error} <span className="muted small">(klikni pre zatvorenie)</span>
          </div>
        )}

        {active ? (
          <GameView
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
              try { await fetchAchievements(active.appId, true); } catch (e) { setError((e as Error).message); }
            }}
            onUntrack={() => toggleTrack(active.appId)}
          />
        ) : view === "library" ? (
          <Library library={library} tracked={tracked} onToggle={toggleTrack} />
        ) : (
          <Overview
            tracked={tracked}
            gameById={gameById}
            achievements={achievements}
            done={done}
            open={setActiveApp}
            goLibrary={() => setView("library")}
          />
        )}
      </main>
    </div>
  );
}

function progress(
  appId: number,
  achievements: Record<number, { list: Achievement[] }>,
  done: Record<number, Record<string, true>>
) {
  const list = achievements[appId]?.list ?? [];
  const d = done[appId] ?? {};
  const n = list.filter((a) => d[a.id]).length;
  return { done: n, total: list.length, pct: list.length ? Math.round((n / list.length) * 100) : 0 };
}

// ---------- Prehľad ----------
function Overview({
  tracked, gameById, achievements, done, open, goLibrary,
}: {
  tracked: number[];
  gameById: Map<number, Game>;
  achievements: Record<number, { list: Achievement[] }>;
  done: Record<number, Record<string, true>>;
  open: (id: number) => void;
  goLibrary: () => void;
}) {
  const totals = tracked.reduce(
    (acc, id) => {
      const p = progress(id, achievements, done);
      return { done: acc.done + p.done, total: acc.total + p.total, complete: acc.complete + (p.total && p.done === p.total ? 1 : 0) };
    },
    { done: 0, total: 0, complete: 0 }
  );

  if (tracked.length === 0)
    return (
      <div className="empty glass">
        <div className="big">🎯</div>
        <h2>Ešte nesleduješ žiadnu hru</h2>
        <p className="muted">Otvor knižnicu a vyber hry, ktorých achievementy chceš trackovať.</p>
        <button className="btn primary" onClick={goLibrary}>Vybrať hry</button>
      </div>
    );

  return (
    <>
      <h1 className="title">Prehľad</h1>
      <div className="stats">
        <div className="stat glass"><b>{tracked.length}</b><span>sledovaných hier</span></div>
        <div className="stat glass"><b>{totals.done}<small>/{totals.total}</small></b><span>achievementov</span></div>
        <div className="stat glass"><b>{totals.complete}</b><span>dokončených na 100 %</span></div>
        <div className="stat glass"><b>{totals.total ? Math.round((totals.done / totals.total) * 100) : 0}%</b><span>celkový progres</span></div>
      </div>
      <div className="grid">
        {tracked.map((id) => {
          const gm = gameById.get(id);
          const p = progress(id, achievements, done);
          return (
            <button key={id} className="card glass" onClick={() => open(id)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={header(id)} alt="" />
              <div className="card-body">
                <div className="card-name">{gm?.name ?? id}</div>
                <div className="bar"><i style={{ width: `${p.pct}%` }} /></div>
                <div className="muted small">{p.done}/{p.total} · {p.pct}%{p.pct === 100 && " 🏆"}</div>
              </div>
            </button>
          );
        })}
      </div>
    </>
  );
}

// ---------- Knižnica ----------
function Library({ library, tracked, onToggle }: { library: Game[]; tracked: number[]; onToggle: (id: number) => void }) {
  const [q, setQ] = useState("");
  const [onlyTracked, setOnlyTracked] = useState(false);
  const list = library.filter(
    (x) => x.name.toLowerCase().includes(q.toLowerCase()) && (!onlyTracked || tracked.includes(x.appId))
  );
  return (
    <>
      <div className="toolbar">
        <h1 className="title">Knižnica <span className="muted small">({list.length})</span></h1>
        <input className="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Hľadať hru…" />
        <label className="check">
          <input type="checkbox" checked={onlyTracked} onChange={(e) => setOnlyTracked(e.target.checked)} /> len sledované
        </label>
      </div>
      <div className="grid">
        {list.map((x) => {
          const on = tracked.includes(x.appId);
          return (
            <button key={x.appId} className={`card glass pick ${on ? "picked" : ""}`} onClick={() => onToggle(x.appId)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={header(x.appId)} alt="" loading="lazy" onError={(e) => ((e.target as HTMLImageElement).style.visibility = "hidden")} />
              <div className="card-body">
                <div className="card-name">{x.name}</div>
                <div className="muted small">{x.hours} h</div>
              </div>
              <span className="badge">{on ? "✓ Sledované" : "+ Sledovať"}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}

// ---------- Detail hry ----------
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
  const [filter, setFilter] = useState<"all" | "todo" | "done">("all");
  const [q, setQ] = useState("");
  const [syncing, setSyncing] = useState(false);
  const list = data?.list ?? [];
  const doneCount = list.filter((a) => doneMap[a.id]).length;
  const pct = list.length ? Math.round((doneCount / list.length) * 100) : 0;

  const shown = list.filter((a) => {
    if (filter === "done" && !doneMap[a.id]) return false;
    if (filter === "todo" && doneMap[a.id]) return false;
    const t = q.toLowerCase();
    return !t || a.name.toLowerCase().includes(t) || a.description.toLowerCase().includes(t);
  });

  return (
    <>
      <div className="game-head glass">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={header(game.appId)} alt="" />
        <div className="gh-info">
          <h1>{game.name}</h1>
          <div className="bar big"><i style={{ width: `${pct}%` }} /></div>
          <div className="muted">{doneCount} / {list.length} achievementov · {pct}%</div>
          <div className="guides">
            <span className="muted small">Guidy:</span>
            {gameGuides(game).map((l) => (
              <a key={l.label} href={l.url} target="_blank" rel="noreferrer" className="chip">{l.label} ↗</a>
            ))}
          </div>
        </div>
        <div className="gh-actions">
          <button className="btn" disabled={syncing} onClick={async () => { setSyncing(true); await onSync(); setSyncing(false); }}>
            {syncing ? "Synchronizujem…" : "↻ Sync zo Steamu"}
          </button>
          <button className="btn ghost danger" onClick={onUntrack}>Prestať sledovať</button>
        </div>
      </div>

      <div className="toolbar">
        <div className="seg">
          {(["all", "todo", "done"] as const).map((f) => (
            <button key={f} className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>
              {f === "all" ? "Všetky" : f === "todo" ? "Nesplnené" : "Splnené"}
            </button>
          ))}
        </div>
        <input className="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Hľadať achievement…" />
        <button className="btn ghost" onClick={() => onBulk(shown.map((a) => a.id), true)}>Označiť zobrazené</button>
        <button className="btn ghost" onClick={() => onBulk(shown.map((a) => a.id), false)}>Odznačiť zobrazené</button>
      </div>

      <div className="ach-list">
        {shown.map((a) => {
          const d = !!doneMap[a.id];
          return (
            <div key={a.id} className={`ach glass ${d ? "done" : ""}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={a.icon || a.iconLocked} alt="" className={d ? "" : "locked"} loading="lazy" />
              <div className="ach-text">
                <div className="ach-name">{a.name}</div>
                <div className="ach-desc muted">{a.description || "Skrytý achievement"}</div>
                {a.unlockTime && a.steamUnlocked && (
                  <div className="tiny muted">Odomknuté na Steame: {new Date(a.unlockTime * 1000).toLocaleDateString("sk-SK")}</div>
                )}
              </div>
              <div className="ach-actions">
                <a className="chip" target="_blank" rel="noreferrer" href={g(`${game.name} "${a.name}" achievement guide`)}>📖 Guide</a>
                <button className={`tick ${d ? "on" : ""}`} onClick={() => onToggle(a.id)} aria-label="Splnené" title="Označiť ako splnené">
                  {d ? "✓" : ""}
                </button>
              </div>
            </div>
          );
        })}
        {shown.length === 0 && <div className="muted pad">Žiadne achievementy na zobrazenie.</div>}
      </div>
    </>
  );
}
