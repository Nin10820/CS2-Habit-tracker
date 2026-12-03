import { ArrowUp, ArrowCounterClockwise, ChatCircleDots, Cpu, Lightning, Trash, X } from "@phosphor-icons/react"
import { useEffect, useRef, useState } from "react"
import { chat, findEngine, type ChatTask, type ChatTurn, type Engine } from "../lib/ai"
import { addDays, formatDow, formatFull, formatShort, type DayKey } from "../lib/date"
import { dayScores } from "../lib/progress"
import { itemsForDay } from "../lib/stats"
import { newId, type TaskInput } from "../lib/store"
import type { AppData } from "../lib/types"

const CHAT_KEY = "habit-tracker:chat"
const EXAMPLES = ["Hôm nay mình còn gì chưa làm?", "Tuần này mình focus có tốt hơn không?", "Vừa tập gym 45p", "Mai 8h tối học từ vựng 30 phút"]

/** A chat message; an assistant one can carry the tasks it added (with ids, so they can be undone). */
type Msg = ChatTurn & { added?: (ChatTask & { id: string })[]; undone?: boolean }

const loadChat = (): Msg[] => {
  try {
    const raw = localStorage.getItem(CHAT_KEY)
    return raw ? (JSON.parse(raw) as Msg[]).slice(-60) : []
  } catch {
    return []
  }
}

/** What the AI is told about you: today, your goals, today's tasks, and the last 7 days. */
function contextFor(data: AppData, today: DayKey): string {
  const now = new Date()
  const items = itemsForDay(data, today)
  const groupName = (id: string) => data.groups.find((g) => g.id === id)?.label ?? "Own card"
  const lines = [`Today: ${today} (${formatFull(today)}), now ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}.`]
  const goals = data.groups.filter((g) => g.goal && !g.archived)
  if (goals.length) {
    lines.push("Main goals today (reached once one thing is done):")
    for (const g of goals) {
      const done = items.filter((i) => i.group.id === g.id && i.done)
      lines.push(`- ${g.label}: ${done.length ? `reached (${done.map((i) => i.name + (i.minutes ? ` ${i.minutes} min` : "")).join(", ")})` : "not yet"}`)
    }
  }
  lines.push(`Today's tasks (${items.filter((i) => i.done).length}/${items.length} done):`)
  for (const i of items) lines.push(`- [${i.done ? "x" : " "}] ${i.name} · ${i.group.id ? groupName(i.group.id) : "Own card"}${i.time ? ` · ${i.time}` : ""}${i.minutes ? ` · ${i.minutes} min` : ""}`)
  lines.push(`Focus clock today: ${Math.round((data.focus[today] ?? 0) / 60)} min.`)
  const wake = data.routine.items.find((i) => i.daily && i.when === "morning")
  lines.push("Last 7 days (focus score 0-100 vs its 1% target, felt /10, focus min, tasks done, wake-up, note):")
  for (const d of dayScores(data, addDays(today, -7), addDays(today, -1))) {
    const w = wake ? data.routine.log[wake.id]?.[d.day] : undefined
    const note = data.journal[d.day]?.note
    lines.push(
      `- ${formatDow(d.day)} ${formatShort(d.day)}: score ${d.score ?? "-"}${d.target !== null ? ` (target ${d.target.toFixed(1)})` : ""}, felt ${d.rating ?? "-"}, ${d.focusMin} min, ${d.done}/${d.total}${w ? `, woke ${w}` : ""}${note ? `, note: "${note.slice(0, 160)}"` : ""}`,
    )
  }
  return lines.join("\n")
}

/**
 * Chat sidebar: talk with the local AI about your day. It knows your goals, today's tasks and the
 * last week, and can add or log tasks when you ask (each can be undone). Kept in this browser.
 */
