import React, { useMemo, useState } from "react";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Users, Building2, PenLine, Trash2, UserRound, UserPlus, Briefcase, Mail, ShieldCheck, BarChart3, Loader2 } from "lucide-react";
import { taskflowService } from "../../services/taskflowService";
import { useAuth } from "../../contexts/AuthContext";
import { useToastStore } from "../../stores/useToastStore";
import { useConfirmStore } from "../../stores/useConfirmStore";
import { Card, LoadingState, EmptyState, SearchInput, SegmentedControl, Avatar } from "./adminUi";
import { btn, selectCls } from "./adminUtils";
import { InlineRenameInput } from "../InlineRenameInput";
import { InviteMembersModal } from "../InviteMembersModal";
import { roleLabel } from "../../utils/taskLabels";
import { AccessRequestsPanel } from "../AccessRequestsPanel";

type RoleFilter = "all" | "owner" | "admin" | "manager" | "member" | "guest" | "none";

const SYS_ADMIN_CHIP = "bg-purple-600/15 text-purple-700 dark:text-purple-300 ring-1 ring-inset ring-purple-500/30";

const ROLE_CHIP: Record<string, string> = {
  owner: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  admin: "bg-purple-500/15 text-purple-700 dark:text-purple-300",
  manager: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  member: "bg-zinc-500/10 text-zinc-600 dark:text-zinc-300",
  guest: "bg-zinc-500/10 text-zinc-500 dark:text-zinc-400",
};

