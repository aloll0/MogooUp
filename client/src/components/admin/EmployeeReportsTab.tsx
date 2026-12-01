import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Printer,
  Users,
  ListTodo,
  CheckCircle2,
  Percent,
  Activity,
  ArrowUpRight,
  Building2,
  CalendarDays,
  Briefcase,
  ChevronLeft,
  AlertCircle,
} from "lucide-react";
import { taskflowService } from "../../services/taskflowService";
import { Card, CardHeader, LoadingState, EmptyState, SearchInput, SegmentedControl, StatCard, Avatar, Badge, ProgressBar } from "./adminUi";
import { btn, getStatusMeta, getPriorityMeta, getActionMeta, ENTITY_LABEL, fieldLabel, formatDate, formatTime, dayBucketLabel, isOverdue, taskPath } from "./adminUtils";

type Timeframe = "today" | "week" | "month";
type TaskFilter = "open" | "done" | "all";

const PRINT_CSS = `
@media print {
  body { background: white !important; color: black !important; }
  .no-print, aside, header, nav, button, input, select { display: none !important; }
  .print-section { display: block !important; position: absolute !important; inset-inline-start: 0 !important; top: 0 !important; width: 100% !important; background: white !important; color: black !important; padding: 12px !important; margin: 0 !important; }
  .print-grid { display: grid !important; grid-template-columns: 1fr 1fr !important; gap: 16px !important; }
  .print-section .max-h-\\[560px\\] { max-height: none !important; overflow: visible !important; }
  .print-section, .print-section * { color: black !important; border-color: #e4e4e7 !important; box-shadow: none !important; }
  .print-section [class*="bg-white"], .print-section [class*="dark:bg-zinc"] { background: white !important; }
}
`;

