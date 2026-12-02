import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import gsap from "gsap";
import {
  AlertTriangle,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  CircleDashed,
  CheckCircle2,
  ChevronDown,
  AtSign,
  Layers,
  Search,
  Sparkles,
  Inbox,
} from "lucide-react";
import type { Space, Task } from "../services/taskflowService";
import { TaskQuickView } from "./TaskQuickView";
import { UserAvatar, AvatarStack } from "./UserAvatar";
import { statusMeta, priorityMeta, formatRelativeTime } from "../utils/taskLabels";

interface MyTasksPageProps {
  userId: string;
  userName?: string;
  workspaceName?: string;
  tasks: Task[];
  spaces: Space[];
  notifications: any[];
  isLoading?: boolean;
  onOpenSpace: (spaceId: string) => void;
}

type BucketId = "overdue" | "today" | "week" | "later" | "nodate" | "done";

const DAY = 24 * 60 * 60 * 1000;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const idOf = (v: any) => String(v?._id || v || "");

/** Personal home: everything on my plate across all spaces, grouped by when it's due. */
export const MyTasksPage: React.FC<MyTasksPageProps> = ({ userId, userName, workspaceName, tasks, spaces, notifications, isLoading, onOpenSpace }) => {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const lang = isAr ? "ar" : "en";
  const tr = (ar: string, en: string) => (isAr ? ar : en);
  const rootRef = useRef<HTMLDivElement>(null);

  const [mode, setMode] = useState<"assigned" | "created">("assigned");
  const [spaceFilter, setSpaceFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [collapsed, setCollapsed] = useState<Record<BucketId, boolean>>({ overdue: false, today: false, week: false, later: false, nodate: false, done: true });
  const [quickTaskId, setQuickTaskId] = useState<string | null>(null);

  const spaceById = useMemo(() => new Map(spaces.map((s) => [s._id, s])), [spaces]);

  const mine = useMemo(
    () =>
      tasks.filter((t) =>
        mode === "assigned" ? (t.assignees || []).some((a: any) => idOf(a) === userId) : idOf((t as any).reporterId) === userId
      ),
    [tasks, mode, userId]
  );

  const todayStart = startOfDay(new Date());
  const bucketOf = (t: Task): BucketId => {
    if (t.status === "done") return "done";
    if (!t.dueDate) return "nodate";
    const due = new Date(t.dueDate).getTime();
    if (due < todayStart) return "overdue";
    if (due < todayStart + DAY) return "today";
    if (due < todayStart + 8 * DAY) return "week";
    return "later";
  };

  const q = search.trim().toLowerCase();
  const visible = mine.filter((t) => {
    if (spaceFilter !== "all" && idOf(t.spaceId) !== spaceFilter) return false;
    if (q && !t.title.toLowerCase().includes(q)) return false;
    if (bucketOf(t) === "done") {
      // Only recently finished work is interesting here
      const updated = new Date((t as any).updatedAt || 0).getTime();
      return Date.now() - updated < 14 * DAY;
    }
    return true;
  });

  const priorityRank: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };
  const buckets: { id: BucketId; title: string; icon: React.ReactNode; tone: string; items: Task[] }[] = [
    { id: "overdue", title: tr("متأخرة", "Overdue"), icon: <AlertTriangle className="h-4 w-4" />, tone: "text-red-500", items: [] },
    { id: "today", title: tr("النهارده", "Today"), icon: <CalendarClock className="h-4 w-4" />, tone: "text-amber-500", items: [] },
    { id: "week", title: tr("الأسبوع ده", "Next 7 days"), icon: <CalendarRange className="h-4 w-4" />, tone: "text-sky-500", items: [] },
    { id: "later", title: tr("بعدين", "Later"), icon: <CalendarDays className="h-4 w-4" />, tone: "text-purple-500", items: [] },
    { id: "nodate", title: tr("من غير موعد", "No due date"), icon: <CircleDashed className="h-4 w-4" />, tone: "text-zinc-400", items: [] },
    { id: "done", title: tr("خلصت مؤخراً", "Recently completed"), icon: <CheckCircle2 className="h-4 w-4" />, tone: "text-emerald-500", items: [] },
  ];
  visible.forEach((t) => buckets.find((b) => b.id === bucketOf(t))!.items.push(t));
  buckets.forEach((b) =>
    b.items.sort((a, z) => {
      const da = a.dueDate ? new Date(a.dueDate).getTime() : Infinity;
      const dz = z.dueDate ? new Date(z.dueDate).getTime() : Infinity;
      return da - dz || (priorityRank[a.priority] ?? 9) - (priorityRank[z.priority] ?? 9);
    })
  );

  const openCount = mine.filter((t) => t.status !== "done").length;
  const countOf = (id: BucketId) => buckets.find((b) => b.id === id)!.items.length;
  const doneThisWeek = mine.filter((t) => t.status === "done" && Date.now() - new Date((t as any).updatedAt || 0).getTime() < 7 * DAY).length;

  const spaceCounts = useMemo(() => {
    const map = new Map<string, number>();
    mine.filter((t) => t.status !== "done").forEach((t) => map.set(idOf(t.spaceId), (map.get(idOf(t.spaceId)) || 0) + 1));
    return map;
  }, [mine]);

  const mentions = notifications.filter((n) => n.type === "comment_mentioned" && n.entityType === "task" && n.entityId).slice(0, 6);

  const dueLabel = (t: Task) => {
    if (!t.dueDate) return "";
    const days = Math.round((startOfDay(new Date(t.dueDate)) - todayStart) / DAY);
    if (t.status !== "done" && days < 0) return tr(`متأخرة ${Math.abs(days)} ${Math.abs(days) === 1 ? "يوم" : "أيام"}`, `${Math.abs(days)}d overdue`);
    const rtf = new Intl.RelativeTimeFormat(isAr ? "ar-EG" : "en-US", { numeric: "auto" });
    if (Math.abs(days) <= 6) return rtf.format(days, "day");
    return new Date(t.dueDate).toLocaleDateString(isAr ? "ar-EG" : "en-US", { day: "numeric", month: "short" });
  };

  const hour = new Date().getHours();
  const greeting = hour < 12 ? tr("صباح الخير", "Good morning") : hour < 18 ? tr("مساء النور", "Good afternoon") : tr("مساء الخير", "Good evening");
  const firstName = (userName || "").split(" ")[0];

  // Entrance animation
  useLayoutEffect(() => {
    if (isLoading || !rootRef.current || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = gsap.context(() => {
      gsap.from(".mt-reveal", { y: 14, autoAlpha: 0, duration: 0.45, stagger: 0.05, ease: "power2.out" });
    }, rootRef);
    return () => ctx.revert();
  }, [isLoading, mode]);

  const scrollTo = (id: BucketId) => {
    setCollapsed((c) => ({ ...c, [id]: false }));
    rootRef.current?.querySelector(`[data-bucket="${id}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const summary = [
    { id: "overdue" as BucketId, label: tr("متأخرة", "Overdue"), value: countOf("overdue"), cls: "text-red-600 dark:text-red-400", ring: "hover:border-red-500/40" },
    { id: "today" as BucketId, label: tr("النهارده", "Today"), value: countOf("today"), cls: "text-amber-600 dark:text-amber-400", ring: "hover:border-amber-500/40" },
    { id: "week" as BucketId, label: tr("الأسبوع ده", "This week"), value: countOf("week"), cls: "text-sky-600 dark:text-sky-400", ring: "hover:border-sky-500/40" },
    { id: "done" as BucketId, label: tr("خلصت الأسبوع ده", "Done this week"), value: doneThisWeek, cls: "text-emerald-600 dark:text-emerald-400", ring: "hover:border-emerald-500/40" },
  ];

  return (
    <div ref={rootRef} className="flex-1 overflow-y-auto bg-[#f8fafc] dark:bg-black">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Greeting */}
        <div className="mt-reveal flex flex-col md:flex-row md:items-end md:justify-between gap-4">
          <div>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              {new Date().toLocaleDateString(isAr ? "ar-EG" : "en-US", { weekday: "long", day: "numeric", month: "long" })}
              {workspaceName ? ` · ${workspaceName}` : ""}
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-white mt-1">
              {greeting}
              {firstName ? tr(`، ${firstName}`, `, ${firstName}`) : ""}
            </h1>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
              {openCount === 0
                ? tr("مفيش مهام مفتوحة عليك دلوقتي.", "You have no open tasks right now.")
                : tr(`عليك ${openCount} مهمة مفتوحة.`, `You have ${openCount} open tasks.`)}
            </p>
          </div>
          <div className="inline-flex p-1 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-sm font-semibold self-start md:self-auto">
            {(["assigned", "created"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`px-3.5 py-1.5 rounded-lg cursor-pointer transition-colors ${
                  mode === m ? "bg-purple-600 text-white" : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
                }`}
              >
                {m === "assigned" ? tr("مسندة ليا", "Assigned to me") : tr("أنا اللي عملتها", "Created by me")}
              </button>
            ))}
          </div>
        </div>

        {/* Summary */}
        <div className="mt-reveal grid grid-cols-2 lg:grid-cols-4 gap-3">
          {summary.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => scrollTo(s.id)}
              className={`text-start rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111014] p-4 transition-colors cursor-pointer ${s.ring}`}
            >
              <p className={`text-3xl font-bold tabular-nums ${s.value ? s.cls : "text-zinc-300 dark:text-zinc-700"}`}>{s.value}</p>
              <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">{s.label}</p>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-6 items-start">
          {/* Task list */}
          <div className="space-y-4 min-w-0">
            <div className="mt-reveal flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="absolute top-1/2 -translate-y-1/2 start-3 h-4 w-4 text-zinc-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={tr("ابحث في مهامك...", "Search your tasks...")}
                  className="w-full h-10 ps-9 pe-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:border-purple-500"
                />
              </div>
              <select
                value={spaceFilter}
                onChange={(e) => setSpaceFilter(e.target.value)}
                className="h-10 px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-sm text-zinc-800 dark:text-zinc-100 outline-none focus:border-purple-500 cursor-pointer sm:w-56"
                aria-label={tr("المساحة", "Space")}
              >
                <option value="all">{tr("كل المساحات", "All spaces")}</option>
                {spaces.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            {isLoading ? (
              <div className="space-y-3 animate-pulse">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-16 rounded-xl bg-zinc-200 dark:bg-zinc-900" />
                ))}
              </div>
            ) : visible.length === 0 ? (
              <div className="mt-reveal rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-800 py-16 text-center">
                <Sparkles className="h-10 w-10 mx-auto text-purple-400 mb-3" />
                <p className="font-semibold text-zinc-800 dark:text-zinc-100">
                  {q || spaceFilter !== "all" ? tr("مفيش مهام مطابقة", "No matching tasks") : tr("مفيش مهام هنا", "Nothing here")}
                </p>
                <p className="text-sm text-zinc-500 mt-1">
                  {mode === "assigned"
                    ? tr("أي مهمة تتسند ليك هتظهر هنا مترتبة حسب موعدها.", "Tasks assigned to you will show up here, sorted by due date.")
                    : tr("المهام اللي تعملها هتظهر هنا.", "Tasks you create will show up here.")}
                </p>
              </div>
            ) : (
              buckets
                .filter((b) => b.items.length > 0)
                .map((b) => (
                  <section key={b.id} data-bucket={b.id} className="mt-reveal rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111014] overflow-hidden scroll-mt-4">
                    <button
                      type="button"
                      onClick={() => setCollapsed((c) => ({ ...c, [b.id]: !c[b.id] }))}
                      className="w-full flex items-center justify-between gap-3 px-4 py-3 hover:bg-zinc-50 dark:hover:bg-white/[0.02] cursor-pointer"
                    >
                      <span className="flex items-center gap-2 text-sm font-bold text-zinc-900 dark:text-white">
                        <span className={b.tone}>{b.icon}</span>
                        {b.title}
                        <span className="text-xs font-semibold px-1.5 py-0.5 rounded-md bg-zinc-100 dark:bg-white/5 text-zinc-500 tabular-nums">{b.items.length}</span>
                      </span>
                      <ChevronDown className={`h-4 w-4 text-zinc-400 transition-transform ${collapsed[b.id] ? "" : "rotate-180"}`} />
                    </button>
                    {!collapsed[b.id] && (
                      <ul className="divide-y divide-zinc-100 dark:divide-zinc-800/80 border-t border-zinc-100 dark:border-zinc-800/80">
                        {b.items.map((t) => {
                          const sp = spaceById.get(idOf(t.spaceId));
                          const st = statusMeta(t.status, lang);
                          const pr = priorityMeta(t.priority, lang);
                          const others = (t.assignees || []).filter((a: any) => idOf(a) !== userId);
                          const overdue = b.id === "overdue";
                          return (
                            <li key={t._id}>
                              <button
                                type="button"
                                onClick={() => setQuickTaskId(t._id)}
                                className="group w-full flex items-center gap-3 px-4 py-3 text-start hover:bg-purple-500/[0.04] cursor-pointer"
                              >
                                <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${st.dot}`} title={st.label} />
                                <span className="flex-1 min-w-0">
                                  <span
                                    className={`block text-sm font-semibold truncate group-hover:text-purple-700 dark:group-hover:text-purple-300 ${
                                      t.status === "done" ? "text-zinc-400 line-through" : "text-zinc-900 dark:text-zinc-100"
                                    }`}
                                  >
                                    {t.title}
                                  </span>
                                  <span className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px]">
                                    {sp && (
                                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-zinc-300">
                                        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: sp.color || "#b57ede" }} />
                                        {sp.name}
                                      </span>
                                    )}
                                    <span className={`px-1.5 py-0.5 rounded-md border ${st.badge}`}>{st.label}</span>
                                    <span className={`px-1.5 py-0.5 rounded-md border ${pr.badge}`}>{pr.label}</span>
                                  </span>
                                </span>
                                {others.length > 0 && <AvatarStack users={others as any} max={3} size="xs" className="hidden sm:flex" />}
                                {t.dueDate && (
                                  <span className={`text-xs font-semibold shrink-0 tabular-nums ${overdue ? "text-red-600 dark:text-red-400" : "text-zinc-500 dark:text-zinc-400"}`}>
                                    {dueLabel(t)}
                                  </span>
                                )}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>
                ))
            )}
          </div>

          {/* Side column */}
          <aside className="space-y-4 lg:sticky lg:top-4">
            <div className="mt-reveal rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111014] p-4">
              <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-900 dark:text-white mb-3">
                <AtSign className="h-4 w-4 text-purple-500" />
                {tr("اتعملك منشن", "Mentions")}
              </h2>
              {mentions.length === 0 ? (
                <p className="text-sm text-zinc-400 flex items-center gap-2">
                  <Inbox className="h-4 w-4" />
                  {tr("مفيش منشن جديد", "No mentions yet")}
                </p>
              ) : (
                <ul className="space-y-1">
                  {mentions.map((n) => {
                    const taskTitle = (String(n.message || "").match(/"(.+)"/) || [])[1] || "";
                    return (
                      <li key={n._id}>
                        <button
                          type="button"
                          onClick={() => setQuickTaskId(String(n.entityId))}
                          className="w-full flex items-start gap-2.5 p-2 rounded-xl text-start hover:bg-zinc-50 dark:hover:bg-white/[0.03] cursor-pointer"
                        >
                          <UserAvatar name={n.senderId?.fullName} url={n.senderId?.avatarUrl} seed={n.senderId?._id} size="sm" />
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm text-zinc-700 dark:text-zinc-200 leading-snug">
                              <b className="font-semibold text-zinc-900 dark:text-white">{n.senderId?.fullName || tr("حد", "Someone")}</b>{" "}
                              {/comment/i.test(n.message || "") ? tr("ذكرك في تعليق على", "mentioned you on") : tr("ذكرك في وصف", "mentioned you in")}{" "}
                              {taskTitle && <span className="font-semibold">«{taskTitle}»</span>}
                            </span>
                            <span className="block text-[11px] text-zinc-400 mt-0.5">
                              {formatRelativeTime(n.createdAt, lang)}
                              {!n.isRead && <span className="ms-1.5 inline-block h-1.5 w-1.5 rounded-full bg-purple-500 align-middle" />}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="mt-reveal rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111014] p-4">
              <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-900 dark:text-white mb-3">
                <Layers className="h-4 w-4 text-purple-500" />
                {tr("المساحات", "Spaces")}
              </h2>
              {spaces.length === 0 ? (
                <p className="text-sm text-zinc-400">{tr("مفيش مساحات", "No spaces")}</p>
              ) : (
                <ul className="space-y-0.5">
                  {spaces.map((s) => {
                    const n = spaceCounts.get(s._id) || 0;
                    return (
                      <li key={s._id}>
                        <button
                          type="button"
                          onClick={() => onOpenSpace(s._id)}
                          className="w-full flex items-center gap-2.5 px-2 py-2 rounded-lg text-start hover:bg-zinc-50 dark:hover:bg-white/[0.03] cursor-pointer"
                        >
                          <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: s.color || "#b57ede" }} />
                          <span className="flex-1 min-w-0 text-sm text-zinc-700 dark:text-zinc-200 truncate">{s.name}</span>
                          {n > 0 && (
                            <span className="text-xs font-semibold px-1.5 py-0.5 rounded-md bg-purple-500/10 text-purple-700 dark:text-purple-300 tabular-nums" title={tr("مهامك المفتوحة هنا", "Your open tasks here")}>
                              {n}
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </aside>
        </div>
      </div>

      {quickTaskId && <TaskQuickView taskId={quickTaskId} workspaceName={workspaceName} onClose={() => setQuickTaskId(null)} />}
    </div>
  );
};
