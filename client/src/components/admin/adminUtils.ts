/** Shared constants and helpers for the admin console (no React components here). */

export const DEFAULT_AVATAR = "https://api.dicebear.com/7.x/bottts/svg";

export type Meta = { ar: string; en: string; cls: string };

const NEUTRAL_CLS = "bg-zinc-500/10 text-zinc-600 dark:text-zinc-300 ring-zinc-500/25";

export const STATUS_META: Record<string, Meta> = {
  "to-do": { ar: "قيد الانتظار", en: "To Do", cls: "bg-sky-500/10 text-sky-700 dark:text-sky-300 ring-sky-500/25" },
  "in-progress": { ar: "قيد التنفيذ", en: "In Progress", cls: "bg-amber-500/10 text-amber-700 dark:text-amber-300 ring-amber-500/25" },
  review: { ar: "قيد المراجعة", en: "In Review", cls: "bg-purple-500/10 text-purple-700 dark:text-purple-300 ring-purple-500/25" },
  done: { ar: "مكتملة", en: "Done", cls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 ring-emerald-500/25" },
  blocked: { ar: "معطّلة", en: "Blocked", cls: "bg-red-500/10 text-red-700 dark:text-red-300 ring-red-500/25" },
  delayed: { ar: "متأخرة", en: "Delayed", cls: "bg-orange-500/10 text-orange-700 dark:text-orange-300 ring-orange-500/25" },
  cancelled: { ar: "ملغاة", en: "Cancelled", cls: NEUTRAL_CLS },
  rejected: { ar: "مرفوضة", en: "Rejected", cls: "bg-red-500/10 text-red-700 dark:text-red-300 ring-red-500/25" },
  "revision-requested": { ar: "مطلوب تعديل", en: "Revision Requested", cls: "bg-pink-500/10 text-pink-700 dark:text-pink-300 ring-pink-500/25" },
};

const STATUS_ALIASES: Record<string, string> = {
  todo: "to-do",
  "to_do": "to-do",
  "in_progress": "in-progress",
  inprogress: "in-progress",
  "in-review": "review",
  completed: "done",
  complete: "done",
};

const humanize = (raw: string) =>
  raw
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());

export const getStatusMeta = (status?: string): Meta => {
  const key = (status || "to-do").toLowerCase().trim().replace(/\s+/g, "-");
  const normalized = STATUS_ALIASES[key] || key;
  return STATUS_META[normalized] || { ar: humanize(status || ""), en: humanize(status || ""), cls: NEUTRAL_CLS };
};

export const PRIORITY_META: Record<string, Meta> = {
  urgent: { ar: "عاجلة", en: "Urgent", cls: "bg-red-500/10 text-red-700 dark:text-red-300 ring-red-500/25" },
  high: { ar: "عالية", en: "High", cls: "bg-orange-500/10 text-orange-700 dark:text-orange-300 ring-orange-500/25" },
  medium: { ar: "متوسطة", en: "Medium", cls: "bg-sky-500/10 text-sky-700 dark:text-sky-300 ring-sky-500/25" },
  low: { ar: "منخفضة", en: "Low", cls: NEUTRAL_CLS },
};

export const getPriorityMeta = (priority?: string): Meta =>
  PRIORITY_META[(priority || "medium").toLowerCase()] || { ar: humanize(priority || ""), en: humanize(priority || ""), cls: NEUTRAL_CLS };

