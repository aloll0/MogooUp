import React from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { LayoutDashboard, Building2, UserCheck, BarChart3, Trash2, History, Users, Bot } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { taskflowService } from "../services/taskflowService";
import { OverviewTab } from "./admin/OverviewTab";
import { CompaniesTab } from "./admin/CompaniesTab";
import { UsersTab } from "./admin/UsersTab";
import { EmployeeReportsTab } from "./admin/EmployeeReportsTab";
import { DeletedTasksTab } from "./admin/DeletedTasksTab";
import { AuditLogTab } from "./admin/AuditLogTab";
import { MembersTab } from "./admin/MembersTab";
import { ClaudeTab } from "./admin/ClaudeTab";

export type AdminSubTab = "dashboard" | "companies" | "members" | "users" | "deleted" | "audit" | "employee-reports" | "claude";

interface AdminPanelProps {
  activeSubTab?: AdminSubTab;
}

interface TabDef {
  id: AdminSubTab;
  icon: LucideIcon;
  ar: string;
  en: string;
  descAr: string;
  descEn: string;
}

/** Labels are shared with the sidebar and the page header so the naming is identical everywhere. */
const ADMIN_TABS: TabDef[] = [
  {
    id: "dashboard",
    icon: LayoutDashboard,
    ar: "نظرة عامة",
    en: "Overview",
    descAr: "ملخص سريع لكل الشركات والمهام وأداء الفريق.",
    descEn: "A quick summary of every company, task and how the team is doing.",
  },
  {
    id: "companies",
    icon: Building2,
    ar: "الشركات",
    en: "Companies",
    descAr: "كل الشركات على المنصة. افتح أي شركة لإدارة فريقها أو الدخول إلى لوحة مهامها.",
    descEn: "Every company on the platform. Open one to manage its team or jump to its board.",
  },
  {
    id: "members",
    icon: Users,
    ar: "الأعضاء",
    en: "Members",
    descAr: "كل أعضاء الشركات في صفحة واحدة: المسمى الوظيفي، الدور، حجم الشغل، والملف الشخصي.",
    descEn: "Every company member on one page: position, role, workload and profile.",
  },
  {
    id: "users",
    icon: UserCheck,
    ar: "المستخدمون والحسابات",
    en: "Users & Accounts",
    descAr: "وافق على الحسابات الجديدة، أوقف الحسابات، وغيّر كلمات المرور وصلاحيات الإشراف.",
    descEn: "Approve new sign-ups, suspend accounts, reset passwords and manage super admins.",
  },
  {
    id: "employee-reports",
    icon: BarChart3,
    ar: "أداء الموظفين",
    en: "Employee Performance",
    descAr: "اختر موظفًا لترى مهامه ونسبة إنجازه وكل ما قام به خلال فترة محددة.",
    descEn: "Pick an employee to see their tasks, completion rate and everything they did in a period.",
  },
  {
    id: "deleted",
    icon: Trash2,
    ar: "المهام المحذوفة",
    en: "Deleted Tasks",
    descAr: "المهام التي حذفها أي شخص. عاين المهمة ثم استعِدها أو احذفها نهائيًا.",
    descEn: "Tasks anyone deleted. Preview a task, then restore it or delete it forever.",
  },
  {
    id: "audit",
    icon: History,
    ar: "سجل النشاط",
    en: "Activity Log",
    descAr: "كل تغيير حدث على المهام: من قام به، ومتى، وما الذي تغيّر بالضبط.",
    descEn: "Every change made to tasks: who did it, when, and exactly what changed.",
  },
  {
    id: "claude",
    icon: Bot,
    ar: "ربط Claude",
    en: "Claude connection",
    descAr: "اربط Claude بالمنصة ليكتب تقارير عن الشغل. قراءة فقط، ولمن تسمح له أنت فقط.",
    descEn: "Connect Claude to the platform so it can write work reports. Read only, and only for the people you allow.",
  },
];

export const AdminPanel: React.FC<AdminPanelProps> = ({ activeSubTab }) => {
  const navigate = useNavigate();
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";

  const activeTab: AdminSubTab = ADMIN_TABS.some((t) => t.id === activeSubTab) ? (activeSubTab as AdminSubTab) : "dashboard";
  const activeDef = ADMIN_TABS.find((t) => t.id === activeTab)!;

  // Users list is small and drives the "pending approvals" badge on every tab
  const { data: users = [] } = useQuery({
    queryKey: ["adminUsers"],
    queryFn: taskflowService.getAdminUsers,
  });
  const pendingCount = users.filter((u: any) => !u.isApproved).length;

  // Show the deleted-tasks count once the Deleted tab has loaded it (no extra request just for the badge)
  const { data: deletedCached } = useQuery({
    queryKey: ["adminDeletedTasks", "all"],
    queryFn: () => taskflowService.getAdminDeletedTasks(),
    enabled: false,
  });
  const deletedCount = Array.isArray(deletedCached) ? deletedCached.length : undefined;

  const badgeFor = (id: AdminSubTab): { value: number; tone: "amber" | "zinc" } | null => {
    if (id === "users" && pendingCount > 0) return { value: pendingCount, tone: "amber" };
    if (id === "deleted" && deletedCount) return { value: deletedCount, tone: "zinc" };
    return null;
  };

  return (
    <div className="p-3 sm:p-6 space-y-4 text-start w-full max-w-[1440px] mx-auto min-w-0">
      {/* Single, compact tab bar */}
      <nav
        role="tablist"
        aria-label={isAr ? "أقسام لوحة المشرف" : "Admin sections"}
        className="no-print flex items-center gap-1 p-1 rounded-2xl bg-white dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 overflow-x-auto [scrollbar-width:none]"
      >
        {ADMIN_TABS.map((tab) => {
          const active = tab.id === activeTab;
          const badge = badgeFor(tab.id);
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={active}
              type="button"
              onClick={() => navigate(`/admin?sub=${tab.id}`)}
              className={`relative inline-flex items-center gap-2 h-10 px-3.5 rounded-xl text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                active
                  ? "bg-purple-600 text-white shadow-sm"
                  : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{isAr ? tab.ar : tab.en}</span>
              {badge && (
                <span
                  className={`min-w-5 h-5 px-1.5 rounded-full text-xs font-bold tabular-nums inline-flex items-center justify-center ${
                    active
                      ? "bg-white/25 text-white"
                      : badge.tone === "amber"
                      ? "bg-amber-500 text-black"
                      : "bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-200"
                  }`}
                >
                  {badge.value}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <p className="no-print text-sm text-zinc-500 dark:text-zinc-400">{isAr ? activeDef.descAr : activeDef.descEn}</p>

      {activeTab === "dashboard" && <OverviewTab isAr={isAr} pendingCount={pendingCount} />}
      {activeTab === "companies" && <CompaniesTab isAr={isAr} />}
      {activeTab === "members" && <MembersTab isAr={isAr} />}
      {activeTab === "users" && <UsersTab isAr={isAr} />}
      {activeTab === "employee-reports" && <EmployeeReportsTab isAr={isAr} />}
      {activeTab === "deleted" && <DeletedTasksTab isAr={isAr} />}
      {activeTab === "audit" && <AuditLogTab isAr={isAr} />}
      {activeTab === "claude" && <ClaudeTab isAr={isAr} />}
    </div>
  );
};
