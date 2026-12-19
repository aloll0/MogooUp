import mongoose from "mongoose";
import { IStatusHistory } from "./task.model";

type Change = { old: unknown; new: unknown };
type TaskLike = Record<string, any>;

const clip = (text: string, max = 300) => (text.length > max ? `${text.slice(0, max)}…` : text);

/** Same date written as a Date, an ISO string or nothing compares equal. */
const dateKey = (value: unknown) => (value ? new Date(value as string).getTime() : 0);

// Attachments hold whole files and checklists hold ids: log what a person would read instead
const READABLE: Record<string, (value: any) => unknown> = {
  tags: (v) => (v || []).join("، "),
  attachments: (v) => clip((v || []).map((a: any) => a.name).join("، ")),
  checklist: (v) => clip((v || []).map((c: any) => `${c.isCompleted ? "✓" : "○"} ${c.title}`).join("، ")),
  loggedTime: (v) => (v || []).reduce((sum: number, l: any) => sum + (Number(l.hours) || 0), 0),
  timeEstimate: (v) => Number(v) || 0,
};

const REFERENCES: Record<string, { model: string; field: string }> = {
  listId: { model: "List", field: "name" },
  spaceId: { model: "Space", field: "name" },
  workspaceId: { model: "Workspace", field: "name" },
  clientProjectId: { model: "ClientProject", field: "clientName" },
};

const nameOf = async (ref: { model: string; field: string }, id: unknown): Promise<string> => {
  if (!id) return "";
  const doc = (await mongoose.model(ref.model).findById(id).select(ref.field).lean().exec()) as TaskLike | null;
  return String(doc?.[ref.field] ?? "");
};

/** Changes to dates, tags, files, checklist, time and location, as before/after values for the activity log. */
export const describeExtraChanges = async (task: TaskLike, update: TaskLike): Promise<Record<string, Change>> => {
  const changes: Record<string, Change> = {};

  if (update.startDate !== undefined && dateKey(update.startDate) !== dateKey(task.startDate)) {
    changes.startDate = { old: task.startDate || "", new: update.startDate || "" };
  }
  for (const [field, read] of Object.entries(READABLE)) {
    if (update[field] === undefined) continue;
    const before = read(task[field]);
    const after = read(update[field]);
    if (before !== after) changes[field] = { old: before, new: after };
  }
  for (const [field, ref] of Object.entries(REFERENCES)) {
    if (update[field] === undefined || String(update[field] || "") === String(task[field] || "")) continue;
    const [before, after] = await Promise.all([nameOf(ref, task[field]), nameOf(ref, update[field])]);
    changes[field] = { old: before, new: after };
  }
  return changes;
};

export const isSameDate = (a: unknown, b: unknown) => dateKey(a) === dateKey(b);

/** Closes the current status entry, opens one for `newStatus`, and recalculates the time totals. */
export const statusTransition = (task: TaskLike, newStatus: string, now: Date): TaskLike => {
  const history: IStatusHistory[] = (task.statusHistory || []).map((h: any) => (typeof h.toObject === "function" ? h.toObject() : { ...h }));
  const last = history[history.length - 1];
  if (last && !last.leftAt) {
    last.leftAt = now;
    last.durationMs = now.getTime() - new Date(last.enteredAt).getTime();
  }
  history.push({ status: newStatus, enteredAt: now });

  const totalFor = (...statuses: string[]) =>
    history
      .filter((h) => statuses.includes(h.status))
      .reduce((sum, h) => sum + (h.durationMs || new Date(h.leftAt || now).getTime() - new Date(h.enteredAt).getTime()), 0);

  const fields: TaskLike = {
    statusHistory: history,
    timeInQueueMs: totalFor("to-do"),
    timeInProgressMs: totalFor("in-progress"),
    timeInReviewMs: totalFor("review", "revision-requested"),
  };
  if (newStatus === "in-progress" && !task.startDate) fields.startDate = now;
  if (newStatus === "done") fields.totalCycleTimeMs = now.getTime() - new Date(history[0].enteredAt).getTime();
  return fields;
};

/** What to keep in the log about tasks that are about to be erased together with their column or space. */
export const describeErasedTasks = async (filter: Record<string, unknown>) => {
  const tasks = await mongoose
    .model("Task")
    .find({ ...filter, deleted: { $ne: true } })
    .select("title status assignees spaceId dueDate")
    .limit(1000)
    .lean()
    .exec();
  return (tasks as TaskLike[]).map((t) => ({
    _id: t._id,
    title: t.title,
    status: t.status,
    assignees: t.assignees,
    spaceId: t.spaceId,
    dueDate: t.dueDate,
  }));
};
