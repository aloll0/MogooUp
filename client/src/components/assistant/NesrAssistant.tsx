import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  Check,
  Copy,
  Maximize2,
  Minimize2,
  PenLine,
  RotateCcw,
  Share2,
  Siren,
  Square,
  SquarePen,
  X,
} from "lucide-react";
import eagle from "../../assets/arabpro_icon.png";
import { useAuth } from "../../contexts/AuthContext";
import { AssistantError, streamAssistant } from "../../services/assistantService";
import { copyToClipboard } from "../../utils/taskLink";
import { AssistantMarkdown } from "./AssistantMarkdown";

/** "Nesr" (the eagle): a floating AI assistant available on every page of the app. */

interface ChatMessage {
  id: string;
  role: "user" | "model";
  text: string;
  status?: "streaming" | "done" | "error";
  note?: string;
}

const MAX_STORED = 60;
const HISTORY_SENT = 20;
const RING = "conic-gradient(from 200deg, #c6ff00, #b57ede 25%, #843ec0 50%, #b57ede 75%, #c6ff00)";
const CORE = "radial-gradient(circle at 50% 30%, #241243 0%, #0f0820 58%, #08050f 100%)";
const USER_BUBBLE = "linear-gradient(135deg, #a25fd6 0%, #7a37b6 55%, #5f2896 100%)";

const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

const loadChat = (key: string): ChatMessage[] => {
  try {
    const raw = sessionStorage.getItem(key);
    const list = raw ? (JSON.parse(raw) as ChatMessage[]) : [];
    // A reload in the middle of an answer leaves it unfinished: keep what arrived.
    return Array.isArray(list)
      ? list.map((m) => (m.status === "streaming" ? { ...m, status: m.text ? "done" : "error" } : m))
      : [];
  } catch {
    return [];
  }
};

/** The eagle inside a glowing brand ring. */
const EagleBadge: React.FC<{ size: number; spin?: boolean; className?: string }> = ({ size, spin, className = "" }) => (
  <span className={`relative inline-flex shrink-0 items-center justify-center rounded-full ${className}`} style={{ width: size, height: size }}>
    <span
      className={`absolute inset-0 rounded-full ${spin ? "animate-[spin_7s_linear_infinite]" : ""}`}
      style={{ background: RING }}
    />
    <span className="absolute rounded-full" style={{ inset: Math.max(1.5, size * 0.045), background: CORE }} />
    <img
      src={eagle}
      alt=""
      draggable={false}
      className="relative select-none object-contain brightness-[1.3] saturate-[1.15] drop-shadow-[0_2px_8px_rgba(181,126,222,0.6)]"
      style={{ width: size * 0.64, height: size * 0.64 }}
    />
  </span>
);

const ThinkingDots: React.FC<{ label: string }> = ({ label }) => (
  <div className="flex items-center gap-2.5 py-1.5 text-[13px] text-zinc-400">
    <span className="flex items-center gap-1">
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="h-1.5 w-1.5 rounded-full bg-[#b57ede]"
          animate={{ y: [0, -4, 0], opacity: [0.35, 1, 0.35] }}
          transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15, ease: "easeInOut" }}
        />
      ))}
    </span>
    <span className="bg-gradient-to-r from-zinc-400 via-zinc-200 to-zinc-400 bg-clip-text text-transparent">{label}</span>
  </div>
);

interface Props {
  workspaceId?: string;
}