export const ACTION_META: Record<string, Meta & { verbAr: string; verbEn: string }> = {
  created: { ar: "إنشاء", en: "Created", verbAr: "أنشأ", verbEn: "created", cls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 ring-emerald-500/25" },
  updated: { ar: "تعديل", en: "Updated", verbAr: "عدّل", verbEn: "updated", cls: "bg-sky-500/10 text-sky-700 dark:text-sky-300 ring-sky-500/25" },
  moved: { ar: "نقل", en: "Moved", verbAr: "نقل", verbEn: "moved", cls: "bg-amber-500/10 text-amber-700 dark:text-amber-300 ring-amber-500/25" },
  deleted: { ar: "حذف", en: "Deleted", verbAr: "حذف", verbEn: "deleted", cls: "bg-red-500/10 text-red-700 dark:text-red-300 ring-red-500/25" },
  restored: { ar: "استعادة", en: "Restored", verbAr: "استعاد", verbEn: "restored", cls: "bg-purple-500/10 text-purple-700 dark:text-purple-300 ring-purple-500/25" },
};

export const getActionMeta = (action?: string) =>
  ACTION_META[(action || "").toLowerCase()] || {
    ar: action || "عملية",
    en: humanize(action || "Action"),
    verbAr: "نفّذ عملية على",
    verbEn: "acted on",
    cls: NEUTRAL_CLS,
  };

export const ENTITY_LABEL: Record<string, { ar: string; en: string }> = {
  task: { ar: "المهمة", en: "task" },
  workspace: { ar: "مساحة العمل", en: "workspace" },
  space: { ar: "القسم", en: "space" },
  list: { ar: "القائمة", en: "list" },
  folder: { ar: "المجلد", en: "folder" },
};

export const FIELD_LABEL: Record<string, { ar: string; en: string }> = {
  title: { ar: "العنوان", en: "Title" },
  description: { ar: "الوصف", en: "Description" },
  status: { ar: "الحالة", en: "Status" },
  priority: { ar: "الأولوية", en: "Priority" },
  dueDate: { ar: "تاريخ التسليم", en: "Due date" },
  startDate: { ar: "تاريخ البدء", en: "Start date" },
  assignees: { ar: "المسؤولون", en: "Assignees" },
  projectName: { ar: "المشروع", en: "Project" },
  notes: { ar: "الملاحظات", en: "Notes" },
  timeEstimate: { ar: "الوقت المقدّر", en: "Time estimate" },
  checklist: { ar: "المهام الفرعية", en: "Checklist" },
  tags: { ar: "الوسوم", en: "Tags" },
  attachments: { ar: "المرفقات", en: "Attachments" },
  listId: { ar: "العمود", en: "Column" },
  spaceId: { ar: "القسم", en: "Space" },
  workspaceId: { ar: "مساحة العمل", en: "Workspace" },
  loggedTime: { ar: "الوقت المسجّل", en: "Logged time" },
  coverImage: { ar: "صورة الغلاف", en: "Cover image" },
  needsRevision: { ar: "طلب تعديل", en: "Revision requested" },
  parentTaskId: { ar: "المهمة الأم", en: "Parent task" },
  clientProjectId: { ar: "مشروع العميل", en: "Client project" },
  delayReason: { ar: "سبب التأخير", en: "Delay reason" },
  cancellationReason: { ar: "سبب الإلغاء", en: "Cancellation reason" },
  blockedReason: { ar: "سبب التعطيل", en: "Blocked reason" },
  rejectedReason: { ar: "سبب الرفض", en: "Rejection reason" },
};

export const fieldLabel = (key: string, isAr: boolean) => {
  const m = FIELD_LABEL[key];
  return m ? (isAr ? m.ar : m.en) : key;
};

const locale = (isAr: boolean) => (isAr ? "ar-EG-u-nu-latn" : "en-US");

export const formatDate = (dateVal: string | Date | undefined | null, isAr: boolean): string => {
  if (!dateVal) return "—";
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleDateString(locale(isAr), { year: "numeric", month: "short", day: "numeric" });
};

export const formatDateTime = (dateVal: string | Date | undefined | null, isAr: boolean): string => {
  if (!dateVal) return "—";
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString(locale(isAr), { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
};

export const formatTime = (dateVal: string | Date | undefined | null, isAr: boolean): string => {
  if (!dateVal) return "";
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleTimeString(locale(isAr), { hour: "2-digit", minute: "2-digit" });
};

export const formatRelative = (dateVal: string | Date | undefined | null, isAr: boolean): string => {
  if (!dateVal) return "—";
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return "—";
  const diffSec = Math.round((d.getTime() - Date.now()) / 1000);
  const abs = Math.abs(diffSec);
  const rtf = new Intl.RelativeTimeFormat(locale(isAr), { numeric: "auto" });
  if (abs < 60) return rtf.format(diffSec, "second");
  if (abs < 3600) return rtf.format(Math.round(diffSec / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), "hour");
  if (abs < 86400 * 7) return rtf.format(Math.round(diffSec / 86400), "day");
  return formatDate(d, isAr);
};

/** Label for a day bucket used to group feeds ("Today", "Yesterday", or a full date). */
export const dayBucketLabel = (dateVal: string | Date, isAr: boolean): string => {
  const d = new Date(dateVal);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const that = new Date(d);
  that.setHours(0, 0, 0, 0);
  const diffDays = Math.round((today.getTime() - that.getTime()) / 86400000);
  if (diffDays === 0) return isAr ? "اليوم" : "Today";
  if (diffDays === 1) return isAr ? "أمس" : "Yesterday";
  return d.toLocaleDateString(locale(isAr), { weekday: "long", year: "numeric", month: "long", day: "numeric" });
};

export const isOverdue = (dueDate?: string | Date | null, status?: string) => {
  if (!dueDate) return false;
  if ((status || "").toLowerCase() === "done") return false;
  const d = new Date(dueDate);
  return !isNaN(d.getTime()) && d.getTime() < Date.now();
};

/** Route that opens a task inside its board (Dashboard resolves the space when it is missing). */
export const taskPath = (workspaceId: any, taskId: any, spaceId?: any): string => {
  const ws = workspaceId?._id || workspaceId;
  const sp = spaceId?._id || spaceId;
  const id = taskId?._id || taskId;
  return sp ? `/w/${ws}/space/${sp}?task=${id}` : `/w/${ws}?task=${id}`;
};

export const errMsg = (err: any, fallback: string) => err?.response?.data?.error?.message || fallback;

/** Consistent button styles. */
export const btn = {
  primary:
    "inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed",
  secondary:
    "inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed",
  success:
    "inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed",
  danger:
    "inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-600 hover:text-white hover:border-red-600 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed",
  dangerIcon:
    "inline-flex items-center justify-center h-9 w-9 rounded-xl border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-600 hover:text-white hover:border-red-600 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed",
  ghost:
    "inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-sm font-semibold transition-colors cursor-pointer",
};

export const selectCls =
  "h-10 px-3 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-sm text-zinc-800 dark:text-zinc-100 focus:outline-hidden focus:ring-2 focus:ring-purple-500/25 focus:border-purple-500 cursor-pointer";
