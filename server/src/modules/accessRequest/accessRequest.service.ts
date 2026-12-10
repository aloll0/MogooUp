import mongoose from "mongoose";
import { AccessRequestModel } from "./accessRequest.model";
import { TaskModel } from "../task/task.model";
import { WorkspaceModel } from "../workspace/workspace.model";
import { MembershipModel, DEFAULT_ROLE_PERMISSIONS, WorkspaceRole } from "../workspace/membership.model";
import { SpaceModel } from "../space/space.model";
import { UserModel } from "../user/user.model";
import { notificationService } from "../notification/notification.service";
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from "../../utils/errors";

const oid = (id: any) => new mongoose.Types.ObjectId(String(id));
const sameId = (a: any, b: any) => !!a && !!b && String(a?._id || a) === String(b?._id || b);
const GRANTABLE_ROLES: WorkspaceRole[] = ["admin", "manager", "member", "guest"];

export type TaskLinkAccess =
  | { status: "granted"; taskId: string; workspaceId: string; spaceId: string }
  | {
      status: "none" | "pending" | "suspended";
      /** "workspace": not in the company yet; "space": in the company but not in this department */
      reason: "workspace" | "space";
      workspace: { _id: string; name: string };
      space: { _id: string; name: string } | null;
      requestedAt?: Date;
    };

export class AccessRequestService {
  private async loadTask(taskId: string) {
    if (!mongoose.Types.ObjectId.isValid(taskId)) {
      throw new NotFoundError("This task does not exist or was deleted");
    }
    const task = (await TaskModel.findOne({ _id: oid(taskId), deleted: { $ne: true } })
      .select("title workspaceId spaceId assignees reporterId viewers")
      .lean()
      .exec()) as any;
    if (!task) {
      throw new NotFoundError("This task does not exist or was deleted");
    }
    return task;
  }

  /** People who can let others into a company: its owner, its active owners/admins, and every system admin. */
  private async approverIds(workspaceId: any, excludeUserId?: string): Promise<string[]> {
    const ws = (await WorkspaceModel.findById(workspaceId).select("ownerId").lean().exec()) as any;
    const [admins, sysAdmins] = await Promise.all([
      MembershipModel.find({ workspaceId: oid(workspaceId), role: { $in: ["owner", "admin"] }, status: "active" }).select("userId").lean().exec(),
      UserModel.find({ isSystemAdmin: true }).select("_id").lean().exec(),
    ]);
    const ids = new Set<string>();
    if (ws?.ownerId) ids.add(String(ws.ownerId));
    admins.forEach((m: any) => ids.add(String(m.userId)));
    sysAdmins.forEach((u: any) => ids.add(String(u._id)));
    if (excludeUserId) ids.delete(excludeUserId);
    return [...ids];
  }

  /** Whether `userId` can manage access to `workspaceId` (approve/reject requests). */
  private async canManage(workspaceId: any, userId: string): Promise<boolean> {
    const user = (await UserModel.findById(userId).select("isSystemAdmin").lean().exec()) as any;
    if (user?.isSystemAdmin) return true;
    const ws = (await WorkspaceModel.findById(workspaceId).select("ownerId").lean().exec()) as any;
    if (ws && sameId(ws.ownerId, userId)) return true;
    const m = (await MembershipModel.findOne({ workspaceId: oid(workspaceId), userId: oid(userId) }).lean().exec()) as any;
    return !!m && m.status === "active" && ["owner", "admin"].includes(m.role);
  }

