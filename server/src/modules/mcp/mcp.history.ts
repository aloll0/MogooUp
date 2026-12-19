import { Types } from "mongoose";
import { z } from "zod";
import {
  db,
  Filter,
  ToolError,
  UserScope,
  WorkspaceScope,
  findPeople,
  findSpaces,
  isClosed,
  openFilter,
  pickWorkspaces,
  tasksFilter,
  workspaceById,
} from "./mcp.data";
import { DAY, Lean, clip, hours, ids, iso, parseDate } from "./mcp.format";

/**
 * Who changed, moved or deleted what and when, and how each task travelled between statuses.
 * Read-only, like every other tool.
 */

const OBJECT_ID = /^[a-f\d]{24}$/i;
const toObjectId = (value: string, label: string) => {
  if (!OBJECT_ID.test(value.trim())) throw new ToolError(`${label} must be a task id.`);
  return new Types.ObjectId(value.trim());
};
const key = (v: unknown) => String(v ?? "");

const DELETED_ACCOUNT = "Deleted account";

const userNames = async (values: unknown[]) => {
  const valid = values.filter((v) => OBJECT_ID.test(key(v)));
  const rows = await db.User.find({ _id: { $in: ids(valid) } }).select("fullName").lean().exec();
  return new Map(rows.map((u) => [key(u._id), u.fullName]));
};
const spaceNames = async (values: unknown[]) => {
  const rows = await db.Space.find({ _id: { $in: ids(values) } }).select("name").lean().exec();
  return new Map(rows.map((s) => [key(s._id), s.name]));
};

const requireSpaces = async (workspaces: WorkspaceScope[], term: string) => {
  const spaces = await findSpaces(workspaces, term);
  if (spaces.length === 0) throw new ToolError(`No space matches "${term}".`);
  return spaces.map((s) => s._id as Types.ObjectId);
};
const requirePeople = async (workspaces: WorkspaceScope[], term: string) => {
  const people = await findPeople(workspaces, term);
  if (people.length === 0) throw new ToolError(`No employee matches "${term}".`);
  return people.map((p) => p._id as Types.ObjectId);
};

/** One log entry's changes as { field, from, to } with names instead of ids; unchanged fields dropped. */
const readableChanges = (log: Lean, people: Map<string, string>) => {
  const show = (field: string, value: unknown): unknown => {
    if (value === null || value === undefined || value === "") return undefined;
    if (field === "assignees") return (Array.isArray(value) ? value : [value]).map((v) => people.get(key(v)) || DELETED_ACCOUNT);
    if (field === "startDate" || field === "dueDate") {
      const d = new Date(value as string);
      return Number.isNaN(d.getTime()) ? key(value) : d.toISOString();
    }
    return typeof value === "string" ? clip(value, 300) : value;
  };
  return Object.entries((log.details?.changes || {}) as Lean)
    .map(([field, change]) => {
      const isDiff = change && typeof change === "object" && !Array.isArray(change) && ("old" in change || "new" in change);
      return { field, from: isDiff ? show(field, change.old) : undefined, to: show(field, isDiff ? change.new : change) };
    })
    .filter((c) => JSON.stringify(c.from) !== JSON.stringify(c.to));
};

const peopleInLogs = (logs: Lean[]) =>
  logs.flatMap((l) => [
    l.userId,
    ...[l.details?.changes?.assignees?.old, l.details?.changes?.assignees?.new].flatMap((v) => (Array.isArray(v) ? v : [])),
  ]);

/** Everything recorded about one task, oldest first. The caller has checked the task may be seen. */
export const taskHistory = async (taskId: Types.ObjectId, limit = 100) => {
  const logs = (await db.Activity.find({ entityType: "task", entityId: taskId }).sort({ createdAt: -1 }).limit(limit).lean().exec()) as Lean[];
  const people = await userNames(peopleInLogs(logs));
  return logs.reverse().map((l) => ({
    at: iso(l.createdAt),
    by: people.get(key(l.userId)) || DELETED_ACCOUNT,
    action: l.details?.permanent ? "deleted permanently" : l.action,
    changes: l.action === "deleted" || l.action === "restored" ? undefined : readableChanges(l, people),
  }));
};

/* ------------------------------ Status timeline ------------------------------ */

/** The log entry is written moments after the status changes, so match on status and time. */
const MATCH_WINDOW = 15_000;