export const NesrAssistant: React.FC<Props> = ({ workspaceId }) => {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const tr = (ar: string, en: string) => (isAr ? ar : en);
  const { user } = useAuth();
  const navigate = useNavigate();

  const storageKey = `nesr_chat_v1_${user?.id || "anon"}`;
  const [messages, setMessages] = useState<ChatMessage[]>(() => loadChat(storageKey));
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [showTeaser, setShowTeaser] = useState(false);
  const [atBottom, setAtBottom] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [everOpened, setEverOpened] = useState(() => sessionStorage.getItem("nesr_opened") === "1");

  const abortRef = useRef<AbortController | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const stickRef = useRef(true);
  const lastTopRef = useRef(0);

  const firstName = (user?.fullName || "").trim().split(/\s+/)[0] || "";

  // Persist the conversation for this browser tab (survives navigation and reloads, not shared devices).
  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(messages.slice(-MAX_STORED)));
    } catch {
      /* storage full or blocked */
    }
  }, [messages, storageKey]);

  // A one-time hello next to the launcher.
  useEffect(() => {
    if (sessionStorage.getItem("nesr_teaser") === "1") return;
    const show = setTimeout(() => {
      sessionStorage.setItem("nesr_teaser", "1");
      setShowTeaser(true);
    }, 2500);
    const hide = setTimeout(() => setShowTeaser(false), 11500);
    return () => {
      clearTimeout(show);
      clearTimeout(hide);
    };
  }, []);

  // Stop any answer still streaming when the widget goes away.
  useEffect(() => () => abortRef.current?.abort(), []);

  // Follow the answer while it streams, unless the reader scrolled up.
  useEffect(() => {
    const el = listRef.current;
    if (el && stickRef.current) {
      el.scrollTop = el.scrollHeight;
      lastTopRef.current = el.scrollTop;
    }
  }, [messages, open]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => inputRef.current?.focus(), 250);
    return () => clearTimeout(t);
  }, [open]);

  // Grow the input with its content (up to ~5 lines).
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [input, open]);

  const onScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    // Only an upward scroll by the reader stops the auto-follow; new text growing below never does.
    if (near) stickRef.current = true;
    else if (el.scrollTop < lastTopRef.current - 4) stickRef.current = false;
    lastTopRef.current = el.scrollTop;
    setAtBottom(near || stickRef.current);
  };

  const scrollToBottom = () => {
    const el = listRef.current;
    if (!el) return;
    stickRef.current = true;
    setAtBottom(true);
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  };

  const openPanel = () => {
    setOpen(true);
    setShowTeaser(false);
    if (!everOpened) {
      sessionStorage.setItem("nesr_opened", "1");
      setEverOpened(true);
    }
  };

  const patch = (id: string, changes: Partial<ChatMessage>) =>
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, ...changes } : m)));

  const errorText = (e: unknown) => {
      if (e instanceof AssistantError) {
        if (e.status === 429) return isAr && e.message ? e.message : tr("شوي شوي 🙂 انتظر دقيقة وأرسل مرة ثانية.", "Slow down a little — try again in a minute.");
        if (e.status === 503) return tr("نسر مشغول شوي الحين، جرّب بعد لحظات.", "Nesr is busy right now, try again in a moment.");
        if (e.status === 401) return tr("انتهت الجلسة، سجّل دخولك مرة ثانية.", "Your session expired, please sign in again.");
        if (e.status && e.status >= 400) return tr("صار فيه خطأ، جرّب مرة ثانية.", "Something went wrong, please try again.");
        return tr("انقطع الرد في النص، جرّب مرة ثانية.", "The answer was cut off, please try again.");
      }
      return tr("ما قدرت أوصل للسيرفر، تأكد من الإنترنت وجرّب مرة ثانية.", "Couldn't reach the server. Check your connection and try again.");
  };

  const send = async (raw?: string, base?: ChatMessage[]) => {
    const text = (raw ?? input).trim();
    if (!text || busy) return;

    const prior = base ?? messages;
    const userMsg: ChatMessage = { id: uid(), role: "user", text, status: "done" };
    const botId = uid();
    const history = [...prior.filter((m) => m.status !== "error" && m.text.trim()), userMsg]
      .slice(-HISTORY_SENT)
      .map(({ role, text: t }) => ({ role, text: t }));

    setMessages([...prior, userMsg, { id: botId, role: "model", text: "", status: "streaming" }]);
    setInput("");
    setBusy(true);
    stickRef.current = true;
    setAtBottom(true);

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    let acc = "";
    try {
      const finish = await streamAssistant({
        messages: history,
        workspaceId,
        signal: ctrl.signal,
        onDelta: (d) => {
          acc += d;
          patch(botId, { text: acc });
        },
      });
      patch(botId, {
        text: acc,
        status: "done",
        note:
          finish === "MAX_TOKENS"
            ? tr("الرد طويل وانقطع — اطلب منه يكمّل.", "The answer was long and got cut — ask it to continue.")
            : finish === "SAFETY" || finish === "PROHIBITED_CONTENT"
              ? tr("تم إيقاف الرد.", "The answer was stopped.")
              : undefined,
      });
    } catch (e) {
      if (ctrl.signal.aborted) {
        if (acc) patch(botId, { text: acc, status: "done", note: tr("تم إيقاف الرد.", "Stopped.") });
        else setMessages((prev) => prev.filter((m) => m.id !== botId));
      } else {
        patch(botId, { text: acc, status: "error", note: errorText(e) });
      }
    } finally {
      if (abortRef.current === ctrl) abortRef.current = null;
      setBusy(false);
    }
  };

  const stop = () => abortRef.current?.abort();

  const retry = (botId: string) => {
    const idx = messages.findIndex((m) => m.id === botId);
    const question = messages[idx - 1];
    if (idx < 1 || question?.role !== "user") return;
    send(question.text, messages.slice(0, idx - 1));
  };

  const newChat = () => {
    abortRef.current?.abort();
    setMessages([]);
    setInput("");
    inputRef.current?.focus();
  };

  const openTask = (taskId: string) => {
    setOpen(false);
    navigate(`/t/${taskId}`);
  };

  const copyAnswer = async (m: ChatMessage) => {
    if (await copyToClipboard(m.text)) {
      setCopiedId(m.id);
      setTimeout(() => setCopiedId((c) => (c === m.id ? null : c)), 1500);
    }
  };

  const suggestions = [
    { icon: CalendarClock, text: tr("وش أهم مهامي اليوم؟", "What are my most important tasks today?") },
    { icon: Siren, text: tr("وش المهام المتأخرة عندي؟", "Which of my tasks are overdue?") },
    { icon: Share2, text: tr("كيف أرسل مهمة لأحد على الواتساب؟", "How do I share a task on WhatsApp?") },
    { icon: PenLine, text: tr("اكتب لي وصف احترافي لمهمة تصميم بوست", "Write a professional brief for a social post design task") },
  ];

  const empty = messages.length === 0;

  return (
    <>
      {/* Hello bubble */}
      <AnimatePresence>
        {showTeaser && !open && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 420, damping: 30 }}
            className="fixed bottom-[92px] end-4 z-[45] w-[260px] sm:bottom-[100px] sm:end-6"
          >
            <div className="relative rounded-2xl border border-white/10 bg-[#0f0920]/95 p-3.5 pe-8 text-white shadow-[0_18px_50px_-15px_rgba(0,0,0,0.9)] backdrop-blur-xl">
              <button
                type="button"
                onClick={() => setShowTeaser(false)}
                className="absolute end-2 top-2 rounded-lg p-1 text-zinc-500 transition hover:bg-white/10 hover:text-white"
                aria-label={tr("إغلاق", "Close")}
              >
                <X className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={openPanel} className="flex items-start gap-2.5 text-start">
                <EagleBadge size={34} />
                <span>
                  <span className="block text-[13px] font-semibold">
                    {tr(`هلا${firstName ? ` ${firstName}` : ""}! أنا نسر 🦅`, `Hi${firstName ? ` ${firstName}` : ""}! I'm Nesr 🦅`)}
                  </span>
                  <span className="mt-0.5 block text-[12px] leading-5 text-zinc-400">
                    {tr("مساعدك الذكي — اسألني عن مهامك أو أي شي في الشغل.", "Your AI assistant — ask me about your tasks or anything at work.")}
                  </span>
                </span>
              </button>
              <span className="absolute -bottom-1.5 end-7 h-3 w-3 rotate-45 border-b border-e border-white/10 bg-[#0f0920]" />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Launcher */}
      <motion.button
        type="button"
        onClick={() => (open ? setOpen(false) : openPanel())}
        whileHover={{ scale: 1.06 }}
        whileTap={{ scale: 0.93 }}
        className={`group fixed bottom-4 end-4 z-[45] h-[60px] w-[60px] rounded-full sm:bottom-6 sm:end-6 ${open ? "max-sm:hidden" : ""}`}
        style={{ boxShadow: "0 14px 40px -10px rgba(132,62,192,0.9), 0 0 0 1px rgba(181,126,222,0.25)" }}
        aria-label={open ? tr("إغلاق نسر", "Close Nesr") : tr("اسأل نسر", "Ask Nesr")}
        aria-expanded={open}
      >
        {!everOpened && <span className="absolute -inset-1 animate-ping rounded-full bg-[#b57ede]/25 [animation-duration:2.4s]" />}
        <span className="absolute inset-0 animate-[spin_8s_linear_infinite] rounded-full" style={{ background: RING }} />
        <span className="absolute inset-[3px] rounded-full" style={{ background: CORE }} />
        <span className="relative flex h-full w-full items-center justify-center">
          <AnimatePresence mode="wait" initial={false}>
            {open ? (
              <motion.span
                key="close"
                initial={{ rotate: -90, opacity: 0, scale: 0.6 }}
                animate={{ rotate: 0, opacity: 1, scale: 1 }}
                exit={{ rotate: 90, opacity: 0, scale: 0.6 }}
                transition={{ duration: 0.18 }}
              >
                <X className="h-6 w-6 text-white" />
              </motion.span>
            ) : (
              <motion.img
                key="eagle"
                src={eagle}
                alt=""
                draggable={false}
                initial={{ opacity: 0, scale: 0.6 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.6 }}
                transition={{ duration: 0.18 }}
                className="h-[38px] w-[38px] select-none object-contain brightness-[1.35] saturate-[1.15] drop-shadow-[0_3px_10px_rgba(181,126,222,0.75)] transition-transform duration-300 group-hover:-rotate-6"
              />
            )}
          </AnimatePresence>
        </span>
        {!open && <span className="absolute end-0.5 top-0.5 h-3.5 w-3.5 rounded-full bg-[#c6ff00] ring-[3px] ring-[#0b0716]" />}
        {!open && (
          <span className="pointer-events-none absolute end-[calc(100%+12px)] top-1/2 hidden -translate-y-1/2 whitespace-nowrap rounded-xl border border-white/10 bg-[#130c22] px-3 py-1.5 text-xs font-medium text-white opacity-0 shadow-xl transition-opacity duration-200 group-hover:opacity-100 sm:block">
            {tr("اسأل نسر ✨", "Ask Nesr ✨")}
          </span>
        )}
      </motion.button>

      {/* Panel */}
      <AnimatePresence>
        {open && (
          <motion.section
            role="dialog"
            aria-label={tr("نسر — المساعد الذكي", "Nesr — AI assistant")}
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
            onKeyDown={(e) => {
              if (e.key === "Escape") setOpen(false);
            }}
            className={`fixed z-[46] flex flex-col overflow-clip border-white/10 bg-[#0b0716]/[0.97] text-white shadow-[0_40px_100px_-25px_rgba(0,0,0,0.95),0_0_0_1px_rgba(181,126,222,0.12)] backdrop-blur-2xl transition-[width,height] duration-300 ease-out max-sm:inset-0 max-sm:h-[100dvh] max-sm:w-full sm:bottom-[100px] sm:end-6 sm:rounded-[28px] sm:border rtl:origin-bottom-left ltr:origin-bottom-right ${
              expanded ? "sm:h-[calc(100dvh-124px)] sm:w-[min(760px,calc(100vw-48px))]" : "sm:h-[min(660px,calc(100dvh-124px))] sm:w-[410px]"
            }`}
          >
            {/* Ambient glow (clipped in its own layer so it never makes the panel scrollable) */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
              <div className="absolute inset-x-0 -top-28 mx-auto h-56 w-80 rounded-full bg-[#843ec0]/30 blur-3xl" />
              <div className="absolute -bottom-24 -end-16 h-48 w-48 rounded-full bg-[#c6ff00]/[0.06] blur-3xl" />
            </div>

            {/* Header */}
            <header className="relative flex items-center gap-3 border-b border-white/[0.06] px-4 py-3.5">
              <EagleBadge size={44} spin={busy} />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="text-[16px] font-bold tracking-tight">{tr("نسر", "Nesr")}</h3>
                  <span className="rounded-md border border-[#c6ff00]/25 bg-[#c6ff00]/10 px-1.5 py-px text-[10px] font-bold tracking-wider text-[#c6ff00]">
                    {tr("ذكاء اصطناعي", "AI")}
                  </span>
                </div>
                <p className="mt-0.5 flex items-center gap-1.5 text-[12px] text-zinc-400">
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inset-0 animate-ping rounded-full bg-[#c6ff00]/60" />
                    <span className="relative h-2 w-2 rounded-full bg-[#c6ff00]" />
                  </span>
                  {busy ? tr("يكتب…", "typing…") : tr("مساعد عرب برو الذكي", "Arab Pro's AI assistant")}
                </p>
              </div>
              <div className="ms-auto flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={newChat}
                  disabled={empty && !busy}
                  title={tr("محادثة جديدة", "New chat")}
                  aria-label={tr("محادثة جديدة", "New chat")}
                  className="rounded-xl p-2 text-zinc-400 transition hover:bg-white/[0.08] hover:text-white disabled:pointer-events-none disabled:opacity-30"
                >
                  <SquarePen className="h-[18px] w-[18px]" />
                </button>
                <button
                  type="button"
                  onClick={() => setExpanded((v) => !v)}
                  title={expanded ? tr("تصغير", "Collapse") : tr("تكبير", "Expand")}
                  aria-label={expanded ? tr("تصغير", "Collapse") : tr("تكبير", "Expand")}
                  className="hidden rounded-xl p-2 text-zinc-400 transition hover:bg-white/[0.08] hover:text-white sm:inline-flex"
                >
                  {expanded ? <Minimize2 className="h-[18px] w-[18px]" /> : <Maximize2 className="h-[18px] w-[18px]" />}
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  title={tr("إغلاق", "Close")}
                  aria-label={tr("إغلاق", "Close")}
                  className="rounded-xl p-2 text-zinc-400 transition hover:bg-white/[0.08] hover:text-white"
                >
                  <X className="h-[18px] w-[18px]" />
                </button>
              </div>
            </header>

            {/* Conversation */}
            <div ref={listRef} onScroll={onScroll} className="relative flex-1 overflow-y-auto overscroll-contain px-4 py-5" aria-live="polite">
              {empty ? (
                <div className="flex min-h-full flex-col items-center justify-center pb-2 text-center">
                  <motion.div
                    animate={{ y: [0, -6, 0] }}
                    transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
                    className="relative mb-5"
                  >
                    <span className="absolute -inset-6 rounded-full bg-[#b57ede]/25 blur-2xl" />
                    <EagleBadge size={88} spin />
                  </motion.div>
                  <h4 className="text-[19px] font-bold">
                    {tr(`هلا${firstName ? ` ${firstName}` : ""}، أنا نسر`, `Hi${firstName ? ` ${firstName}` : ""}, I'm Nesr`)}
                  </h4>
                  <p className="mt-1.5 max-w-[300px] text-[13px] leading-6 text-zinc-400">
                    {tr(
                      "مساعدك الذكي في عرب برو. اسألني عن مهامك وأولوياتك، أو خلني أكتب لك وأرتب لك أي شي.",
                      "Your AI assistant in Arab Pro. Ask about your tasks and priorities, or let me write and organize anything for you."
                    )}
                  </p>
                  <div className={`mt-6 grid w-full gap-2 ${expanded ? "max-w-[560px] sm:grid-cols-2" : "grid-cols-1 min-[380px]:grid-cols-2"}`}>
                    {suggestions.map(({ icon: Icon, text }) => (
                      <button
                        key={text}
                        type="button"
                        onClick={() => send(text)}
                        className="group flex items-start gap-2.5 rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3 text-start transition hover:-translate-y-0.5 hover:border-[#b57ede]/40 hover:bg-[#b57ede]/[0.08]"
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#b57ede]/25 to-[#843ec0]/10 text-[#d7b4f2] transition group-hover:text-[#c6ff00]">
                          <Icon className="h-4 w-4" />
                        </span>
                        <span className="text-[12.5px] leading-5 text-zinc-300 group-hover:text-white">{text}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className={`mx-auto space-y-5 ${expanded ? "max-w-[640px]" : ""}`}>
                  {messages.map((m, i) =>
                    m.role === "user" ? (
                      <motion.div
                        key={m.id}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.2 }}
                        className="flex justify-end"
                      >
                        <div
                          dir="auto"
                          className="max-w-[85%] whitespace-pre-wrap break-words rounded-[20px] rounded-ee-md px-4 py-2.5 text-[14px] leading-6 text-white shadow-[0_10px_30px_-12px_rgba(132,62,192,0.8)]"
                          style={{ background: USER_BUBBLE }}
                        >
                          {m.text}
                        </div>
                      </motion.div>
                    ) : (
                      <motion.div
                        key={m.id}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.25 }}
                        className="group/msg flex gap-3"
                      >
                        <EagleBadge size={30} className="mt-0.5" />
                        <div className="min-w-0 flex-1">
                          {m.text ? (
                            <AssistantMarkdown
                              text={m.text}
                              streaming={m.status === "streaming"}
                              onTaskLink={openTask}
                              copyLabel={tr("نسخ", "Copy")}
                            />
                          ) : m.status === "streaming" ? (
                            <ThinkingDots label={tr("نسر يفكّر…", "Nesr is thinking…")} />
                          ) : null}

                          {m.status === "error" ? (
                            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-red-500/20 bg-red-500/[0.08] px-3 py-2 text-[12.5px] text-red-200">
                              <span className="flex-1">{m.note}</span>
                              <button
                                type="button"
                                onClick={() => retry(m.id)}
                                disabled={busy}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1 font-medium text-white transition hover:bg-white/20 disabled:opacity-40"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                {tr("إعادة المحاولة", "Retry")}
                              </button>
                            </div>
                          ) : m.note ? (
                            <p className="mt-1.5 text-[11.5px] text-amber-200/70">{m.note}</p>
                          ) : null}

                          {m.status === "done" && m.text && (
                            <div
                              className={`mt-1.5 flex items-center gap-1 transition-opacity ${
                                i === messages.length - 1 ? "opacity-100" : "opacity-0 group-hover/msg:opacity-100 focus-within:opacity-100"
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => copyAnswer(m)}
                                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] text-zinc-500 transition hover:bg-white/[0.06] hover:text-zinc-200"
                              >
                                {copiedId === m.id ? <Check className="h-3.5 w-3.5 text-[#c6ff00]" /> : <Copy className="h-3.5 w-3.5" />}
                                {copiedId === m.id ? tr("تم النسخ", "Copied") : tr("نسخ", "Copy")}
                              </button>
                            </div>
                          )}
                        </div>
                      </motion.div>
                    )
                  )}
                </div>
              )}
            </div>

            {/* Jump to latest */}
            <AnimatePresence>
              {!atBottom && !empty && (
                <motion.button
                  type="button"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 8 }}
                  onClick={scrollToBottom}
                  className="absolute bottom-[120px] left-1/2 z-10 -translate-x-1/2 rounded-full border border-white/10 bg-[#1a1030]/95 p-2 text-zinc-300 shadow-xl backdrop-blur transition hover:text-white"
                  aria-label={tr("آخر الرسائل", "Latest messages")}
                >
                  <ArrowDown className="h-4 w-4" />
                </motion.button>
              )}
            </AnimatePresence>

            {/* Composer */}
            <footer className="relative border-t border-white/[0.06] bg-[#0b0716]/80 px-3 pb-3 pt-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  send();
                }}
                className={`mx-auto flex items-end gap-2 rounded-[20px] border border-white/10 bg-white/[0.04] py-1.5 pe-1.5 ps-3.5 transition focus-within:border-[#b57ede]/50 focus-within:bg-white/[0.06] focus-within:shadow-[0_0_0_4px_rgba(181,126,222,0.12)] ${
                  expanded ? "max-w-[640px]" : ""
                }`}
              >
                <textarea
                  ref={inputRef}
                  value={input}
                  rows={1}
                  dir="auto"
                  maxLength={6000}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      send();
                    }
                  }}
                  placeholder={tr("اسأل نسر عن أي شي…", "Ask Nesr anything…")}
                  aria-label={tr("رسالتك", "Your message")}
                  className="max-h-[140px] min-h-[36px] flex-1 resize-none bg-transparent py-[7px] text-[14px] leading-6 text-white outline-none placeholder:text-zinc-500"
                />
                {busy ? (
                  <button
                    type="button"
                    onClick={stop}
                    title={tr("إيقاف", "Stop")}
                    aria-label={tr("إيقاف", "Stop")}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[14px] border border-white/15 bg-white/10 text-white transition hover:bg-white/20"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!input.trim()}
                    title={tr("إرسال", "Send")}
                    aria-label={tr("إرسال", "Send")}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[14px] text-white shadow-[0_8px_20px_-8px_rgba(181,126,222,0.9)] transition hover:brightness-110 disabled:opacity-35 disabled:shadow-none"
                    style={{ background: "linear-gradient(135deg, #c48cea, #843ec0)" }}
                  >
                    <ArrowUp className="h-[18px] w-[18px]" strokeWidth={2.5} />
                  </button>
                )}
              </form>
              <p className="mt-2 text-center text-[10.5px] text-zinc-500">
                {tr("نسر يستخدم الذكاء الاصطناعي وممكن يغلط — راجع المعلومات المهمة.", "Nesr uses AI and can make mistakes — double-check important info.")}
              </p>
            </footer>
          </motion.section>
        )}
      </AnimatePresence>
    </>
  );
};
