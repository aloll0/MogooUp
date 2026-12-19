import mongoose, { Connection, Model, Types } from "mongoose";
import { config } from "../../config";
import { logger } from "../../utils/logger";
import { TaskModel } from "../task/task.model";
import { SpaceModel } from "../space/space.model";
import { ListModel } from "../list/list.model";
import { ClientProjectModel } from "../clientProject/clientProject.model";
import { MembershipModel } from "../workspace/membership.model";
import { WorkspaceModel } from "../workspace/workspace.model";
import { UserModel } from "../user/user.model";
import { CommentModel } from "../comment/comment.model";
import { ActivityLogModel } from "../activity/activity.model";

/**
 * Claude's tools read platform data through here. When MONGODB_READONLY_URI is set the reads go
 * through a database user that MongoDB itself stops from writing; otherwise they use the app's
 * normal connection (the tools still never write).
 */
let readonlyConnection: Connection | null = null;

export const initReadonlyConnection = async (): Promise<void> => {
  const uri = config.mcp.readonlyMongoUri;
  if (!uri) {
    logger.warn("MONGODB_READONLY_URI is not set: Claude reports read through the main database connection.");
    return;
  }
  try {
    // A read-only user may not create collections or indexes, so never try.
    const conn = mongoose.createConnection(uri, { autoIndex: false, autoCreate: false });
    await conn.asPromise();
    readonlyConnection = conn;
    logger.info("Claude reports use the read-only MongoDB connection.");
  } catch (error: any) {
    logger.error("Read-only MongoDB connection failed; Claude reports fall back to the main connection.", {
      message: error?.message,
    });
  }
};

export const isUsingReadonlyConnection = () => readonlyConnection !== null;

const pick = <T>(base: Model<T>): Model<T> => {
  if (!readonlyConnection) return base;
  return (readonlyConnection.models[base.modelName] as Model<T> | undefined) ?? readonlyConnection.model<T>(base.modelName, base.schema);
};

export const db = {
  get Task() { return pick(TaskModel); },
  get Space() { return pick(SpaceModel); },
  get List() { return pick(ListModel); },
  get Client() { return pick(ClientProjectModel); },
  get Membership() { return pick(MembershipModel); },
  get Workspace() { return pick(WorkspaceModel); },
  get User() { return pick(UserModel); },
  get Comment() { return pick(CommentModel); },
  get Activity() { return pick(ActivityLogModel); },
};

/* ------------------------------------------------------------------ */
/* What the signed-in person may see (same rules as the web app)       */
/* ------------------------------------------------------------------ */

export type Filter = Record<string, unknown>;

export interface WorkspaceScope {
  id: string;
  objectId: Types.ObjectId;
  name: string;
  /** "full": the whole company. "limited": only their departments and tasks they're on. */
  access: "full" | "limited";
  role: string;
  /** Every task query for this company starts from this filter. */
  taskFilter: Filter;
  canViewClients: boolean;
}

export interface UserScope {
  userId: string;
  name: string;
  email: string;
  isSystemAdmin: boolean;
  workspaces: WorkspaceScope[];
}

export class ToolError extends Error {}

const sameId = (a: unknown, b: unknown) => String(a ?? "") === String(b ?? "");

export const getUserScope = async (userId: string): Promise<UserScope> => {
  const uid = new Types.ObjectId(userId);
  const user = await db.User.findById(uid).select("fullName email isSystemAdmin").lean().exec();
  if (!user) throw new ToolError("Account not found.");

  const memberships = await db.Membership.find({ userId: uid, status: "active" })
    .select("workspaceId role permissions allowedSpaces")
    .lean()
    .exec();

  const workspaces = user.isSystemAdmin
    ? await db.Workspace.find({}).select("name ownerId").sort({ name: 1 }).lean().exec()
    : await db.Workspace.find({
        $or: [{ ownerId: uid }, { _id: { $in: memberships.map((m) => m.workspaceId) } }],
      })
        .select("name ownerId")
        .sort({ name: 1 })
        .lean()
        .exec();

  const scopes: WorkspaceScope[] = [];
  for (const ws of workspaces) {
    const membership = memberships.find((m) => sameId(m.workspaceId, ws._id));
    const isOwner = sameId(ws.ownerId, uid);
    const full = !!user.isSystemAdmin || isOwner || ["owner", "admin"].includes(membership?.role || "");
    const role = user.isSystemAdmin ? "system-admin" : isOwner ? "owner" : membership?.role || "member";
    const base: Filter = { workspaceId: ws._id, deleted: { $ne: true } };

    let taskFilter: Filter = base;
    if (!full) {
      const allowedSpaces = await db.Space.find({
        workspaceId: ws._id,
        $or: [{ allowedMembers: uid }, { _id: { $in: membership?.allowedSpaces || [] } }],
      })
        .select("_id")
        .lean()
        .exec();
      taskFilter = {
        ...base,
        $or: [
          { spaceId: { $in: allowedSpaces.map((s) => s._id) } },
          { reporterId: uid },
          { assignees: uid },
          { viewers: uid },
        ],
      };
    }

    const perms = membership?.permissions as unknown as { canViewClients?: boolean } | undefined;
    scopes.push({
      id: String(ws._id),
      objectId: ws._id as Types.ObjectId,
      name: ws.name,
      access: full ? "full" : "limited",
      role,
      taskFilter,
      canViewClients: full || (perms?.canViewClients ?? role !== "guest"),
    });
  }

  return {
    userId,
    name: user.fullName,
    email: user.email,
    isSystemAdmin: !!user.isSystemAdmin,
    workspaces: scopes,
  };
};