/** Each status the task went through: when it entered and left it, how long it stayed and who moved it there. */
const statusSteps = (task: Lean, logs: Lean[], people: Map<string, string>, now: Date) => {
  const moves = logs
    .filter((l) => l.details?.changes?.status?.new && l.action !== "created")
    .sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt));

  let entries: Lean[] = (task.statusHistory || []).filter((h: Lean) => h.enteredAt);
  if (entries.length === 0 && moves.length > 0) {
    // Tasks from before status times were kept on the task itself: rebuild them from the log
    entries = [
      { status: moves[0].details.changes.status.old || "to-do", enteredAt: task.createdAt },
      ...moves.map((m) => ({ status: m.details.changes.status.new, enteredAt: m.createdAt })),
    ];
  }

  return entries.map((h, i) => {
    const from = new Date(h.enteredAt);
    const next = entries[i + 1];
    const to = h.leftAt ? new Date(h.leftAt) : next ? new Date(next.enteredAt) : undefined;
    const move = moves.find((m) => m.details.changes.status.new === h.status && Math.abs(+new Date(m.createdAt) - +from) < MATCH_WINDOW);
    const by = i === 0 && !move ? task.reporterId : move?.userId;
    return {
      status: key(h.status),
      from: iso(from),
      to: iso(to),
      hours: hours(+(to || now) - +from) ?? 0,
      movedBy: by ? people.get(key(by)) || DELETED_ACCOUNT : undefined,
    };
  });
};

export const taskStatusSteps = async (task: Lean, now: Date) => {
  const logs = (await db.Activity.find({ entityType: "task", entityId: task._id, "details.changes.status": { $exists: true } })
    .lean()
    .exec()) as Lean[];
  return statusSteps(task, logs, await userNames([task.reporterId, ...logs.map((l) => l.userId)]), now);
};

export const statusTimelineInput = {
  workspace: z.string().optional().describe("Company name or id. Leave empty for every company you can see."),
  space: z.string().optional().describe("Space / department name (or part of it) or id."),
  employee: z.string().optional().describe("Assigned employee: name, email or id."),
  taskId: z.string().optional().describe("Only this task."),
  state: z.enum(["open", "finished", "all"]).optional().describe('Default "open", or "all" when from/to or taskId is given.'),
  from: z.string().optional().describe("ISO date. Only tasks that changed status on or after this."),
  to: z.string().optional().describe("ISO date. Only tasks that changed status on or before this."),
  limit: z.number().int().min(1).max(200).optional().describe("Tasks listed. Default 50, max 200. The summary covers every match."),
};
type TimelineArgs = {
  workspace?: string;
  space?: string;
  employee?: string;
  taskId?: string;
  state?: "open" | "finished" | "all";
  from?: string;
  to?: string;
  limit?: number;
};

const MAX_TIMELINE_TASKS = 2000;

