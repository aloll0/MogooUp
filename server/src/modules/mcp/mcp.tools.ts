import { Types } from "mongoose";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { logger } from "../../utils/logger";
import { McpAuditLogModel } from "./mcp.models";
import {
  db,
  Filter,
  ToolError,
  UserScope,
  WorkspaceScope,
  completedAt,
  completedBetween,
  containsRegex,
  findClients,
  findPeople,
  findSpaces,
  getUserScope,
  isClosed,
  openFilter,
  overdueFilter,
  pickWorkspaces,
  tasksFilter,
  workspaceById,
} from "./mcp.data";
import { DAY, Lean, clip, hours, ids, iso, parseDate } from "./mcp.format";
import {
  changeHistoryInput,
  deletedTasksInput,
  getChangeHistory,
  getStatusTimeline,
  listDeletedTasks,
  statusTimelineInput,
  taskHistory,
  taskStatusSteps,
} from "./mcp.history";

/**
 * Read-only tools Claude can call. None of them change anything: they only run find /
 * countDocuments / aggregate (without $out or $merge) against platform data.
 */

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

/** Names for the ids that appear on a batch of tasks. */
const loadNames = async (tasks: Lean[]) => {
  const [spaces, lists, clients, users] = await Promise.all([
    db.Space.find({ _id: { $in: ids(tasks.map((t) => t.spaceId)) } }).select("name").lean().exec(),
    db.List.find({ _id: { $in: ids(tasks.map((t) => t.listId)) } }).select("name").lean().exec(),
    db.Client.find({ _id: { $in: ids(tasks.map((t) => t.clientProjectId)) } }).select("clientName").lean().exec(),
    db.User.find({ _id: { $in: ids(tasks.flatMap((t) => [...(t.assignees || []), t.reporterId])) } })
      .select("fullName")
      .lean()
      .exec(),
  ]);
  const map = (rows: Lean[], field: string) => new Map(rows.map((r) => [String(r._id), String(r[field] ?? "")]));
  return {
    space: map(spaces, "name"),
    list: map(lists, "name"),
    client: map(clients, "clientName"),
    user: map(users, "fullName"),
  };
};
type Names = Awaited<ReturnType<typeof loadNames>>;

const taskRow = (t: Lean, names: Names, scope: UserScope, now: Date) => {
  const done = completedAt(t as any);
  return {
    id: String(t._id),
    title: t.title,
    company: workspaceById(scope, t.workspaceId)?.name,
    space: names.space.get(String(t.spaceId)),
    list: names.list.get(String(t.listId)),
    client: t.clientProjectId ? names.client.get(String(t.clientProjectId)) : t.projectName || undefined,
    status: t.status,
    priority: t.priority,
    assignees: (t.assignees || []).map((a: unknown) => names.user.get(String(a)) || "Unknown"),
    createdBy: names.user.get(String(t.reporterId)),
    startDate: iso(t.startDate),
    dueDate: iso(t.dueDate),
    overdue: !!t.dueDate && !isClosed(t.status) && new Date(t.dueDate) < now,
    completedAt: iso(done),
    needsRevision: t.needsRevision || undefined,
    isSubtask: t.parentTaskId ? true : undefined,
    tags: t.tags?.length ? t.tags : undefined,
    createdAt: iso(t.createdAt),
    updatedAt: iso(t.updatedAt),
  };
};

const TASK_LIST_FIELDS =
  "title workspaceId spaceId listId clientProjectId projectName status priority assignees reporterId startDate dueDate needsRevision parentTaskId tags statusHistory createdAt updatedAt";

const countBy = (rows: Lean[], key: (r: Lean) => string) =>
  rows.reduce<Record<string, number>>((acc, r) => {
    const k = key(r);
    acc[k] = (acc[k] || 0) + 1;
    return acc;
  }, {});

/* ------------------------------------------------------------------ */