export const EmployeeReportsTab: React.FC<{ isAr: boolean }> = ({ isAr }) => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedUserId = searchParams.get("user");
  const [search, setSearch] = useState("");
  const [timeframe, setTimeframe] = useState<Timeframe>("month");
  const [taskFilter, setTaskFilter] = useState<TaskFilter>("open");

  const selectUser = (id: string | null) => {
    const next = new URLSearchParams(searchParams);
    if (id) next.set("user", id);
    else next.delete("user");
    setSearchParams(next);
  };

  const { data: users = [], isLoading: isLoadingUsers } = useQuery({
    queryKey: ["adminUsers"],
    queryFn: taskflowService.getAdminUsers,
  });

  const { data: performance = [] } = useQuery({
    queryKey: ["adminPerformance"],
    queryFn: taskflowService.getAdminPerformance,
    enabled: !selectedUserId,
  });

  const {
    data: report,
    isLoading: isLoadingReport,
    isError: isReportError,
  } = useQuery({
    queryKey: ["adminEmployeeReport", selectedUserId, timeframe],
    queryFn: () => taskflowService.getEmployeeReport(selectedUserId!, timeframe),
    enabled: !!selectedUserId,
  });

  const openTask = (e: React.MouseEvent, path: string) => {
    // Keep ctrl/cmd/middle-click working as a normal link
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    navigate(path);
  };

  /* --------------------------------- Picker --------------------------------- */
  if (!selectedUserId) {
    const perfById = new Map<string, any>(performance.map((p: any) => [String(p.userId), p]));
    const q = search.trim().toLowerCase();
    const list = users
      .filter((u: any) => !q || (u.fullName || "").toLowerCase().includes(q) || (u.email || "").toLowerCase().includes(q))
      .map((u: any) => ({ ...u, perf: perfById.get(String(u._id)) }))
      .sort((a: any, b: any) => (b.perf?.assignedTasks || 0) - (a.perf?.assignedTasks || 0));

    return (
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder={isAr ? "ابحث عن موظف بالاسم أو البريد…" : "Find an employee by name or email…"}
            className="w-full sm:max-w-sm"
          />
          <span className="text-sm text-zinc-500 dark:text-zinc-400">
            {isAr ? "اختر موظفًا لعرض تقريره" : "Pick an employee to open their report"}
          </span>
        </div>

        {isLoadingUsers ? (
          <LoadingState label={isAr ? "جاري تحميل الموظفين…" : "Loading employees…"} />
        ) : list.length === 0 ? (
          <Card>
            <EmptyState icon={Users} title={isAr ? "لا يوجد موظفون مطابقون" : "No matching employees"} />
          </Card>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {list.map((u: any) => {
              const total = u.perf?.assignedTasks || 0;
              const done = u.perf?.completed || 0;
              const overdue = u.perf?.delayed || 0;
              const pct = total > 0 ? Math.round((done / total) * 100) : 0;
              return (
                <button
                  key={u._id}
                  type="button"
                  onClick={() => selectUser(u._id)}
                  className="text-start bg-white dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 hover:border-purple-400/60 dark:hover:border-purple-500/50 hover:shadow-sm transition-all cursor-pointer group"
                >
                  <div className="flex items-center gap-3">
                    <Avatar src={u.avatarUrl} name={u.fullName} size="lg" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-zinc-900 dark:text-white truncate">{u.fullName}</p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate" dir="ltr">
                        {u.email}
                      </p>
                    </div>
                    <ChevronLeft className="h-4 w-4 text-zinc-300 dark:text-zinc-600 group-hover:text-purple-500 ltr:rotate-180 shrink-0" />
                  </div>
                  <div className="mt-3.5 space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-300">
                      <span>
                        {total === 0 ? (
                          isAr ? "لا توجد مهام مسندة" : "No assigned tasks"
                        ) : isAr ? (
                          <>
                            <b className="tabular-nums">{done}</b> من <b className="tabular-nums">{total}</b> مهمة مكتملة
                          </>
                        ) : (
                          <>
                            <b className="tabular-nums">{done}</b> of <b className="tabular-nums">{total}</b> tasks done
                          </>
                        )}
                        {overdue > 0 && (
                          <span className="text-red-600 dark:text-red-400 ms-1.5">
                            · {overdue} {isAr ? "متأخرة" : "overdue"}
                          </span>
                        )}
                      </span>
                      {total > 0 && <span className="font-bold tabular-nums text-zinc-900 dark:text-white">{pct}%</span>}
                    </div>
                    <ProgressBar
                      total={total}
                      segments={[
                        { value: done, className: "bg-emerald-500" },
                        { value: overdue, className: "bg-red-500" },
                      ]}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  /* --------------------------------- Report --------------------------------- */
  const tfLabel = (tf: Timeframe) =>
    tf === "today" ? (isAr ? "اليوم" : "Today") : tf === "week" ? (isAr ? "آخر 7 أيام" : "Last 7 days") : isAr ? "آخر 30 يومًا" : "Last 30 days";

  const tasks: any[] = report?.tasks || [];
  const activities: any[] = report?.activities || [];
  const openTasks = tasks.filter((t) => (t.status || "").toLowerCase() !== "done");
  const doneTasks = tasks.filter((t) => (t.status || "").toLowerCase() === "done");
  const shownTasks = taskFilter === "open" ? openTasks : taskFilter === "done" ? doneTasks : tasks;
  const assigned = report?.stats?.assignedTasksCount || 0;
  const completed = report?.stats?.completedTasksCount || 0;
  const rate = assigned > 0 ? Math.min(100, Math.round((completed / assigned) * 100)) : 0;

  // Group activities by day
  const groups: { label: string; items: any[] }[] = [];
  activities.forEach((act) => {
    const label = dayBucketLabel(act.createdAt, isAr);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.items.push(act);
    else groups.push({ label, items: [act] });
  });

  return (
    <div className="space-y-5 print-section">
      <style dangerouslySetInnerHTML={{ __html: PRINT_CSS }} />

      {/* Header / controls */}
      <Card className="p-4 sm:p-5 print-card">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => selectUser(null)}
              className="no-print h-9 w-9 shrink-0 inline-flex items-center justify-center rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
              title={isAr ? "كل الموظفين" : "All employees"}
            >
              <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
            </button>
            {report?.user ? (
              <>
                <Avatar src={report.user.avatarUrl} name={report.user.fullName} size="xl" />
                <div className="min-w-0">
                  <h2 className="text-lg font-bold text-zinc-900 dark:text-white truncate">{report.user.fullName}</h2>
                  <p className="text-sm text-zinc-500 dark:text-zinc-400 truncate" dir="ltr">
                    {report.user.email}
                  </p>
                  <p className="text-xs text-zinc-400 dark:text-zinc-500 mt-0.5">
                    {isAr ? "انضم في" : "Joined"} {formatDate(report.user.createdAt, isAr)}
                    <span className="hidden print:inline">
                      {" · "}
                      {isAr ? "الفترة:" : "Period:"} {tfLabel(timeframe)} · {isAr ? "تاريخ التقرير:" : "Report date:"} {formatDate(new Date(), isAr)}
                    </span>
                  </p>
                </div>
              </>
            ) : (
              <h2 className="text-lg font-bold text-zinc-900 dark:text-white">{isAr ? "تقرير الموظف" : "Employee report"}</h2>
            )}
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            <SegmentedControl<Timeframe>
              value={timeframe}
              onChange={setTimeframe}
              options={[
                { id: "today", label: tfLabel("today") },
                { id: "week", label: tfLabel("week") },
                { id: "month", label: tfLabel("month") },
              ]}
            />
            <button type="button" onClick={() => window.print()} className={btn.secondary} disabled={!report}>
              <Printer className="h-4 w-4" />
              <span>{isAr ? "طباعة / PDF" : "Print / PDF"}</span>
            </button>
          </div>
        </div>
      </Card>

      {isLoadingReport ? (
        <LoadingState label={isAr ? "جاري تحميل التقرير…" : "Loading report…"} />
      ) : isReportError || !report ? (
        <Card>
          <EmptyState
            icon={AlertCircle}
            title={isAr ? "تعذّر تحميل تقرير هذا الموظف" : "Couldn't load this employee's report"}
            action={
              <button type="button" onClick={() => selectUser(null)} className={btn.secondary}>
                {isAr ? "العودة لكل الموظفين" : "Back to all employees"}
              </button>
            }
          />
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard icon={ListTodo} tone="indigo" label={isAr ? "مهام أُسندت في الفترة" : "Assigned in period"} value={assigned} hint={tfLabel(timeframe)} />
            <StatCard icon={CheckCircle2} tone="emerald" label={isAr ? "مهام اكتملت في الفترة" : "Completed in period"} value={completed} hint={tfLabel(timeframe)} />
            <StatCard icon={Percent} tone="purple" label={isAr ? "نسبة الإنجاز" : "Completion rate"} value={`${rate}%`} />
            <StatCard icon={Activity} tone="sky" label={isAr ? "عمليات على النظام" : "Actions logged"} value={report.stats?.activitiesCount || 0} hint={tfLabel(timeframe)} />
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 print-grid">
            {/* Tasks */}
            <Card className="overflow-hidden flex flex-col print-card">
              <CardHeader
                icon={ListTodo}
                iconClass="text-indigo-500"
                title={isAr ? "المهام المسندة إليه" : "Assigned tasks"}
                subtitle={isAr ? "اضغط على أي مهمة لفتحها في لوحة المهام" : "Click any task to open it on the board"}
              />
              <div className="px-4 sm:px-5 pt-3 no-print">
                <SegmentedControl<TaskFilter>
                  value={taskFilter}
                  onChange={setTaskFilter}
                  options={[
                    { id: "open", label: isAr ? "مفتوحة" : "Open", count: openTasks.length },
                    { id: "done", label: isAr ? "مكتملة" : "Done", count: doneTasks.length },
                    { id: "all", label: isAr ? "الكل" : "All", count: tasks.length },
                  ]}
                />
              </div>

              {shownTasks.length === 0 ? (
                <EmptyState
                  icon={ListTodo}
                  title={
                    taskFilter === "open"
                      ? isAr
                        ? "لا توجد مهام مفتوحة"
                        : "No open tasks"
                      : taskFilter === "done"
                      ? isAr
                        ? "لا توجد مهام مكتملة"
                        : "No completed tasks"
                      : isAr
                      ? "لا توجد مهام مسندة"
                      : "No assigned tasks"
                  }
                />
              ) : (
                <ul className="p-3 sm:p-4 space-y-2 max-h-[560px] overflow-y-auto">
                  {shownTasks.map((task: any) => {
                    const path = taskPath(task.workspaceId, task._id, task.spaceId);
                    const overdue = isOverdue(task.dueDate, task.status);
                    return (
                      <li key={task._id}>
                        <a
                          href={path}
                          onClick={(e) => openTask(e, path)}
                          className="group block rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900 p-3.5 hover:border-purple-400/60 dark:hover:border-purple-500/50 hover:bg-white dark:hover:bg-zinc-800/60 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-purple-500"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <p className="text-sm font-semibold text-zinc-900 dark:text-white leading-6 group-hover:text-purple-700 dark:group-hover:text-purple-300">
                              {task.title}
                            </p>
                            <span className="no-print inline-flex items-center gap-1 text-xs font-semibold text-zinc-400 group-hover:text-purple-600 dark:group-hover:text-purple-400 shrink-0 mt-0.5">
                              <span className="hidden sm:inline">{isAr ? "فتح المهمة" : "Open task"}</span>
                              <ArrowUpRight className="h-4 w-4 rtl:-scale-x-100" />
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap mt-2">
                            <Badge meta={getStatusMeta(task.status)} isAr={isAr} />
                            <Badge meta={getPriorityMeta(task.priority)} isAr={isAr} />
                          </div>
                          <div className="flex items-center gap-x-4 gap-y-1 flex-wrap mt-2.5 text-xs text-zinc-500 dark:text-zinc-400">
                            {task.workspaceName && (
                              <span className="inline-flex items-center gap-1">
                                <Building2 className="h-3.5 w-3.5" />
                                {task.workspaceName}
                              </span>
                            )}
                            {task.clientName && (
                              <span className="inline-flex items-center gap-1">
                                <Briefcase className="h-3.5 w-3.5" />
                                {task.clientName}
                              </span>
                            )}
                            {task.dueDate && (
                              <span className={`inline-flex items-center gap-1 ${overdue ? "text-red-600 dark:text-red-400 font-semibold" : ""}`}>
                                <CalendarDays className="h-3.5 w-3.5" />
                                {overdue ? (isAr ? "متأخرة · " : "Overdue · ") : isAr ? "التسليم " : "Due "}
                                {formatDate(task.dueDate, isAr)}
                              </span>
                            )}
                          </div>
                        </a>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>

            {/* Activity */}
            <Card className="overflow-hidden flex flex-col print-card">
              <CardHeader
                icon={Activity}
                iconClass="text-sky-500"
                title={isAr ? "سجل النشاط" : "Activity"}
                subtitle={isAr ? `كل ما قام به خلال ${tfLabel(timeframe)}` : `Everything they did · ${tfLabel(timeframe)}`}
              />
              {activities.length === 0 ? (
                <EmptyState icon={Activity} title={isAr ? "لا يوجد نشاط في هذه الفترة" : "No activity in this period"} hint={isAr ? "جرّب فترة أطول." : "Try a longer period."} />
              ) : (
                <div className="max-h-[560px] overflow-y-auto">
                  {groups.map((g) => (
                    <div key={g.label}>
                      <p className="sticky top-0 z-[1] px-5 py-1.5 text-xs font-semibold text-zinc-500 dark:text-zinc-400 bg-zinc-50/95 dark:bg-zinc-900/95 backdrop-blur border-b border-zinc-100 dark:border-zinc-800">
                        {g.label}
                      </p>
                      <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                        {g.items.map((act: any) => {
                          const meta = getActionMeta(act.action);
                          const entity = ENTITY_LABEL[act.entityType] || { ar: act.entityType, en: act.entityType };
                          const title = act.details?.title || act.entityTitle;
                          const changedKeys = Object.keys(act.details?.changes || {});
                          const wsId = act.workspaceId?._id || act.workspaceId;
                          const clickable = act.entityType === "task" && act.action !== "deleted" && wsId && act.entityId;
                          const path = clickable ? taskPath(wsId, act.entityId) : "";
                          const body = (
                            <div className="flex items-start gap-3">
                              <span className={`mt-0.5 inline-flex px-2 py-0.5 rounded-md text-xs font-semibold ring-1 ring-inset shrink-0 ${meta.cls}`}>
                                {isAr ? meta.ar : meta.en}
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="text-sm text-zinc-700 dark:text-zinc-200 leading-6">
                                  {isAr ? `${meta.verbAr} ${entity.ar}` : `${meta.verbEn} ${entity.en}`}{" "}
                                  {title && <b className="font-semibold text-zinc-900 dark:text-white">«{title}»</b>}
                                </p>
                                {act.action === "updated" && changedKeys.length > 0 && (
                                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                                    {isAr ? "غيّر: " : "Changed: "}
                                    {changedKeys.map((k) => fieldLabel(k, isAr)).join(isAr ? "، " : ", ")}
                                  </p>
                                )}
                                {act.workspaceId?.name && (
                                  <p className="text-xs text-zinc-400 dark:text-zinc-500 mt-0.5 inline-flex items-center gap-1">
                                    <Building2 className="h-3 w-3" />
                                    {act.workspaceId.name}
                                  </p>
                                )}
                              </div>
                              <div className="flex flex-col items-end gap-1 shrink-0">
                                <span className="text-xs text-zinc-400 tabular-nums">{formatTime(act.createdAt, isAr)}</span>
                                {clickable && <ArrowUpRight className="no-print h-4 w-4 text-zinc-300 dark:text-zinc-600 group-hover:text-purple-500 rtl:-scale-x-100" />}
                              </div>
                            </div>
                          );
                          return (
                            <li key={act._id}>
                              {clickable ? (
                                <a
                                  href={path}
                                  onClick={(e) => openTask(e, path)}
                                  title={isAr ? "فتح المهمة" : "Open task"}
                                  className="group block px-5 py-3 hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors cursor-pointer"
                                >
                                  {body}
                                </a>
                              ) : (
                                <div className="px-5 py-3">{body}</div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
};
