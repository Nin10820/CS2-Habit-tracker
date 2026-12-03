/*
 * A local AI that turns a sentence into tasks ("mai 7h đi chợ 30 phút").
 * Two engines, picked automatically:
 *  - Ollama on this computer (http://localhost:11434), when it's running: best quality.
 *  - Otherwise a small model running inside the browser with WebGPU (web-llm), downloaded once and cached.
 * Nothing leaves the computer either way.
 */
import { addDays, startOfWeek, weekdayId, type DayKey } from "./date"
import type { Group } from "./types"

export const OLLAMA_URL = "http://localhost:11434"
/** In-browser model: good Vietnamese for its size; about 2 GB to download the first time. */
export const BROWSER_MODEL = "Qwen2.5-3B-Instruct-q4f16_1-MLC"

export type Engine = { kind: "ollama"; model: string } | { kind: "browser"; model: string }
type Message = { role: "system" | "user" | "assistant"; content: string }

/** Ollama's installed models, or null if it isn't running (or this page's origin isn't allowed). */
export async function ollamaModels(): Promise<string[] | null> {
  try {
    const res = await fetch(`${OLLAMA_URL}/api/tags`, { signal: AbortSignal.timeout(1500) })
    if (!res.ok) return null
    const json = (await res.json()) as { models?: { name: string }[] }
    return (json.models ?? []).map((m) => m.name)
  } catch {
    return null
  }
}

/** The installed Ollama model to use: a Qwen or Llama instruct model if there is one, else the first. */
export function pickOllamaModel(models: string[]): string | undefined {
  return models.find((m) => /qwen/i.test(m)) ?? models.find((m) => /llama|gemma|mistral/i.test(m)) ?? models[0]
}

export const browserSupported = () => typeof navigator !== "undefined" && "gpu" in navigator

