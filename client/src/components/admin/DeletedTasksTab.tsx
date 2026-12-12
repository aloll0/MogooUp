import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Trash2,
  RotateCcw,
  Eye,
  X,
  Loader2,
  Building2,
  Layers,
  Briefcase,
  Users,
  CalendarDays,
  CheckSquare,
  FileText,
  Info,
  ChevronLeft,
  AlertTriangle,
} from "lucide-react";
import { taskflowService } from "../../services/taskflowService";
import { useToastStore } from "../../stores/useToastStore";
import { useConfirmStore } from "../../stores/useConfirmStore";
import { richTextToPlain, toSafeHtml } from "../../utils/richText";
import { columnLabel } from "../../utils/taskLabels";
import { Card, LoadingState, EmptyState, SearchInput, Avatar, Badge } from "./adminUi";
import { btn, selectCls, getStatusMeta, getPriorityMeta, formatDate, formatDateTime, formatRelative, errMsg } from "./adminUtils";

export const DeletedTasksTab: React.FC<{ isAr: boolean }> = ({ isAr }) => {
  const queryClient = useQueryClient();
  const [companyId, setCompanyId] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [inspectTask, setInspectTask] = useState<any | null>(null);

  const { data: companies = [] } = useQuery({
    queryKey: ["adminCompanies"],
    queryFn: taskflowService.getAdminCompanies,
  });

  const { data: deletedTasks = [], isLoading } = useQuery({
    queryKey: ["adminDeletedTasks", companyId],
    queryFn: () => taskflowService.getAdminDeletedTasks(companyId !== "all" ? companyId : undefined),
  });

  const restoreMutation = useMutation({
    mutationFn: taskflowService.restoreDeletedTask,
    onSuccess: (task: any) => {
      queryClient.invalidateQueries({ queryKey: ["adminDeletedTasks"] });
      queryClient.invalidateQueries({ queryKey: ["adminGlobalStats"] });
      queryClient.invalidateQueries({ queryKey: ["workspaceTasks"] });
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
      setInspectTask(null);
      useToastStore.getState().addToast(isAr ? `تمت استعادة «${task?.title || ""}» إلى مكانها` : `Restored "${task?.title || ""}"`, "success");
    },
    onError: (err: any) => useToastStore.getState().addToast(errMsg(err, isAr ? "تعذّرت استعادة المهمة" : "Failed to restore task"), "error"),
  });

  const purgeMutation = useMutation({
    mutationFn: taskflowService.permanentlyDeleteTask,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["adminDeletedTasks"] });
      queryClient.invalidateQueries({ queryKey: ["adminGlobalStats"] });
      setInspectTask(null);
      useToastStore.getState().addToast(isAr ? "تم حذف المهمة نهائيًا" : "Task permanently deleted", "success");
    },
    onError: (err: any) => useToastStore.getState().addToast(errMsg(err, isAr ? "تعذّر الحذف النهائي" : "Failed to delete task"), "error"),
  });

  const confirmPurge = async (task: any) => {
    const ok = await useConfirmStore.getState().show({
      title: isAr ? `حذف «${task.title}» نهائيًا؟` : `Permanently delete "${task.title}"?`,
      message: isAr
        ? "ستُمسح المهمة وكل بياناتها من قاعدة البيانات، ولا يمكن استعادتها بعد ذلك."
        : "The task and all of its data will be erased from the database and can't be recovered.",
      confirmText: isAr ? "نعم، احذف نهائيًا" : "Yes, delete forever",
      cancelText: isAr ? "إلغاء" : "Cancel",
    });
    if (ok) purgeMutation.mutate(task._id);
  };

  const q = search.trim().toLowerCase();
  const filtered = deletedTasks.filter((t: any) => {
    if (!q) return true;
    return [
      t.title,
      richTextToPlain(t.description),
      t.deletedBy?.fullName,
      t.workspaceId?.name,
      t.spaceId?.name,
      t.clientProjectId?.clientName,
      t.projectName,
    ].some((v) => (v || "").toLowerCase().includes(q));
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder={isAr ? "ابحث بعنوان المهمة أو من حذفها…" : "Search by title or who deleted it…"}
          className="w-full sm:max-w-sm"
        />
        <select value={companyId} onChange={(e) => setCompanyId(e.target.value)} className={`${selectCls} sm:w-56`} aria-label={isAr ? "الشركة" : "Company"}>
          <option value="all">{isAr ? "كل الشركات" : "All companies"}</option>
          {companies.map((c: any) => (
            <option key={c._id} value={c._id}>
              {c.name}
            </option>
          ))}
        </select>
        <span className="text-sm text-zinc-500 dark:text-zinc-400 sm:ms-auto">
          {isAr ? `${filtered.length} مهمة محذوفة` : `${filtered.length} deleted tasks`}
        </span>
      </div>

      <Card className="overflow-hidden">
        {isLoading ? (
          <LoadingState label={isAr ? "جاري تحميل المهام المحذوفة…" : "Loading deleted tasks…"} />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Trash2}
            title={q ? (isAr ? "لا توجد نتائج" : "No results") : isAr ? "لا توجد مهام محذوفة" : "Nothing in the trash"}
            hint={q ? undefined : isAr ? "عند حذف أي مهمة ستظهر هنا ويمكنك استعادتها." : "Deleted tasks show up here so you can restore them."}
          />
        ) : (
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {filtered.map((task: any) => {
              const snippet = richTextToPlain(task.description, isAr ? "[صورة]" : "[Image]");
              const assignees: any[] = Array.isArray(task.assignees) ? task.assignees : [];
              return (
                <li key={task._id} className="flex flex-col lg:flex-row lg:items-center gap-3 px-4 sm:px-5 py-4">
                  <button type="button" onClick={() => setInspectTask(task)} className="min-w-0 flex-1 text-start cursor-pointer group">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold text-zinc-900 dark:text-white group-hover:text-purple-700 dark:group-hover:text-purple-300">{task.title}</p>
                      <Badge meta={getStatusMeta(task.status)} isAr={isAr} />
                      <Badge meta={getPriorityMeta(task.priority)} isAr={isAr} />
                    </div>
                    {snippet && <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 line-clamp-1">{snippet}</p>}
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 flex items-center gap-1 flex-wrap">
                      <Building2 className="h-3.5 w-3.5 shrink-0" />
                      <span>{task.workspaceId?.name || "—"}</span>
                      {task.spaceId?.name && (
                        <>
                          <ChevronLeft className="h-3 w-3 ltr:rotate-180 opacity-60" />
                          <span className="inline-flex items-center gap-1">
                            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: task.spaceId.color || "#8b5cf6" }} />
                            {task.spaceId.name}
                          </span>
                        </>
                      )}
                      {task.listId?.name && (
                        <>
                          <ChevronLeft className="h-3 w-3 ltr:rotate-180 opacity-60" />
                          <span>{columnLabel(task.listId.name, isAr ? "ar" : "en")}</span>
                        </>
                      )}
                    </p>
                  </button>

                  <div className="flex items-center gap-4 lg:w-64 shrink-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <Avatar src={task.deletedBy?.avatarUrl} name={task.deletedBy?.fullName} size="sm" />
                      <div className="min-w-0 text-xs">
                        <p className="text-zinc-700 dark:text-zinc-200 truncate">
                          {isAr ? "حذفها" : "Deleted by"} <b>{task.deletedBy?.fullName || (isAr ? "النظام" : "System")}</b>
                        </p>
                        <p className="text-zinc-400" title={formatDateTime(task.deletedAt, isAr)}>
                          {formatRelative(task.deletedAt, isAr)}
                        </p>
                      </div>
                    </div>
                    {assignees.length > 0 && (
                      <div className="hidden sm:flex -space-x-1.5 rtl:space-x-reverse shrink-0" title={assignees.map((a) => a.fullName).join(", ")}>
                        {assignees.slice(0, 3).map((a: any, i: number) => (
                          <Avatar key={a._id || i} src={a.avatarUrl} name={a.fullName} size="sm" className="ring-2 ring-white dark:ring-zinc-900" />
                        ))}
                        {assignees.length > 3 && (
                          <span className="h-6 w-6 rounded-full bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 text-xs font-semibold flex items-center justify-center ring-2 ring-white dark:ring-zinc-900">
                            +{assignees.length - 3}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button type="button" onClick={() => setInspectTask(task)} className={btn.ghost}>
                      <Eye className="h-4 w-4" />
                      <span>{isAr ? "معاينة" : "Preview"}</span>
                    </button>
                    <button type="button" onClick={() => restoreMutation.mutate(task._id)} disabled={restoreMutation.isPending} className={btn.primary}>
                      <RotateCcw className="h-4 w-4" />
                      <span>{isAr ? "استعادة" : "Restore"}</span>
                    </button>
                    <span className="h-6 w-px bg-zinc-200 dark:bg-zinc-700 mx-0.5" aria-hidden />
                    <button
                      type="button"
                      onClick={() => confirmPurge(task)}
                      disabled={purgeMutation.isPending}
                      className={btn.dangerIcon}
                      title={isAr ? "حذف نهائي" : "Delete forever"}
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

      {/* Preview modal */}
      {inspectTask && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50" onClick={() => setInspectTask(null)}>
          <div
            className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 w-full max-w-2xl max-h-[90vh] rounded-2xl shadow-2xl flex flex-col text-start overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-zinc-100 dark:border-zinc-800 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-red-600 dark:text-red-400 inline-flex items-center gap-1">
                  <Trash2 className="h-3.5 w-3.5" />
                  {isAr ? "مهمة محذوفة" : "Deleted task"}
                </p>
                <h2 className="text-lg font-bold text-zinc-900 dark:text-white leading-7 mt-0.5">{inspectTask.title}</h2>
                <div className="flex items-center gap-1.5 flex-wrap mt-2">
                  <Badge meta={getStatusMeta(inspectTask.status)} isAr={isAr} />
                  <Badge meta={getPriorityMeta(inspectTask.priority)} isAr={isAr} />
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectTask(null)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5">
              <div className="flex items-start gap-3 p-3 rounded-xl bg-red-500/5 border border-red-500/20 text-sm">
                <Avatar src={inspectTask.deletedBy?.avatarUrl} name={inspectTask.deletedBy?.fullName} size="sm" className="mt-0.5" />
                <p className="text-zinc-700 dark:text-zinc-200">
                  {isAr ? "حذفها " : "Deleted by "}
                  <b>{inspectTask.deletedBy?.fullName || (isAr ? "النظام" : "System")}</b>
                  {inspectTask.deletedBy?.email && (
                    <span className="text-zinc-500 dark:text-zinc-400" dir="ltr">
                      {" "}
                      ({inspectTask.deletedBy.email})
                    </span>
                  )}
                  <span className="block text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">{formatDateTime(inspectTask.deletedAt, isAr)}</span>
                </p>
              </div>

              <section className="space-y-2">
                <h4 className="text-sm font-semibold text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5">
                  <FileText className="h-4 w-4 text-purple-500" />
                  {isAr ? "الوصف" : "Description"}
                </h4>
                <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-950/40 border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-800 dark:text-zinc-200 max-h-72 overflow-y-auto">
                  {inspectTask.description ? (
                    <div className="rich-content" dangerouslySetInnerHTML={{ __html: toSafeHtml(inspectTask.description) }} />
                  ) : (
                    <span className="text-zinc-400">{isAr ? "لا يوجد وصف." : "No description."}</span>
                  )}
                </div>
              </section>

              <section className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {[
                  { icon: Building2, label: isAr ? "الشركة" : "Company", value: inspectTask.workspaceId?.name || "—" },
                  { icon: Layers, label: isAr ? "القسم ← العمود" : "Space → Column", value: `${inspectTask.spaceId?.name || "—"} · ${inspectTask.listId?.name ? columnLabel(inspectTask.listId.name, isAr ? "ar" : "en") : "—"}` },
                  { icon: Briefcase, label: isAr ? "مشروع العميل" : "Client project", value: inspectTask.clientProjectId?.clientName || inspectTask.projectName || "—" },
                  {
                    icon: CalendarDays,
                    label: isAr ? "تاريخ التسليم" : "Due date",
                    value: inspectTask.dueDate ? formatDate(inspectTask.dueDate, isAr) : "—",
                  },
                ].map((row) => (
                  <div key={row.label} className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950/40 border border-zinc-200 dark:border-zinc-800">
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                      <row.icon className="h-3.5 w-3.5" />
                      {row.label}
                    </p>
                    <p className="text-sm font-semibold text-zinc-900 dark:text-white mt-1 truncate">{row.value}</p>
                  </div>
                ))}
              </section>

              <section className="space-y-2">
                <h4 className="text-sm font-semibold text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5">
                  <Users className="h-4 w-4 text-indigo-500" />
                  {isAr ? "المسؤولون" : "Assignees"}
                </h4>
                {Array.isArray(inspectTask.assignees) && inspectTask.assignees.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {inspectTask.assignees.map((a: any, i: number) => (
                      <span key={a._id || i} className="inline-flex items-center gap-2 h-9 ps-1 pe-3 rounded-full bg-zinc-100 dark:bg-zinc-800 text-sm text-zinc-800 dark:text-zinc-100">
                        <Avatar src={a.avatarUrl} name={a.fullName} size="sm" />
                        {a.fullName}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-zinc-500 dark:text-zinc-400">{isAr ? "لم تُسند لأحد." : "Unassigned."}</p>
                )}
                {inspectTask.reporterId?.fullName && (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {isAr ? "أنشأها" : "Created by"} {inspectTask.reporterId.fullName} · {formatDate(inspectTask.createdAt, isAr)}
                  </p>
                )}
              </section>

              {Array.isArray(inspectTask.checklist) && inspectTask.checklist.length > 0 && (
                <section className="space-y-2">
                  <h4 className="text-sm font-semibold text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5">
                    <CheckSquare className="h-4 w-4 text-emerald-500" />
                    {isAr ? "المهام الفرعية" : "Checklist"}
                    <span className="text-xs text-zinc-500 tabular-nums">
                      {inspectTask.checklist.filter((i: any) => i.isCompleted).length}/{inspectTask.checklist.length}
                    </span>
                  </h4>
                  <ul className="space-y-1.5">
                    {inspectTask.checklist.map((item: any, idx: number) => (
                      <li key={idx} className="flex items-center gap-2 text-sm">
                        <span
                          className={`h-4 w-4 rounded flex items-center justify-center border text-[10px] ${
                            item.isCompleted ? "bg-emerald-600 text-white border-emerald-600" : "border-zinc-300 dark:border-zinc-600 text-transparent"
                          }`}
                        >
                          ✓
                        </span>
                        <span className={item.isCompleted ? "line-through text-zinc-400" : "text-zinc-800 dark:text-zinc-200"}>{item.title}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {inspectTask.notes && (
                <section className="space-y-2">
                  <h4 className="text-sm font-semibold text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5">
                    <Info className="h-4 w-4 text-amber-500" />
                    {isAr ? "ملاحظات" : "Notes"}
                  </h4>
                  <p className="p-3 rounded-xl bg-amber-500/5 border border-amber-500/20 text-sm text-zinc-800 dark:text-zinc-200 whitespace-pre-wrap">
                    {inspectTask.notes}
                  </p>
                </section>
              )}
            </div>

            <div className="px-5 py-4 border-t border-zinc-100 dark:border-zinc-800 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3">
              <button type="button" onClick={() => confirmPurge(inspectTask)} disabled={purgeMutation.isPending} className={btn.danger}>
                <AlertTriangle className="h-4 w-4" />
                <span>{isAr ? "حذف نهائي" : "Delete forever"}</span>
              </button>
              <div className="flex items-center gap-2 sm:justify-end">
                <button type="button" onClick={() => setInspectTask(null)} className={btn.secondary}>
                  {isAr ? "إغلاق" : "Close"}
                </button>
                <button type="button" onClick={() => restoreMutation.mutate(inspectTask._id)} disabled={restoreMutation.isPending} className={btn.primary}>
                  {restoreMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
                  <span>{isAr ? "استعادة المهمة" : "Restore task"}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
