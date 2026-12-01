import React, { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  Briefcase,
  Mail,
  Phone,
  CalendarDays,
  PenLine,
  Check,
  X,
  Loader2,
  ListTodo,
  CheckCircle2,
  Clock3,
  AlertTriangle,
  Sparkles,
  ArrowRight,
  ArrowLeft,
  UserRound,
  Plus,
  Camera,
  Trash2,
  KeyRound,
  Eye,
  EyeOff,
  ShieldCheck,
} from "lucide-react";
import { taskflowService } from "../services/taskflowService";
import { useAuth } from "../contexts/AuthContext";
import { useToastStore } from "../stores/useToastStore";
import { UserAvatar, hasRealAvatar } from "./UserAvatar";
import { readImageAsDataUrl } from "../utils/richText";
import { statusMeta, priorityMeta, roleLabel } from "../utils/taskLabels";

const COUNTRY_CODES = [
  { code: "+966", flag: "🇸🇦", ar: "السعودية", en: "Saudi Arabia" },
  { code: "+20", flag: "🇪🇬", ar: "مصر", en: "Egypt" },
  { code: "+971", flag: "🇦🇪", ar: "الإمارات", en: "UAE" },
  { code: "+974", flag: "🇶🇦", ar: "قطر", en: "Qatar" },
  { code: "+965", flag: "🇰🇼", ar: "الكويت", en: "Kuwait" },
  { code: "+968", flag: "🇴🇲", ar: "عُمان", en: "Oman" },
  { code: "+973", flag: "🇧🇭", ar: "البحرين", en: "Bahrain" },
  { code: "+962", flag: "🇯🇴", ar: "الأردن", en: "Jordan" },
  { code: "+970", flag: "🇵🇸", ar: "فلسطين", en: "Palestine" },
  { code: "+961", flag: "🇱🇧", ar: "لبنان", en: "Lebanon" },
  { code: "+963", flag: "🇸🇾", ar: "سوريا", en: "Syria" },
  { code: "+964", flag: "🇮🇶", ar: "العراق", en: "Iraq" },
  { code: "+967", flag: "🇾🇪", ar: "اليمن", en: "Yemen" },
  { code: "+212", flag: "🇲🇦", ar: "المغرب", en: "Morocco" },
  { code: "+213", flag: "🇩🇿", ar: "الجزائر", en: "Algeria" },
  { code: "+216", flag: "🇹🇳", ar: "تونس", en: "Tunisia" },
  { code: "+218", flag: "🇱🇾", ar: "ليبيا", en: "Libya" },
  { code: "+249", flag: "🇸🇩", ar: "السودان", en: "Sudan" },
  { code: "+1", flag: "🇺🇸", ar: "أمريكا / كندا", en: "USA / Canada" },
  { code: "+44", flag: "🇬🇧", ar: "بريطانيا", en: "UK" },
  { code: "+90", flag: "🇹🇷", ar: "تركيا", en: "Turkey" },
];

/** "+966 5xxxxxxx" → { code: "+966", local: "5xxxxxxx" } (longest dial code wins) */
const splitPhone = (phone?: string) => {
  const value = (phone || "").trim();
  const match = [...COUNTRY_CODES].sort((a, b) => b.code.length - a.code.length).find((c) => value.startsWith(c.code));
  if (match) return { code: match.code, local: value.slice(match.code.length).trim() };
  return { code: "+20", local: value.replace(/^\+/, "") };
};

const PASSWORD_RULES = [
  { test: (v: string) => v.length >= 8, ar: "8 أحرف على الأقل", en: "At least 8 characters" },
  { test: (v: string) => /[a-z]/.test(v), ar: "حرف إنجليزي صغير", en: "A lowercase letter" },
  { test: (v: string) => /[A-Z]/.test(v), ar: "حرف إنجليزي كبير", en: "An uppercase letter" },
  { test: (v: string) => /[0-9]/.test(v), ar: "رقم واحد على الأقل", en: "A number" },
];