async function chatOllama(model: string, messages: Message[], asJson = true): Promise<string> {
  const res = await fetch(`${OLLAMA_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, messages, stream: false, ...(asJson ? { format: "json" } : {}), options: { temperature: asJson ? 0 : 0.4 } }),
  })
  if (!res.ok) throw new Error(`Ollama answered ${res.status}`)
  const json = (await res.json()) as { message?: { content?: string } }
  return json.message?.content ?? ""
}

// The in-browser engine is created once and kept for the rest of the visit.
type WebEngine = { chat: { completions: { create: (req: unknown) => Promise<{ choices: { message: { content: string | null } }[] }> } } }
let web: Promise<WebEngine> | null = null

/** Load the in-browser model (downloads it the first time; later visits read it from the browser cache). */
export function loadBrowserModel(onProgress?: (text: string, progress: number) => void): Promise<WebEngine> {
  web ??= import("@mlc-ai/web-llm").then(
    ({ CreateMLCEngine }) =>
      CreateMLCEngine(BROWSER_MODEL, { initProgressCallback: (r) => onProgress?.(r.text, r.progress) }) as unknown as Promise<WebEngine>,
  )
  web.catch(() => (web = null))
  return web
}

async function chatBrowser(messages: Message[], onProgress?: (text: string, progress: number) => void, json = true): Promise<string> {
  const engine = await loadBrowserModel(onProgress)
  const out = await engine.chat.completions.create({
    messages,
    temperature: json ? 0 : 0.4,
    ...(json ? { response_format: { type: "json_object" } } : {}),
  })
  return out.choices[0]?.message.content ?? ""
}

/** A task the AI read from the sentence, checked and ready to add. */
export type ParsedTask = { name: string; day: DayKey; time?: string; minutes?: number; group: string }

function prompt(groups: Group[]): string {
  const groupList = groups.map((g) => `${g.id}: ${g.label}${g.title ? ` (${g.title})` : ""}`).join("\n")
  return `You turn a short note (Vietnamese or English) into tasks for a planner. Answer with JSON only:
{"tasks":[{"name":string,"when":string,"time":"HH:MM" or null,"minutes":number or null,"group":string}]}

Rules:
- One task per thing to do. "name" is short, in the note's language, without the day, time or length.
- "when": one of "today", "tomorrow", "after_tomorrow", "mon", "tue", "wed", "thu", "fri", "sat", "sun",
  "next_mon" … "next_sun" (that weekday NEXT week: "thứ 2 tuần sau", "next Monday"), or an exact "YYYY-MM-DD" if a date is written. Nothing said = "today".
  Vietnamese: hôm nay/tối nay/sáng nay = today, mai/ngày mai = tomorrow, mốt/ngày kia = after_tomorrow,
  thứ 2 = mon, thứ 3 = tue, thứ 4 = wed, thứ 5 = thu, thứ 6 = fri, thứ 7 = sat, chủ nhật/CN = sun.
- "time": 24-hour. sáng = morning, trưa = noon, chiều = afternoon (3h chiều = 15:00), tối = evening (8h tối = 20:00). Nothing said = null.
- "minutes": length if given ("30 phút" = 30, "1 tiếng" = 60, "2 tiếng" = 120, "1h30" = 90), else null.
- "group": an id from the list ONLY if the task clearly belongs to that group's topic; otherwise "". When unsure, "".

Groups:
${groupList || "(none)"}

Example: "mai 7h đi chợ 30 phút, thứ 6 tối 8h gọi mẹ"
{"tasks":[{"name":"đi chợ","when":"tomorrow","time":"07:00","minutes":30,"group":""},{"name":"gọi mẹ","when":"fri","time":"20:00","minutes":null,"group":""}]}
Example: "thứ 3 tuần sau 9h họp nhóm 1 tiếng"
{"tasks":[{"name":"họp nhóm","when":"next_tue","time":"09:00","minutes":60,"group":""}]}`
}

const WEEK_IDS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const

/**
 * The day for the model's "when": computed here, not by the model (small models get weekdays wrong).
 * A weekday means the next one from today, today included.
 */
export function resolveWhen(when: unknown, today: DayKey): DayKey {
  if (typeof when !== "string") return today
  const w = when.trim().toLowerCase()
  if (dayRe.test(w) && !Number.isNaN(Date.parse(w))) return w < today ? today : w
  if (w === "tomorrow") return addDays(today, 1)
  if (w === "after_tomorrow") return addDays(today, 2)
  // "next_mon": that weekday in next week (weeks start on Monday).
  if (w.startsWith("next_")) {
    const t = WEEK_IDS.indexOf(w.slice(5) as (typeof WEEK_IDS)[number])
    if (t >= 0) return addDays(startOfWeek(today), 7 + ((t + 6) % 7))
  }
  const target = WEEK_IDS.indexOf(w as (typeof WEEK_IDS)[number])
  if (target >= 0) {
    const now = WEEK_IDS.indexOf(weekdayId(today))
    return addDays(today, (target - now + 7) % 7)
  }
  return today
}

const dayRe = /^\d{4}-\d{2}-\d{2}$/
const timeRe = /^([01]?\d|2[0-3]):([0-5]\d)$/

/** Reads the model's JSON, keeping only sensible tasks (unknown groups become "", dates must be real). */
export function readTasks(raw: string, today: DayKey, groups: Group[]): ParsedTask[] {
  let json: unknown
  try {
    // Some models wrap JSON in prose or code fences: take the outermost object.
    json = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1))
  } catch {
    throw new Error("The AI's answer wasn't readable. Try saying it a little differently.")
  }
  const list = Array.isArray((json as { tasks?: unknown }).tasks) ? (json as { tasks: unknown[] }).tasks : []
  const ids = new Set(groups.map((g) => g.id))
  return list.flatMap((t) => {
    if (!t || typeof t !== "object") return []
    const o = t as Record<string, unknown>
    const name = typeof o.name === "string" ? o.name.trim().slice(0, 60) : ""
    if (!name) return []
    // "when" (today, mon…, a date) is turned into a day here; an older "date" field is read too.
    const date = resolveWhen(o.when ?? o.date, today)
    const m = typeof o.time === "string" ? o.time.match(timeRe) : null
    const minutes = typeof o.minutes === "number" && o.minutes > 0 ? Math.min(600, Math.round(o.minutes)) : undefined
    return [
      {
        name,
        day: date < today ? today : date,
        time: m ? `${m[1].padStart(2, "0")}:${m[2]}` : undefined,
        minutes,
        group: typeof o.group === "string" && ids.has(o.group) ? o.group : "",
      },
    ]
  })
}

/** Ask the chosen engine to read the note into tasks. */
export async function parseTasks(
  engine: Engine,
  note: string,
  today: DayKey,
  groups: Group[],
  onProgress?: (text: string, progress: number) => void,
): Promise<ParsedTask[]> {
  const messages: Message[] = [
    { role: "system", content: prompt(groups) },
    { role: "user", content: note },
  ]
  const raw = engine.kind === "ollama" ? await chatOllama(engine.model, messages) : await chatBrowser(messages, onProgress)
  return readTasks(raw, today, groups)
}

/** The engine to use: Ollama if it's running with a model, else the in-browser model if WebGPU works, else null. */
export async function findEngine(): Promise<Engine | null> {
  const models = await ollamaModels()
  const model = models && pickOllamaModel(models)
  if (model) return { kind: "ollama", model }
  return browserSupported() ? { kind: "browser", model: BROWSER_MODEL } : null
}

/** A day as the History review sends it to the AI. */
export type ReviewDay = {
  day: DayKey
  score: number | null
  base: number | null
  target: number | null
  rating?: number
  focusMin: number
  done: number
  total: number
  note?: string
}

/**
 * A short read of the day in History: better than before or not, the likely why (from your notes),
 * and one small thing to do 1% better tomorrow. Plain text, in Vietnamese.
 */
export async function reviewDay(engine: Engine, days: ReviewDay[], onProgress?: (text: string, progress: number) => void): Promise<string> {
  // The reviewed day gets its change worked out here: small models are bad at percentages.
  const verdict = (d: ReviewDay) =>
    d.score === null || !d.base || d.target === null
      ? ""
      : ` [so với trung bình ${d.base.toFixed(1)}: ${d.score >= d.base ? "+" : "-"}${Math.abs(((d.score - d.base) / d.base) * 100).toFixed(1)}%, ${d.score >= d.target ? "ĐÃ vượt" : "CHƯA vượt"} mục tiêu ${d.target.toFixed(1)}]`
  const line = (d: ReviewDay, i: number) =>
    `${d.day}: score ${d.score ?? "-"}${i === days.length - 1 ? verdict(d) : ""}, felt ${d.rating ?? "-"}/10, focus clock ${d.focusMin} min, tasks ${d.done}/${d.total}${d.note ? `, note: "${d.note.replace(/\s+/g, " ").slice(0, 300)}"` : ""}`
  const messages: Message[] = [
    {
      role: "system",
      content: `Bạn là huấn luyện viên tập trung, bình tĩnh và thẳng thắn. Mục tiêu của người dùng: mỗi ngày tập trung tốt hơn 1% so với trung bình các ngày gần đây.
Điểm (0-100) gồm: mức tập trung tự chấm (40%), thời gian đồng hồ focus (30%), tỉ lệ task xong (30%). Dòng cuối là ngày cần nhận xét.
Trả lời CHỈ bằng tiếng Việt (không dùng chữ Trung Quốc hay tiếng Anh), một đoạn văn liền, không markdown, không đánh số, không gạch đầu dòng, tối đa 4 câu ngắn, nói lần lượt:
1) hôm đó có vượt mục tiêu không, hơn/kém bao nhiêu % (dùng đúng con số trong ngoặc vuông);
2) lý do có khả năng nhất, dựa vào ghi chú và số liệu (không bịa);
3) MỘT việc nhỏ, cụ thể để thử ngày mai cho tốt hơn 1%.
Xưng "bạn". Không chào hỏi, không khen sáo rỗng.`,
    },
    { role: "user", content: days.map(line).join("\n") },
  ]
  const ask = () => (engine.kind === "ollama" ? chatOllama(engine.model, messages, false) : chatBrowser(messages, onProgress, false))
  // Qwen sometimes drifts into Chinese: ask once more, then drop any sentence that still has it.
  const cjk = /[\u3040-\u30ff\u3400-\u9fff]/
  let raw = await ask()
  if (cjk.test(raw)) raw = await ask()
  const clean = raw
    .split(/(?<=[.!?。！？])\s+/)
    .filter((t) => !cjk.test(t))
    .map((t) => t.replace(/^\(?\d[).]\s*/, ""))
    .join(" ")
  return clean.trim().slice(0, 2000)
}

/** One turn of the chat sidebar. */
export type ChatTurn = { role: "user" | "assistant"; content: string }
/** A task the chat adds: like ParsedTask, plus whether you said you already did it. */
export type ChatTask = ParsedTask & { done: boolean }

/**
 * The chat sidebar: talk about your day with the local AI. It sees `context` (your goals, today's tasks,
 * recent scores and notes) and can add tasks or log done ones when you ask. Answers in your language.
 */
export async function chat(
  engine: Engine,
  turns: ChatTurn[],
  context: string,
  today: DayKey,
  groups: Group[],
  onProgress?: (text: string, progress: number) => void,
): Promise<{ reply: string; tasks: ChatTask[] }> {
  const groupList = groups.map((g) => `${g.id}: ${g.label}${g.picks?.length ? ` (often: ${g.picks.join(", ")})` : ""}`).join("\n")
  const system = `You are the assistant inside the user's personal habit and focus tracker. Be brief, warm and concrete.