const getOverview = async (scope: UserScope, args: { workspace?: string }) => {
  const now = new Date();
  const companies = [];
  for (const ws of pickWorkspaces(scope, args.workspace)) {
    const tasks = await db.Task.find(ws.taskFilter).select("status dueDate spaceId statusHistory updatedAt").lean().exec();
    const spaceIds = ids(tasks.map((t) => t.spaceId));
    const spaceQuery: Filter = ws.access === "full" ? { workspaceId: ws.objectId } : { _id: { $in: spaceIds } };
    const [spaces, memberCount, clientCount] = await Promise.all([
      db.Space.find(spaceQuery).select("name").sort({ name: 1 }).lean().exec(),
      db.Membership.countDocuments({ workspaceId: ws.objectId, status: "active" }).exec(),
      ws.canViewClients ? db.Client.countDocuments({ workspaceId: ws.objectId }).exec() : Promise.resolve(undefined),
    ]);

    const completedSince = (days: number) =>
      tasks.filter((t) => {
        const at = completedAt(t as any);
        return at && at.getTime() >= now.getTime() - days * DAY;
      }).length;
    const open = tasks.filter((t) => !isClosed(t.status));
    const overdue = open.filter((t) => t.dueDate && new Date(t.dueDate) < now);

    companies.push({
      company: ws.name,
      companyId: ws.id,
      yourRole: ws.role,
      yourAccess: ws.access === "full" ? "whole company" : "only your departments and the tasks you are on",
      tasks: {
        total: tasks.length,
        open: open.length,
        overdue: overdue.length,
        dueInNext7Days: open.filter((t) => t.dueDate && new Date(t.dueDate) >= now && new Date(t.dueDate) < new Date(now.getTime() + 7 * DAY)).length,
        completedLast7Days: completedSince(7),
        completedLast30Days: completedSince(30),
        byStatus: countBy(tasks, (t) => String(t.status || "unknown")),
      },
      spaces: spaces.map((s) => {
        const inSpace = tasks.filter((t) => String(t.spaceId) === String(s._id));
        const spaceOpen = inSpace.filter((t) => !isClosed(t.status));
        return {
          name: s.name,
          id: String(s._id),
          open: spaceOpen.length,
          overdue: spaceOpen.filter((t) => t.dueDate && new Date(t.dueDate) < now).length,
          done: inSpace.filter((t) => t.status === "done").length,
        };
      }),
      activeMembers: memberCount,
      clients: clientCount,
    });
  }
  return {
    you: { name: scope.name, email: scope.email, systemAdmin: scope.isSystemAdmin },
    now: now.toISOString(),
    companies,
  };
};

const searchTasksInput = {
  workspace: z.string().optional().describe("Company name or id. Leave empty for every company you can see."),
  space: z.string().optional().describe("Space / department name (or part of it) or id."),
  status: z
    .union([z.string(), z.array(z.string())])
    .optional()
    .describe('Status column(s), e.g. "to-do", "in-progress", "review", "done", "blocked", "cancelled". Use "open" for anything not finished.'),
  assignee: z.string().optional().describe("Employee name, email or id."),
  client: z.string().optional().describe("Client name (or part of it) or id."),
  priority: z.enum(["low", "medium", "high", "urgent"]).optional(),
  overdue: z.boolean().optional().describe("true = only unfinished tasks whose due date has passed."),
  dueAfter: z.string().optional().describe("ISO date. Due on or after this."),
  dueBefore: z.string().optional().describe("ISO date. Due on or before this."),
  createdAfter: z.string().optional().describe("ISO date."),
  updatedAfter: z.string().optional().describe("ISO date. Changed on or after this."),
  completedAfter: z.string().optional().describe("ISO date. Marked done on or after this."),
  completedBefore: z.string().optional().describe("ISO date. Marked done on or before this."),
  query: z.string().optional().describe("Words to find in the title or description."),
  includeSubtasks: z.boolean().optional().describe("Default true."),
  sort: z.enum(["due", "updated", "created", "priority"]).optional().describe('Default "updated" (newest first).'),
  limit: z.number().int().min(1).max(200).optional().describe("Default 50, max 200."),
};
type SearchArgs = { [K in keyof typeof searchTasksInput]?: z.infer<(typeof searchTasksInput)[K]> };

