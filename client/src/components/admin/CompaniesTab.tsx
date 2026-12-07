import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Building2,
  ExternalLink,
  Trash2,
  Users,
  Briefcase,
  Layers,
  ArrowLeft,
  UserMinus,
  AlertTriangle,
  ListTodo,
  AlarmClock,
  Crown,
  ChevronLeft,
} from "lucide-react";
import { taskflowService } from "../../services/taskflowService";
import { useToastStore } from "../../stores/useToastStore";
import { useConfirmStore } from "../../stores/useConfirmStore";
import { Card, CardHeader, LoadingState, EmptyState, SearchInput, Avatar, StatCard } from "./adminUi";
import { btn, formatDate, errMsg } from "./adminUtils";

const ROLE_OPTIONS = [
  { id: "admin", ar: "مدير", en: "Admin" },
  { id: "manager", ar: "مشرف", en: "Manager" },
  { id: "member", ar: "عضو", en: "Member" },
  { id: "guest", ar: "زائر", en: "Guest" },
];

export const CompaniesTab: React.FC<{ isAr: boolean }> = ({ isAr }) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedCompanyId = searchParams.get("company");
  const [search, setSearch] = useState("");

  const { data: companies = [], isLoading } = useQuery({
    queryKey: ["adminCompanies"],
    queryFn: taskflowService.getAdminCompanies,
  });

  const openCompany = (id: string | null) => {
    const next = new URLSearchParams(searchParams);
    if (id) next.set("company", id);
    else next.delete("company");
    setSearchParams(next);
  };

  const deleteWorkspaceMutation = useMutation({
    mutationFn: (workspaceId: string) => taskflowService.deleteWorkspace(workspaceId),
    onSuccess: (_, deletedWsId) => {
      queryClient.setQueryData(["adminCompanies"], (old: any) => (Array.isArray(old) ? old.filter((w: any) => w._id !== deletedWsId) : []));
      queryClient.setQueryData(["workspaces"], (old: any) => (Array.isArray(old) ? old.filter((w: any) => w._id !== deletedWsId) : []));
      queryClient.invalidateQueries({ queryKey: ["adminCompanies"] });
      queryClient.invalidateQueries({ queryKey: ["adminGlobalStats"] });
      queryClient.invalidateQueries({ queryKey: ["workspaces"] });
      openCompany(null);
      useToastStore.getState().addToast(isAr ? "تم حذف الشركة وكل بياناتها" : "Company deleted", "success");
    },
    onError: (err: any) => useToastStore.getState().addToast(errMsg(err, isAr ? "تعذّر حذف الشركة" : "Failed to delete company"), "error"),
  });

  const updateMemberRoleMutation = useMutation({
    mutationFn: ({ workspaceId, userId, role }: { workspaceId: string; userId: string; role: string }) =>
      taskflowService.updateWorkspaceMemberRole(workspaceId, userId, role),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["adminCompanies"] });
      queryClient.invalidateQueries({ queryKey: ["members"] });
      useToastStore.getState().addToast(isAr ? "تم تحديث دور العضو" : "Member role updated", "success");
    },
    onError: (err: any) => useToastStore.getState().addToast(errMsg(err, isAr ? "تعذّر تحديث الدور" : "Failed to update role"), "error"),
  });

  const removeMemberMutation = useMutation({
    mutationFn: ({ workspaceId, userId }: { workspaceId: string; userId: string }) => taskflowService.removeWorkspaceMember(workspaceId, userId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["adminCompanies"] });
      queryClient.invalidateQueries({ queryKey: ["members"] });
      useToastStore.getState().addToast(isAr ? "تمت إزالة العضو من الشركة" : "Member removed", "success");
    },
    onError: (err: any) => useToastStore.getState().addToast(errMsg(err, isAr ? "تعذّرت إزالة العضو" : "Failed to remove member"), "error"),
  });

  const confirmDeleteWorkspace = async (id: string, name: string) => {
    const ok = await useConfirmStore.getState().show({
      title: isAr ? `حذف شركة "${name}" نهائيًا؟` : `Permanently delete "${name}"?`,
      message: isAr
        ? "سيتم حذف الشركة وكل أقسامها وقوائمها ومهامها وتعليقاتها وأهدافها ومشاريع العملاء الخاصة بها، وسيخرج كل أعضائها منها (حساباتهم نفسها تبقى). لا يمكن التراجع عن هذا الإجراء."
        : "This deletes the company with all of its spaces, lists, tasks, comments, goals and client projects, and removes everyone from it (their accounts stay). This cannot be undone.",
      confirmText: isAr ? "نعم، احذف نهائيًا" : "Yes, delete permanently",
      cancelText: isAr ? "إلغاء" : "Cancel",
      type: "danger",
    });
    if (ok) deleteWorkspaceMutation.mutate(id);
  };

  const confirmRemoveMember = async (workspaceId: string, userId: string, name: string, company: string) => {
    const ok = await useConfirmStore.getState().show({
      title: isAr ? `إزالة ${name}؟` : `Remove ${name}?`,
      message: isAr
        ? `سيفقد ${name} الوصول إلى "${company}" ومهامها. يمكنك دعوته مرة أخرى لاحقًا.`
        : `${name} will lose access to "${company}" and its tasks. You can invite them again later.`,
      confirmText: isAr ? "إزالة" : "Remove",
      cancelText: isAr ? "إلغاء" : "Cancel",
    });
    if (ok) removeMemberMutation.mutate({ workspaceId, userId });
  };

  const q = search.trim().toLowerCase();
  const filtered = companies.filter(
    (c: any) => !q || (c.name || "").toLowerCase().includes(q) || (c.owner?.fullName || "").toLowerCase().includes(q)
  );

  const selected = companies.find((c: any) => c._id === selectedCompanyId);

  if (isLoading) return <LoadingState label={isAr ? "جاري تحميل الشركات…" : "Loading companies…"} />;

  /* ---------------------------- Company details ---------------------------- */
  if (selectedCompanyId) {
    if (!selected) {
      return (
        <Card>
          <EmptyState
            icon={Building2}
            title={isAr ? "لم يتم العثور على هذه الشركة" : "Company not found"}
            hint={isAr ? "ربما تم حذفها." : "It may have been deleted."}
            action={
              <button type="button" onClick={() => openCompany(null)} className={btn.secondary}>
                {isAr ? "العودة لكل الشركات" : "Back to all companies"}
              </button>
            }
          />
        </Card>
      );
    }

    const members: any[] = selected.members || [];
    const clients: any[] = selected.clients || [];
    const spaces: any[] = selected.spaces || [];

    return (
      <div className="space-y-5">
        {/* Header */}
        <Card className="p-4 sm:p-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => openCompany(null)}
                className="h-9 w-9 shrink-0 inline-flex items-center justify-center rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
                title={isAr ? "رجوع" : "Back"}
              >
                <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
              </button>
              <div className="h-11 w-11 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
                <Building2 className="h-5.5 w-5.5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  <button type="button" onClick={() => openCompany(null)} className="hover:underline cursor-pointer">
                    {isAr ? "الشركات" : "Companies"}
                  </button>
                  <span className="mx-1.5">/</span>
                </p>
                <h2 className="text-lg font-bold text-zinc-900 dark:text-white truncate">{selected.name}</h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5">
                  <span className="inline-flex items-center gap-1">
                    <Crown className="h-3.5 w-3.5 text-amber-500" />
                    {isAr ? "المالك:" : "Owner:"} {selected.owner?.fullName || (isAr ? "غير معروف" : "Unknown")}
                  </span>
                  <span>
                    {isAr ? "أُنشئت في" : "Created"} {formatDate(selected.createdAt, isAr)}
                  </span>
                </p>
              </div>
            </div>
            <button type="button" onClick={() => navigate(`/w/${selected._id}`)} className={btn.primary}>
              <ExternalLink className="h-4 w-4" />
              <span>{isAr ? "فتح لوحة مهام الشركة" : "Open company board"}</span>
            </button>
          </div>
        </Card>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <StatCard icon={ListTodo} tone="indigo" label={isAr ? "إجمالي المهام" : "Total tasks"} value={selected.stats?.totalTasks || 0} />
          <StatCard icon={Layers} tone="sky" label={isAr ? "مهام مفتوحة" : "Open tasks"} value={selected.stats?.activeTasks || 0} />
          <StatCard
            icon={AlarmClock}
            tone={(selected.stats?.delayedTasks || 0) > 0 ? "red" : "zinc"}
            label={isAr ? "متأخرة" : "Overdue"}
            value={selected.stats?.delayedTasks || 0}
          />
          <StatCard icon={Users} tone="purple" label={isAr ? "الأعضاء" : "Members"} value={members.length} />
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
          {/* Members */}
          <Card className="xl:col-span-2 overflow-hidden">
            <CardHeader
              icon={Users}
              title={isAr ? `فريق العمل (${members.length})` : `Team (${members.length})`}
              subtitle={isAr ? "غيّر دور أي عضو مباشرة، أو أزله من الشركة." : "Change a member's role inline, or remove them."}
            />
            {members.length === 0 ? (
              <EmptyState icon={Users} title={isAr ? "لا يوجد أعضاء" : "No members"} />
            ) : (
              <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {members.map((m: any) => {
                  const memberUserId = m.userId?._id || m.userId;
                  const name = m.userId?.fullName || (isAr ? "مستخدم" : "User");
                  const isOwner = m.role === "owner";
                  return (
                    <li key={m._id} className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar src={m.userId?.avatarUrl} name={name} />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-zinc-900 dark:text-white truncate">{name}</p>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate" dir="ltr">
                            {m.userId?.email || ""}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {isOwner ? (
                          <span className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-xs font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-300 ring-1 ring-inset ring-amber-500/25">
                            <Crown className="h-3.5 w-3.5" />
                            {isAr ? "المالك" : "Owner"}
                          </span>
                        ) : (
                          <>
                            <select
                              value={m.role}
                              aria-label={isAr ? "الدور" : "Role"}
                              disabled={updateMemberRoleMutation.isPending}
                              onChange={(e) =>
                                updateMemberRoleMutation.mutate({ workspaceId: selected._id, userId: memberUserId, role: e.target.value })
                              }
                              className="h-8 px-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg text-sm text-zinc-800 dark:text-zinc-100 cursor-pointer focus:outline-hidden focus:ring-2 focus:ring-purple-500/25"
                            >
                              {ROLE_OPTIONS.map((r) => (
                                <option key={r.id} value={r.id}>
                                  {isAr ? r.ar : r.en}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => confirmRemoveMember(selected._id, memberUserId, name, selected.name)}
                              className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-zinc-400 hover:text-red-600 hover:bg-red-500/10 transition-colors cursor-pointer"
                              title={isAr ? "إزالة من الشركة" : "Remove from company"}
                            >
                              <UserMinus className="h-4 w-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <div className="space-y-5">
            {/* Departments */}
            <Card className="overflow-hidden">
              <CardHeader icon={Layers} iconClass="text-sky-500" title={isAr ? `الأقسام (${spaces.length})` : `Spaces (${spaces.length})`} />
              <div className="p-4 sm:p-5">
                {spaces.length === 0 ? (
                  <p className="text-sm text-zinc-500 dark:text-zinc-400">{isAr ? "لا توجد أقسام بعد." : "No spaces yet."}</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {spaces.map((sp: any) => (
                      <span
                        key={sp._id}
                        className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-sm font-medium text-zinc-700 dark:text-zinc-200"
                      >
                        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: sp.color || "#8b5cf6" }} />
                        {sp.name}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </Card>

            {/* Clients */}
            <Card className="overflow-hidden">
              <CardHeader
                icon={Briefcase}
                iconClass="text-emerald-500"
                title={isAr ? `مشاريع العملاء (${clients.length})` : `Client projects (${clients.length})`}
              />
              {clients.length === 0 ? (
                <p className="p-4 sm:p-5 text-sm text-zinc-500 dark:text-zinc-400">{isAr ? "لا توجد مشاريع عملاء." : "No client projects."}</p>
              ) : (
                <ul className="divide-y divide-zinc-100 dark:divide-zinc-800 max-h-80 overflow-y-auto">
                  {clients.map((cli: any) => {
                    const activeServices = cli.services?.filter((s: any) => s.isChecked).length || 0;
                    return (
                      <li key={cli._id} className="px-4 sm:px-5 py-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-zinc-900 dark:text-white truncate">{cli.clientName}</span>
                          <span className="text-xs text-purple-700 dark:text-purple-300 bg-purple-500/10 px-2 py-0.5 rounded-md shrink-0">
                            {activeServices} {isAr ? "خدمة مفعّلة" : "active services"}
                          </span>
                        </div>
                        {cli.description && <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 line-clamp-2">{cli.description}</p>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </div>
        </div>

        {/* Danger zone */}
        <div className="rounded-2xl border border-red-500/30 bg-red-500/5 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-red-500 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-red-700 dark:text-red-300">{isAr ? "منطقة الخطر" : "Danger zone"}</p>
              <p className="text-xs text-red-700/80 dark:text-red-300/70 mt-0.5">
                {isAr
                  ? "حذف الشركة يحذف كل أقسامها ومهامها ومشاريع عملائها نهائيًا، ولا يمكن التراجع عنه."
                  : "Deleting the company permanently removes all of its spaces, tasks and client projects."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => confirmDeleteWorkspace(selected._id, selected.name)}
            disabled={deleteWorkspaceMutation.isPending}
            className={btn.danger}
          >
            <Trash2 className="h-4 w-4" />
            <span>{isAr ? "حذف الشركة نهائيًا" : "Delete company"}</span>
          </button>
        </div>
      </div>
    );
  }

  /* ------------------------------ Companies list ----------------------------- */
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder={isAr ? "ابحث باسم الشركة أو المالك…" : "Search by company or owner…"}
          className="w-full sm:max-w-sm"
        />
        <span className="text-sm text-zinc-500 dark:text-zinc-400">
          {isAr ? `${filtered.length} شركة` : `${filtered.length} companies`}
        </span>
      </div>

      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={Building2}
            title={q ? (isAr ? "لا توجد نتائج" : "No results") : isAr ? "لا توجد شركات بعد" : "No companies yet"}
            hint={q ? (isAr ? "جرّب كلمة بحث أخرى." : "Try a different search.") : undefined}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((ws: any) => {
            const overdue = ws.stats?.delayedTasks || 0;
            return (
              <Card key={ws._id} className="flex flex-col hover:border-purple-400/50 dark:hover:border-purple-500/40 transition-colors">
                <button type="button" onClick={() => openCompany(ws._id)} className="text-start p-4 sm:p-5 flex-1 cursor-pointer group">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-10 w-10 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
                        <Building2 className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-base font-bold text-zinc-900 dark:text-white truncate">{ws.name}</h3>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                          {isAr ? "المالك:" : "Owner:"} {ws.owner?.fullName || "—"}
                        </p>
                      </div>
                    </div>
                    <ChevronLeft className="h-4 w-4 mt-1 text-zinc-300 dark:text-zinc-600 group-hover:text-purple-500 ltr:rotate-180 shrink-0" />
                  </div>

                  <div className="grid grid-cols-4 gap-2 mt-4">
                    {[
                      { label: isAr ? "الأعضاء" : "Members", value: ws.members?.length || 0, cls: "" },
                      { label: isAr ? "الأقسام" : "Spaces", value: ws.spaces?.length || 0, cls: "" },
                      { label: isAr ? "المهام" : "Tasks", value: ws.stats?.totalTasks || 0, cls: "" },
                      {
                        label: isAr ? "متأخرة" : "Overdue",
                        value: overdue,
                        cls: overdue > 0 ? "text-red-600 dark:text-red-400" : "",
                      },
                    ].map((it) => (
                      <div key={it.label} className="rounded-xl bg-zinc-50 dark:bg-zinc-800/50 px-2 py-2 text-center">
                        <p className={`text-base font-bold tabular-nums text-zinc-900 dark:text-white ${it.cls}`}>{it.value}</p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">{it.label}</p>
                      </div>
                    ))}
                  </div>
                </button>
                <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3 border-t border-zinc-100 dark:border-zinc-800">
                  <span className="text-xs text-zinc-500 dark:text-zinc-400">
                    {isAr ? "أُنشئت" : "Created"} {formatDate(ws.createdAt, isAr)}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => confirmDeleteWorkspace(ws._id, ws.name)}
                      disabled={deleteWorkspaceMutation.isPending}
                      className={`${btn.dangerIcon} h-8 w-8`}
                      title={isAr ? "حذف الشركة" : "Delete company"}
                      aria-label={isAr ? `حذف شركة ${ws.name}` : `Delete ${ws.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" onClick={() => navigate(`/w/${ws._id}`)} className={`${btn.secondary} h-8 px-3`}>
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>{isAr ? "فتح اللوحة" : "Open board"}</span>
                    </button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};