Reply in the user's language (usually Vietnamese, call them "bạn"). Use the data below; never invent numbers or tasks.

Answer with JSON only: {"reply": string, "add": [{"name": string, "when": string, "time": "HH:MM" or null, "minutes": number or null, "group": string, "done": boolean}]}
- "reply": your message, plain text (short lines are fine, no markdown headings).
- "add": ONLY when the user clearly asks to add, plan or log something; otherwise []. Never add for questions or advice.
  "name": the activity itself, short, without day/time/length. If it matches one of a group's "often" items, use that item's exact text (e.g. "tập gym 45p" → "Gym"). Never use the group's name as the task name.
  "done": true when they say they already did it (đã, vừa, xong, did, finished), else false.
  "when": today, tomorrow, after_tomorrow, mon…sun, next_mon…next_sun, or YYYY-MM-DD. Vietnamese: mai = tomorrow, mốt = after_tomorrow, thứ 2 = mon … chủ nhật = sun.
  "group": an id from the list when the task belongs to that goal/group, else "". "minutes": "30 phút" = 30, "1 tiếng" = 60, "2h" = 120.
  When "add" is not empty, "reply" says briefly what you added.

Groups:
${groupList || "(none)"}

The user's data:
${context}`
  const messages: Message[] = [{ role: "system", content: system }, ...turns.slice(-12)]
  const raw = engine.kind === "ollama" ? await chatOllama(engine.model, messages, true) : await chatBrowser(messages, onProgress, true)
  let json: { reply?: unknown; add?: unknown }
  try {
    json = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1))
  } catch {
    // Not JSON after all: show what it said.
    return { reply: raw.trim() || "…", tasks: [] }
  }
  const add = Array.isArray(json.add) ? json.add : []
  // Each one is checked on its own, so "done" stays with its task when a bad one is dropped.
  const tasks = add.flatMap((a) => readTasks(JSON.stringify({ tasks: [a] }), today, groups).map((t) => ({ ...t, done: !!(a as { done?: unknown })?.done })))
  const reply = typeof json.reply === "string" && json.reply.trim() ? json.reply.trim() : tasks.length ? "Done." : "…"
  return { reply: reply.slice(0, 4000), tasks }
}