const searchTasks = async (scope: UserScope, args: SearchArgs) => {
  const now = new Date();
  const workspaces = pickWorkspaces(scope, args.workspace);
  const extra: Filter[] = [];

  if (args.space) {
    const spaces = await findSpaces(workspaces, args.space);
    if (spaces.length === 0) throw new ToolError(`No space matches "${args.space}".`);
    extra.push({ spaceId: { $in: spaces.map((s) => s._id) } });
  }
  if (args.assignee) {
    const people = await findPeople(workspaces, args.assignee);
    if (people.length === 0) throw new ToolError(`No employee matches "${args.assignee}".`);
    extra.push({ assignees: { $in: people.map((p) => p._id) } });
  }
  if (args.client) {
    const clients = await findClients(workspaces, args.client);
    if (clients.length === 0) throw new ToolError(`No client matches "${args.client}".`);
    extra.push({ clientProjectId: { $in: clients.map((c) => c._id) } });
  }
  if (args.status) {
    const wanted = (Array.isArray(args.status) ? args.status : [args.status]).map((s) => s.trim().toLowerCase());
    if (wanted.includes("open")) extra.push(openFilter);
    const named = wanted.filter((s) => s !== "open");
    if (named.length) extra.push({ status: { $in: named.map((s) => new RegExp(`^${s.replace(/[\s_-]+/g, "[\\s_-]*")}$`, "i")) } });
  }
  if (args.priority) extra.push({ priority: args.priority });
  if (args.overdue) extra.push(overdueFilter(now));

  const due: Filter = {};
  const dueAfter = parseDate(args.dueAfter, "dueAfter");
  const dueBefore = parseDate(args.dueBefore, "dueBefore");
  if (dueAfter) due.$gte = dueAfter;
  if (dueBefore) due.$lte = dueBefore;
  if (Object.keys(due).length) extra.push({ dueDate: due });

  const createdAfter = parseDate(args.createdAfter, "createdAfter");
  if (createdAfter) extra.push({ createdAt: { $gte: createdAfter } });
  const updatedAfter = parseDate(args.updatedAfter, "updatedAfter");
  if (updatedAfter) extra.push({ updatedAt: { $gte: updatedAfter } });

  const completedFrom = parseDate(args.completedAfter, "completedAfter");
  const completedTo = parseDate(args.completedBefore, "completedBefore");
  if (completedFrom || completedTo) extra.push(completedBetween(completedFrom, completedTo));

  if (args.query?.trim()) extra.push({ $or: [{ title: containsRegex(args.query) }, { description: containsRegex(args.query) }] });
  if (args.includeSubtasks === false) extra.push({ parentTaskId: null });

  const filter = tasksFilter(workspaces, ...extra);
  const limit = args.limit ?? 50;
  const sort: Record<string, 1 | -1> =
    args.sort === "due" ? { dueDate: 1 } : args.sort === "created" ? { createdAt: -1 } : { updatedAt: -1 };

  const [total, rows] = await Promise.all([
    db.Task.countDocuments(filter).exec(),
    db.Task.find(filter)
      .select(TASK_LIST_FIELDS)
      .sort(sort)
      .limit(args.sort === "priority" ? 1000 : limit)
      .lean()
      .exec(),
  ]);
  const rank: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };
  const ordered = args.sort === "priority" ? [...rows].sort((a, b) => (rank[a.priority] ?? 9) - (rank[b.priority] ?? 9)).slice(0, limit) : rows;
  const names = await loadNames(ordered);
  return {
    total,
    returned: ordered.length,
    note: total > ordered.length ? `Showing ${ordered.length} of ${total}. Narrow the filters or raise "limit" to see more.` : undefined,
    tasks: ordered.map((t) => taskRow(t, names, scope, now)),
  };
};

