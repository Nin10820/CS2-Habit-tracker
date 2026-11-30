import {
  CaretLeft,
  CaretRight,
  Sparkle,
  TrendDown,
  TrendUp,
} from "@phosphor-icons/react";
import { useEffect, useMemo, useState } from "react";
import { findEngine, reviewDay, type Engine } from "../lib/ai";
import {
  addDays,
  dayOfMonth,
  formatDow,
  formatLong,
  type DayKey,
} from "../lib/date";
import {
  BASE_DAYS,
  beat,
  change,
  dayScores,
  FOCUS_GOAL_MIN,
  signed,
  type DayScore,
} from "../lib/progress";
import type { AppData, JournalEntry } from "../lib/types";
import { Sheet } from "./Sheet";
import { btn, field } from "./ui";

const DAYS = 30;
const W = 320;
const H = 132;
const PAD_L = 26;
const PAD_R = 4;
const TOP = 6;
const BOT = 18;

/**
 * History: check in on each day (how focused you felt, a note), see a score that mixes that with your
 * focus-clock time and tasks done, and whether you beat your last 7 days by 1%. A local AI can read the day.
 */
export function HistorySheet({
  data,
  today,
  onSave,
  onClose,
}: {
  data: AppData;
  today: DayKey;
  onSave: (day: DayKey, patch: Partial<JournalEntry>) => void;
  onClose: () => void;
}) {
  const [day, setDay] = useState(today);
  const scores = useMemo(
    () => dayScores(data, addDays(today, -(DAYS - 1)), today),
    [data, today],
  );
  const s = scores.find((x) => x.day === day) ?? scores[scores.length - 1];
  const entry = data.journal[day] ?? {};

  // The note is typed locally and saved as you go; switching days loads that day's note.
  const [note, setNote] = useState(entry.note ?? "");
  useEffect(() => setNote(data.journal[day]?.note ?? ""), [day]);

  const [engine, setEngine] = useState<Engine | null | "checking">("checking");
  useEffect(() => void findEngine().then(setEngine), []);
  const [busy, setBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const readDay = async () => {
    if (!engine || engine === "checking") return;
    setBusy(true);
    setAiError(null);
    try {
      const upTo = scores.filter((x) => x.day <= day).slice(-(BASE_DAYS + 1));
      const text = await reviewDay(
        engine,
        upTo.map((x) => ({
          ...x,
          note: x.day === day ? note : data.journal[x.day]?.note,
        })),
      );
      onSave(day, { note: note.trim() || undefined, ai: text || undefined });
    } catch (e) {
      setAiError(
        e instanceof Error ? e.message : "The AI couldn't read the day.",
      );
    } finally {
      setBusy(false);
    }
  };

  const scored = scores.filter((x) => x.score !== null && x.target !== null);
  const last14 = scored.slice(-14);
  const wins = last14.filter(beat).length;
  const avg = (xs: DayScore[]) =>
    xs.length ? xs.reduce((a, x) => a + x.score!, 0) / xs.length : null;
  const thisWeek = avg(scores.slice(-7).filter((x) => x.score !== null));
  const lastWeek = avg(scores.slice(-14, -7).filter((x) => x.score !== null));
  const ch = change(s);

  return (
    <Sheet
      title="History"
      onClose={onClose}
      wide
      header={
        <p className="text-xs font-medium text-ink-3">
          1% better than your last {BASE_DAYS} days, every day
        </p>
      }
    >
      {/* Day picker */}
      <div className="flex items-center gap-2">
        <button
          onClick={() => setDay((d) => addDays(d, -1))}
          aria-label="Previous day"
          className="press grid size-9 place-items-center rounded-lg bg-surface-2 text-ink-2"
        >
          <CaretLeft size={16} weight="bold" />
        </button>
        <p className="min-w-0 flex-1 text-center text-[15px] font-semibold">
          {day === today ? `Today · ${formatLong(day)}` : formatLong(day)}
        </p>
        <button
          onClick={() => setDay((d) => addDays(d, 1))}
          disabled={day >= today}
          aria-label="Next day"
          className="press grid size-9 place-items-center rounded-lg bg-surface-2 text-ink-2 disabled:opacity-40"
        >
          <CaretRight size={16} weight="bold" />
        </button>
      </div>

      {/* Score and the 1% verdict */}
      <div className="mt-4 grid gap-3 sm:grid-cols-[auto_1fr]">
        <div className="rounded-2xl bg-surface-2 px-4 py-3">
          <p className="text-xs text-ink-3">
            Focus score{day === today ? " · so far" : ""}
          </p>
          <p className="text-4xl font-semibold tabular-nums">
            {s.score ?? "–"}
          </p>
        </div>
        <div className="flex flex-col justify-center rounded-2xl border border-line px-4 py-3">
          {s.score === null ? (
            <p className="text-sm text-ink-3">
              Nothing to score yet: rate the day below or run the focus clock.
            </p>
          ) : s.target === null ? (
            <p className="text-sm text-ink-2">
              Your first scored day. From tomorrow it's compared with this.
            </p>
          ) : (
            <>
              <p
                className={`flex items-center gap-1.5 text-base font-semibold ${beat(s) ? "text-accent" : "text-ink"}`}
              >
                {ch !== null && ch >= 0 ? (
                  <TrendUp size={18} weight="bold" />
                ) : (
                  <TrendDown size={18} weight="bold" />
                )}
                {ch !== null && signed(ch)} vs your last {BASE_DAYS} days
                <span
                  className={`ml-1 rounded-full px-2 py-0.5 text-xs ${beat(s) ? "bg-accent/15 text-accent" : "bg-surface-2 text-ink-3"}`}
                >
                  {beat(s)
                    ? "1% beaten"
                    : `${(s.target - s.score).toFixed(1)} short`}
                </span>
              </p>
              <p className="mt-1 text-xs text-ink-3 tabular-nums">
                Average {s.base!.toFixed(1)} → target {s.target.toFixed(1)}
              </p>
            </>
          )}
          <p className="mt-2 flex flex-wrap gap-x-3 text-xs text-ink-3 tabular-nums">
            <span>
              <strong className="font-semibold text-ink-2">
                {s.rating ?? "–"}
              </strong>
              /10 felt
            </span>
            <span>
              <strong className="font-semibold text-ink-2">{s.focusMin}</strong>
              /{FOCUS_GOAL_MIN} min focus clock
            </span>
            <span>
              <strong className="font-semibold text-ink-2">
                {s.done}/{s.total}
              </strong>{" "}
              tasks done
            </span>
          </p>
        </div>
      </div>

      {/* Check-in */}
      <p className="mt-5 text-sm font-semibold">How focused were you?</p>
      <div
        className="mt-2 grid grid-cols-10 gap-1"
        role="radiogroup"
        aria-label="How focused were you, 1 to 10"
      >
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
          <button
            key={n}
            role="radio"
            aria-checked={entry.rating === n}
            onClick={() =>
              onSave(day, { rating: entry.rating === n ? undefined : n })
            }
            className={`press h-10 rounded-lg text-sm font-semibold tabular-nums ${entry.rating === n ? "bg-accent text-white" : "bg-surface-2 text-ink-2"}`}
          >
            {n}
          </button>
        ))}
      </div>
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        onBlur={() => onSave(day, { note: note.trim() || undefined })}
        rows={3}
        maxLength={2000}
        placeholder="What helped you focus? What pulled you away?"
        aria-label="Note for the day"
        className={field("md", "mt-3 h-auto resize-none py-2.5 leading-6")}
      />

      {/* AI read of the day */}
      <div className="mt-3 rounded-2xl border border-line p-3">
        <div className="flex items-center justify-between gap-3">
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <Sparkle size={16} weight="fill" className="text-accent" /> AI read
            of the day
          </p>
          <button
            onClick={readDay}
            disabled={busy || !engine || engine === "checking"}
            className={`${btn.secondary} h-9 px-3 text-sm`}
          >
            {busy ? "Reading…" : entry.ai ? "Read again" : "Read my day"}
          </button>
        </div>
        {entry.ai ? (
          <p className="mt-2 text-sm leading-6 whitespace-pre-wrap text-ink-2">
            {entry.ai}
          </p>
        ) : (
          <p className="mt-2 text-xs text-ink-3">
            {engine === null
              ? "No local AI here: start Ollama, or use a browser with WebGPU."
              : "Compares the day with your last ones, uses your note, and gives one small thing to do better tomorrow."}
          </p>
        )}
        {aiError && (
          <p className="mt-2 text-sm text-danger" role="alert">
            {aiError}
          </p>
        )}
      </div>

      {/* Trend */}
      <div className="mt-6 flex items-baseline justify-between gap-3">
        <p className="text-sm font-semibold">Last {DAYS} days</p>
        <p className="text-xs text-ink-3 tabular-nums">
          1% beaten on {wins} of {last14.length} days
          {thisWeek !== null &&
            lastWeek !== null &&
            ` · this week ${signed((thisWeek - lastWeek) / (lastWeek || 1))} vs last`}
        </p>
      </div>
      <Trend scores={scores} day={day} today={today} onPick={setDay} />
      <p className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-ink-3">
        <span className="flex items-center gap-1.5">
          <span
            className="inline-block size-2 rounded-sm"
            style={{ background: "var(--chart-done)" }}
          />{" "}
          1% beaten
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block size-2 rounded-sm bg-ink-3/35" /> not
          yet
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-px w-3 bg-ink" /> target
        </span>
      </p>

      {/* Day list, newest first */}
      <ul className="mt-4 divide-y divide-line">
        {[...scores]
          .reverse()
          .filter((x) => x.score !== null || data.journal[x.day])
          .map((x) => {
            const c = change(x);
            return (
              <li key={x.day}>
                <button
                  onClick={() => setDay(x.day)}
                  className={`flex w-full items-start gap-3 py-2.5 text-left ${x.day === day ? "text-ink" : "text-ink-2"}`}
                >
                  <span className="w-16 shrink-0 text-sm">
                    <span className="font-semibold">{formatDow(x.day)}</span>{" "}
                    {dayOfMonth(x.day)}
                  </span>
                  <span className="w-10 shrink-0 text-sm font-semibold tabular-nums">
                    {x.score ?? "–"}
                  </span>
                  <span
                    className={`w-16 shrink-0 text-xs tabular-nums ${beat(x) ? "text-accent" : "text-ink-3"}`}
                  >
                    {c === null ? "" : signed(c)}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-xs text-ink-3">
                    {data.journal[x.day]?.note ?? ""}
                  </span>
                </button>
              </li>
            );
          })}
      </ul>
    </Sheet>
  );
}

