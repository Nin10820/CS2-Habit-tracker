import { Cpu, Lightning, Sparkle, Trash } from "@phosphor-icons/react"
import { useEffect, useRef, useState } from "react"
import { findEngine, parseTasks, type Engine, type ParsedTask } from "../lib/ai"
import { formatShort, type DayKey } from "../lib/date"
import type { TaskInput } from "../lib/store"
import type { Group } from "../lib/types"
import { Sheet } from "./Sheet"
import { btn, field, Select, TimeField } from "./ui"

const EXAMPLES = ["mai 7h đi chợ 30 phút", "tối nay 9h gọi mẹ, thứ 6 nộp báo cáo", "chiều thứ 7 đá banh 2 tiếng"]

/**
 * "Add with AI": type what you need to do in a sentence, a local AI reads it into tasks (day, time,
 * length, group), you check or fix them, then add. Uses Ollama on this computer when it's running,
 * else a small model inside the browser (downloaded once).
 */
export function AiSheet({
  today,
  groups,
  initialNote = "",
  onAdd,
  onClose,
}: {
  today: DayKey
  groups: Group[]
  /** A sentence typed in the Quick list's AI field: read as soon as the engine is ready. */
  initialNote?: string
  onAdd: (t: TaskInput) => void
  onClose: () => void
}) {
  const [engine, setEngine] = useState<Engine | null | "checking">("checking")
  const [note, setNote] = useState(initialNote)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<{ text: string; value: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tasks, setTasks] = useState<ParsedTask[] | null>(null)

  // Pick the engine: Ollama if it's running with a model, else the in-browser model if WebGPU works.
  useEffect(() => {
    findEngine().then(setEngine)
  }, [])

  const read = async () => {
    if (!engine || engine === "checking" || !note.trim()) return
    setBusy(true)
    setError(null)
    try {
      const found = await parseTasks(engine, note.trim(), today, groups, (text, value) => setProgress({ text, value }))
      setTasks(found)
      if (!found.length) setError("No tasks found in that. Try naming what to do, and when.")
    } catch (e) {
      setError(e instanceof Error ? e.message : "The AI couldn't read that.")
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }
  // A note handed in from the Quick list is read once the engine is known.
  const started = useRef(false)
  useEffect(() => {
    if (started.current || !initialNote.trim() || !engine || engine === "checking") return
    started.current = true
    read()
  }, [engine])

  const set = (i: number, patch: Partial<ParsedTask>) => setTasks((ts) => ts && ts.map((t, j) => (j === i ? { ...t, ...patch } : t)))
  const groupOptions = [{ value: "", label: "Own card" }, ...groups.map((g) => ({ value: g.id, label: g.label }))]

  return (
    <Sheet title="Add with AI" onClose={onClose}>
      {/* Which engine */}
      <p className="-mt-2 mb-3 flex items-center gap-1.5 text-xs text-ink-3">
        {engine === "checking" ? (
          "Looking for a local AI…"
        ) : engine?.kind === "ollama" ? (
          <>
            <Lightning size={13} weight="fill" className="text-accent" /> Ollama on this computer · {engine.model}
          </>
        ) : engine?.kind === "browser" ? (
          <>
            <Cpu size={13} /> In-browser model · downloads about 2 GB the first time, then stays cached
          </>
        ) : (
          "No local AI here: start Ollama, or use a browser with WebGPU (recent Chrome)."
        )}
      </p>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          read()
        }}
      >
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault()
              read()
            }
          }}
          rows={3}
          maxLength={500}
          autoFocus
          placeholder="e.g. mai 7h đi chợ 30 phút, tối gọi mẹ"
          aria-label="What to add"
          className={field("md", "h-auto resize-none py-2.5 leading-6")}
        />
        {!tasks && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {EXAMPLES.map((ex) => (
              <button key={ex} type="button" onClick={() => setNote(ex)} className="press rounded-full bg-surface-2 px-2.5 py-1 text-xs text-ink-2">
                {ex}
              </button>
            ))}
          </div>
        )}
        <button type="submit" disabled={busy || !note.trim() || !engine || engine === "checking"} className={`${btn.secondary} mt-3 w-full`}>
          <Sparkle size={17} weight="fill" className="text-accent" /> {busy ? "Reading…" : tasks ? "Read again" : "Read it"}
        </button>
      </form>

      {progress && (
        <div className="mt-3">
          <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
            <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${Math.round(progress.value * 100)}%` }} />
          </div>
          <p className="mt-1 truncate text-[11px] text-ink-3">{progress.text}</p>
        </div>
      )}
      {error && (
        <p className="mt-3 text-sm text-danger" role="alert">
          {error}
        </p>
      )}

      {tasks && tasks.length > 0 && (
        <>
          <ul className="mt-4 space-y-2">
            {tasks.map((t, i) => (
              <li key={i} className="rounded-xl border border-line p-2.5">
                <div className="flex items-center gap-2">
                  <input value={t.name} onChange={(e) => set(i, { name: e.target.value })} maxLength={60} aria-label="Task" className={field("sm", "min-w-0 flex-1")} />
                  <button type="button" onClick={() => setTasks((ts) => ts && ts.filter((_, j) => j !== i))} aria-label={`Remove ${t.name}`} className="press grid size-9 shrink-0 place-items-center rounded-lg text-ink-3">
                    <Trash size={16} />
                  </button>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <input
                    type="date"
                    value={t.day}
                    min={today}
                    onChange={(e) => e.target.value && set(i, { day: e.target.value })}
                    aria-label="Day"
                    title={formatShort(t.day)}
                    className={field("sm")}
                  />
                  <TimeField value={t.time ?? ""} onChange={(v) => set(i, { time: v || undefined })} size="sm" clearable label="Time" />
                  <input
                    type="number"
                    min={1}
                    max={600}
                    value={t.minutes ?? ""}
                    onChange={(e) => set(i, { minutes: e.target.value ? Math.max(1, Number(e.target.value)) : undefined })}
                    placeholder="min"
                    aria-label="Minutes"
                    className={field("sm")}
                  />
                  <Select value={t.group} options={groupOptions} onChange={(v) => set(i, { group: v })} size="sm" label="Group" />
                </div>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => {
              tasks.filter((t) => t.name.trim()).forEach((t) => onAdd({ day: t.day, name: t.name.trim(), group: t.group, time: t.time, minutes: t.minutes }))
              onClose()
            }}
            className={`${btn.primary} mt-4 w-full`}
          >
            Add {tasks.length} {tasks.length === 1 ? "task" : "tasks"}
          </button>
        </>
      )}
    </Sheet>
  )
}
