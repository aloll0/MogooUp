/** Human labels + colours for task statuses and priorities (AR / EN). */

type Lang = "ar" | "en";

const STATUS_LABELS: Record<string, { ar: string; en: string; dot: string; badge: string }> = {
  "to-do": { ar: "قيد الانتظار", en: "To Do", dot: "bg-zinc-400", badge: "bg-zinc-500/15 text-zinc-600 dark:text-zinc-300 border-zinc-500/25" },
  todo: { ar: "قيد الانتظار", en: "To Do", dot: "bg-zinc-400", badge: "bg-zinc-500/15 text-zinc-600 dark:text-zinc-300 border-zinc-500/25" },
  "in-progress": { ar: "قيد التنفيذ", en: "In Progress", dot: "bg-blue-500", badge: "bg-blue-500/15 text-blue-600 dark:text-blue-300 border-blue-500/25" },
  review: { ar: "مراجعة", en: "Review", dot: "bg-amber-500", badge: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25" },
  done: { ar: "مكتملة", en: "Done", dot: "bg-emerald-500", badge: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/25" },
  delayed: { ar: "متأخرة", en: "Delayed", dot: "bg-orange-500", badge: "bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/25" },
  blocked: { ar: "معطّلة", en: "Blocked", dot: "bg-red-500", badge: "bg-red-500/15 text-red-600 dark:text-red-300 border-red-500/25" },
  cancelled: { ar: "ملغاة", en: "Cancelled", dot: "bg-zinc-500", badge: "bg-zinc-500/15 text-zinc-500 dark:text-zinc-400 border-zinc-500/25" },
  rejected: { ar: "مرفوضة", en: "Rejected", dot: "bg-red-600", badge: "bg-red-500/15 text-red-600 dark:text-red-300 border-red-500/25" },
  "revision-requested": { ar: "مطلوب تعديل", en: "Revision Requested", dot: "bg-purple-500", badge: "bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/25" },
};

const normalizeStatus = (status?: string | null) =>
  String(status || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-");

export const statusMeta = (status: string | undefined | null, lang: Lang) => {
  const key = normalizeStatus(status);
  const meta = STATUS_LABELS[key];
  if (meta) return { label: meta[lang], dot: meta.dot, badge: meta.badge };
  return {
    label: status || (lang === "ar" ? "غير محدد" : "Unknown"),
    dot: "bg-purple-400",
    badge: "bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/25",
  };
};

/**
 * A column's name as shown on screen. New spaces get English default columns
 * ("To Do", "In Progress", "Review", "Done"); in Arabic those show in Arabic.
 * Display only: the stored name is untouched (task status is derived from it).
 */
const DEFAULT_COLUMNS = new Set(["to-do", "todo", "in-progress", "review", "done"]);
export const columnLabel = (name: string | undefined | null, lang: Lang) => {
  const key = normalizeStatus(name);
  if (lang === "ar" && DEFAULT_COLUMNS.has(key)) return STATUS_LABELS[key].ar;
  return name || "";
};

export const PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export type Priority = (typeof PRIORITIES)[number];

const PRIORITY_META: Record<Priority, { ar: string; en: string; badge: string; active: string; dot: string }> = {
  low: {
    ar: "منخفضة",
    en: "Low",
    dot: "bg-emerald-500",
    badge: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25",
    active: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/50",
  },
  medium: {
    ar: "متوسطة",
    en: "Medium",
    dot: "bg-amber-500",
    badge: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25",
    active: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/50",
  },
  high: {
    ar: "عالية",
    en: "High",
    dot: "bg-orange-500",
    badge: "bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-500/25",
    active: "bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/50",
  },
  urgent: {
    ar: "عاجلة",
    en: "Urgent",
    dot: "bg-red-500",
    badge: "bg-red-500/10 text-red-600 dark:text-red-300 border-red-500/25",
    active: "bg-red-500/15 text-red-600 dark:text-red-300 border-red-500/50",
  },
};

export const priorityMeta = (priority: string | undefined | null, lang: Lang) => {
  const meta = PRIORITY_META[(priority as Priority) || "medium"] || PRIORITY_META.medium;
  return { label: meta[lang], badge: meta.badge, active: meta.active, dot: meta.dot };
};

export const ROLE_LABELS: Record<string, { ar: string; en: string }> = {
  owner: { ar: "المالك", en: "Owner" },
  admin: { ar: "مدير", en: "Admin" },
  manager: { ar: "مشرف", en: "Manager" },
  member: { ar: "عضو", en: "Member" },
  guest: { ar: "زائر", en: "Guest" },
};

export const roleLabel = (role: string | undefined | null, lang: Lang) => ROLE_LABELS[role || "member"]?.[lang] || role || "";

/** "منذ 5 دقائق" / "5 minutes ago" style relative time, falling back to a date. */
export const formatRelativeTime = (value: string | Date | undefined | null, lang: Lang) => {
  if (!value) return "";
  const date = new Date(value);
  const diffSec = Math.round((date.getTime() - Date.now()) / 1000);
  const abs = Math.abs(diffSec);
  const locale = lang === "ar" ? "ar-EG" : "en-US";
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  if (abs < 45) return lang === "ar" ? "الآن" : "just now";
  if (abs < 3600) return rtf.format(Math.round(diffSec / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), "hour");
  if (abs < 7 * 86400) return rtf.format(Math.round(diffSec / 86400), "day");
  return date.toLocaleDateString(locale, { day: "numeric", month: "short", year: date.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
};

export const formatDateTime = (value: string | Date | undefined | null, lang: Lang) => {
  if (!value) return "";
  return new Date(value).toLocaleString(lang === "ar" ? "ar-EG" : "en-US", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
};
