import mongoose from "mongoose";
import { TaskModel } from "../task/task.model";
import { taskService } from "../task/task.service";
import { MembershipModel } from "../workspace/membership.model";
import { WorkspaceModel } from "../workspace/workspace.model";

/**
 * Builds what Nesr (the assistant) knows about the person asking: who they are,
 * their companies, and only the tasks they are already allowed to see.
 */

const STATUS_AR: Record<string, string> = {
  "to-do": "قيد الانتظار",
  todo: "قيد الانتظار",
  "in-progress": "قيد التنفيذ",
  review: "مراجعة",
  done: "مكتملة",
  delayed: "متأخرة",
  blocked: "معطّلة",
  cancelled: "ملغاة",
  rejected: "مرفوضة",
  "revision-requested": "مطلوب تعديل",
};
const PRIORITY_AR: Record<string, string> = { low: "منخفضة", medium: "متوسطة", high: "عالية", urgent: "عاجلة" };
const ROLE_AR: Record<string, string> = { owner: "مالك", admin: "مدير", manager: "مشرف", member: "عضو", guest: "ضيف" };
const CLOSED = new Set(["done", "cancelled", "rejected"]);

const MAX_TASKS = 60;
const TZ = "Africa/Cairo";

const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d); // YYYY-MM-DD

const idOf = (v: any): string => String(v?._id ?? v ?? "");

interface CompactTask {
  id: string;
  title: string;
  status: string;
  priority: string;
  due?: Date;
  spaceId: string;
  assignees: string[];
  mine: boolean;
  updatedAt?: Date;
}

const compact = (t: any, userId: string): CompactTask => {
  const assignees = (t.assignees || []).map((a: any) => ({ id: idOf(a), name: a?.fullName as string | undefined }));
  return {
    id: idOf(t),
    title: String(t.title || "").slice(0, 140),
    status: String(t.status || "to-do"),
    priority: String(t.priority || "medium"),
    due: t.dueDate ? new Date(t.dueDate) : undefined,
    spaceId: idOf(t.spaceId),
    assignees: assignees.map((a: { name?: string }) => a.name).filter(Boolean) as string[],
    mine: assignees.some((a: { id: string }) => a.id === userId),
    updatedAt: t.updatedAt ? new Date(t.updatedAt) : undefined,
  };
};

const describe = (t: CompactTask, today: string, spaceNames: Map<string, string>) => {
  const parts = [`[${STATUS_AR[t.status] || t.status}] ${t.title}`];
  parts.push(`الأولوية: ${PRIORITY_AR[t.priority] || t.priority}`);
  if (t.due) {
    const due = dayKey(t.due);
    const late = !CLOSED.has(t.status) && due < today;
    parts.push(`التسليم: ${due}${late ? " (متأخرة)" : due === today ? " (النهارده)" : ""}`);
  }
  const space = spaceNames.get(t.spaceId);
  if (space) parts.push(`القسم: ${space}`);
  if (t.assignees.length) parts.push(`المسؤولين: ${t.assignees.slice(0, 5).join("، ")}`);
  if (t.mine) parts.push("مُسندة لك");
  parts.push(`الرابط: /t/${t.id}`);
  return `- ${parts.join(" | ")}`;
};

/** Most useful first: open tasks of mine, then overdue, then nearest due date, then recently touched. */
const rank = (tasks: CompactTask[], today: string) =>
  [...tasks].sort((a, b) => {
    const score = (t: CompactTask) => {
      const open = !CLOSED.has(t.status);
      const late = open && t.due && dayKey(t.due) < today;
      return (open ? 0 : 4) + (t.mine ? 0 : 1) + (late ? 0 : 1);
    };
    const d = score(a) - score(b);
    if (d) return d;
    const ad = a.due ? a.due.getTime() : Infinity;
    const bd = b.due ? b.due.getTime() : Infinity;
    if (ad !== bd) return ad - bd;
    return (b.updatedAt?.getTime() || 0) - (a.updatedAt?.getTime() || 0);
  });

const summarize = (tasks: CompactTask[], today: string) => {
  const byStatus = new Map<string, number>();
  let overdue = 0;
  let dueToday = 0;
  for (const t of tasks) {
    byStatus.set(t.status, (byStatus.get(t.status) || 0) + 1);
    if (t.due && !CLOSED.has(t.status)) {
      const d = dayKey(t.due);
      if (d < today) overdue++;
      else if (d === today) dueToday++;
    }
  }
  const statusLine = [...byStatus.entries()].map(([s, n]) => `${STATUS_AR[s] || s}: ${n}`).join("، ");
  return `إجمالي ${tasks.length} مهمة (${statusLine || "لا يوجد"}) — متأخرة: ${overdue}، تسليمها النهارده: ${dueToday}`;
};