const normalize = (s: string) => s.trim().toLowerCase();

/** Companies matching `term` (id or part of the name); all of them when `term` is empty. */
export const pickWorkspaces = (scope: UserScope, term?: string): WorkspaceScope[] => {
  if (scope.workspaces.length === 0) throw new ToolError("This account is not a member of any company.");
  if (!term || !term.trim()) return scope.workspaces;
  const t = normalize(term);
  const exact = scope.workspaces.filter((w) => w.id === term.trim() || normalize(w.name) === t);
  const matches = exact.length ? exact : scope.workspaces.filter((w) => normalize(w.name).includes(t));
  if (matches.length === 0) {
    throw new ToolError(
      `No company matches "${term}". Companies you can see: ${scope.workspaces.map((w) => w.name).join(", ")}.`
    );
  }
  return matches;
};

export const workspaceById = (scope: UserScope, id: unknown) => scope.workspaces.find((w) => sameId(w.id, id));

/** Task filter for several companies at once, plus extra conditions. */
export const tasksFilter = (workspaces: WorkspaceScope[], ...extra: Filter[]): Filter => {
  const scoped: Filter = workspaces.length === 1 ? workspaces[0].taskFilter : { $or: workspaces.map((w) => w.taskFilter) };
  const parts = [scoped, ...extra.filter((e) => Object.keys(e).length > 0)];
  return parts.length === 1 ? parts[0] : { $and: parts };
};

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export const containsRegex = (term: string) => new RegExp(escapeRegex(term.trim()), "i");

const isObjectId = (s: string) => /^[a-f\d]{24}$/i.test(s.trim());

/** People in these companies whose id, name or email matches. */
export const findPeople = async (workspaces: WorkspaceScope[], term: string) => {
  const wsIds = workspaces.map((w) => w.objectId);
  const [memberships, owners] = await Promise.all([
    db.Membership.find({ workspaceId: { $in: wsIds } }).select("userId").lean().exec(),
    db.Workspace.find({ _id: { $in: wsIds } }).select("ownerId").lean().exec(),
  ]);
  const ids = [...memberships.map((m) => m.userId), ...owners.map((o) => o.ownerId)];
  const query: Filter = { _id: { $in: ids } };
  if (isObjectId(term)) query._id = new Types.ObjectId(term.trim());
  else query.$or = [{ fullName: containsRegex(term) }, { email: containsRegex(term) }];
  const people = await db.User.find(query).select("fullName email").limit(20).lean().exec();
  return people.filter((p) => ids.some((id) => sameId(id, p._id)));
};

export const findSpaces = async (workspaces: WorkspaceScope[], term: string) => {
  const query: Filter = { workspaceId: { $in: workspaces.map((w) => w.objectId) } };
  if (isObjectId(term)) query._id = new Types.ObjectId(term.trim());
  else query.name = containsRegex(term);
  return db.Space.find(query).select("name workspaceId").limit(50).lean().exec();
};

export const findClients = async (workspaces: WorkspaceScope[], term: string) => {
  const allowed = workspaces.filter((w) => w.canViewClients);
  if (allowed.length === 0) throw new ToolError("This account is not allowed to see clients.");
  const query: Filter = { workspaceId: { $in: allowed.map((w) => w.objectId) } };
  if (isObjectId(term)) query._id = new Types.ObjectId(term.trim());
  else query.clientName = containsRegex(term);
  return db.Client.find(query).select("clientName workspaceId").limit(50).lean().exec();
};

/** Statuses that mean the work is finished (not counted as open or overdue). */
export const CLOSED_STATUSES = ["done", "completed", "cancelled", "canceled", "rejected"];
export const isClosed = (status: unknown) => CLOSED_STATUSES.includes(String(status || "").toLowerCase());
export const openFilter: Filter = { status: { $nin: CLOSED_STATUSES } };
export const overdueFilter = (now: Date): Filter => ({ status: { $nin: CLOSED_STATUSES }, dueDate: { $lt: now } });

/** Tasks marked done within [from, to] (uses the status history; falls back to the last update). */
export const completedBetween = (from?: Date, to?: Date): Filter => {
  const range: Filter = {};
  if (from) range.$gte = from;
  if (to) range.$lte = to;
  if (!from && !to) return { status: "done" };
  return {
    status: "done",
    $or: [
      { statusHistory: { $elemMatch: { status: "done", enteredAt: range } } },
      { "statusHistory.status": { $ne: "done" }, updatedAt: range },
    ],
  };
};

/** When the task was (last) marked done. */
export const completedAt = (task: { status?: string; statusHistory?: { status: string; enteredAt?: Date }[]; updatedAt?: Date }) => {
  if (task.status !== "done") return undefined;
  const entries = (task.statusHistory || []).filter((h) => h.status === "done" && h.enteredAt);
  const last = entries[entries.length - 1];
  return last?.enteredAt ? new Date(last.enteredAt) : task.updatedAt ? new Date(task.updatedAt) : undefined;
};
