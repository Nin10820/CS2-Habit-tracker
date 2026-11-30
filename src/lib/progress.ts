/*
 * History: one focus score per day, and whether it beat your recent days by 1%.
 *
 * The score (0–100) mixes three things, each 0–1:
 *  - how focused you felt (your 1–10 check-in)      × 40%
 *  - focus-clock time, against FOCUS_GOAL_MIN        × 30%
 *  - share of the day's tasks done                   × 30%
 * Parts a day doesn't have (no check-in yet) are left out and the rest re-weighted.
 * Days with nothing done, no focus time and no check-in have no score.
 *
 * The 1% goal: today's score against the average of your last 7 scored days, times 1.01.
 */
import { addDays, range, type DayKey } from "./date"
import { dayTotals } from "./stats"
import type { AppData } from "./types"

/** Focus-clock minutes that count as a full day of focus in the score. */
export const FOCUS_GOAL_MIN = 180
/** How many earlier scored days the 1% target compares against. */
export const BASE_DAYS = 7
export const STEP = 1.01

export type DayScore = {
  day: DayKey
  score: number | null
  rating?: number
  focusMin: number
  done: number
  total: number
  rate: number | null
  /** Average of the last BASE_DAYS scored days before this one. */
  base: number | null
  /** base × 1.01: the score to beat. */
  target: number | null
}

function scoreOf(rating: number | undefined, focusMin: number, rate: number | null, counted: boolean): number | null {
  if (!counted && rating === undefined) return null
  const parts: [number, number][] = [[Math.min(1, focusMin / FOCUS_GOAL_MIN), 0.3]]
  if (rating !== undefined) parts.push([(rating - 1) / 9, 0.4])
  if (rate !== null) parts.push([rate, 0.3])
  const w = parts.reduce((a, [, x]) => a + x, 0)
  return Math.round((parts.reduce((a, [v, x]) => a + v * x, 0) / w) * 1000) / 10
}

/** Scores for every day from `from` to `today`, each with its 1% target. */
export function dayScores(data: AppData, from: DayKey, today: DayKey): DayScore[] {
  // Start early enough that the first shown day has its 7 days to compare with.
  const start = addDays(from, -BASE_DAYS * 2)
  const all = range(start < data.startedAt ? data.startedAt : start, today).map((day) => {
    const { done, total, rate } = dayTotals(data, day, today)
    const rating = data.journal[day]?.rating
    const focusMin = Math.round((data.focus[day] ?? 0) / 60)
    // A day only counts once something happened on it: a task done or focus-clock time
    // (or a check-in). Days you didn't use the app aren't zeros that drag the average down.
    const counted = (rate !== null && done > 0) || focusMin > 0
    return { day, score: scoreOf(rating, focusMin, rate, counted), rating, focusMin, done, total, rate }
  })
  return all
    .map((d, i) => {
      const prev = all.slice(0, i).filter((x) => x.score !== null).slice(-BASE_DAYS)
      const base = prev.length ? prev.reduce((a, x) => a + x.score!, 0) / prev.length : null
      return { ...d, base, target: base === null ? null : Math.min(100, base * STEP) }
    })
    .filter((d) => d.day >= from)
}

/** Change against the base, as a share: 0.034 = +3.4%. */
export const change = (d: DayScore) => (d.score === null || !d.base ? null : (d.score - d.base) / d.base)
export const beat = (d: DayScore) => d.score !== null && d.score > 0 && d.target !== null && d.score >= d.target
export const signed = (r: number) => `${r >= 0 ? "+" : "−"}${Math.abs(Math.round(r * 1000) / 10)}%`
