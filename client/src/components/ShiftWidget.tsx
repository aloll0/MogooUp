import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, Coffee, Loader2, Play, Square } from "lucide-react";
import { workService, formatDuration } from "../services/workService";
import type { MyWorkState } from "../services/workService";
import { useToastStore } from "../stores/useToastStore";

const ACTIVITY_EVENTS = ["mousemove", "mousedown", "keydown", "wheel", "scroll", "touchstart", "pointerdown"] as const;

/**
 * «نبض»: the employee's shift button in the header. While a shift is open it sends a heartbeat
 * every 30 seconds saying whether this tab is visible and was used in the last few minutes.
 */
export const ShiftWidget: React.FC<{ workspaceId: string }> = ({ workspaceId }) => {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const tr = (ar: string, en: string) => (isAr ? ar : en);
  const queryClient = useQueryClient();
  const addToast = useToastStore((s) => s.addToast);
  const queryKey = ["work-me", workspaceId];

  const { data, dataUpdatedAt } = useQuery({
    queryKey,
    queryFn: () => workService.me(workspaceId),
    enabled: !!workspaceId,
    staleTime: 30_000,
  });

  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(0);
  const lastInteraction = useRef(0);
  const boxRef = useRef<HTMLDivElement>(null);

  const idleMs = (data?.rules.idleMinutes ?? 5) * 60_000;
  const isActiveNow = useCallback(
    () => document.visibilityState === "visible" && Date.now() - lastInteraction.current < idleMs,
    [idleMs]
  );

  const apply = useCallback(
    (next: MyWorkState) => {
      queryClient.setQueryData(queryKey, next);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [queryClient, workspaceId]
  );

  // Track mouse/keyboard use in this tab.
  useEffect(() => {
    const mark = () => {
      lastInteraction.current = Date.now();
    };
    mark();
    ACTIVITY_EVENTS.forEach((e) => window.addEventListener(e, mark, { passive: true }));
    return () => ACTIVITY_EVENTS.forEach((e) => window.removeEventListener(e, mark));
  }, []);

  const shiftOpen = data?.day?.status === "working" || data?.day?.status === "break";

  // Heartbeat while a shift is open.
  useEffect(() => {
    if (!shiftOpen || !workspaceId) return;
    const every = (data?.rules.heartbeatSeconds ?? 30) * 1000;
    const id = window.setInterval(() => {
      workService.heartbeat(workspaceId, isActiveNow()).then(apply).catch(() => undefined);
    }, every);
    return () => window.clearInterval(id);
  }, [shiftOpen, workspaceId, data?.rules.heartbeatSeconds, isActiveNow, apply]);

  // Repaint the clock every second while working.
  useEffect(() => {
    if (data?.day?.status !== "working") return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [data?.day?.status]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  if (!data?.enabled) return null;

  const run = async (action: () => Promise<MyWorkState>) => {
    setBusy(true);
    try {
      apply(await action());
    } catch (error) {
      addToast((error as Error).message || tr("حصلت مشكلة", "Something went wrong"), "error");
    } finally {
      setBusy(false);
    }
  };

  const day = data.day;
  const target = day?.targetSeconds ?? data.rules.targetSeconds;
  // Between heartbeats, count up locally (the server stays the source of truth).
  const sinceFetch = day?.status === "working" ? Math.max(0, Math.min(90, Math.floor((now - dataUpdatedAt) / 1000))) : 0;
  const worked = Math.min(target, (day?.activeSeconds ?? 0) + sinceFetch);
  const percent = target ? Math.round((worked / target) * 100) : 0;

  const label =
    !day ? tr("ابدأ الشيفت", "Start shift")
    : day.status === "break" ? tr("استراحة", "On break")
    : day.status === "completed" ? tr("خلّصت اليوم", "Day complete")
    : day.status === "ended" ? tr("الشيفت متوقف", "Shift paused")
    : formatDuration(worked, isAr);

  const dot =
    day?.status === "working" ? "bg-emerald-500"
    : day?.status === "break" ? "bg-amber-500"
    : day?.status === "completed" ? "bg-purple-500"
    : "bg-zinc-400";

  return (
    <div className="relative" ref={boxRef}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-zinc-200 dark:border-white/10 text-xs font-bold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors cursor-pointer"
        title={tr("نبض: وقت الشغل", "Nabd: working time")}
      >
        <span className={`h-2 w-2 rounded-full ${dot} ${day?.status === "working" ? "animate-pulse" : ""}`} />
        <span className="hidden sm:inline tabular-nums">{label}</span>
        <Activity className="h-3.5 w-3.5 sm:hidden" />
      </button>

      {open && (
        <div className={`absolute top-10 right-0 z-50 w-72 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#140b22] shadow-xl p-4 space-y-3`}>
          <div className="flex items-center justify-between">
            <span className="text-sm font-black text-zinc-900 dark:text-white">{tr("نبض", "Nabd")}</span>
            <span className="text-[11px] text-zinc-500">{data.today}</span>
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1 text-zinc-600 dark:text-zinc-300">
              <span className="tabular-nums">{formatDuration(worked, isAr)}</span>
              <span>{tr("من", "of")} {formatDuration(target, isAr)}</span>
            </div>
            <div className="h-2 rounded-full bg-zinc-100 dark:bg-white/10 overflow-hidden">
              <div className="h-full bg-[#843ec0] transition-all" style={{ width: `${percent}%` }} />
            </div>
          </div>

          {day && (
            <div className="grid grid-cols-2 gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
              <span>{tr("استراحة", "Break")}: {formatDuration(day.breakSeconds, isAr)}</span>
              {day.strictIdle && <span>{tr("خامل", "Idle")}: {formatDuration(day.idleSeconds, isAr)}</span>}
              {day.offlineSeconds > 0 && <span>{tr("انقطاع", "Offline")}: {formatDuration(day.offlineSeconds, isAr)}</span>}
            </div>
          )}

          {data.isWeekend && !day && (
            <p className="text-[11px] text-amber-600 dark:text-amber-400">
              {tr("النهارده إجازة. لو بدأت، الوقت هيتسجل كإضافي.", "Today is a day off. Time you log counts as extra.")}
            </p>
          )}

          <div className="flex gap-2">
            {(!day || day.status === "ended") && (
              <button
                disabled={busy}
                onClick={() => run(() => workService.start(workspaceId))}
                className="flex-1 flex items-center justify-center gap-1.5 h-9 rounded-lg bg-[#843ec0] hover:bg-[#6f32a3] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                {day ? tr("كمّل الشيفت", "Resume shift") : tr("ابدأ الشيفت", "Start shift")}
              </button>
            )}
            {shiftOpen && (
              <>
                <button
                  disabled={busy}
                  onClick={() => run(() => workService.setBreak(workspaceId, day?.status !== "break", isActiveNow()))}
                  className="flex-1 flex items-center justify-center gap-1.5 h-9 rounded-lg border border-amber-500/40 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  <Coffee className="h-3.5 w-3.5" />
                  {day?.status === "break" ? tr("رجعت", "Back to work") : tr("استراحة", "Break")}
                </button>
                <button
                  disabled={busy}
                  onClick={() => run(() => workService.end(workspaceId, isActiveNow()))}
                  className="flex-1 flex items-center justify-center gap-1.5 h-9 rounded-lg border border-zinc-300 dark:border-white/15 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  <Square className="h-3.5 w-3.5" />
                  {tr("إنهاء", "End")}
                </button>
              </>
            )}
          </div>

          <p className="text-[10px] leading-relaxed text-zinc-400">
            {data.rules.strictIdle
              ? tr(
                  `الوقت بيتحسب وانت شغال على المنصة. لو مفيش حركة ${data.rules.idleMinutes} دقايق بيتحسب خامل.`,
                  `Time counts while you work in the platform. After ${data.rules.idleMinutes} minutes with no activity it counts as idle.`
                )
              : tr(
                  "الوقت بيتحسب طول ما الصفحة مفتوحة ومتصلة. لو قفلت الصفحة أو النت فصل، الوقت ده مش بيتحسب.",
                  "Time counts while this page is open and connected. Time with the page closed or offline is not counted."
                )}
          </p>
        </div>
      )}
    </div>
  );
};
