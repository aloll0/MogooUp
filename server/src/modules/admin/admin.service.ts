import { TaskModel } from "../task/task.model";
import { UserModel } from "../user/user.model";
import { WorkspaceModel } from "../workspace/workspace.model";
import { ClientProjectModel } from "../clientProject/clientProject.model";
import { MembershipModel } from "../workspace/membership.model";
import { SpaceModel } from "../space/space.model";
import { ActivityLogModel } from "../activity/activity.model";
import { activityService } from "../activity/activity.service";
import { NotFoundError } from "../../utils/errors";

export class AdminService {
  /**
   * Retrieves global counters for the admin dashboard.
   */
  async getGlobalStats(): Promise<any> {
    const totalCompanies = await WorkspaceModel.countDocuments();
    const totalEmployees = await UserModel.countDocuments();
    const activeTasks = await TaskModel.countDocuments({
      status: { $ne: "done" },
      deleted: { $ne: true }
    });

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const completedToday = await TaskModel.countDocuments({
      status: "done",
      deleted: { $ne: true },
      updatedAt: { $gte: startOfToday }
    });

    const now = new Date();
    const delayedTasks = await TaskModel.countDocuments({
      status: { $ne: "done" },
      deleted: { $ne: true },
      dueDate: { $lt: now }
    });

    return {
      totalCompanies,
      totalEmployees,
      activeTasks,
      completedToday,
      delayedTasks
    };
  }

  /**
   * Calculates performance metrics per employee.
   */
  async getEmployeePerformance(): Promise<any[]> {
    const users = await UserModel.find({}, "fullName email avatarUrl");
    const performanceList: any[] = [];

    const now = new Date();

    for (const u of users) {
      const assignedTasksCount = await TaskModel.countDocuments({
        assignees: u._id,
        deleted: { $ne: true }
      });

      const completedCount = await TaskModel.countDocuments({
        assignees: u._id,
        status: "done",
        deleted: { $ne: true }
      });

      const inProgressCount = await TaskModel.countDocuments({
        assignees: u._id,
        status: "in-progress",
        deleted: { $ne: true }
      });

      const delayedCount = await TaskModel.countDocuments({
        assignees: u._id,
        status: { $ne: "done" },
        dueDate: { $lt: now },
        deleted: { $ne: true }
      });

      const cancelledCount = await TaskModel.countDocuments({
        assignees: u._id,
        status: "cancelled",
        deleted: { $ne: true }
      });

      // Calculate averages from status history
      const tasksWithHistory = await TaskModel.find({
        assignees: u._id,
        deleted: { $ne: true }
      });

      let totalCompletionTimeMs = 0;
      let completedTasksWithHistory = 0;

      let totalReviewTimeMs = 0;
      let reviewTasksWithHistory = 0;

      for (const task of tasksWithHistory) {
        let progressDur = task.timeInProgressMs || 0;
        let reviewDur = task.timeInReviewMs || 0;

        if (task.status === "done") {
          totalCompletionTimeMs += progressDur;
          completedTasksWithHistory++;
        }

        if (reviewDur > 0) {
          totalReviewTimeMs += reviewDur;
          reviewTasksWithHistory++;
        }
      }

      const avgCompletionHours = completedTasksWithHistory > 0
        ? Number((totalCompletionTimeMs / (1000 * 60 * 60) / completedTasksWithHistory).toFixed(1))
        : 0;

      const avgReviewHours = reviewTasksWithHistory > 0
        ? Number((totalReviewTimeMs / (1000 * 60 * 60) / reviewTasksWithHistory).toFixed(1))
        : 0;

      performanceList.push({
        userId: u._id,
        fullName: u.fullName,
        email: u.email,
        avatarUrl: u.avatarUrl,
        assignedTasks: assignedTasksCount,
        completed: completedCount,
        inProgress: inProgressCount,
        delayed: delayedCount,
        cancelled: cancelledCount,
        avgCompletionHours,
        avgReviewHours
      });
    }

    return performanceList;
  }

  /**
   * Retrieves soft-deleted tasks with full details.
   */
  async getDeletedTasks(workspaceId?: string): Promise<any[]> {
    const filter: any = { deleted: true };
    const mongoose = require("mongoose");
    if (workspaceId && mongoose.Types.ObjectId.isValid(workspaceId)) {
      filter.workspaceId = new mongoose.Types.ObjectId(workspaceId);
    }
    return TaskModel.find(filter)
      .populate("deletedBy", "fullName email avatarUrl")
      .populate("workspaceId", "name slug logoUrl")
      .populate("clientProjectId", "clientName")
      .populate("spaceId", "name color")
      .populate("listId", "name position")
      .populate("assignees", "fullName email avatarUrl")
      .populate("reporterId", "fullName email avatarUrl")
      .sort({ deletedAt: -1 })
      .exec();
  }

