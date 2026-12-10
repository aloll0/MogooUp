import type { Space, WorkspaceMember } from "../services/taskflowService";
import { useConfirmStore } from "../stores/useConfirmStore";

/** What the task screens need to know about the space a task lives in. */
export interface SpaceAccess {
  spaceName: string;
  /** True when this company member can't see the space's tasks, so they'd need access to a task first. */
  isOutside: (userId: string) => boolean;
}

export const NO_SPACE_ACCESS_CHECK: SpaceAccess = { spaceName: "", isOutside: () => false };

const idOf = (v: unknown): string =>
  typeof v === "string" ? v : v && typeof v === "object" && "_id" in v ? String((v as { _id: unknown })._id) : "";

/** Whether a member already sees every task in `space` (same rules as the server). */
export const memberSeesSpace = (
  member: WorkspaceMember,
  space: Pick<Space, "_id" | "allowedMembers">,
  workspaceOwnerId?: string
): boolean => {
  const uid = member.userId?._id;
  if (member.userId?.isSystemAdmin) return true;
  if (workspaceOwnerId && uid === workspaceOwnerId) return true;
  if (member.role === "owner" || member.role === "admin") return true;
  if ((member.allowedSpaces || []).some((s) => idOf(s) === space._id)) return true;
  return (space.allowedMembers || []).some((m) => idOf(m) === uid);
};

export const buildSpaceAccess = (
  space: Pick<Space, "_id" | "name" | "allowedMembers"> | null | undefined,
  members: WorkspaceMember[],
  workspaceOwnerId?: string
): SpaceAccess => {
  if (!space) return NO_SPACE_ACCESS_CHECK;
  return {
    spaceName: space.name,
    isOutside: (userId: string) => {
      const member = members.find((m) => m.userId?._id === userId);
      // Unknown people aren't flagged: the server decides for them
      return !!member && !memberSeesSpace(member, space, workspaceOwnerId);
    },
  };
};

/** Asks before giving someone outside the space access to one task. Resolves true when approved. */
export const confirmTaskAccess = (personName: string, spaceName: string, isAr: boolean): Promise<boolean> =>
  useConfirmStore.getState().show({
    title: isAr
      ? `${personName || "هالشخص"} مو ضمن مساحة «${spaceName}»`
      : `${personName || "This person"} isn't in “${spaceName}”`,
    message: isAr
      ? "عشان يقدر يشوف هالمهمة لازم تعطيه صلاحية عليها. بيشوف هالمهمة بس، وباقي مهام المساحة تظل مخفية عنه. تعطيه الصلاحية؟"
      : "They need access to see this task. They'll see this task only, not the rest of the space. Give them access?",
    confirmText: isAr ? "أعطه الصلاحية" : "Give access",
    cancelText: isAr ? "إلغاء" : "Cancel",
    type: "info",
  });