interface ProfilePageProps {
  workspaceId: string;
  userId: string;
  currentUserRole: string;
  onOpenTask: (task: { _id: string; spaceId: string }) => void;
  onBack?: () => void;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({ workspaceId, userId, currentUserRole, onOpenTask, onBack }) => {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const lang = isAr ? "ar" : "en";
  const tr = (ar: string, en: string) => (isAr ? ar : en);
  const { user, setUser, logout } = useAuth();
  const queryClient = useQueryClient();

  const isSelf = user?.id === userId;
  const canSetPosition = isSelf || ["owner", "admin"].includes(currentUserRole) || !!user?.isSystemAdmin;

  const { data: profile, isLoading, isError, error } = useQuery({
    queryKey: ["memberProfile", workspaceId, userId],
    queryFn: () => taskflowService.getMemberProfile(workspaceId, userId),
    enabled: !!workspaceId && !!userId,
    staleTime: 30 * 1000,
  });

  const [isEditing, setIsEditing] = useState(false);
  const [form, setForm] = useState({ fullName: "", jobTitle: "", phoneNumber: "", bio: "", skills: [] as string[] });
  const [skillInput, setSkillInput] = useState("");
  const [isEditingPosition, setIsEditingPosition] = useState(false);
  const [positionDraft, setPositionDraft] = useState("");
  const [taskFilter, setTaskFilter] = useState<"open" | "all">("open");
  const [phoneCode, setPhoneCode] = useState("+20");
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [isPasswordOpen, setIsPasswordOpen] = useState(false);
  const [passwords, setPasswords] = useState({ current: "", next: "", confirm: "" });
  const [showPasswords, setShowPasswords] = useState(false);

  useEffect(() => {
    setIsEditing(false);
    setIsEditingPosition(false);
  }, [userId]);

  const startEditing = () => {
    if (!profile) return;
    const phone = splitPhone(profile.user.phoneNumber);
    setPhoneCode(phone.code);
    setForm({
      fullName: profile.user.fullName || "",
      jobTitle: profile.user.jobTitle || "",
      phoneNumber: phone.local,
      bio: profile.user.bio || "",
      skills: profile.user.skills || [],
    });
    setSkillInput("");
    setIsEditing(true);
  };

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["memberProfile", workspaceId, userId] });
    queryClient.invalidateQueries({ queryKey: ["members", workspaceId] });
  };

  const saveProfileMutation = useMutation({
    mutationFn: () =>
      taskflowService.updateProfile({
        fullName: form.fullName.trim(),
        phoneNumber: form.phoneNumber.trim() ? `${phoneCode} ${form.phoneNumber.trim()}` : "",
        avatarUrl: user?.avatarUrl || "",
        jobTitle: form.jobTitle.trim(),
        bio: form.bio,
        skills: form.skills,
      }),
    onSuccess: (updated) => {
      if (updated) setUser((prev) => (prev ? { ...prev, ...updated, id: prev.id } : prev));
      setIsEditing(false);
      refresh();
      useToastStore.getState().addToast(tr("تم حفظ ملفك الشخصي", "Profile saved"), "success");
    },
    onError: (err: any) => {
      useToastStore.getState().addToast(err?.response?.data?.error?.message || tr("تعذّر حفظ الملف الشخصي", "Couldn't save profile"), "error");
    },
  });

  /** Photo changes save immediately; the other profile fields are sent unchanged */
  const avatarMutation = useMutation({
    mutationFn: (avatarUrl: string) =>
      taskflowService.updateProfile({
        fullName: profile?.user.fullName || user?.fullName || "",
        phoneNumber: profile?.user.phoneNumber || "",
        avatarUrl,
      }),
    onSuccess: (updated) => {
      if (updated) setUser((prev) => (prev ? { ...prev, ...updated, id: prev.id } : prev));
      refresh();
      useToastStore.getState().addToast(tr("تم تحديث الصورة الشخصية", "Profile photo updated"), "success");
    },
    onError: (err: any) => {
      useToastStore.getState().addToast(err?.response?.data?.error?.message || tr("تعذّر تحديث الصورة", "Couldn't update the photo"), "error");
    },
  });

  const handleAvatarFile = async (file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      useToastStore.getState().addToast(tr("اختر ملف صورة", "Please choose an image file"), "warning");
      return;
    }
    try {
      const dataUrl = await readImageAsDataUrl(file, 400, 0.85);
      avatarMutation.mutate(dataUrl);
    } catch {
      useToastStore.getState().addToast(tr("تعذّر قراءة الصورة", "Couldn't read the image"), "error");
    }
  };

  const passwordRulesOk = PASSWORD_RULES.every((r) => r.test(passwords.next));
  const passwordsMatch = passwords.next.length > 0 && passwords.next === passwords.confirm;

  const passwordMutation = useMutation({
    mutationFn: () => taskflowService.changePassword({ currentPassword: passwords.current, newPassword: passwords.next }),
    onSuccess: () => {
      useToastStore
        .getState()
        .addToast(tr("تم تغيير كلمة المرور. سجّل الدخول بكلمة المرور الجديدة.", "Password changed. Please sign in with your new password."), "success");
      setPasswords({ current: "", next: "", confirm: "" });
      setIsPasswordOpen(false);
      // The server invalidates every session on password change, so sign out now rather than mid-task later
      setTimeout(() => logout(), 1500);
    },
    onError: (err: any) => {
      useToastStore.getState().addToast(err?.response?.data?.error?.message || tr("تعذّر تغيير كلمة المرور", "Couldn't change the password"), "error");
    },
  });

  const savePositionMutation = useMutation({
    mutationFn: (jobTitle: string) => taskflowService.updateMemberJobTitle(workspaceId, userId, jobTitle),
    onSuccess: () => {
      setIsEditingPosition(false);
      refresh();
      useToastStore.getState().addToast(tr("تم تحديث المسمى الوظيفي", "Position updated"), "success");
    },
    onError: (err: any) => {
      useToastStore.getState().addToast(err?.response?.data?.error?.message || tr("تعذّر تحديث المسمى", "Couldn't update position"), "error");
    },
  });

  const addSkill = () => {
    const parts = skillInput
      .split(/[,،]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    setForm((f) => ({ ...f, skills: Array.from(new Set([...f.skills, ...parts])).slice(0, 30) }));
    setSkillInput("");
  };

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center p-10">
        <Loader2 className="h-8 w-8 animate-spin text-purple-500" />
      </div>
    );
  }

  if (isError || !profile) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-10 text-center gap-3">
        <UserRound className="h-12 w-12 text-zinc-300 dark:text-zinc-700" />
        <p className="text-zinc-600 dark:text-zinc-300 font-semibold">{tr("تعذّر عرض هذا الملف الشخصي", "This profile can't be shown")}</p>
        <p className="text-sm text-zinc-500">{(error as any)?.response?.data?.error?.message || ""}</p>
        {onBack && (
          <button onClick={onBack} className="mt-2 px-4 py-2 rounded-xl bg-purple-600 text-white text-sm font-semibold cursor-pointer">
            {tr("رجوع", "Go back")}
          </button>
        )}
      </div>
    );
  }

  const { user: person, membership, stats, recentTasks } = profile;
  const tasksToShow = recentTasks.filter((t) => (taskFilter === "open" ? t.status !== "done" : true));
  const BackIcon = isAr ? ArrowRight : ArrowLeft;

  const statCards = [
    { label: tr("مهام مفتوحة", "Open tasks"), value: stats.open, icon: <ListTodo className="h-4.5 w-4.5" />, color: "text-purple-600 dark:text-purple-300 bg-purple-500/10" },
    { label: tr("قيد التنفيذ", "In progress"), value: stats.inProgress, icon: <Clock3 className="h-4.5 w-4.5" />, color: "text-blue-600 dark:text-blue-300 bg-blue-500/10" },
    { label: tr("مكتملة", "Completed"), value: stats.done, icon: <CheckCircle2 className="h-4.5 w-4.5" />, color: "text-emerald-600 dark:text-emerald-300 bg-emerald-500/10" },
    { label: tr("متأخرة", "Overdue"), value: stats.overdue, icon: <AlertTriangle className="h-4.5 w-4.5" />, color: stats.overdue > 0 ? "text-red-600 dark:text-red-300 bg-red-500/10" : "text-zinc-500 bg-zinc-500/10" },
  ];

  const inputCls =
    "w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950/60 py-2.5 px-3 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20";

  return (
    <div className="flex-1 overflow-y-auto bg-zinc-50/60 dark:bg-black">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {onBack && (
          <button onClick={onBack} className="inline-flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer">
            <BackIcon className="h-4 w-4" />
            {tr("رجوع", "Back")}
          </button>
        )}

        {/* Header card */}
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111014] overflow-hidden">
          <div className="h-28 sm:h-32 bg-gradient-to-br from-purple-600/80 via-purple-500/40 to-fuchsia-500/30 dark:from-[#3b1d63] dark:via-[#25133d] dark:to-[#120a1f]" />
          <div className="px-5 sm:px-7 pb-6">
            <div className="flex flex-col sm:flex-row sm:items-end gap-4 -mt-12">
              <div className="relative shrink-0 group/avatar self-start">
                <UserAvatar name={person.fullName} url={person.avatarUrl} seed={person._id} size="2xl" className="ring-4 ring-white dark:ring-[#111014] shadow-xl" />
                {isSelf && (
                  <>
                    <button
                      type="button"
                      onClick={() => avatarInputRef.current?.click()}
                      disabled={avatarMutation.isPending}
                      title={tr("تغيير الصورة الشخصية", "Change profile photo")}
                      className="absolute inset-0 rounded-full bg-black/55 text-white flex flex-col items-center justify-center gap-1 text-[11px] font-semibold opacity-0 group-hover/avatar:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                    >
                      {avatarMutation.isPending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className="h-5 w-5" />}
                      {tr("تغيير الصورة", "Change photo")}
                    </button>
                    <button
                      type="button"
                      onClick={() => avatarInputRef.current?.click()}
                      title={tr("تغيير الصورة الشخصية", "Change profile photo")}
                      className="absolute bottom-1 end-1 h-8 w-8 rounded-full bg-purple-600 hover:bg-purple-700 text-white flex items-center justify-center ring-4 ring-white dark:ring-[#111014] cursor-pointer"
                    >
                      <Camera className="h-4 w-4" />
                    </button>
                    {hasRealAvatar(person.avatarUrl) && (
                      <button
                        type="button"
                        onClick={() => avatarMutation.mutate("")}
                        title={tr("إزالة الصورة", "Remove photo")}
                        className="absolute bottom-1 start-1 h-8 w-8 rounded-full bg-zinc-800 hover:bg-red-600 text-white flex items-center justify-center ring-4 ring-white dark:ring-[#111014] opacity-0 group-hover/avatar:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <input
                      ref={avatarInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        handleAvatarFile(e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                  </>
                )}
              </div>
              <div className="flex-1 min-w-0 pb-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-bold text-zinc-900 dark:text-white truncate">{person.fullName}</h1>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-purple-500/10 text-purple-700 dark:text-purple-300">{roleLabel(membership.role, lang)}</span>
                  {isSelf && <span className="text-xs px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-white/5 text-zinc-500">{tr("أنت", "You")}</span>}
                </div>

                {isEditingPosition ? (
                  <div className="flex items-center gap-2 mt-2 max-w-md">
                    <input
                      autoFocus
                      value={positionDraft}
                      maxLength={80}
                      onChange={(e) => setPositionDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") savePositionMutation.mutate(positionDraft.trim());
                        if (e.key === "Escape") setIsEditingPosition(false);
                      }}
                      placeholder={tr("المسمى الوظيفي", "Position")}
                      className={inputCls}
                    />
                    <button
                      onClick={() => savePositionMutation.mutate(positionDraft.trim())}
                      disabled={savePositionMutation.isPending}
                      className="h-10 w-10 shrink-0 inline-flex items-center justify-center rounded-xl bg-purple-600 hover:bg-purple-700 text-white cursor-pointer"
                      title={tr("حفظ", "Save")}
                    >
                      {savePositionMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                    </button>
                    <button
                      onClick={() => setIsEditingPosition(false)}
                      className="h-10 w-10 shrink-0 inline-flex items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer"
                      title={tr("إلغاء", "Cancel")}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <p className="mt-1 flex items-center gap-2 text-base text-zinc-600 dark:text-zinc-300">
                    <Briefcase className="h-4 w-4 text-zinc-400" />
                    {person.jobTitle ? (
                      <span className="font-medium">{person.jobTitle}</span>
                    ) : (
                      <span className="text-zinc-400 italic">{tr("لم يُحدَّد المسمى الوظيفي بعد", "No position set yet")}</span>
                    )}
                    {canSetPosition && !isEditing && (
                      <button
                        onClick={() => {
                          setPositionDraft(person.jobTitle || "");
                          setIsEditingPosition(true);
                        }}
                        className="p-1 rounded-md text-zinc-400 hover:text-purple-600 hover:bg-purple-500/10 cursor-pointer"
                        title={tr("تعديل المسمى الوظيفي", "Edit position")}
                      >
                        <PenLine className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </p>
                )}
              </div>
              {isSelf && !isEditing && (
                <button
                  onClick={startEditing}
                  className="self-start sm:self-end inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-sm font-semibold shadow-lg shadow-purple-600/20 cursor-pointer"
                >
                  <PenLine className="h-4 w-4" />
                  {tr("تعديل ملفي", "Edit profile")}
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-x-5 gap-y-2 mt-5 text-sm text-zinc-500 dark:text-zinc-400">
              <a href={`mailto:${person.email}`} className="inline-flex items-center gap-1.5 hover:text-purple-600 dark:hover:text-purple-300" dir="ltr">
                <Mail className="h-4 w-4" />
                {person.email}
              </a>
              {person.phoneNumber && (
                <a href={`tel:${person.phoneNumber}`} className="inline-flex items-center gap-1.5 hover:text-purple-600 dark:hover:text-purple-300" dir="ltr">
                  <Phone className="h-4 w-4" />
                  {person.phoneNumber}
                </a>
              )}
              {membership.joinedAt && (
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="h-4 w-4" />
                  {tr("انضم في", "Joined")} {new Date(membership.joinedAt).toLocaleDateString(isAr ? "ar-EG" : "en-US", { month: "long", year: "numeric" })}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Edit form (self) */}
        {isEditing && (
          <div className="rounded-2xl border border-purple-500/30 bg-white dark:bg-[#111014] p-5 sm:p-6 space-y-5">
            <h2 className="text-base font-bold text-zinc-900 dark:text-white">{tr("تعديل الملف الشخصي", "Edit your profile")}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">{tr("الاسم الكامل", "Full name")}</span>
                <input value={form.fullName} maxLength={50} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className={inputCls} />
              </label>
              <label className="block space-y-1.5">
                <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">{tr("المسمى الوظيفي (البوزيشن)", "Position / job title")}</span>
                <input
                  value={form.jobTitle}
                  maxLength={80}
                  onChange={(e) => setForm({ ...form, jobTitle: e.target.value })}
                  placeholder={tr("مثال: Senior Video Editor", "e.g. Senior Video Editor")}
                  className={inputCls}
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">{tr("رقم الهاتف", "Phone")}</span>
                <div className="flex gap-2" dir="ltr">
                  <select
                    value={phoneCode}
                    onChange={(e) => setPhoneCode(e.target.value)}
                    aria-label={tr("كود الدولة", "Country code")}
                    className="w-28 shrink-0 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950/60 py-2.5 px-2 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:border-purple-500 cursor-pointer"
                  >
                    {COUNTRY_CODES.map((c) => (
                      <option key={c.code + c.en} value={c.code}>
                        {c.flag} {c.code} {isAr ? c.ar : c.en}
                      </option>
                    ))}
                  </select>
                  <input
                    type="tel"
                    value={form.phoneNumber}
                    onChange={(e) => setForm({ ...form, phoneNumber: e.target.value.replace(/[^0-9]/g, "") })}
                    placeholder="5xxxxxxxx"
                    className={inputCls}
                  />
                </div>
              </label>
            </div>
            <label className="block space-y-1.5">
              <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">{tr("نبذة عنك — ماذا تعمل بالضبط؟", "About you — what exactly do you work on?")}</span>
              <textarea
                rows={5}
                maxLength={2000}
                value={form.bio}
                onChange={(e) => setForm({ ...form, bio: e.target.value })}
                placeholder={tr(
                  "مثال: مسؤول عن مونتاج فيديوهات السوشيال ميديا وموشن جرافيك الإعلانات لعملاء الشركة...",
                  "e.g. I edit social media videos and motion graphics for our clients' ad campaigns..."
                )}
                className={`${inputCls} resize-y leading-relaxed`}
              />
              <span className="block text-xs text-zinc-400 text-end">{form.bio.length}/2000</span>
            </label>
            <div className="space-y-1.5">
              <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">{tr("المهارات والأدوات", "Skills & tools")}</span>
              <div className="flex flex-wrap gap-1.5">
                {form.skills.map((s) => (
                  <span key={s} className="inline-flex items-center gap-1 ps-2.5 pe-1.5 py-1 rounded-lg bg-purple-500/10 text-purple-700 dark:text-purple-300 text-sm">
                    {s}
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, skills: form.skills.filter((x) => x !== s) })}
                      className="text-purple-400 hover:text-red-500 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  value={skillInput}
                  onChange={(e) => setSkillInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addSkill();
                    }
                  }}
                  placeholder={tr("مثال: Premiere Pro, After Effects ثم Enter", "e.g. Premiere Pro, After Effects then Enter")}
                  className={inputCls}
                />
                <button type="button" onClick={addSkill} className="px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer">
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setIsEditing(false)}
                className="px-4 py-2 rounded-xl text-sm font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer"
              >
                {tr("إلغاء", "Cancel")}
              </button>
              <button
                onClick={() => saveProfileMutation.mutate()}
                disabled={saveProfileMutation.isPending || form.fullName.trim().length < 2}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
              >
                {saveProfileMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                {tr("حفظ", "Save")}
              </button>
            </div>
          </div>
        )}

        {/* Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {statCards.map((s) => (
            <div key={s.label} className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111014] p-4">
              <div className={`h-9 w-9 rounded-xl flex items-center justify-center ${s.color}`}>{s.icon}</div>
              <p className="mt-3 text-2xl font-bold text-zinc-900 dark:text-white tabular-nums">{s.value}</p>
              <p className="text-sm text-zinc-500 dark:text-zinc-400">{s.label}</p>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.4fr] gap-6">
          {/* About + skills */}
          <div className="space-y-6">
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111014] p-5">
              <h2 className="flex items-center gap-2 text-base font-bold text-zinc-900 dark:text-white mb-3">
                <UserRound className="h-4.5 w-4.5 text-purple-500" />
                {tr("ماذا يعمل", "What they work on")}
              </h2>
              {person.bio ? (
                <p className="text-sm leading-7 text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap" style={{ unicodeBidi: "plaintext" }}>
                  {person.bio}
                </p>
              ) : (
                <p className="text-sm text-zinc-400 italic">
                  {isSelf ? tr("اكتب نبذة قصيرة عن شغلك بالضبط ليعرف الفريق كيف يتعاون معك.", "Write a short note about your work so the team knows how to work with you.") : tr("لم يكتب نبذة بعد.", "No bio yet.")}
                </p>
              )}
              {isSelf && !person.bio && !isEditing && (
                <button onClick={startEditing} className="mt-3 text-sm font-semibold text-purple-700 dark:text-purple-300 hover:underline cursor-pointer">
                  {tr("+ أضف نبذة", "+ Add a bio")}
                </button>
              )}
            </div>

            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111014] p-5">
              <h2 className="flex items-center gap-2 text-base font-bold text-zinc-900 dark:text-white mb-3">
                <Sparkles className="h-4.5 w-4.5 text-purple-500" />
                {tr("المهارات والأدوات", "Skills & tools")}
              </h2>
              {person.skills && person.skills.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {person.skills.map((s) => (
                    <span key={s} className="px-3 py-1 rounded-lg bg-zinc-100 dark:bg-white/5 border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-700 dark:text-zinc-200">
                      {s}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-zinc-400 italic">{tr("لا توجد مهارات مضافة.", "No skills added.")}</p>
              )}
            </div>

            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111014] p-5">
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-base font-bold text-zinc-900 dark:text-white">{tr("نسبة الإنجاز", "Completion rate")}</h2>
                <span className="text-lg font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">{stats.completionRate}%</span>
              </div>
              <div className="h-2 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${stats.completionRate}%` }} />
              </div>
              <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                {tr(`أنجز ${stats.doneLast30} مهمة خلال آخر 30 يوماً`, `${stats.doneLast30} tasks completed in the last 30 days`)}
              </p>
            </div>

            {isSelf && (
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111014] p-5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="flex items-center gap-2 text-base font-bold text-zinc-900 dark:text-white">
                    <ShieldCheck className="h-4.5 w-4.5 text-purple-500" />
                    {tr("الأمان", "Security")}
                  </h2>
                  {!isPasswordOpen && (
                    <button
                      onClick={() => setIsPasswordOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-sm font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer"
                    >
                      <KeyRound className="h-4 w-4" />
                      {tr("تغيير كلمة المرور", "Change password")}
                    </button>
                  )}
                </div>
                {!isPasswordOpen ? (
                  <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
                    {tr("البريد الإلكتروني للدخول: ", "Sign-in email: ")}
                    <span dir="ltr" className="text-zinc-700 dark:text-zinc-300">{person.email}</span>
                  </p>
                ) : (
                  <form
                    className="mt-4 space-y-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (passwords.current && passwordRulesOk && passwordsMatch) passwordMutation.mutate();
                    }}
                  >
                    {[
                      { key: "current", label: tr("كلمة المرور الحالية", "Current password"), auto: "current-password" },
                      { key: "next", label: tr("كلمة المرور الجديدة", "New password"), auto: "new-password" },
                      { key: "confirm", label: tr("تأكيد كلمة المرور الجديدة", "Confirm new password"), auto: "new-password" },
                    ].map((f) => (
                      <label key={f.key} className="block space-y-1.5">
                        <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">{f.label}</span>
                        <input
                          type={showPasswords ? "text" : "password"}
                          autoComplete={f.auto}
                          dir="ltr"
                          value={(passwords as any)[f.key]}
                          onChange={(e) => setPasswords({ ...passwords, [f.key]: e.target.value })}
                          className={inputCls}
                        />
                      </label>
                    ))}
                    <ul className="grid grid-cols-2 gap-1 text-xs">
                      {PASSWORD_RULES.map((r) => {
                        const ok = r.test(passwords.next);
                        return (
                          <li key={r.en} className={`flex items-center gap-1.5 ${ok ? "text-emerald-600 dark:text-emerald-400" : "text-zinc-400"}`}>
                            {ok ? <Check className="h-3.5 w-3.5" /> : <span className="h-1.5 w-1.5 rounded-full bg-current mx-1" />}
                            {isAr ? r.ar : r.en}
                          </li>
                        );
                      })}
                      <li className={`flex items-center gap-1.5 ${passwordsMatch ? "text-emerald-600 dark:text-emerald-400" : "text-zinc-400"}`}>
                        {passwordsMatch ? <Check className="h-3.5 w-3.5" /> : <span className="h-1.5 w-1.5 rounded-full bg-current mx-1" />}
                        {tr("التأكيد مطابق", "Passwords match")}
                      </li>
                    </ul>
                    <p className="text-xs text-amber-600 dark:text-amber-400">
                      {tr("بعد تغيير كلمة المرور سيتم تسجيل خروجك من كل الأجهزة.", "Changing your password signs you out on every device.")}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setShowPasswords((v) => !v)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
                      >
                        {showPasswords ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        {showPasswords ? tr("إخفاء", "Hide") : tr("إظهار", "Show")}
                      </button>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setIsPasswordOpen(false);
                            setPasswords({ current: "", next: "", confirm: "" });
                          }}
                          className="px-4 py-2 rounded-xl text-sm font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer"
                        >
                          {tr("إلغاء", "Cancel")}
                        </button>
                        <button
                          type="submit"
                          disabled={passwordMutation.isPending || !passwords.current || !passwordRulesOk || !passwordsMatch}
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold cursor-pointer"
                        >
                          {passwordMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                          {tr("تغيير كلمة المرور", "Change password")}
                        </button>
                      </div>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>

          {/* Tasks */}
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111014] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h2 className="flex items-center gap-2 text-base font-bold text-zinc-900 dark:text-white">
                <ListTodo className="h-4.5 w-4.5 text-purple-500" />
                {tr("المهام المسندة", "Assigned tasks")}
              </h2>
              <div className="inline-flex p-0.5 rounded-lg bg-zinc-100 dark:bg-white/5 text-xs font-medium">
                {(["open", "all"] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() => setTaskFilter(f)}
                    className={`px-3 py-1.5 rounded-md cursor-pointer ${taskFilter === f ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm" : "text-zinc-500"}`}
                  >
                    {f === "open" ? tr("الجارية", "Open") : tr("الكل (آخر 12)", "All (latest 12)")}
                  </button>
                ))}
              </div>
            </div>
            {tasksToShow.length === 0 ? (
              <div className="text-center py-12">
                <CheckCircle2 className="h-10 w-10 mx-auto text-zinc-300 dark:text-zinc-700 mb-2" />
                <p className="text-sm text-zinc-500">{taskFilter === "open" ? tr("لا توجد مهام جارية", "No open tasks") : tr("لا توجد مهام مسندة", "No assigned tasks")}</p>
              </div>
            ) : (
              <div className="space-y-2">
                {tasksToShow.map((task) => {
                  const st = statusMeta(task.status, lang);
                  const pr = priorityMeta(task.priority, lang);
                  const overdue = task.dueDate && new Date(task.dueDate).getTime() < Date.now() && task.status !== "done";
                  return (
                    <button
                      key={task._id}
                      onClick={() => onOpenTask({ _id: task._id, spaceId: task.spaceId })}
                      className="w-full flex items-center gap-3 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:border-purple-500/50 hover:bg-purple-500/5 text-start transition-colors cursor-pointer group"
                    >
                      <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${st.dot}`} />
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate group-hover:text-purple-700 dark:group-hover:text-purple-300">{task.title}</span>
                        <span className="flex flex-wrap items-center gap-2 mt-1 text-xs">
                          <span className={`px-2 py-0.5 rounded-md border ${st.badge}`}>{st.label}</span>
                          <span className={`px-2 py-0.5 rounded-md border ${pr.badge}`}>{pr.label}</span>
                          {task.dueDate && (
                            <span className={overdue ? "text-red-600 dark:text-red-400 font-semibold" : "text-zinc-500"}>
                              {new Date(task.dueDate).toLocaleDateString(isAr ? "ar-EG" : "en-US", { day: "numeric", month: "short" })}
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="text-xs font-semibold text-purple-700 dark:text-purple-300 opacity-0 group-hover:opacity-100 shrink-0">{tr("فتح", "Open")}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