const getTask = async (scope: UserScope, args: { taskId: string }) => {
  if (!/^[a-f\d]{24}$/i.test(args.taskId.trim())) throw new ToolError("taskId must be a task id from search_tasks.");
  const now = new Date();
  const _id = new Types.ObjectId(args.taskId.trim());
  // Whoever runs the company may also open its deleted tasks
  const fullAccess = scope.workspaces.filter((w) => w.access === "full").map((w) => w.objectId);
  const task = ((await db.Task.findOne(tasksFilter(scope.workspaces, { _id })).lean().exec()) ||
    (await db.Task.findOne({ _id, deleted: true, workspaceId: { $in: fullAccess } }).lean().exec())) as Lean | null;
  if (!task) throw new ToolError("Task not found, or this account cannot see it.");

  const [names, subtasks, comments, parent, steps, history] = await Promise.all([
    loadNames([task]),
    db.Task.find(tasksFilter(scope.workspaces, { parentTaskId: task._id })).select("title status dueDate assignees").lean().exec(),
    db.Comment.find({ taskId: task._id }).sort({ createdAt: -1 }).limit(20).select("userId content createdAt").lean().exec(),
    task.parentTaskId ? db.Task.findById(task.parentTaskId).select("title").lean().exec() : Promise.resolve(null),
    taskStatusSteps(task, now),
    taskHistory(_id),
  ]);
  const peopleIds = ids([
    ...comments.map((c) => c.userId),
    ...(task.revisionNotes || []).map((r: Lean) => r.requestedBy),
    ...(task.loggedTime || []).map((l: Lean) => l.userId),
    ...subtasks.flatMap((s) => s.assignees || []),
    task.deletedBy,
  ]);
  const people = new Map(
    (await db.User.find({ _id: { $in: peopleIds } }).select("fullName").lean().exec()).map((u) => [String(u._id), u.fullName])
  );
  const checklist = task.checklist || [];

  return {
    ...taskRow(task, names, scope, now),
    deleted: task.deleted ? { at: iso(task.deletedAt), by: people.get(String(task.deletedBy)) || "Not recorded" } : undefined,
    parentTask: parent ? { id: String(parent._id), title: parent.title } : undefined,
    description: clip(task.description, 3000) || undefined,
    notes: clip(task.notes, 1500) || undefined,
    reasons: {
      delay: task.delayReason || undefined,
      blocked: task.blockedReason || undefined,
      cancelled: task.cancellationReason || undefined,
      rejected: task.rejectedReason || undefined,
      revision: task.revisionReason || undefined,
    },
    checklist: checklist.length
      ? { done: checklist.filter((c: Lean) => c.isCompleted).length, total: checklist.length, items: checklist.map((c: Lean) => `${c.isCompleted ? "[x]" : "[ ]"} ${c.title}`) }
      : undefined,
    timeEstimateHours: task.timeEstimate || undefined,
    loggedHours: (task.loggedTime || []).reduce((sum: number, l: Lean) => sum + (Number(l.hours) || 0), 0) || undefined,
    loggedTime: (task.loggedTime || []).map((l: Lean) => ({ by: people.get(String(l.userId)), hours: l.hours, date: iso(l.date), comment: l.comment || undefined })),
    timeInStatusHours: {
      queue: hours(task.timeInQueueMs),
      inProgress: hours(task.timeInProgressMs),
      review: hours(task.timeInReviewMs),
      totalCycle: hours(task.totalCycleTimeMs),
    },
    statusHistory: steps,
    changeHistory: history,
    revisionNotes: (task.revisionNotes || []).map((r: Lean) => ({ by: people.get(String(r.requestedBy)), at: iso(r.createdAt), notes: clip(r.notes, 800) })),
    attachments: (task.attachments || []).map((a: Lean) => a.name),
    subtasks: subtasks.map((s) => ({
      id: String(s._id),
      title: s.title,
      status: s.status,
      dueDate: iso(s.dueDate),
      assignees: (s.assignees || []).map((a: unknown) => people.get(String(a)) || "Unknown"),
    })),
    latestComments: comments.map((c) => ({ by: people.get(String(c.userId)), at: iso(c.createdAt), text: clip(c.content, 600) })),
  };
};