/** Every member of every company in one page: position, role, workload, profile. */
export const MembersTab: React.FC<{ isAr: boolean }> = ({ isAr }) => {
  const lang = isAr ? "ar" : "en";
  const tr = (ar: string, en: string) => (isAr ? ar : en);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const companyId = params.get("company") || "all";

  const [search, setSearch] = useState("");
  const [roleFilterState, setRoleFilter] = useState<RoleFilter>("all");
  const [editingJob, setEditingJob] = useState<string | null>(null); // `${wsId}:${userId}`
  const [inviteOpen, setInviteOpen] = useState(false);

  const { data: companies = [], isLoading: isLoadingCompanies } = useQuery({
    queryKey: ["adminCompanies"],
    queryFn: taskflowService.getAdminCompanies,
  });

  // Every account on the platform, so people who aren't in any company (system admins included) still show up
  const { data: allUsers = [] } = useQuery({
    queryKey: ["adminUsers"],
    queryFn: taskflowService.getAdminUsers,
  });
  const userById = useMemo(() => new Map<string, any>((allUsers as any[]).map((u: any) => [u._id, u])), [allUsers]);

  // "No company" only exists in the all-companies view
  const roleFilter: RoleFilter = companyId !== "all" && roleFilterState === "none" ? "all" : roleFilterState;

  const targetIds: string[] = companyId === "all" ? companies.map((c: any) => c._id) : [companyId];
  const companyName = (id: string) => companies.find((c: any) => c._id === id)?.name || "";

  const memberQueries = useQueries({
    queries: targetIds.map((id) => ({
      queryKey: ["members", id],
      queryFn: () => taskflowService.getWorkspaceMembers(id),
    })),
  });
  const taskQueries = useQueries({
    queries: targetIds.map((id) => ({
      queryKey: ["workspaceTasks", id],
      queryFn: () => taskflowService.getTasksByWorkspace(id),
    })),
  });
  const { data: inviteSpaces = [] } = useQuery({
    queryKey: ["spaces", companyId],
    queryFn: () => taskflowService.getSpaces(companyId),
    enabled: companyId !== "all",
  });

  const isLoading = isLoadingCompanies || memberQueries.some((q) => q.isLoading);

  const rows = useMemo(() => {
    const now = Date.now();
    return targetIds.flatMap((wsId, i) => {
      const members: any[] = (memberQueries[i]?.data as any[]) || [];
      const tasks: any[] = (taskQueries[i]?.data as any[]) || [];
      return members
        .filter((m) => m.userId?._id)
        .map((m) => {
          const uid = m.userId._id;
          const mine = tasks.filter((t) => (t.assignees || []).some((a: any) => (a?._id || a) === uid));
          const done = mine.filter((t) => t.status === "done").length;
          const overdue = mine.filter((t) => t.status !== "done" && t.dueDate && new Date(t.dueDate).getTime() < now).length;
          return { ...m, wsId, wsName: companyName(wsId), stats: { total: mine.length, open: mine.length - done, done, overdue } };
        });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetIds.join(","), memberQueries.map((q) => q.dataUpdatedAt).join(","), taskQueries.map((q) => q.dataUpdatedAt).join(","), companies]);

  // People with no company at all (only meaningful when looking at every company)
  const unaffiliated = useMemo(() => {
    if (companyId !== "all" || memberQueries.some((mq) => mq.isLoading)) return [];
    const inSomeCompany = new Set(rows.map((m) => m.userId._id));
    const allTasks: any[] = taskQueries.flatMap((tq) => ((tq.data as any[]) || []));
    const now = Date.now();
    return (allUsers as any[])
      .filter((u) => !inSomeCompany.has(u._id))
      .map((u) => {
        const mine = allTasks.filter((t) => (t.assignees || []).some((a: any) => (a?._id || a) === u._id));
        const done = mine.filter((t) => t.status === "done").length;
        const overdue = mine.filter((t) => t.status !== "done" && t.dueDate && new Date(t.dueDate).getTime() < now).length;
        return { user: u, stats: { total: mine.length, open: mine.length - done, done, overdue } };
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyId, allUsers, rows, taskQueries.map((tq) => tq.dataUpdatedAt).join(",")]);

  const countRole = (r: RoleFilter) =>
    r === "all" ? rows.length + unaffiliated.length : r === "none" ? unaffiliated.length : rows.filter((m) => m.role === r).length;
  const q = search.trim().toLowerCase();
  const filteredUnaffiliated = unaffiliated
    .filter(() => roleFilter === "all" || roleFilter === "none")
    .filter(({ user: u }) => !q || `${u.fullName} ${u.email} ${u.jobTitle || ""}`.toLowerCase().includes(q))
    .sort((a, b) => Number(!!b.user.isSystemAdmin) - Number(!!a.user.isSystemAdmin) || (a.user.fullName || "").localeCompare(b.user.fullName || "", isAr ? "ar" : "en"));
  const filtered = rows
    .filter((m) => roleFilter === "all" || m.role === roleFilter)
    .filter((m) => !q || `${m.userId.fullName} ${m.userId.email} ${m.userId.jobTitle || ""} ${m.wsName}`.toLowerCase().includes(q))
    .sort((a, b) => {
      const order = ["owner", "admin", "manager", "member", "guest"];
      return order.indexOf(a.role) - order.indexOf(b.role) || a.userId.fullName.localeCompare(b.userId.fullName, isAr ? "ar" : "en");
    });

  const refreshMembers = (wsId: string) => {
    queryClient.invalidateQueries({ queryKey: ["members", wsId] });
    queryClient.invalidateQueries({ queryKey: ["adminCompanies"] });
  };
  const toastError = (err: any, fallback: string) => useToastStore.getState().addToast(err?.response?.data?.error?.message || fallback, "error");

  const roleMutation = useMutation({
    mutationFn: (v: { wsId: string; userId: string; role: string }) => taskflowService.updateWorkspaceMemberRole(v.wsId, v.userId, v.role),
    onSuccess: (_d, v) => {
      refreshMembers(v.wsId);
      useToastStore.getState().addToast(tr("تم تغيير الدور", "Role updated"), "success");
    },
    onError: (e) => toastError(e, tr("تعذّر تغيير الدور", "Couldn't change the role")),
  });
  const jobMutation = useMutation({
    mutationFn: (v: { wsId: string; userId: string; jobTitle: string }) => taskflowService.updateMemberJobTitle(v.wsId, v.userId, v.jobTitle),
    onSuccess: (_d, v) => {
      // Position lives on the user, so every company they're in shows the new value
      targetIds.forEach((id) => queryClient.invalidateQueries({ queryKey: ["members", id] }));
      queryClient.invalidateQueries({ queryKey: ["memberProfile", v.wsId, v.userId] });
      setEditingJob(null);
      useToastStore.getState().addToast(tr("تم تحديث المسمى الوظيفي", "Position updated"), "success");
    },
    onError: (e) => toastError(e, tr("تعذّر تحديث المسمى الوظيفي", "Couldn't update the position")),
  });
  const removeMutation = useMutation({
    mutationFn: (v: { wsId: string; userId: string }) => taskflowService.removeWorkspaceMember(v.wsId, v.userId),
    onSuccess: (_d, v) => {
      refreshMembers(v.wsId);
      useToastStore.getState().addToast(tr("تمت إزالة العضو", "Member removed"), "success");
    },
    onError: (e) => toastError(e, tr("تعذّرت إزالة العضو", "Couldn't remove the member")),
  });
  const inviteMutation = useMutation({
    mutationFn: (v: { email: string; role: string; permissions?: any; allowedSpaces?: string[]; jobTitle?: string }) =>
      taskflowService.inviteWorkspaceMember(companyId, v.email, v.role, v.permissions, v.allowedSpaces, v.jobTitle),
    onSuccess: () => {
      refreshMembers(companyId);
      useToastStore.getState().addToast(tr("تمت إضافة العضو", "Member added"), "success");
    },
    onError: (e) => toastError(e, tr("تعذّرت إضافة العضو", "Couldn't add the member")),
  });

  const confirmRole = async (m: any, role: string) => {
    const ok = await useConfirmStore.getState().show({
      title: tr("تغيير الدور", "Change role"),
      message: tr(
        `سيصبح ${m.userId.fullName} «${roleLabel(role, "ar")}» في ${m.wsName}.`,
        `${m.userId.fullName} will become “${roleLabel(role, "en")}” in ${m.wsName}.`
      ),
      confirmText: tr("تغيير", "Change"),
      cancelText: tr("إلغاء", "Cancel"),
    });
    if (ok) roleMutation.mutate({ wsId: m.wsId, userId: m.userId._id, role });
  };

  const confirmRemove = async (m: any) => {
    const ok = await useConfirmStore.getState().show({
      title: tr("إزالة عضو", "Remove member"),
      message: tr(
        `إزالة ${m.userId.fullName} من ${m.wsName}؟ لن يتمكن من الوصول لمهامها بعد الآن.`,
        `Remove ${m.userId.fullName} from ${m.wsName}? They will lose access to its tasks.`
      ),
      confirmText: tr("إزالة", "Remove"),
      cancelText: tr("إلغاء", "Cancel"),
      type: "danger",
    });
    if (ok) removeMutation.mutate({ wsId: m.wsId, userId: m.userId._id });
  };

  const selectedMembers = companyId !== "all" ? ((memberQueries[0]?.data as any[]) || []) : [];

  return (
    <div className="space-y-4">
      <AccessRequestsPanel isAr={isAr} workspaceId={companyId !== "all" ? companyId : undefined} />

      {/* Toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-center gap-3">
        <SegmentedControl<RoleFilter>
          value={roleFilter}
          onChange={setRoleFilter}
          options={[
            { id: "all", label: tr("الكل", "All"), count: countRole("all") },
            { id: "admin", label: roleLabel("admin", lang), count: countRole("admin") },
            { id: "manager", label: roleLabel("manager", lang), count: countRole("manager") },
            { id: "member", label: roleLabel("member", lang), count: countRole("member") },
            { id: "guest", label: roleLabel("guest", lang), count: countRole("guest") },
            ...(companyId === "all" ? [{ id: "none" as RoleFilter, label: tr("بدون شركة", "No company"), count: countRole("none") }] : []),
          ]}
        />
        <div className="flex flex-col sm:flex-row gap-3 xl:ms-auto">
          <select
            value={companyId}
            onChange={(e) => {
              const next = new URLSearchParams(params);
              if (e.target.value === "all") next.delete("company");
              else next.set("company", e.target.value);
              setParams(next, { replace: true });
            }}
            className={`${selectCls} sm:w-52`}
            aria-label={tr("الشركة", "Company")}
          >
            <option value="all">{tr("كل الشركات", "All companies")}</option>
            {companies.map((c: any) => (
              <option key={c._id} value={c._id}>
                {c.name}
              </option>
            ))}
          </select>
          <SearchInput value={search} onChange={setSearch} placeholder={tr("ابحث بالاسم، البريد أو المسمى…", "Search name, email or position…")} className="w-full sm:w-72" />
          {companyId !== "all" ? (
            <button type="button" onClick={() => setInviteOpen(true)} className={btn.primary}>
              <UserPlus className="h-4 w-4" />
              {tr("إضافة عضو", "Add member")}
            </button>
          ) : (
            <span className="self-center text-xs text-zinc-500 dark:text-zinc-400">{tr("اختر شركة لإضافة أعضاء", "Pick a company to add members")}</span>
          )}
        </div>
      </div>

      {isLoading ? (
        <Card>
          <LoadingState label={tr("جاري تحميل الأعضاء…", "Loading members…")} />
        </Card>
      ) : filtered.length === 0 && filteredUnaffiliated.length === 0 ? (
        <Card>
          <EmptyState icon={Users} title={tr("لا يوجد أعضاء مطابقون", "No matching members")} hint={tr("غيّر الفلاتر أو كلمة البحث.", "Try other filters or search.")} />
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-3">
          {(roleFilter === "none" ? [] : filtered).map((m) => {
            const uid = m.userId._id;
            const key = `${m.wsId}:${uid}`;
            const isOwner = m.role === "owner";
            const isSelf = uid === user?.id;
            return (
              <Card key={key} className="p-4 flex flex-col gap-3 hover:border-purple-500/40 transition-colors">
                <div className="flex items-start gap-3">
                  <button type="button" onClick={() => navigate(`/w/${m.wsId}/profile/${uid}`)} className="cursor-pointer shrink-0" title={tr("عرض الملف الشخصي", "View profile")}>
                    <Avatar src={m.userId.avatarUrl} name={m.userId.fullName} size="lg" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => navigate(`/w/${m.wsId}/profile/${uid}`)}
                        className="text-sm font-bold text-zinc-900 dark:text-white hover:underline truncate cursor-pointer"
                      >
                        {m.userId.fullName}
                      </button>
                      <span className={`text-[11px] font-semibold px-1.5 py-0.5 rounded-md ${ROLE_CHIP[m.role] || ROLE_CHIP.member}`}>{roleLabel(m.role, lang)}</span>
                      {userById.get(uid)?.isSystemAdmin && (
                        <span className={`inline-flex items-center gap-1 text-[11px] font-semibold px-1.5 py-0.5 rounded-md ${SYS_ADMIN_CHIP}`}>
                          <ShieldCheck className="h-3 w-3" />
                          {tr("مشرف عام", "System admin")}
                        </span>
                      )}
                      {m.status !== "active" && (
                        <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-400">{tr("موقوف", "Suspended")}</span>
                      )}
                    </div>

                    {editingJob === key ? (
                      <InlineRenameInput
                        initialValue={m.userId.jobTitle || ""}
                        minLength={0}
                        maxLength={80}
                        onSave={(value) => jobMutation.mutateAsync({ wsId: m.wsId, userId: uid, jobTitle: value }).catch(() => undefined)}
                        onCancel={() => setEditingJob(null)}
                        className="mt-1"
                        inputClassName="text-xs"
                        saveLabel={tr("حفظ", "Save")}
                        cancelLabel={tr("إلغاء", "Cancel")}
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => setEditingJob(key)}
                        className="group/job mt-0.5 inline-flex items-center gap-1.5 text-xs text-start cursor-pointer"
                        title={tr("تعديل المسمى الوظيفي", "Edit position")}
                      >
                        <Briefcase className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                        <span className={m.userId.jobTitle ? "text-zinc-700 dark:text-zinc-200 font-medium" : "text-zinc-400 italic"}>
                          {m.userId.jobTitle || tr("بدون مسمى وظيفي", "No position")}
                        </span>
                        <PenLine className="h-3 w-3 text-zinc-400 opacity-0 group-hover/job:opacity-100" />
                      </button>
                    )}

                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400 truncate">
                      <Mail className="h-3.5 w-3.5 shrink-0" />
                      <span dir="ltr" className="truncate">
                        {m.userId.email}
                      </span>
                    </p>
                    {companyId === "all" && (
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                        <Building2 className="h-3.5 w-3.5 shrink-0" />
                        {m.wsName}
                      </p>
                    )}
                  </div>
                </div>

                {/* Workload */}
                <div className="grid grid-cols-3 gap-2 text-center">
                  {[
                    { label: tr("مفتوحة", "Open"), value: m.stats.open, cls: "text-zinc-900 dark:text-white" },
                    { label: tr("مكتملة", "Done"), value: m.stats.done, cls: "text-emerald-600 dark:text-emerald-400" },
                    { label: tr("متأخرة", "Overdue"), value: m.stats.overdue, cls: m.stats.overdue ? "text-red-600 dark:text-red-400" : "text-zinc-400" },
                  ].map((s) => (
                    <div key={s.label} className="rounded-xl bg-zinc-50 dark:bg-white/[0.03] border border-zinc-100 dark:border-zinc-800 py-2">
                      <p className={`text-lg font-bold tabular-nums ${s.cls}`}>{s.value}</p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">{s.label}</p>
                    </div>
                  ))}
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 mt-auto pt-1">
                  <button type="button" onClick={() => navigate(`/w/${m.wsId}/profile/${uid}`)} className={`${btn.secondary} flex-1`}>
                    <UserRound className="h-4 w-4" />
                    {tr("الملف الشخصي", "Profile")}
                  </button>
                  {!isOwner && !isSelf ? (
                    <>
                      <select
                        value={m.role}
                        onChange={(e) => confirmRole(m, e.target.value)}
                        aria-label={tr("الدور", "Role")}
                        className={`${selectCls} h-9 w-28`}
                      >
                        {(["admin", "manager", "member", "guest"] as const).map((r) => (
                          <option key={r} value={r}>
                            {roleLabel(r, lang)}
                          </option>
                        ))}
                      </select>
                      <button type="button" onClick={() => confirmRemove(m)} className={btn.dangerIcon} title={tr("إزالة من الشركة", "Remove from company")}>
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </>
                  ) : (
                    <span className="text-xs text-zinc-400 px-2">{isOwner ? tr("مالك الشركة", "Company owner") : tr("أنت", "You")}</span>
                  )}
                </div>
              </Card>
            );
          })}
          {filteredUnaffiliated.map(({ user: u, stats }) => (
            <UnaffiliatedCard
              key={`none:${u._id}`}
              user={u}
              stats={stats}
              companies={companies}
              isAr={isAr}
              onAdded={(wsId) => refreshMembers(wsId)}
              onOpenReport={() => navigate(`/admin?sub=employee-reports&user=${u._id}`)}
            />
          ))}
        </div>
      )}

      {companyId !== "all" && (
        <InviteMembersModal
          isOpen={inviteOpen}
          onClose={() => setInviteOpen(false)}
          members={selectedMembers}
          spaces={inviteSpaces}
          currentUserRole="owner"
          currentUserId={user?.id}
          initialTab="invite"
          onInvite={(email, role, permissions, allowedSpaces, jobTitle) => inviteMutation.mutateAsync({ email, role, permissions, allowedSpaces, jobTitle })}
          onUpdateRole={(userId, role) => roleMutation.mutate({ wsId: companyId, userId, role })}
          onUpdateJobTitle={(userId, jobTitle) => jobMutation.mutateAsync({ wsId: companyId, userId, jobTitle })}
          onRemoveMember={(userId) => removeMutation.mutate({ wsId: companyId, userId })}
          onOpenProfile={(uid) => {
            setInviteOpen(false);
            navigate(`/w/${companyId}/profile/${uid}`);
          }}
          isInvitePending={inviteMutation.isPending}
        />
      )}
    </div>
  );
};

