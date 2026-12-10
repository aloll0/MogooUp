import { taskRepository } from "./task.repository";
import { listRepository } from "../list/list.repository";
import { workspaceRepository } from "../workspace/workspace.repository";
import { ITask, TaskModel } from "./task.model";
import { ForbiddenError, NotFoundError } from "../../utils/errors";
import { notificationService } from "../notification/notification.service";
import mongoose from "mongoose";
import { activityService } from "../activity/activity.service";
import { broadcastToWorkspace } from "../../utils/socket";

export class TaskService {
  /** The subset of `ids` that are active members of the company (anyone else can't be given a task). */
  private async activeMemberIds(workspaceId: string, ids: unknown[]): Promise<mongoose.Types.ObjectId[]> {
    const wanted = [...new Set(ids.map((id) => String(id)).filter((id) => mongoose.Types.ObjectId.isValid(id)))];
    if (wanted.length === 0) return [];
    const rows = await mongoose
      .model("Membership")
      .find({ workspaceId: new mongoose.Types.ObjectId(workspaceId), status: "active", userId: { $in: wanted.map((id) => new mongoose.Types.ObjectId(id)) } })
      .select("userId")
      .lean()
      .exec();
    return (rows as any[]).map((r) => r.userId as mongoose.Types.ObjectId);
  }

  async createTask(taskData: Partial<ITask> & { listId: string }, userId: string): Promise<ITask> {
    const list = await listRepository.findById(taskData.listId);
    if (!list) {
      throw new NotFoundError("List not found");
    }

    // Verify workspace membership
    // Yes:
    const space = await mongoose.model("Space").findById(list.spaceId);
    if (!space) {
      throw new NotFoundError("Associated Space not found");
    }

    const user = await mongoose.model("User").findById(userId);
    const isSysAdmin = user?.isSystemAdmin;
    const workspace = await workspaceRepository.findById(space.workspaceId.toString());
    const isOwner = workspace && (workspace.ownerId?.toString() === userId || (workspace.ownerId as any)?._id?.toString() === userId);

    if (!isSysAdmin && !isOwner) {
      const wsMembership = await workspaceRepository.findMembership(space.workspaceId.toString(), userId);
      if (!wsMembership || wsMembership.status !== "active") {
        throw new ForbiddenError("You are not authorized to create tasks in this workspace");
      }
    }

    // Set defaults
    const status = taskData.status || "to-do";
    const completeTaskData = {
      ...taskData,
      workspaceId: space.workspaceId,
      spaceId: space._id,
      reporterId: new mongoose.Types.ObjectId(userId),
      assignees: taskData.assignees?.map((id) => new mongoose.Types.ObjectId(id.toString())) || [],
      // People outside this space that the creator chose to let in (approved in the app)
      viewers: await this.activeMemberIds(space.workspaceId.toString(), (taskData as any).viewers || []),
      clientProjectId: taskData.clientProjectId && mongoose.Types.ObjectId.isValid(taskData.clientProjectId.toString())
        ? new mongoose.Types.ObjectId(taskData.clientProjectId.toString())
        : undefined,
      projectName: taskData.projectName || "",
      notes: taskData.notes || "",
      startDate: taskData.startDate ? new Date(taskData.startDate) : undefined,
      dueDate: taskData.dueDate ? new Date(taskData.dueDate) : undefined,
      status,
      statusHistory: [{
        status,
        enteredAt: new Date(),
      }],
    };

    const newTask = await taskRepository.createTask(completeTaskData);

    // Trigger Notifications for assignees
    if (newTask.assignees && newTask.assignees.length > 0) {
      const assigneesToNotify = newTask.assignees.map((a: any) => a._id?.toString() || a.toString());
      for (const assigneeId of assigneesToNotify) {
        if (assigneeId !== userId) {
          await notificationService.createNotification(
              assigneeId,
              "New Task Assigned",
              `You have been assigned to task: "${newTask.title}"`,
              "task_assigned",
              userId,
              newTask._id.toString(),
              "task"
          );
        }
      }
    }

    // Notify people @mentioned in the description
    const mentionedIds = new Set(
      Array.from(String(newTask.description || "").matchAll(/data-user-id="([a-f0-9]{24})"/gi)).map((m) => m[1])
    );
    for (const mentionedId of mentionedIds) {
      if (mentionedId === userId) continue;
      const mentionedMembership = await workspaceRepository.findMembership(space.workspaceId.toString(), mentionedId);
      if (!mentionedMembership) continue;
      await notificationService.createNotification(
        mentionedId,
        "New Mention",
        `You were mentioned in the description of task: "${newTask.title}"`,
        "comment_mentioned",
        userId,
        newTask._id.toString(),
        "task"
      );
    }

    // Record Activity
    await activityService.logActivity({
      workspaceId: space.workspaceId,
      userId: userId,
      entityType: "task",
      entityId: newTask._id,
      action: "created",
      details: {
        title: newTask.title,
        changes: {
          title: { new: newTask.title },
          status: { new: newTask.status },
          priority: { new: newTask.priority },
          dueDate: { new: newTask.dueDate },
        }
      },
    });

    // Broadcast WebSocket event
    broadcastToWorkspace(space.workspaceId.toString(), "task-created", newTask);

    return newTask;
  }