export const getStatusTimeline = async (scope: UserScope, args: TimelineArgs) => {
  const now = new Date();
  const workspaces = pickWorkspaces(scope, args.workspace);
  const from = parseDate(args.from, "from");
  const to = parseDate(args.to, "to");
  const state = args.state ?? (from || to || args.taskId ? "all" : "open");
  const extra: Filter[] = [];

  if (args.taskId) extra.push({ _id: toObjectId(args.taskId, "taskId") });
  if (args.space) extra.push({ spaceId: { $in: await requireSpaces(workspaces, args.space) } });
  if (args.employee) extra.push({ assignees: { $in: await requirePeople(workspaces, args.employee) } });
  if (state === "open") extra.push(openFilter);
  if (state === "finished") extra.push({ $nor: [openFilter] });
  if (from || to) {
    extra.push({ statusHistory: { $elemMatch: { enteredAt: { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) } } } });
  }

  const filter = tasksFilter(workspaces, ...extra);
  const [total, tasks] = await Promise.all([
    db.Task.countDocuments(filter).exec(),
    db.Task.find(filter)
      .select("title workspaceId spaceId status assignees reporterId dueDate statusHistory createdAt")
      .sort({ updatedAt: -1 })
      .limit(MAX_TIMELINE_TASKS)
      .lean()
      .exec() as Promise<Lean[]>,
  ]);
  if (args.taskId && tasks.length === 0) throw new ToolError("Task not found, or this account cannot see it.");

  const logs = (await db.Activity.find({
    entityType: "task",
    entityId: { $in: tasks.map((t) => t._id) },
    "details.changes.status": { $exists: true },
  })
    .select("entityId userId action createdAt details.changes.status")
    .lean()
    .exec()) as Lean[];
  const logsByTask = new Map<string, Lean[]>();
  for (const log of logs) {
    const list = logsByTask.get(key(log.entityId));
    if (list) list.push(log);
    else logsByTask.set(key(log.entityId), [log]);
  }

  const [people, spaces] = await Promise.all([
    userNames([...logs.map((l) => l.userId), ...tasks.flatMap((t) => [t.reporterId, ...(t.assignees || [])])]),
    spaceNames(tasks.map((t) => t.spaceId)),
  ]);

  const rows = tasks.map((t) => {
    const steps = statusSteps(t, logsByTask.get(key(t._id)) || [], people, now);
    const last = steps[steps.length - 1];
    const finished = isClosed(t.status);
    const due = t.dueDate ? new Date(t.dueDate) : undefined;
    // Older revision requests moved a task without keeping the time it moved
    const timeKnown = last?.status === t.status;
    const finishedAt = finished && timeKnown ? new Date(last.from as string) : undefined;
    const lateBy = due ? +(finished ? finishedAt ?? due : now) - +due : 0;
    return {
      id: key(t._id),
      title: t.title,
      company: workspaceById(scope, t.workspaceId)?.name,
      space: spaces.get(key(t.spaceId)),
      assignees: (t.assignees || []).map((a: unknown) => people.get(key(a)) || DELETED_ACCOUNT) as string[],
      currentStatus: key(t.status),
      inCurrentStatusSince: timeKnown ? last.from : undefined,
      hoursInCurrentStatus: timeKnown && !finished ? last.hours : undefined,
      dueDate: iso(due),
      late: lateBy > 0,
      lateByDays: lateBy > 0 ? Math.round((lateBy / DAY) * 10) / 10 : undefined,
      note: steps.length > 0 && !timeKnown ? "It reached its current status without a recorded time." : undefined,
      steps,
    };
  });

  // Where work gets stuck, and whose
  const byStatus = new Map<string, { visits: number; hours: number; openNow: number; lateNow: number; longest: number }>();
  const statusRow = (s: string) => {
    const row = byStatus.get(s) || { visits: 0, hours: 0, openNow: 0, lateNow: 0, longest: 0 };
    byStatus.set(s, row);
    return row;
  };
  const byEmployee = new Map<string, { openNow: number; lateNow: number; finishedLate: number; lateIn: Record<string, number> }>();
  for (const row of rows) {
    const open = !isClosed(row.currentStatus);
    for (const step of row.steps) {
      if (isClosed(step.status)) continue;
      const s = statusRow(step.status);
      s.visits += 1;
      s.hours += step.hours;
    }
    if (open) {
      const s = statusRow(row.currentStatus);
      s.openNow += 1;
      if (row.late) s.lateNow += 1;
      s.longest = Math.max(s.longest, row.hoursInCurrentStatus || 0);
    }
    for (const name of row.assignees.length ? row.assignees : ["Nobody assigned"]) {
      const e = byEmployee.get(name) || { openNow: 0, lateNow: 0, finishedLate: 0, lateIn: {} };
      if (open) e.openNow += 1;
      if (row.late && open) {
        e.lateNow += 1;
        e.lateIn[row.currentStatus] = (e.lateIn[row.currentStatus] || 0) + 1;
      }
      if (row.late && !open) e.finishedLate += 1;
      byEmployee.set(name, e);
    }
  }

  const limit = args.limit ?? 50;
  const listed = [...rows]
    .sort((a, b) => (b.lateByDays || 0) - (a.lateByDays || 0) || (b.hoursInCurrentStatus || 0) - (a.hoursInCurrentStatus || 0))
    .slice(0, limit);
  return {
    now: now.toISOString(),
    total,
    returned: listed.length,
    note: total > listed.length ? `Showing ${listed.length} of ${total}, most late first. Narrow the filters or raise "limit" to see more.` : undefined,
    summaryCovers: total > rows.length ? `the ${rows.length} most recently changed of ${total} tasks` : "every matching task",
    byStatus: [...byStatus.entries()].map(([status, s]) => ({
      status,
      averageHoursPerStay: s.visits ? Math.round((s.hours / s.visits) * 10) / 10 : undefined,
      openNow: s.openNow,
      lateNow: s.lateNow,
      longestCurrentStayHours: s.longest || undefined,
    })),
    byEmployee: [...byEmployee.entries()]
      .map(([employee, e]) => ({
        employee,
        openNow: e.openNow,
        lateNow: e.lateNow,
        lateTasksAreIn: e.lateNow ? e.lateIn : undefined,
        finishedLate: e.finishedLate,
      }))
      .sort((a, b) => b.lateNow - a.lateNow),
    tasks: listed,
  };
};

