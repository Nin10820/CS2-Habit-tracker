import { ArrowUp, ArrowUpRight, Check, CheckCircle, MagnifyingGlass, PencilSimple, X } from "@phosphor-icons/react"
import { useState, type MouseEvent } from "react"
import { celebrate } from "../lib/celebrate"
import { colorVar, type DayItem, type GroupDef } from "../lib/types"
import { DashedEmpty, listRow } from "./ui"

type Props = {
  group: GroupDef
  items: DayItem[]
  onToggle: (item: DayItem) => void
  onFocus: (item: DayItem) => void
  /** Open the group's context and task list (with Edit inside). */
  onOpen: () => void
  /** Put this group on today (the + in its empty box). */
  onPlanToday?: () => void
  /** "kind:id" of today's focused item, if any. */
  focusedId?: string
  /**
   * A main goal: log what you did for it today (added to today, done). `picks` is its list, searched by the
   * log field; `lastMinutes` the length you last logged for a name; `onCreate` adds a new one to the list.
   */
  goal?: {
    picks: string[]
    lastMinutes: Record<string, number>
    onLog: (name: string, minutes?: number) => void
    onCreate: (name: string) => void
    onRemove: (name: string) => void
  }
}

/**
 * "làm màn checkout 2h" → name "làm màn checkout", 120 minutes. Reads h / giờ / tiếng / p / phút / m / min,
 * and "1h30". Without a length, only the name.
 */