/** Score per day as bars (filled when the 1% target was beaten), with each day's target as a tick. */
function Trend({
  scores,
  day,
  today,
  onPick,
}: {
  scores: DayScore[];
  day: DayKey;
  today: DayKey;
  onPick: (d: DayKey) => void;
}) {
  const slot = (W - PAD_L - PAD_R) / scores.length;
  const cx = (i: number) => PAD_L + slot * (i + 0.5);
  const y = (v: number) => TOP + (1 - v / 100) * (H - TOP - BOT);
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="mt-2 w-full overflow-visible"
      role="img"
      aria-label={`Focus score, last ${scores.length} days`}
    >
      {[0, 50, 100].map((v) => (
        <g key={v}>
          <line
            x1={PAD_L}
            x2={W - PAD_R}
            y1={y(v)}
            y2={y(v)}
            stroke="var(--border)"
            strokeWidth="1"
          />
          <text
            x={PAD_L - 5}
            y={y(v) + 3}
            textAnchor="end"
            fontSize="8"
            fill="var(--text-3)"
          >
            {v}
          </text>
        </g>
      ))}
      {scores.map((x, i) => {
        const bw = Math.max(2, slot - 3);
        const sel = x.day === day;
        return (
          <g key={x.day}>
            {sel && (
              <rect
                x={cx(i) - slot / 2}
                y={0}
                width={slot}
                height={H - BOT + 2}
                fill="var(--surface-2)"
              />
            )}
            {x.score !== null && x.score > 0 && (
              <rect
                x={cx(i) - bw / 2}
                y={y(x.score)}
                width={bw}
                height={y(0) - y(x.score)}
                rx={Math.min(2, bw / 2)}
                fill={beat(x) ? "var(--chart-done)" : "var(--text-3)"}
                opacity={beat(x) ? 1 : 0.35}
              />
            )}
            {x.target !== null && (
              <line
                x1={cx(i) - slot / 2 + 0.5}
                x2={cx(i) + slot / 2 - 0.5}
                y1={y(x.target)}
                y2={y(x.target)}
                stroke="var(--text)"
                strokeWidth="1.25"
              />
            )}
            {(i % 5 === (scores.length - 1) % 5 || sel) && (
              <text
                x={cx(i)}
                y={H - 5}
                textAnchor="middle"
                fontSize="8"
                fontWeight={sel || x.day === today ? 600 : 400}
                fill={sel ? "var(--text)" : "var(--text-3)"}
              >
                {dayOfMonth(x.day)}
              </text>
            )}
            <rect
              x={cx(i) - slot / 2}
              y={0}
              width={slot}
              height={H}
              fill="transparent"
              className="cursor-pointer"
              onClick={() => onPick(x.day)}
              aria-label={`${formatDow(x.day)} ${dayOfMonth(x.day)}: ${x.score ?? "no score"}`}
            />
          </g>
        );
      })}
    </svg>
  );
}