/* ------------------------------ Change history ------------------------------ */

const CHANGE_FIELDS = [
  "title",
  "description",
  "status",
  "priority",
  "startDate",
  "dueDate",
  "assignees",
  "checklist",
  "attachments",
  "tags",
  "notes",
  "loggedTime",
  "timeEstimate",
  "clientProjectId",
  "listId",
  "spaceId",
  "coverImage",
  "needsRevision",
] as const;

export const changeHistoryInput = {
  workspace: z.string().optional().describe("Company name or id. Leave empty for every company you can see."),
  space: z.string().optional().describe("Space / department name (or part of it) or id."),
  taskId: z.string().optional().describe("Only this task (also works for deleted tasks)."),
  employee: z.string().optional().describe("Who made the change: name, email or id."),
  action: z.enum(["created", "updated", "moved", "deleted", "restored"]).optional(),
  field: z.enum(CHANGE_FIELDS).optional().describe("Only changes to this field."),
  from: z.string().optional().describe("ISO date. Default: 30 days ago, or everything when taskId is given."),
  to: z.string().optional().describe("ISO date. Default: now."),
  limit: z.number().int().min(1).max(300).optional().describe("Default 100, max 300. Newest first."),
};
type HistoryArgs = {
  workspace?: string;
  space?: string;
  taskId?: string;
  employee?: string;
  action?: string;
  field?: string;
  from?: string;
  to?: string;
  limit?: number;
};

/** Log entries this person may read: all of a company they run, otherwise only those of tasks they can open. */
const visibleLogs = async (workspaces: WorkspaceScope[]): Promise<Filter> => {
  const full = workspaces.filter((w) => w.access === "full");
  const limited = workspaces.filter((w) => w.access !== "full");
  const parts: Filter[] = [];
  if (full.length) parts.push({ workspaceId: { $in: full.map((w) => w.objectId) } });
  if (limited.length) {
    const taskIds = await db.Task.distinct("_id", tasksFilter(limited)).exec();
    parts.push({ entityType: "task", entityId: { $in: taskIds } });
  }
  return parts.length === 1 ? parts[0] : { $or: parts };
};

