import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Users,
  CheckCircle2,
  Clock3,
  ShieldCheck,
  KeyRound,
  Trash2,
  Eye,
  EyeOff,
  X,
  Loader2,
  UserX,
  UserCheck,
  BarChart3,
} from "lucide-react";
import { taskflowService } from "../../services/taskflowService";
import { useAuth } from "../../contexts/AuthContext";
import { useToastStore } from "../../stores/useToastStore";
import { useConfirmStore } from "../../stores/useConfirmStore";
import { Card, LoadingState, EmptyState, SearchInput, SegmentedControl, Avatar } from "./adminUi";
import { btn, formatDate, errMsg } from "./adminUtils";

type UserFilter = "all" | "pending" | "active" | "admins";

export const UsersTab: React.FC<{ isAr: boolean }> = ({ isAr }) => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { user: me } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const filterParam = searchParams.get("filter") as UserFilter | null;
  const filter: UserFilter = filterParam && ["all", "pending", "active", "admins"].includes(filterParam) ? filterParam : "all";
  const [search, setSearch] = useState("");

  const [resetTarget, setResetTarget] = useState<any | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const setFilter = (f: UserFilter) => {
    const next = new URLSearchParams(searchParams);
    if (f === "all") next.delete("filter");
    else next.set("filter", f);
    setSearchParams(next, { replace: true });
  };

  const { data: users = [], isLoading } = useQuery({
    queryKey: ["adminUsers"],
    queryFn: taskflowService.getAdminUsers,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["adminUsers"] });
    queryClient.invalidateQueries({ queryKey: ["adminGlobalStats"] });
  };

  const approveMutation = useMutation({
    mutationFn: taskflowService.approveUser,
    onSuccess: (u) => {
      invalidate();
      useToastStore.getState().addToast(isAr ? `تم تفعيل حساب ${u?.fullName || ""}` : `${u?.fullName || "User"} approved`, "success");
    },
    onError: (err: any) => useToastStore.getState().addToast(errMsg(err, isAr ? "تعذّر تفعيل الحساب" : "Failed to approve user"), "error"),
  });

  const suspendMutation = useMutation({
    mutationFn: taskflowService.suspendUser,
    onSuccess: (u) => {
      invalidate();
      useToastStore.getState().addToast(isAr ? `تم إيقاف حساب ${u?.fullName || ""}` : `${u?.fullName || "User"} suspended`, "success");
    },
    onError: (err: any) => useToastStore.getState().addToast(errMsg(err, isAr ? "تعذّر إيقاف الحساب" : "Failed to suspend user"), "error"),
  });

  const toggleAdminMutation = useMutation({
    mutationFn: ({ userId, isSystemAdmin }: { userId: string; isSystemAdmin: boolean }) => taskflowService.toggleSystemAdmin(userId, isSystemAdmin),
    onSuccess: (u) => {
      invalidate();
      useToastStore
        .getState()
        .addToast(
          isAr ? (u?.isSystemAdmin ? "أصبح المستخدم مشرفًا عامًا" : "تمت إزالة صلاحية المشرف العام") : u?.isSystemAdmin ? "Promoted to super admin" : "Super admin access removed",
          "success"
        );
    },
    onError: (err: any) => useToastStore.getState().addToast(errMsg(err, isAr ? "تعذّر تغيير الصلاحية" : "Failed to update role"), "error"),
  });

  const deleteMutation = useMutation({
    mutationFn: (userId: string) => taskflowService.deleteUser(userId),
    onSuccess: (_, deletedId) => {
      queryClient.setQueryData(["adminUsers"], (old: any) => (Array.isArray(old) ? old.filter((u: any) => u._id !== deletedId) : []));
      invalidate();
      queryClient.invalidateQueries({ queryKey: ["adminCompanies"] });
      queryClient.invalidateQueries({ queryKey: ["workspaces"] });
      useToastStore.getState().addToast(isAr ? "تم حذف المستخدم نهائيًا" : "User deleted permanently", "success");
    },
    onError: (err: any) => useToastStore.getState().addToast(errMsg(err, isAr ? "تعذّر حذف المستخدم" : "Failed to delete user"), "error"),
  });

  const resetPasswordMutation = useMutation({
    mutationFn: ({ userId, password }: { userId: string; password: string }) => taskflowService.adminChangeUserPassword(userId, { newPassword: password }),
    onSuccess: () => {
      useToastStore.getState().addToast(isAr ? "تم تغيير كلمة المرور" : "Password reset", "success");
      closeReset();
    },
    onError: (err: any) => useToastStore.getState().addToast(errMsg(err, isAr ? "تعذّر تغيير كلمة المرور" : "Failed to reset password"), "error"),
  });

  const closeReset = () => {
    setResetTarget(null);
    setNewPassword("");
    setShowPassword(false);
  };

  const confirmSuspend = async (u: any) => {
    const ok = await useConfirmStore.getState().show({
      title: isAr ? `إيقاف حساب ${u.fullName}؟` : `Suspend ${u.fullName}?`,
      message: isAr
        ? "لن يتمكن من تسجيل الدخول حتى تعيد تفعيل حسابه. بياناته ومهامه ستبقى كما هي."
        : "They won't be able to sign in until you approve them again. Their data and tasks are kept.",
      confirmText: isAr ? "إيقاف الحساب" : "Suspend",
      cancelText: isAr ? "إلغاء" : "Cancel",
    });
    if (ok) suspendMutation.mutate(u._id);
  };

  const confirmToggleAdmin = async (u: any) => {
    const promote = !u.isSystemAdmin;
    const ok = await useConfirmStore.getState().show({
      title: promote
        ? isAr
          ? `جعل ${u.fullName} مشرفًا عامًا؟`
          : `Make ${u.fullName} a super admin?`
        : isAr
        ? `إزالة صلاحية المشرف العام من ${u.fullName}؟`
        : `Remove super admin from ${u.fullName}?`,
      message: promote
        ? isAr
          ? "المشرف العام يرى كل الشركات والمستخدمين ويمكنه حذفهم وتعديل صلاحياتهم."
          : "Super admins can see every company and user, and can delete or change them."
        : isAr
        ? "سيفقد الوصول إلى لوحة المشرف العام."
        : "They will lose access to the admin console.",
      confirmText: promote ? (isAr ? "نعم، اجعله مشرفًا" : "Yes, promote") : isAr ? "إزالة الصلاحية" : "Remove access",
      cancelText: isAr ? "إلغاء" : "Cancel",
    });
    if (ok) toggleAdminMutation.mutate({ userId: u._id, isSystemAdmin: promote });
  };

  const confirmDelete = async (u: any) => {
    const ok = await useConfirmStore.getState().show({
      title: isAr ? `حذف ${u.fullName} نهائيًا؟` : `Delete ${u.fullName} permanently?`,
      message: isAr
        ? "سيتم حذف الحساب وإزالته من كل الشركات والمهام المسندة إليه. لا يمكن التراجع عن ذلك."
        : "The account is removed from every company and task assignment. This cannot be undone.",
      confirmText: isAr ? "نعم، احذف نهائيًا" : "Yes, delete",
      cancelText: isAr ? "إلغاء" : "Cancel",
    });
    if (ok) deleteMutation.mutate(u._id);
  };

  const counts = {
    all: users.length,
    pending: users.filter((u: any) => !u.isApproved).length,
    active: users.filter((u: any) => u.isApproved).length,
    admins: users.filter((u: any) => u.isSystemAdmin).length,
  };

  const q = search.trim().toLowerCase();
  const filtered = users
    .filter((u: any) => {
      if (filter === "pending" && u.isApproved) return false;
      if (filter === "active" && !u.isApproved) return false;
      if (filter === "admins" && !u.isSystemAdmin) return false;
      if (!q) return true;
      return (u.fullName || "").toLowerCase().includes(q) || (u.email || "").toLowerCase().includes(q);
    })
    // Pending accounts first, then newest
    .sort((a: any, b: any) => {
      if (a.isApproved !== b.isApproved) return a.isApproved ? 1 : -1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <SegmentedControl<UserFilter>
          value={filter}
          onChange={setFilter}
          options={[
            { id: "all", label: isAr ? "الكل" : "All", count: counts.all },
            { id: "pending", label: isAr ? "بانتظار الموافقة" : "Pending approval", count: counts.pending },
            { id: "active", label: isAr ? "نشط" : "Active", count: counts.active },
            { id: "admins", label: isAr ? "مشرفون عامّون" : "Super admins", count: counts.admins },
          ]}
        />
        <SearchInput value={search} onChange={setSearch} placeholder={isAr ? "ابحث بالاسم أو البريد…" : "Search name or email…"} className="w-full lg:max-w-xs" />
      </div>

      <Card className="overflow-hidden">
        {isLoading ? (
          <LoadingState label={isAr ? "جاري تحميل المستخدمين…" : "Loading users…"} />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={filter === "pending" ? CheckCircle2 : Users}
            title={
              filter === "pending" && !q
                ? isAr
                  ? "لا توجد طلبات معلّقة — كل الحسابات مفعّلة"
                  : "No pending requests — everyone is approved"
                : isAr
                ? "لا يوجد مستخدمون مطابقون"
                : "No matching users"
            }
          />
        ) : (
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {filtered.map((u: any) => {
              const isMe = me?.id === u._id;
              return (
                <li
                  key={u._id}
                  className={`flex flex-col md:flex-row md:items-center gap-3 px-4 sm:px-5 py-3.5 ${!u.isApproved ? "bg-amber-500/[0.04]" : ""}`}
                >
                  {/* Identity */}
                  <div className="flex items-center gap-3 min-w-0 md:flex-1">
                    <Avatar src={u.avatarUrl} name={u.fullName} size="lg" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-semibold text-zinc-900 dark:text-white truncate">{u.fullName}</p>
                        {isMe && (
                          <span className="text-xs px-1.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400">
                            {isAr ? "أنت" : "You"}
                          </span>
                        )}
                        {u.isSystemAdmin && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold px-1.5 py-0.5 rounded-md bg-purple-500/10 text-purple-700 dark:text-purple-300 ring-1 ring-inset ring-purple-500/25">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            {isAr ? "مشرف عام" : "Super admin"}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate" dir="ltr">
                        {u.email}
                      </p>
                    </div>
                  </div>

                  {/* Status */}
                  <div className="flex items-center gap-3 md:w-56 shrink-0 text-xs">
                    {u.isApproved ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 ring-1 ring-inset ring-emerald-500/25">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {isAr ? "نشط" : "Active"}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-300 ring-1 ring-inset ring-amber-500/25">
                        <Clock3 className="h-3.5 w-3.5" />
                        {isAr ? "بانتظار الموافقة" : "Pending approval"}
                      </span>
                    )}
                    <span className="text-zinc-500 dark:text-zinc-400">
                      {isAr ? "سجّل" : "Joined"} {formatDate(u.createdAt, isAr)}
                    </span>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2 flex-wrap md:justify-end shrink-0">
                    {u.isApproved ? (
                      <button type="button" onClick={() => confirmSuspend(u)} disabled={isMe || suspendMutation.isPending} className={btn.secondary} title={isMe ? (isAr ? "لا يمكنك إيقاف حسابك" : "You can't suspend yourself") : undefined}>
                        <UserX className="h-4 w-4" />
                        <span>{isAr ? "إيقاف" : "Suspend"}</span>
                      </button>
                    ) : (
                      <button type="button" onClick={() => approveMutation.mutate(u._id)} disabled={approveMutation.isPending} className={btn.success}>
                        <UserCheck className="h-4 w-4" />
                        <span>{isAr ? "تفعيل الحساب" : "Approve"}</span>
                      </button>
                    )}
                    <button type="button" onClick={() => navigate(`/admin?sub=employee-reports&user=${u._id}`)} className={btn.ghost} title={isAr ? "تقرير الأداء" : "Performance report"}>
                      <BarChart3 className="h-4 w-4" />
                      <span className="hidden xl:inline">{isAr ? "التقرير" : "Report"}</span>
                    </button>
                    <button type="button" onClick={() => setResetTarget(u)} className={btn.ghost} title={isAr ? "تغيير كلمة المرور" : "Reset password"}>
                      <KeyRound className="h-4 w-4" />
                      <span className="hidden xl:inline">{isAr ? "كلمة المرور" : "Password"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => confirmToggleAdmin(u)}
                      disabled={isMe || toggleAdminMutation.isPending}
                      className={btn.ghost}
                      title={u.isSystemAdmin ? (isAr ? "إزالة صلاحية المشرف العام" : "Remove super admin") : isAr ? "جعله مشرفًا عامًا" : "Make super admin"}
                    >
                      <ShieldCheck className={`h-4 w-4 ${u.isSystemAdmin ? "text-purple-500" : ""}`} />
                      <span className="hidden xl:inline">{u.isSystemAdmin ? (isAr ? "إزالة الإشراف" : "Remove admin") : isAr ? "ترقية لمشرف" : "Make admin"}</span>
                    </button>
                    <span className="h-6 w-px bg-zinc-200 dark:bg-zinc-700 mx-0.5" aria-hidden />
                    <button
                      type="button"
                      onClick={() => confirmDelete(u)}
                      disabled={isMe || deleteMutation.isPending}
                      className={btn.dangerIcon}
                      title={isAr ? "حذف المستخدم نهائيًا" : "Delete user permanently"}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {/* Reset password modal */}
      {resetTarget && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 z-50" onClick={closeReset}>
          <div
            className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 w-full max-w-md rounded-2xl shadow-2xl text-start"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-100 dark:border-zinc-800">
              <h2 className="text-base font-bold text-zinc-900 dark:text-white flex items-center gap-2">
                <KeyRound className="h-4.5 w-4.5 text-purple-500" />
                {isAr ? "تغيير كلمة المرور" : "Reset password"}
              </h2>
              <button type="button" onClick={closeReset} className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newPassword.trim()) return;
                resetPasswordMutation.mutate({ userId: resetTarget._id, password: newPassword });
              }}
              className="p-5 space-y-4"
            >
              <div className="flex items-center gap-3 p-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/50">
                <Avatar src={resetTarget.avatarUrl} name={resetTarget.fullName} />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-zinc-900 dark:text-white truncate">{resetTarget.fullName}</p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate" dir="ltr">
                    {resetTarget.email}
                  </p>
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-zinc-700 dark:text-zinc-200">{isAr ? "كلمة المرور الجديدة" : "New password"}</label>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    autoFocus
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full h-10 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 ps-3 pe-10 text-sm text-zinc-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-purple-500/25 focus:border-purple-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute inset-y-0 end-0 px-3 flex items-center text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-100 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {isAr
                    ? "8 أحرف على الأقل، وتحتوي على حرف كبير وحرف صغير ورقم. سيتم تسجيل خروجه من كل الأجهزة."
                    : "At least 8 characters with an uppercase letter, a lowercase letter and a number. They'll be signed out everywhere."}
                </p>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={closeReset} className={btn.secondary}>
                  {isAr ? "إلغاء" : "Cancel"}
                </button>
                <button type="submit" disabled={resetPasswordMutation.isPending || !newPassword.trim()} className={btn.primary}>
                  {resetPasswordMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>{isAr ? "حفظ كلمة المرور" : "Save password"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