const clientTaskStats = async (scopeFilter: Filter, clientIds: Types.ObjectId[], now: Date) => {
  const tasks = await db.Task.find({ $and: [scopeFilter, { clientProjectId: { $in: clientIds } }] })
    .select("clientProjectId status dueDate updatedAt")
    .lean()
    .exec();
  const stats = new Map<string, { open: number; overdue: number; done: number; total: number; lastActivity?: Date }>();
  for (const t of tasks) {
    const key = String(t.clientProjectId);
    const s = stats.get(key) || { open: 0, overdue: 0, done: 0, total: 0 };
    s.total += 1;
    if (t.status === "done") s.done += 1;
    if (!isClosed(t.status)) {
      s.open += 1;
      if (t.dueDate && new Date(t.dueDate) < now) s.overdue += 1;
    }
    if (!s.lastActivity || (t.updatedAt && new Date(t.updatedAt) > s.lastActivity)) s.lastActivity = t.updatedAt ? new Date(t.updatedAt) : s.lastActivity;
    stats.set(key, s);
  }
  return stats;
};

const listClients = async (scope: UserScope, args: { workspace?: string; query?: string }) => {
  const now = new Date();
  const workspaces = pickWorkspaces(scope, args.workspace).filter((w) => w.canViewClients);
  if (workspaces.length === 0) throw new ToolError("This account is not allowed to see clients.");
  const query: Filter = { workspaceId: { $in: workspaces.map((w) => w.objectId) } };
  if (args.query?.trim()) query.clientName = containsRegex(args.query);
  const clients = await db.Client.find(query).select("workspaceId clientName description services createdAt").sort({ clientName: 1 }).limit(300).lean().exec();
  const stats = await clientTaskStats(tasksFilter(workspaces), clients.map((c) => c._id as Types.ObjectId), now);
  return {
    total: clients.length,
    clients: clients.map((c) => {
      const s = stats.get(String(c._id));
      return {
        id: String(c._id),
        name: c.clientName,
        company: workspaceById(scope, c.workspaceId)?.name,
        description: clip(c.description, 300) || undefined,
        services: (c.services || []).map((sv) => `${sv.isChecked ? "[x]" : "[ ]"} ${sv.name}`),
        tasks: s ? { total: s.total, open: s.open, overdue: s.overdue, done: s.done } : { total: 0, open: 0, overdue: 0, done: 0 },
        lastTaskActivity: iso(s?.lastActivity),
        createdAt: iso(c.createdAt),
      };
    }),
  };
};

const getClient = async (scope: UserScope, args: { client: string; workspace?: string }) => {
  const now = new Date();
  const workspaces = pickWorkspaces(scope, args.workspace);
  const matches = await findClients(workspaces, args.client);
  if (matches.length === 0) throw new ToolError(`No client matches "${args.client}".`);
  if (matches.length > 1) {
    return { note: "Several clients match. Ask again with one of these ids.", matches: matches.map((m) => ({ id: String(m._id), name: m.clientName, company: workspaceById(scope, m.workspaceId)?.name })) };
  }
  const client = (await db.Client.findById(matches[0]._id).lean().exec()) as Lean;
  const ws = workspaceById(scope, client.workspaceId) as WorkspaceScope;
  const filter = tasksFilter([ws], { clientProjectId: client._id });
  const tasks = await db.Task.find(filter).select(TASK_LIST_FIELDS).sort({ updatedAt: -1 }).limit(500).lean().exec();
  const recent = tasks.slice(0, 40);
  const names = await loadNames(recent);
  const open = tasks.filter((t) => !isClosed(t.status));
  return {
    id: String(client._id),
    name: client.clientName,
    company: ws.name,
    description: clip(client.description, 1500) || undefined,
    notes: clip(client.notes, 1500) || undefined,
    services: (client.services || []).map((s: Lean) => ({ name: s.name, done: !!s.isChecked, note: s.note || undefined })),
    documents: (client.documents || []).map((d: Lean) => d.name),
    tasks: {
      total: tasks.length,
      open: open.length,
      overdue: open.filter((t) => t.dueDate && new Date(t.dueDate) < now).length,
      byStatus: countBy(tasks, (t) => String(t.status || "unknown")),
    },
    recentTasks: recent.map((t) => taskRow(t, names, scope, now)),
  };
};

