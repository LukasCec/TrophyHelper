"use client";

import { useMemo, useState } from "react";
import * as ToggleGroup from "@radix-ui/react-toggle-group";
import clsx from "clsx";
import { BarChart3, Flame, Gem } from "lucide-react";
import type { Achievement, Game } from "@/lib/store";
import { LANGS, useI18n } from "@/lib/i18n";

const DAY = 86_400_000;
const header = (id: number) => `https://cdn.akamai.steamstatic.com/steam/apps/${id}/header.jpg`;

/** Body za achievement podľa vzácnosti (percento hráčov, ktorí ho majú). */
export const points = (p?: number | null) => (p == null ? 5 : p < 1 ? 100 : p < 5 ? 50 : p < 15 ? 25 : p < 50 ? 10 : 5);

const startOfDay = (ms: number) => {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
const dayKey = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};

type Ev = { appId: number; game: string; ach: Achievement; ts: number | null };

type Props = {
  tracked: number[];
  gameById: Map<number, Game>;
  achievements: Record<number, { list: Achievement[] }>;
  done: Record<number, Record<string, true>>;
  doneAt: Record<number, Record<string, number>>;
};

export function StatsView({ tracked, gameById, achievements, done, doneAt }: Props) {
  const { t, lang } = useI18n();
  const locale = LANGS[lang].locale;
  const [range, setRange] = useState<"30" | "90" | "365" | "all">("90");

  const s = useMemo(() => {
    const events: Ev[] = [];
    let total = 0;
    for (const appId of tracked) {
      const list = achievements[appId]?.list ?? [];
      total += list.length;
      for (const a of list) {
        if (!done[appId]?.[a.id]) continue;
        const ts = a.steamUnlocked && a.unlockTime ? a.unlockTime * 1000 : doneAt[appId]?.[a.id] ?? null;
        events.push({ appId, game: gameById.get(appId)?.name ?? String(appId), ach: a, ts });
      }
    }
    const dated = events.filter((e) => e.ts !== null).sort((a, b) => (a.ts as number) - (b.ts as number));
    const score = events.reduce((n, e) => n + points(e.ach.percent), 0);
    const known = events.filter((e) => typeof e.ach.percent === "number");
    const avg = known.length ? known.reduce((n, e) => n + (e.ach.percent as number), 0) / known.length : null;

    // série dní
    const days = new Set(dated.map((e) => dayKey(e.ts as number)));
    const today = startOfDay(Date.now());
    let cur = 0;
    let d = days.has(dayKey(today)) ? today : today - DAY;
    while (days.has(dayKey(d))) {
      cur++;
      d -= DAY;
    }
    let best = 0, run = 0, prev: number | null = null;
    for (const k of [...new Set(dated.map((e) => startOfDay(e.ts as number)))].sort((a, b) => a - b)) {
      run = prev !== null && Math.round((k - prev) / DAY) === 1 ? run + 1 : 1;
      best = Math.max(best, run);
      prev = k;
    }
    const last30 = dated.filter((e) => (e.ts as number) >= today - 29 * DAY).length;

    const perDay = new Map<number, number>();
    for (const e of dated) perDay.set(startOfDay(e.ts as number), (perDay.get(startOfDay(e.ts as number)) ?? 0) + 1);

    const buckets = [0, 0, 0, 0, 0];
    for (const e of known) {
      const p = e.ach.percent as number;
      buckets[p < 1 ? 0 : p < 5 ? 1 : p < 15 ? 2 : p < 50 ? 3 : 4]++;
    }
    const rarest = [...known].sort((a, b) => (a.ach.percent as number) - (b.ach.percent as number)).slice(0, 5);
    const recent = [...dated].reverse().slice(0, 8);
    return { events, dated, total, score, avg, cur, best, last30, perDay, buckets, rarest, recent, today };
  }, [tracked, achievements, done, doneAt, gameById]);

  // kumulatívny graf
  const series = useMemo(() => {
    if (!s.dated.length) return [];
    const first = startOfDay(s.dated[0].ts as number);
    const start = range === "all" ? Math.min(first, s.today - 13 * DAY) : s.today - (Number(range) - 1) * DAY;
    let acc = s.dated.filter((e) => (e.ts as number) < start).length;
    const out: { t: number; v: number }[] = [];
    for (let day = start; day <= s.today; day += DAY) {
      acc += s.perDay.get(day) ?? 0;
      out.push({ t: day, v: acc });
    }
    return out;
  }, [s, range]);

  if (tracked.length === 0 || s.events.length === 0)
    return (
      <>
        <h1 className="mb-6 text-xl font-semibold tracking-tight">{t("stats")}</h1>
        <div className="mx-auto mt-12 flex max-w-sm flex-col items-center text-center">
          <div className="mb-4 grid size-10 place-items-center rounded-lg border border-border-strong bg-surface">
            <BarChart3 className="size-5 text-subtle" />
          </div>
          <p className="text-subtle">{t("noData")}</p>
        </div>
      </>
    );

  const undated = s.events.length - s.dated.length;
  const kpis: [string, string, string?][] = [
    [String(s.score), t("scoreLabel"), t("scoreHint")],
    [`${s.events.length}/${s.total}`, t("statAch")],
    [s.avg === null ? "–" : `${s.avg.toFixed(1)}%`, t("avgRarity")],
    [t("daysN", { n: s.cur }), t("streakCurrent")],
    [t("daysN", { n: s.best }), t("streakBest")],
    [String(s.last30), t("last30")],
  ];
  const maxBucket = Math.max(1, ...s.buckets);
  const bucketLabels = ["< 1%", "1–5%", "5–15%", "15–50%", "> 50%"];
  const fmt = (ms: number, o?: Intl.DateTimeFormatOptions) => new Date(ms).toLocaleDateString(locale, o);

  return (
    <>
      <h1 className="mb-6 text-xl font-semibold tracking-tight">{t("stats")}</h1>

      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border md:grid-cols-3 lg:grid-cols-6">
        {kpis.map(([v, l, hint]) => (
          <div key={l} className="bg-surface p-4" title={hint}>
            <div className="text-2xl font-semibold tabular-nums tracking-tight">{v}</div>
            <div className="mt-0.5 text-xs text-subtle">{l}</div>
          </div>
        ))}
      </div>

      <Card
        title={t("chartCumulative")}
        right={
          <ToggleGroup.Root
            type="single"
            value={range}
            onValueChange={(v) => v && setRange(v as typeof range)}
            className="inline-flex rounded-md border border-border-strong p-0.5"
          >
            {(["30", "90", "365", "all"] as const).map((r) => (
              <ToggleGroup.Item
                key={r}
                value={r}
                className="h-6 rounded px-2.5 text-xs text-subtle transition-colors data-[state=on]:bg-hover data-[state=on]:text-foreground"
              >
                {t(r === "30" ? "range30" : r === "90" ? "range90" : r === "365" ? "range1y" : "rangeAll")}
              </ToggleGroup.Item>
            ))}
          </ToggleGroup.Root>
        }
      >
        {series.length ? (
          <AreaChart series={series} fmt={fmt} unit={t("statAch")} />
        ) : (
          <p className="py-10 text-center text-subtle">{t("noDated")}</p>
        )}
        {undated > 0 && <p className="mt-2 text-xs text-subtle">{t("undated", { n: undated })}</p>}
      </Card>

      <Card title={t("chartHeatmap")}>
        <Heatmap perDay={s.perDay} today={s.today} fmt={fmt} t={t} />
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title={t("chartRarity")} className="mt-0">
          <div className="flex flex-col gap-2.5">
            {s.buckets.map((n, i) => (
              <div key={i} className="flex items-center gap-3 text-[13px]">
                <span className="w-16 shrink-0 tabular-nums text-subtle">{bucketLabels[i]}</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-border">
                  <div
                    className={clsx("h-full rounded-full", i < 2 ? "bg-amber-500" : "bg-accent")}
                    style={{ width: `${(n / maxBucket) * 100}%` }}
                  />
                </div>
                <span className="w-8 shrink-0 text-right tabular-nums">{n}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card title={t("rarestUnlocks")} className="mt-0">
          <ul className="flex flex-col gap-2.5">
            {s.rarest.map((e) => (
              <li key={`${e.appId}-${e.ach.id}`} className="flex items-center gap-3">
                <img src={e.ach.icon || e.ach.iconLocked} alt="" className="size-9 shrink-0 rounded" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-medium">{e.ach.name}</div>
                  <div className="truncate text-xs text-subtle">{e.game}</div>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium tabular-nums text-amber-500">
                  <Gem className="size-3" /> {e.ach.percent}%
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card title={t("recent")}>
        <ul className="divide-y divide-border">
          {s.recent.map((e) => (
            <li key={`${e.appId}-${e.ach.id}`} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
              <img src={e.ach.icon || e.ach.iconLocked} alt="" className="size-9 shrink-0 rounded" />
              <img src={header(e.appId)} alt="" className="hidden h-9 w-20 shrink-0 rounded object-cover sm:block" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium">{e.ach.name}</div>
                <div className="truncate text-xs text-subtle">{e.game}</div>
              </div>
              <span className="shrink-0 text-xs tabular-nums text-subtle">{fmt(e.ts as number, { day: "numeric", month: "short", year: "numeric" })}</span>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}

function Card({ title, right, children, className }: { title: string; right?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={clsx("mt-4 rounded-lg border border-border bg-surface p-4", className)}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-[13px] font-medium">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

function AreaChart({ series, fmt, unit }: { series: { t: number; v: number }[]; fmt: (ms: number, o?: Intl.DateTimeFormatOptions) => string; unit: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 800, H = 220, pl = 34, pr = 8, pt = 10, pb = 22;
  const n = series.length;
  const max = Math.max(1, ...series.map((p) => p.v));
  const step = Math.pow(10, Math.floor(Math.log10(max)));
  const top = Math.ceil(max / step) * step;
  const x = (i: number) => pl + (n <= 1 ? 0 : i / (n - 1)) * (W - pl - pr);
  const y = (v: number) => pt + (1 - v / top) * (H - pt - pb);
  const line = series.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.v).toFixed(1)}`).join(" ");
  const area = `${line} L${x(n - 1).toFixed(1)} ${y(0)} L${x(0).toFixed(1)} ${y(0)} Z`;
  const xt = [0, 1, 2, 3].map((k) => Math.round((k / 3) * (n - 1)));
  const yt = [0, top / 2, top];
  const span = series[n - 1].t - series[0].t;

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full"
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const rel = ((e.clientX - r.left) / r.width) * W;
          setHover(Math.max(0, Math.min(n - 1, Math.round(((rel - pl) / (W - pl - pr)) * (n - 1)))));
        }}
      >
        {yt.map((v) => (
          <g key={v}>
            <line x1={pl} x2={W - pr} y1={y(v)} y2={y(v)} stroke="var(--border)" strokeWidth="1" />
            <text x={pl - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--subtle)">{Math.round(v)}</text>
          </g>
        ))}
        <path d={area} fill="var(--accent)" fillOpacity="0.12" />
        <path d={line} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" />
        {xt.map((i, k) => (
          <text key={k} x={x(i)} y={H - 6} textAnchor={k === 0 ? "start" : k === 3 ? "end" : "middle"} fontSize="11" fill="var(--subtle)">
            {fmt(series[i].t, span > 300 * DAY ? { month: "short", year: "2-digit" } : { day: "numeric", month: "short" })}
          </text>
        ))}
        {hover !== null && (
          <>
            <line x1={x(hover)} x2={x(hover)} y1={pt} y2={y(0)} stroke="var(--border-strong)" />
            <circle cx={x(hover)} cy={y(series[hover].v)} r="4" fill="var(--accent)" stroke="var(--surface)" strokeWidth="2" />
          </>
        )}
      </svg>
      {hover !== null && (
        <div
          className="pointer-events-none absolute top-0 -translate-x-1/2 whitespace-nowrap rounded-md border border-border-strong bg-surface px-2 py-1 text-xs shadow-lg"
          style={{ left: `${Math.min(88, Math.max(12, (x(hover) / W) * 100))}%` }}
        >
          <span className="text-subtle">{fmt(series[hover].t, { day: "numeric", month: "short", year: "numeric" })}</span>{" "}
          <b className="tabular-nums">{series[hover].v}</b> {unit}
        </div>
      )}
    </div>
  );
}

function Heatmap({
  perDay, today, fmt, t,
}: {
  perDay: Map<number, number>;
  today: number;
  fmt: (ms: number, o?: Intl.DateTimeFormatOptions) => string;
  t: ReturnType<typeof useI18n>["t"];
}) {
  const weeks = 26;
  const dow = (new Date(today).getDay() + 6) % 7; // pondelok = 0
  const start = today - ((weeks - 1) * 7 + dow) * DAY;
  const cells: number[] = [];
  for (let d = start; d <= today; d += DAY) cells.push(d);
  const shade = (n: number) =>
    n === 0 ? "bg-hover" : n === 1 ? "bg-accent/30" : n === 2 ? "bg-accent/50" : n <= 4 ? "bg-accent/75" : "bg-accent";

  return (
    <div>
      <div
        className="grid max-w-2xl grid-flow-col grid-rows-7 gap-1"
        style={{ gridAutoColumns: "minmax(0, 1fr)" }}
      >
        {cells.map((d) => {
          const n = perDay.get(d) ?? 0;
          return (
            <div
              key={d}
              className={clsx("aspect-square rounded-[3px]", shade(n))}
              title={`${fmt(d, { day: "numeric", month: "short", year: "numeric" })}: ${t("unlocksN", { n })}`}
            />
          );
        })}
      </div>
      <div className="mt-3 flex items-center gap-1.5 text-xs text-subtle">
        <Flame className="size-3.5" /> {t("less")}
        {[0, 1, 2, 3, 5].map((n) => <span key={n} className={clsx("size-3 rounded-[3px]", shade(n))} />)}
        {t("more")}
      </div>
    </div>
  );
}
