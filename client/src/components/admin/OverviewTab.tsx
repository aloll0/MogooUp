import React from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  Building2,
  Users,
  ListTodo,
  CheckCircle2,
  AlarmClock,
  UserCheck,
  ArrowLeft,
  TrendingUp,
  ChevronLeft,
} from "lucide-react";
import { taskflowService } from "../../services/taskflowService";
import { Card, CardHeader, StatCard, LoadingState, EmptyState, Avatar, ProgressBar } from "./adminUi";
import { btn } from "./adminUtils";

export const OverviewTab: React.FC<{ isAr: boolean; pendingCount: number }> = ({ isAr, pendingCount }) => {
  const navigate = useNavigate();

  const { data: stats, isLoading: isLoadingStats } = useQuery({
    queryKey: ["adminGlobalStats"],
    queryFn: taskflowService.getAdminStats,
  });

  const { data: performance = [], isLoading: isLoadingPerformance } = useQuery({
    queryKey: ["adminPerformance"],
    queryFn: taskflowService.getAdminPerformance,
  });

  const { data: companies = [], isLoading: isLoadingCompanies } = useQuery({
    queryKey: ["adminCompanies"],
    queryFn: taskflowService.getAdminCompanies,
  });

  const s = stats || { totalCompanies: 0, totalEmployees: 0, activeTasks: 0, completedToday: 0, delayedTasks: 0 };
  const dash = isLoadingStats ? "…" : undefined;

  const ranked = [...performance]
    .filter((p: any) => (p.assignedTasks || 0) > 0)
    .sort((a: any, b: any) => (b.assignedTasks || 0) - (a.assignedTasks || 0));
  const topPerformers = ranked.slice(0, 8);

  const sortedCompanies = [...companies].sort((a: any, b: any) => (b.stats?.totalTasks || 0) - (a.stats?.totalTasks || 0));
  const maxCompanyTasks = Math.max(1, ...sortedCompanies.map((c: any) => c.stats?.totalTasks || 0));

  return (
    <div className="space-y-5">
      {pendingCount > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <UserCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-amber-800 dark:text-amber-200">
                {isAr
                  ? `${pendingCount} ${pendingCount === 1 ? "حساب جديد ينتظر" : "حسابات جديدة تنتظر"} موافقتك`
                  : `${pendingCount} new account${pendingCount === 1 ? "" : "s"} waiting for your approval`}
              </p>
              <p className="text-xs text-amber-700/80 dark:text-amber-300/70">
                {isAr ? "لن يتمكن هؤلاء المستخدمون من الدخول حتى تتم الموافقة عليهم." : "These users can't sign in until you approve them."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate("/admin?sub=users&filter=pending")}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-black text-sm font-bold transition-colors cursor-pointer shrink-0"
          >
            <span>{isAr ? "مراجعة الطلبات" : "Review requests"}</span>
            <ArrowLeft className="h-4 w-4 ltr:rotate-180" />
          </button>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <StatCard
          icon={Building2}
          tone="purple"
          label={isAr ? "الشركات" : "Companies"}
          value={dash ?? s.totalCompanies}
          onClick={() => navigate("/admin?sub=companies")}
        />
        <StatCard
          icon={Users}
          tone="sky"
          label={isAr ? "المستخدمون" : "Users"}
          value={dash ?? s.totalEmployees}
          onClick={() => navigate("/admin?sub=users")}
        />
        <StatCard icon={ListTodo} tone="indigo" label={isAr ? "مهام مفتوحة" : "Open tasks"} value={dash ?? s.activeTasks} />
        <StatCard icon={CheckCircle2} tone="emerald" label={isAr ? "اكتملت اليوم" : "Completed today"} value={dash ?? s.completedToday} />
        <StatCard
          icon={AlarmClock}
          tone={s.delayedTasks > 0 ? "red" : "zinc"}
          label={isAr ? "متأخرة عن موعدها" : "Overdue"}
          value={dash ?? s.delayedTasks}
          hint={isAr ? "تجاوزت تاريخ التسليم" : "Past their due date"}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        {/* Team performance */}
        <Card className="xl:col-span-2 overflow-hidden">
          <CardHeader
            icon={TrendingUp}
            title={isAr ? "أداء الفريق" : "Team performance"}
            subtitle={isAr ? "أكثر الموظفين مهامًا. اضغط على أي موظف لفتح تقريره الكامل." : "Busiest people first. Click anyone to open their full report."}
            actions={
              ranked.length > topPerformers.length ? (
                <button type="button" onClick={() => navigate("/admin?sub=employee-reports")} className={btn.ghost}>
                  {isAr ? "عرض الكل" : "View all"}
                </button>
              ) : undefined
            }
          />

          {isLoadingPerformance ? (
            <LoadingState label={isAr ? "جاري حساب الأداء…" : "Calculating performance…"} />
          ) : topPerformers.length === 0 ? (
            <EmptyState icon={Users} title={isAr ? "لا توجد مهام مسندة بعد" : "No assigned tasks yet"} />
          ) : (
            <>
              <div className="hidden sm:grid grid-cols-12 gap-3 px-5 py-2 text-xs font-semibold text-zinc-500 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-900/60 border-b border-zinc-100 dark:border-zinc-800">
                <span className="col-span-4">{isAr ? "الموظف" : "Employee"}</span>
                <span className="col-span-5">{isAr ? "تقدم المهام" : "Task progress"}</span>
                <span className="col-span-2 text-center">{isAr ? "متوسط الإنجاز" : "Avg. time"}</span>
                <span className="col-span-1" />
              </div>
              <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {topPerformers.map((p: any) => {
                  const total = p.assignedTasks || 0;
                  const completed = p.completed || 0;
                  const delayed = p.delayed || 0;
                  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
                  return (
                    <li key={p.userId}>
                      <button
                        type="button"
                        onClick={() => navigate(`/admin?sub=employee-reports&user=${p.userId}`)}
                        className="w-full grid grid-cols-12 gap-3 items-center px-5 py-3 text-start hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors cursor-pointer group"
                      >
                        <div className="col-span-12 sm:col-span-4 flex items-center gap-3 min-w-0">
                          <Avatar src={p.avatarUrl} name={p.fullName} />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-zinc-900 dark:text-white truncate">{p.fullName}</p>
                            <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate" dir="ltr">
                              {p.email}
                            </p>
                          </div>
                        </div>
                        <div className="col-span-10 sm:col-span-5 space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-zinc-600 dark:text-zinc-300">
                              {isAr ? (
                                <>
                                  <b className="text-zinc-900 dark:text-white tabular-nums">{completed}</b> من{" "}
                                  <b className="tabular-nums">{total}</b> مكتملة
                                </>
                              ) : (
                                <>
                                  <b className="text-zinc-900 dark:text-white tabular-nums">{completed}</b> of{" "}
                                  <b className="tabular-nums">{total}</b> done
                                </>
                              )}
                              {delayed > 0 && (
                                <span className="text-red-600 dark:text-red-400 ms-2">
                                  · {delayed} {isAr ? "متأخرة" : "overdue"}
                                </span>
                              )}
                            </span>
                            <span className="font-bold text-zinc-900 dark:text-white tabular-nums">{pct}%</span>
                          </div>
                          <ProgressBar
                            total={total}
                            segments={[
                              { value: completed, className: "bg-emerald-500", label: isAr ? "مكتملة" : "Completed" },
                              { value: delayed, className: "bg-red-500", label: isAr ? "متأخرة" : "Overdue" },
                            ]}
                          />
                        </div>
                        <div className="col-span-2 sm:col-span-2 text-center">
                          <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-100 tabular-nums">
                            {p.avgCompletionHours ? `${p.avgCompletionHours}${isAr ? " س" : "h"}` : "—"}
                          </span>
                        </div>
                        <div className="hidden sm:flex col-span-1 justify-end">
                          <ChevronLeft className="h-4 w-4 text-zinc-300 dark:text-zinc-600 group-hover:text-purple-500 ltr:rotate-180" />
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <div className="flex items-center gap-4 px-5 py-2.5 border-t border-zinc-100 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  {isAr ? "مكتملة" : "Completed"}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-red-500" />
                  {isAr ? "متأخرة" : "Overdue"}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-zinc-300 dark:bg-zinc-700" />
                  {isAr ? "متبقية" : "Remaining"}
                </span>
                <span className="ms-auto hidden sm:inline">
                  {isAr ? "متوسط الإنجاز = متوسط الوقت الذي قضته المهمة المكتملة «قيد التنفيذ»" : "Avg. time = average time a finished task spent In Progress"}
                </span>
              </div>
            </>
          )}
        </Card>

        {/* Companies */}
        <Card className="overflow-hidden">
          <CardHeader
            icon={Building2}
            title={isAr ? "المهام حسب الشركة" : "Tasks by company"}
            subtitle={isAr ? "اضغط على شركة لعرض تفاصيلها" : "Click a company for details"}
          />
          {isLoadingCompanies ? (
            <LoadingState />
          ) : sortedCompanies.length === 0 ? (
            <EmptyState icon={Building2} title={isAr ? "لا توجد شركات" : "No companies yet"} />
          ) : (
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {sortedCompanies.map((c: any) => {
                const total = c.stats?.totalTasks || 0;
                const open = c.stats?.activeTasks || 0;
                const overdue = c.stats?.delayedTasks || 0;
                return (
                  <li key={c._id}>
                    <button
                      type="button"
                      onClick={() => navigate(`/admin?sub=companies&company=${c._id}`)}
                      className="w-full px-5 py-3 text-start hover:bg-zinc-50 dark:hover:bg-zinc-800/40 transition-colors cursor-pointer space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-zinc-900 dark:text-white truncate">{c.name}</span>
                        <span className="text-xs text-zinc-500 dark:text-zinc-400 shrink-0 tabular-nums">
                          {total} {isAr ? "مهمة" : "tasks"}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                        <div className="h-full rounded-full bg-purple-500" style={{ width: `${(total / maxCompanyTasks) * 100}%` }} />
                      </div>
                      <div className="flex items-center gap-3 text-xs text-zinc-500 dark:text-zinc-400">
                        <span>
                          {open} {isAr ? "مفتوحة" : "open"}
                        </span>
                        {overdue > 0 && (
                          <span className="text-red-600 dark:text-red-400">
                            {overdue} {isAr ? "متأخرة" : "overdue"}
                          </span>
                        )}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
};
