import { api } from "./api";

// Workspace interfaces
export interface Workspace {
  _id: string;
  name: string;
  slug: string;
  logoUrl?: string;
  ownerId: string;
  createdAt: string;
}

export interface WorkspacePermissions {
  // Tasks
  canCreateTasks: boolean;
  canEditTasks: boolean;
  canDeleteTasks: boolean;
  canChangeTaskStatus: boolean;
  canAssignTasks: boolean;
  canCommentOnTasks: boolean;
  canDeleteComments: boolean;
  // Spaces & Lists
  canCreateSpaces: boolean;
  canManageSpaces: boolean;
  canDeleteSpaces: boolean;
  canManageLists: boolean;
  // Team
  canInviteMembers: boolean;
  canManageRoles: boolean;
  canRemoveMembers: boolean;
  // Clients
  canViewClients: boolean;
  canManageClients: boolean;
  canDeleteClients: boolean;
  // Analytics & Goals
  canViewReports: boolean;
  canExportData: boolean;
  canManageGoals: boolean;
  // Settings
  canManageWorkspaceSettings: boolean;
}

export interface WorkspaceMember {
  _id: string;
  workspaceId: string;
  userId: {
    _id: string;
    fullName: string;
    email: string;
    avatarUrl?: string;
    jobTitle?: string;
    isSystemAdmin?: boolean;
  };
  role: "owner" | "admin" | "manager" | "member" | "guest";
  status: "active" | "invited" | "suspended";
  permissions?: WorkspacePermissions;
  allowedSpaces?: string[];
}

export interface MemberProfile {
  user: {
    _id: string;
    fullName: string;
    email: string;
    avatarUrl?: string;
    phoneNumber?: string;
    jobTitle?: string;
    bio?: string;
    skills?: string[];
    createdAt?: string;
  };
  membership: { role: WorkspaceMember["role"]; status: string; joinedAt?: string };
  stats: {
    total: number;
    done: number;
    inProgress: number;
    inReview: number;
    overdue: number;
    open: number;
    doneLast30: number;
    completionRate: number;
  };
  recentTasks: Array<{
    _id: string;
    title: string;
    status: string;
    priority: Task["priority"];
    dueDate?: string | null;
    spaceId: string;
    listId: string;
    updatedAt: string;
  }>;
}

// Client Project interfaces
export interface ClientProjectService {
  name: string;
  isChecked: boolean;
  note?: string;
}

export interface ClientProjectDocument {
  _id?: string;
  name: string;
  url: string;
  size: number;
  fileType?: string;
  uploadedAt?: string;
}

