import { ArrowUp, Check, Clock, DotsSixVertical, Moon, PencilSimple, Plus, Sparkle, SunHorizon, Trash } from "@phosphor-icons/react"
import { useState } from "react"
import { formatLong, type DayKey } from "../lib/date"
import { newId } from "../lib/store"
import type { AppData, RoutineItem } from "../lib/types"
import { Sheet } from "./Sheet"
import { control, DashedEmpty, listRow, PillHeader, pillAction, TimeField, btn } from "./ui"

const field = `${control} h-11 w-full px-3 text-[15px]`
export const RoutineIcon = ({ item, size = 18 }: { item: RoutineItem; size?: number }) =>
  !item.daily ? (
    <Clock size={size} className="shrink-0 text-ink-3" />
  ) : item.when === "morning" ? (
    <SunHorizon size={size} className="shrink-0 text-[var(--h-orange)]" />
  ) : (
    <Moon size={size} className="shrink-0 text-[var(--h-violet)]" />
  )

/** Drag data type for a routine moment, so day columns only react to these. */
export const ROUTINE_DRAG = "application/x-routine"

/**
 * Quick list: things you do often, defined once. + adds one to today, ✓ adds it to today already
 * done, or drag it onto any day. Wake up and sleep stay on every day (noted below).
 */
export function RoutineCard({
  data,
  today,
  onAddToday,
  onAskAi,
  onCreate,
  onEdit,
}: {
  data: AppData
  today: DayKey
  /** Add the item to today as a one-off task; `done` adds it ticked. */
  onAddToday: (item: RoutineItem, done: boolean) => void
  /** A sentence for the local AI to turn into tasks ("mai 7h đi chợ 30 phút"). */
  onAskAi: (note: string) => void
  onCreate: (name: string) => void
  onEdit: () => void
}) {
  const [open, setOpen] = useState(true)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState("")
  // A short "Added" note on the row you just used.
  const [flash, setFlash] = useState<{ id: string; done: boolean } | null>(null)
  const [ask, setAsk] = useState("")
  const own = data.routine.items.filter((i) => !i.daily)
  const daily = data.routine.items.filter((i) => i.daily)
  // How many of each are on today already, and how many of those are done (matched by name).
  const todayTasks = data.tasks.filter((t) => t.day === today)
  const countOf = (n: string) => todayTasks.filter((t) => t.name === n)
  const create = () => {
    if (name.trim()) onCreate(name)
    setName("")
    setAdding(false)
  }
  const add = (i: RoutineItem, done: boolean) => {
    onAddToday(i, done)
    setFlash({ id: i.id, done })
    setTimeout(() => setFlash((f) => (f?.id === i.id ? null : f)), 1400)
  }

  return (
    <section>
      <PillHeader label="Quick list" count={String(own.length)} open={open} onToggle={() => setOpen((o) => !o)}>
        <button onClick={onEdit} aria-label="Edit quick list" title="Edit quick list" className={pillAction}>
          <PencilSimple size={14} weight="bold" />
        </button>
        <button
          onClick={() => {
            setOpen(true)
            setAdding(true)
          }}
          aria-label="New quick item"
          title="New quick item"
          className={pillAction}
        >
          <Plus size={14} weight="bold" />
        </button>
      </PillHeader>

      {open && (
        <>
          {/* Tell the local AI in a sentence; it opens with the tasks it read, to check and add. */}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (!ask.trim()) return
              onAskAi(ask.trim())
              setAsk("")
            }}
            className="mt-2.5 flex h-11 items-center gap-2 rounded-2xl border border-line bg-surface pr-1.5 pl-3 shadow-card focus-within:border-accent"
          >
            <Sparkle size={16} weight="fill" className="shrink-0 text-accent" />
            <input
              value={ask}
              onChange={(e) => setAsk(e.target.value)}
              maxLength={500}
              placeholder="Tell AI: mai 7h đi chợ 30 phút…"
              aria-label="Add tasks with AI"
              title="⌘K"
              className="h-full min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-3"
            />
            <button type="submit" disabled={!ask.trim()} aria-label="Read with AI" className="press grid size-8 shrink-0 place-items-center rounded-full bg-accent text-on-accent disabled:opacity-30">
              <ArrowUp size={15} weight="bold" />
            </button>
          </form>
          <p className="mt-2 px-1 text-xs text-ink-3">+ adds to today · ✓ adds it done · or drag onto any day.</p>
          <ul className="mt-2.5 space-y-2.5">
            {own.map((i) => {
              const on = countOf(i.name)
              const doneToday = on.filter((t) => t.done).length
              const f = flash?.id === i.id ? flash : null
              return (
                <li
                  key={i.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData(ROUTINE_DRAG, i.id)
                    e.dataTransfer.setData("text/plain", i.name)
                    e.dataTransfer.effectAllowed = "copy"
                  }}
                  title="Drag onto a day"
                  className={`${listRow} cursor-grab select-none active:cursor-grabbing`}
                >
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-surface-2 text-ink-2" aria-hidden>
                    <DotsSixVertical size={14} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium">{i.name}</span>
                    {f ? (
                      <span className="block text-[11px] text-accent">{f.done ? "Added to today · done" : "Added to today"}</span>
                    ) : on.length > 0 ? (
                      <span className="block text-[11px] text-ink-3">
                        Today ×{on.length}
                        {doneToday ? ` · ${doneToday} done` : ""}
                      </span>
                    ) : null}
                  </span>
                  <button
                    onClick={() => add(i, false)}
                    aria-label={`Add ${i.name} to today`}
                    title="Add to today"
                    className="press grid size-8 shrink-0 place-items-center rounded-full bg-surface-2 text-ink-2"
                  >
                    <Plus size={15} weight="bold" />
                  </button>
                  <button
                    onClick={() => add(i, true)}
                    aria-label={`Add ${i.name} to today, done`}
                    title="Add to today, done"
                    className={`press grid size-8 shrink-0 place-items-center rounded-full border-[1.5px] ${
                      f?.done ? "border-transparent bg-accent text-on-accent" : "border-ink-2 text-ink-2"
                    }`}
                  >
                    <Check size={14} weight="bold" className={f?.done ? "pop" : ""} />
                  </button>
                </li>
              )
            })}
            {adding && (
              <li className={listRow}>
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-surface-2 text-ink-3" aria-hidden>
                  <Plus size={14} />
                </span>
                <input
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") create()
                    if (e.key === "Escape") {
                      setName("")
                      setAdding(false)
                    }
                  }}
                  onBlur={create}
                  maxLength={40}
                  placeholder="Name, then Enter"
                  aria-label="New quick item"
                  className="h-9 min-w-0 flex-1 bg-transparent text-[13.5px] font-medium text-ink outline-none placeholder:font-normal placeholder:text-ink-3"
                />
              </li>
            )}
            {own.length === 0 && !adding && (
              <li>
                <DashedEmpty text="Things you do often" onAdd={() => setAdding(true)} addLabel="New quick item" />
              </li>
            )}
          </ul>
          {daily.length > 0 && (
            <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-xs text-ink-3">
              {daily.map((i) => (
                <span key={i.id} className="flex items-center gap-1">
                  <RoutineIcon item={i} size={14} /> {i.name}
                </span>
              ))}
              <span>· on every day</span>
            </p>
          )}
        </>
      )}
    </section>
  )
}

