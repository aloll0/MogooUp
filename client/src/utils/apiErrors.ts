/**
 * The server answers errors in English. When the site is in Arabic, swap that English
 * message for an Arabic one before any screen shows it (toasts read error.response.data).
 */
import type { AxiosError } from "axios";

const hasArabic = (s: string) => /[؀-ۿ]/.test(s);
const isArabicUi = () =>
  (typeof localStorage !== "undefined" && localStorage.getItem("taskflow_language") === "ar") ||
  (typeof document !== "undefined" && (document.documentElement.lang || "").startsWith("ar"));

// Exact messages worth a specific sentence
const EXACT: Record<string, string> = {
  "Invalid email or password": "الإيميل أو كلمة المرور غلط.",
  "Current password is incorrect": "كلمة المرور الحالية غلط.",
  "Your account is pending admin approval.": "حسابك لسا ينتظر موافقة الإدارة.",
  "Email is already registered": "هالإيميل مسجّل من قبل.",
  "No user registered with this email": "ما فيه حساب مسجّل بهالإيميل.",
  "Reset token is invalid or has expired": "رابط تغيير كلمة المرور انتهى أو غير صالح، اطلب رابط جديد.",
  "This user is already a member of this workspace": "هالشخص عضو في الشركة من قبل.",
  "A workspace with this URL slug already exists": "فيه شركة بنفس الرابط، اختر رابط ثاني.",
  "The workspace owner cannot be removed from the workspace": "ما تقدر تشيل مالك الشركة منها.",
  "Cannot modify the workspace owner's role or permissions": "ما تقدر تغيّر دور مالك الشركة أو صلاحياته.",
  "Cannot delete your own admin account": "ما تقدر تحذف حسابك أنت.",
  "Cannot revoke your own super admin rights": "ما تقدر تشيل صلاحية المشرف العام عن نفسك.",
  "Your access to this company is suspended. Contact its administrator.": "وصولك لهالشركة موقوف، كلّم مدير الشركة.",
  "This task does not exist or was deleted": "هالمهمة مو موجودة أو انحذفت.",
  "This task's company no longer exists": "شركة هالمهمة ما عادت موجودة.",
  "The person who asked no longer has an account": "صاحب الطلب ما عاد عنده حساب.",
  "Invalid role": "الدور غير صحيح.",
  "This person is not a member of this workspace": "هالشخص مو عضو في الشركة.",
  "You are not a member of this workspace": "أنت مو عضو في هالشركة.",
};

// What a "<thing> not found" refers to; feminine ones take "انحذفت"
const FEMININE = new Set(["المهمة", "المساحة", "الشركة"]);
const THINGS: Array<[RegExp, string]> = [
  [/^task/i, "المهمة"],
  [/^(list|column)/i, "العمود"],
  [/^(associated )?space/i, "المساحة"],
  [/^workspace/i, "الشركة"],
  [/^(user|employee)/i, "المستخدم"],
  [/^(member|membership)/i, "العضو"],
  [/^goal/i, "الهدف"],
  [/^folder/i, "المجلد"],
  [/^client profile/i, "ملف العميل"],
  [/^notification/i, "الإشعار"],
  [/^access request/i, "طلب الوصول"],
  [/^comment/i, "التعليق"],
];

const RULES: Array<[RegExp, string]> = [
  [/token|session|signature|unauthori[sz]ed access/i, "انتهت جلستك، سجّل دخولك من جديد."],
  [/permission|privilege|not authori[sz]ed|not allowed|only (the |workspace |system |company)|access denied|do not have access|don't have access|not a member|must be an active member/i, "ما عندك صلاحية تسوي هالشي."],
  [/already (exists|registered|a member)|duplicate/i, "هذا موجود من قبل."],
  [/could not be updated|update failed/i, "ما قدرنا نحفظ التعديل، جرّب مرة ثانية."],
  [/endpoint does not exist/i, "الطلب غير معروف."],
  [/validation failed|invalid|is required|must be|at least|less than|characters/i, "فيه بيانات ناقصة أو غير صحيحة، راجعها وجرّب مرة ثانية."],
];

const BY_STATUS = (status?: number): string => {
  if (!status) return "ما قدرنا نوصل للسيرفر، تأكد من الإنترنت وجرّب مرة ثانية.";
  if (status === 400 || status === 422) return "فيه بيانات ناقصة أو غير صحيحة، راجعها وجرّب مرة ثانية.";
  if (status === 401) return "انتهت جلستك، سجّل دخولك من جديد.";
  if (status === 403) return "ما عندك صلاحية تسوي هالشي.";
  if (status === 404) return "ما لقيناه، يمكن انحذف.";
  if (status === 409) return "هذا موجود من قبل.";
  if (status === 413) return "الملف كبير مرة.";
  if (status === 429) return "طلبات كثيرة، استنى شوي وجرّب.";
  return "صار خطأ في السيرفر، جرّب بعد شوي.";
};

/** In Arabic mode, an English message (e.g. a browser error) becomes the given Arabic text. */
export const inUiLanguage = (message: string, arabicFallback: string): string =>
  isArabicUi() && !hasArabic(message || "") ? arabicFallback : message;

/** Arabic text for an English server message (or for the status, when nothing matches). */
export const arabicErrorMessage = (message: string | undefined, status?: number): string => {
  const msg = (message || "").trim();
  if (msg && EXACT[msg]) return EXACT[msg];
  const notFound = msg.match(/^(.+?) (not found|does not exist)/i);
  if (notFound) {
    const thing = THINGS.find(([re]) => re.test(notFound[1]))?.[1];
    if (thing) return `ما لقينا ${thing}، يمكن ${FEMININE.has(thing) ? "انحذفت" : "انحذف"}.`;
  }
  for (const [re, ar] of RULES) if (re.test(msg)) return ar;
  return BY_STATUS(status);
};

/** In Arabic mode, rewrite an API error's English message in place, so every screen shows Arabic. */
export const localizeApiError = (error: AxiosError): void => {
  if (!isArabicUi()) return;
  const data = error.response?.data as { message?: unknown; error?: { message?: unknown } } | undefined;
  const serverMsg =
    (typeof data?.error?.message === "string" && data.error.message) ||
    (typeof data?.message === "string" && data.message) ||
    "";
  if (serverMsg && hasArabic(serverMsg)) return;
  const ar = arabicErrorMessage(serverMsg, error.response?.status);
  if (data && typeof data === "object") {
    if (data.error && typeof data.error === "object") data.error.message = ar;
    if (typeof data.message === "string" || !data.error) data.message = ar;
  }
  error.message = ar;
};
