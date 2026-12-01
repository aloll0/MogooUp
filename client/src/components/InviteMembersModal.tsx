import React, { useState, useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  X,
  Loader2,
  ChevronDown,
  UserPlus,
  Check,
  Trash2,
  Sliders,
  Search,
  Users,
  Briefcase,
  PenLine,
  Shield,
  Info,
  ExternalLink,
} from "lucide-react";
import { taskflowService } from "../services/taskflowService";
import type { WorkspacePermissions, Space } from "../services/taskflowService";
import { DEFAULT_PERMISSIONS_BY_ROLE } from "./MemberPermissionsEditor";
import { useConfirmStore } from "../stores/useConfirmStore";
import { UserAvatar } from "./UserAvatar";
import { roleLabel } from "../utils/taskLabels";

type InviteRole = "admin" | "manager" | "member" | "guest";

interface InviteMembersModalProps {
  isOpen: boolean;
  onClose: () => void;
  members: any[];
  spaces?: Space[];
  currentUserRole: string;
  currentUserId?: string;
  onInvite: (
    email: string,
    role: string,
    permissions?: WorkspacePermissions,
    allowedSpaces?: string[],
    jobTitle?: string
  ) => Promise<unknown> | void;
  onUpdateRole: (userId: string, role: string) => void;
  onUpdateJobTitle?: (userId: string, jobTitle: string) => Promise<unknown> | void;
  onRemoveMember?: (userId: string) => void;
  onOpenProfile?: (userId: string) => void;
  isInvitePending: boolean;
  initialTab?: "invite" | "members";
}

/** Common agency positions offered as suggestions (free text is still allowed). */
const POSITION_SUGGESTIONS = {
  ar: [
    "مدير مشروع",
    "مصمم جرافيك",
    "مصمم UI/UX",
    "محرر فيديو",
    "موشن جرافيك",
    "مطور واجهات أمامية",
    "مطور Back-end",
    "كاتب محتوى",
    "أخصائي SEO",
    "مدير سوشيال ميديا",
    "أخصائي إعلانات ممولة",
    "مصور",
    "خدمة عملاء",
  ],
  en: [
    "Project Manager",
    "Graphic Designer",
    "UI/UX Designer",
    "Video Editor",
    "Motion Designer",
    "Frontend Developer",
    "Backend Developer",
    "Content Writer",
    "SEO Specialist",
    "Social Media Manager",
    "Paid Ads Specialist",
    "Photographer",
    "Account Manager",
  ],
};

