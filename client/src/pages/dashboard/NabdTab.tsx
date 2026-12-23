import React, { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, Loader2, Settings2, Save } from "lucide-react";
import { workService, formatDuration } from "../../services/workService";
import type { WorkLiveState, WorkPerson, WorkSettings, WorkMemberRule } from "../../services/workService";
import { UserAvatar } from "../../components/UserAvatar";
import { useToastStore } from "../../stores/useToastStore";

const STATE_STYLE: Record<WorkLiveState, { dot: string; badge: string; ar: string; en: string }> = {
  active: { dot: "bg-emerald-500", badge: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400", ar: "شغال", en: "Working" },
  idle: { dot: "bg-yellow-500", badge: "bg-yellow-500/10 text-yellow-700 dark:text-yellow-400", ar: "خامل", en: "Idle" },
  break: { dot: "bg-amber-500", badge: "bg-amber-500/10 text-amber-700 dark:text-amber-400", ar: "استراحة", en: "On break" },
  disconnected: { dot: "bg-red-500", badge: "bg-red-500/10 text-red-700 dark:text-red-400", ar: "انقطع الاتصال", en: "Disconnected" },
  completed: { dot: "bg-purple-500", badge: "bg-purple-500/10 text-purple-700 dark:text-purple-300", ar: "خلّص اليوم", en: "Day complete" },
  ended: { dot: "bg-zinc-400", badge: "bg-zinc-500/10 text-zinc-600 dark:text-zinc-300", ar: "أنهى الشيفت", en: "Ended" },
  not_started: { dot: "bg-zinc-300 dark:bg-zinc-600", badge: "bg-zinc-500/10 text-zinc-500", ar: "لم يبدأ", en: "Not started" },
};
const ORDER: WorkLiveState[] = ["active", "idle", "break", "disconnected", "completed", "ended", "not_started"];
const WEEKDAYS_AR = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const WEEKDAYS_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const addDays = (key: string, n: number) => {
  const d = new Date(`${key}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

interface NabdTabProps {
  workspaceId: string;
  canEditSettings: boolean;
}

export const NabdTab: React.FC<NabdTabProps> = ({ workspaceId, canEditSettings }) => {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const tr = (ar: string, en: string) => (isAr ? ar : en);
  const [showSettings, setShowSettings] = useState(false);

  const { data: live, isLoading, error, dataUpdatedAt } = useQuery({
    queryKey: ["work-live", workspaceId],
    queryFn: () => workService.live(workspaceId),
    enabled: !!workspaceId,
    refetchInterval: 15_000,
  });

  const today = live?.today;
  const from = today ? addDays(today, -6) : "";
  const { data: week } = useQuery({
    queryKey: ["work-week", workspaceId, from, today],
    queryFn: () => workService.summary(workspaceId, from, today!),
    enabled: !!today,
    refetchInterval: 60_000,
  });

  const people = useMemo(
    () => [...(live?.people ?? [])].sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || a.name.localeCompare(b.name)),
    [live]
  );
  const counts = useMemo(() => {
    const c: Partial<Record<WorkLiveState, number>> = {};
    people.forEach((p) => (c[p.state] = (c[p.state] ?? 0) + 1));
    return c;
  }, [people]);

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center p-8">
        <Loader2 className="h-8 w-8 animate-spin text-purple-500" />
      </div>
    );
  }
  if (error || !live) {
    return (
      <div className="flex-1 p-8 text-center text-sm text-zinc-500">
        {(error as Error)?.message || tr("مقدرناش نجيب البيانات", "Couldn't load the data")}
      </div>
    );
  }

  const days = today ? Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)) : [];
  const weekByUser = new Map<string, Map<string, number>>();
  (week?.days ?? []).forEach((d) => {
    if (!weekByUser.has(d.userId)) weekByUser.set(d.userId, new Map());
    weekByUser.get(d.userId)!.set(d.date, d.activeSeconds);
  });
  const weekdayName = (key: string) => (isAr ? WEEKDAYS_AR : WEEKDAYS_EN)[new Date(`${key}T12:00:00Z`).getUTCDay()];

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 bg-zinc-50/50 dark:bg-transparent">
      <div className="flex flex-wrap items-center gap-3 justify-between">
        <div>
          <h2 className="text-lg font-black text-zinc-900 dark:text-white flex items-center gap-2">
            <Activity className="h-5 w-5 text-[#843ec0]" /> {tr("نبض: الفريق دلوقتي", "Nabd: the team right now")}
          </h2>
          <p className="text-xs text-zinc-500 mt-1">
            {live.settings.enabled
              ? live.isWeekend
                ? tr("النهارده إجازة أسبوعية.", "Today is a weekly day off.")
                : tr("بيتحدّث كل 15 ثانية.", "Refreshes every 15 seconds.")
              : tr("نبض مقفول. الموظفين مش شايفين زرار الشيفت.", "Nabd is off. Employees don't see the shift button.")}
          </p>
        </div>
        {canEditSettings && (
          <button
            onClick={() => setShowSettings((v) => !v)}
            className="flex items-center gap-1.5 h-9 px-3 rounded-lg border border-zinc-200 dark:border-white/10 text-xs font-bold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer"
          >
            <Settings2 className="h-4 w-4" /> {tr("الإعدادات", "Settings")}
          </button>
        )}
      </div>

      {showSettings && canEditSettings && (
        <SettingsPanel workspaceId={workspaceId} settings={live.settings} people={live.people} tr={tr} isAr={isAr} />
      )}

      <div className="flex flex-wrap gap-2">
        {ORDER.filter((s) => counts[s]).map((s) => (
          <span key={s} className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold ${STATE_STYLE[s].badge}`}>
            <span className={`h-2 w-2 rounded-full ${STATE_STYLE[s].dot}`} />
            {isAr ? STATE_STYLE[s].ar : STATE_STYLE[s].en} {counts[s]}
          </span>
        ))}
      </div>

      <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-white/[0.02] overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-[11px] text-zinc-500 border-b border-zinc-200 dark:border-white/10">
              <th className="text-start font-semibold p-3">{tr("الموظف", "Employee")}</th>
              <th className="text-start font-semibold p-3">{tr("الحالة", "Status")}</th>
              <th className="text-start font-semibold p-3 min-w-[180px]">{tr("الشغل النهارده", "Worked today")}</th>
              <th className="text-start font-semibold p-3">{tr("بدأ", "Started")}</th>
              <th className="text-start font-semibold p-3">{tr("استراحة", "Break")}</th>
              <th className="text-start font-semibold p-3">{tr("انقطاع", "Offline")}</th>
            </tr>
          </thead>
          <tbody>
            {people.map((p) => (
              <PersonRow key={p.userId} p={p} isAr={isAr} tr={tr} fetchedAt={dataUpdatedAt} />
            ))}
          </tbody>
        </table>
      </div>

      <div>
        <h3 className="text-sm font-black text-zinc-900 dark:text-white mb-2">{tr("آخر 7 أيام", "Last 7 days")}</h3>
        <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-white/[0.02] overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-zinc-500 border-b border-zinc-200 dark:border-white/10">
                <th className="text-start font-semibold p-3">{tr("الموظف", "Employee")}</th>
                {days.map((d) => (
                  <th key={d} className={`font-semibold p-3 text-center ${live.settings.weekendDays.includes(new Date(`${d}T12:00:00Z`).getUTCDay()) ? "text-zinc-400" : ""}`}>
                    {weekdayName(d)}
                    <div className="font-normal text-[10px] text-zinc-400">{d.slice(5)}</div>
                  </th>
                ))}
                <th className="font-semibold p-3 text-center">{tr("المجموع", "Total")}</th>
              </tr>
            </thead>
            <tbody>
              {people.map((p) => {
                const row = weekByUser.get(p.userId);
                const total = days.reduce((s, d) => s + (row?.get(d) ?? 0), 0);
                return (
                  <tr key={p.userId} className="border-b last:border-0 border-zinc-100 dark:border-white/5">
                    <td className="p-3 font-semibold text-zinc-800 dark:text-zinc-100 whitespace-nowrap">{p.name}</td>
                    {days.map((d) => {
                      const s = row?.get(d);
                      return (
                        <td key={d} className="p-3 text-center tabular-nums text-zinc-600 dark:text-zinc-300">
                          {s ? formatDuration(s, isAr) : <span className="text-zinc-300 dark:text-zinc-600">—</span>}
                        </td>
                      );
                    })}
                    <td className="p-3 text-center font-bold tabular-nums text-zinc-800 dark:text-zinc-100">
                      {total ? formatDuration(total, isAr) : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

const timeOf = (iso: string | null | undefined, isAr: boolean) =>
  iso ? new Date(iso).toLocaleTimeString(isAr ? "ar-EG" : "en-GB", { hour: "2-digit", minute: "2-digit" }) : "—";

const PersonRow: React.FC<{ p: WorkPerson; isAr: boolean; tr: (ar: string, en: string) => string; fetchedAt: number }> = ({ p, isAr, tr, fetchedAt }) => {
  const style = STATE_STYLE[p.state];
  const worked = p.day?.activeSeconds ?? 0;
  const percent = p.targetSeconds ? Math.min(100, Math.round((worked / p.targetSeconds) * 100)) : 0;
  const secondsSinceBeat = p.day ? Math.max(0, Math.round((fetchedAt - new Date(p.day.lastBeatAt).getTime()) / 1000)) : 0;
  return (
    <tr className="border-b last:border-0 border-zinc-100 dark:border-white/5">
      <td className="p-3">
        <div className="flex items-center gap-2.5">
          <UserAvatar name={p.name} url={p.avatarUrl} seed={p.userId} size="sm" />
          <div className="min-w-0">
            <div className="font-semibold text-zinc-900 dark:text-white truncate">{p.name}</div>
            {p.jobTitle && <div className="text-[11px] text-zinc-500 truncate">{p.jobTitle}</div>}
          </div>
        </div>
      </td>
      <td className="p-3">
        <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap ${style.badge}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
          {isAr ? style.ar : style.en}
        </span>
        {p.state === "disconnected" && (
          <div className="text-[10px] text-zinc-400 mt-1">
            {tr(`آخر نبضة من ${formatDuration(secondsSinceBeat, true)}`, `Last heartbeat ${formatDuration(secondsSinceBeat, false)} ago`)}
          </div>
        )}
      </td>
      <td className="p-3">
        <div className="flex justify-between text-[11px] mb-1 text-zinc-600 dark:text-zinc-300 tabular-nums">
          <span>{formatDuration(worked, isAr)}</span>
          <span className="text-zinc-400">{formatDuration(p.targetSeconds, isAr)}</span>
        </div>
        <div className="h-1.5 rounded-full bg-zinc-100 dark:bg-white/10 overflow-hidden">
          <div className="h-full bg-[#843ec0]" style={{ width: `${percent}%` }} />
        </div>
      </td>
      <td className="p-3 text-xs text-zinc-600 dark:text-zinc-300 tabular-nums whitespace-nowrap">{timeOf(p.day?.startedAt, isAr)}</td>
      <td className="p-3 text-xs text-zinc-600 dark:text-zinc-300 tabular-nums">{p.day ? formatDuration(p.day.breakSeconds, isAr) : "—"}</td>
      <td className="p-3 text-xs text-zinc-600 dark:text-zinc-300 tabular-nums whitespace-nowrap">
        {p.day?.offlineSeconds ? `${formatDuration(p.day.offlineSeconds, isAr)} (${p.day.disconnects})` : "—"}
      </td>
    </tr>
  );
};

const SettingsPanel: React.FC<{
  workspaceId: string;
  settings: WorkSettings;
  people: WorkPerson[];
  tr: (ar: string, en: string) => string;
  isAr: boolean;
}> = ({ workspaceId, settings, people, tr, isAr }) => {
  const queryClient = useQueryClient();
  const addToast = useToastStore((s) => s.addToast);
  const [draft, setDraft] = useState<WorkSettings>(settings);
  const [saving, setSaving] = useState(false);

  const ruleOf = (userId: string): WorkMemberRule => draft.members.find((m) => m.userId === userId) ?? { userId };
  const setRule = (userId: string, patch: Partial<WorkMemberRule>) => {
    const next = { ...ruleOf(userId), ...patch };
    const others = draft.members.filter((m) => m.userId !== userId);
    const empty = next.targetHours === undefined && next.strictIdle === undefined;
    setDraft({ ...draft, members: empty ? others : [...others, next] });
  };

  const save = async () => {
    setSaving(true);
    try {
      await workService.updateSettings(workspaceId, draft);
      await queryClient.invalidateQueries({ queryKey: ["work-live", workspaceId] });
      await queryClient.invalidateQueries({ queryKey: ["work-me", workspaceId] });
      addToast(tr("اتحفظت الإعدادات", "Settings saved"), "success");
    } catch (error) {
      addToast((error as Error).message, "error");
    } finally {
      setSaving(false);
    }
  };

  const toggleDay = (d: number) =>
    setDraft({
      ...draft,
      weekendDays: draft.weekendDays.includes(d) ? draft.weekendDays.filter((x) => x !== d) : [...draft.weekendDays, d],
    });

  const field = "h-9 px-2 rounded-lg border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#1a0f2b] text-sm text-zinc-800 dark:text-zinc-100 dark:[color-scheme:dark]";

  return (
    <div className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-white/[0.02] p-4 space-y-4">
      <label className="flex items-center gap-2 text-sm font-bold text-zinc-800 dark:text-zinc-100 cursor-pointer">
        <input type="checkbox" checked={draft.enabled} onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })} className="h-4 w-4 accent-[#843ec0]" />
        {tr("تشغيل نبض للشركة", "Turn on Nabd for this company")}
      </label>
      <p className="text-[11px] text-zinc-500 -mt-2">
        {tr("قبل التشغيل، بلّغ الفريق إن وقت الشغل هيتسجل وإزاي بيتحسب.", "Before turning it on, tell the team their working time will be recorded and how it is counted.")}
      </p>

      <div className="grid sm:grid-cols-3 gap-3">
        <label className="text-xs text-zinc-600 dark:text-zinc-300 space-y-1">
          <span className="block font-semibold">{tr("هدف اليوم (ساعات)", "Daily target (hours)")}</span>
          <input type="number" min={0.5} max={16} step={0.5} value={draft.targetHours} onChange={(e) => setDraft({ ...draft, targetHours: Number(e.target.value) })} className={`${field} w-full`} />
        </label>
        <label className="text-xs text-zinc-600 dark:text-zinc-300 space-y-1">
          <span className="block font-semibold">{tr("الخمول بعد (دقايق)", "Idle after (minutes)")}</span>
          <input type="number" min={1} max={60} value={draft.idleMinutes} onChange={(e) => setDraft({ ...draft, idleMinutes: Number(e.target.value) })} className={`${field} w-full`} />
        </label>
        <label className="text-xs text-zinc-600 dark:text-zinc-300 space-y-1">
          <span className="block font-semibold">{tr("المنطقة الزمنية", "Time zone")}</span>
          <select value={draft.timezone} onChange={(e) => setDraft({ ...draft, timezone: e.target.value })} className={`${field} w-full`}>
            <option value="Africa/Cairo">{tr("القاهرة", "Cairo")}</option>
            <option value="Asia/Riyadh">{tr("الرياض", "Riyadh")}</option>
            <option value="Asia/Dubai">{tr("دبي", "Dubai")}</option>
          </select>
        </label>
      </div>

      <label className="flex items-start gap-2 text-xs text-zinc-700 dark:text-zinc-200 cursor-pointer">
        <input type="checkbox" checked={draft.strictIdle} onChange={(e) => setDraft({ ...draft, strictIdle: e.target.checked })} className="h-4 w-4 mt-0.5 accent-[#843ec0]" />
        <span>
          <b>{tr("احسب الخمول", "Count idle time")}</b>
          <span className="block text-zinc-500">
            {tr(
              "لو اتفعّل، أي وقت التاب فيه مستخبي أو مفيش حركة بيتحسب خامل ومش بيدخل في الساعات. مناسب للي شغلهم جوه المتصفح، ومش مناسب للمصممين والمونتاج.",
              "When on, time with the tab hidden or no activity counts as idle, not work. Fits people who work in the browser, not designers or video editors."
            )}
          </span>
        </span>
      </label>

      <div>
        <span className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300 mb-1.5">{tr("الإجازة الأسبوعية", "Weekly days off")}</span>
        <div className="flex flex-wrap gap-1.5">
          {(isAr ? WEEKDAYS_AR : WEEKDAYS_EN).map((name, d) => (
            <button
              key={d}
              onClick={() => toggleDay(d)}
              className={`px-2.5 h-8 rounded-lg text-xs font-bold border cursor-pointer ${draft.weekendDays.includes(d) ? "bg-[#843ec0] text-white border-[#843ec0]" : "border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300"}`}
            >
              {name}
            </button>
          ))}
        </div>
      </div>

      <div>
        <span className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300 mb-1.5">{tr("لكل موظف", "Per employee")}</span>
        <div className="max-h-72 overflow-y-auto divide-y divide-zinc-100 dark:divide-white/5 border border-zinc-100 dark:border-white/5 rounded-lg">
          {people.map((p) => {
            const rule = ruleOf(p.userId);
            return (
              <div key={p.userId} className="flex flex-wrap items-center gap-2 p-2 text-xs">
                <span className="flex-1 min-w-[140px] font-semibold text-zinc-800 dark:text-zinc-100">{p.name}</span>
                <select
                  value={rule.targetHours ?? ""}
                  onChange={(e) => setRule(p.userId, { targetHours: e.target.value ? Number(e.target.value) : undefined })}
                  className={field}
                >
                  <option value="">{tr(`الهدف الافتراضي (${draft.targetHours}س)`, `Default target (${draft.targetHours}h)`)}</option>
                  <option value="8">{tr("8 ساعات", "8 hours")}</option>
                  <option value="6">{tr("6 ساعات", "6 hours")}</option>
                  <option value="4">{tr("4 ساعات", "4 hours")}</option>
                </select>
                <select
                  value={rule.strictIdle === undefined ? "" : rule.strictIdle ? "on" : "off"}
                  onChange={(e) => setRule(p.userId, { strictIdle: e.target.value === "" ? undefined : e.target.value === "on" })}
                  className={field}
                >
                  <option value="">{tr("الخمول: زي الشركة", "Idle: company default")}</option>
                  <option value="on">{tr("احسب الخمول", "Count idle")}</option>
                  <option value="off">{tr("متحسبش الخمول", "Don't count idle")}</option>
                </select>
              </div>
            );
          })}
        </div>
        <p className="text-[10px] text-zinc-400 mt-1">
          {tr("التغيير بيبدأ من الشيفت الجاي، مش الشيفت اللي شغال دلوقتي.", "Changes apply from the next shift, not the one running now.")}
        </p>
      </div>

      <button
        onClick={save}
        disabled={saving}
        className="flex items-center gap-1.5 h-9 px-4 rounded-lg bg-[#843ec0] hover:bg-[#6f32a3] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
      >
        {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
        {tr("حفظ", "Save")}
      </button>
    </div>
  );
};