  async getTasksByList(listId: string, userId: string): Promise<ITask[]> {
    const list = await listRepository.findById(listId);
    if (!list) {
      throw new NotFoundError("List not found");
    }

    const space = await mongoose.model("Space").findById(list.spaceId);
    if (!space) {
      throw new NotFoundError("Associated Space not found");
    }

    const user = await mongoose.model("User").findById(userId);
    const isSysAdmin = user?.isSystemAdmin;
    const workspace = await workspaceRepository.findById(space.workspaceId.toString());
    const isOwner = workspace && (workspace.ownerId?.toString() === userId || (workspace.ownerId as any)?._id?.toString() === userId);

    const membership = await workspaceRepository.findMembership(space.workspaceId.toString(), userId);
    if (!isSysAdmin && !isOwner && (!membership || membership.status !== "active")) {
      throw new ForbiddenError("You are not a member of this workspace");
    }

    const isAdmin = membership && ["owner", "admin"].includes(membership.role);

    // Members see every task in departments (spaces) they are assigned to. Outside those they only see
    // tasks they're on: created by them, assigned to them, or that they were given access to.
    const hasSpaceAccess = isSysAdmin || isOwner || isAdmin ||
      (space.allowedMembers && space.allowedMembers.some((m: any) => m.toString() === userId)) ||
      (membership?.allowedSpaces || []).some((s: any) => s.toString() === space._id.toString());
    if (!hasSpaceAccess && membership) {
      return TaskModel.find({
        listId: new mongoose.Types.ObjectId(listId),
        deleted: { $ne: true },
        $or: [
          { reporterId: new mongoose.Types.ObjectId(userId) },
          { assignees: new mongoose.Types.ObjectId(userId) },
          { viewers: new mongoose.Types.ObjectId(userId) },
        ],
      })
        .sort({ position: 1 })
        .populate("assignees", "fullName email avatarUrl")
        .exec();
    }

    return taskRepository.findByList(listId);
  }

