import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Check, Copy, Database, Eye, Link2, Plug, Unplug, Users, Activity, ShieldCheck, AlertTriangle } from "lucide-react";
import { api } from "../../services/api";
import { useToastStore } from "../../stores/useToastStore";
import { useConfirmStore } from "../../stores/useConfirmStore";
import { Card, CardHeader, LoadingState, EmptyState, SearchInput, Avatar } from "./adminUi";
import { btn, errMsg, formatDateTime, formatRelative } from "./adminUtils";

interface ClaudeUser {
  id: string;
  fullName: string;
  email: string;
  avatarUrl: string;
  isSystemAdmin: boolean;
  claudeAccess: boolean;
}
interface ClaudeConnection {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  clientName: string;
  connectedAt: string;
  lastUsedAt?: string;
}
interface ClaudeActivity {
  id: string;
  fullName: string;
  tool: string;
  ok: boolean;
  resultCount?: number;
  at: string;
}
interface ClaudeAdminData {
  mcpUrl: string;
  readonlyDatabase: boolean;
  users: ClaudeUser[];
  connections: ClaudeConnection[];
  activity: ClaudeActivity[];
}

const TOOL_LABEL: Record<string, { ar: string; en: string }> = {
  get_overview: { ar: "نظرة عامة", en: "Overview" },
  search_tasks: { ar: "بحث في المهام", en: "Task search" },
  get_task: { ar: "تفاصيل مهمة", en: "Task details" },
  get_change_history: { ar: "سجل التعديلات", en: "Change history" },
  list_deleted_tasks: { ar: "المهام المحذوفة", en: "Deleted tasks" },
  get_status_timeline: { ar: "تنقّل الحالات والتأخير", en: "Status timeline" },
  list_clients: { ar: "العملاء", en: "Clients" },
  get_client: { ar: "تفاصيل عميل", en: "Client details" },
  list_employees: { ar: "الموظفون", en: "Employees" },
  get_employee_report: { ar: "تقرير موظف", en: "Employee report" },
};

/** On/off switch (a real checkbox, so it works with the keyboard and screen readers). */
const Toggle: React.FC<{ checked: boolean; disabled?: boolean; onChange: (v: boolean) => void; label: string }> = ({ checked, disabled, onChange, label }) => (
  <label className={`relative inline-flex items-center shrink-0 ${disabled ? "opacity-50 cursor-wait" : "cursor-pointer"}`} title={label}>
    <input type="checkbox" className="peer sr-only" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} aria-label={label} />
    <span className="h-6 w-11 rounded-full bg-zinc-200 dark:bg-zinc-700 transition-colors peer-checked:bg-purple-600 peer-focus-visible:ring-2 peer-focus-visible:ring-purple-500/40" />
    <span className="absolute start-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5 rtl:peer-checked:-translate-x-5" />
  </label>
);