export type RoutineEntry = { item: RoutineItem; day: DayKey; suggested: string; logged?: string }

/**
 * Log the time of one or more routine moments. Each time starts filled in (now, or your usual time).
 * `auto` is the version that opens by itself: it says hello and has "Later" to skip it for today.
 */
export function RoutineLogSheet({
  entries,
  auto = false,
  onSave,
  onClear,
  onRemove,
  onLater,
  onClose,
  future = false,
}: {
  entries: RoutineEntry[]
  auto?: boolean
  /** A day that hasn't come yet: nothing to log, only taking an added moment off. */
  future?: boolean
  onSave: (values: { item: RoutineItem; day: DayKey; time: string }[]) => void
  onClear?: (e: RoutineEntry) => void
  /** Take a moment you added off this day (not for every-day ones). */
  onRemove?: (e: RoutineEntry) => void
  onLater?: () => void
  onClose: () => void
}) {
  const [times, setTimes] = useState(() => entries.map((e) => e.logged ?? e.suggested))
  const morning = entries.every((e) => e.item.when === "morning")
  const evening = entries.every((e) => e.item.when === "evening")
  const title = auto ? (morning ? "Good morning" : evening ? "Time for bed?" : "Routine") : entries.length === 1 ? entries[0].item.name : "Routine"

  return (
    <Sheet title={title} onClose={onClose} roomy>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          onSave(entries.map((en, i) => ({ item: en.item, day: en.day, time: times[i] })).filter((v) => v.time))
          onClose()
        }}
      >
        {auto && <p className="-mt-2 mb-4 text-sm text-ink-3">{morning ? "What time did you get up?" : evening ? "Roughly when are you going to sleep?" : "Log your times."}</p>}
        <div className="space-y-3">
          {entries.map((en, i) => (
            <div key={en.item.id} className="flex items-center gap-3 rounded-2xl bg-surface-2 p-3">
              <RoutineIcon item={en.item} size={22} />
              <label className="min-w-0 flex-1" htmlFor={`rt-${en.item.id}`}>
                <span className="block font-semibold">{en.item.name}</span>
                <span className="block text-xs text-ink-3">
                  {formatLong(en.day)}
                  {!future && !en.logged && en.item.daily && en.item.when === "evening" ? " · usual time filled in" : ""}
                  {!future && !en.logged && (!en.item.daily || en.item.when === "morning") ? " · now filled in" : ""}
                </span>
              </label>
              {!future && (
              <TimeField
                id={`rt-${en.item.id}`}
                label={`${en.item.name} time`}
                value={times[i]}
                onChange={(v) => setTimes((ts) => ts.map((t, j) => (j === i ? v : t)))}
              />
              )}
            </div>
          ))}
        </div>
        {future ? (
          <p className="mt-4 text-sm text-ink-3">You can log the time on the day itself.</p>
        ) : (
          <button type="submit" className={`${btn.primary} mt-5 w-full`}>
            {entries.some((e) => e.logged) ? "Save" : "Log"}
          </button>
        )}
        {auto && onLater && (
          <button
            type="button"
            onClick={() => {
              onLater()
              onClose()
            }}
            className={`${btn.ghost} mt-2 w-full`}
          >
            Later
          </button>
        )}
        {!auto && onClear && entries.length === 1 && entries[0].logged && (
          <button
            type="button"
            onClick={() => {
              onClear(entries[0])
              onClose()
            }}
            className={`${btn.dangerGhost} mt-2 w-full`}
          >
            Clear this time
          </button>
        )}
        {!auto && onRemove && entries.length === 1 && !entries[0].item.daily && (
          <button
            type="button"
            onClick={() => {
              onRemove(entries[0])
              onClose()
            }}
            className={`${btn.ghost} mt-2 w-full`}
          >
            Remove from this day
          </button>
        )}
      </form>
    </Sheet>
  )
}