export interface ClientProject {
  _id: string;
  workspaceId: string;
  clientName: string;
  description?: string;
  services: ClientProjectService[];
  documents?: ClientProjectDocument[];
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

// Space interfaces
export interface Space {
  _id: string;
  workspaceId: string;
  name: string;
  description?: string;
  color?: string;
  isPrivate: boolean;
  allowedMembers: string[];
  isLocked?: boolean;
  hasAccess?: boolean;
}

// List interfaces
export interface List {
  _id: string;
  spaceId: string;
  folderId?: string | null;
  name: string;
  position: number;
}

export interface Attachment {
  name: string;
  url: string;
  publicId: string;
  size: number;
}

export interface LoggedTimeEntry {
  _id?: string;
  userId: string;
  hours: number;
  comment?: string;
  date?: string;
}

export interface ChecklistItem {
  _id?: string;
  title: string;
  isCompleted: boolean;
}

// Task interfaces
/** What the client sends to update a task. Assignees go to the server as plain user IDs. */
export type TaskUpdate = Omit<Partial<Task>, "assignees"> & { assignees?: string[] };

export interface Task {
  _id: string;
  workspaceId: string;
  spaceId: string;
  listId: string;
  parentTaskId?: string | null;
  title: string;
  description: string;
  /** undefined = never set (fallback to first image attachment), "" = removed */
  coverImage?: string | null;
  status: string;
  priority: "low" | "medium" | "high" | "urgent";
  assignees: Array<{
    _id: string;
    fullName: string;
    email: string;
    avatarUrl?: string;
  }>;
  reporterId: string;
  /** People outside the task's space who were given access to this one task */
  viewers?: string[];
  startDate?: string | null;
  dueDate?: string | null;
  tags: string[];
  attachments: Attachment[];
  checklist?: ChecklistItem[];
  position: number;
  timeEstimate?: number;
  loggedTime?: LoggedTimeEntry[];
  needsRevision?: boolean;
  revisionNotes?: Array<{
    _id?: string;
    notes: string;
    requestedBy: {
      _id: string;
      fullName: string;
      email: string;
      avatarUrl?: string;
    } | string;
    createdAt: string;
  }>;
  clientProjectId?: string;
  projectName?: string;
  notes?: string;
  statusHistory?: Array<{ status: string; enteredAt: string; leftAt?: string; durationMs?: number }>;
  timeInQueueMs?: number;
  timeInProgressMs?: number;
  timeInReviewMs?: number;
  totalCycleTimeMs?: number;
  delayReason?: string;
  cancellationReason?: string;
  blockedReason?: string;
  rejectedReason?: string;
  revisionReason?: string;
  deleted?: boolean;
  deletedAt?: string;
  deletedBy?: {
    _id: string;
    fullName: string;
    avatarUrl?: string;
  } | string;
}

/** What opening a shared task link (/t/:taskId) leads to for the current user */
export type TaskLinkAccess =
  | { status: "granted"; taskId: string; workspaceId: string; spaceId: string }
  | {
      status: "none" | "pending" | "suspended";
      /** "workspace": not in the company yet; "space": in the company but not in this department */
      reason: "workspace" | "space";
      workspace: { _id: string; name: string };
      space: { _id: string; name: string } | null;
      requestedAt?: string;
    };

export interface AccessRequest {
  _id: string;
  status: "pending" | "approved" | "rejected";
  message?: string;
  grantedRole?: string;
  userId: { _id: string; fullName: string; email: string; avatarUrl?: string; jobTitle?: string } | null;
  workspaceId: { _id: string; name: string } | null;
  spaceId: { _id: string; name: string; color?: string } | null;
  taskId: { _id: string; title: string } | null;
  decidedBy?: { _id: string; fullName: string } | null;
  decidedAt?: string;
  createdAt: string;
}

export interface Comment {
  _id: string;
  taskId: string;
  userId: {
    _id: string;
    fullName: string;
    email: string;
    avatarUrl?: string;
  };
  content: string;
  mentions: string[];
  createdAt: string;
}

// Goals & OKRs interfaces
export interface KeyResult {
  _id?: string;
  title: string;
  targetType: "percentage" | "number";
  startValue: number;
  targetValue: number;
  currentValue: number;
  unit: string;
}

export interface Goal {
  _id: string;
  workspaceId: string;
  ownerId: string;
  title: string;
  description: string;
  status: "active" | "completed" | "cancelled";
  startDate?: string | null;
  endDate?: string | null;
  keyResults: KeyResult[];
  createdAt: string;
  updatedAt: string;
}

// Scratchpad interfaces
export interface Scratchpad {
  _id: string;
  userId: string;
  content: string;
}

// Activity Log interfaces
export interface ActivityLog {
  _id: string;
  workspaceId?: string;
  userId: {
    _id: string;
    fullName: string;
    avatarUrl?: string;
  };
  entityType: "task" | "workspace" | "list" | "space" | "folder";
  entityId: string;
  action: "created" | "updated" | "deleted" | "moved" | "restored";
  details?: {
    title?: string;
    changes?: Record<string, { old: any; new: any }>;
  };
  createdAt: string;
}

export const taskflowService = {
  // Workspaces
  getWorkspaces: async (): Promise<Workspace[]> => {
    const response = await api.get("/workspaces");
    return response.data.data.workspaces;
  },

  getWorkspaceBySlug: async (slug: string): Promise<Workspace> => {
    const response = await api.get(`/workspaces/slug/${slug}`);
    return response.data.data.workspace;
  },

  createWorkspace: async (name: string, slug?: string): Promise<Workspace> => {
    const response = await api.post("/workspaces", { name, slug });
    return response.data.data.workspace;
  },

  deleteWorkspace: async (workspaceId: string): Promise<void> => {
    await api.delete(`/workspaces/${workspaceId}`);
  },

  searchUsers: async (query: string): Promise<any[]> => {
    const response = await api.get(`/workspaces/users/search`, { params: { q: query } });
    return response.data.data.users;
  },

  getWorkspaceMembers: async (workspaceId: string): Promise<WorkspaceMember[]> => {
    const response = await api.get(`/workspaces/${workspaceId}/members`);
    return response.data.data.members;
  },

  inviteWorkspaceMember: async (
    workspaceId: string,
    email: string,
    role: string,
    permissions?: Partial<WorkspacePermissions>,
    allowedSpaces?: string[],
    jobTitle?: string
  ): Promise<any> => {
    const response = await api.post(`/workspaces/${workspaceId}/invite`, { email, role, permissions, allowedSpaces, jobTitle: jobTitle || undefined });
    return response.data.data;
  },

  updateWorkspaceMemberRole: async (
    workspaceId: string,
    userId: string,
    role?: string,
    permissions?: Partial<WorkspacePermissions>,
    allowedSpaces?: string[]
  ): Promise<any> => {
    const response = await api.put(`/workspaces/${workspaceId}/members`, { userId, role, permissions, allowedSpaces });
    return response.data.data;
  },

  updateMemberJobTitle: async (workspaceId: string, userId: string, jobTitle: string): Promise<any> => {
    const response = await api.put(`/workspaces/${workspaceId}/members`, { userId, jobTitle });
    return response.data;
  },

  getMemberProfile: async (workspaceId: string, userId: string): Promise<MemberProfile> => {
    const response = await api.get(`/workspaces/${workspaceId}/members/${userId}/profile`);
    return response.data.data;
  },

  removeWorkspaceMember: async (workspaceId: string, userId: string): Promise<any> => {
    const response = await api.delete(`/workspaces/${workspaceId}/members/${userId}`);
    return response.data;
  },

  // Spaces
  getSpaces: async (workspaceId: string): Promise<Space[]> => {
    const response = await api.get(`/spaces/workspace/${workspaceId}`);
    return response.data.data.spaces;
  },

  createSpace: async (spaceData: {
    workspaceId: string;
    name: string;
    description?: string;
    color?: string;
    isPrivate?: boolean;
    allowedMembers?: string[];
  }): Promise<Space> => {
    const response = await api.post("/spaces", spaceData);
    return response.data.data.space;
  },

  updateSpace: async (spaceId: string, data: { name?: string; description?: string; color?: string }): Promise<Space> => {
    const response = await api.put(`/spaces/${spaceId}`, data);
    return response.data.data.space;
  },

  deleteSpace: async (spaceId: string): Promise<void> => {
    await api.delete(`/spaces/${spaceId}`);
  },

  requestSpaceAccess: async (spaceId: string): Promise<void> => {
    await api.post(`/spaces/${spaceId}/request-access`);
  },

  // Lists
  getLists: async (spaceId: string): Promise<List[]> => {
    const response = await api.get(`/lists/space/${spaceId}`);
    return response.data.data.lists;
  },

  createList: async (spaceId: string, name: string, position: number, folderId?: string | null): Promise<List> => {
    const response = await api.post("/lists", { spaceId, folderId, name, position });
    return response.data.data.list;
  },

  updateList: async (listId: string, updateData: Partial<List>): Promise<List> => {
    const response = await api.put(`/lists/${listId}`, updateData);
    return response.data.data.list;
  },

  deleteList: async (listId: string): Promise<void> => {
    await api.delete(`/lists/${listId}`);
  },

  // Tasks
  getTasksByList: async (listId: string): Promise<Task[]> => {
    const response = await api.get(`/tasks/list/${listId}`);
    return response.data.data.tasks;
  },

  getTasksByWorkspace: async (workspaceId: string): Promise<Task[]> => {
    const response = await api.get(`/tasks/workspace/${workspaceId}`);
    return response.data.data.tasks;
  },

  getTaskById: async (taskId: string): Promise<Task> => {
    const response = await api.get(`/tasks/${taskId}`);
    return response.data.data.task;
  },

  createTask: async (taskData: {
    listId: string;
    title: string;
    description?: string;
    priority?: string;
    assignees?: string[];
    viewers?: string[];
    dueDate?: string;
    startDate?: string;
    clientProjectId?: string;
    projectName?: string;
    notes?: string;
  }): Promise<Task> => {
    const response = await api.post("/tasks", taskData);
    return response.data.data.task;
  },

  /** Let these company members open this one task even though they're outside its space. */
  grantTaskViewers: async (taskId: string, userIds: string[]): Promise<string[]> => {
    const response = await api.post(`/tasks/${taskId}/viewers`, { userIds });
    return response.data.data.viewers;
  },

  updateTask: async (taskId: string, updateData: TaskUpdate): Promise<Task> => {
    const response = await api.put(`/tasks/${taskId}`, updateData);
    return response.data.data.task;
  },

  deleteTask: async (taskId: string): Promise<void> => {
    await api.delete(`/tasks/${taskId}`);
  },

  /** Copies a task into the same column; the copy has its own id (and share link). */
  duplicateTask: async (taskId: string, title?: string): Promise<Task> => {
    const response = await api.post(`/tasks/${taskId}/duplicate`, title ? { title } : {});
    return response.data.data.task;
  },

  // Shared task links & access requests
  getTaskLinkAccess: async (taskId: string): Promise<TaskLinkAccess> => {
    const response = await api.get(`/access-requests/task/${taskId}`);
    return response.data.data.access;
  },

  requestTaskAccess: async (taskId: string, message?: string): Promise<TaskLinkAccess> => {
    const response = await api.post(`/access-requests/task/${taskId}`, { message });
    return response.data.data.access;
  },

  getAccessRequests: async (status: "pending" | "approved" | "rejected" | "all" = "pending"): Promise<AccessRequest[]> => {
    const response = await api.get("/access-requests", { params: { status } });
    return response.data.data.requests;
  },

  approveAccessRequest: async (requestId: string, role: string = "member"): Promise<AccessRequest> => {
    const response = await api.post(`/access-requests/${requestId}/approve`, { role });
    return response.data.data.request;
  },

  rejectAccessRequest: async (requestId: string): Promise<AccessRequest> => {
    const response = await api.post(`/access-requests/${requestId}/reject`);
    return response.data.data.request;
  },

  // Comments
  getComments: async (taskId: string): Promise<Comment[]> => {
    const response = await api.get(`/comments/task/${taskId}`);
    return response.data.data.comments;
  },

  createComment: async (taskId: string, content: string, mentions: string[] = []): Promise<Comment> => {
    const response = await api.post("/comments", { taskId, content, mentions });
    return response.data.data.comment;
  },

  // Notifications
  getNotifications: async (): Promise<any[]> => {
    const response = await api.get("/notifications");
    return response.data.data.notifications;
  },

  markNotificationAsRead: async (notificationId: string): Promise<any> => {
    const response = await api.patch(`/notifications/${notificationId}/read`);
    return response.data.data.notification;
  },

  markAllNotificationsAsRead: async (): Promise<any> => {
    const response = await api.post("/notifications/mark-all-read");
    return response.data.data;
  },

  // Scratchpad API
  getScratchpad: async (): Promise<Scratchpad> => {
    const response = await api.get("/scratchpad");
    return response.data.data.scratchpad;
  },

  updateScratchpad: async (content: string): Promise<Scratchpad> => {
    const response = await api.put("/scratchpad", { content });
    return response.data.data.scratchpad;
  },

  // Goals & OKRs API
  getGoals: async (workspaceId: string): Promise<Goal[]> => {
    const response = await api.get(`/goals/workspace/${workspaceId}`);
    return response.data.data.goals;
  },

  createGoal: async (goalData: {
    workspaceId: string;
    title: string;
    description?: string;
    startDate?: string | null;
    endDate?: string | null;
    keyResults?: KeyResult[];
  }): Promise<Goal> => {
    const response = await api.post("/goals", goalData);
    return response.data.data.goal;
  },

  updateGoal: async (goalId: string, updateData: Partial<Goal>): Promise<Goal> => {
    const response = await api.put(`/goals/${goalId}`, updateData);
    return response.data.data.goal;
  },

  deleteGoal: async (goalId: string): Promise<void> => {
    await api.delete(`/goals/${goalId}`);
  },

  // Activities
  getTaskActivities: async (taskId: string): Promise<ActivityLog[]> => {
    const response = await api.get(`/activities/task/${taskId}`);
    return response.data.data.activities;
  },

  // System Administration
  getAdminUsers: async (): Promise<any[]> => {
    const response = await api.get("/auth/admin/users");
    return response.data.data.users;
  },

  approveUser: async (userId: string): Promise<any> => {
    const response = await api.put(`/auth/admin/users/${userId}/approve`);
    return response.data.data.user;
  },

  suspendUser: async (userId: string): Promise<any> => {
    const response = await api.put(`/auth/admin/users/${userId}/suspend`);
    return response.data.data.user;
  },

  deleteUser: async (userId: string): Promise<void> => {
    await api.delete(`/auth/admin/users/${userId}`);
  },

  toggleSystemAdmin: async (userId: string, isSystemAdmin: boolean): Promise<any> => {
    const response = await api.put(`/auth/admin/users/${userId}/role`, { isSystemAdmin });
    return response.data.data.user;
  },

  getAdminWorkspaces: async (): Promise<any[]> => {
    const response = await api.get("/auth/admin/workspaces");
    return response.data.data.workspaces;
  },

  requestTaskRevision: async (taskId: string, data: { notes: string; assigneeId?: string; listId?: string }): Promise<Task> => {
    const response = await api.post(`/tasks/${taskId}/revision`, data);
    return response.data.data.task;
  },

  // Client Projects & Services Checklist
  getClientProjects: async (workspaceId: string): Promise<ClientProject[]> => {
    const response = await api.get(`/workspaces/${workspaceId}/clients`);
    return response.data.data.clients;
  },

  createClientProject: async (workspaceId: string, data: Partial<ClientProject>): Promise<ClientProject> => {
    const response = await api.post(`/workspaces/${workspaceId}/clients`, data);
    return response.data.data.client;
  },

  updateClientProject: async (workspaceId: string, clientId: string, data: Partial<ClientProject>): Promise<ClientProject> => {
    const response = await api.put(`/workspaces/${workspaceId}/clients/${clientId}`, data);
    return response.data.data.client;
  },

  deleteClientProject: async (workspaceId: string, clientId: string): Promise<void> => {
    await api.delete(`/workspaces/${workspaceId}/clients/${clientId}`);
  },

  // Admin Console Endpoints
  getAdminStats: async (): Promise<any> => {
    const response = await api.get("/admin/stats");
    return response.data.data;
  },

  getAdminPerformance: async (): Promise<any[]> => {
    const response = await api.get("/admin/performance");
    return response.data.data.performance;
  },

  getAdminDeletedTasks: async (workspaceId?: string): Promise<Task[]> => {
    const response = await api.get("/admin/deleted-tasks", {
      params: workspaceId ? { workspaceId } : undefined,
    });
    return response.data.data.tasks;
  },

  restoreDeletedTask: async (taskId: string): Promise<Task> => {
    const response = await api.put(`/admin/deleted-tasks/${taskId}/restore`);
    return response.data.data.task;
  },

  permanentlyDeleteTask: async (taskId: string): Promise<void> => {
    await api.delete(`/admin/deleted-tasks/${taskId}/permanent`);
  },

  getGlobalActivities: async (workspaceId?: string): Promise<ActivityLog[]> => {
    const response = await api.get("/activities/system", {
      params: workspaceId ? { workspaceId } : undefined,
    });
    return response.data.data.activities;
  },

  getAdminCompanies: async (): Promise<any[]> => {
    const response = await api.get("/admin/companies");
    return response.data.data.companies;
  },

  getEmployeeReport: async (userId: string, timeframe: string): Promise<any> => {
    const response = await api.get(`/admin/employees/${userId}/report`, {
      params: { timeframe }
    });
    return response.data.data;
  },

  updateProfile: async (data: {
    fullName: string;
    phoneNumber?: string;
    avatarUrl?: string;
    jobTitle?: string;
    bio?: string;
    skills?: string[];
  }): Promise<any> => {
    const response = await api.put("/auth/profile", data);
    return response.data.data.user;
  },

  changePassword: async (data: { currentPassword?: string; newPassword?: string }): Promise<any> => {
    const response = await api.put("/auth/change-password", data);
    return response.data;
  },

  adminChangeUserPassword: async (userId: string, data: { newPassword?: string }): Promise<any> => {
    const response = await api.put(`/auth/admin/users/${userId}/change-password`, data);
    return response.data;
  },
};