export const ClaudeTab: React.FC<{ isAr: boolean }> = ({ isAr }) => {
  const tr = (ar: string, en: string) => (isAr ? ar : en);
  const queryClient = useQueryClient();
  const toast = useToastStore.getState().addToast;
  const [search, setSearch] = useState("");
  const [copied, setCopied] = useState(false);
  const [pendingUser, setPendingUser] = useState<string | null>(null);

  const { data, isLoading } = useQuery<ClaudeAdminData>({
    queryKey: ["adminClaude"],
    queryFn: async () => (await api.get("/admin/claude")).data.data,
  });

  const accessMutation = useMutation({
    mutationFn: async ({ userId, enabled }: { userId: string; enabled: boolean }) =>
      (await api.put(`/admin/claude/access/${userId}`, { enabled })).data.data,
    onMutate: ({ userId }) => setPendingUser(userId),
    onSettled: () => setPendingUser(null),
    onSuccess: (_res, { enabled }) => {
      queryClient.invalidateQueries({ queryKey: ["adminClaude"] });
      toast(enabled ? tr("تم السماح بربط Claude", "Claude access turned on") : tr("تم إيقاف ربط Claude وفصل أي اتصال", "Claude access turned off and disconnected"), "success");
    },
    onError: (err: unknown) => toast(errMsg(err, tr("تعذّر الحفظ", "Could not save")), "error"),
  });

  const disconnectMutation = useMutation({
    mutationFn: async (id: string) => (await api.delete(`/admin/claude/connections/${id}`)).data.data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["adminClaude"] });
      toast(tr("تم فصل الاتصال", "Disconnected"), "success");
    },
    onError: (err: unknown) => toast(errMsg(err, tr("تعذّر فصل الاتصال", "Could not disconnect")), "error"),
  });

  if (isLoading || !data) return <LoadingState label={tr("جارٍ التحميل...", "Loading...")} />;

  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(data.mcpUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast(tr("انسخ الرابط يدويًا", "Copy the link manually"), "error");
    }
  };

  const setAccess = async (u: ClaudeUser, enabled: boolean) => {
    if (!enabled && data.connections.some((c) => c.userId === u.id)) {
      const ok = await useConfirmStore.getState().show({
        title: tr("إيقاف ربط Claude", "Turn off Claude access"),
        message: tr(
          `سيتوقف Claude عن قراءة بيانات ${u.fullName} فورًا، وسيُفصل أي اتصال قائم.`,
          `Claude will stop reading data as ${u.fullName} right away, and any live connection is cut.`
        ),
        confirmText: tr("إيقاف", "Turn off"),
        cancelText: tr("إلغاء", "Cancel"),
        type: "danger",
      });
      if (!ok) return;
    }
    accessMutation.mutate({ userId: u.id, enabled });
  };

  const disconnect = async (c: ClaudeConnection) => {
    const ok = await useConfirmStore.getState().show({
      title: tr("فصل الاتصال", "Disconnect"),
      message: tr(
        `سيُفصل ${c.clientName} عن حساب ${c.fullName} فورًا. يستطيع الربط من جديد لاحقًا ما دام مسموحًا له.`,
        `${c.clientName} is disconnected from ${c.fullName} right away. They can connect again later while access stays on.`
      ),
      confirmText: tr("فصل", "Disconnect"),
      cancelText: tr("إلغاء", "Cancel"),
      type: "danger",
    });
    if (ok) disconnectMutation.mutate(c.id);
  };

  const q = search.trim().toLowerCase();
  const users = [...data.users]
    .filter((u) => !q || u.fullName.toLowerCase().includes(q) || u.email.toLowerCase().includes(q))
    .sort((a, b) => Number(b.claudeAccess) - Number(a.claudeAccess) || a.fullName.localeCompare(b.fullName));
  const allowedCount = data.users.filter((u) => u.claudeAccess).length;

  const steps = [
    tr("اضغط «نسخ» وأرسل الرابط للشخص المسموح له.", "Press “Copy” and send the link to the allowed person."),
    tr("في Claude: الإعدادات ← Connectors ← Add custom connector، والصق الرابط ثم اضغط Connect.", "In Claude: Settings → Connectors → Add custom connector, paste the link, then press Connect."),
    tr("تفتح صفحة دخول عرب برو: يسجّل دخوله بحسابه ثم يضغط «اسمح».", "The Arab Pro sign-in page opens: they sign in with their account, then press “Allow”."),
    tr("خلاص. يكتب في Claude مثلًا: «اعمل لي تقرير بشغل الأسبوع لكل موظف».", "Done. In Claude they can ask, e.g. “Write a report of this week's work per employee”."),
  ];

  return (
    <div className="space-y-4">
      {/* Link + how to connect */}
      <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
        <Card>
          <CardHeader
            icon={Link2}
            title={tr("رابط الربط", "Connection link")}
            subtitle={tr("رابط واحد للجميع. الدخول به يحتاج حسابًا مسموحًا له.", "One link for everyone. Using it needs an allowed account.")}
          />
          <div className="p-4 sm:p-5 space-y-4">
            <div className="flex items-stretch gap-2">
              <code dir="ltr" className="flex-1 min-w-0 truncate rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3.5 py-2.5 text-sm font-mono text-zinc-800 dark:text-zinc-100 select-all">
                {data.mcpUrl}
              </code>
              <button type="button" onClick={copyUrl} className={`${btn.primary} h-auto`}>
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? tr("تم النسخ", "Copied") : tr("نسخ", "Copy")}
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-500/25 dark:text-emerald-300">
                <Eye className="h-3.5 w-3.5" />
                {tr("قراءة فقط: لا تعديل ولا حذف", "Read only: no edits, no deletes")}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-purple-500/10 px-2.5 py-1 text-xs font-semibold text-purple-700 ring-1 ring-inset ring-purple-500/25 dark:text-purple-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                {tr("كل شخص يرى ما يراه في المنصة فقط", "Each person sees only what they see on the platform")}
              </span>
              {data.readonlyDatabase ? (
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-500/25 dark:text-emerald-300">
                  <Database className="h-3.5 w-3.5" />
                  {tr("مستخدم قاعدة بيانات للقراءة فقط", "Read-only database user")}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-700 ring-1 ring-inset ring-amber-500/25 dark:text-amber-300">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {tr("مستخدم القراءة فقط في قاعدة البيانات لم يُضبط بعد", "Read-only database user not set up yet")}
                </span>
              )}
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader icon={Plug} title={tr("طريقة الربط (مرة واحدة)", "How to connect (once)")} />
          <ol className="p-4 sm:p-5 space-y-3">
            {steps.map((s, i) => (
              <li key={i} className="flex items-start gap-3 text-sm text-zinc-700 dark:text-zinc-300">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-purple-600 text-xs font-bold text-white tabular-nums">{i + 1}</span>
                <span className="leading-6">{s}</span>
              </li>
            ))}
          </ol>
        </Card>
      </div>

      {/* Who may connect */}
      <Card>
        <CardHeader
          icon={Users}
          title={tr("من يُسمح له بربط Claude", "Who may connect Claude")}
          subtitle={tr(`${allowedCount} مسموح لهم. غير المسموح له لا يستطيع الربط حتى لو معه الرابط.`, `${allowedCount} allowed. Anyone else cannot connect, even with the link.`)}
          actions={<SearchInput value={search} onChange={setSearch} placeholder={tr("ابحث بالاسم أو الإيميل", "Search name or email")} className="w-56 hidden sm:block" />}
        />
        <div className="p-3 sm:hidden">
          <SearchInput value={search} onChange={setSearch} placeholder={tr("ابحث بالاسم أو الإيميل", "Search name or email")} />
        </div>
        {users.length === 0 ? (
          <EmptyState icon={Users} title={tr("لا يوجد أحد بهذا الاسم", "Nobody matches")} />
        ) : (
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800 max-h-[420px] overflow-y-auto">
            {users.map((u) => (
              <li key={u.id} className="flex items-center gap-3 px-4 sm:px-5 py-2.5">
                <Avatar src={u.avatarUrl} name={u.fullName} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-zinc-900 dark:text-white">
                    {u.fullName}
                    {u.isSystemAdmin && (
                      <span className="ms-2 rounded-md bg-purple-500/10 px-1.5 py-0.5 text-[10px] font-bold text-purple-700 dark:text-purple-300">{tr("مشرف عام", "Super admin")}</span>
                    )}
                  </p>
                  <p dir="ltr" className="truncate text-xs text-zinc-500 text-start">{u.email}</p>
                </div>
                <Toggle
                  checked={u.claudeAccess}
                  disabled={pendingUser === u.id}
                  onChange={(v) => setAccess(u, v)}
                  label={tr(`السماح لـ ${u.fullName} بربط Claude`, `Allow ${u.fullName} to connect Claude`)}
                />
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Live connections */}
        <Card>
          <CardHeader icon={Bot} title={tr("الاتصالات الحالية", "Live connections")} subtitle={tr("كل جهاز Claude مربوط بحساب.", "Every Claude connected to an account.")} />
          {data.connections.length === 0 ? (
            <EmptyState icon={Unplug} title={tr("لا يوجد اتصال بعد", "No connections yet")} hint={tr("يظهر هنا من يربط Claude بعد أن يضغط «اسمح».", "People show up here after they press “Allow”.")} />
          ) : (
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {data.connections.map((c) => (
                <li key={c.id} className="flex items-center gap-3 px-4 sm:px-5 py-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-purple-500/10">
                    <Bot className="h-4.5 w-4.5 text-purple-600 dark:text-purple-400" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-zinc-900 dark:text-white">
                      {c.fullName} <span className="font-normal text-zinc-500">· {c.clientName}</span>
                    </p>
                    <p className="truncate text-xs text-zinc-500">
                      {tr("ربط", "Connected")} {formatDateTime(c.connectedAt, isAr)} · {tr("آخر استخدام", "Last used")} {formatRelative(c.lastUsedAt, isAr)}
                    </p>
                  </div>
                  <button type="button" onClick={() => disconnect(c)} disabled={disconnectMutation.isPending} className={btn.danger}>
                    <Unplug className="h-4 w-4" />
                    {tr("فصل", "Disconnect")}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* Recent activity */}
        <Card>
          <CardHeader icon={Activity} title={tr("آخر ما طلبه Claude", "What Claude read recently")} subtitle={tr("آخر 30 طلبًا، يُحفظ السجل 90 يومًا.", "Last 30 requests; kept for 90 days.")} />
          {data.activity.length === 0 ? (
            <EmptyState icon={Activity} title={tr("لا يوجد نشاط بعد", "No activity yet")} />
          ) : (
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-800 max-h-[360px] overflow-y-auto">
              {data.activity.map((a) => (
                <li key={a.id} className="flex items-center gap-3 px-4 sm:px-5 py-2.5 text-sm">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${a.ok ? "bg-emerald-500" : "bg-red-500"}`} />
                  <span className="min-w-0 flex-1 truncate text-zinc-700 dark:text-zinc-300">
                    <span className="font-semibold text-zinc-900 dark:text-white">{a.fullName}</span>
                    {" · "}
                    {TOOL_LABEL[a.tool] ? (isAr ? TOOL_LABEL[a.tool].ar : TOOL_LABEL[a.tool].en) : a.tool}
                    {typeof a.resultCount === "number" && <span className="text-zinc-500"> ({a.resultCount})</span>}
                  </span>
                  <span className="shrink-0 text-xs text-zinc-500">{formatRelative(a.at, isAr)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
};