  async updateTask(taskId: string, updateData: Record<string, any>, userId: string): Promise<ITask> {
    const task = await taskRepository.findById(taskId);
    if (!task) {
      throw new NotFoundError("Task not found");
    }

    // Verify membership permissions
    const user = await mongoose.model("User").findById(userId);
    const isSysAdmin = user?.isSystemAdmin;
    const workspace = await workspaceRepository.findById(task.workspaceId.toString());
    const isOwner = workspace && (workspace.ownerId?.toString() === userId || (workspace.ownerId as any)?._id?.toString() === userId);

    const membership = await workspaceRepository.findMembership(task.workspaceId.toString(), userId);
    if (!isSysAdmin && !isOwner && (!membership || membership.status !== "active")) {
      throw new ForbiddenError("You do not have permission to modify tasks in this workspace");
    }

    // Map assignees if provided
    const oldAssignees = (task.assignees || []).map((a: any) => a?._id?.toString() || a?.toString() || "");
    const oldStatus = task.status;
    const oldListId = task.listId.toString();

    if (updateData.assignees) {
      updateData.assignees = updateData.assignees.map((id: any) => new mongoose.Types.ObjectId(id.toString()));
    }

    if (updateData.workspaceId) {
      // Moving to another workspace requires access to the destination too
      if (updateData.workspaceId.toString() !== task.workspaceId.toString() && !isSysAdmin) {
        const targetMembership = await workspaceRepository.findMembership(updateData.workspaceId.toString(), userId);
        if (!targetMembership || targetMembership.status !== "active") {
          throw new ForbiddenError("You do not have access to the destination workspace");
        }
      }
      updateData.workspaceId = new mongoose.Types.ObjectId(updateData.workspaceId);
    }
    if (updateData.spaceId) {
      updateData.spaceId = new mongoose.Types.ObjectId(updateData.spaceId);
    }
    if (updateData.listId) {
      updateData.listId = new mongoose.Types.ObjectId(updateData.listId);
    }
    if (updateData.clientProjectId) {
      updateData.clientProjectId = new mongoose.Types.ObjectId(updateData.clientProjectId);
    }

    // Status timing tracking
    const statusChanged = updateData.status && updateData.status !== oldStatus;
    if (statusChanged) {
      const now = new Date();
      const statusHistory = [...(task.statusHistory || [])];
      
      // Close active history entry
      if (statusHistory.length > 0) {
        const lastEntry = statusHistory[statusHistory.length - 1];
        if (!lastEntry.leftAt) {
          lastEntry.leftAt = now;
          lastEntry.durationMs = now.getTime() - new Date(lastEntry.enteredAt).getTime();
        }
      }

      // Add new entry
      statusHistory.push({
        status: updateData.status,
        enteredAt: now,
      });
      updateData.statusHistory = statusHistory;

      // Recalculate totals
      let queueSum = 0;
      let progressSum = 0;
      let reviewSum = 0;

      statusHistory.forEach((h) => {
        const dur = h.durationMs || (h.leftAt ? (new Date(h.leftAt).getTime() - new Date(h.enteredAt).getTime()) : (now.getTime() - new Date(h.enteredAt).getTime()));
        if (h.status === "to-do") {
          queueSum += dur;
        } else if (h.status === "in-progress") {
          progressSum += dur;
        } else if (h.status === "review" || h.status === "revision-requested") {
          reviewSum += dur;
        }
      });

      updateData.timeInQueueMs = queueSum;
      updateData.timeInProgressMs = progressSum;
      updateData.timeInReviewMs = reviewSum;

      if (updateData.status === "in-progress" && !task.startDate) {
        updateData.startDate = now;
      }

      if (updateData.status === "done") {
        updateData.completedAt = now;
        const firstEntry = statusHistory[0];
        if (firstEntry) {
          updateData.totalCycleTimeMs = now.getTime() - new Date(firstEntry.enteredAt).getTime();
        }
      } else if (oldStatus === "done") {
        updateData.completedAt = null;
      }
    }

    const changes: Record<string, { old: any; new: any }> = {};
    const trackFields = ["title", "description", "status", "priority", "dueDate", "projectName", "notes", "delayReason", "cancellationReason", "blockedReason", "rejectedReason", "revisionReason"];
    // Descriptions are rich HTML that may embed base64 images: keep only a short text preview in the log
    const toLogPreview = (value: any) =>
      String(value || "")
        .replace(/<img[^>]*>/gi, " [image] ")
        .replace(/!\[[^\]]*\]\([^)]*\)/g, " [image] ")
        .replace(/<[^>]+>/g, " ")
        .replace(/&nbsp;/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 300);
    trackFields.forEach((field) => {
      if (updateData[field] !== undefined && String(updateData[field]) !== String((task as any)[field] || "")) {
        const isDescription = field === "description";
        changes[field] = {
          old: isDescription ? toLogPreview((task as any)[field]) : (task as any)[field] || "",
          new: isDescription ? toLogPreview(updateData[field]) : updateData[field],
        };
      }
    });
    if (updateData.coverImage !== undefined && updateData.coverImage !== (task as any).coverImage) {
      changes.coverImage = { old: (task as any).coverImage ? "image" : "", new: updateData.coverImage ? "image" : "" };
    }

    if (updateData.assignees) {
      const newAssigneeStrings = updateData.assignees.map((id: any) => id.toString());
      if (JSON.stringify(oldAssignees.sort()) !== JSON.stringify(newAssigneeStrings.sort())) {
        changes.assignees = {
          old: oldAssignees,
          new: newAssigneeStrings,
        };
      }
    }

    const updatedTask = await taskRepository.updateTask(taskId, updateData);
    if (!updatedTask) {
      throw new NotFoundError("Task could not be updated");
    }

    // Trigger notification if newly assigned
    if (updateData.assignees) {
      const newAssigneeStrings = updateData.assignees.map((id: any) => id.toString());
      for (const newAssignee of newAssigneeStrings) {
        if (!oldAssignees.includes(newAssignee) && newAssignee !== userId) {
          await notificationService.createNotification(
            newAssignee,
            "New Task Assigned",
            `You have been assigned to task: "${updatedTask.title}"`,
            "task_assigned",
            userId,
            updatedTask._id.toString(),
            "task"
          );
        }
      }
    }

    // Notify people newly @mentioned in the description
    if (updateData.description !== undefined) {
      const mentionIds = (html: any) =>
        new Set(Array.from(String(html || "").matchAll(/data-user-id="([a-f0-9]{24})"/gi)).map((m) => m[1]));
      const before = mentionIds(task.description);
      const after = mentionIds(updateData.description);
      for (const mentionedId of after) {
        if (before.has(mentionedId) || mentionedId === userId) continue;
        const mentionedMembership = await workspaceRepository.findMembership(task.workspaceId.toString(), mentionedId);
        if (!mentionedMembership) continue;
        await notificationService.createNotification(
          mentionedId,
          "New Mention",
          `You were mentioned in the description of task: "${updatedTask.title}"`,
          "comment_mentioned",
          userId,
          updatedTask._id.toString(),
          "task"
        );
      }
    }

    // Trigger notification if status/list changed
    const listChanged = updateData.listId && updateData.listId.toString() !== oldListId;

    if (statusChanged || listChanged) {
      const assigneesToNotify = updatedTask.assignees.map((a: any) => a._id?.toString() || a.toString());
      for (const assigneeId of assigneesToNotify) {
        if (assigneeId !== userId) {
          await notificationService.createNotification(
            assigneeId,
            "Task Updated",
            `Task "${updatedTask.title}" status has changed to "${updatedTask.status}"`,
            "task_updated",
            userId,
            updatedTask._id.toString(),
            "task"
          );
        }
      }
    }

    // Determine action and detail updates
    const isMoved = updateData.listId && updateData.listId.toString() !== oldListId;
    const action = isMoved ? "moved" : "updated";

    // Record Activity
    await activityService.logActivity({
      workspaceId: task.workspaceId,
      userId: userId,
      entityType: "task",
      entityId: task._id,
      action: action,
      details: {
        title: updatedTask.title,
        changes,
      },
    });

    // Broadcast WebSocket event
    broadcastToWorkspace(task.workspaceId.toString(), "task-updated", updatedTask);

    return updatedTask;
  }

  async deleteTask(taskId: string, userId: string): Promise<void> {
    const task = await taskRepository.findById(taskId);
    if (!task) {
      throw new NotFoundError("Task not found");
    }

    const user = await mongoose.model("User").findById(userId);
    const isSysAdmin = user?.isSystemAdmin;
    const workspace = await workspaceRepository.findById(task.workspaceId.toString());
    const isOwner = workspace && (workspace.ownerId?.toString() === userId || (workspace.ownerId as any)?._id?.toString() === userId);

    const membership = await workspaceRepository.findMembership(task.workspaceId.toString(), userId);
    if (!isSysAdmin && !isOwner && (!membership || !["owner", "admin", "manager"].includes(membership.role))) {
      throw new ForbiddenError("Only workspace managers, admins or owners can delete tasks");
    }

    // Soft delete
    await taskRepository.deleteTask(taskId, userId);

    // Record Activity
    await activityService.logActivity({
      workspaceId: task.workspaceId,
      userId: userId,
      entityType: "task",
      entityId: task._id,
      action: "deleted",
      details: { title: task.title },
    });

    // Broadcast WebSocket event
    broadcastToWorkspace(task.workspaceId.toString(), "task-deleted", { taskId });
  }

  /**
   * Copies a task into the same column, right below the original. The copy is a brand-new
   * task (own id, so its share link is different) that the user can then edit freely.
   * Comments, time logs, revision history and status timing are not copied.
   */
  async duplicateTask(taskId: string, userId: string, options: { title?: string } = {}): Promise<ITask> {
    if (!mongoose.Types.ObjectId.isValid(taskId)) {
      throw new NotFoundError("Task not found");
    }
    const source = await TaskModel.findOne({ _id: taskId, deleted: { $ne: true } }).lean().exec() as any;
    if (!source) {
      throw new NotFoundError("Task not found");
    }

    const user = await mongoose.model("User").findById(userId);
    const isSysAdmin = user?.isSystemAdmin;
    const workspace = await workspaceRepository.findById(source.workspaceId.toString());
    const isOwner = workspace && (workspace.ownerId?.toString() === userId || (workspace.ownerId as any)?._id?.toString() === userId);
    if (!isSysAdmin && !isOwner) {
      const membership = await workspaceRepository.findMembership(source.workspaceId.toString(), userId);
      if (!membership || membership.status !== "active" || membership.permissions?.canCreateTasks === false) {
        throw new ForbiddenError("You are not allowed to create tasks in this workspace");
      }
    }

    // Slot the copy right after the original in its column
    const next = await TaskModel.findOne({ listId: source.listId, deleted: { $ne: true }, position: { $gt: source.position || 0 } })
      .sort({ position: 1 })
      .select("position")
      .lean()
      .exec() as any;
    const basePos = Number(source.position) || 0;
    const position = next ? (basePos + Number(next.position)) / 2 : basePos + 1000;

    const title = (options.title || "").trim() || `${source.title} (نسخة)`;
    const now = new Date();
    const status = source.status || "to-do";

    const copy = await taskRepository.createTask({
      workspaceId: source.workspaceId,
      spaceId: source.spaceId,
      listId: source.listId,
      parentTaskId: source.parentTaskId || undefined,
      clientProjectId: source.clientProjectId || undefined,
      projectName: source.projectName || "",
      title: title.slice(0, 300),
      description: source.description || "",
      ...(source.coverImage !== undefined ? { coverImage: source.coverImage } : {}),
      status,
      priority: source.priority,
      assignees: source.assignees || [],
      reporterId: new mongoose.Types.ObjectId(userId),
      startDate: source.startDate || undefined,
      dueDate: source.dueDate || undefined,
      tags: source.tags || [],
      attachments: (source.attachments || []).map(({ _id, ...a }: any) => a),
      checklist: (source.checklist || []).map((c: any) => ({ title: c.title, isCompleted: !!c.isCompleted })),
      position,
      timeEstimate: source.timeEstimate,
      notes: source.notes || "",
      statusHistory: [{ status, enteredAt: now }],
      ...(status === "done" ? { completedAt: now } : {}),
    } as any);

    // The copy is a new task for its assignees
    for (const assignee of copy.assignees || []) {
      const assigneeId = (assignee as any)?._id?.toString() || assignee.toString();
      if (assigneeId === userId) continue;
      await notificationService.createNotification(
        assigneeId,
        "New Task Assigned",
        `You have been assigned to task: "${copy.title}"`,
        "task_assigned",
        userId,
        copy._id.toString(),
        "task"
      );
    }

    await activityService.logActivity({
      workspaceId: source.workspaceId,
      userId,
      entityType: "task",
      entityId: copy._id,
      action: "created",
      details: {
        title: copy.title,
        duplicatedFrom: { _id: source._id, title: source.title },
        changes: { title: { new: copy.title }, status: { new: copy.status }, priority: { new: copy.priority } },
      },
    });

    broadcastToWorkspace(source.workspaceId.toString(), "task-created", copy);
    return copy;
  }

  async getTasksByWorkspace(workspaceId: string, userId: string): Promise<ITask[]> {
    const user = await mongoose.model("User").findById(userId);
    const isSysAdmin = user?.isSystemAdmin;
    const workspace = await workspaceRepository.findById(workspaceId);
    const isOwner = workspace && (workspace.ownerId?.toString() === userId || (workspace.ownerId as any)?._id?.toString() === userId);

    const membership = await workspaceRepository.findMembership(workspaceId, userId);
    if (!isSysAdmin && !isOwner && (!membership || membership.status !== "active")) {
      throw new ForbiddenError("You do not have access to this workspace");
    }

    const isAdmin = membership && ["owner", "admin"].includes(membership.role);

    if (!isSysAdmin && !isOwner && !isAdmin) {
      const SpaceModel = mongoose.model("Space");
      const allowedSpaces = await SpaceModel.find({
        workspaceId: new mongoose.Types.ObjectId(workspaceId),
        $or: [
          { allowedMembers: new mongoose.Types.ObjectId(userId) },
          ...(membership?.allowedSpaces && membership.allowedSpaces.length > 0
            ? [{ _id: { $in: membership.allowedSpaces } }]
            : []),
        ],
      }).select("_id");
      const allowedSpaceIds = allowedSpaces.map((s: any) => s._id);

      const isEmployee = membership && (membership.role === "member" || membership.role === "guest");
      const filter: any = {
        workspaceId: new mongoose.Types.ObjectId(workspaceId),
      };

      if (isEmployee) {
        // Employees see all tasks in their departments, plus any task assigned to / reported by them elsewhere
        filter.$or = [
          { spaceId: { $in: allowedSpaceIds } },
          { reporterId: new mongoose.Types.ObjectId(userId) },
          { assignees: new mongoose.Types.ObjectId(userId) },
          { viewers: new mongoose.Types.ObjectId(userId) },
        ];
      } else {
        filter.$or = [
          { spaceId: { $in: allowedSpaceIds } },
          { viewers: new mongoose.Types.ObjectId(userId) },
        ];
      }

      return taskRepository.findTasks(filter);
    }

    return taskRepository.findTasks({ workspaceId: new mongoose.Types.ObjectId(workspaceId) });
  }

  /**
   * Let specific company members open this one task even though they're outside its space
   * (the app asks the person mentioning/assigning them to approve first).
   */
  async grantViewers(taskId: string, userIds: string[], requesterId: string): Promise<{ viewers: string[] }> {
    const task = await taskRepository.findById(taskId);
    if (!task) {
      throw new NotFoundError("Task not found");
    }
    const requester = await mongoose.model("User").findById(requesterId).select("isSystemAdmin").lean().exec() as any;
    const workspace = await workspaceRepository.findById(task.workspaceId.toString());
    const isOwner = !!workspace && String((workspace.ownerId as any)?._id || workspace.ownerId) === requesterId;
    if (!requester?.isSystemAdmin && !isOwner) {
      const membership = await workspaceRepository.findMembership(task.workspaceId.toString(), requesterId);
      if (!membership || membership.status !== "active") {
        throw new ForbiddenError("You do not have permission to share tasks in this workspace");
      }
    }

    const ids = await this.activeMemberIds(task.workspaceId.toString(), userIds);
    if (ids.length > 0) {
      await TaskModel.updateOne({ _id: task._id }, { $addToSet: { viewers: { $each: ids } } }).exec();
    }
    const updated = await taskRepository.findById(taskId);
    if (updated) {
      broadcastToWorkspace(updated.workspaceId.toString(), "task-updated", updated);
    }
    return { viewers: ((updated as any)?.viewers || []).map((v: any) => String(v)) };
  }

  async getTaskById(taskId: string, userId: string): Promise<ITask> {
    const task = await taskRepository.findById(taskId);
    if (!task) {
      throw new NotFoundError("Task not found");
    }

    const membership = await workspaceRepository.findMembership(task.workspaceId.toString(), userId);
    if (!membership || membership.status !== "active") {
      throw new ForbiddenError("You do not have access to this task");
    }

    return task;
  }

  async requestRevision(
    taskId: string,
    revisionData: { notes: string; assigneeId?: string; listId?: string },
    userId: string
  ): Promise<ITask> {
    const task = await taskRepository.findById(taskId);
    if (!task) {
      throw new NotFoundError("Task not found");
    }

    const membership = await workspaceRepository.findMembership(task.workspaceId.toString(), userId);
    if (!membership || !["owner", "admin", "manager"].includes(membership.role)) {
      throw new ForbiddenError("Only workspace managers, admins or owners can request revisions");
    }

    const updateData: Record<string, any> = {
      $set: {
        needsRevision: true,
      },
      $push: {
        revisionNotes: {
          notes: revisionData.notes,
          requestedBy: new mongoose.Types.ObjectId(userId),
          createdAt: new Date(),
        },
      },
    };

    if (revisionData.assigneeId) {
      updateData.$set.assignees = [new mongoose.Types.ObjectId(revisionData.assigneeId)];
    }

    if (revisionData.listId) {
      updateData.$set.listId = new mongoose.Types.ObjectId(revisionData.listId);
      const list = await listRepository.findById(revisionData.listId);
      if (list) {
        updateData.$set.status = list.name.toLowerCase().replace(/\s+/g, "-");
      }
    }

    const updatedTask = await taskRepository.updateTask(taskId, updateData);
    if (!updatedTask) {
      throw new NotFoundError("Task could not be updated");
    }

    // Notify assignee
    const assigneesToNotify = updatedTask.assignees.map((a: any) => a._id?.toString() || a.toString());
    for (const assigneeId of assigneesToNotify) {
      await notificationService.createNotification(
        assigneeId,
        "Client Revision Requested",
        `A revision was requested for task: "${updatedTask.title}". Reason: ${revisionData.notes}`,
        "task_updated",
        userId,
        updatedTask._id.toString(),
        "task"
      );
    }

    // Record Activity
    await activityService.logActivity({
      workspaceId: task.workspaceId,
      userId: userId,
      entityType: "task",
      entityId: task._id,
      action: "updated",
      details: {
        title: updatedTask.title,
        changes: { needsRevision: true, notes: revisionData.notes },
      },
    });

    // Broadcast WebSocket event
    broadcastToWorkspace(task.workspaceId.toString(), "task-updated", updatedTask);

    return updatedTask;
  }
}

export const taskService = new TaskService();