const listEmployees = async (scope: UserScope, args: { workspace?: string; query?: string }) => {
  const now = new Date();
  const result = [];
  for (const ws of pickWorkspaces(scope, args.workspace)) {
    const memberships = await db.Membership.find({ workspaceId: ws.objectId }).select("userId role status").lean().exec();
    const userQuery: Filter = { _id: { $in: memberships.map((m) => m.userId) } };
    if (args.query?.trim()) userQuery.$or = [{ fullName: containsRegex(args.query) }, { email: containsRegex(args.query) }];
    const users = await db.User.find(userQuery).select("fullName email jobTitle").sort({ fullName: 1 }).lean().exec();
    const tasks = await db.Task.find(tasksFilter([ws], { assignees: { $in: users.map((u) => u._id) } }))
      .select("assignees status dueDate statusHistory updatedAt")
      .lean()
      .exec();
    result.push({
      company: ws.name,
      countsCover: ws.access === "full" ? "all company tasks" : "only tasks this account can see",
      employees: users.map((u) => {
        const mine = tasks.filter((t) => (t.assignees || []).some((a) => String(a) === String(u._id)));
        const open = mine.filter((t) => !isClosed(t.status));
        const membership = memberships.find((m) => String(m.userId) === String(u._id));
        return {
          id: String(u._id),
          name: u.fullName,
          email: u.email,
          jobTitle: u.jobTitle || undefined,
          role: membership?.role,
          membership: membership?.status,
          openTasks: open.length,
          inReview: open.filter((t) => String(t.status).toLowerCase() === "review").length,
          overdue: open.filter((t) => t.dueDate && new Date(t.dueDate) < now).length,
          completedLast30Days: mine.filter((t) => {
            const at = completedAt(t as any);
            return at && at.getTime() >= now.getTime() - 30 * DAY;
          }).length,
        };
      }),
    });
  }
  return { companies: result };
};

const getEmployeeReport = async (scope: UserScope, args: { employee: string; workspace?: string; from?: string; to?: string }) => {
  const now = new Date();
  const workspaces = pickWorkspaces(scope, args.workspace);
  const people = await findPeople(workspaces, args.employee);
  if (people.length === 0) throw new ToolError(`No employee matches "${args.employee}".`);
  if (people.length > 1) {
    return { note: "Several people match. Ask again with one of these ids.", matches: people.map((p) => ({ id: String(p._id), name: p.fullName, email: p.email })) };
  }
  const person = people[0];
  const to = parseDate(args.to, "to") || now;
  const from = parseDate(args.from, "from") || new Date(to.getTime() - 30 * DAY);

  const all = await db.Task.find(tasksFilter(workspaces, { assignees: person._id }))
    .select(`${TASK_LIST_FIELDS} totalCycleTimeMs loggedTime`)
    .sort({ updatedAt: -1 })
    .limit(2000)
    .lean()
    .exec();
  const completed = all.filter((t) => {
    const at = completedAt(t as any);
    return at && at >= from && at <= to;
  });
  const onTime = completed.filter((t) => !t.dueDate || (completedAt(t as any) as Date) <= new Date(t.dueDate));
  const open = all.filter((t) => !isClosed(t.status));
  const overdue = open.filter((t) => t.dueDate && new Date(t.dueDate) < now);
  const cycle = completed.map((t) => t.totalCycleTimeMs).filter((ms): ms is number => typeof ms === "number" && ms > 0);
  const loggedHours = all
    .flatMap((t) => t.loggedTime || [])
    .filter((l) => String(l.userId) === String(person._id) && l.date && new Date(l.date) >= from && new Date(l.date) <= to)
    .reduce((sum, l) => sum + (Number(l.hours) || 0), 0);

  const shown = [...completed.slice(0, 50), ...open.slice(0, 50)];
  const names = await loadNames(shown);
  return {
    employee: { id: String(person._id), name: person.fullName, email: person.email },
    period: { from: from.toISOString(), to: to.toISOString() },
    countsCover: workspaces.every((w) => w.access === "full") ? "all their tasks" : "only tasks this account can see",
    summary: {
      completedInPeriod: completed.length,
      completedOnTime: onTime.length,
      completedLate: completed.length - onTime.length,
      openNow: open.length,
      overdueNow: overdue.length,
      averageCycleHours: cycle.length ? hours(cycle.reduce((a, b) => a + b, 0) / cycle.length) : undefined,
      loggedHoursInPeriod: loggedHours || undefined,
      openByStatus: countBy(open, (t) => String(t.status || "unknown")),
    },
    completedTasks: completed.slice(0, 50).map((t) => taskRow(t, names, scope, now)),
    openTasks: open.slice(0, 50).map((t) => taskRow(t, names, scope, now)),
  };
};

