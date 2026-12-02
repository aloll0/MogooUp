import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { History, Building2, Eye, ArrowLeft } from "lucide-react";
import { TaskQuickView } from "../TaskQuickView";
import { taskflowService } from "../../services/taskflowService";
import { Card, LoadingState, EmptyState, SearchInput, SegmentedControl, Avatar } from "./adminUi";
import { btn, selectCls, getActionMeta, getStatusMeta, getPriorityMeta, ENTITY_LABEL, fieldLabel, formatTime, formatDate, formatDateTime, dayBucketLabel } from "./adminUtils";
import { richTextToPlain } from "../../utils/richText";

const PAGE_SIZE = 40;

const formatValue = (key: string, val: any, isAr: boolean): string => {
  if (val === undefined || val === null || val === "") return isAr ? "فارغ" : "Empty";
  if (typeof val === "boolean") return val ? (isAr ? "نعم" : "Yes") : isAr ? "لا" : "No";
  if (key === "coverImage") return val ? (isAr ? "صورة" : "Image") : isAr ? "بدون" : "None";
  if (key === "status" && typeof val === "string") {
    const m = getStatusMeta(val);
    return isAr ? m.ar : m.en;
  }
  if (key === "priority" && typeof val === "string") {
    const m = getPriorityMeta(val);
    return isAr ? m.ar : m.en;
  }
  if (Array.isArray(val)) {
    if (key === "assignees") return val.length === 0 ? (isAr ? "بدون مسؤول" : "Nobody") : isAr ? `${val.length} مسؤول` : `${val.length} people`;
    return isAr ? `${val.length} عنصر` : `${val.length} items`;
  }
  if (typeof val === "string" && (/date/i.test(key) || /^\d{4}-\d{2}-\d{2}T/.test(val))) return formatDate(val, isAr);
  if (typeof val === "object") return isAr ? "(بيانات)" : "(data)";
  let str = String(val);
  if (key === "description" || str.includes("<") || str.includes("data:image")) str = richTextToPlain(str, isAr ? "[صورة]" : "[Image]");
  return str.length > 60 ? `${str.slice(0, 57)}…` : str;
};