export const getChangeHistory = async (scope: UserScope, args: HistoryArgs) => {
  const workspaces = pickWorkspaces(scope, args.workspace);
  const to = parseDate(args.to, "to") || new Date();
  const from = parseDate(args.from, "from") || (args.taskId ? undefined : new Date(to.getTime() - 30 * DAY));
  const parts: Filter[] = [await visibleLogs(workspaces), { createdAt: { ...(from ? { $gte: from } : {}), $lte: to } }];

  if (args.taskId) parts.push({ entityType: "task", entityId: toObjectId(args.taskId, "taskId") });
  if (args.employee) parts.push({ userId: { $in: await requirePeople(workspaces, args.employee) } });
  if (args.action) parts.push({ action: args.action });
  if (args.field) parts.push({ [`details.changes.${args.field}`]: { $exists: true } });
  if (args.space) {
    const spaceIds = await requireSpaces(workspaces, args.space);
    const taskIds = await db.Task.distinct("_id", { spaceId: { $in: spaceIds } }).exec();
    parts.push({ $or: [{ entityId: { $in: [...taskIds, ...spaceIds] } }, { "details.spaceId": { $in: spaceIds } }] });
  }

  const filter: Filter = { $and: parts };
  const limit = args.limit ?? 100;
  const [total, logs, counts] = await Promise.all([
    db.Activity.countDocuments(filter).exec(),
    db.Activity.find(filter).sort({ createdAt: -1 }).limit(limit).lean().exec() as Promise<Lean[]>,
    db.Activity.aggregate([{ $match: filter }, { $group: { _id: { user: "$userId", action: "$action" }, n: { $sum: 1 } } }]).exec() as Promise<Lean[]>,
  ]);

  const tasks = (await db.Task.find({ _id: { $in: ids(logs.filter((l) => l.entityType === "task").map((l) => l.entityId)) } })
    .select("title spaceId deleted")
    .lean()
    .exec()) as Lean[];
  const taskById = new Map(tasks.map((t) => [key(t._id), t]));
  const [people, spaces] = await Promise.all([
    userNames([...peopleInLogs(logs), ...counts.map((c) => c._id.user)]),
    spaceNames(tasks.map((t) => t.spaceId)),
  ]);

  const byEmployee = new Map<string, Record<string, number>>();
  for (const c of counts) {
    const name = people.get(key(c._id.user)) || DELETED_ACCOUNT;
    const row = byEmployee.get(name) || {};
    row[c._id.action] = (row[c._id.action] || 0) + c.n;
    byEmployee.set(name, row);
  }

  return {
    period: { from: iso(from), to: iso(to) },
    total,
    returned: logs.length,
    note: total > logs.length ? `Showing the newest ${logs.length} of ${total}. Narrow the filters or raise "limit" to see more.` : undefined,
    countsByEmployee: [...byEmployee.entries()].map(([employee, n]) => ({ employee, ...n })),
    changes: logs.map((l) => {
      const task = l.entityType === "task" ? taskById.get(key(l.entityId)) : undefined;
      const erased = (l.details?.erasedTasks || []) as Lean[];
      const changes = l.action === "deleted" || l.action === "restored" ? undefined : readableChanges(l, people);
      return {
        at: iso(l.createdAt),
        by: people.get(key(l.userId)) || DELETED_ACCOUNT,
        action: l.details?.permanent ? "deleted permanently" : l.action,
        item: l.entityType === "list" ? "column" : l.entityType,
        id: key(l.entityId),
        title: task?.title || l.details?.title,
        company: workspaceById(scope, l.workspaceId)?.name,
        space: task ? spaces.get(key(task.spaceId)) : l.details?.spaceName,
        taskState: l.entityType !== "task" ? undefined : !task ? "gone" : task.deleted ? "deleted" : undefined,
        changes: changes?.length ? changes : undefined,
        note: changes && changes.length === 0 ? "The log doesn't say which detail changed (often just reordering)." : undefined,
        tasksErasedWithIt: erased.length ? erased.map((t) => t.title) : undefined,
      };
    }),
  };
};

/* ------------------------------ Deleted tasks ------------------------------ */

export const deletedTasksInput = {
  workspace: z.string().optional().describe("Company name or id. Leave empty for every company you can see."),
  employee: z.string().optional().describe("Who deleted it: name, email or id."),
  from: z.string().optional().describe("ISO date. Deleted on or after this."),
  to: z.string().optional().describe("ISO date. Deleted on or before this."),
  limit: z.number().int().min(1).max(300).optional().describe("Default 100, max 300. Newest first."),
};
type DeletedArgs = { workspace?: string; employee?: string; from?: string; to?: string; limit?: number };

interface DeletedRow {
  id: string;
  title: string;
  workspaceId: unknown;
  spaceId?: unknown;
  spaceName?: string;
  status?: string;
  assignees: unknown[];
  deletedAt?: Date;
  deletedBy?: unknown;
  how: string;
  canBeRestored: boolean;
}