  /**
   * What happens when someone opens a shared task link: straight in, or ask for access.
   * Mirrors how spaces are locked on the board: owners/admins see everything; others need
   * the department (space) granted, or to be on the task themselves.
   */
  async checkTaskAccess(taskId: string, userId: string): Promise<TaskLinkAccess> {
    const task = await this.loadTask(taskId);
    const granted: TaskLinkAccess = {
      status: "granted",
      taskId: String(task._id),
      workspaceId: String(task.workspaceId),
      spaceId: String(task.spaceId),
    };

    const [user, workspace, space, membership] = await Promise.all([
      UserModel.findById(userId).select("isSystemAdmin").lean().exec() as any,
      WorkspaceModel.findById(task.workspaceId).select("name ownerId").lean().exec() as any,
      SpaceModel.findById(task.spaceId).select("name allowedMembers").lean().exec() as any,
      MembershipModel.findOne({ workspaceId: oid(task.workspaceId), userId: oid(userId) }).lean().exec() as any,
    ]);
    if (!workspace) {
      throw new NotFoundError("This task's company no longer exists");
    }
    if (user?.isSystemAdmin || sameId(workspace.ownerId, userId)) return granted;

    const base = {
      workspace: { _id: String(workspace._id), name: workspace.name },
      space: space ? { _id: String(space._id), name: space.name } : null,
    };

    if (membership && membership.status === "suspended") {
      return { status: "suspended", reason: "workspace", ...base };
    }

    if (membership && membership.status === "active") {
      const isAdmin = ["owner", "admin"].includes(membership.role);
      const inSpace =
        (space?.allowedMembers || []).some((m: any) => sameId(m, userId)) ||
        (membership.allowedSpaces || []).some((s: any) => sameId(s, task.spaceId));
      const onTask =
        sameId(task.reporterId, userId) ||
        (task.assignees || []).some((a: any) => sameId(a, userId)) ||
        (task.viewers || []).some((v: any) => sameId(v, userId));
      if (isAdmin || inSpace || onTask) return granted;
    }

    const reason = membership ? "space" : "workspace";
    const pending = (await AccessRequestModel.findOne({
      workspaceId: oid(task.workspaceId),
      userId: oid(userId),
      status: "pending",
      ...(reason === "space" ? { spaceId: oid(task.spaceId) } : {}),
    })
      .sort({ createdAt: -1 })
      .lean()
      .exec()) as any;

    return pending
      ? { status: "pending", reason, ...base, requestedAt: pending.createdAt }
      : { status: "none", reason, ...base };
  }

  /** Ask the company's admins to let the current user open this task. */
  async requestTaskAccess(taskId: string, userId: string, message?: string): Promise<TaskLinkAccess> {
    const access = await this.checkTaskAccess(taskId, userId);
    if (access.status === "granted" || access.status === "pending") return access;
    if (access.status === "suspended") {
      throw new ForbiddenError("Your access to this company is suspended. Contact its administrator.");
    }

    const task = await this.loadTask(taskId);
    const requester = (await UserModel.findById(userId).select("fullName email").lean().exec()) as any;
    if (!requester) throw new NotFoundError("User not found");

    const request = await AccessRequestModel.create({
      workspaceId: task.workspaceId,
      spaceId: task.spaceId,
      taskId: task._id,
      userId: oid(userId),
      status: "pending",
      message: (message || "").trim().slice(0, 500),
    });

    const where = access.space ? `«${access.space.name}» في ${access.workspace.name}` : access.workspace.name;
    const recipients = await this.approverIds(task.workspaceId, userId);
    for (const recipientId of recipients) {
      await notificationService.createNotification(
        recipientId,
        "طلب وصول إلى مهمة",
        `${requester.fullName} (${requester.email}) يطلب الوصول إلى مهمة "${task.title}" — ${where}`,
        "access_request",
        userId,
        String(request._id),
        "access_request"
      );
    }

    return { ...access, status: "pending", requestedAt: request.createdAt };
  }

  /** Requests the current user can act on: every company for system admins, otherwise the ones they own/admin. */
  async listRequests(userId: string, status: string = "pending") {
    const user = (await UserModel.findById(userId).select("isSystemAdmin").lean().exec()) as any;
    const filter: any = {};
    if (["pending", "approved", "rejected"].includes(status)) filter.status = status;

    if (!user?.isSystemAdmin) {
      const [owned, adminOf] = await Promise.all([
        WorkspaceModel.find({ ownerId: oid(userId) }).select("_id").lean().exec(),
        MembershipModel.find({ userId: oid(userId), role: { $in: ["owner", "admin"] }, status: "active" }).select("workspaceId").lean().exec(),
      ]);
      const ids = new Set<string>([...owned.map((w: any) => String(w._id)), ...adminOf.map((m: any) => String(m.workspaceId))]);
      if (ids.size === 0) return [];
      filter.workspaceId = { $in: [...ids].map(oid) };
    }

    return AccessRequestModel.find(filter)
      .sort({ createdAt: -1 })
      .limit(200)
      .populate("userId", "fullName email avatarUrl jobTitle")
      .populate("workspaceId", "name")
      .populate("spaceId", "name color")
      .populate("taskId", "title")
      .populate("decidedBy", "fullName")
      .lean()
      .exec();
  }