  /**
   * Restores a soft-deleted task.
   */
  async restoreTask(taskId: string, userId: string): Promise<any> {
    const task = await TaskModel.findById(taskId);
    if (!task) {
      throw new NotFoundError("Task not found");
    }

    task.deleted = false;
    task.deletedAt = undefined;
    task.deletedBy = undefined;

    await task.save();
    await activityService.logActivity({
      workspaceId: task.workspaceId,
      userId,
      entityType: "task",
      entityId: taskId,
      action: "restored",
      details: { title: task.title },
    });
    return task;
  }

  /**
   * Permanently deletes a task from the database.
   */
  async permanentlyDeleteTask(taskId: string, userId: string): Promise<void> {
    const task = await TaskModel.findById(taskId);
    if (!task) {
      throw new NotFoundError("Task not found");
    }
    await TaskModel.findByIdAndDelete(taskId);
    await activityService.logActivity({
      workspaceId: task.workspaceId,
      userId,
      entityType: "task",
      entityId: taskId,
      action: "deleted",
      details: { title: task.title, permanent: true, spaceId: task.spaceId, status: task.status, assignees: task.assignees },
    });
  }

  /**
   * Retrieves all companies (workspaces) with breakdown analytics.
   */
  async getCompaniesAnalytics(): Promise<any[]> {
    const workspaces = await WorkspaceModel.find().populate("ownerId", "fullName email");
    const result: any[] = [];

    const now = new Date();

    for (const ws of workspaces) {
      const clients = await ClientProjectModel.find({ workspaceId: ws._id });
      const spaces = await SpaceModel.find({ workspaceId: ws._id });
      const members = await MembershipModel.find({ workspaceId: ws._id }).populate("userId", "fullName email avatarUrl");

      const totalTasks = await TaskModel.countDocuments({ workspaceId: ws._id, deleted: { $ne: true } });
      const activeTasks = await TaskModel.countDocuments({ workspaceId: ws._id, status: { $ne: "done" }, deleted: { $ne: true } });
      const delayedTasks = await TaskModel.countDocuments({ workspaceId: ws._id, status: { $ne: "done" }, dueDate: { $lt: now }, deleted: { $ne: true } });

      result.push({
        _id: ws._id,
        name: ws.name,
        slug: ws.slug,
        logoUrl: ws.logoUrl,
        createdAt: ws.createdAt,
        owner: ws.ownerId,
        clients,
        spaces,
        members,
        stats: {
          totalTasks,
          activeTasks,
          delayedTasks
        }
      });
    }

    return result;
  }

  /**
   * Retrieves a report of activities and tasks for a given employee inside a specific timeframe.
   */
  async getEmployeeActivityReport(userId: string, timeframe: string = "month"): Promise<any> {
    const user = await UserModel.findById(userId, "fullName email avatarUrl createdAt");
    if (!user) {
      throw new NotFoundError("Employee not found");
    }

    const now = new Date();
    let startDate = new Date();
    
    if (timeframe === "today") {
      startDate.setHours(0, 0, 0, 0);
    } else if (timeframe === "week") {
      startDate.setDate(now.getDate() - 7);
      startDate.setHours(0, 0, 0, 0);
    } else {
      // default: month (30 days)
      startDate.setDate(now.getDate() - 30);
      startDate.setHours(0, 0, 0, 0);
    }

    // 1. Fetch activities for the user during the timeframe
    const activities = await ActivityLogModel.find({
      userId: user._id,
      createdAt: { $gte: startDate, $lte: now }
    })
    .populate("workspaceId", "name slug")
    .sort({ createdAt: -1 })
    .exec();

    // 2. Fetch tasks where the user is an assignee
    const tasks = await TaskModel.find({
      assignees: user._id,
      deleted: { $ne: true }
    })
    .populate("workspaceId", "name slug")
    .populate("clientProjectId", "clientName")
    .sort({ updatedAt: -1 })
    .exec();

    // 3. Calculate stats
    const assignedTasksCount = await TaskModel.countDocuments({
      assignees: user._id,
      deleted: { $ne: true },
      createdAt: { $gte: startDate, $lte: now }
    });

    const completedTasksCount = await TaskModel.countDocuments({
      assignees: user._id,
      status: "done",
      deleted: { $ne: true },
      updatedAt: { $gte: startDate, $lte: now }
    });

    const activitiesCount = activities.length;

    return {
      user: {
        _id: user._id,
        fullName: user.fullName,
        email: user.email,
        avatarUrl: user.avatarUrl,
        createdAt: user.createdAt
      },
      stats: {
        assignedTasksCount,
        completedTasksCount,
        activitiesCount
      },
      activities,
      tasks: tasks.map(t => ({
        _id: t._id,
        title: t.title,
        status: t.status,
        priority: t.priority,
        dueDate: t.dueDate,
        workspaceId: (t.workspaceId as any)?._id || t.workspaceId,
        spaceId: t.spaceId,
        listId: t.listId,
        workspaceName: (t.workspaceId as any)?.name || "",
        clientName: (t.clientProjectId as any)?.clientName || t.projectName || ""
      }))
    };
  }
}

export const adminService = new AdminService();