/** Someone with an account but no company: show them anyway and let the admin add them to one. */
const UnaffiliatedCard: React.FC<{
  user: any;
  stats: { open: number; done: number; overdue: number };
  companies: any[];
  isAr: boolean;
  onAdded: (workspaceId: string) => void;
  onOpenReport: () => void;
}> = ({ user: u, stats, companies, isAr, onAdded, onOpenReport }) => {
  const lang = isAr ? "ar" : "en";
  const tr = (ar: string, en: string) => (isAr ? ar : en);
  const [wsId, setWsId] = useState<string>(companies[0]?._id || "");
  const [role, setRole] = useState("member");

  const addMutation = useMutation({
    mutationFn: () => taskflowService.inviteWorkspaceMember(wsId, u.email, role),
    onSuccess: () => {
      onAdded(wsId);
      const name = companies.find((c: any) => c._id === wsId)?.name || "";
      useToastStore.getState().addToast(tr(`تمت إضافة ${u.fullName} إلى ${name}`, `${u.fullName} added to ${name}`), "success");
    },
    onError: (err: any) =>
      useToastStore.getState().addToast(err?.response?.data?.error?.message || tr("تعذّرت الإضافة", "Couldn't add them"), "error"),
  });

  return (
    <Card className="p-4 flex flex-col gap-3 border-dashed hover:border-purple-500/40 transition-colors">
      <div className="flex items-start gap-3">
        <Avatar src={u.avatarUrl} name={u.fullName} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-bold text-zinc-900 dark:text-white truncate">{u.fullName}</span>
            {u.isSystemAdmin && (
              <span className={`inline-flex items-center gap-1 text-[11px] font-semibold px-1.5 py-0.5 rounded-md ${SYS_ADMIN_CHIP}`}>
                <ShieldCheck className="h-3 w-3" />
                {tr("مشرف عام", "System admin")}
              </span>
            )}
            {!u.isApproved && !u.isSystemAdmin && (
              <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-400">
                {tr("بانتظار الموافقة", "Pending approval")}
              </span>
            )}
          </div>
          <p className="mt-0.5 inline-flex items-center gap-1.5 text-xs">
            <Briefcase className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
            <span className={u.jobTitle ? "text-zinc-700 dark:text-zinc-200 font-medium" : "text-zinc-400 italic"}>
              {u.jobTitle || tr("بدون مسمى وظيفي", "No position")}
            </span>
          </p>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400 truncate">
            <Mail className="h-3.5 w-3.5 shrink-0" />
            <span dir="ltr" className="truncate">
              {u.email}
            </span>
          </p>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-zinc-400 italic">
            <Building2 className="h-3.5 w-3.5 shrink-0" />
            {u.isSystemAdmin ? tr("يرى كل الشركات بصفته مشرفًا عامًا", "Sees every company as a system admin") : tr("غير منضم لأي شركة", "Not in any company")}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 text-center">
        {[
          { label: tr("مفتوحة", "Open"), value: stats.open, cls: "text-zinc-900 dark:text-white" },
          { label: tr("مكتملة", "Done"), value: stats.done, cls: "text-emerald-600 dark:text-emerald-400" },
          { label: tr("متأخرة", "Overdue"), value: stats.overdue, cls: stats.overdue ? "text-red-600 dark:text-red-400" : "text-zinc-400" },
        ].map((st) => (
          <div key={st.label} className="rounded-xl bg-zinc-50 dark:bg-white/[0.03] border border-zinc-100 dark:border-zinc-800 py-2">
            <p className={`text-lg font-bold tabular-nums ${st.cls}`}>{st.value}</p>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">{st.label}</p>
          </div>
        ))}
      </div>

      <div className="mt-auto pt-1 space-y-2">
        {companies.length > 0 && (
          <div className="flex items-center gap-2">
            <select
              value={wsId}
              onChange={(e) => setWsId(e.target.value)}
              aria-label={tr("الشركة", "Company")}
              className={`${selectCls} h-9 flex-1 min-w-0`}
            >
              {companies.map((c: any) => (
                <option key={c._id} value={c._id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select value={role} onChange={(e) => setRole(e.target.value)} aria-label={tr("الدور", "Role")} className={`${selectCls} h-9 w-24`}>
              {(["admin", "manager", "member", "guest"] as const).map((r) => (
                <option key={r} value={r}>
                  {roleLabel(r, lang)}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => addMutation.mutate()}
            disabled={!wsId || addMutation.isPending}
            className={`${btn.primary} flex-1`}
          >
            {addMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
            {tr("إضافة إلى الشركة", "Add to company")}
          </button>
          <button type="button" onClick={onOpenReport} className={btn.secondary} title={tr("تقرير الأداء", "Performance report")}>
            <BarChart3 className="h-4 w-4" />
          </button>
        </div>
      </div>
    </Card>
  );
};
