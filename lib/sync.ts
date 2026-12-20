"use client";

import { useEffect, useRef, useState } from "react";
import { EMPTY, type State } from "@/lib/store";

// Na server ide len toto (bez API kľúča, knižnice a cache achievementov).
export type Synced = Pick<State, "tracked" | "done" | "notes" | "doneAt" | "tags">;
export type SyncStatus = "off" | "loading" | "saving" | "saved" | "error";

const pick = (s: State): Synced => ({ tracked: s.tracked, done: s.done, notes: s.notes, doneAt: s.doneAt, tags: s.tags });
const sigOf = (x: Synced) => JSON.stringify(x);

function normalize(d: unknown): Synced {
  const o = (d && typeof d === "object" ? d : {}) as Partial<Synced>;
  const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
  return {
    tracked: Array.isArray(o.tracked) ? o.tracked.filter((x) => Number.isInteger(x)) : [],
    done: obj(o.done) as Synced["done"],
    notes: obj(o.notes) as Synced["notes"],
    doneAt: obj(o.doneAt) as Synced["doneAt"],
    tags: obj(o.tags) as Synced["tags"],
  };
}

/** Zjednotenie dvoch stavov; pri konflikte poznámky vyhráva `a`. */
export function mergeSynced(a: Synced, b: Synced): Synced {
  const merge = <T,>(x: Record<number, Record<string, T>>, y: Record<number, Record<string, T>>) => {
    const out: Record<number, Record<string, T>> = {};
    for (const app of new Set([...Object.keys(x), ...Object.keys(y)])) {
      const m = { ...(y[Number(app)] || {}), ...(x[Number(app)] || {}) };
      if (Object.keys(m).length) out[Number(app)] = m;
    }
    return out;
  };
  return {
    tracked: [...a.tracked, ...b.tracked.filter((id) => !a.tracked.includes(id))],
    done: merge(a.done, b.done),
    notes: merge(a.notes, b.notes),
    doneAt: merge(a.doneAt, b.doneAt),
    tags: merge(a.tags, b.tags),
  };
}

export function useAccountSync({
  ready, user, state, update,
}: {
  ready: boolean;
  user: string | null;
  state: State;
  update: (fn: (s: State) => State) => void;
}) {
  const [status, setStatus] = useState<SyncStatus>("off");
  const [loaded, setLoaded] = useState(false);
  const [pullTick, setPullTick] = useState(0);
  const [pushTick, setPushTick] = useState(0);
  const rev = useRef(0);
  const lastSig = useRef("");
  const stateRef = useRef(state);
  stateRef.current = state;

  // 1) Prvé načítanie zo servera + zlúčenie s lokálnymi dátami (migrácia).
  useEffect(() => {
    setLoaded(false);
    lastSig.current = "";
    rev.current = 0;
    if (!ready || !user) {
      setStatus("off");
      return;
    }
    let dead = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    setStatus("loading");
    (async () => {
      try {
        const r = await fetch("/api/state");
        if (!r.ok) throw new Error();
        const j = await r.json();
        if (dead) return;
        rev.current = j.revision || 0;
        const server = j.data ? normalize(j.data) : null;
        update((s) => {
          if (s.profile && s.profile.steamId !== user) {
            // Lokálne dáta patria inému profilu – nahradí ich účet.
            return { ...EMPTY, apiKey: s.apiKey, ...(server ?? {}) };
          }
          return server ? { ...s, ...mergeSynced(pick(s), server) } : s;
        });
        setLoaded(true);
        setStatus("saved");
      } catch {
        if (dead) return;
        setStatus("error");
        retry = setTimeout(() => setPullTick((n) => n + 1), 10000);
      }
    })();
    return () => {
      dead = true;
      if (retry) clearTimeout(retry);
    };
  }, [ready, user, update, pullTick]);

  // 2) Uloženie zmien (debounce).
  const sig = sigOf(pick(state));
  useEffect(() => {
    if (!loaded || !user || sig === lastSig.current) return;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const t = setTimeout(async () => {
      const cur = pick(stateRef.current);
      const curSig = sigOf(cur);
      setStatus("saving");
      try {
        const r = await fetch("/api/state", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ data: cur, baseRevision: rev.current }),
        });
        if (r.status === 409) {
          const j = await r.json();
          rev.current = j.revision || 0;
          if (j.data) update((s) => ({ ...s, ...mergeSynced(pick(s), normalize(j.data)) }));
          setPushTick((n) => n + 1); // vynúti opakovaný pokus aj keď sa sig nezmenil
          return;
        }
        if (!r.ok) throw new Error();
        const j = await r.json();
        rev.current = j.revision;
        lastSig.current = curSig;
        setStatus(sigOf(pick(stateRef.current)) === curSig ? "saved" : "saving");
      } catch {
        setStatus("error");
        retry = setTimeout(() => setPushTick((n) => n + 1), 10000);
      }
    }, 1200);
    return () => {
      clearTimeout(t);
      if (retry) clearTimeout(retry);
    };
  }, [sig, loaded, user, update, pushTick]);

  // 3) Po návrate na kartu stiahne zmeny z iného zariadenia.
  useEffect(() => {
    if (!loaded || !user) return;
    const onVisible = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await fetch("/api/state");
        if (!r.ok) return;
        const j = await r.json();
        if (j.data && j.revision > rev.current) {
          rev.current = j.revision;
          update((s) => ({ ...s, ...mergeSynced(pick(s), normalize(j.data)) }));
        }
      } catch {}
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [loaded, user, update]);

  return { status, loaded };
}
