import { api, getAccessToken } from "./api";

/** Nesr, the in-app AI assistant. The Gemini key lives on the server; we only stream its answer. */

export interface AssistantTurn {
  role: "user" | "model";
  text: string;
}

export class AssistantError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.status = status;
  }
}

interface StreamOptions {
  messages: AssistantTurn[];
  workspaceId?: string;
  signal?: AbortSignal;
  onDelta: (text: string) => void;
}

const endpoint = () => `${api.defaults.baseURL}/assistant/chat`;

const post = (body: string, signal?: AbortSignal) =>
  fetch(endpoint(), {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/x-ndjson",
      ...(getAccessToken() ? { Authorization: `Bearer ${getAccessToken()}` } : {}),
    },
    body,
    signal,
  });

/** Streams one answer. Resolves with Gemini's finish reason once the answer is complete. */
export async function streamAssistant({ messages, workspaceId, signal, onDelta }: StreamOptions): Promise<string | undefined> {
  const body = JSON.stringify({ messages, workspaceId });

  let res = await post(body, signal);
  if (res.status === 401) {
    // Expired access token: any axios call refreshes it through the shared interceptor.
    await api.get("/auth/me");
    res = await post(body, signal);
  }

  if (!res.ok || !res.body) {
    let message = "";
    try {
      const json = await res.json();
      message = json?.error?.message || json?.message || "";
    } catch {
      /* not JSON */
    }
    throw new AssistantError(message || `HTTP ${res.status}`, res.status);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finished = false;
  let finishReason: string | undefined;

  const handle = (line: string) => {
    if (!line.trim()) return;
    let event: { type?: string; text?: string; message?: string; finishReason?: string };
    try {
      event = JSON.parse(line);
    } catch {
      return;
    }
    if (event.type === "delta" && typeof event.text === "string") onDelta(event.text);
    else if (event.type === "error") throw new AssistantError(event.message || "Stream error");
    else if (event.type === "done") {
      finished = true;
      finishReason = event.finishReason;
    }
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      handle(buffer.slice(0, nl));
      buffer = buffer.slice(nl + 1);
    }
  }
  handle(buffer);

  if (!finished) throw new AssistantError("");
  return finishReason;
}
