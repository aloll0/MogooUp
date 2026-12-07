import { config } from "../../config";
import { AppError, BadRequestError } from "../../utils/errors";
import { logger } from "../../utils/logger";
import { NESR_SYSTEM_PROMPT } from "./assistant.prompt";
import { buildUserContext } from "./assistant.context";

export interface ChatTurn {
  role: "user" | "model";
  text: string;
}

const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
// Fast model first; the others are only tried when Google reports it busy/unavailable.
const FALLBACK_MODELS = ["gemini-2.5-flash", "gemini-3.5-flash-lite", "gemini-3.5-flash", "gemini-flash-latest"];
// A bad or blocked key fails the same way on every model: stop instead of trying the rest.
const FATAL = new Set([401, 403]);
const ROUNDS = 2; // Google's "high demand" 503s are usually brief: one more pass after a short pause.
const ROUND_PAUSE_MS = 1200;

const MAX_TURNS = 24;
const MAX_TURN_CHARS = 6000;
const MAX_HISTORY_CHARS = 30000;

const CONNECT_TIMEOUT_MS = 25_000;
const TOTAL_TIMEOUT_MS = 120_000;

// Simple per-user limits (in memory; enough for one API instance).
const PER_MINUTE = 10;
const PER_DAY = 300;
const usage = new Map<string, { minute: number[]; day: number[] }>();

function takeQuota(userId: string) {
  const now = Date.now();
  const u = usage.get(userId) || { minute: [], day: [] };
  u.minute = u.minute.filter((t) => now - t < 60_000);
  u.day = u.day.filter((t) => now - t < 86_400_000);
  if (u.minute.length >= PER_MINUTE) {
    throw new AppError("شوي شوي 🙂 انتظر دقيقة وأرسل مرة ثانية.", 429);
  }
  if (u.day.length >= PER_DAY) {
    throw new AppError("وصلت للحد اليومي للأسئلة، جرّب بكرة.", 429);
  }
  u.minute.push(now);
  u.day.push(now);
  usage.set(userId, u);
}

export function validateTurns(raw: unknown): ChatTurn[] {
  if (!Array.isArray(raw) || raw.length === 0) throw new BadRequestError("messages is required");
  const turns: ChatTurn[] = raw.slice(-MAX_TURNS).map((m: any) => {
    const role = m?.role === "model" || m?.role === "assistant" ? "model" : "user";
    const text = typeof m?.text === "string" ? m.text.trim().slice(0, MAX_TURN_CHARS) : "";
    return { role, text };
  });
  // Gemini expects user/model turns to alternate: merge back-to-back turns from the same side
  // (happens when an answer was stopped before any text arrived).
  const clean: ChatTurn[] = [];
  for (const t of turns) {
    if (!t.text) continue;
    const prev = clean[clean.length - 1];
    if (prev && prev.role === t.role) prev.text = `${prev.text}\n\n${t.text}`;
    else clean.push({ ...t });
  }
  if (!clean.length || clean[clean.length - 1].role !== "user") {
    throw new BadRequestError("The last message must be a question");
  }
  // Keep the newest turns within the size budget; history must start with a user turn.
  let total = 0;
  const kept: ChatTurn[] = [];
  for (let i = clean.length - 1; i >= 0; i--) {
    total += clean[i].text.length;
    if (total > MAX_HISTORY_CHARS && kept.length) break;
    kept.unshift(clean[i]);
  }
  while (kept.length && kept[0].role !== "user") kept.shift();
  return kept;
}

const modelChain = () => [...new Set([config.gemini.model, ...FALLBACK_MODELS].filter(Boolean))];

const generationConfig = (model: string) => ({
  temperature: 0.7,
  maxOutputTokens: 4096,
  // Keep answers snappy: no long hidden reasoning before the first word.
  ...(model.startsWith("gemini-2.5")
    ? { thinkingConfig: { thinkingBudget: 0 } }
    : model.startsWith("gemini-3")
      ? { thinkingConfig: { thinkingLevel: "low" } }
      : {}),
});

const SAFETY = [
  "HARM_CATEGORY_HARASSMENT",
  "HARM_CATEGORY_HATE_SPEECH",
  "HARM_CATEGORY_SEXUALLY_EXPLICIT",
  "HARM_CATEGORY_DANGEROUS_CONTENT",
].map((category) => ({ category, threshold: "BLOCK_ONLY_HIGH" }));

export type StreamEvent =
  | { type: "start"; model: string }
  | { type: "delta"; text: string }
  | { type: "done"; finishReason?: string };

/**
 * Opens a Gemini stream (trying the fallback models in order) and yields text as it arrives.
 * Throws an AppError before the first event if no model could be reached.
 */