  private async loadPendingForDecision(requestId: string, deciderId: string) {
    if (!mongoose.Types.ObjectId.isValid(requestId)) throw new NotFoundError("Access request not found");
    const request = await AccessRequestModel.findById(requestId).exec();
    if (!request) throw new NotFoundError("Access request not found");
    if (!(await this.canManage(request.workspaceId, deciderId))) {
      throw new ForbiddenError("Only the company's owner, its admins or a system administrator can answer this request");
    }
    if (request.status !== "pending") {
      throw new ConflictError(request.status === "approved" ? "This request was already approved" : "This request was already rejected");
    }
    return request;
  }

  /** Let the person in: join the company if needed (with `role`) and open the task's department to them. */
  async approve(requestId: string, deciderId: string, requestedRole: string = "member") {
    if (!GRANTABLE_ROLES.includes(requestedRole as WorkspaceRole)) {
      throw new BadRequestError("Invalid role");
    }
    const role = requestedRole as WorkspaceRole;
    const request = await this.loadPendingForDecision(requestId, deciderId);
    const requester = (await UserModel.findById(request.userId).select("_id").lean().exec()) as any;
    if (!requester) {
      request.status = "rejected";
      request.decidedBy = oid(deciderId);
      request.decidedAt = new Date();
      await request.save();
      throw new NotFoundError("The person who asked no longer has an account");
    }

    const workspaceId = request.workspaceId;
    const userId = request.userId;
    let membership = await MembershipModel.findOne({ workspaceId, userId }).exec();
    if (!membership) {
      membership = await MembershipModel.create({
        workspaceId,
        userId,
        role,
        status: "active",
        permissions: { ...DEFAULT_ROLE_PERMISSIONS[role as WorkspaceRole] },
      });
      request.grantedRole = role;
    } else if (membership.status !== "active") {
      membership.status = "active";
      await membership.save();
    }

    if (request.spaceId) {
      await Promise.all([
        MembershipModel.updateOne({ _id: membership._id }, { $addToSet: { allowedSpaces: request.spaceId } }),
        SpaceModel.updateOne({ _id: request.spaceId, workspaceId }, { $addToSet: { allowedMembers: userId } }),
      ]);
    }

    request.status = "approved";
    request.decidedBy = oid(deciderId);
    request.decidedAt = new Date();
    await request.save();

    // Other open requests from the same person for the same company/department are now answered too
    await AccessRequestModel.updateMany(
      { _id: { $ne: request._id }, workspaceId, userId, status: "pending", spaceId: request.spaceId },
      { $set: { status: "approved", decidedBy: oid(deciderId), decidedAt: new Date() } }
    );

    const [ws, task] = await Promise.all([
      WorkspaceModel.findById(workspaceId).select("name").lean().exec() as any,
      request.taskId ? (TaskModel.findOne({ _id: request.taskId, deleted: { $ne: true } }).select("title").lean().exec() as any) : null,
    ]);
    await notificationService.createNotification(
      String(userId),
      "تمت الموافقة على طلب الوصول",
      task ? `يمكنك الآن فتح مهمة "${task.title}" في ${ws?.name || ""}` : `أصبح لديك وصول إلى ${ws?.name || ""}`,
      "access_granted",
      deciderId,
      task ? String(task._id) : String(workspaceId),
      task ? "task" : "workspace"
    );

    return request;
  }

  async reject(requestId: string, deciderId: string) {
    const request = await this.loadPendingForDecision(requestId, deciderId);
    request.status = "rejected";
    request.decidedBy = oid(deciderId);
    request.decidedAt = new Date();
    await request.save();

    const ws = (await WorkspaceModel.findById(request.workspaceId).select("name").lean().exec()) as any;
    await notificationService.createNotification(
      String(request.userId),
      "تم رفض طلب الوصول",
      `لم تتم الموافقة على طلبك للوصول إلى ${ws?.name || "الشركة"}`,
      "access_rejected",
      deciderId,
      String(request.workspaceId),
      "workspace"
    );
    return request;
  }
}

export const accessRequestService = new AccessRequestService();
