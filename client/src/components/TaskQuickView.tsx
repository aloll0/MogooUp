import React, { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import gsap from "gsap";
import {
  X,
  ArrowUpRight,
  Building2,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  Users,
  UserRound,
  Clock3,
  ListChecks,
  Paperclip,
  Activity,
  MessageSquare,
  AlertTriangle,
  Eye,
  Link2,
} from "lucide-react";
import { taskShareUrl, copyToClipboard } from "../utils/taskLink";
import { useToastStore } from "../stores/useToastStore";
import { taskflowService } from "../services/taskflowService";
import { RichTextContent } from "./editor/RichTextContent";
import { UserAvatar } from "./UserAvatar";
import { isRichTextEmpty } from "../utils/richText";
import { statusMeta, priorityMeta, formatRelativeTime, formatDateTime } from "../utils/taskLabels";

interface TaskQuickViewProps {
  taskId: string;
  /** Company name shown in the breadcrumb, if the caller already knows it */
  workspaceName?: string;
  onClose: () => void;
}

const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * Read-only side panel that previews a task without leaving the current page.
 * Slides in with GSAP; "Open in board" jumps to the task's real location.
 */
export const TaskQuickView: React.FC<TaskQuickViewProps> = ({ taskId, workspaceName, onClose }) => {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const lang = isAr ? "ar" : "en";
  const tr = (ar: string, en: string) => (isAr ? ar : en);
  const navigate = useNavigate();

  const overlayRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const closingRef = useRef(false);
  // In RTL the panel sits on the left (inline-end), so it slides in from the left
  const offX = isAr ? -105 : 105;

  const { data: task, isLoading, isError } = useQuery({
    queryKey: ["taskQuickView", taskId],
    queryFn: () => taskflowService.getTaskById(taskId),
    retry: false,
  });

  const wsId = task ? String((task as any).workspaceId?._id || task.workspaceId) : "";
  const spaceId = task ? String((task as any).spaceId?._id || task.spaceId) : "";

  const { data: spaces = [] } = useQuery({
    queryKey: ["spacesList", wsId],
    queryFn: () => taskflowService.getSpaces(wsId),
    enabled: !!wsId,
  });
  const { data: lists = [] } = useQuery({
    queryKey: ["listsList", spaceId],
    queryFn: () => taskflowService.getLists(spaceId),
    enabled: !!spaceId,
  });
  const { data: comments = [] } = useQuery({
    queryKey: ["comments", taskId],
    queryFn: () => taskflowService.getComments(taskId),
    enabled: !!task,
  });
  const { data: activities = [] } = useQuery({
    queryKey: ["activities", taskId],
    queryFn: () => taskflowService.getTaskActivities(taskId),
    enabled: !!task,
  });

  // ---------- GSAP: enter ----------
  useLayoutEffect(() => {
    const reduce = prefersReducedMotion();
    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ defaults: { ease: "power3.out" } });
      tl.fromTo(overlayRef.current, { autoAlpha: 0 }, { autoAlpha: 1, duration: reduce ? 0 : 0.3 }).fromTo(
        panelRef.current,
        { xPercent: offX, autoAlpha: 0.4, scale: 0.98 },
        { xPercent: 0, autoAlpha: 1, scale: 1, duration: reduce ? 0 : 0.55 },
        0
      );
    });
    closeBtnRef.current?.focus();
    return () => ctx.revert();
  }, []);

  // ---------- GSAP: content reveal once the task arrives ----------
  useLayoutEffect(() => {
    if (!task || !bodyRef.current || prefersReducedMotion()) return;
    const ctx = gsap.context(() => {
      gsap.from(".qv-item", { y: 18, autoAlpha: 0, duration: 0.5, stagger: 0.06, ease: "power2.out", delay: 0.12 });
      gsap.from(".qv-cover-img", { scale: 1.12, duration: 1.3, ease: "power2.out" });
      gsap.from(".qv-progress-fill", { scaleX: 0, transformOrigin: isAr ? "right center" : "left center", duration: 0.9, ease: "power3.out", delay: 0.35 });
    }, bodyRef);
    return () => ctx.revert();
  }, [task?._id]);

  // ---------- GSAP: exit ----------
  const close = () => {
    if (closingRef.current) return;
    closingRef.current = true;
    if (prefersReducedMotion()) {
      onClose();
      return;
    }
    gsap
      .timeline({ onComplete: onClose })
      .to(panelRef.current, { xPercent: offX, autoAlpha: 0.4, duration: 0.38, ease: "power3.in" })
      .to(overlayRef.current, { autoAlpha: 0, duration: 0.25 }, "<0.12");
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  const openInBoard = () => {
    if (!task) return;
    navigate(`/w/${wsId}/space/${spaceId}?task=${task._id}`);
  };

  const legacyCover = task?.attachments?.find((att) => att.url.startsWith("data:image/") || /\.(jpe?g|gif|png|webp)$/i.test(att.name));
  const coverUrl = !task ? "" : task.coverImage === undefined || task.coverImage === null ? legacyCover?.url || "" : task.coverImage;
  const spaceName = spaces.find((s: any) => s._id === spaceId)?.name;
  const listName = lists.find((l: any) => l._id === String(task?.listId))?.name;
  const st = statusMeta(task?.status, lang);
  const pr = priorityMeta(task?.priority, lang);
  const isOverdue = !!task?.dueDate && new Date(task.dueDate).getTime() < Date.now() && task?.status !== "done";
  const checklist = task?.checklist || [];
  const checklistDone = checklist.filter((c) => c.isCompleted).length;
  const checklistPct = checklist.length ? Math.round((checklistDone / checklist.length) * 100) : 0;
  const loggedHours = (task?.loggedTime || []).reduce((s: number, l: any) => s + (Number(l.hours) || 0), 0);
  const reporter: any = (task as any)?.reporterId && typeof (task as any).reporterId === "object" ? (task as any).reporterId : null;

  const timeline = useMemo(
    () =>
      [
        ...comments.map((c: any) => ({ ...c, kind: "comment" as const })),
        ...activities.map((a: any) => ({ ...a, kind: "activity" as const })),
      ]
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 6),
    [comments, activities]
  );

  const activityText = (a: any) => {
    if (a.action === "created") return tr("أنشأ المهمة", "created the task");
    if (a.action === "moved") return tr("نقل المهمة", "moved the task");
    if (a.action === "restored") return tr("استعاد المهمة", "restored the task");
    if (a.action === "deleted") return tr("حذف المهمة", "deleted the task");
    const keys = Object.keys(a.details?.changes || {});
    if (keys.includes("status")) {
      const ch = a.details.changes.status;
      return tr(`غيّر الحالة إلى «${statusMeta(ch?.new, "ar").label}»`, `set status to “${statusMeta(ch?.new, "en").label}”`);
    }
    if (keys.includes("description")) return tr("عدّل الوصف", "edited the description");
    if (keys.includes("assignees")) return tr("عدّل المسؤولين", "changed assignees");
    return tr("عدّل المهمة", "updated the task");
  };

  const Crumb = isAr ? ChevronLeft : ChevronRight;
  const sectionTitle = "flex items-center gap-2 text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-2";

  // Portal: pages animated with CSS transforms would otherwise trap this fixed overlay inside them
  return createPortal(
    <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-label={task?.title || tr("معاينة المهمة", "Task preview")}>
      <div ref={overlayRef} onClick={close} className="absolute inset-0 bg-black/60 backdrop-blur-[3px] invisible" />

      <div
        ref={panelRef}
        className="absolute inset-y-0 end-0 w-full sm:w-[560px] max-w-full bg-white dark:bg-[#0f0d14] border-s border-zinc-200 dark:border-[#2a1a40] shadow-[0_0_80px_rgba(0,0,0,0.6)] flex flex-col invisible"
      >
        {/* Top bar */}
        <div className="flex items-center justify-between gap-3 px-5 h-14 border-b border-zinc-200 dark:border-zinc-800 shrink-0">
          <span className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
            <Eye className="h-4 w-4 text-purple-500" />
            {tr("معاينة سريعة", "Quick view")}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!task}
              onClick={async () => {
                if (!task) return;
                const url = taskShareUrl(task._id);
                const ok = await copyToClipboard(url);
                useToastStore
                  .getState()
                  .addToast(ok ? tr("تم نسخ رابط المهمة", "Task link copied") : `${tr("انسخ الرابط يدويًا:", "Copy it manually:")} ${url}`, ok ? "success" : "warning");
              }}
              title={tr("نسخ رابط المهمة للمشاركة", "Copy a shareable link")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 disabled:opacity-40 text-xs font-semibold cursor-pointer"
            >
              <Link2 className="h-3.5 w-3.5" />
              {tr("نسخ الرابط", "Copy link")}
            </button>
            <button
              type="button"
              onClick={openInBoard}
              disabled={!task}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
            >
              {tr("فتح في لوحة المهام", "Open in board")}
              <ArrowUpRight className="h-3.5 w-3.5 rtl:-scale-x-100" />
            </button>
            <button
              ref={closeBtnRef}
              type="button"
              onClick={close}
              title={tr("إغلاق (Esc)", "Close (Esc)")}
              className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>

        <div ref={bodyRef} className="flex-1 overflow-y-auto">
          {isLoading ? (
            <div className="p-5 space-y-4 animate-pulse">
              <div className="h-36 rounded-xl bg-zinc-200 dark:bg-zinc-800/70" />
              <div className="h-7 w-3/4 rounded-lg bg-zinc-200 dark:bg-zinc-800/70" />
              <div className="flex gap-2">
                <div className="h-6 w-20 rounded-md bg-zinc-200 dark:bg-zinc-800/70" />
                <div className="h-6 w-16 rounded-md bg-zinc-200 dark:bg-zinc-800/70" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-16 rounded-xl bg-zinc-200 dark:bg-zinc-800/70" />
                ))}
              </div>
              <div className="h-32 rounded-xl bg-zinc-200 dark:bg-zinc-800/70" />
            </div>
          ) : isError || !task ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-10 gap-2">
              <AlertTriangle className="h-10 w-10 text-amber-500" />
              <p className="font-semibold text-zinc-800 dark:text-zinc-100">{tr("المهمة غير متاحة", "This task isn't available")}</p>
              <p className="text-sm text-zinc-500">{tr("ربما حُذفت أو نُقلت لمكان لا تملك صلاحية عليه.", "It may have been deleted or moved somewhere you can't access.")}</p>
            </div>
          ) : (
            <div className="pb-8">
              {coverUrl && (
                <div className="qv-item h-40 overflow-hidden">
                  <img src={coverUrl} alt="" className="qv-cover-img w-full h-full object-cover" />
                </div>
              )}

              <div className="px-5 pt-5 space-y-5">
                {/* Breadcrumb */}
                <div className="qv-item flex items-center flex-wrap gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                  <Building2 className="h-3.5 w-3.5" />
                  <span>{workspaceName || tr("الشركة", "Company")}</span>
                  {spaceName && (
                    <>
                      <Crumb className="h-3 w-3" />
                      <span>{spaceName}</span>
                    </>
                  )}
                  {listName && (
                    <>
                      <Crumb className="h-3 w-3" />
                      <span className="font-semibold text-zinc-700 dark:text-zinc-200">{listName}</span>
                    </>
                  )}
                </div>

                {/* Title + badges */}
                <div className="qv-item space-y-3">
                  <h2 className="text-2xl font-bold leading-snug text-zinc-900 dark:text-white">{task.title}</h2>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border ${st.badge}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
                      {st.label}
                    </span>
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border ${pr.badge}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${pr.dot}`} />
                      {pr.label}
                    </span>
                    {isOverdue && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/25">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {tr("متأخرة عن موعدها", "Overdue")}
                      </span>
                    )}
                    {(task.tags || []).map((tag) => (
                      <span key={tag} className="px-2 py-1 rounded-lg bg-purple-500/10 text-purple-700 dark:text-purple-300">
                        #{tag}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Key facts */}
                <div className="qv-item grid grid-cols-2 gap-2.5">
                  <div className="col-span-2 rounded-xl border border-zinc-200 dark:border-zinc-800 p-3">
                    <p className={sectionTitle}>
                      <Users className="h-3.5 w-3.5" />
                      {tr("المسؤولون", "Assignees")}
                    </p>
                    {(task.assignees || []).length === 0 ? (
                      <p className="text-sm text-zinc-400">{tr("غير مسندة لأحد", "Not assigned")}</p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {task.assignees.map((a) => (
                          <span key={a._id} className="inline-flex items-center gap-1.5 ps-1 pe-2.5 py-0.5 rounded-full bg-zinc-100 dark:bg-white/5">
                            <UserAvatar name={a.fullName} url={a.avatarUrl} seed={a._id} size="xs" />
                            <span className="text-xs font-medium text-zinc-800 dark:text-zinc-200">{a.fullName}</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  {[
                    {
                      icon: <CalendarDays className="h-3.5 w-3.5" />,
                      label: tr("النهاية (التسليم)", "Due"),
                      value: task.dueDate ? formatDateTime(task.dueDate, lang) : "—",
                      danger: isOverdue,
                    },
                    { icon: <CalendarDays className="h-3.5 w-3.5" />, label: tr("البداية", "Starts"), value: task.startDate ? formatDateTime(task.startDate, lang) : "—" },
                    { icon: <UserRound className="h-3.5 w-3.5" />, label: tr("أنشأها", "Created by"), value: reporter?.fullName || "—" },
                    {
                      icon: <Clock3 className="h-3.5 w-3.5" />,
                      label: tr("آخر تحديث", "Last update"),
                      value: formatRelativeTime((task as any).updatedAt, lang) || "—",
                    },
                  ].map((f) => (
                    <div key={f.label} className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3">
                      <p className={sectionTitle}>
                        {f.icon}
                        {f.label}
                      </p>
                      <p className={`text-sm font-semibold ${f.danger ? "text-red-600 dark:text-red-400" : "text-zinc-800 dark:text-zinc-100"}`}>{f.value}</p>
                    </div>
                  ))}
                </div>

                {/* Description */}
                <div className="qv-item">
                  <p className={sectionTitle}>{tr("الوصف", "Description")}</p>
                  {isRichTextEmpty(task.description) ? (
                    <p className="text-sm text-zinc-400 italic">{tr("لا يوجد وصف", "No description")}</p>
                  ) : (
                    <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 max-h-72 overflow-y-auto">
                      <RichTextContent value={task.description} className="text-sm" />
                    </div>
                  )}
                </div>

                {/* Checklist */}
                {checklist.length > 0 && (
                  <div className="qv-item">
                    <div className="flex items-center justify-between">
                      <p className={sectionTitle}>
                        <ListChecks className="h-3.5 w-3.5" />
                        {tr("المهام الفرعية", "Subtasks")}
                      </p>
                      <span className="text-xs font-semibold text-zinc-500 tabular-nums">
                        {checklistDone}/{checklist.length}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden mb-2">
                      <div className="qv-progress-fill h-full rounded-full bg-emerald-500" style={{ width: `${checklistPct}%` }} />
                    </div>
                    <ul className="space-y-1">
                      {checklist.slice(0, 6).map((c, i) => (
                        <li key={c._id || i} className={`text-sm flex items-center gap-2 ${c.isCompleted ? "text-zinc-400 line-through" : "text-zinc-700 dark:text-zinc-200"}`}>
                          <span className={`h-3.5 w-3.5 rounded border shrink-0 ${c.isCompleted ? "bg-emerald-500 border-emerald-500" : "border-zinc-300 dark:border-zinc-600"}`} />
                          {c.title}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Attachments */}
                {(task.attachments || []).length > 0 && (
                  <div className="qv-item">
                    <p className={sectionTitle}>
                      <Paperclip className="h-3.5 w-3.5" />
                      {tr("المرفقات", "Attachments")} ({task.attachments.length})
                    </p>
                    <div className="grid grid-cols-4 gap-2">
                      {task.attachments.slice(0, 8).map((att, i) => (
                        <img key={att.publicId || i} src={att.url} alt={att.name} className="aspect-square w-full object-cover rounded-lg border border-zinc-200 dark:border-zinc-800" />
                      ))}
                    </div>
                  </div>
                )}

                {loggedHours > 0 && (
                  <div className="qv-item text-sm text-zinc-600 dark:text-zinc-300">
                    <Clock3 className="inline h-4 w-4 me-1.5 text-zinc-400" />
                    {tr(`الوقت المسجّل: ${loggedHours.toFixed(1)} ساعة`, `Logged time: ${loggedHours.toFixed(1)}h`)}
                    {task.timeEstimate ? tr(` من ${task.timeEstimate} مقدّرة`, ` of ${task.timeEstimate}h estimated`) : ""}
                  </div>
                )}

                {/* Latest activity */}
                <div className="qv-item">
                  <p className={sectionTitle}>
                    <Activity className="h-3.5 w-3.5" />
                    {tr("آخر النشاط", "Latest activity")}
                  </p>
                  {timeline.length === 0 ? (
                    <p className="text-sm text-zinc-400">{tr("لا يوجد نشاط بعد", "No activity yet")}</p>
                  ) : (
                    <ol className="relative border-s border-zinc-200 dark:border-zinc-800 ms-2 space-y-3">
                      {timeline.map((item: any) => (
                        <li key={`${item.kind}-${item._id}`} className="ps-4 relative">
                          <span className="absolute -start-[7px] top-1.5 h-3 w-3 rounded-full bg-white dark:bg-[#0f0d14] border-2 border-purple-500" />
                          <div className="text-sm text-zinc-600 dark:text-zinc-300">
                            <b className="font-semibold text-zinc-900 dark:text-white">{item.userId?.fullName || tr("مستخدم", "User")}</b>{" "}
                            {item.kind === "comment" ? (
                              <span className="inline-flex items-center gap-1">
                                <MessageSquare className="h-3.5 w-3.5 text-zinc-400" />
                                {tr("علّق:", "commented:")}
                              </span>
                            ) : (
                              activityText(item)
                            )}
                          </div>
                          {item.kind === "comment" && (
                            <div className="mt-1 rounded-lg bg-zinc-50 dark:bg-white/[0.03] border border-zinc-200 dark:border-zinc-800 px-3 py-2 max-h-28 overflow-hidden">
                              <RichTextContent value={item.content} className="text-sm" />
                            </div>
                          )}
                          <p className="text-[11px] text-zinc-400 mt-0.5" title={formatDateTime(item.createdAt, lang)}>
                            {formatRelativeTime(item.createdAt, lang)}
                          </p>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