export const InviteMembersModal: React.FC<InviteMembersModalProps> = ({
  isOpen,
  onClose,
  members,
  spaces = [],
  currentUserRole,
  currentUserId,
  onInvite,
  onUpdateRole,
  onUpdateJobTitle,
  onRemoveMember,
  onOpenProfile,
  isInvitePending,
  initialTab,
}) => {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const lang = isAr ? "ar" : "en";
  const tr = (ar: string, en: string) => (isAr ? ar : en);

  const canManage = ["owner", "admin"].includes(currentUserRole);
  const [tab, setTab] = useState<"invite" | "members">(initialTab || (canManage ? "invite" : "members"));

  const [inviteEmail, setInviteEmail] = useState("");
  const [selectedUser, setSelectedUser] = useState<any | null>(null);
  const [inviteJobTitle, setInviteJobTitle] = useState("");
  const [inviteRole, setInviteRole] = useState<InviteRole>("member");
  const [customPermissions, setCustomPermissions] = useState<WorkspacePermissions>({ ...DEFAULT_PERMISSIONS_BY_ROLE.member });
  const [inviteSpaces, setInviteSpaces] = useState<string[]>([]);
  const [showAdvancedPermissions, setShowAdvancedPermissions] = useState(false);

  const [suggestedUsers, setSuggestedUsers] = useState<any[]>([]);
  const [isSearchingUsers, setIsSearchingUsers] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  const [memberSearch, setMemberSearch] = useState("");
  const [editingJobFor, setEditingJobFor] = useState<string | null>(null);
  const [jobDraft, setJobDraft] = useState("");
  const [savingJobFor, setSavingJobFor] = useState<string | null>(null);

  const resetInviteForm = () => {
    setInviteEmail("");
    setSelectedUser(null);
    setInviteJobTitle("");
    setInviteRole("member");
    setCustomPermissions({ ...DEFAULT_PERMISSIONS_BY_ROLE.member });
    setInviteSpaces([]);
    setShowAdvancedPermissions(false);
    setSuggestedUsers([]);
    setShowSuggestions(false);
  };

  useEffect(() => {
    if (!isOpen) {
      resetInviteForm();
      setMemberSearch("");
      setEditingJobFor(null);
    } else {
      setTab(initialTab || (canManage ? "invite" : "members"));
    }
  }, [isOpen]);

  // Search registered users as the admin types
  useEffect(() => {
    const trimmed = inviteEmail.trim();
    if (selectedUser || trimmed.length < 2) {
      setSuggestedUsers([]);
      setShowSuggestions(false);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        setIsSearchingUsers(true);
        const users = await taskflowService.searchUsers(trimmed);
        const existingUserIds = new Set(members.map((m: any) => m.userId?._id || m.userId?.id || m.userId));
        const filtered = (users || []).filter((u: any) => !existingUserIds.has(u._id));
        setSuggestedUsers(filtered);
        setShowSuggestions(true);
      } catch {
        setSuggestedUsers([]);
      } finally {
        setIsSearchingUsers(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [inviteEmail, members, selectedUser]);

  useEffect(() => {
    if (!showSuggestions) return;
    const onDown = (e: MouseEvent) => {
      if (!searchBoxRef.current?.contains(e.target as Node)) setShowSuggestions(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [showSuggestions]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("[data-confirm-dialog]")) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  const positionSuggestions = useMemo(() => {
    const fromMembers = members.map((m: any) => m.userId?.jobTitle).filter(Boolean);
    return Array.from(new Set([...fromMembers, ...POSITION_SUGGESTIONS[lang]]));
  }, [members, lang]);

  const filteredMembers = members.filter((m: any) => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return true;
    return `${m.userId?.fullName || ""} ${m.userId?.email || ""} ${m.userId?.jobTitle || ""}`.toLowerCase().includes(q);
  });

  if (!isOpen) return null;

  const handleRoleChange = (role: InviteRole) => {
    setInviteRole(role);
    setCustomPermissions({ ...DEFAULT_PERMISSIONS_BY_ROLE[role] });
  };

  const handleSelectUser = (u: any) => {
    setSelectedUser(u);
    setInviteEmail(u.email);
    if (u.jobTitle && !inviteJobTitle) setInviteJobTitle(u.jobTitle);
    setShowSuggestions(false);
  };

  const handleTogglePermission = (key: keyof WorkspacePermissions) => {
    setCustomPermissions((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const isEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inviteEmail.trim());

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isEmailValid || isInvitePending) return;
    try {
      await onInvite(inviteEmail.trim(), inviteRole, customPermissions, inviteRole === "admin" ? [] : inviteSpaces, inviteJobTitle.trim() || undefined);
      resetInviteForm();
      setTab("members");
    } catch {
      /* error toast is shown by the caller */
    }
  };

  const handleRemoveMember = async (memberUserId: string, name: string) => {
    if (!onRemoveMember) return;
    const confirmed = await useConfirmStore.getState().show({
      title: tr("إزالة عضو", "Remove member"),
      message: tr(`هل تريد إزالة ${name} من مساحة العمل؟ لن يتمكن من الوصول للمهام بعد الآن.`, `Remove ${name} from this workspace? They will lose access to its tasks.`),
      confirmText: tr("إزالة", "Remove"),
      cancelText: tr("إلغاء", "Cancel"),
      type: "danger",
    });
    if (confirmed) onRemoveMember(memberUserId);
  };

  const handleRoleSelect = async (userId: string, name: string, newRole: string) => {
    const confirmed = await useConfirmStore.getState().show({
      title: tr("تغيير الدور", "Change role"),
      message: tr(
        `سيتم تغيير دور ${name} إلى «${roleLabel(newRole, "ar")}» وتطبيق صلاحيات هذا الدور.`,
        `${name} will become “${roleLabel(newRole, "en")}” with that role's default permissions.`
      ),
      confirmText: tr("تغيير", "Change"),
      cancelText: tr("إلغاء", "Cancel"),
    });
    if (confirmed) onUpdateRole(userId, newRole);
  };

  const saveJobTitle = async (userId: string) => {
    if (!onUpdateJobTitle) return;
    setSavingJobFor(userId);
    try {
      await onUpdateJobTitle(userId, jobDraft.trim());
      setEditingJobFor(null);
    } finally {
      setSavingJobFor(null);
    }
  };

  const roles: Array<{ id: InviteRole; label: string; desc: string }> = [
    { id: "admin", label: roleLabel("admin", lang), desc: tr("تحكم كامل: الأعضاء، الصلاحيات، الأقسام والإعدادات", "Full control: members, permissions, spaces and settings") },
    { id: "manager", label: roleLabel("manager", lang), desc: tr("يدير المهام والأعمدة والتقارير داخل الأقسام", "Manages tasks, columns and reports in their spaces") },
    { id: "member", label: roleLabel("member", lang), desc: tr("ينشئ المهام ويعمل عليها ويعلّق", "Creates, works on and comments on tasks") },
    { id: "guest", label: roleLabel("guest", lang), desc: tr("مشاهدة فقط مع إمكانية التعليق", "View only, can comment") },
  ];

  const permissionCategories = [
    {
      id: "tasks",
      title: t("workspaceMembersModal.taskOps", { defaultValue: "Task Operations" }),
      items: [
        { key: "canCreateTasks" as keyof WorkspacePermissions, label: t("workspaceMembersModal.perm_canCreateTasks") },
        { key: "canEditTasks" as keyof WorkspacePermissions, label: t("workspaceMembersModal.perm_canEditTasks") },
        { key: "canDeleteTasks" as keyof WorkspacePermissions, label: t("workspaceMembersModal.perm_canDeleteTasks"), isDanger: true },
        { key: "canChangeTaskStatus" as keyof WorkspacePermissions, label: t("workspaceMembersModal.perm_canChangeTaskStatus") },
        { key: "canAssignTasks" as keyof WorkspacePermissions, label: t("workspaceMembersModal.perm_canAssignTasks") },
        { key: "canCommentOnTasks" as keyof WorkspacePermissions, label: t("workspaceMembersModal.perm_canCommentOnTasks") },
        { key: "canDeleteComments" as keyof WorkspacePermissions, label: t("workspaceMembersModal.perm_canDeleteComments"), isDanger: true },
      ],
    },
    {
      id: "spaces",
      title: t("workspaceMembersModal.spaceOps", { defaultValue: "Spaces & Structure" }),
      items: [
        { key: "canCreateSpaces" as keyof WorkspacePermissions, label: t("workspaceMembersModal.perm_canCreateSpaces") },
        { key: "canManageSpaces" as keyof WorkspacePermissions, label: t("workspaceMembersModal.perm_canManageSpaces") },
        { key: "canDeleteSpaces" as keyof WorkspacePermissions, label: t("workspaceMembersModal.perm_canDeleteSpaces"), isDanger: true },
        { key: "canManageLists" as keyof WorkspacePermissions, label: t("workspaceMembersModal.perm_canManageLists") },
      ],
    },
    {
      id: "team",
      title: t("workspaceMembersModal.teamOps", { defaultValue: "Team & Members" }),
      items: [
        { key: "canInviteMembers" as keyof WorkspacePermissions, label: t("workspaceMembersModal.perm_canInviteMembers") },
        { key: "canManageRoles" as keyof WorkspacePermissions, label: t("workspaceMembersModal.perm_canManageRoles") },
        { key: "canRemoveMembers" as keyof WorkspacePermissions, label: t("workspaceMembersModal.perm_canRemoveMembers"), isDanger: true },
      ],
    },
    {
      id: "clients",
      title: tr("مشاريع العملاء", "Client Projects"),
      items: [
        { key: "canViewClients" as keyof WorkspacePermissions, label: t("workspaceMembersModal.perm_canViewClients") },
        { key: "canManageClients" as keyof WorkspacePermissions, label: t("workspaceMembersModal.perm_canManageClients") },
        { key: "canDeleteClients" as keyof WorkspacePermissions, label: t("workspaceMembersModal.perm_canDeleteClients"), isDanger: true },
      ],
    },
    {
      id: "analytics",
      title: t("workspaceMembersModal.analyticsOps", { defaultValue: "Reports & Goals" }),
      items: [
        { key: "canViewReports" as keyof WorkspacePermissions, label: t("workspaceMembersModal.perm_canViewReports") },
        { key: "canExportData" as keyof WorkspacePermissions, label: t("workspaceMembersModal.perm_canExportData") },
        { key: "canManageGoals" as keyof WorkspacePermissions, label: t("workspaceMembersModal.perm_canManageGoals") },
      ],
    },
    {
      id: "settings",
      title: t("workspaceMembersModal.settingsOps", { defaultValue: "Workspace Settings" }),
      items: [{ key: "canManageWorkspaceSettings" as keyof WorkspacePermissions, label: t("workspaceMembersModal.perm_canManageWorkspaceSettings") }],
    },
  ];

  const totalPermissionsCount = permissionCategories.reduce((n, c) => n + c.items.length, 0);
  const enabledPermissionsCount = permissionCategories.reduce((n, c) => n + c.items.filter((it) => customPermissions[it.key]).length, 0);
  const allSpacesSelected = spaces.length > 0 && spaces.every((s) => inviteSpaces.includes(s._id));

  const labelCls = "block text-sm font-semibold text-zinc-800 dark:text-zinc-100 mb-1.5";
  const inputCls =
    "w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950/60 py-2.5 px-3 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20 transition-colors";

  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-white dark:bg-[#111014] border border-zinc-200 dark:border-zinc-800 w-full max-w-2xl rounded-2xl shadow-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 sm:px-6 pt-5 pb-0 shrink-0">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-300 flex items-center justify-center">
                <Users className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-zinc-900 dark:text-white">{tr("فريق مساحة العمل", "Workspace team")}</h2>
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  {tr("أضف أعضاء جدد، وحدّد المسمى الوظيفي والدور لكل شخص", "Add people and set each person's position and role")}
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              title={tr("إغلاق", "Close")}
              className="p-1.5 text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-100 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Tabs */}
          <div className="flex gap-1 mt-5 border-b border-zinc-200 dark:border-zinc-800">
            {canManage && (
              <button
                type="button"
                onClick={() => setTab("invite")}
                className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 -mb-px transition-colors cursor-pointer ${
                  tab === "invite" ? "border-purple-500 text-purple-700 dark:text-purple-300" : "border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                }`}
              >
                <UserPlus className="h-4 w-4" />
                {tr("دعوة عضو", "Invite member")}
              </button>
            )}
            <button
              type="button"
              onClick={() => setTab("members")}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 -mb-px transition-colors cursor-pointer ${
                tab === "members" ? "border-purple-500 text-purple-700 dark:text-purple-300" : "border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
              }`}
            >
              <Users className="h-4 w-4" />
              {tr("الأعضاء", "Members")}
              <span className="text-xs px-1.5 py-0.5 rounded-md bg-zinc-100 dark:bg-white/5 text-zinc-500 dark:text-zinc-400">{members.length}</span>
            </button>
          </div>
        </div>

        {/* ===================== INVITE TAB ===================== */}
        {tab === "invite" && canManage ? (
          <form onSubmit={handleInviteSubmit} className="flex-1 min-h-0 flex flex-col">
            <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-6">
              {/* 1. Who */}
              <div ref={searchBoxRef} className="relative">
                <label className={labelCls}>{tr("الشخص", "Person")}</label>
                {selectedUser ? (
                  <div className="flex items-center gap-3 p-3 rounded-xl border border-purple-500/40 bg-purple-500/5">
                    <UserAvatar name={selectedUser.fullName} url={selectedUser.avatarUrl} seed={selectedUser._id} size="md" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">{selectedUser.fullName}</p>
                      <p className="text-xs text-zinc-500 truncate" dir="ltr">
                        {selectedUser.email}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedUser(null);
                        setInviteEmail("");
                      }}
                      className="text-xs font-semibold text-purple-700 dark:text-purple-300 hover:underline cursor-pointer"
                    >
                      {tr("تغيير", "Change")}
                    </button>
                  </div>
                ) : (
                  <div className="relative">
                    <Search className="absolute top-1/2 -translate-y-1/2 start-3 h-4 w-4 text-zinc-400" />
                    <input
                      autoFocus
                      type="text"
                      placeholder={tr("ابحث بالاسم أو اكتب البريد الإلكتروني", "Search by name or type an email")}
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      onFocus={() => suggestedUsers.length > 0 && setShowSuggestions(true)}
                      className={`${inputCls} ps-9 pe-9`}
                    />
                    {isSearchingUsers && <Loader2 className="absolute top-1/2 -translate-y-1/2 end-3 h-4 w-4 animate-spin text-zinc-400" />}
                  </div>
                )}
                <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                  <Info className="h-3.5 w-3.5 shrink-0" />
                  {tr("يجب أن يكون الشخص مسجلاً في المنصة أولاً.", "The person must already have an account on the platform.")}
                </p>

                {showSuggestions && !selectedUser && (
                  <div className="absolute z-20 inset-x-0 top-[74px] bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-xl shadow-2xl overflow-hidden max-h-64 overflow-y-auto p-1">
                    {suggestedUsers.length === 0 ? (
                      <p className="text-sm text-zinc-500 text-center py-4">
                        {isSearchingUsers ? tr("جارٍ البحث...", "Searching...") : tr("لا يوجد مستخدم مطابق خارج الفريق", "No matching user outside the team")}
                      </p>
                    ) : (
                      suggestedUsers.map((u) => (
                        <button
                          key={u._id}
                          type="button"
                          onClick={() => handleSelectUser(u)}
                          className="w-full flex items-center gap-3 px-2.5 py-2 rounded-lg text-start hover:bg-purple-500/10 cursor-pointer"
                        >
                          <UserAvatar name={u.fullName} url={u.avatarUrl} seed={u._id} size="sm" />
                          <span className="min-w-0">
                            <span className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">{u.fullName}</span>
                            <span className="block text-xs text-zinc-500 truncate" dir="ltr">
                              {u.email}
                            </span>
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* 2. Position */}
              <div>
                <label className={labelCls} htmlFor="invite-position">
                  <span className="inline-flex items-center gap-1.5">
                    <Briefcase className="h-4 w-4 text-zinc-400" />
                    {tr("المسمى الوظيفي (البوزيشن)", "Position / job title")}
                  </span>
                </label>
                <input
                  id="invite-position"
                  list="position-suggestions"
                  type="text"
                  maxLength={80}
                  value={inviteJobTitle}
                  onChange={(e) => setInviteJobTitle(e.target.value)}
                  placeholder={tr("مثال: محرر فيديو، مصمم UI، مدير مشروع", "e.g. Video Editor, UI Designer, Project Manager")}
                  className={inputCls}
                />
                <datalist id="position-suggestions">
                  {positionSuggestions.map((p) => (
                    <option key={p} value={p} />
                  ))}
                </datalist>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {POSITION_SUGGESTIONS[lang].slice(0, 6).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setInviteJobTitle(p)}
                      className={`px-2.5 py-1 rounded-lg text-xs border transition-colors cursor-pointer ${
                        inviteJobTitle === p
                          ? "border-purple-500 bg-purple-500/10 text-purple-700 dark:text-purple-300"
                          : "border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:border-zinc-300 dark:hover:border-zinc-600"
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              {/* 3. Role */}
              <div>
                <label className={labelCls}>
                  <span className="inline-flex items-center gap-1.5">
                    <Shield className="h-4 w-4 text-zinc-400" />
                    {tr("الدور في مساحة العمل", "Role in this workspace")}
                  </span>
                </label>
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-200 dark:divide-zinc-800 overflow-hidden">
                  {roles.map((r) => {
                    const isSelected = inviteRole === r.id;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => handleRoleChange(r.id)}
                        className={`w-full flex items-center gap-3 px-3.5 py-3 text-start transition-colors cursor-pointer ${
                          isSelected ? "bg-purple-500/10" : "hover:bg-zinc-50 dark:hover:bg-white/[0.03]"
                        }`}
                      >
                        <span
                          className={`h-4.5 w-4.5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                            isSelected ? "border-purple-500" : "border-zinc-300 dark:border-zinc-600"
                          }`}
                        >
                          {isSelected && <span className="h-2 w-2 rounded-full bg-purple-500" />}
                        </span>
                        <span className="flex-1 min-w-0">
                          <span className={`block text-sm font-semibold ${isSelected ? "text-purple-700 dark:text-purple-300" : "text-zinc-900 dark:text-zinc-100"}`}>{r.label}</span>
                          <span className="block text-xs text-zinc-500 dark:text-zinc-400">{r.desc}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 4. Spaces */}
              {spaces.length > 0 && inviteRole !== "admin" && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className={`${labelCls} mb-0`}>{tr("الأقسام المسموح له بدخولها", "Spaces they can access")}</label>
                    <button
                      type="button"
                      onClick={() => setInviteSpaces(allSpacesSelected ? [] : spaces.map((s) => s._id))}
                      className="text-xs font-semibold text-purple-700 dark:text-purple-300 hover:underline cursor-pointer"
                    >
                      {allSpacesSelected ? tr("إلغاء الكل", "Clear all") : tr("تحديد الكل", "Select all")}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {spaces.map((sp) => {
                      const isChecked = inviteSpaces.includes(sp._id);
                      return (
                        <button
                          key={sp._id}
                          type="button"
                          onClick={() => setInviteSpaces((prev) => (prev.includes(sp._id) ? prev.filter((id) => id !== sp._id) : [...prev, sp._id]))}
                          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-sm transition-colors cursor-pointer ${
                            isChecked
                              ? "border-purple-500/60 bg-purple-500/10 text-zinc-900 dark:text-zinc-100"
                              : "border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:border-zinc-300 dark:hover:border-zinc-600"
                          }`}
                        >
                          <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: sp.color || "#b57ede" }} />
                          {sp.name}
                          {isChecked && <Check className="h-3.5 w-3.5 text-purple-600 dark:text-purple-300" />}
                        </button>
                      );
                    })}
                  </div>
                  {inviteSpaces.length === 0 && (
                    <p className="mt-1.5 text-xs text-amber-600 dark:text-amber-400">
                      {tr("لم تختر أي قسم: لن يرى العضو إلا الأقسام العامة.", "No space selected: they will only see public spaces.")}
                    </p>
                  )}
                </div>
              )}

              {/* 5. Advanced permissions */}
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowAdvancedPermissions(!showAdvancedPermissions)}
                  className="w-full flex items-center justify-between px-3.5 py-3 text-sm font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-white/[0.03] cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Sliders className="h-4 w-4 text-zinc-400" />
                    {tr("تخصيص الصلاحيات (اختياري)", "Customize permissions (optional)")}
                    <span className="text-xs px-1.5 py-0.5 rounded-md bg-purple-500/10 text-purple-700 dark:text-purple-300 tabular-nums">
                      {enabledPermissionsCount}/{totalPermissionsCount}
                    </span>
                  </span>
                  <ChevronDown className={`h-4 w-4 text-zinc-400 transition-transform ${showAdvancedPermissions ? "rotate-180" : ""}`} />
                </button>
                {showAdvancedPermissions && (
                  <div className="px-3.5 pb-4 pt-1 space-y-4 border-t border-zinc-200 dark:border-zinc-800">
                    {permissionCategories.map((category) => {
                      const allCatEnabled = category.items.every((it) => customPermissions[it.key]);
                      return (
                        <div key={category.id}>
                          <div className="flex items-center justify-between mt-3 mb-1.5">
                            <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">{category.title}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setCustomPermissions((prev) => {
                                  const next = { ...prev };
                                  category.items.forEach((it) => (next[it.key] = !allCatEnabled));
                                  return next;
                                })
                              }
                              className="text-xs text-purple-700 dark:text-purple-300 hover:underline cursor-pointer"
                            >
                              {allCatEnabled ? tr("إلغاء الكل", "Clear") : tr("تحديد الكل", "All")}
                            </button>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {category.items.map((p: any) => {
                              const enabled = customPermissions[p.key as keyof WorkspacePermissions];
                              return (
                                <label
                                  key={p.key}
                                  className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg border text-sm cursor-pointer select-none transition-colors ${
                                    enabled
                                      ? p.isDanger
                                        ? "border-red-500/40 bg-red-500/5 text-red-700 dark:text-red-300"
                                        : "border-purple-500/40 bg-purple-500/5 text-zinc-900 dark:text-zinc-100"
                                      : "border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400"
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={!!enabled}
                                    onChange={() => handleTogglePermission(p.key)}
                                    className={`h-4 w-4 rounded cursor-pointer ${p.isDanger ? "accent-red-600" : "accent-purple-600"}`}
                                  />
                                  <span className="leading-snug">{p.label}</span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="shrink-0 flex items-center justify-end gap-2 px-5 sm:px-6 py-4 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-black/20">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-sm font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer"
              >
                {tr("إلغاء", "Cancel")}
              </button>
              <button
                type="submit"
                disabled={isInvitePending || !isEmailValid}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold shadow-lg shadow-purple-600/20 cursor-pointer"
              >
                {isInvitePending ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
                {tr("إضافة للفريق", "Add to team")}
              </button>
            </div>
          </form>
        ) : (
          /* ===================== MEMBERS TAB ===================== */
          <div className="flex-1 min-h-0 flex flex-col">
            <div className="px-5 sm:px-6 pt-4 pb-2 shrink-0">
              <div className="relative">
                <Search className="absolute top-1/2 -translate-y-1/2 start-3 h-4 w-4 text-zinc-400" />
                <input
                  type="text"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder={tr("ابحث بالاسم، البريد أو المسمى الوظيفي...", "Search by name, email or position...")}
                  className={`${inputCls} ps-9`}
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto px-5 sm:px-6 pb-5 pt-2">
              {filteredMembers.length === 0 ? (
                <p className="text-sm text-zinc-500 text-center py-10">{tr("لا يوجد أعضاء مطابقون", "No matching members")}</p>
              ) : (
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
                  {filteredMembers.map((m: any) => {
                    const memberUserId = m.userId?._id || m.userId;
                    const isOwner = m.role === "owner";
                    const isSelf = memberUserId === currentUserId;
                    const canEditRole = canManage && !isOwner && !isSelf;
                    const canEditJob = !!onUpdateJobTitle && (canManage || isSelf);
                    const isEditingJob = editingJobFor === memberUserId;

                    return (
                      <div key={m._id} className="flex flex-wrap sm:flex-nowrap items-center gap-3 py-3">
                        <button
                          type="button"
                          onClick={() => onOpenProfile?.(memberUserId)}
                          className="flex items-center gap-3 min-w-0 flex-1 text-start cursor-pointer group"
                          title={tr("عرض الملف الشخصي", "View profile")}
                        >
                          <UserAvatar name={m.userId?.fullName} url={m.userId?.avatarUrl} seed={memberUserId} size="md" />
                          <span className="min-w-0">
                            <span className="flex items-center gap-1.5">
                              <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate group-hover:underline">{m.userId?.fullName}</span>
                              {isSelf && <span className="text-[11px] px-1.5 rounded bg-purple-500/10 text-purple-700 dark:text-purple-300">{tr("أنت", "You")}</span>}
                              {onOpenProfile && <ExternalLink className="h-3 w-3 text-zinc-400 opacity-0 group-hover:opacity-100" />}
                            </span>
                            {!isEditingJob && (
                              <span className={`block text-xs truncate ${m.userId?.jobTitle ? "text-zinc-600 dark:text-zinc-300" : "text-zinc-400 italic"}`}>
                                {m.userId?.jobTitle || tr("بدون مسمى وظيفي", "No position set")}
                              </span>
                            )}
                            <span className="block text-xs text-zinc-400 truncate" dir="ltr" style={{ textAlign: isAr ? "right" : "left" }}>
                              {m.userId?.email}
                            </span>
                          </span>
                        </button>

                        {isEditingJob ? (
                          <div className="flex items-center gap-1.5 w-full sm:w-auto order-last sm:order-none">
                            <input
                              autoFocus
                              list="position-suggestions-members"
                              value={jobDraft}
                              maxLength={80}
                              onChange={(e) => setJobDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") saveJobTitle(memberUserId);
                                if (e.key === "Escape") {
                                  e.stopPropagation();
                                  setEditingJobFor(null);
                                }
                              }}
                              placeholder={tr("المسمى الوظيفي", "Position")}
                              className="flex-1 sm:w-48 rounded-lg border border-purple-500/60 bg-white dark:bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-900 dark:text-zinc-100 outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => saveJobTitle(memberUserId)}
                              disabled={savingJobFor === memberUserId}
                              className="h-8 w-8 inline-flex items-center justify-center rounded-lg bg-purple-600 hover:bg-purple-700 text-white cursor-pointer"
                              title={tr("حفظ", "Save")}
                            >
                              {savingJobFor === memberUserId ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingJobFor(null)}
                              className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer"
                              title={tr("إلغاء", "Cancel")}
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 shrink-0">
                            {canEditJob && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingJobFor(memberUserId);
                                  setJobDraft(m.userId?.jobTitle || "");
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium text-zinc-500 hover:text-purple-700 dark:hover:text-purple-300 hover:bg-purple-500/10 cursor-pointer"
                                title={tr("تعديل المسمى الوظيفي", "Edit position")}
                              >
                                <PenLine className="h-3.5 w-3.5" />
                                <span className="hidden sm:inline">{tr("المسمى", "Position")}</span>
                              </button>
                            )}
                            {canEditRole ? (
                              <select
                                value={m.role}
                                onChange={(e) => handleRoleSelect(memberUserId, m.userId?.fullName, e.target.value)}
                                className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 py-1.5 px-2 text-xs font-semibold text-zinc-800 dark:text-zinc-100 cursor-pointer outline-none focus:border-purple-500"
                              >
                                {(["admin", "manager", "member", "guest"] as const).map((r) => (
                                  <option key={r} value={r}>
                                    {roleLabel(r, lang)}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span
                                className={`text-xs font-semibold px-2.5 py-1 rounded-lg ${
                                  isOwner ? "bg-amber-500/15 text-amber-700 dark:text-amber-400" : "bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-zinc-300"
                                }`}
                              >
                                {roleLabel(m.role, lang)}
                              </span>
                            )}
                            {canEditRole && onRemoveMember && (
                              <button
                                type="button"
                                onClick={() => handleRemoveMember(memberUserId, m.userId?.fullName)}
                                title={tr("إزالة من الفريق", "Remove from team")}
                                className="p-1.5 text-zinc-400 hover:text-red-500 rounded-lg hover:bg-red-500/10 cursor-pointer"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              <datalist id="position-suggestions-members">
                {positionSuggestions.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </div>
            {canManage && (
              <div className="shrink-0 px-5 sm:px-6 py-3 border-t border-zinc-200 dark:border-zinc-800 flex justify-end">
                <button
                  type="button"
                  onClick={() => setTab("invite")}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-sm font-semibold cursor-pointer"
                >
                  <UserPlus className="h-4 w-4" />
                  {tr("دعوة عضو جديد", "Invite someone")}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
