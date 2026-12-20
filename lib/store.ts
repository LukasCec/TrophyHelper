"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type Profile = { steamId: string; name: string; avatar: string; url: string; input: string };
export type Game = { appId: number; name: string; hours: number };
export type Achievement = {
  id: string;
  name: string;
  description: string;
  icon: string;
  iconLocked: string;
  hidden?: boolean;
  percent?: number | null;
  steamUnlocked: boolean;
  unlockTime: number | null;
};
export type Note = { text: string; url: string };
export type AchData = { list: Achievement[]; fetchedAt: number };

export type State = {
  apiKey: string;
  profile: Profile | null;
  library: Game[];
  libraryFetchedAt: number | null;
  tracked: number[];
  achievements: Record<number, AchData>;
  // done[appId][achievementId] = true  (ručne alebo zo Steamu označené ako splnené)
  done: Record<number, Record<string, true>>;
  // notes[appId][achievementId] = poznámka + odkaz na video guide
  notes: Record<number, Record<string, Note>>;
  // doneAt[appId][achievementId] = čas ručného označenia (ms); pre históriu a štatistiky
  doneAt: Record<number, Record<string, number>>;
  // tags[appId][achievementId] = štítky ("!názov" = zamietnutý návrh)
  tags: Record<number, Record<string, string[]>>;
};

export const EMPTY: State = {
  apiKey: "",
  profile: null,
  library: [],
  libraryFetchedAt: null,
  tracked: [],
  achievements: {},
  done: {},
  notes: {},
  doneAt: {},
  tags: {},
};

const KEY = "trophyhelper:v1";

export function useStore() {
  const [state, setState] = useState<State>(EMPTY);
  const [ready, setReady] = useState(false);
  const loaded = useRef(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) setState({ ...EMPTY, ...JSON.parse(raw) });
    } catch {}
    loaded.current = true;
    setReady(true);
  }, []);

  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {}
  }, [state]);

  const update = useCallback((fn: (s: State) => State) => setState(fn), []);
  const reset = useCallback(() => setState((s) => ({ ...EMPTY, apiKey: s.apiKey })), []);
  return { state, update, reset, ready };
}
