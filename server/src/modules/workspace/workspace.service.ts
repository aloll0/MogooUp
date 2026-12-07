import mongoose from "mongoose";
import { workspaceRepository } from "./workspace.repository";
import { userRepository } from "../user/user.repository";
import { IWorkspace, WorkspaceModel } from "./workspace.model";
import { IMembership, WorkspaceRole, DEFAULT_ROLE_PERMISSIONS, IWorkspacePermissions } from "./membership.model";
import { ConflictError, NotFoundError, ForbiddenError } from "../../utils/errors";

export class WorkspaceService {
  private generateSlug(name: string): string {
    let slug = name
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, "")
      .replace(/[\s_]+/g, "-")
      .replace(/^-+|-+$/g, "");

    if (!slug) {
      slug = `workspace-${Math.random().toString(36).substring(2, 8)}`;
    }
    return slug;
  }

  async createWorkspace(name: string, customSlug: string | undefined, ownerId: string): Promise<IWorkspace> {
    const slug = customSlug ? this.generateSlug(customSlug) : this.generateSlug(name);
    
    // Check if slug is already taken
    const existingWorkspace = await workspaceRepository.findBySlug(slug);
    if (existingWorkspace) {
      throw new ConflictError("A workspace with this URL slug already exists");
    }

    // Create Workspace
    const workspace = await workspaceRepository.createWorkspace(name, slug, ownerId);

    // Automatically join owner as workspace owner with owner permissions
    await workspaceRepository.createMembership(
      workspace._id.toString(),
      ownerId,
      "owner",
      "active",
      DEFAULT_ROLE_PERMISSIONS.owner
    );

    // Automatically create a default Space ("General Space") and the 4 default lists
    const SpaceModel = mongoose.model("Space");
    const ListModel = mongoose.model("List");
    
    const defaultSpace = await SpaceModel.create({
      workspaceId: workspace._id,
      name: "General Space",
      description: "Default space for project tasks",
      color: "#8b5cf6",
      isPrivate: false,
      allowedMembers: [],
    });

    await ListModel.create([
      { spaceId: defaultSpace._id, name: "To Do", position: 1000 },
      { spaceId: defaultSpace._id, name: "In Progress", position: 2000 },
      { spaceId: defaultSpace._id, name: "Review", position: 3000 },
      { spaceId: defaultSpace._id, name: "Done", position: 4000 },
    ]);

    return workspace;
  }

  async getUserWorkspaces(userId: string): Promise<IWorkspace[]> {
    const user = await mongoose.model("User").findById(userId);
    if (user?.isSystemAdmin) {
      return WorkspaceModel.find({}).exec();
    }
    return workspaceRepository.findUserWorkspaces(userId);
  }

  async deleteWorkspace(workspaceId: string, userId: string): Promise<void> {
    const user = await mongoose.model("User").findById(userId);
    const isSysAdmin = user?.isSystemAdmin;
    const workspace = await workspaceRepository.findById(workspaceId);
    if (!workspace) {
      throw new NotFoundError("Workspace not found");
    }
    const isOwner = workspace.ownerId?.toString() === userId || (workspace.ownerId as any)?._id?.toString() === userId;
    if (!isSysAdmin && !isOwner) {
      throw new ForbiddenError("Only the workspace owner or system administrator can delete this workspace");
    }

    const SpaceModel = mongoose.model("Space");
    const ListModel = mongoose.model("List");
    const TaskModel = mongoose.model("Task");
    const ClientProjectModel = mongoose.model("ClientProject");
    const MembershipModel = mongoose.model("Membership");

    // Models that only exist once their module is loaded: skip any that aren't registered
    const optionalModel = (name: string) => (mongoose.modelNames().includes(name) ? mongoose.model(name) : null);
    const wsObjId = new mongoose.Types.ObjectId(workspaceId);

    const tasks = await TaskModel.find({ workspaceId: wsObjId }, "_id");
    const taskIds = tasks.map((t: any) => t._id);
    const spaces = await SpaceModel.find({ workspaceId: wsObjId }, "_id");
    const spaceIds = spaces.map((s: any) => s._id);

    await optionalModel("Comment")?.deleteMany({ taskId: { $in: taskIds } });
    await optionalModel("Notification")?.deleteMany({ entityId: { $in: [...taskIds, ...spaceIds, wsObjId] } });
    await optionalModel("ActivityLog")?.deleteMany({ workspaceId: wsObjId });
    await optionalModel("Goal")?.deleteMany({ workspaceId: wsObjId });
    await optionalModel("Folder")?.deleteMany({ spaceId: { $in: spaceIds } });
    const AccessRequestModel = optionalModel("AccessRequest");
    if (AccessRequestModel) {
      const requests = await AccessRequestModel.find({ workspaceId: wsObjId }, "_id");
      const requestIds = requests.map((r: any) => r._id);
      await optionalModel("Notification")?.deleteMany({ entityId: { $in: requestIds } });
      await AccessRequestModel.deleteMany({ workspaceId: wsObjId });
    }

    await TaskModel.deleteMany({ workspaceId: wsObjId });
    await ListModel.deleteMany({ spaceId: { $in: spaceIds } });
    await SpaceModel.deleteMany({ workspaceId: wsObjId });
    await ClientProjectModel.deleteMany({ workspaceId: wsObjId });
    await MembershipModel.deleteMany({ workspaceId: wsObjId });
    await WorkspaceModel.findByIdAndDelete(workspaceId);
  }

  async getWorkspaceBySlug(slug: string, userId: string): Promise<IWorkspace> {
    const workspace = await workspaceRepository.findBySlug(slug);
    if (!workspace) {
      throw new NotFoundError("Workspace not found");
    }

    // Verify requesting user is a member of the workspace or system admin
    const user = await mongoose.model("User").findById(userId);
    const isSysAdmin = user?.isSystemAdmin;
    const membership = await workspaceRepository.findMembership(workspace._id.toString(), userId);
    if (!isSysAdmin && (!membership || membership.status !== "active")) {
      throw new ForbiddenError("You do not have access to this workspace");
    }

    return workspace;
  }

  async getWorkspaceMembers(workspaceId: string, userId: string) {
    // Validate requestor is member or system admin
    const user = await mongoose.model("User").findById(userId);
    const isSysAdmin = user?.isSystemAdmin;
    const membership = await workspaceRepository.findMembership(workspaceId, userId);
    if (!isSysAdmin && (!membership || membership.status !== "active")) {
      throw new ForbiddenError("Access denied. You are not a member of this workspace.");
    }

    return workspaceRepository.findWorkspaceMembers(workspaceId);
  }

  /**
   * Public profile of a workspace member: who they are, their position, and what
   * they are working on in this workspace.
   */
  async getMemberProfile(workspaceId: string, targetUserId: string, requestorId: string) {
    if (!mongoose.Types.ObjectId.isValid(targetUserId)) {
      throw new NotFoundError("User not found");
    }
    const requestor = await mongoose.model("User").findById(requestorId).lean().exec() as any;
    const isSysAdmin = requestor?.isSystemAdmin;
    const requestorMembership = await workspaceRepository.findMembership(workspaceId, requestorId);
    if (!isSysAdmin && (!requestorMembership || requestorMembership.status !== "active")) {
      throw new ForbiddenError("Access denied. You are not a member of this workspace.");
    }

    const targetUser = await mongoose
      .model("User")
      .findById(targetUserId, "fullName email avatarUrl phoneNumber jobTitle bio skills isSystemAdmin createdAt")
      .lean()
      .exec() as any;
    if (!targetUser) {
      throw new NotFoundError("User not found");
    }

    const workspaceObjId = new mongoose.Types.ObjectId(workspaceId);
    const targetObjId = new mongoose.Types.ObjectId(targetUserId);
    const targetMembership = await mongoose
      .model("Membership")
      .findOne({ workspaceId: workspaceObjId, userId: targetObjId })
      .lean()
      .exec() as any;
    if (!targetMembership && targetUserId !== requestorId && !targetUser.isSystemAdmin) {
      throw new NotFoundError("This person is not a member of this workspace");
    }

    const TaskModel = mongoose.model("Task");
    const baseFilter = { workspaceId: workspaceObjId, assignees: targetObjId, deleted: { $ne: true } };
    const now = new Date();
    const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const [total, done, inProgress, inReview, overdue, doneLast30, recentTasks] = await Promise.all([
      TaskModel.countDocuments(baseFilter),
      TaskModel.countDocuments({ ...baseFilter, status: "done" }),
      TaskModel.countDocuments({ ...baseFilter, status: "in-progress" }),
      TaskModel.countDocuments({ ...baseFilter, status: { $in: ["review", "revision-requested"] } }),
      TaskModel.countDocuments({ ...baseFilter, status: { $nin: ["done", "cancelled"] }, dueDate: { $lt: now } }),
      TaskModel.countDocuments({ ...baseFilter, status: "done", updatedAt: { $gte: monthAgo } }),
      TaskModel.find(baseFilter, "title status priority dueDate spaceId listId updatedAt")
        .sort({ updatedAt: -1 })
        .limit(12)
        .lean()
        .exec(),
    ]);

    return {
      user: {
        _id: targetUser._id,
        fullName: targetUser.fullName,
        email: targetUser.email,
        avatarUrl: targetUser.avatarUrl || "",
        phoneNumber: targetUser.phoneNumber || "",
        jobTitle: targetUser.jobTitle || "",
        bio: targetUser.bio || "",
        skills: targetUser.skills || [],
        createdAt: targetUser.createdAt,
      },
      membership: targetMembership
        ? { role: targetMembership.role, status: targetMembership.status, joinedAt: targetMembership.createdAt }
        : { role: targetUser.isSystemAdmin ? "owner" : "member", status: "active", joinedAt: targetUser.createdAt },
      stats: {
        total,
        done,
        inProgress,
        inReview,
        overdue,
        open: Math.max(0, total - done),
        doneLast30,
        completionRate: total > 0 ? Math.round((done / total) * 100) : 0,
      },
      recentTasks,
    };
  }

  /** Workspace owners/admins (or the person themself) can set someone's position. */
  async setMemberJobTitle(workspaceId: string, targetUserId: string, requestorId: string, jobTitle: string) {
    if (targetUserId !== requestorId) {
      const requestor = await mongoose.model("User").findById(requestorId).lean().exec() as any;
      const requestorMembership = await workspaceRepository.findMembership(workspaceId, requestorId);
      const canManage = requestor?.isSystemAdmin || (requestorMembership && ["owner", "admin"].includes(requestorMembership.role));
      if (!canManage) {
        throw new ForbiddenError("Only workspace owners or admins can change a member's position");
      }
      const targetMembership = await workspaceRepository.findMembership(workspaceId, targetUserId);
      if (!targetMembership) {
        throw new NotFoundError("Member not found in workspace");
      }
    }
    await mongoose.model("User").updateOne(
      { _id: new mongoose.Types.ObjectId(targetUserId) },
      { $set: { jobTitle: (jobTitle || "").trim().slice(0, 80) } }
    );
  }

  async inviteMember(
    workspaceId: string,
    email: string,
    role: WorkspaceRole,
    inviterId: string,
    customPermissions?: Partial<IWorkspacePermissions>,
    allowedSpaces?: string[],
    jobTitle?: string
  ): Promise<IMembership> {
    // 1. Validate inviter is Owner or Admin or has canInviteMembers permission or is system admin
    const user = await mongoose.model("User").findById(inviterId);
    const isSysAdmin = user?.isSystemAdmin;
    const inviterMembership = await workspaceRepository.findMembership(workspaceId, inviterId);
    const isOwnerOrAdmin = inviterMembership && ["owner", "admin"].includes(inviterMembership.role);
    const canInvite = inviterMembership?.permissions?.canInviteMembers;

    if (!isSysAdmin && !isOwnerOrAdmin && !canInvite) {
      throw new ForbiddenError("Only workspace owners, admins, or authorized members can invite new members");
    }

    // 2. Find target user by email
    const targetUser = await userRepository.findByEmail(email);
    if (!targetUser) {
      throw new NotFoundError(`User with email ${email} is not registered on the platform yet.`);
    }

    // 3. Check if target user is already a member. Use the stored record only: findMembership
    // invents an owner membership for every system admin, which made them impossible to add.
    const existingMembership = await workspaceRepository.findStoredMembership(workspaceId, targetUser._id.toString());
    if (existingMembership) {
      throw new ConflictError("This user is already a member of this workspace");
    }

    // 4. Merge permissions
    const permissions: IWorkspacePermissions = {
      ...(DEFAULT_ROLE_PERMISSIONS[role] || DEFAULT_ROLE_PERMISSIONS.member),
      ...(customPermissions || {}),
    };

    // 5. Create membership
    const newMembership = await workspaceRepository.createMembership(
      workspaceId,
      targetUser._id.toString(),
      role,
      "active",
      permissions
    );

    if (allowedSpaces && allowedSpaces.length > 0) {
      const spaceObjIds = allowedSpaces.map((id) => new mongoose.Types.ObjectId(id));
      await workspaceRepository.updateMembership(workspaceId, targetUser._id.toString(), {
        allowedSpaces: spaceObjIds,
      });

      // Synchronize SpaceModel
      const SpaceModel = mongoose.model("Space");
      await SpaceModel.updateMany(
        { _id: { $in: spaceObjIds }, workspaceId: new mongoose.Types.ObjectId(workspaceId) },
        { $addToSet: { allowedMembers: targetUser._id } }
      );
    }

    if (jobTitle && jobTitle.trim()) {
      await mongoose.model("User").updateOne({ _id: targetUser._id }, { $set: { jobTitle: jobTitle.trim().slice(0, 80) } });
    }

    return newMembership;
  }

  async updateMemberRoleAndPermissions(
    workspaceId: string,
    targetUserId: string,
    requestorId: string,
    role?: WorkspaceRole,
    permissions?: Partial<IWorkspacePermissions>,
    allowedSpaces?: string[]
  ): Promise<IMembership> {
    const user = await mongoose.model("User").findById(requestorId);
    const isSysAdmin = user?.isSystemAdmin;
    const requestorMembership = await workspaceRepository.findMembership(workspaceId, requestorId);
    const workspace = await workspaceRepository.findById(workspaceId);
    const isOwner = workspace && (workspace.ownerId?.toString() === requestorId || (workspace.ownerId as any)?._id?.toString() === requestorId);

    if (!isSysAdmin && !isOwner && (!requestorMembership || !["owner", "admin"].includes(requestorMembership.role))) {
      throw new ForbiddenError("Only workspace owners or admins can modify member roles and permissions");
    }

    const targetMembership = await workspaceRepository.findMembership(workspaceId, targetUserId);
    if (!targetMembership) {
      throw new NotFoundError("Member not found in workspace");
    }
    if (targetMembership.role === "owner" && !isOwner && !isSysAdmin) {
      throw new ForbiddenError("Cannot modify the workspace owner's role or permissions");
    }

    const updateData: any = {};
    if (role) {
      updateData.role = role;
      if (!permissions) {
        updateData.permissions = DEFAULT_ROLE_PERMISSIONS[role];
      }
    }
    if (permissions) {
      const permsObj = (targetMembership.permissions as any);
      const existingPerms = permsObj?.toObject
        ? permsObj.toObject()
        : targetMembership.permissions || DEFAULT_ROLE_PERMISSIONS[role || targetMembership.role];
      updateData.permissions = {
        ...existingPerms,
        ...permissions,
      };
    }

    if (allowedSpaces !== undefined) {
      const spaceObjIds = allowedSpaces.map((id) => new mongoose.Types.ObjectId(id));
      updateData.allowedSpaces = spaceObjIds;

      // Synchronize SpaceModel allowedMembers
      const SpaceModel = mongoose.model("Space");
      const targetUserObjId = new mongoose.Types.ObjectId(targetUserId);

      if (spaceObjIds.length > 0) {
        await SpaceModel.updateMany(
          { _id: { $in: spaceObjIds }, workspaceId: new mongoose.Types.ObjectId(workspaceId) },
          { $addToSet: { allowedMembers: targetUserObjId } }
        );
      }
      await SpaceModel.updateMany(
        { _id: { $nin: spaceObjIds }, workspaceId: new mongoose.Types.ObjectId(workspaceId) },
        { $pull: { allowedMembers: targetUserObjId } }
      );
    }

    const updated = await workspaceRepository.updateMembership(workspaceId, targetUserId, updateData);
    if (!updated) {
      throw new NotFoundError("Membership record not found");
    }
    return updated;
  }

  async removeMember(
    workspaceId: string,
    targetUserId: string,
    requestorId: string
  ): Promise<void> {
    const user = await mongoose.model("User").findById(requestorId);
    const isSysAdmin = user?.isSystemAdmin;
    const requestorMembership = await workspaceRepository.findMembership(workspaceId, requestorId);
    const workspace = await workspaceRepository.findById(workspaceId);
    const isOwner = workspace && (workspace.ownerId?.toString() === requestorId || (workspace.ownerId as any)?._id?.toString() === requestorId);

    if (!isSysAdmin && !isOwner && (!requestorMembership || !["owner", "admin"].includes(requestorMembership.role))) {
      throw new ForbiddenError("Only workspace owners or admins can remove members");
    }

    const targetMembership = await workspaceRepository.findMembership(workspaceId, targetUserId);
    if (!targetMembership) {
      throw new NotFoundError("Member not found in workspace");
    }
    if (targetMembership.role === "owner") {
      throw new ForbiddenError("The workspace owner cannot be removed from the workspace");
    }

    await workspaceRepository.deleteMembership(workspaceId, targetUserId);
  }
}

export const workspaceService = new WorkspaceService();