/* ------------------------------------------------------------------ */

const countOf = (value: unknown): number | undefined => {
  if (!value || typeof value !== "object") return undefined;
  const v = value as Lean;
  if (Array.isArray(v.changes)) return v.changes.length;
  if (Array.isArray(v.tasks)) return v.tasks.length;
  if (Array.isArray(v.clients)) return v.clients.length;
  if (Array.isArray(v.companies)) return v.companies.length;
  return undefined;
};

const sanitizeArgs = (args: unknown): Record<string, unknown> => {
  try {
    return JSON.parse(JSON.stringify(args ?? {}));
  } catch {
    return {};
  }
};

export const buildMcpServer = (userId: string, clientId: string): McpServer => {
  const server = new McpServer(
    { name: "arab-pro", title: "Arab Pro (عرب برو)", version: "1.0.0" },
    {
      instructions:
        "Read-only access to the Arab Pro (عرب برو) task platform: companies, spaces (departments), tasks, clients and employees, plus who changed or deleted what and when. " +
        "Nothing can be changed through these tools. Start with get_overview, then use search_tasks, get_task, list_clients, get_client, " +
        "list_employees and get_employee_report to build reports. Use get_change_history for who edited, moved, deleted or restored something, " +
        "list_deleted_tasks for deleted tasks, and get_status_timeline for how tasks moved between statuses, who is late and where work is stuck. Dates are ISO 8601 in UTC. Answer in the language the user writes in.",
    }
  );

  let scopePromise: Promise<UserScope> | null = null;
  const scope = () => (scopePromise ??= getUserScope(userId));

  const run = <A>(tool: string, handler: (scope: UserScope, args: A) => Promise<unknown>) => async (args: A) => {
    const started = Date.now();
    let ok = true;
    let resultCount: number | undefined;
    try {
      const result = await handler(await scope(), args);
      resultCount = countOf(result);
      return { content: [{ type: "text" as const, text: JSON.stringify(result) }] };
    } catch (error: any) {
      ok = false;
      if (!(error instanceof ToolError)) logger.error(`MCP tool ${tool} failed`, { message: error?.message, stack: error?.stack });
      const message = error instanceof ToolError ? error.message : "Something went wrong reading the data. Try again.";
      return { isError: true, content: [{ type: "text" as const, text: message }] };
    } finally {
      McpAuditLogModel.create({
        userId,
        clientId,
        tool,
        args: sanitizeArgs(args),
        ok,
        resultCount,
        durationMs: Date.now() - started,
      }).catch(() => undefined);
    }
  };

  const workspaceArg = z.string().optional().describe("Company name or id. Leave empty for every company you can see.");

  // Registered without the SDK's generic typing: inferring it for zod shapes exhausts the type checker.
  const registerTool = server.registerTool.bind(server) as unknown as (
    name: string,
    config: { title: string; description: string; inputSchema: Record<string, z.ZodTypeAny>; annotations: Record<string, unknown> },
    cb: (args: any) => Promise<unknown>
  ) => void;

  registerTool(
    "get_overview",
    {
      title: "Overview",
      description:
        "Who you are and, per company you can see: task counts by status, open, overdue, due in the next 7 days, completed in the last 7/30 days, per-space numbers, members and clients. Start here.",
      inputSchema: { workspace: workspaceArg },
      annotations: { title: "Overview", ...READ_ONLY },
    },
    run("get_overview", getOverview)
  );

  registerTool(
    "search_tasks",
    {
      title: "Search tasks",
      description:
        "Find tasks with any mix of filters: company, space, status, assignee, client, priority, overdue, due/created/updated/completed dates, and text. Returns one row per task with names, dates and an overdue flag.",
      inputSchema: searchTasksInput,
      annotations: { title: "Search tasks", ...READ_ONLY },
    },
    run("search_tasks", searchTasks)
  );

  registerTool(
    "get_task",
    {
      title: "Task details",
      description:
        "Everything about one task: description, checklist, subtasks, who changed what and when, each status it went through (from, to, hours, who moved it), revision notes, reasons for delay/blocking, logged time and the latest comments.",
      inputSchema: { taskId: z.string().describe("Task id from search_tasks.") },
      annotations: { title: "Task details", ...READ_ONLY },
    },
    run("get_task", getTask)
  );

  registerTool(
    "get_change_history",
    {
      title: "Change history",
      description:
        "The full log of who created, edited, moved, deleted or restored tasks (and deleted columns or spaces), with the time and the value before and after. Filter by employee, task, space, action, field or period. Newest first, with counts per employee.",
      inputSchema: changeHistoryInput,
      annotations: { title: "Change history", ...READ_ONLY },
    },
    run("get_change_history", getChangeHistory)
  );

  registerTool(
    "list_deleted_tasks",
    {
      title: "Deleted tasks",
      description:
        "Deleted tasks with who deleted each one, when, how, and whether it can still be restored. Includes tasks erased together with their column or space. Company owners and admins only.",
      inputSchema: deletedTasksInput,
      annotations: { title: "Deleted tasks", ...READ_ONLY },
    },
    run("list_deleted_tasks", listDeletedTasks)
  );

  registerTool(
    "get_status_timeline",
    {
      title: "Status timeline",
      description:
        "When each task moved between statuses (to-do, in-progress, review, done...), who moved it and how many hours it stayed in each. Also sums up who is late, in which status their late tasks are sitting, and the average stay per status, to find where work gets stuck.",
      inputSchema: statusTimelineInput,
      annotations: { title: "Status timeline", ...READ_ONLY },
    },
    run("get_status_timeline", getStatusTimeline)
  );

  registerTool(
    "list_clients",
    {
      title: "Clients",
      description: "Clients with their services and task counts (open, overdue, done) and last activity.",
      inputSchema: { workspace: workspaceArg, query: z.string().optional().describe("Part of the client name.") },
      annotations: { title: "Clients", ...READ_ONLY },
    },
    run("list_clients", listClients)
  );

  registerTool(
    "get_client",
    {
      title: "Client details",
      description: "One client: description, notes, services and their state, documents, task numbers by status and the most recent tasks.",
      inputSchema: { client: z.string().describe("Client name (or part of it) or id."), workspace: workspaceArg },
      annotations: { title: "Client details", ...READ_ONLY },
    },
    run("get_client", getClient)
  );

  registerTool(
    "list_employees",
    {
      title: "Employees",
      description: "Company members with job title and role, plus workload: open tasks, in review, overdue and completed in the last 30 days.",
      inputSchema: { workspace: workspaceArg, query: z.string().optional().describe("Part of a name or email.") },
      annotations: { title: "Employees", ...READ_ONLY },
    },
    run("list_employees", listEmployees)
  );

  registerTool(
    "get_employee_report",
    {
      title: "Employee report",
      description:
        "Performance of one employee over a period (default: last 30 days): tasks completed, on time vs late, average cycle time, logged hours, what is open and overdue now.",
      inputSchema: {
        employee: z.string().describe("Employee name, email or id."),
        workspace: workspaceArg,
        from: z.string().optional().describe("ISO date. Default: 30 days before `to`."),
        to: z.string().optional().describe("ISO date. Default: now."),
      },
      annotations: { title: "Employee report", ...READ_ONLY },
    },
    run("get_employee_report", getEmployeeReport)
  );

  return server;
};
