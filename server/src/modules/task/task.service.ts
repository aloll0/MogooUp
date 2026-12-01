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

    // If member is not admin/owner, verify they have access to this space
    if (!isSysAdmin && !isOwner && !isAdmin) {
      const allowedInSpace = space.allowedMembers && space.allowedMembers.some((m: any) => m.toString() === userId);
      const memberAllowedSpaces = membership?.allowedSpaces || [];
      const allowedInMembership = memberAllowedSpaces.some((s: any) => s.toString() === space._id.toString());

      const isEmployee = membership && (membership.role === "member" || membership.role === "guest");
      if (!allowedInSpace && !allowedInMembership && !isEmployee) {
        return [];
      }
    }

    // Employees (members/guests) should only see their own assigned tasks or tasks they reported
    // Employees see every task in departments (spaces) they are assigned to; outside those they only see their own tasks
    const hasSpaceAccess = isSysAdmin || isOwner || isAdmin ||
      (space.allowedMembers && space.allowedMembers.some((m: any) => m.toString() === userId)) ||
      (membership?.allowedSpaces || []).some((s: any) => s.toString() === space._id.toString());
    if (!hasSpaceAccess && !isSysAdmin && !isOwner && membership && (membership.role === "member" || membership.role === "guest")) {
      return TaskModel.find({
        listId: new mongoose.Types.ObjectId(listId),
        deleted: { $ne: true },
        $or: [
          { reporterId: new mongoose.Types.ObjectId(userId) },
          { assignees: new mongoose.Types.ObjectId(userId) },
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
        ];
      } else {
        filter.spaceId = { $in: allowedSpaceIds };
      }

      return taskRepository.findTasks(filter);
    }

    return taskRepository.findTasks({ workspaceId: new mongoose.Types.ObjectId(workspaceId) });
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