export const AuditLogTab: React.FC<{ isAr: boolean }> = ({ isAr }) => {
  const [quickView, setQuickView] = useState<{ taskId: string; workspaceName?: string } | null>(null);
  const [companyId, setCompanyId] = useState("all");
  const [action, setAction] = useState("all");
  const [search, setSearch] = useState("");
  const [visible, setVisible] = useState(PAGE_SIZE);

  const { data: companies = [] } = useQuery({
    queryKey: ["adminCompanies"],
    queryFn: taskflowService.getAdminCompanies,
  });

  const { data: activities = [], isLoading } = useQuery({
    queryKey: ["adminGlobalActivities", companyId],
    queryFn: () => taskflowService.getGlobalActivities(companyId !== "all" ? companyId : undefined),
  });

  const countBy = (a: string) => activities.filter((x: any) => x.action === a).length;

  const q = search.trim().toLowerCase();
  const filtered = activities.filter((act: any) => {
    if (action !== "all" && act.action !== action) return false;
    if (!q) return true;
    return [act.userId?.fullName, act.details?.title, act.workspaceId?.name, act.entityType].some((v) => (v || "").toLowerCase().includes(q));
  });
  const shown = filtered.slice(0, visible);

  const groups: { label: string; items: any[] }[] = [];
  shown.forEach((act: any) => {
    const label = dayBucketLabel(act.createdAt, isAr);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.items.push(act);
    else groups.push({ label, items: [act] });
  });

  const resetPaging = () => setVisible(PAGE_SIZE);

  return (
    <div className="space-y-4">
      <div className="flex flex-col xl:flex-row xl:items-center gap-3">
        <SegmentedControl<string>
          value={action}
          onChange={(v) => {
            setAction(v);
            resetPaging();
          }}
          options={[
            { id: "all", label: isAr ? "الكل" : "All", count: activities.length },
            { id: "created", label: isAr ? "إنشاء" : "Created", count: countBy("created") },
            { id: "updated", label: isAr ? "تعديل" : "Updated", count: countBy("updated") },
            { id: "moved", label: isAr ? "نقل" : "Moved", count: countBy("moved") },
            { id: "deleted", label: isAr ? "حذف" : "Deleted", count: countBy("deleted") },
          ]}
        />
        <div className="flex flex-col sm:flex-row gap-3 xl:ms-auto">
          <select
            value={companyId}
            onChange={(e) => {
              setCompanyId(e.target.value);
              resetPaging();
            }}
            className={`${selectCls} sm:w-52`}
            aria-label={isAr ? "الشركة" : "Company"}
          >
            <option value="all">{isAr ? "كل الشركات" : "All companies"}</option>
            {companies.map((c: any) => (
              <option key={c._id} value={c._id}>
                {c.name}
              </option>
            ))}
          </select>
          <SearchInput
            value={search}
            onChange={(v) => {
              setSearch(v);
              resetPaging();
            }}
            placeholder={isAr ? "ابحث باسم الشخص أو المهمة…" : "Search person or task…"}
            className="w-full sm:w-72"
          />
        </div>
      </div>

      <Card className="overflow-hidden">
        {isLoading ? (
          <LoadingState label={isAr ? "جاري تحميل السجل…" : "Loading activity…"} />
        ) : filtered.length === 0 ? (
          <EmptyState icon={History} title={isAr ? "لا يوجد نشاط مطابق" : "No matching activity"} hint={isAr ? "غيّر الفلاتر أو كلمة البحث." : "Try other filters."} />
        ) : (
          <>
            {groups.map((g) => (
              <div key={g.label}>
                <p className="px-5 py-2 text-xs font-semibold text-zinc-500 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-900 border-y border-zinc-100 dark:border-zinc-800 first:border-t-0">
                  {g.label}
                </p>
                <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {g.items.map((act: any) => {
                    const meta = getActionMeta(act.action);
                    const entity = ENTITY_LABEL[act.entityType] || { ar: act.entityType, en: act.entityType };
                    const title = act.details?.title || act.entityTitle;
                    const changes = act.details?.changes || {};
                    const changeKeys = Object.keys(changes).filter((k) => {
                      if (act.action !== "created") return true;
                      const v = changes[k];
                      const val = v && typeof v === "object" && "new" in v ? v.new : v;
                      return val !== undefined && val !== null && val !== "";
                    });
                    const wsId = act.workspaceId?._id || act.workspaceId;
                    const clickable = act.entityType === "task" && act.action !== "deleted" && wsId && act.entityId;

                    return (
                      <li key={act._id} className="px-4 sm:px-5 py-3.5">
                        <div className="flex items-start gap-3">
                          <Avatar src={act.userId?.avatarUrl} name={act.userId?.fullName} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-3">
                              <p className="text-sm text-zinc-700 dark:text-zinc-200 leading-6">
                                <b className="font-semibold text-zinc-900 dark:text-white">{act.userId?.fullName || (isAr ? "النظام" : "System")}</b>{" "}
                                <span className={`inline-flex mx-1 px-1.5 rounded-md text-xs font-semibold ring-1 ring-inset align-middle ${meta.cls}`}>
                                  {isAr ? meta.ar : meta.en}
                                </span>
                                {isAr ? entity.ar : entity.en} {title && <b className="font-semibold text-zinc-900 dark:text-white">«{title}»</b>}
                              </p>
                              <span className="text-xs text-zinc-400 tabular-nums shrink-0 mt-1" title={formatDateTime(act.createdAt, isAr)}>
                                {formatTime(act.createdAt, isAr)}
                              </span>
                            </div>

                            <div className="flex items-center gap-3 flex-wrap mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                              {act.workspaceId?.name && (
                                <span className="inline-flex items-center gap-1">
                                  <Building2 className="h-3.5 w-3.5" />
                                  {act.workspaceId.name}
                                </span>
                              )}
                              {clickable && (
                                <button
                                  type="button"
                                  onClick={() => setQuickView({ taskId: String(act.entityId), workspaceName: act.workspaceId?.name })}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold text-purple-600 dark:text-purple-400 hover:bg-purple-500/10 cursor-pointer"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  {isAr ? "معاينة المهمة" : "Preview task"}
                                </button>
                              )}
                            </div>

                            {act.action !== "deleted" && changeKeys.length > 0 && (
                              <div className="mt-2 space-y-1">
                                {changeKeys.slice(0, 6).map((key) => {
                                  const item = changes[key];
                                  const isDiff = item !== null && typeof item === "object" && !Array.isArray(item) && ("old" in item || "new" in item);
                                  const newVal = isDiff ? item.new : item;
                                  const showOld = act.action !== "created" && isDiff;
                                  // Raw ObjectId references (list/space moves) aren't human readable
                                  if (/Id$/.test(key)) {
                                    return (
                                      <div key={key} className="flex items-center gap-2 text-xs">
                                        <span className="text-zinc-500 dark:text-zinc-400 min-w-20">{fieldLabel(key, isAr)}</span>
                                        <span className="text-zinc-700 dark:text-zinc-300">{isAr ? "تم التغيير" : "changed"}</span>
                                      </div>
                                    );
                                  }
                                  return (
                                    <div key={key} className="flex items-center gap-2 flex-wrap text-xs">
                                      <span className="text-zinc-500 dark:text-zinc-400 min-w-20">{fieldLabel(key, isAr)}</span>
                                      {showOld && (
                                        <>
                                          <span className="px-1.5 py-0.5 rounded bg-red-500/10 text-red-700 dark:text-red-300 line-through decoration-red-400/60">
                                            {formatValue(key, item.old, isAr)}
                                          </span>
                                          <ArrowLeft className="h-3 w-3 text-zinc-400 ltr:rotate-180 shrink-0" />
                                        </>
                                      )}
                                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold">
                                        {formatValue(key, newVal, isAr)}
                                      </span>
                                    </div>
                                  );
                                })}
                                {changeKeys.length > 6 && (
                                  <p className="text-xs text-zinc-400">
                                    {isAr ? `+ ${changeKeys.length - 6} تغييرات أخرى` : `+ ${changeKeys.length - 6} more changes`}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
            {filtered.length > visible && (
              <div className="p-4 border-t border-zinc-100 dark:border-zinc-800 flex justify-center">
                <button type="button" onClick={() => setVisible((v) => v + PAGE_SIZE)} className={btn.secondary}>
                  {isAr ? `عرض المزيد (${filtered.length - visible} متبقي)` : `Show more (${filtered.length - visible} left)`}
                </button>
              </div>
            )}
          </>
        )}
      </Card>

      {quickView && <TaskQuickView taskId={quickView.taskId} workspaceName={quickView.workspaceName} onClose={() => setQuickView(null)} />}
    </div>
  );
};
