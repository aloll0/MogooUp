import mongoose from "mongoose";
import { workspaceRepository } from "../modules/workspace/workspace.repository";

/**
 * Whether `userId` may manage things in a company. System admins and the company's owner
 * always can (whatever their membership row says); anyone else needs an active membership
 * with one of `roles`. Optionally a membership permission flag also counts.
 */
export async function canManageWorkspace(
  workspaceId: string,
  userId: string,
  roles: string[],
  permissionFlag?: string
): Promise<boolean> {
  const user = (await mongoose.model("User").findById(userId).select("isSystemAdmin").lean().exec()) as {
    isSystemAdmin?: boolean;
  } | null;
  if (user?.isSystemAdmin) return true;

  const workspace = await workspaceRepository.findById(workspaceId);
  const owner = workspace?.ownerId as unknown as { _id?: unknown } | string | undefined;
  const ownerId = owner && typeof owner === "object" ? String(owner._id ?? "") : String(owner ?? "");
  if (ownerId && ownerId === userId) return true;

  const membership = await workspaceRepository.findMembership(workspaceId, userId);
  if (!membership || membership.status !== "active") return false;
  if (roles.includes(membership.role)) return true;
  return !!permissionFlag && !!(membership.permissions as unknown as Record<string, unknown> | undefined)?.[permissionFlag];
}