/** Rename or remove routine moments, and choose which are on every day (those are asked about by themselves). */
export function RoutineEditSheet({ items, onSave, onClose }: { items: RoutineItem[]; onSave: (items: RoutineItem[]) => void; onClose: () => void }) {
  const [list, setList] = useState<RoutineItem[]>(items)
  const set = (i: number, patch: Partial<RoutineItem>) => setList((l) => l.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  return (
    <Sheet title="Edit routine" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          onSave(list.map((x) => ({ ...x, name: x.name.trim() })).filter((x) => x.name))
          onClose()
        }}
      >
        <p className="-mt-2 mb-4 text-sm text-ink-3">
          Every-day moments are on all days and asked about by themselves (morning ones in the morning, evening ones at night). The others you drag or tap onto days.
        </p>
        <ul className="space-y-2">
          {list.map((x, i) => (
            <li key={x.id} className="rounded-2xl border border-line p-2">
              <div className="flex items-center gap-1.5">
                <input value={x.name} onChange={(e) => set(i, { name: e.target.value })} maxLength={40} aria-label={`Name ${i + 1}`} className={`${field} h-10 min-w-0 flex-1`} />
                <button type="button" onClick={() => setList((l) => l.filter((_, j) => j !== i))} aria-label={`Remove ${x.name}`} className="press grid size-9 shrink-0 place-items-center rounded-lg text-ink-3">
                  <Trash size={16} />
                </button>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  aria-pressed={!!x.daily}
                  onClick={() => set(i, { daily: !x.daily || undefined })}
                  className={`press flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold ${x.daily ? "bg-accent-soft text-accent" : "bg-surface-2 text-ink-3"}`}
                >
                  {x.daily ? <Check size={13} weight="bold" /> : null} Every day
                </button>
                {x.daily && (
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1">
                  {(
                    [
                      ["morning", "Morning", SunHorizon],
                      ["evening", "Evening", Moon],
                    ] as const
                  ).map(([w, text, I]) => (
                    <button
                      key={w}
                      type="button"
                      aria-pressed={x.when === w}
                      onClick={() => set(i, { when: w })}
                      className={`press flex h-8 items-center justify-center gap-1 rounded-lg px-2 text-xs font-semibold ${x.when === w ? "bg-surface text-ink shadow-card" : "text-ink-2"}`}
                    >
                      <I size={14} /> {text}
                    </button>
                  ))}
                </div>
                )}
                {x.daily && x.when === "evening" && (
                  <label className="flex items-center gap-1.5 text-xs text-ink-3">
                    Guess until you have logs
                    <TimeField value={x.usual ?? "23:00"} onChange={(v) => set(i, { usual: v || undefined })} label="Usual bedtime" size="sm" />
                  </label>
                )}
              </div>
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={() => setList((l) => [...l, { id: newId(), name: "", when: "morning" }])}
          className="press mt-2 inline-flex h-10 items-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-accent"
        >
          <Plus size={16} weight="bold" /> Add a moment
        </button>
        <button type="submit" className={`${btn.primary} mt-4 w-full`}>
          Save routine
        </button>
      </form>
    </Sheet>
  )
}
