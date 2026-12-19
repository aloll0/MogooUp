import { listRepository } from "./list.repository";
import { spaceRepository } from "../space/space.repository";
import { workspaceRepository } from "../workspace/workspace.repository";
import { IList } from "./list.model";
import { ForbiddenError, NotFoundError } from "../../utils/errors";
import { canManageWorkspace } from "../../utils/permissions";
import { activityService } from "../activity/activity.service";
import { describeErasedTasks } from "../task/task.changelog";
import mongoose from "mongoose";

export class ListService {
  async createList(
    spaceId: string,
    folderId: string | null,
    name: string,
    position: number,
    userId: string
  ): Promise<IList> {
    const space = await spaceRepository.findById(spaceId);
    if (!space) {
      throw new NotFoundError("Space not found");
    }

    // System admins, the company owner, or its owners/admins/managers
    if (!(await canManageWorkspace(space.workspaceId.toString(), userId, ["owner", "admin", "manager"]))) {
      throw new ForbiddenError("Insufficient permissions to create lists in this space");
    }

    return listRepository.createList(spaceId, folderId, name, position);
  }

  async getSpaceLists(spaceId: string, userId: string): Promise<IList[]> {
    const space = await spaceRepository.findById(spaceId);
    if (!space) {
      throw new NotFoundError("Space not found");
    }

    // Verify workspace membership
    const membership = await workspaceRepository.findMembership(space.workspaceId.toString(), userId);
    if (!membership || membership.status !== "active") {
      throw new ForbiddenError("You are not a member of this workspace");
    }

    return listRepository.findBySpace(spaceId);
  }

  async updateList(listId: string, updateData: Partial<IList>, userId: string): Promise<IList> {
    const list = await listRepository.findById(listId);
    if (!list) {
      throw new NotFoundError("List not found");
    }

    const space = await spaceRepository.findById(list.spaceId.toString());
    if (!space) {
      throw new NotFoundError("Associated Space not found");
    }

    // System admins, the company owner, or its owners/admins/managers
    if (!(await canManageWorkspace(space.workspaceId.toString(), userId, ["owner", "admin", "manager"]))) {
      throw new ForbiddenError("Insufficient permissions to modify lists");
    }

    const updatedList = await listRepository.updateList(listId, updateData);
    if (!updatedList) {
      throw new NotFoundError("List could not be updated");
    }

    return updatedList;
  }

  async deleteList(listId: string, userId: string): Promise<void> {
    const list = await listRepository.findById(listId);
    if (!list) {
      throw new NotFoundError("List not found");
    }

    const space = await spaceRepository.findById(list.spaceId.toString());
    if (!space) {
      throw new NotFoundError("Associated Space not found");
    }

    // System admins, the company owner, or its owners/admins/managers
    if (!(await canManageWorkspace(space.workspaceId.toString(), userId, ["owner", "admin", "manager"]))) {
      throw new ForbiddenError("Insufficient permissions to delete lists");
    }

    // Delete tasks inside this list
    const TaskModel = mongoose.model("Task");
    const erasedTasks = await describeErasedTasks({ listId: list._id });
    await TaskModel.deleteMany({ listId: list._id });

    // Delete the list itself
    await listRepository.deleteList(listId);

    await activityService.logActivity({
      workspaceId: space.workspaceId,
      userId,
      entityType: "list",
      entityId: listId,
      action: "deleted",
      details: { title: list.name, spaceId: space._id, spaceName: space.name, erasedTasks },
    });
  }
}

export const listService = new ListService();