export async function buildUserContext(userId: string, workspaceId?: string): Promise<string> {
  const now = new Date();
  const today = dayKey(now);
  const todayLong = new Intl.DateTimeFormat("ar-EG", { timeZone: TZ, weekday: "long", year: "numeric", month: "long", day: "numeric" }).format(now);
  const lines: string[] = [`تاريخ النهارده: ${todayLong} (${today})، بتوقيت القاهرة.`];

  const user: any = await mongoose.model("User").findById(userId).select("fullName email jobTitle isSystemAdmin").lean();
  if (!user) return lines.join("\n");
  lines.push(
    `المستخدم اللي بيكلمك: ${user.fullName}${user.jobTitle ? ` — ${user.jobTitle}` : ""}${user.isSystemAdmin ? " (مشرف عام على النظام)" : ""}.`
  );

  const memberships: any[] = await MembershipModel.find({ userId: new mongoose.Types.ObjectId(userId), status: "active" })
    .select("workspaceId role")
    .lean();
  const wsIds = memberships.map((m) => m.workspaceId);
  const workspaces: any[] = await WorkspaceModel.find({ _id: { $in: wsIds } }).select("name").lean();
  const wsName = new Map(workspaces.map((w) => [String(w._id), String(w.name)]));
  if (memberships.length) {
    lines.push(
      `شركاته: ${memberships
        .filter((m) => wsName.has(String(m.workspaceId)))
        .map((m) => `${wsName.get(String(m.workspaceId))} (${ROLE_AR[m.role] || m.role})`)
        .join("، ")}.`
    );
  } else if (!user.isSystemAdmin) {
    lines.push("مش عضو في أي شركة لسه.");
  }

  // Tasks visible in the company that is open on screen (same rules as the board itself).
  let visible: any[] = [];
  let currentName = "";
  if (workspaceId && mongoose.isValidObjectId(workspaceId)) {
    try {
      visible = await taskService.getTasksByWorkspace(workspaceId, userId);
      currentName =
        wsName.get(workspaceId) || String(((await WorkspaceModel.findById(workspaceId).select("name").lean()) as any)?.name || "");
    } catch {
      visible = [];
    }
  }

  // Plus everything assigned to them in any company.
  const assigned: any[] = await TaskModel.find({
    assignees: new mongoose.Types.ObjectId(userId),
    deleted: { $ne: true },
    status: { $nin: [...CLOSED] },
  })
    .select("title status priority dueDate spaceId workspaceId assignees updatedAt")
    .populate("assignees", "fullName")
    .sort({ dueDate: 1 })
    .limit(80)
    .lean();

  const spaceIds = new Set<string>([...visible, ...assigned].map((t) => idOf(t.spaceId)).filter(Boolean));
  const spaces: any[] = spaceIds.size
    ? await mongoose.model("Space").find({ _id: { $in: [...spaceIds] } }).select("name").lean()
    : [];
  const spaceNames = new Map(spaces.map((s) => [String(s._id), String(s.name)]));

  if (visible.length) {
    const all = visible.map((t) => compact(t, userId));
    lines.push("", `## الشركة المفتوحة دلوقتي: ${currentName || "—"}`, summarize(all, today));
    const shown = rank(all, today).slice(0, MAX_TASKS);
    lines.push(`أهم ${shown.length} مهمة من اللي المستخدم يقدر يشوفها:`);
    lines.push(...shown.map((t) => describe(t, today, spaceNames)));
    if (all.length > shown.length) lines.push(`(وفيه ${all.length - shown.length} مهمة تانية مش معروضة هنا.)`);
  } else if (workspaceId) {
    lines.push("", `## الشركة المفتوحة دلوقتي: ${currentName || "—"}`, "مفيش مهام ظاهرة للمستخدم فيها.");
  }

  const visibleIds = new Set(visible.map((t) => idOf(t)));
  const elsewhere = assigned.filter((t) => !visibleIds.has(idOf(t)));
  if (elsewhere.length) {
    lines.push("", "## مهام مُسندة له في شركات تانية (المفتوحة بس)");
    for (const t of rank(elsewhere.map((x) => compact(x, userId)), today).slice(0, 25)) {
      const ws = wsName.get(idOf(assigned.find((a) => idOf(a) === t.id)?.workspaceId));
      lines.push(describe(t, today, spaceNames) + (ws ? ` | الشركة: ${ws}` : ""));
    }
  } else if (!visible.length) {
    lines.push("", "مفيش مهام مفتوحة مُسندة له.");
  }

  return lines.join("\n");
}