export function readLog(text: string): { name: string; minutes?: number } {
  const re = /(\d+(?:[.,]\d+)?)\s*(h|giờ|tiếng|g)\s*(\d{1,2})?\s*(?:p|ph|phút)?(?=\s|$)|(\d+)\s*(p|ph|phút|m|min|mins|')(?=\s|$)/i
  const m = text.match(re)
  if (!m) return { name: text.trim() }
  const minutes = m[1] ? Math.round(parseFloat(m[1].replace(",", ".")) * 60) + (m[3] ? Number(m[3]) : 0) : Number(m[4])
  const name = text.replace(m[0], " ").replace(/\s+/g, " ").trim()
  return { name: name || text.trim(), minutes: minutes > 0 ? Math.min(600, minutes) : undefined }
}

/**
 * A list in the side panel, like a page of notes for today.
 * - Your stand-alone list (Actions): a plain heading, then every action as its own small card.
 * - A group: a heading with its done count and ↗, its note under it, then its tasks as a checklist.
 * The name puts an item in the Quick timer; the circle ticks it.
 */
export function GroupCard(props: Props) {
  return props.group.standalone ? <ActionsList {...props} /> : <GroupNote {...props} />
}

/** The tick circle, with the little celebration when ticking. */
function Tick({ item, onToggle }: { item: DayItem; onToggle: () => void }) {
  const tick = (e: MouseEvent<HTMLButtonElement>) => {
    if (!item.done) celebrate(e.currentTarget, colorVar(item.group.color))
    onToggle()
  }
  return (
    <button onClick={tick} aria-pressed={item.done} aria-label={item.done ? `Mark ${item.name} not done` : `Mark ${item.name} done`} className="-m-1 grid shrink-0 place-items-center p-1">
      <span className={`grid size-5 place-items-center rounded-full border transition-colors ${item.done ? "hc-fill border-transparent text-white" : "border-ink-2 hover:border-ink"}`}>
        {item.done && <Check size={11} weight="bold" className="pop" />}
      </span>
    </button>
  )
}

const nameClass = (i: DayItem) => `min-w-0 flex-1 truncate text-left text-[13.5px] font-[550] ${i.done ? "text-ink-3 line-through" : ""}`
const minutes = (i: DayItem) => (i.minutes ? <span className="shrink-0 text-xs text-ink-3 tabular-nums">{i.minutes}′</span> : null)

function Heading({ group, count, reached, onOpen }: { group: GroupDef; count?: string; reached?: boolean; onOpen: () => void }) {
  const Icon = group.icon
  return (
    <div className="flex items-center gap-2">
      <Icon size={16} weight="fill" className="hc-text shrink-0" aria-hidden />
      <h3 className="min-w-0 truncate text-[15px] font-semibold">{group.label}</h3>
      {count && <span className="shrink-0 text-xs text-ink-3 tabular-nums">{count}</span>}
      {reached !== undefined && (
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${reached ? "hc-chip" : "bg-surface-2 text-ink-3"}`}>
          {reached ? "✓ Today" : "Not yet"}
        </span>
      )}
      <button onClick={onOpen} aria-label={`Open ${group.label}`} title="Context and task list" className="press ml-auto grid size-7 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink">
        <ArrowUpRight size={15} weight="bold" />
      </button>
    </div>
  )
}

/** Actions: one card per action. */
function ActionsList({ group, items, onToggle, onFocus, onOpen, onPlanToday, focusedId }: Props) {
  const Icon = group.icon
  return (
    <section style={{ ["--hc" as string]: colorVar(group.color) }}>
      <Heading group={group} onOpen={onOpen} />
      {items.length === 0 ? (
        <div className="mt-2.5">
          <DashedEmpty text="Nothing for today" onAdd={onPlanToday} addLabel={`Add ${group.label} to today`} />
        </div>
      ) : (
        <ul className="mt-2.5 space-y-2">
          {items.map((i) => {
            const focused = focusedId === `${i.kind}:${i.id}`
            return (
              <li key={`${i.kind}-${i.id}`} className={`${listRow} ${focused ? "ring-2 ring-accent" : ""}`}>
                <span className="hc-soft grid size-7 shrink-0 place-items-center rounded-full" aria-hidden>
                  <Icon size={14} className="hc-text" />
                </span>
                <button onClick={() => onFocus(i)} aria-current={focused ? "true" : undefined} title="Focus on this" className={nameClass(i)}>
                  {i.name}
                </button>
                {minutes(i)}
                <Tick item={i} onToggle={() => onToggle(i)} />
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/** A group: heading, note, then a checklist in one soft block. Folds when you click the count. */
function GroupNote({ group, items, onToggle, onFocus, onOpen, onPlanToday, focusedId, goal }: Props) {
  const [open, setOpen] = useState(true)
  const done = items.filter((i) => i.done).length
  const subtitle = [group.title, group.note].filter(Boolean).join(" · ")

  return (
    <section style={{ ["--hc" as string]: colorVar(group.color) }}>
      <Heading group={group} count={items.length ? `${done}/${items.length}` : undefined} reached={goal ? done > 0 : undefined} onOpen={onOpen} />
      {subtitle && (
        <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="mt-0.5 block w-full truncate pl-6 text-left text-xs text-ink-3">
          {subtitle}
        </button>
      )}
      {goal && <GoalLog group={group} {...goal} />}
      {open &&
        (items.length === 0 ? (
          goal ? null : (
          <div className="mt-2.5">
            <DashedEmpty text="Not planned today" onAdd={onPlanToday} addLabel={`Add ${group.label} to today`} />
          </div>
          )
        ) : (
          <ul className="mt-2 divide-y divide-line rounded-2xl bg-surface px-3 shadow-card">
            {items.map((i) => {
              const focused = focusedId === `${i.kind}:${i.id}`
              return (
                <li key={`${i.kind}-${i.id}`} className={`flex min-h-11 items-center gap-3 py-2 ${focused ? "-mx-3 px-3 shadow-[inset_3px_0_0_var(--accent)]" : ""}`}>
                  <Tick item={i} onToggle={() => onToggle(i)} />
                  <button onClick={() => onFocus(i)} aria-current={focused ? "true" : undefined} title="Focus on this" className={nameClass(i)}>
                    {i.name}
                  </button>
                  {minutes(i)}
                </li>
              )
            })}
          </ul>
        ))}
    </section>
  )
}

/** Lower case, no accents ("Chơi cầu lông" → "choi cau long"), for searching. */
const fold = (t: string) =>
  t
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .trim()

/**
 * A goal's log field: type to search its list (accents optional), tap one to log it, or create a new one.
 * A length typed with it ("gym 45p") is used; otherwise the one you logged last time for that name.
 */
function GoalLog({ group, picks, lastMinutes, onLog, onCreate, onRemove }: { group: GroupDef } & NonNullable<Props["goal"]>) {
  const [text, setText] = useState("")
  // Edit mode: each item gets an × to take it off the list.
  const [editing, setEditing] = useState(false)
  const [flash, setFlash] = useState<string | null>(null)
  const typed = readLog(text)
  const q = fold(text.trim() ? typed.name : "")
  const found = q ? picks.filter((p) => fold(p).includes(q)) : picks
  const log = (name: string) => {
    onLog(name, typed.minutes ?? lastMinutes[name.toLowerCase()])
    setText("")
    setFlash(name)
    setTimeout(() => setFlash((f) => (f === name ? null : f)), 1600)
  }
  const create = () => {
    if (!typed.name) return
    onCreate(typed.name)
    log(typed.name)
  }
  return (
    <div className="mt-2">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!q) return
          if (found.length) log(found[0])
          else create()
        }}
        className="flex h-10 items-center gap-2 rounded-xl border border-line bg-surface pr-1 pl-3 focus-within:border-[var(--hc)]"
      >
        <MagnifyingGlass size={15} className="shrink-0 text-ink-3" aria-hidden />
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={80}
          placeholder="Search or add… e.g. gym 45p"
          aria-label={`Search or add something you did for ${group.label}`}
          className="min-w-0 flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-ink-3"
        />
        <button type="submit" disabled={!q} aria-label={found.length ? `Log ${found[0]}` : "Create and log it"} className="press hc-fill grid size-8 shrink-0 place-items-center rounded-lg text-white disabled:opacity-30">
          <ArrowUp size={14} weight="bold" />
        </button>
      </form>
      {flash && (
        <p className="mt-1 flex items-center gap-1 text-xs text-ink-2" role="status">
          <CheckCircle size={13} weight="fill" className="hc-text" /> Logged “{flash}” to today
        </p>
      )}
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {found.map((p) => {
          const m = typed.minutes ?? lastMinutes[p.toLowerCase()]
          return editing ? (
            <button
              key={p}
              onClick={() => onRemove(p)}
              aria-label={`Remove ${p} from the list`}
              title="Remove from the list"
              className="press flex max-w-full items-center gap-1 rounded-full border border-line px-2.5 py-1 text-xs font-medium text-ink-2 hover:border-danger hover:text-danger"
            >
              <span className="truncate">{p}</span>
              <X size={11} weight="bold" className="shrink-0" />
            </button>
          ) : (
            <button key={p} onClick={() => log(p)} title={`Log “${p}” to today`} className="press hc-soft hc-ink max-w-full truncate rounded-full px-2.5 py-1 text-xs font-medium">
              {p}
              {m ? ` · ${m}′` : ""}
            </button>
          )
        })}
        {picks.length > 0 && !q && (
          <button
            onClick={() => setEditing((e) => !e)}
            aria-pressed={editing}
            aria-label={editing ? "Done editing the list" : `Edit the ${group.label} list`}
            title={editing ? "Done" : "Edit list"}
            className={`press grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-xs font-semibold ${editing ? "hc-fill text-surface" : "text-ink-3 hover:bg-surface-2 hover:text-ink"}`}
          >
            {editing ? "Done" : <PencilSimple size={12} />}
          </button>
        )}
        {q && !found.length && (
          <button onClick={create} className="press max-w-full truncate rounded-full border border-dashed border-[var(--hc)] px-2.5 py-1 text-xs font-semibold hc-ink">
            + Create “{typed.name}”
          </button>
        )}
      </div>
    </div>
  )
}