export function ChatPanel({
  data,
  today,
  onAdd,
  onDelete,
  onClose,
}: {
  data: AppData
  today: DayKey
  onAdd: (t: TaskInput & { id: string }, done: boolean) => void
  onDelete: (id: string) => void
  onClose: () => void
}) {
  const [msgs, setMsgs] = useState<Msg[]>(loadChat)
  const [text, setText] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [engine, setEngine] = useState<Engine | null | "checking">("checking")
  const end = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)

  useEffect(() => void findEngine().then(setEngine), [])
  useEffect(() => {
    try {
      localStorage.setItem(CHAT_KEY, JSON.stringify(msgs.slice(-60)))
    } catch {
      /* the chat still works for this visit */
    }
    end.current?.scrollIntoView({ block: "end" })
  }, [msgs, busy])
  useEffect(() => {
    input.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  const send = async (say: string) => {
    if (!say.trim() || busy || !engine || engine === "checking") return
    const next: Msg[] = [...msgs, { role: "user", content: say.trim() }]
    setMsgs(next)
    setText("")
    setBusy(true)
    setError(null)
    try {
      const turns = next.map(({ role, content }) => ({ role, content }))
      const out = await chat(engine, turns, contextFor(data, today), today, data.groups.filter((g) => !g.archived))
      const added = out.tasks.map((t) => ({ ...t, id: newId() }))
      for (const t of added) onAdd({ id: t.id, day: t.day, name: t.name, group: t.group, time: t.time, minutes: t.minutes }, t.done)
      setMsgs((m) => [...m, { role: "assistant", content: out.reply, added: added.length ? added : undefined }])
    } catch (e) {
      setError(e instanceof Error ? e.message : "The AI couldn't answer.")
    } finally {
      setBusy(false)
    }
  }

  const undo = (k: number) => {
    const m = msgs[k]
    m.added?.forEach((t) => onDelete(t.id))
    setMsgs((ms) => ms.map((x, j) => (j === k ? { ...x, undone: true } : x)))
  }
  const groupLabel = (id: string) => data.groups.find((g) => g.id === id)?.label

  return (
    <aside
      aria-label="Chat"
      className="sheet-in fixed inset-y-0 right-0 z-40 flex w-full flex-col border-l border-line bg-surface shadow-[-12px_0_24px_-12px_rgb(16_24_40/0.18)] sm:w-[400px]"
    >
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-4">
        <ChatCircleDots size={20} weight="fill" className="text-accent" />
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold">Chat</h2>
          <p className="flex items-center gap-1 truncate text-[11px] text-ink-3">
            {engine === "checking" ? (
              "Looking for a local AI…"
            ) : engine?.kind === "ollama" ? (
              <>
                <Lightning size={11} weight="fill" /> Ollama · {engine.model}
              </>
            ) : engine?.kind === "browser" ? (
              <>
                <Cpu size={11} /> In-browser model · first use downloads about 2 GB
              </>
            ) : (
              "No local AI: start Ollama on this computer"
            )}
          </p>
        </div>
        {msgs.length > 0 && (
          <button onClick={() => setMsgs([])} aria-label="Clear the chat" title="Clear the chat" className="press grid size-9 place-items-center rounded-lg text-ink-3 hover:bg-surface-2 hover:text-ink">
            <Trash size={17} />
          </button>
        )}
        <button onClick={onClose} aria-label="Close chat" className="press grid size-9 place-items-center rounded-lg text-ink-3 hover:bg-surface-2 hover:text-ink">
          <X size={18} weight="bold" />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {msgs.length === 0 && (
          <div className="pt-6 text-center">
            <p className="text-sm text-ink-2">Hỏi về ngày của bạn, hoặc bảo AI thêm / log việc.</p>
            <div className="mt-4 flex flex-col items-center gap-2">
              {EXAMPLES.map((ex) => (
                <button key={ex} onClick={() => send(ex)} disabled={!engine || engine === "checking"} className="press rounded-full bg-surface-2 px-3 py-1.5 text-xs text-ink-2 disabled:opacity-50">
                  {ex}
                </button>
              ))}
            </div>
          </div>
        )}
        <ul className="space-y-3">
          {msgs.map((m, k) => (
            <li key={k} className={m.role === "user" ? "flex justify-end" : ""}>
              {m.role === "user" ? (
                <p className="max-w-[85%] rounded-2xl rounded-br-md bg-accent px-3.5 py-2 text-sm leading-6 whitespace-pre-wrap text-white">{m.content}</p>
              ) : (
                <div className="max-w-[92%]">
                  <p className="text-sm leading-6 whitespace-pre-wrap text-ink">{m.content}</p>
                  {m.added && (
                    <div className={`mt-2 rounded-xl border border-line p-2.5 text-xs ${m.undone ? "opacity-50" : ""}`}>
                      <ul className="space-y-1">
                        {m.added.map((t) => (
                          <li key={t.id} className={`flex gap-1.5 ${m.undone ? "line-through" : ""}`}>
                            <span className="text-accent">{t.done ? "✓" : "+"}</span>
                            <span className="min-w-0 flex-1">
                              <span className="font-semibold">{t.name}</span>
                              <span className="text-ink-3">
                                {" "}
                                · {t.day === today ? "today" : formatShort(t.day)}
                                {t.time ? ` ${t.time}` : ""}
                                {t.minutes ? ` · ${t.minutes} min` : ""}
                                {groupLabel(t.group) ? ` · ${groupLabel(t.group)}` : ""}
                              </span>
                            </span>
                          </li>
                        ))}
                      </ul>
                      {!m.undone && (
                        <button onClick={() => undo(k)} className="press mt-2 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold text-ink-2 hover:bg-surface-2">
                          <ArrowCounterClockwise size={12} weight="bold" /> Undo
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </li>
          ))}
          {busy && (
            <li className="flex gap-1 py-2" aria-label="AI is writing">
              {[0, 1, 2].map((i) => (
                <span key={i} className="size-1.5 animate-pulse rounded-full bg-ink-3" style={{ animationDelay: `${i * 150}ms` }} />
              ))}
            </li>
          )}
        </ul>
        {error && (
          <p className="mt-3 text-sm text-danger" role="alert">
            {error}
          </p>
        )}
        <div ref={end} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          send(text)
        }}
        className="shrink-0 border-t border-line p-3 pb-[max(12px,env(safe-area-inset-bottom))]"
      >
        <div className="flex items-end gap-2 rounded-2xl border border-line bg-bg p-1.5 pl-3.5 focus-within:border-accent">
          <textarea
            ref={input}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                send(text)
              }
            }}
            rows={1}
            maxLength={1000}
            placeholder="Nhắn cho AI…"
            aria-label="Message"
            className="max-h-32 min-h-9 flex-1 resize-none bg-transparent py-1.5 text-sm leading-6 outline-none placeholder:text-ink-3 [field-sizing:content]"
          />
          <button type="submit" disabled={busy || !text.trim() || !engine || engine === "checking"} aria-label="Send" className="press grid size-9 shrink-0 place-items-center rounded-xl bg-accent text-white disabled:opacity-30">
            <ArrowUp size={16} weight="bold" />
          </button>
        </div>
      </form>
    </aside>
  )
}