export async function* streamAnswer(
  userId: string,
  turns: ChatTurn[],
  workspaceId: string | undefined,
  abort: AbortSignal
): AsyncGenerator<StreamEvent> {
  if (!config.gemini.apiKey) throw new AppError("المساعد مو مفعّل على السيرفر (مفتاح Gemini ناقص).", 503);
  takeQuota(userId);

  let context = "";
  try {
    context = await buildUserContext(userId, workspaceId);
  } catch (e: any) {
    logger.warn("assistant: could not build user context", { error: e?.message });
  }

  const requestBody = (model: string) =>
    JSON.stringify({
      systemInstruction: { parts: [{ text: `${NESR_SYSTEM_PROMPT}\n\n# بيانات المستخدم\n${context}` }] },
      contents: turns.map((t) => ({ role: t.role, parts: [{ text: t.text }] })),
      generationConfig: generationConfig(model),
      safetySettings: SAFETY,
    });

  const total = new AbortController();
  const totalTimer = setTimeout(() => total.abort(), TOTAL_TIMEOUT_MS);
  const onAbort = () => total.abort();
  abort.addEventListener("abort", onAbort);

  try {
    let res: Response | null = null;
    let usedModel = "";
    let lastError = "";
    const attempts = Array.from({ length: ROUNDS }, (_, round) => modelChain().map((model) => ({ model, round }))).flat();
    for (const { model, round } of attempts) {
      if (total.signal.aborted || res) break;
      if (round > 0 && model === modelChain()[0]) await new Promise((r) => setTimeout(r, ROUND_PAUSE_MS));
      if (total.signal.aborted) break;
      // Each attempt has its own connect timeout; the overall timeout / a disconnect cancels whichever is running.
      const attempt = new AbortController();
      const connectTimer = setTimeout(() => attempt.abort(), CONNECT_TIMEOUT_MS);
      const relay = () => attempt.abort();
      total.signal.addEventListener("abort", relay);
      try {
        const r = await fetch(`${GEMINI_BASE}/${model}:streamGenerateContent?alt=sse`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": config.gemini.apiKey },
          body: requestBody(model),
          signal: attempt.signal,
        });
        if (r.ok && r.body) {
          res = r;
          usedModel = model;
          break; // `relay` stays attached so a disconnect still stops this stream
        }
        const errText = await r.text().catch(() => "");
        lastError = `${model} ${r.status} ${errText.slice(0, 200)}`;
        total.signal.removeEventListener("abort", relay);
        if (FATAL.has(r.status)) break;
      } catch (e: any) {
        lastError = `${model} ${e?.name || "error"} ${e?.message || ""}`;
        total.signal.removeEventListener("abort", relay);
      } finally {
        clearTimeout(connectTimer);
      }
    }

    if (!res || !res.body) {
      if (abort.aborted) return;
      logger.warn("assistant: Gemini unavailable", { lastError });
      throw new AppError("نسر مشغول شوي الحين، جرّب بعد لحظات.", 503);
    }

    yield { type: "start", model: usedModel };

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let finishReason: string | undefined;
    let produced = 0;
    let blocked = false;
    let streamError = "";
    let lastRaw = "";

    const handle = (line: string): string => {
      if (!line.startsWith("data:")) return "";
      const payload = line.slice(5).trim();
      if (!payload) return "";
      let json: any;
      try {
        json = JSON.parse(payload);
      } catch {
        return "";
      }
      lastRaw = payload.slice(-300);
      if (json?.error) streamError = String(json.error.message || json.error.status || "stream error");
      if (json?.promptFeedback?.blockReason) blocked = true;
      const cand = json?.candidates?.[0];
      if (cand?.finishReason) finishReason = cand.finishReason;
      return (cand?.content?.parts || [])
        .filter((p: any) => typeof p?.text === "string" && !p.thought)
        .map((p: any) => p.text)
        .join("");
    };

    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl: number;
      while ((nl = buffer.indexOf("\n")) >= 0) {
        const text = handle(buffer.slice(0, nl).trim());
        buffer = buffer.slice(nl + 1);
        if (text) {
          produced += text.length;
          yield { type: "delta", text };
        }
      }
    }
    const tail = handle(buffer.trim());
    if (tail) {
      produced += tail.length;
      yield { type: "delta", text: tail };
    }

    // Google can end a stream early (overload, internal error) without a finish reason.
    if ((streamError || !finishReason) && !abort.aborted) {
      logger.warn("assistant: Gemini stream ended early", { model: usedModel, streamError, produced, lastRaw });
      if (produced) throw new AppError("انقطع الرد في النص، جرّب مرة ثانية.", 502);
    }

    if (!produced) {
      yield {
        type: "delta",
        text:
          blocked || finishReason === "SAFETY" || finishReason === "PROHIBITED_CONTENT"
            ? "المعذرة، ما أقدر أساعد في هذا الطلب. جرّب تسأل بطريقة ثانية 🙏"
            : "المعذرة، ما قدرت أطلع إجابة هالمرة. جرّب مرة ثانية.",
      };
    }
    yield { type: "done", finishReason };
  } finally {
    clearTimeout(totalTimer);
    abort.removeEventListener("abort", onAbort);
  }
}