export const listDeletedTasks = async (scope: UserScope, args: DeletedArgs) => {
  const workspaces = pickWorkspaces(scope, args.workspace).filter((w) => w.access === "full");
  if (workspaces.length === 0) throw new ToolError("Only system admins and the company's owners and admins can see deleted tasks.");
  const inCompany: Filter = { workspaceId: { $in: workspaces.map((w) => w.objectId) } };
  const from = parseDate(args.from, "from");
  const to = parseDate(args.to, "to");
  const deleters = args.employee ? new Set((await requirePeople(workspaces, args.employee)).map(key)) : undefined;

  const [binned, deletions, existing, seen] = await Promise.all([
    db.Task.find({ ...inCompany, deleted: true })
      .select("title workspaceId spaceId status assignees deletedAt deletedBy")
      .lean()
      .exec() as Promise<Lean[]>,
    db.Activity.find({ ...inCompany, action: "deleted" }).sort({ createdAt: 1 }).lean().exec() as Promise<Lean[]>,
    db.Task.distinct("_id", {}).exec() as Promise<unknown[]>,
    db.Activity.aggregate([
      { $match: { ...inCompany, entityType: "task" } },
      { $sort: { createdAt: 1 } },
      { $group: { _id: "$entityId", title: { $last: "$details.title" }, at: { $last: "$createdAt" }, by: { $last: "$userId" } } },
    ]).exec() as Promise<Lean[]>,
  ]);
  const exists = new Set(existing.map(key));
  const rows = new Map<string, DeletedRow>();

  for (const t of binned) {
    rows.set(key(t._id), {
      id: key(t._id),
      title: t.title,
      workspaceId: t.workspaceId,
      spaceId: t.spaceId,
      status: t.status,
      assignees: t.assignees || [],
      deletedAt: t.deletedAt,
      deletedBy: t.deletedBy,
      how: "deleted",
      canBeRestored: true,
    });
  }
  for (const log of deletions) {
    // A task that still exists is either in the bin (listed above) or was restored since
    if (log.entityType === "task" && !exists.has(key(log.entityId))) {
      const before = rows.get(key(log.entityId));
      rows.set(key(log.entityId), {
        id: key(log.entityId),
        title: log.details?.title,
        workspaceId: log.workspaceId,
        spaceId: log.details?.spaceId,
        status: log.details?.status,
        assignees: log.details?.assignees || [],
        deletedAt: before?.deletedAt ?? log.createdAt,
        deletedBy: before?.deletedBy ?? log.userId,
        how: "deleted, then removed permanently",
        canBeRestored: false,
      });
    }
    for (const t of (log.details?.erasedTasks || []) as Lean[]) {
      rows.set(key(t._id), {
        id: key(t._id),
        title: t.title,
        workspaceId: log.workspaceId,
        spaceId: t.spaceId,
        spaceName: log.details?.spaceName,
        status: t.status,
        assignees: t.assignees || [],
        deletedAt: log.createdAt,
        deletedBy: log.userId,
        how: `erased with the ${log.entityType === "list" ? "column" : log.entityType} "${log.details?.title}"`,
        canBeRestored: false,
      });
    }
  }

  const inRange = (d: unknown) => !!d && (!from || new Date(d as Date) >= from) && (!to || new Date(d as Date) <= to);
  const matching = [...rows.values()]
    .filter((r) => (!from && !to) || inRange(r.deletedAt))
    .filter((r) => !deleters || deleters.has(key(r.deletedBy)))
    .sort((a, b) => +new Date(b.deletedAt || 0) - +new Date(a.deletedAt || 0));
  const listed = matching.slice(0, args.limit ?? 100);

  // Gone with their column or space before such deletions were recorded
  const unrecorded = deleters ? [] : seen.filter((s) => !exists.has(key(s._id)) && !rows.has(key(s._id)) && inRange(s.at));

  const [people, spaces] = await Promise.all([
    userNames([...matching.map((r) => r.deletedBy), ...listed.flatMap((r) => r.assignees), ...unrecorded.map((u) => u.by)]),
    spaceNames(listed.map((r) => r.spaceId)),
  ]);
  const nameOf = (id: unknown) => (id ? people.get(key(id)) || DELETED_ACCOUNT : "Not recorded");
  const countsByEmployee: Record<string, number> = {};
  for (const r of matching) countsByEmployee[nameOf(r.deletedBy)] = (countsByEmployee[nameOf(r.deletedBy)] || 0) + 1;

  return {
    total: matching.length,
    returned: listed.length,
    note: matching.length > listed.length ? `Showing the newest ${listed.length} of ${matching.length}. Raise "limit" to see more.` : undefined,
    countsByEmployee,
    tasks: listed.map((r) => ({
      id: r.id,
      title: r.title,
      company: workspaceById(scope, r.workspaceId)?.name,
      space: spaces.get(key(r.spaceId)) || r.spaceName,
      statusWhenDeleted: r.status,
      assignees: r.assignees.map(nameOf),
      deletedBy: nameOf(r.deletedBy),
      deletedAt: iso(r.deletedAt),
      how: r.how,
      canBeRestored: r.canBeRestored,
    })),
    goneWithoutRecord: unrecorded.length
      ? {
          explanation:
            "These tasks no longer exist but nobody was recorded deleting them, usually because their whole column or space was deleted before that was logged. lastChangeBy is NOT who deleted them.",
          total: unrecorded.length,
          tasks: unrecorded.slice(0, 50).map((u) => ({ id: key(u._id), title: u.title, lastChangeAt: iso(u.at), lastChangeBy: nameOf(u.by) })),
        }
      : undefined,
  };
};
