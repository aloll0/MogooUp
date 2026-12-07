import React, { useState } from "react";
import { Check, X, KeyRound, Loader2, Building2, Layers, ListTodo } from "lucide-react";
import type { AccessRequest } from "../services/taskflowService";
import { usePendingAccessRequests, useAccessRequestActions } from "../hooks/useAccessRequests";
import { UserAvatar } from "./UserAvatar";
import { formatRelativeTime, roleLabel } from "../utils/taskLabels";

const ROLES = ["member", "manager", "admin", "guest"] as const;

/**
 * Pending "let me see this task" requests from shared task links.
 * Renders nothing when there are none, so it can sit on top of any page.
 */
export const AccessRequestsPanel: React.FC<{ isAr: boolean; workspaceId?: string; compact?: boolean; className?: string }> = ({
  isAr,
  workspaceId,
  compact = false,
  className = "",
}) => {
  const lang = isAr ? "ar" : "en";
  const tr = (ar: string, en: string) => (isAr ? ar : en);
  const { data = [] } = usePendingAccessRequests();
  const { approve, reject } = useAccessRequestActions(isAr);
  const [roles, setRoles] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const requests = (data as AccessRequest[]).filter((r) => !workspaceId || r.workspaceId?._id === workspaceId);
  if (requests.length === 0) return null;

  const run = async (id: string, fn: () => Promise<unknown>) => {
    setBusyId(id);
    try {
      await fn();
    } catch {
      // toast handled by the mutation
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className={`rounded-2xl border border-amber-500/30 bg-amber-500/[0.06] overflow-hidden ${className}`}>
      <header className="flex items-center gap-2 px-4 py-3 border-b border-amber-500/20">
        <KeyRound className="h-4 w-4 text-amber-500" />
        <h3 className="text-sm font-bold text-zinc-900 dark:text-white">{tr("طلبات الوصول", "Access requests")}</h3>
        <span className="text-[11px] font-bold px-1.5 py-0.5 rounded-md bg-amber-500 text-black tabular-nums">{requests.length}</span>
        {!compact && (
          <span className="ms-auto text-xs text-zinc-500 dark:text-zinc-400 hidden sm:inline">
            {tr("أشخاص فتحوا رابط مهمة ويطلبون الدخول", "People who opened a task link and asked to get in")}
          </span>
        )}
      </header>
      <ul className="divide-y divide-amber-500/15">
        {requests.map((r) => {
          const role = roles[r._id] || "member";
          const isBusy = busyId === r._id;
          return (
            <li key={r._id} className={`px-4 py-3 flex ${compact ? "flex-col" : "flex-col lg:flex-row lg:items-center"} gap-3`}>
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <UserAvatar url={r.userId?.avatarUrl} name={r.userId?.fullName} seed={r.userId?._id} size="md" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-zinc-900 dark:text-white truncate">
                    {r.userId?.fullName || tr("مستخدم محذوف", "Deleted user")}
                    <span className="ms-2 text-xs font-normal text-zinc-500 dark:text-zinc-400" dir="ltr">
                      {r.userId?.email}
                    </span>
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-600 dark:text-zinc-300">
                    {r.taskId && (
                      <span className="inline-flex items-center gap-1 min-w-0">
                        <ListTodo className="h-3.5 w-3.5 text-purple-500 shrink-0" />
                        <span className="truncate max-w-[16rem]">{r.taskId.title}</span>
                      </span>
                    )}
                    {!workspaceId && r.workspaceId && (
                      <span className="inline-flex items-center gap-1">
                        <Building2 className="h-3.5 w-3.5 text-zinc-400" />
                        {r.workspaceId.name}
                      </span>
                    )}
                    {r.spaceId && (
                      <span className="inline-flex items-center gap-1">
                        <Layers className="h-3.5 w-3.5 text-sky-500" />
                        {r.spaceId.name}
                      </span>
                    )}
                    <span className="text-zinc-400">{formatRelativeTime(r.createdAt, lang)}</span>
                  </div>
                  {r.message && <p className="mt-1.5 text-xs text-zinc-600 dark:text-zinc-300 bg-white/60 dark:bg-black/30 rounded-lg px-2.5 py-1.5">“{r.message}”</p>}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {/* Only used when they aren't in the company yet */}
                <select
                  value={role}
                  onChange={(e) => setRoles((prev) => ({ ...prev, [r._id]: e.target.value }))}
                  aria-label={tr("الدور عند الانضمام", "Role if they join")}
                  title={tr("الدور إن لم يكن عضوًا في الشركة بعد", "Role if they aren't in the company yet")}
                  className="h-9 px-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-800 dark:text-zinc-100 cursor-pointer"
                >
                  {ROLES.map((rl) => (
                    <option key={rl} value={rl}>
                      {roleLabel(rl, lang)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => run(r._id, () => approve.mutateAsync({ id: r._id, role }))}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  {isBusy && approve.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                  {tr("موافقة", "Approve")}
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => run(r._id, () => reject.mutateAsync(r._id))}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-600 hover:text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  <X className="h-4 w-4" />
                  {tr("رفض", "Reject")}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
};
