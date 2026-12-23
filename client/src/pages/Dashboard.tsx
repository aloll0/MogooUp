import React, { useState, useEffect, lazy, Suspense } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../contexts/AuthContext";
import { useTheme } from "../contexts/ThemeContext";
import { useTranslation } from "react-i18next";
import { motion, AnimatePresence } from "framer-motion";
import { taskflowService } from "../services/taskflowService";
import type { Task } from "../services/taskflowService";
import { useToastStore } from "../stores/useToastStore";
import { useParams, useNavigate, useLocation, useSearchParams } from "react-router-dom";

const DashboardTab = lazy(() => import("../components/DashboardTab").then(m => ({ default: m.DashboardTab })));
const ReportsTab = lazy(() => import("../components/ReportsTab").then(m => ({ default: m.ReportsTab })));
const GanttTab = lazy(() => import("../components/GanttTab").then(m => ({ default: m.GanttTab })));
const CalendarTab = lazy(() => import("../components/CalendarTab").then(m => ({ default: m.CalendarTab })));
const NabdTab = lazy(() => import("./dashboard/NabdTab").then(m => ({ default: m.NabdTab })));
const GoalsTab = lazy(() => import("../components/GoalsTab").then(m => ({ default: m.GoalsTab })));
const AdminPanel = lazy(() => import("../components/AdminPanel").then(m => ({ default: m.AdminPanel })));
const ClientProjectsTab = lazy(() => import("../components/ClientProjectsTab").then(m => ({ default: m.ClientProjectsTab })));
const CommunityTab = lazy(() => import("../components/CommunityTab").then(m => ({ default: m.CommunityTab })));
import { ScratchpadDrawer } from "../components/ScratchpadDrawer";
import { TimeTrackerWidget } from "../components/TimeTrackerWidget";
import { ShiftWidget } from "../components/ShiftWidget";
import { NesrAssistant } from "../components/assistant/NesrAssistant";
import { buildSpaceAccess } from "../utils/spaceAccess";
import { socketService } from "../services/socketService";
import { KanbanColumn } from "../components/KanbanColumn";
import { TaskDetailsModal } from "../components/TaskDetailsModal";
import { CreateWorkspaceModal } from "../components/CreateWorkspaceModal";
import { CreateSpaceModal } from "../components/CreateSpaceModal";
import { CreateListModal } from "../components/CreateListModal";
import { CreateTaskModal } from "../components/CreateTaskModal";
import { InviteMembersModal } from "../components/InviteMembersModal";
import { ProfilePage } from "../components/ProfilePage";
import { UserAvatar, AvatarStack } from "../components/UserAvatar";
import { richTextToPlain } from "../utils/richText";
import { UserRound, PenLine, ListTodo, KeyRound, ShieldCheck, ShieldX } from "lucide-react";
import { AccessRequestsPanel } from "../components/AccessRequestsPanel";
import { usePendingAccessRequests, useAccessRequestActions } from "../hooks/useAccessRequests";
import { MyTasksPage } from "../components/MyTasksPage";
import { InlineRenameInput } from "../components/InlineRenameInput";
import { MemberPermissionsEditor } from "../components/MemberPermissionsEditor";
import { WorkspaceDropdown } from "../components/WorkspaceDropdown";
import { useConfirmStore } from "../stores/useConfirmStore";
import arabProLogo from "../assets/arabpro_logo.png";
import arabProIcon from "../assets/arabpro_icon.png";
import {
  Plus,
  LogOut,
  PlusCircle,
  Briefcase,
  ChevronLeft,
  ChevronRight,
  Menu,
  UserPlus,
  Layers,
  X,
  Loader2,
  Sun,
  Moon,
  MessageSquare,
  Edit3,
  Users,
  Bell,
  LayoutDashboard,
  BarChart2,
  Calendar,
  Clock,
  Target,
  Shield,
  Building,
  UserCheck,
  Trash2,
  Activity,
  Search,
  Sliders,
  FileEdit,
  Lock,
  Send,
  ShieldAlert,
  Check,
  Bot,
} from "lucide-react";

// Static reference to prevent empty array literals from re-allocating memory and triggering render loops
const EMPTY_ARRAY: any[] = [];

const getPriorityColor = (priority: string) => {
  switch (priority) {
    case "urgent":
      return "bg-red-500 text-white";
    case "high":
      return "bg-amber-500 text-white";
    case "medium":
      return "bg-purple-500 text-white";
    default:
      return "bg-zinc-500 text-white";
  }
};

// --- Main Dashboard Page ---
export const Dashboard: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const queryClient = useQueryClient();
  const isAr = i18n.language === "ar";
  const tr = (ar: string, en: string) => (isAr ? ar : en);

  const { workspaceId, tab, spaceId, userId: profileUserId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const [selectedTeamMember, setSelectedTeamMember] = useState<any>(null);
  const [teamMemberTab, setTeamMemberTab] = useState<"workload" | "permissions">("permissions");
  const [memberSearchQuery, setMemberSearchQuery] = useState("");

  // Selected task detail view modal state
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);

  // Modals
  const [isWorkspaceModalOpen, setIsWorkspaceModalOpen] = useState(false);
  const [isSpaceModalOpen, setIsSpaceModalOpen] = useState(false);
  const [isListModalOpen, setIsListModalOpen] = useState(false);
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isScratchpadOpen, setIsScratchpadOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  // Inputs

  // target column listId
  const [targetListIdForTask, setTargetListIdForTask] = useState<string | null>(null);

  // --- Queries ---
  const { data: workspacesData, isLoading: isLoadingWorkspaces } = useQuery({
    queryKey: ["workspaces"],
    queryFn: taskflowService.getWorkspaces,
  });
  const workspaces = workspacesData || EMPTY_ARRAY;

  const activeWorkspace = workspaces.find((w) => w._id === workspaceId) || workspaces[0] || null;
  const isAdminPath = location.pathname.startsWith("/admin");

  useEffect(() => {
    if (!isLoadingWorkspaces && workspaces.length > 0) {
      if (!workspaceId && !isAdminPath) {
        navigate(`/w/${workspaces[0]._id}`, { replace: true });
      } else if (workspaceId && !isAdminPath) {
        const exists = workspaces.some((w) => w._id === workspaceId);
        if (!exists && !user?.isSystemAdmin) {
          navigate(`/w/${workspaces[0]._id}`, { replace: true });
        }
      }
    }
  }, [isLoadingWorkspaces, workspaces, workspaceId, isAdminPath, navigate, user]);

  // WebSocket room setup & query invalidation
  useEffect(() => {
    const socket = socketService.connect();

    if (activeWorkspace?._id) {
      socketService.joinWorkspace(activeWorkspace._id);
    }

    const handleTaskCreated = () => {
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
      queryClient.invalidateQueries({ queryKey: ["workspaceTasks", activeWorkspace?._id] });
    };

    const handleTaskUpdated = (payload: any) => {
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
      queryClient.invalidateQueries({ queryKey: ["workspaceTasks", activeWorkspace?._id] });
      if (payload?._id) {
        queryClient.invalidateQueries({ queryKey: ["activities", payload._id] });
      }
    };

    const handleTaskDeleted = () => {
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
      queryClient.invalidateQueries({ queryKey: ["workspaceTasks", activeWorkspace?._id] });
    };

    const handleCommentCreated = (payload: { taskId: string }) => {
      queryClient.invalidateQueries({ queryKey: ["comments", payload.taskId] });
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
    };

    socket.on("task-created", handleTaskCreated);
    socket.on("task-updated", handleTaskUpdated);
    socket.on("task-deleted", handleTaskDeleted);
    socket.on("comment-created", handleCommentCreated);

    return () => {
      if (activeWorkspace?._id) {
        socketService.leaveWorkspace(activeWorkspace._id);
      }
      socket.off("task-created", handleTaskCreated);
      socket.off("task-updated", handleTaskUpdated);
      socket.off("task-deleted", handleTaskDeleted);
      socket.off("comment-created", handleCommentCreated);
    };
  }, [activeWorkspace?._id, queryClient]);

  const { data: spacesData, isLoading: isLoadingSpaces } = useQuery({
    queryKey: ["spaces", activeWorkspace?._id],
    queryFn: () => taskflowService.getSpaces(activeWorkspace!._id),
    enabled: !!activeWorkspace?._id,
  });
  const spaces = spacesData || EMPTY_ARRAY;

  const activeSpace = spaceId ? spaces.find((s) => s._id === spaceId) || null : null;

  const activeTab = isAdminPath
    ? "admin"
    : profileUserId
    ? "profile"
    : spaceId
    ? "kanban"
    : (tab as "kanban" | "team" | "dashboard" | "reports" | "gantt" | "calendar" | "goals" | "admin" | "clients" | "community" | "profile" | "my-tasks" | "nabd") ||
      "kanban";

  const [searchParams, setSearchParams] = useSearchParams();
  const adminSubTab = searchParams.get("sub") || "dashboard";
  const deepLinkTaskId = searchParams.get("task");

  useEffect(() => {
    if (!isLoadingSpaces && spaces.length > 0 && activeWorkspace?._id === workspaceId) {
      const isBoardTab = !profileUserId && (tab === "kanban" || spaceId);
      if (isBoardTab) {
        if (!spaceId) {
          navigate(`/w/${workspaceId}/space/${spaces[0]._id}${location.search}`, { replace: true });
        } else {
          const exists = spaces.some((s) => s._id === spaceId);
          if (!exists) {
            navigate(`/w/${workspaceId}/space/${spaces[0]._id}${location.search}`, { replace: true });
          }
        }
      }
    }
  }, [isLoadingSpaces, spaces, workspaceId, tab, spaceId, profileUserId, navigate, activeWorkspace]);

  // The workspace home is the personal "My tasks" page (keeps ?task= deep links working)
  useEffect(() => {
    if (workspaceId && !tab && !spaceId && !profileUserId && !isAdminPath) {
      navigate(`/w/${workspaceId}/my-tasks${location.search}`, { replace: true });
    }
  }, [workspaceId, tab, spaceId, profileUserId, isAdminPath]);

  // Deep link: /w/:ws[/space/:space]?task=<id> opens that task (used by reports, profiles, notifications)
  useEffect(() => {
    if (!deepLinkTaskId || !workspaceId) return;
    let cancelled = false;
    const clearParam = () => {
      const next = new URLSearchParams(searchParams);
      next.delete("task");
      setSearchParams(next, { replace: true });
    };
    taskflowService
      .getTaskById(deepLinkTaskId)
      .then((task: any) => {
        if (cancelled) return;
        const wsId = String(task.workspaceId?._id || task.workspaceId);
        const spId = String(task.spaceId?._id || task.spaceId);
        if (wsId !== workspaceId || spId !== spaceId) {
          navigate(`/w/${wsId}/space/${spId}?task=${task._id}`, { replace: true });
          return;
        }
        setSelectedTask(task);
        clearParam();
      })
      .catch(() => {
        if (cancelled) return;
        useToastStore.getState().addToast(isAr ? "المهمة غير موجودة أو ليس لديك صلاحية لفتحها" : "Task not found or you don't have access", "warning");
        clearParam();
      });
    return () => {
      cancelled = true;
    };
  }, [deepLinkTaskId, workspaceId, spaceId]);

  const openProfile = (uid?: string) => {
    if (!uid) return;
    const wsId = activeWorkspace?._id || workspaceId;
    if (wsId) navigate(`/w/${wsId}/profile/${uid}`);
  };

  useEffect(() => {
    if (user?.isSystemAdmin && !workspaceId && !isAdminPath) {
      if (workspaces.length > 0) {
        navigate(`/w/${workspaces[0]._id}`, { replace: true });
      } else {
        navigate("/admin", { replace: true });
      }
    }
  }, [user, workspaceId, isAdminPath, navigate, workspaces]);

  const { data: listsData } = useQuery({
    queryKey: ["lists", activeSpace?._id],
    queryFn: () => taskflowService.getLists(activeSpace!._id),
    enabled: !!activeSpace?._id,
  });
  const lists = listsData || EMPTY_ARRAY;

  const { data: membersData } = useQuery({
    queryKey: ["members", activeWorkspace?._id],
    queryFn: () => taskflowService.getWorkspaceMembers(activeWorkspace!._id),
    enabled: !!activeWorkspace?._id,
  });
  const members = membersData || EMPTY_ARRAY;

  // Keep selectedTeamMember in sync with updated members data
  useEffect(() => {
    if (selectedTeamMember) {
      const fresh = members.find((m: any) => m._id === selectedTeamMember._id);
      if (fresh) setSelectedTeamMember(fresh);
    }
  }, [members]);

  const filteredMembers = members.filter((m: any) => {
    if (!memberSearchQuery.trim()) return true;
    const q = memberSearchQuery.toLowerCase();
    return (
      m.userId?.fullName?.toLowerCase().includes(q) ||
      m.userId?.email?.toLowerCase().includes(q) ||
      m.role?.toLowerCase().includes(q)
    );
  });

  const { data: workspaceTasksData, isLoading: isLoadingWorkspaceTasks } = useQuery({
    queryKey: ["workspaceTasks", activeWorkspace?._id],
    queryFn: () => taskflowService.getTasksByWorkspace(activeWorkspace!._id),
    enabled: !!activeWorkspace?._id,
  });
  const workspaceTasks = workspaceTasksData || EMPTY_ARRAY;

  const { data: notificationsData } = useQuery({
    queryKey: ["notifications"],
    queryFn: () => taskflowService.getNotifications(),
    refetchInterval: 10000,
  });
  const notifications = notificationsData || EMPTY_ARRAY;
  const unreadCount = notifications.filter((n: any) => !n.isRead).length;

  // Shared task links: requests waiting for this user's answer (approve/reject right from the bell)
  const hasAccessRequestNotifications = notifications.some((n: any) => n.type === "access_request");
  const { data: pendingAccessRequests = EMPTY_ARRAY } = usePendingAccessRequests(hasAccessRequestNotifications);
  const pendingAccessRequestIds = new Set((pendingAccessRequests as any[]).map((r: any) => r._id));
  const accessRequestActions = useAccessRequestActions(isAr);

  const markReadMutation = useMutation({
    mutationFn: (id: string) => taskflowService.markNotificationAsRead(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: () => taskflowService.markAllNotificationsAsRead(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const currentUserRole =
    user?.isSystemAdmin ||
    activeWorkspace?.ownerId === user?.id ||
    activeWorkspace?.ownerId === (user as any)?._id ||
    (activeWorkspace?.ownerId as any)?._id === user?.id
      ? "owner"
      : (members.find((m: any) => (m.userId?._id || m.userId?.id || m.userId) === user?.id)?.role || "guest");

  const canManageSpaces =
    user?.isSystemAdmin ||
    currentUserRole === "owner" ||
    currentUserRole === "admin";

  // Who can already see a given space (everyone else needs approval to see a task there)
  const ownerRef: unknown = activeWorkspace?.ownerId;
  const workspaceOwnerId = String((ownerRef as { _id?: string } | null)?._id || ownerRef || "");
  const spaceAccessFor = (spId?: string) => buildSpaceAccess(spaces.find((s) => s._id === spId), members, workspaceOwnerId);

  // Track task detailed update by query mapping
  const currentTaskDetails = selectedTask
    ? (queryClient.getQueryData(["tasks", selectedTask.listId]) as Task[])?.find((t) => t._id === selectedTask._id) || selectedTask
    : null;

  // --- Mutations ---
  const deleteWorkspaceMutation = useMutation({
    mutationFn: (wsId: string) => taskflowService.deleteWorkspace(wsId),
    onSuccess: (_, deletedWsId) => {
      queryClient.setQueryData(["workspaces"], (old: any) =>
        Array.isArray(old) ? old.filter((w: any) => w._id !== deletedWsId) : []
      );
      queryClient.invalidateQueries({ queryKey: ["workspaces"] });
      queryClient.invalidateQueries({ queryKey: ["adminCompanies"] });
      queryClient.invalidateQueries({ queryKey: ["adminGlobalStats"] });

      useToastStore.getState().addToast(
        isAr ? "تم حذف مساحة العمل بالكامل بنجاح" : "Workspace deleted successfully",
        "success"
      );

      // If active workspace was deleted, redirect
      if (activeWorkspace?._id === deletedWsId) {
        const remaining = workspaces.filter((w) => w._id !== deletedWsId);
        if (remaining.length > 0) {
          navigate(`/w/${remaining[0]._id}`);
        } else if (user?.isSystemAdmin) {
          navigate("/admin");
        } else {
          navigate("/");
        }
      }
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.error?.message || err?.message || (isAr ? "فشل حذف مساحة العمل" : "Failed to delete workspace");
      useToastStore.getState().addToast(msg, "error");
    },
  });

  const handleConfirmDeleteWorkspace = async (workspaceId: string, name: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const ok = await useConfirmStore.getState().show({
      title: isAr ? `حذف شركة ومساحة عمل "${name}"` : `Delete Workspace "${name}"`,
      message: isAr
        ? `هل أنت متأكد من حذف شركة "${name}" نهائياً مع كافة مساحاتها وقوائمها ومهامها ومشاريعها؟ هذا الإجراء فوري ولا يمكن التراجع عنه.`
        : `Are you sure you want to permanently delete workspace "${name}" and all of its spaces, lists, tasks, and client projects? This cannot be undone.`,
      confirmText: isAr ? "نعم، حذف نهائي" : "Yes, Delete Permanently",
      cancelText: isAr ? "إلغاء" : "Cancel",
    });
    if (ok) {
      deleteWorkspaceMutation.mutate(workspaceId);
    }
  };

  // Inline space rename (header title or sidebar row)
  const [renamingSpace, setRenamingSpace] = useState<{ id: string; source: "header" | "sidebar" } | null>(null);
  const renameSpaceMutation = useMutation({
    mutationFn: (data: { spaceId: string; name: string }) => taskflowService.updateSpace(data.spaceId, { name: data.name }),
    onSuccess: (updated, vars) => {
      queryClient.setQueryData(["spaces", activeWorkspace?._id], (old: any) =>
        Array.isArray(old) ? old.map((sp: any) => (sp._id === vars.spaceId ? { ...sp, name: updated?.name || vars.name } : sp)) : old
      );
      queryClient.invalidateQueries({ queryKey: ["spaces", activeWorkspace?._id] });
      setRenamingSpace(null);
      useToastStore.getState().addToast(isAr ? "تم تغيير اسم المساحة" : "Space renamed", "success");
    },
    onError: (err: any) => {
      useToastStore.getState().addToast(err?.response?.data?.error?.message || (isAr ? "تعذّر تغيير اسم المساحة" : "Couldn't rename the space"), "error");
    },
  });

  const deleteSpaceMutation = useMutation({
    mutationFn: (spaceId: string) => taskflowService.deleteSpace(spaceId),
    onSuccess: (_, deletedSpaceId) => {
      queryClient.setQueryData(["spaces", activeWorkspace?._id], (old: any) =>
        Array.isArray(old) ? old.filter((s: any) => s._id !== deletedSpaceId) : []
      );
      queryClient.invalidateQueries({ queryKey: ["spaces", activeWorkspace?._id] });
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
      queryClient.invalidateQueries({ queryKey: ["workspaceTasks", activeWorkspace?._id] });
      queryClient.invalidateQueries({ queryKey: ["lists"] });

      useToastStore.getState().addToast(
        isAr ? "تم حذف المساحة بنجاح" : "Space deleted successfully",
        "success"
      );

      // If active space was deleted, redirect
      if (activeSpace?._id === deletedSpaceId) {
        const remaining = spaces.filter((s) => s._id !== deletedSpaceId);
        if (remaining.length > 0) {
          navigate(`/w/${activeWorkspace?._id}/space/${remaining[0]._id}`);
        } else {
          navigate(`/w/${activeWorkspace?._id}/kanban`);
        }
      }
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.error?.message || err?.message || (isAr ? "فشل حذف المساحة" : "Failed to delete space");
      useToastStore.getState().addToast(msg, "error");
    },
  });

  const handleConfirmDeleteSpace = async (spaceId: string, name: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const ok = await useConfirmStore.getState().show({
      title: isAr ? `حذف المساحة "${name}"` : `Delete Space "${name}"`,
      message: isAr
        ? `هل أنت متأكد من حذف مساحة "${name}" وكافة المهام والقوائم التابعة لها نهائياً؟ هذا الإجراء فوري ولا يمكن التراجع عنه.`
        : `Are you sure you want to permanently delete space "${name}" and all of its lists and tasks? This cannot be undone.`,
      confirmText: isAr ? "نعم، حذف نهائي" : "Yes, Delete Permanently",
      cancelText: isAr ? "إلغاء" : "Cancel",
    });
    if (ok) {
      deleteSpaceMutation.mutate(spaceId);
    }
  };
  const createWorkspaceMutation = useMutation({
    mutationFn: (name: string) => taskflowService.createWorkspace(name),
    onSuccess: (newWs) => {
      queryClient.invalidateQueries({ queryKey: ["workspaces"] });
      navigate(`/w/${newWs._id}`);
      setIsWorkspaceModalOpen(false);
    },
  });

  const createSpaceMutation = useMutation({
    mutationFn: (spaceData: { workspaceId: string; name: string; description?: string; color?: string }) =>
      taskflowService.createSpace(spaceData),
    onSuccess: (newSp) => {
      queryClient.invalidateQueries({ queryKey: ["spaces", activeWorkspace?._id] });
      navigate(`/w/${workspaceId}/space/${newSp._id}`);
      setIsSpaceModalOpen(false);
    },
  });

  const createListMutation = useMutation({
    mutationFn: (data: { spaceId: string; name: string; position: number }) =>
      taskflowService.createList(data.spaceId, data.name, data.position),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["lists", activeSpace?._id] });
      setIsListModalOpen(false);
    },
  });

  const createTaskMutation = useMutation({
    mutationFn: (data: {
      listId: string;
      title: string;
      description?: string;
      priority?: string;
      clientProjectId?: string;
      projectName?: string;
      assignees?: string[];
      viewers?: string[];
      startDate?: string;
      dueDate?: string;
      notes?: string;
    }) => taskflowService.createTask(data),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["tasks", variables.listId] });
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
      queryClient.invalidateQueries({ queryKey: ["workspaceTasks", activeWorkspace?._id] });
      setIsTaskModalOpen(false);
      setTargetListIdForTask(null);
      useToastStore.getState().addToast(isAr ? "تم إنشاء المهمة بنجاح!" : "Task created successfully!", "success");
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.error?.message || err?.message || (isAr ? "حدث خطأ أثناء إنشاء المهمة" : "Failed to create task");
      useToastStore.getState().addToast(msg, "error");
    },
  });

  const moveTaskMutation = useMutation({
    mutationFn: (data: { taskId: string; listId: string; status: string }) =>
      taskflowService.updateTask(data.taskId, { listId: data.listId, status: data.status }),
    onMutate: async (variables) => {
      // Cancel outgoing refetches so they don't overwrite our optimistic update
      await queryClient.cancelQueries({ queryKey: ["tasks"] });
      await queryClient.cancelQueries({ queryKey: ["workspaceTasks", activeWorkspace?._id] });

      // Snapshot the previous values
      const previousWorkspaceTasks = queryClient.getQueryData(["workspaceTasks", activeWorkspace?._id]);

      // Find the task to get its source list ID
      const allTasks = (previousWorkspaceTasks as Task[]) || [];
      const taskToMove = allTasks.find((t) => t._id === variables.taskId);

      let previousSourceTasks: Task[] | undefined;
      let previousTargetTasks: Task[] | undefined;
      const sourceListId = taskToMove?.listId;
      const targetListId = variables.listId;

      if (sourceListId) {
        previousSourceTasks = queryClient.getQueryData(["tasks", sourceListId]);
      }
      previousTargetTasks = queryClient.getQueryData(["tasks", targetListId]);

      // Optimistically update workspace tasks
      if (taskToMove) {
        const updatedTask = { ...taskToMove, listId: targetListId, status: variables.status };
        
        queryClient.setQueryData(
          ["workspaceTasks", activeWorkspace?._id],
          allTasks.map((t) => (t._id === variables.taskId ? updatedTask : t))
        );

        // Optimistically update source list tasks
        if (sourceListId) {
          const sourceTasks = (previousSourceTasks || []).filter((t) => t._id !== variables.taskId);
          queryClient.setQueryData(["tasks", sourceListId], sourceTasks);
        }

        // Optimistically update target list tasks
        const targetTasks = previousTargetTasks || [];
        // Make sure it doesn't already exist in target
        if (!targetTasks.some((t) => t._id === variables.taskId)) {
          queryClient.setQueryData(["tasks", targetListId], [...targetTasks, updatedTask]);
        }
      }

      // Return context with snapshotted values
      return { previousWorkspaceTasks, previousSourceTasks, previousTargetTasks, sourceListId, targetListId };
    },
    onError: (_err, _variables, context) => {
      // Rollback to the previous values on error
      if (context) {
        queryClient.setQueryData(["workspaceTasks", activeWorkspace?._id], context.previousWorkspaceTasks);
        if (context.sourceListId) {
          queryClient.setQueryData(["tasks", context.sourceListId], context.previousSourceTasks);
        }
        queryClient.setQueryData(["tasks", context.targetListId], context.previousTargetTasks);
      }
    },
    onSettled: () => {
      // Invalidate queries to sync with backend
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
      queryClient.invalidateQueries({ queryKey: ["workspaceTasks", activeWorkspace?._id] });
    },
  });

  const deleteTaskMutation = useMutation({
    mutationFn: (taskId: string) => taskflowService.deleteTask(taskId),
    onMutate: async (taskId) => {
      // Cancel outgoing refetches so they don't overwrite our optimistic update
      await queryClient.cancelQueries({ queryKey: ["tasks"] });
      await queryClient.cancelQueries({ queryKey: ["workspaceTasks", activeWorkspace?._id] });

      // Snapshot the previous values
      const previousWorkspaceTasks = queryClient.getQueryData(["workspaceTasks", activeWorkspace?._id]);

      // Find the task to get its list ID
      const allTasks = (previousWorkspaceTasks as Task[]) || [];
      const taskToDelete = allTasks.find((t) => t._id === taskId);
      const listId = taskToDelete?.listId;

      let previousListTasks: Task[] | undefined;
      if (listId) {
        previousListTasks = queryClient.getQueryData(["tasks", listId]);
      }

      // Optimistically update workspace tasks
      queryClient.setQueryData(
        ["workspaceTasks", activeWorkspace?._id],
        allTasks.filter((t) => t._id !== taskId)
      );

      // Optimistically update column list tasks
      if (listId && previousListTasks) {
        queryClient.setQueryData(
          ["tasks", listId],
          previousListTasks.filter((t) => t._id !== taskId)
        );
      }

      // Return context with snapshotted values
      return { previousWorkspaceTasks, previousListTasks, listId };
    },
    onError: (err: any, _taskId, context) => {
      // Display the error to the user
      const errMsg = err?.response?.data?.error?.message || err?.message || tr("ما قدرنا نحذف المهمة", "Failed to delete task");
      useToastStore.getState().addToast(errMsg, "error");

      // Rollback to the previous values on error
      if (context) {
        queryClient.setQueryData(["workspaceTasks", activeWorkspace?._id], context.previousWorkspaceTasks);
        if (context.listId) {
          queryClient.setQueryData(["tasks", context.listId], context.previousListTasks);
        }
      }
    },
    onSettled: () => {
      // Invalidate queries to sync with backend
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
      queryClient.invalidateQueries({ queryKey: ["workspaceTasks", activeWorkspace?._id] });
    },
  });

  const deleteListMutation = useMutation({
    mutationFn: taskflowService.deleteList,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["lists", activeSpace?._id] });
      useToastStore.getState().addToast(tr("انحذف العمود", "Column deleted successfully"), "success");
    },
    onError: (err: any) => {
      useToastStore.getState().addToast(err?.response?.data?.error?.message || tr("ما قدرنا نحذف العمود", "Failed to delete column"), "error");
    }
  });

  const inviteMemberMutation = useMutation({
    mutationFn: (data: { email: string; role: string; permissions?: any; allowedSpaces?: string[]; jobTitle?: string }) =>
      taskflowService.inviteWorkspaceMember(activeWorkspace!._id, data.email, data.role, data.permissions, data.allowedSpaces, data.jobTitle),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["members", activeWorkspace?._id] });
      queryClient.invalidateQueries({ queryKey: ["spaces", activeWorkspace?._id] });
      useToastStore.getState().addToast(t('inviteModal.success'), "success");
    },
    onError: (err: any) => {
      useToastStore.getState().addToast(err?.response?.data?.error?.message || t('inviteModal.failed'), "error");
    },
  });

  const updateMemberRoleMutation = useMutation({
    mutationFn: (data: { userId: string; role?: string; permissions?: any; allowedSpaces?: string[] }) =>
      taskflowService.updateWorkspaceMemberRole(activeWorkspace!._id, data.userId, data.role, data.permissions, data.allowedSpaces),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["members", activeWorkspace?._id] });
      queryClient.invalidateQueries({ queryKey: ["spaces", activeWorkspace?._id] });
      useToastStore.getState().addToast(t('workspaceMembersModal.roleChangeSuccess'), "success");
    },
    onError: (err: any) => {
      useToastStore.getState().addToast(err?.response?.data?.error?.message || t('workspaceMembersModal.roleChangeFailed'), "error");
    },
  });

  const updateJobTitleMutation = useMutation({
    mutationFn: (data: { userId: string; jobTitle: string }) =>
      taskflowService.updateMemberJobTitle(activeWorkspace!._id, data.userId, data.jobTitle),
    onSuccess: (_d, vars) => {
      queryClient.invalidateQueries({ queryKey: ["members", activeWorkspace?._id] });
      queryClient.invalidateQueries({ queryKey: ["memberProfile", activeWorkspace?._id, vars.userId] });
      useToastStore.getState().addToast(isAr ? "تم تحديث المسمى الوظيفي" : "Position updated", "success");
    },
    onError: (err: any) => {
      useToastStore.getState().addToast(err?.response?.data?.error?.message || (isAr ? "تعذّر تحديث المسمى الوظيفي" : "Couldn't update position"), "error");
    },
  });

  const [requestedSpaceIds, setRequestedSpaceIds] = useState<string[]>([]);
  const requestSpaceAccessMutation = useMutation({
    mutationFn: (spaceId: string) => taskflowService.requestSpaceAccess(spaceId),
    onSuccess: (_data, spaceId) => {
      setRequestedSpaceIds((prev) => [...prev, spaceId]);
      useToastStore.getState().addToast(
        isAr ? "تم إرسال طلب إذن الدخول إلى مسؤولي مساحة العمل بنجاح" : "Access request sent to workspace admins successfully",
        "success"
      );
    },
    onError: (err: any) => {
      useToastStore.getState().addToast(
        err?.response?.data?.error?.message || (isAr ? "فشل إرسال طلب الوصول" : "Failed to send access request"),
        "error"
      );
    },
  });

  const removeMemberMutation = useMutation({
    mutationFn: (userId: string) =>
      taskflowService.removeWorkspaceMember(activeWorkspace!._id, userId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["members", activeWorkspace?._id] });
      setSelectedTeamMember(null);
      useToastStore.getState().addToast(t('workspaceMembersModal.memberRemovedSuccess', { defaultValue: "Member removed successfully" }), "success");
    },
    onError: (err: any) => {
      useToastStore.getState().addToast(err?.response?.data?.error?.message || tr("ما قدرنا نشيل العضو", "Failed to remove member"), "error");
    },
  });

    const handleOpenSpaceModal = () => {
    if (!["owner", "admin"].includes(currentUserRole)) {
      useToastStore.getState().addToast(t('warnings.notAdminSpace'), "warning");
      return;
    }
    setIsSpaceModalOpen(true);
  };

  const handleOpenListModal = () => {
    if (!["owner", "admin", "manager"].includes(currentUserRole)) {
      useToastStore.getState().addToast(t('warnings.notAdminOrManagerColumn'), "warning");
      return;
    }
    setIsListModalOpen(true);
  };

  const openAddTaskModal = (listId: string) => {
    if (!["owner", "admin", "manager", "member"].includes(currentUserRole)) {
      useToastStore.getState().addToast(t('warnings.notAuthorizedTask'), "warning");
      return;
    }
    setTargetListIdForTask(listId);
    setIsTaskModalOpen(true);
  };

  const [inviteModalTab, setInviteModalTab] = useState<"invite" | "members">("invite");
  const handleOpenInviteModal = () => {
    if (!["owner", "admin"].includes(currentUserRole)) {
      useToastStore.getState().addToast(t('warnings.notAdminInvite'), "warning");
      return;
    }
    setInviteModalTab("invite");
    setIsInviteModalOpen(true);
  };
  const handleOpenMembersModal = () => {
    setInviteModalTab("members");
    setIsInviteModalOpen(true);
  };

  const renderSidebarContent = (isMobile: boolean = false) => {
    const collapsed = isMobile ? false : isSidebarCollapsed;

    return (
      <>
        <div className="flex flex-col overflow-y-auto flex-1">
          {/* Header Branding */}
          <div className={`p-4 flex items-center border-b border-zinc-200 dark:border-[#1f1233] bg-zinc-50 dark:bg-black/30 transition-all ${collapsed ? "flex-col gap-3 justify-center items-center px-2 py-3.5" : "justify-between"}`}>
            <div className="flex items-center gap-2 overflow-hidden justify-center">
              {collapsed ? (
                <img
                  src={arabProIcon}
                  alt="Arab Pro"
                  className="h-8 w-8 object-contain shrink-0 drop-shadow-[0_0_10px_rgba(181,126,222,0.6)] transition-all hover:scale-110"
                />
              ) : (
                <img
                  src={arabProLogo}
                  alt="Arab Pro Logo"
                  className="h-9 w-auto max-w-37.5 object-contain shrink-0"
                />
              )}
            </div>
            {isMobile ? (
              <button
                onClick={() => setIsMobileSidebarOpen(false)}
                className="p-1.5 hover:bg-zinc-200 dark:hover:bg-white/5 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white rounded-lg transition-all cursor-pointer shrink-0"
                title={tr("إغلاق", "Close")}
              >
                <X className="h-5 w-5" />
              </button>
            ) : (
              <button
                onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
                className="p-1.5 hover:bg-zinc-200 dark:hover:bg-white/5 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white rounded-lg transition-all cursor-pointer shrink-0"
                title={isSidebarCollapsed ? t('sidebar.expand', { defaultValue: "Expand" }) : t('sidebar.collapse', { defaultValue: "Collapse" })}
              >
                {isSidebarCollapsed ? (
                  <Menu className="h-4.5 w-4.5" />
                ) : (
                  i18n.dir() === "rtl" ? <ChevronRight className="h-4.5 w-4.5" /> : <ChevronLeft className="h-4.5 w-4.5" />
                )}
              </button>
            )}
          </div>

          {/* Workspace Switcher */}
          {!collapsed && (
            <div className="p-3 border-b border-zinc-200 dark:border-[#1f1233] relative">
              <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest block mb-2">
                {t('sidebar.currentWorkspace')}
              </label>
              <WorkspaceDropdown
                workspaces={workspaces}
                activeWorkspace={activeWorkspace}
                user={user}
                onSelect={(ws) => {
                  navigate(`/w/${ws._id}`);
                  if (isMobile) setIsMobileSidebarOpen(false);
                }}
                onOpenCreateModal={() => {
                  setIsWorkspaceModalOpen(true);
                  if (isMobile) setIsMobileSidebarOpen(false);
                }}
                onDeleteWorkspace={handleConfirmDeleteWorkspace}
              />
            </div>
          )}

          {/* Tab Navigation */}
          <div className={`px-2 py-3 border-b border-zinc-200 dark:border-[#1f1233] space-y-1 ${collapsed ? "flex flex-col items-center" : ""}`}>
            {[
              { id: "my-tasks", icon: ListTodo, label: t('sidebar.myTasks', { defaultValue: "My Tasks" }) },
              { id: "dashboard", icon: LayoutDashboard, label: t('sidebar.dashboard', { defaultValue: "Widgets Dashboard" }) },
              { id: "reports", icon: BarChart2, label: t('sidebar.reports', { defaultValue: "Reports & Analytics" }) },
              { id: "clients", icon: Briefcase, label: t('sidebar.clients', { defaultValue: "Client Projects" }) },
              { id: "gantt", icon: Clock, label: t('sidebar.gantt', { defaultValue: "Gantt Chart" }) },
              { id: "calendar", icon: Calendar, label: t('sidebar.calendar', { defaultValue: "Calendar View" }) },
              { id: "community", icon: MessageSquare, label: t('sidebar.community', { defaultValue: "المجتمع والدردشة" }) },
              { id: "team", icon: Users, label: t('sidebar.team', { defaultValue: "Workspace Team" }) },
              { id: "goals", icon: Target, label: t('sidebar.goals', { defaultValue: "Strategic Goals & OKRs" }) },
              ...(["owner", "admin", "manager"].includes(currentUserRole)
                ? [{ id: "nabd", icon: Activity, label: isAr ? "نبض الفريق" : "Team pulse" }]
                : []),
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = (activeTab === tab.id);
              
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    if (isMobile) setIsMobileSidebarOpen(false);
                    if (tab.id === "kanban") {
                      if (spaces.length > 0) {
                        const targetSpaceId = activeSpace?._id || spaces[0]._id;
                        navigate(`/w/${activeWorkspace?._id}/space/${targetSpaceId}`);
                      } else {
                        navigate(`/w/${activeWorkspace?._id}/kanban`);
                      }
                    } else {
                      navigate(`/w/${activeWorkspace?._id}/${tab.id}`);
                    }
                  }}
                  className={`w-full flex items-center rounded-lg transition-all cursor-pointer ${
                    collapsed ? "justify-center p-2.5" : "gap-2.5 py-2 px-3 text-start"
                  } ${
                    isActive
                      ? "bg-[#b57ede]/15 border-s-4 border-[#843ec0] dark:border-[#b57ede] text-[#843ec0] dark:text-white font-bold"
                      : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/5 hover:text-zinc-900 dark:hover:text-white"
                  }`}
                  title={collapsed ? tab.label : undefined}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${isActive ? "text-[#843ec0] dark:text-[#b57ede]" : ""}`} />
                  {!collapsed && <span className="text-sm truncate">{tab.label}</span>}
                </button>
              );
            })}

            {/* Admin Console Sub-navigation for Super Admin */}
            {user?.isSystemAdmin && (
              <div className="pt-2 mt-2 border-t border-zinc-200 dark:border-[#1f1233]/70 space-y-1">
                {!collapsed && (
                  <div className="px-3 py-1 flex items-center justify-between">
                    <span className="text-[10px] font-bold text-[#843ec0] dark:text-[#b57ede] uppercase tracking-wider block">
                      {isAr ? "إدارة المشرف العام" : "Super Admin"}
                    </span>
                  </div>
                )}
                {[
                  { id: "admin-dashboard", icon: Shield, label: t('sidebar.adminDashboard', { defaultValue: "لوحة المشرف العام" }) },
                  { id: "admin-companies", icon: Building, label: t('sidebar.companiesDrilldown', { defaultValue: "فحص وإدارة الشركات" }) },
                  { id: "admin-members", icon: Users, label: t('sidebar.adminMembers', { defaultValue: "الأعضاء" }) },
                  { id: "admin-users", icon: UserCheck, label: t('sidebar.approvals', { defaultValue: "إدارة المستخدمين والصلاحيات" }) },
                  { id: "admin-employee-reports", icon: Users, label: t('sidebar.employeeReports', { defaultValue: "تقارير الموظفين" }) },
                  { id: "admin-deleted", icon: Trash2, label: t('sidebar.deletedItems', { defaultValue: "سلة المحذوفات" }) },
                  { id: "admin-audit", icon: Activity, label: t('sidebar.auditLogs', { defaultValue: "سجل العمليات" }) },
                  { id: "admin-claude", icon: Bot, label: tr("ربط Claude", "Claude connection") },
                ].map((tab) => {
                  const Icon = tab.icon;
                  const sub = tab.id.startsWith("admin-") ? tab.id.substring(6) : null;
                  const isActive = sub 
                    ? (activeTab === "admin" && adminSubTab === sub)
                    : (activeTab === tab.id);

                  return (
                    <button
                      key={tab.id}
                      onClick={() => {
                        if (isMobile) setIsMobileSidebarOpen(false);
                        const targetSub = tab.id.substring(6);
                        navigate(`/admin?sub=${targetSub}`);
                      }}
                      className={`w-full flex items-center rounded-lg transition-all cursor-pointer ${
                        collapsed ? "justify-center p-2.5" : "gap-2.5 py-1.5 px-3 text-start"
                      } ${
                        isActive
                          ? "bg-[#b57ede]/20 border-s-4 border-[#843ec0] dark:border-[#b57ede] text-[#843ec0] dark:text-white font-bold"
                          : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/5 hover:text-zinc-900 dark:hover:text-white"
                      }`}
                      title={collapsed ? tab.label : undefined}
                    >
                      <Icon className={`h-4 w-4 shrink-0 ${isActive ? "text-[#843ec0] dark:text-[#b57ede]" : ""}`} />
                      {!collapsed && <span className="text-xs truncate">{tab.label}</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Spaces Navigation */}
          {activeWorkspace && (
            <div className="p-3 flex flex-col">
              <div className={`flex items-center justify-between mb-3 ${collapsed ? "justify-center" : ""}`}>
                {!collapsed && (
                  <span className="text-xs font-semibold text-zinc-500 uppercase tracking-wider block">
                    {t('sidebar.spaces')} ({spaces.length})
                  </span>
                )}
                <button
                  onClick={() => {
                    handleOpenSpaceModal();
                    if (isMobile) setIsMobileSidebarOpen(false);
                  }}
                  className="text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 p-0.5 hover:bg-zinc-100 dark:hover:bg-white/5 rounded-md transition-all cursor-pointer"
                  title={t('sidebar.createSpace', { defaultValue: "Create Space" })}
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>

              <nav className={`space-y-1 ${collapsed ? "flex flex-col items-center" : ""}`}>
                {isLoadingSpaces ? (
                  <div className="flex justify-center p-4">
                    <Loader2 className="h-5 w-5 animate-spin text-zinc-500" />
                  </div>
                ) : spaces.length === 0 ? (
                  !collapsed && <p className="text-[11px] text-zinc-500 text-center py-4">{t('sidebar.noActiveSpaces')}</p>
                ) : (
                  spaces.map((sp) => {
                    const isActive = activeSpace?._id === sp._id && activeTab === "kanban";
                    const isLocked = sp.isLocked === true;
                    return (
                      <div
                        key={sp._id}
                        className={`group/space relative flex items-center justify-between rounded-lg transition-all ${
                          collapsed ? "justify-center p-2.5" : "py-1.5 px-2.5"
                        } ${
                          isActive
                            ? "bg-[#b57ede]/15 text-[#843ec0] dark:text-[#b57ede] font-bold border-s-4 border-[#843ec0] dark:border-[#b57ede]"
                            : isLocked
                            ? "text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/5 hover:text-zinc-800 dark:hover:text-zinc-200"
                            : "text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/5 hover:text-zinc-900 dark:hover:text-zinc-200"
                        }`}
                      >
                        {!collapsed && renamingSpace?.id === sp._id && renamingSpace?.source === "sidebar" ? (
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <div className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: sp.color || "#b57ede" }} />
                            <InlineRenameInput
                              initialValue={sp.name}
                              onSave={(name) => renameSpaceMutation.mutateAsync({ spaceId: sp._id, name }).catch(() => undefined)}
                              onCancel={() => setRenamingSpace(null)}
                              className="flex-1"
                              inputClassName="text-sm"
                              saveLabel={isAr ? "حفظ" : "Save"}
                              cancelLabel={isAr ? "إلغاء" : "Cancel"}
                            />
                          </div>
                        ) : (
                        <button
                          type="button"
                          onClick={() => {
                            navigate(`/w/${activeWorkspace?._id}/space/${sp._id}`);
                            if (isMobile) setIsMobileSidebarOpen(false);
                          }}
                          onDoubleClick={() => !collapsed && canManageSpaces && setRenamingSpace({ id: sp._id, source: "sidebar" })}
                          className="flex items-center gap-2.5 min-w-0 flex-1 text-start cursor-pointer"
                          title={collapsed ? (isLocked ? `${sp.name} (${isAr ? "مقفل" : "Locked"})` : sp.name) : undefined}
                        >
                          <div
                            className="h-2.5 w-2.5 rounded-full shrink-0 shadow-xs"
                            style={{ backgroundColor: sp.color || "#b57ede" }}
                          />
                          {!collapsed && <span className="text-sm truncate flex-1">{sp.name}</span>}
                          {!collapsed && isLocked && (
                            <Lock className="h-3.5 w-3.5 text-amber-500/80 dark:text-amber-400/80 shrink-0 ms-1" />
                          )}
                        </button>
                        )}

                        {!collapsed && canManageSpaces && renamingSpace?.id !== sp._id && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setRenamingSpace({ id: sp._id, source: "sidebar" });
                            }}
                            title={isAr ? `تغيير اسم "${sp.name}"` : `Rename "${sp.name}"`}
                            className="opacity-0 group-hover/space:opacity-100 focus:opacity-100 p-1 text-zinc-400 hover:text-[#843ec0] dark:hover:text-[#b57ede] hover:bg-[#b57ede]/10 rounded-md transition-all cursor-pointer shrink-0 ms-1"
                          >
                            <PenLine className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {!collapsed && canManageSpaces && renamingSpace?.id !== sp._id && (
                          <button
                            type="button"
                            onClick={(e) => handleConfirmDeleteSpace(sp._id, sp.name, e)}
                            title={isAr ? `حذف مساحة "${sp.name}"` : `Delete space "${sp.name}"`}
                            className="opacity-0 group-hover/space:opacity-100 p-1 text-zinc-400 hover:text-red-500 hover:bg-red-500/10 dark:hover:bg-red-500/15 rounded-md transition-all cursor-pointer shrink-0 ms-1"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </nav>
            </div>
          )}
        </div>

        {/* Footer Profile */}
        <div className="flex flex-col shrink-0">
          {/* Powered by logo footer */}
          {!collapsed && (
            <div className="px-4 py-2.5 border-t border-zinc-200 dark:border-[#1f1233] flex flex-col gap-1 items-center justify-center bg-zinc-50 dark:bg-black/40">
              <span className="text-[8px] font-mono tracking-widest text-[#843ec0] dark:text-[#b57ede]/70 uppercase font-semibold">{tr("عرب برو", "ARAB PRO ENTERPRISE")}</span>
            </div>
          )}

          {/* Profile bar */}
          <div className={`p-3 border-t border-zinc-200 dark:border-[#1f1233] bg-zinc-50 dark:bg-zinc-950 flex items-center justify-between ${collapsed ? "flex-col gap-3 justify-center" : ""}`}>
            <button
              type="button"
              onClick={() => {
                if (user?.id) openProfile(user.id);
                if (isMobile) setIsMobileSidebarOpen(false);
              }}
              disabled={!activeWorkspace?._id && !workspaceId}
              className="flex items-center gap-2.5 overflow-hidden cursor-pointer hover:bg-zinc-200/60 dark:hover:bg-white/5 p-1 rounded-lg transition-all min-w-0 text-start disabled:cursor-default"
              title={isAr ? "ملفي الشخصي وإعدادات الحساب" : "My profile & account settings"}
            >
              <UserAvatar name={user?.fullName} url={user?.avatarUrl} seed={user?.id} size="sm" />
              {!collapsed && (
                <div className="text-start overflow-hidden">
                  <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-200 truncate">{user?.fullName}</p>
                  <p className="text-[11px] text-zinc-500 truncate">{user?.jobTitle || user?.email}</p>
                </div>
              )}
            </button>
            <button
              onClick={() => logout()}
              title={t('sidebar.logOut')}
              className="text-zinc-500 hover:text-red-500 hover:bg-zinc-200/60 dark:hover:bg-white/5 p-1.5 rounded-lg transition-all cursor-pointer shrink-0"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </>
    );
  };

  return (
    <div className="flex h-screen w-screen bg-[#f8fafc] dark:bg-brand-black font-sans text-zinc-900 dark:text-white overflow-hidden transition-theme selection:bg-[#b57ede]/35 selection:text-white">
      {/* 1. DESKTOP SIDEBAR */}
      <aside className={`hidden md:flex bg-white dark:bg-zinc-950 text-zinc-800 dark:text-zinc-100 flex-col justify-between border-e border-zinc-200 dark:border-[#1a1029] shrink-0 transition-all duration-300 no-print ${isSidebarCollapsed ? "w-16" : "w-64"}`}>
        {renderSidebarContent(false)}
      </aside>

      {/* 2. MOBILE DRAWER SIDEBAR */}
      <AnimatePresence>
        {isMobileSidebarOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMobileSidebarOpen(false)}
              className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 md:hidden"
            />
            <motion.aside
              initial={{ x: isAr ? "100%" : "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: isAr ? "100%" : "-100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 260 }}
              className="fixed top-0 bottom-0 inset-s-0 w-72 max-w-[85vw] bg-white dark:bg-zinc-950 text-zinc-800 dark:text-zinc-100 flex flex-col justify-between border-e border-zinc-200 dark:border-[#1a1029] z-50 md:hidden shadow-2xl"
            >
              {renderSidebarContent(true)}
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* 2. MAIN BOARD WORKSPACE */}
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden bg-[#f8fafc] dark:bg-brand-black">
        {isAdminPath || activeTab === "admin" ? (
          <div className="flex-1 flex flex-col overflow-hidden animate-fade-in text-start">
            {/* Header Toolbar */}
            <header className="h-16 border-b border-zinc-200 dark:border-[#1f1233] bg-white/90 dark:bg-brand-surface/85 backdrop-blur-md px-3 sm:px-4 py-3 flex items-center justify-between shrink-0 transition-theme relative z-20 no-print gap-2 text-zinc-900 dark:text-white">
              <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                <button
                  onClick={() => setIsMobileSidebarOpen(true)}
                  className="md:hidden p-1.5 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/5 rounded-lg transition-colors cursor-pointer shrink-0"
                  title={tr("فتح القائمة", "Open navigation menu")}
                >
                  <Menu className="h-5 w-5" />
                </button>
                <Shield className="h-5 w-5 text-[#843ec0] dark:text-[#b57ede] shrink-0" />
                <h1 className="text-sm sm:text-lg md:text-xl font-bold tracking-tight truncate text-zinc-900 dark:text-white">
                  {adminSubTab === "dashboard" ? t('adminHeader.titleDashboard', { defaultValue: "Admin Analytics Overview" }) :
                   adminSubTab === "companies" ? t('adminHeader.titleCompanies', { defaultValue: "Workspace & Company Inspector" }) :
                   adminSubTab === "users" ? t('adminHeader.titleUsers', { defaultValue: "User Access Verification" }) :
                   adminSubTab === "employee-reports" ? t('adminHeader.titleEmployeeReports', { defaultValue: "Employee Activity Reports" }) :
                   adminSubTab === "deleted" ? t('adminHeader.titleDeleted', { defaultValue: "Soft-Deleted Task Recovery" }) :
                   adminSubTab === "members" ? t('adminHeader.titleMembers', { defaultValue: "Members" }) :
                   adminSubTab === "claude" ? tr("ربط Claude", "Claude connection") :
                   t('adminHeader.titleAudit', { defaultValue: "Immutable System Audit Logs" })}
                </h1>
                <span className="hidden lg:inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-0.5 bg-brand-darkgreen border border-[#064237] rounded-md text-[#c6ff00] select-none shrink-0">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#c6ff00]" />
                  {t('adminHeader.platformAdminBadge', { defaultValue: "Arab Pro Platform Admin" })}
                </span>
              </div>

              {/* Actions on the right side of header for Admin */}
              <div className="flex items-center gap-2 sm:gap-4 shrink-0">
                {/* Switch to Workspace Board button */}
                <button
                  onClick={() => {
                    if (activeWorkspace?._id) {
                      navigate(`/w/${activeWorkspace._id}`);
                    } else if (workspaces.length > 0) {
                      navigate(`/w/${workspaces[0]._id}`);
                    } else {
                      navigate("/");
                    }
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#b57ede]/15 hover:bg-[#b57ede]/25 text-[#843ec0] dark:text-[#b57ede] border border-[#b57ede]/30 text-xs font-bold transition-all cursor-pointer"
                  title={isAr ? "الانتقال للوحة مهام الشركات" : "Switch to Workspace Board"}
                >
                  <Layers className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{isAr ? "لوحة مهام الشركات" : "Workspace Board"}</span>
                </button>

                {/* Language Switcher */}
                <div dir="ltr" className="flex items-center bg-zinc-100 dark:bg-black/60 p-0.5 rounded-lg border border-zinc-200 dark:border-[#261540] relative h-8 shrink-0 select-none">
                  <motion.div
                    className="absolute top-0.5 bottom-0.5 bg-[#b57ede] rounded-md shadow-xs"
                    initial={false}
                    animate={{
                      left: i18n.language === 'en' ? '2px' : '34px',
                      width: '32px'
                    }}
                    transition={{ type: "spring", stiffness: 400, damping: 30 }}
                  />
                  
                  <button
                    onClick={() => i18n.changeLanguage('en')}
                    className={`relative z-10 w-8 h-full text-center text-[10px] font-black transition-colors cursor-pointer ${
                      i18n.language === 'en'
                        ? 'text-black'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                    }`}
                  >
                    EN
                  </button>
                  
                  <button
                    onClick={() => i18n.changeLanguage('ar')}
                    className={`relative z-10 w-8 h-full text-center text-[10px] font-black transition-colors cursor-pointer ${
                      i18n.language === 'ar'
                        ? 'text-black'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                    }`}
                  >
                    AR
                  </button>
                </div>

                {/* Theme Switcher */}
                <button
                  onClick={toggleTheme}
                  title={t('header.toggleTheme')}
                  className="p-2 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/5 rounded-lg transition-all cursor-pointer"
                >
                  {theme === "light" ? <Moon className="h-4 w-4 text-purple-600" /> : <Sun className="h-4 w-4 text-[#b57ede]" />}
                </button>
              </div>
            </header>
            
            <div className="flex-1 overflow-y-auto overflow-x-hidden min-h-0 min-w-0 max-w-full bg-[#f8fafc] dark:bg-brand-black">
              <Suspense fallback={
                <div className="flex-1 flex items-center justify-center p-8 bg-zinc-50 dark:bg-black/40">
                  <Loader2 className="h-8 w-8 animate-spin text-[#843ec0] dark:text-[#b57ede]" />
                </div>
              }>
                <AdminPanel activeSubTab={adminSubTab as any} />
              </Suspense>
            </div>
          </div>
        ) : workspaces.length === 0 && !isLoadingWorkspaces ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center max-w-md mx-auto animate-fade-in bg-[#f8fafc] dark:bg-brand-black">
            <Briefcase className="h-16 w-16 text-[#843ec0] dark:text-[#b57ede] mb-6" />
            <h1 className="text-3xl font-extrabold mb-3 text-zinc-900 dark:text-white">{t('welcome.title')}</h1>
            <p className="text-zinc-600 dark:text-zinc-400 mb-8 leading-relaxed">
              {t('welcome.subtitle')}
            </p>
            <button
              onClick={() => setIsWorkspaceModalOpen(true)}
              className="px-6 py-3 rounded-xl bg-[#b57ede] hover:bg-[#a668d2] font-black text-black shadow-[0_0_20px_rgba(181,126,222,0.4)] transition-all cursor-pointer"
            >
              {t('welcome.btnCreateWs')}
            </button>
          </div>
        ) : !activeSpace && activeTab === "kanban" ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center max-w-md mx-auto bg-[#f8fafc] dark:bg-brand-black">
            <Layers className="h-16 w-16 text-[#843ec0] dark:text-[#b57ede] mb-6 animate-pulse" />
            <h1 className="text-2xl font-bold mb-3 text-zinc-900 dark:text-white">{t('noSpaces.title')}</h1>
            <p className="text-zinc-600 dark:text-zinc-400 mb-8 leading-relaxed">
              {t('noSpaces.subtitle', { workspaceName: activeWorkspace?.name })}
            </p>
            <button
              onClick={handleOpenSpaceModal}
              className="px-6 py-3 rounded-xl bg-[#b57ede] hover:bg-[#a668d2] font-black text-black shadow-[0_0_20px_rgba(181,126,222,0.4)] transition-all cursor-pointer"
            >
              {t('noSpaces.btnCreateSpace')}
            </button>
          </div>
        ) : (
          <div className="flex-1 flex flex-col overflow-hidden bg-[#f8fafc] dark:bg-brand-black">
            {/* Header Toolbar */}
            <header className="h-16 border-b border-zinc-200 dark:border-[#1f1233] bg-white/90 dark:bg-brand-surface/85 backdrop-blur-md px-3 sm:px-4 py-3 flex items-center justify-between shrink-0 transition-theme relative z-20 gap-2 text-zinc-900 dark:text-white">
              <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                <button
                  onClick={() => setIsMobileSidebarOpen(true)}
                  className="md:hidden p-1.5 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/5 rounded-lg transition-colors cursor-pointer shrink-0"
                  title={tr("فتح القائمة", "Open navigation menu")}
                >
                  <Menu className="h-5 w-5" />
                </button>
                {activeTab === "my-tasks" ? (
                  <>
                    <ListTodo className="h-5 w-5 text-[#843ec0] dark:text-[#b57ede] shrink-0" />
                    <h1 className="text-sm sm:text-lg md:text-xl font-bold tracking-tight truncate text-zinc-900 dark:text-white">{t('sidebar.myTasks', { defaultValue: "My Tasks" })}</h1>
                  </>
                ) : activeTab === "profile" ? (
                  <>
                    <UserRound className="h-5 w-5 text-[#843ec0] dark:text-[#b57ede] shrink-0" />
                    <h1 className="text-sm sm:text-lg md:text-xl font-bold tracking-tight truncate text-zinc-900 dark:text-white">{isAr ? "الملف الشخصي" : "Profile"}</h1>
                  </>
                ) : activeTab === "clients" ? (
                  <>
                    <Briefcase className="h-5 w-5 text-[#843ec0] dark:text-[#b57ede] shrink-0" />
                    <h1 className="text-sm sm:text-lg md:text-xl font-bold tracking-tight truncate text-zinc-900 dark:text-white">{t('sidebar.clients', { defaultValue: "Client Projects" })}</h1>
                  </>
                ) : activeTab === "team" ? (
                  <>
                    <Users className="h-5 w-5 text-[#843ec0] dark:text-[#b57ede] shrink-0" />
                    <h1 className="text-sm sm:text-lg md:text-xl font-bold tracking-tight truncate text-zinc-900 dark:text-white">{t('sidebar.team', { defaultValue: "Workspace Team" })}</h1>
                  </>
                ) : activeTab === "community" ? (
                  <>
                    <MessageSquare className="h-5 w-5 text-[#843ec0] dark:text-[#b57ede] shrink-0" />
                    <h1 className="text-sm sm:text-lg md:text-xl font-bold tracking-tight truncate text-zinc-900 dark:text-white">{t('sidebar.community', { defaultValue: "المجتمع والدردشة" })}</h1>
                  </>
                ) : activeTab === "dashboard" ? (
                  <>
                    <LayoutDashboard className="h-5 w-5 text-[#843ec0] dark:text-[#b57ede] shrink-0" />
                    <h1 className="text-sm sm:text-lg md:text-xl font-bold tracking-tight truncate text-zinc-900 dark:text-white">{t('sidebar.dashboard', { defaultValue: "Widgets Dashboard" })}</h1>
                  </>
                ) : activeTab === "reports" ? (
                  <>
                    <BarChart2 className="h-5 w-5 text-[#843ec0] dark:text-[#b57ede] shrink-0" />
                    <h1 className="text-sm sm:text-lg md:text-xl font-bold tracking-tight truncate text-zinc-900 dark:text-white">{t('sidebar.reports', { defaultValue: "Reports & Analytics" })}</h1>
                  </>
                ) : activeTab === "gantt" ? (
                  <>
                    <Clock className="h-5 w-5 text-[#843ec0] dark:text-[#b57ede] shrink-0" />
                    <h1 className="text-sm sm:text-lg md:text-xl font-bold tracking-tight truncate text-zinc-900 dark:text-white">{t('sidebar.gantt', { defaultValue: "Gantt Chart" })}</h1>
                  </>
                ) : activeTab === "calendar" ? (
                  <>
                    <Calendar className="h-5 w-5 text-[#843ec0] dark:text-[#b57ede] shrink-0" />
                    <h1 className="text-sm sm:text-lg md:text-xl font-bold tracking-tight truncate text-zinc-900 dark:text-white">{t('sidebar.calendar', { defaultValue: "Calendar View" })}</h1>
                  </>
                ) : activeTab === "nabd" ? (
                  <>
                    <Activity className="h-5 w-5 text-[#843ec0] dark:text-[#b57ede] shrink-0" />
                    <h1 className="text-sm sm:text-lg md:text-xl font-bold tracking-tight truncate text-zinc-900 dark:text-white">{isAr ? "نبض الفريق" : "Team pulse"}</h1>
                  </>
                ) : activeTab === "goals" ? (
                  <>
                    <Target className="h-5 w-5 text-[#843ec0] dark:text-[#b57ede] shrink-0" />
                    <h1 className="text-sm sm:text-lg md:text-xl font-bold tracking-tight truncate text-zinc-900 dark:text-white">{t('sidebar.goals', { defaultValue: "Strategic Goals & OKRs" })}</h1>
                  </>
                ) : (
                  <>
                    <div
                      className="h-3 w-3 rounded-full shrink-0 shadow-xs"
                      style={{ backgroundColor: activeSpace?.color || "#b57ede" }}
                    />
                    {activeSpace && renamingSpace?.id === activeSpace._id && renamingSpace?.source === "header" ? (
                      <InlineRenameInput
                        initialValue={activeSpace.name}
                        onSave={(name) => renameSpaceMutation.mutateAsync({ spaceId: activeSpace._id, name }).catch(() => undefined)}
                        onCancel={() => setRenamingSpace(null)}
                        className="w-56 sm:w-72"
                        inputClassName="text-base font-bold"
                        saveLabel={isAr ? "حفظ" : "Save"}
                        cancelLabel={isAr ? "إلغاء" : "Cancel"}
                      />
                    ) : (
                      <h1
                        className={`text-sm sm:text-lg md:text-xl font-bold tracking-tight truncate text-zinc-900 dark:text-white ${activeSpace && canManageSpaces ? "cursor-text" : ""}`}
                        onDoubleClick={() => activeSpace && canManageSpaces && setRenamingSpace({ id: activeSpace._id, source: "header" })}
                        title={activeSpace && canManageSpaces ? (isAr ? "دبل كليك لتغيير الاسم" : "Double-click to rename") : undefined}
                      >
                        {activeSpace?.name || activeWorkspace?.name}
                      </h1>
                    )}
                    {activeSpace?.isLocked && (
                      <span className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 text-xs font-bold shrink-0">
                        <Lock className="h-3 w-3" />
                        <span>{isAr ? "قسم مقيد" : "Locked"}</span>
                      </span>
                    )}
                    {activeSpace && canManageSpaces && renamingSpace?.source !== "header" && (
                      <button
                        type="button"
                        onClick={() => setRenamingSpace({ id: activeSpace._id, source: "header" })}
                        title={isAr ? `تغيير اسم "${activeSpace.name}"` : `Rename "${activeSpace.name}"`}
                        className="p-1.5 text-zinc-400 hover:text-[#843ec0] dark:hover:text-[#b57ede] hover:bg-[#b57ede]/10 rounded-lg transition-all cursor-pointer shrink-0 ms-1"
                      >
                        <PenLine className="h-4 w-4" />
                      </button>
                    )}
                    {activeSpace && canManageSpaces && (
                      <button
                        type="button"
                        onClick={(e) => handleConfirmDeleteSpace(activeSpace._id, activeSpace.name, e)}
                        title={isAr ? `حذف مساحة "${activeSpace.name}"` : `Delete space "${activeSpace.name}"`}
                        className="p-1.5 text-zinc-400 hover:text-red-500 hover:bg-red-500/10 dark:hover:bg-red-500/15 rounded-lg transition-all cursor-pointer shrink-0 ms-1"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </>
                )}
              </div>

              {/* Invite Members / Actions */}
              <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
                {/* Language Switcher */}
                <div dir="ltr" className="flex items-center bg-zinc-100 dark:bg-black/60 p-0.5 rounded-lg border border-zinc-200 dark:border-[#261540] relative h-8 shrink-0 select-none">
                  <motion.div
                    className="absolute top-0.5 bottom-0.5 bg-[#b57ede] rounded-md shadow-xs"
                    initial={false}
                    animate={{
                      left: i18n.language === 'en' ? '2px' : '34px',
                      width: '32px'
                    }}
                    transition={{ type: "spring", stiffness: 400, damping: 30 }}
                  />
                  
                  <button
                    onClick={() => i18n.changeLanguage('en')}
                    className={`relative z-10 w-8 h-full text-center text-[10px] font-black transition-colors cursor-pointer ${
                      i18n.language === 'en'
                        ? 'text-black'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                    }`}
                  >
                    EN
                  </button>
                  
                  <button
                    onClick={() => i18n.changeLanguage('ar')}
                    className={`relative z-10 w-8 h-full text-center text-[10px] font-black transition-colors cursor-pointer ${
                      i18n.language === 'ar'
                        ? 'text-black'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                    }`}
                  >
                    AR
                  </button>
                </div>

                {activeWorkspace?._id && <ShiftWidget workspaceId={activeWorkspace._id} />}

                {/* Notification Bell Dropdown */}
                <div className="relative">
                  <button
                    onClick={() => setIsNotificationsOpen(!isNotificationsOpen)}
                    className="p-1.5 sm:p-2 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/5 rounded-lg transition-all relative cursor-pointer"
                  >
                    <Bell className="h-4 w-4" />
                    {unreadCount > 0 && (
                      <span className="absolute top-1.5 inset-e-1.5 h-2 w-2 rounded-full bg-[#c6ff00] animate-pulse" />
                    )}
                  </button>

                  {isNotificationsOpen && (
                    <div className="absolute inset-e-0 mt-2 w-72 sm:w-80 max-w-[calc(100vw-32px)] bg-white dark:bg-brand-surface border border-zinc-200 dark:border-[#261540] rounded-2xl shadow-2xl overflow-hidden z-50 transition-theme max-h-96 flex flex-col">
                      <div className="p-3 border-b border-zinc-200 dark:border-[#1f1233] flex items-center justify-between shrink-0 bg-zinc-50 dark:bg-black/50 gap-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => setIsNotificationsOpen(false)}
                            className="text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white transition-colors p-0.5 rounded-md hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer"
                            title={tr("إغلاق", "Close")}
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                          <span className="text-xs font-bold text-zinc-900 dark:text-white">
                            {t('notifications.title', { defaultValue: "Notifications" })} ({unreadCount})
                          </span>
                        </div>
                        {unreadCount > 0 && (
                          <button
                            onClick={() => markAllReadMutation.mutate()}
                            className="text-[10px] font-bold text-[#843ec0] dark:text-[#b57ede] hover:underline cursor-pointer whitespace-nowrap"
                          >
                            {t('notifications.markAllRead', { defaultValue: "Mark all as read" })}
                          </button>
                        )}
                      </div>

                      <div className="flex-1 overflow-y-auto divide-y divide-zinc-100 dark:divide-[#1f1233] max-h-80">
                        {notifications.length === 0 ? (
                          <div className="p-8 text-center text-xs text-zinc-500">
                            {t('notifications.empty', { defaultValue: "No notifications yet" })}
                          </div>
                        ) : (
                          notifications.map((n: any) => (
                            <div
                              key={n._id}
                              onClick={async () => {
                                if (!n.isRead) {
                                  markReadMutation.mutate(n._id);
                                }
                                setIsNotificationsOpen(false);
                                if (n.type === "access_granted" && n.entityType === "task" && n.entityId) {
                                  // Access is new: the link page refreshes the company list before opening the task
                                  navigate(`/t/${n.entityId}`);
                                } else if (n.entityType === "task" && n.entityId) {
                                  // The ?task= deep link resolves the task's own space so its columns load correctly
                                  navigate(`${location.pathname}?task=${n.entityId}`);
                                } else if (n.type === "access_request") {
                                  if (user?.isSystemAdmin) navigate("/admin?sub=members");
                                  else if (activeWorkspace?._id) navigate(`/w/${activeWorkspace._id}/team`);
                                } else if (n.type === "space_access_request") {
                                  if (activeWorkspace?._id) {
                                    navigate(`/w/${activeWorkspace._id}/team`);
                                  }
                                }
                              }}
                              className={`p-3 text-start hover:bg-white/5 cursor-pointer transition-all ${
                                !n.isRead ? "bg-[#b57ede]/10" : ""
                              }`}
                            >
                              <div className="flex items-start gap-2.5">
                                <div className="mt-0.5 shrink-0">
                                  {n.type === "task_assigned" && <Users className="h-4.5 w-4.5 text-[#b57ede]" />}
                                  {n.type === "task_updated" && <Layers className="h-4.5 w-4.5 text-[#c6ff00]" />}
                                  {n.type === "comment_mentioned" && <MessageSquare className="h-4.5 w-4.5 text-[#b57ede]" />}
                                  {n.type === "workspace_invite" && <UserPlus className="h-4.5 w-4.5 text-[#c6ff00]" />}
                                  {n.type === "space_access_request" && <ShieldAlert className="h-4.5 w-4.5 text-amber-400" />}
                                  {n.type === "access_request" && <KeyRound className="h-4.5 w-4.5 text-amber-400" />}
                                  {n.type === "access_granted" && <ShieldCheck className="h-4.5 w-4.5 text-emerald-400" />}
                                  {n.type === "access_rejected" && <ShieldX className="h-4.5 w-4.5 text-red-400" />}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="text-xs font-bold text-white">
                                    {n.title}
                                  </p>
                                  <p className="text-[11px] text-zinc-400 mt-0.5 wrap-break-word">
                                    {n.message}
                                  </p>
                                  {n.type === "access_request" && n.entityId && pendingAccessRequestIds.has(n.entityId) && (
                                    <div className="flex items-center gap-1.5 mt-2" onClick={(e) => e.stopPropagation()}>
                                      <button
                                        type="button"
                                        disabled={accessRequestActions.approve.isPending || accessRequestActions.reject.isPending}
                                        onClick={() => {
                                          accessRequestActions.approve.mutate({ id: n.entityId });
                                          if (!n.isRead) markReadMutation.mutate(n._id);
                                        }}
                                        className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-60"
                                      >
                                        {isAr ? "موافقة" : "Approve"}
                                      </button>
                                      <button
                                        type="button"
                                        disabled={accessRequestActions.approve.isPending || accessRequestActions.reject.isPending}
                                        onClick={() => {
                                          accessRequestActions.reject.mutate(n.entityId);
                                          if (!n.isRead) markReadMutation.mutate(n._id);
                                        }}
                                        className="px-2.5 py-1 rounded-md border border-red-500/40 text-red-400 hover:bg-red-500/10 text-[11px] font-bold cursor-pointer disabled:opacity-60"
                                      >
                                        {isAr ? "رفض" : "Reject"}
                                      </button>
                                    </div>
                                  )}
                                  <span className="text-[9px] text-zinc-500 block mt-1">
                                    {new Date(n.createdAt).toLocaleTimeString(i18n.language, {
                                      hour: "2-digit",
                                      minute: "2-digit",
                                    })}
                                  </span>
                                </div>
                                {!n.isRead && (
                                  <span className="h-1.5 w-1.5 rounded-full bg-[#c6ff00] mt-1.5 shrink-0" />
                                )}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <button
                  onClick={toggleTheme}
                  title={t('header.toggleTheme')}
                  className="p-1.5 sm:p-2 text-zinc-400 hover:text-white hover:bg-white/5 rounded-lg transition-all cursor-pointer"
                >
                  {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4 text-[#b57ede]" />}
                </button>

                {/* Super Admin Console Button */}
                {user?.isSystemAdmin && (
                  <button
                    onClick={() => navigate("/admin")}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#b57ede]/15 hover:bg-[#b57ede]/25 text-[#843ec0] dark:text-[#b57ede] border border-[#b57ede]/30 text-xs font-bold transition-all cursor-pointer shrink-0"
                    title={isAr ? "الدخول للوحة المشرف العام" : "Go to Super Admin Console"}
                  >
                    <Shield className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{isAr ? "لوحة المشرف العام" : "Admin Console"}</span>
                  </button>
                )}

                {/* Show workspace members & actions if in a workspace */}
                {activeWorkspace && (
                  <>
                    {/* Scratchpad Trigger Button */}
                    <button
                      onClick={() => setIsScratchpadOpen(true)}
                      title={t('scratchpad.scratchpadTitle')}
                      className="p-1.5 sm:p-2 text-zinc-400 hover:text-white hover:bg-white/5 rounded-lg transition-all cursor-pointer"
                    >
                      <Edit3 className="h-4 w-4 text-[#b57ede]" />
                    </button>

                    <div className="hidden sm:flex items-center gap-2">
                      <AvatarStack
                        users={members.map((m: any) => ({ _id: m.userId?._id, fullName: m.userId?.fullName, avatarUrl: m.userId?.avatarUrl }))}
                        max={4}
                        size="sm"
                        onClickUser={(uid) => openProfile(uid)}
                      />
                      <button
                        onClick={handleOpenMembersModal}
                        title={isAr ? "عرض كل أعضاء الفريق" : "View all team members"}
                        className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white px-1.5 py-1 rounded-md hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {isAr ? `${members.length} أعضاء` : `${members.length} members`}
                      </button>
                      {["owner", "admin"].includes(currentUserRole) && (
                        <button
                          onClick={handleOpenInviteModal}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#b57ede] hover:bg-[#c89bea] text-black text-xs font-bold transition-colors cursor-pointer"
                        >
                          <UserPlus className="h-3.5 w-3.5" />
                          {isAr ? "دعوة" : "Invite"}
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            </header>

            {/* Main view body: Board Columns, Team, Dashboard or Reports */}
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.2, ease: "easeOut" }}
                className="flex-1 flex flex-col overflow-hidden"
              >
                {activeTab === "my-tasks" && activeWorkspace ? (
                  <MyTasksPage
                    userId={user?.id || ""}
                    userName={user?.fullName}
                    workspaceName={activeWorkspace.name}
                    tasks={workspaceTasks}
                    spaces={spaces}
                    notifications={notifications}
                    isLoading={isLoadingWorkspaceTasks}
                    onOpenSpace={(sid) => navigate(`/w/${activeWorkspace._id}/space/${sid}`)}
                  />
                ) : activeTab === "profile" && profileUserId && activeWorkspace ? (
                  <ProfilePage
                    workspaceId={activeWorkspace._id}
                    userId={profileUserId}
                    currentUserRole={currentUserRole}
                    onOpenTask={(tk) => navigate(`/w/${activeWorkspace._id}/space/${tk.spaceId}?task=${tk._id}`)}
                    onBack={() => navigate(-1)}
                  />
                ) : activeTab === "team" ? (
              <div className="flex-1 flex flex-col md:flex-row overflow-hidden bg-zinc-50/50 dark:bg-zinc-950/20 transition-theme">
                
                {/* Left Panel: Members list */}
                <div className="w-full md:w-88 border-e border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/40 p-4 flex flex-col min-h-0 shrink-0 transition-theme">
                  <div className="flex items-center justify-between mb-3 shrink-0">
                    <h2 className="text-base font-bold flex items-center gap-2">
                      <Users className="h-4 w-4 text-purple-500" />
                      <span>{t('workspaceMembersModal.membersTab')}</span>
                      <span className="text-xs font-semibold px-2 py-0.5 bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 rounded-md select-none">
                        {members.length}
                      </span>
                    </h2>

                    {["owner", "admin"].includes(currentUserRole) && (
                      <button
                        onClick={handleOpenInviteModal}
                        className="px-2.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold flex items-center gap-1.5 transition-all shadow-xs cursor-pointer shadow-purple-500/20"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        <span>{t('workspaceMembersModal.inviteBtn', { defaultValue: "Invite" })}</span>
                      </button>
                    )}
                  </div>

                  {/* Shared task links: people asking to get into this company / its departments */}
                  {["owner", "admin"].includes(currentUserRole) && activeWorkspace?._id && (
                    <AccessRequestsPanel isAr={isAr} workspaceId={activeWorkspace._id} compact className="mb-3 shrink-0 max-h-80 overflow-y-auto" />
                  )}

                  {/* Search Bar */}
                  <div className="relative mb-3 shrink-0">
                    <Search className="absolute inset-s-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-400" />
                    <input
                      type="text"
                      placeholder={t('workspaceMembersModal.searchMembers', { defaultValue: "Search members..." })}
                      value={memberSearchQuery}
                      onChange={(e) => setMemberSearchQuery(e.target.value)}
                      className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/40 py-2 ps-8 pe-3 text-xs focus:outline-hidden focus:ring-1 focus:ring-purple-500 text-zinc-800 dark:text-zinc-200 placeholder-zinc-400"
                    />
                    {memberSearchQuery && (
                      <button
                        onClick={() => setMemberSearchQuery("")}
                        className="absolute inset-e-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                    {filteredMembers.length === 0 ? (
                      <div className="text-center py-10 text-xs text-zinc-400">
                        {t('workspaceMembersModal.noMembersFound', { defaultValue: "No members found" })}
                      </div>
                    ) : (
                      filteredMembers.map((m: any) => {
                        const isSelected = selectedTeamMember?._id === m._id;
                        const memberTasks = workspaceTasks.filter((task: any) => 
                          task.assignees?.some((assignee: any) => assignee._id === m.userId?._id || assignee === m.userId?._id)
                        );

                        return (
                          <button
                            key={m._id}
                            onClick={() => setSelectedTeamMember(m)}
                            className={`w-full flex items-center justify-between p-3 rounded-xl border text-start transition-all cursor-pointer ${
                              isSelected
                                ? "border-purple-500 bg-purple-500/10 shadow-xs ring-1 ring-purple-500/50"
                                : "border-zinc-150 dark:border-zinc-800 bg-zinc-50/30 dark:bg-zinc-900/10 hover:bg-zinc-100/50 dark:hover:bg-zinc-800/40"
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <UserAvatar name={m.userId?.fullName} url={m.userId?.avatarUrl} seed={m.userId?._id} size="md" />
                              <div className="min-w-0">
                                <p className="text-sm font-bold truncate text-zinc-800 dark:text-zinc-200">
                                  {m.userId?.fullName}
                                </p>
                                <p className={`text-xs truncate ${m.userId?.jobTitle ? "text-zinc-600 dark:text-zinc-300" : "text-zinc-400 italic"}`}>
                                  {m.userId?.jobTitle || (isAr ? "بدون مسمى وظيفي" : "No position set")}
                                </p>
                                <div className="flex items-center gap-1.5 mt-1">
                                  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded capitalize ${
                                    m.role === 'owner'
                                      ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400'
                                      : m.role === 'admin'
                                      ? 'bg-purple-500/20 text-purple-600 dark:text-purple-400'
                                      : m.role === 'manager'
                                      ? 'bg-blue-500/20 text-blue-600 dark:text-blue-400'
                                      : 'bg-zinc-200/60 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400'
                                  }`}>
                                    {t(`roles.${m.role}`)}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="shrink-0 flex flex-col items-end gap-1 ms-2">
                              <span className="text-xs font-bold text-zinc-400 dark:text-zinc-500">
                                {memberTasks.length} {t('tasksCount', { defaultValue: "Tasks" })}
                              </span>
                              <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full select-none capitalize ${
                                m.status === 'active' 
                                  ? 'bg-green-500/10 text-green-500' 
                                  : 'bg-amber-500/10 text-amber-500'
                              }`}>
                                {m.status}
                              </span>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Right Panel: Member Details, Permissions & Assigned Tasks */}
                <div className="flex-1 flex flex-col min-w-0 overflow-hidden p-4 sm:p-6">
                  {selectedTeamMember ? (
                    <div className="h-full flex flex-col min-h-0 bg-white dark:bg-zinc-900 border dark:border-zinc-800 rounded-2xl shadow-xs transition-theme">
                      
                      {/* Member profile header card */}
                      <div className="p-5 sm:p-6 border-b dark:border-zinc-800 flex flex-col sm:flex-row items-center justify-between gap-4 bg-zinc-50/20 dark:bg-zinc-950/10 shrink-0">
                        <div className="flex flex-col sm:flex-row items-center gap-4 text-center sm:text-start">
                          <UserAvatar
                            name={selectedTeamMember.userId?.fullName}
                            url={selectedTeamMember.userId?.avatarUrl}
                            seed={selectedTeamMember.userId?._id}
                            size="xl"
                            className="ring-2 ring-purple-500"
                          />
                          <div>
                            <div className="flex items-center gap-2 justify-center sm:justify-start">
                              <h3 className="text-lg font-bold text-zinc-800 dark:text-zinc-100">
                                {selectedTeamMember.userId?.fullName}
                              </h3>
                              {(selectedTeamMember.userId?._id || selectedTeamMember.userId) === user?.id && (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-600 dark:text-purple-400">
                                  {tr("(أنت)", "(You)")}
                                </span>
                              )}
                            </div>
                            {selectedTeamMember.userId?.jobTitle && (
                              <p className="text-sm font-medium text-zinc-700 dark:text-zinc-200">{selectedTeamMember.userId.jobTitle}</p>
                            )}
                            <p className="text-sm text-zinc-450">{selectedTeamMember.userId?.email}</p>
                            <button
                              type="button"
                              onClick={() => openProfile(selectedTeamMember.userId?._id)}
                              className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-purple-500/40 text-purple-700 dark:text-purple-300 hover:bg-purple-500/10 text-xs font-semibold cursor-pointer"
                            >
                              <UserRound className="h-3.5 w-3.5" />
                              {isAr ? "عرض الملف الشخصي" : "View profile"}
                            </button>
                            <div className="flex flex-wrap gap-2 mt-2 justify-center sm:justify-start">
                              <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full capitalize ${
                                selectedTeamMember.role === 'owner'
                                  ? 'bg-amber-500/20 text-amber-500 border border-amber-500/30'
                                  : selectedTeamMember.role === 'admin'
                                  ? 'bg-purple-500/20 text-purple-400 border border-purple-500/30'
                                  : selectedTeamMember.role === 'manager'
                                  ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                                  : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
                              }`}>
                                {t(`roles.${selectedTeamMember.role}`)}
                              </span>
                              <span className={`text-xs font-bold px-2 py-0.5 rounded-full capitalize ${
                                selectedTeamMember.status === 'active'
                                  ? 'bg-green-500/10 text-green-500'
                                  : 'bg-amber-500/10 text-amber-500'
                              }`}>
                                {selectedTeamMember.status}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Quick Task Stats */}
                        <div className="flex gap-6 text-center shrink-0">
                          <div>
                            <p className="text-2xl font-black text-purple-600 dark:text-purple-400">
                              {workspaceTasks.filter((task: any) => 
                                task.assignees?.some((assignee: any) => assignee._id === selectedTeamMember.userId?._id || assignee === selectedTeamMember.userId?._id)
                              ).length}
                            </p>
                            <p className="text-xs text-zinc-450 font-bold uppercase tracking-wider">
                              {t('stats.totalTasks', { defaultValue: "Total Tasks" })}
                            </p>
                          </div>
                          <div>
                            <p className="text-2xl font-black text-green-500">
                              {workspaceTasks.filter((task: any) => 
                                task.status === 'done' &&
                                task.assignees?.some((assignee: any) => assignee._id === selectedTeamMember.userId?._id || assignee === selectedTeamMember.userId?._id)
                              ).length}
                            </p>
                            <p className="text-xs text-zinc-450 font-bold uppercase tracking-wider">
                              {t('stats.completed', { defaultValue: "Completed" })}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Tab Navigation: Permissions vs Tasks */}
                      <div className="flex items-center gap-2 px-6 pt-2 border-b dark:border-zinc-800 shrink-0 bg-zinc-50/40 dark:bg-zinc-950/20">
                        <button
                          type="button"
                          onClick={() => setTeamMemberTab("permissions")}
                          className={`px-4 py-2.5 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-all cursor-pointer ${
                            teamMemberTab === "permissions"
                              ? "border-purple-500 text-purple-600 dark:text-purple-400"
                              : "border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                          }`}
                        >
                          <Sliders className="h-3.5 w-3.5" />
                          <span>{t('workspaceMembersModal.permissionsTab', { defaultValue: "Roles & Permissions" })}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setTeamMemberTab("workload")}
                          className={`px-4 py-2.5 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-all cursor-pointer ${
                            teamMemberTab === "workload"
                              ? "border-purple-500 text-purple-600 dark:text-purple-400"
                              : "border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                          }`}
                        >
                          <FileEdit className="h-3.5 w-3.5" />
                          <span>{t('workspaceMembersModal.workloadTab', { defaultValue: "Workload & Tasks" })}</span>
                        </button>
                      </div>

                      {/* Tab Body */}
                      {teamMemberTab === "permissions" ? (
                        <MemberPermissionsEditor
                          member={selectedTeamMember}
                          spaces={spaces}
                          currentUserRole={currentUserRole}
                          currentUserId={user?.id}
                          onSave={(userId, role, perms, allowedSpaces) => {
                            updateMemberRoleMutation.mutate({ userId, role, permissions: perms, allowedSpaces });
                          }}
                          onRemove={(userId) => {
                            removeMemberMutation.mutate(userId);
                          }}
                          isSaving={updateMemberRoleMutation.isPending}
                          isRemoving={removeMemberMutation.isPending}
                        />
                      ) : (
                        /* Member's Tasks List */
                        <div className="flex-1 overflow-y-auto p-6 space-y-4">
                          <h4 className="text-sm font-bold text-zinc-500 uppercase tracking-wider mb-2">
                            {t('stats.assignedTasksList', { defaultValue: "Assigned Tasks" })}
                          </h4>
                          
                          {workspaceTasks.filter((task: any) => 
                            task.assignees?.some((assignee: any) => assignee._id === selectedTeamMember.userId?._id || assignee === selectedTeamMember.userId?._id)
                          ).length === 0 ? (
                            <div className="text-center py-12">
                              <Layers className="h-12 w-12 text-zinc-350 dark:text-zinc-700 mx-auto mb-3" />
                              <p className="text-sm text-zinc-500">{t('stats.noAssignedTasks', { defaultValue: "No tasks assigned to this member yet." })}</p>
                            </div>
                          ) : (
                            <div className="space-y-2.5">
                              {workspaceTasks.filter((task: any) => 
                                task.assignees?.some((assignee: any) => assignee._id === selectedTeamMember.userId?._id || assignee === selectedTeamMember.userId?._id)
                              ).map((task: any) => (
                                <div
                                  key={task._id}
                                  onClick={() => setSelectedTask(task)}
                                  className="group flex items-center justify-between p-4 rounded-xl border border-zinc-150 dark:border-zinc-800 bg-zinc-50/20 dark:bg-zinc-950/5 hover:border-purple-500/50 hover:bg-white dark:hover:bg-zinc-850/30 transition-all cursor-pointer"
                                >
                                  <div className="min-w-0 space-y-1">
                                    <h5 className="text-sm font-bold text-zinc-800 dark:text-zinc-100 group-hover:text-purple-600 dark:group-hover:text-purple-400 transition-colors truncate">
                                      {task.title}
                                    </h5>
                                    <p className="text-xs text-zinc-500 truncate max-w-lg">
                                      {richTextToPlain(task.description, isAr ? "[صورة]" : "[Image]") || t('taskModal.noDescription')}
                                    </p>
                                  </div>

                                  <div className="shrink-0 flex items-center gap-3 ms-4">
                                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full select-none capitalize ${getPriorityColor(task.priority)}`}>
                                      {t(`priorities.${task.priority}`)}
                                    </span>
                                    <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-md bg-zinc-200 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 capitalize">
                                      {task.status}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                    </div>
                  ) : (
                    <div className="h-full flex flex-col items-center justify-center border-2 border-dashed border-zinc-200 dark:border-zinc-800 rounded-2xl p-8 text-center bg-white/20 dark:bg-zinc-900/10 transition-theme space-y-4">
                      <div className="p-4 rounded-2xl bg-purple-500/10 text-purple-600 dark:text-purple-400">
                        <Users className="h-12 w-12" />
                      </div>
                      <div className="max-w-sm">
                        <h3 className="text-base font-bold text-zinc-800 dark:text-zinc-150 mb-1">
                          {t('workspaceMembersModal.title', { defaultValue: "Workspace Team & Permissions" })}
                        </h3>
                        <p className="text-xs text-zinc-500 leading-relaxed">
                          {t('stats.selectMemberDesc', { defaultValue: "Click on any team member from the left panel to analyze their workload and manage their permissions." })}
                        </p>
                      </div>
                      {["owner", "admin"].includes(currentUserRole) && (
                        <button
                          onClick={handleOpenInviteModal}
                          className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold flex items-center gap-2 transition-all shadow-md cursor-pointer shadow-purple-500/25"
                        >
                          <UserPlus className="h-4 w-4" />
                          <span>{t('workspaceMembersModal.inviteBtn', { defaultValue: "Invite Collaborator" })}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

              </div>
            ) : activeTab === "clients" ? (
              <Suspense fallback={
                <div className="flex-1 flex items-center justify-center p-8 bg-zinc-50/50 dark:bg-zinc-950/20">
                  <Loader2 className="h-8 w-8 animate-spin text-purple-500" />
                </div>
              }>
                <ClientProjectsTab
                  workspaceId={activeWorkspace?._id || ""}
                  currentUserRole={currentUserRole}
                />
              </Suspense>
            ) : activeTab === "community" ? (
              <Suspense fallback={
                <div className="flex-1 flex items-center justify-center p-8 bg-zinc-50/50 dark:bg-zinc-950/20">
                  <Loader2 className="h-8 w-8 animate-spin text-purple-500" />
                </div>
              }>
                <div className="flex-1 p-3 md:p-6 overflow-hidden flex flex-col">
                  <CommunityTab />
                </div>
              </Suspense>
            ) : activeTab === "nabd" ? (
              <Suspense fallback={
                <div className="flex-1 flex items-center justify-center p-8">
                  <Loader2 className="h-8 w-8 animate-spin text-purple-500" />
                </div>
              }>
                <NabdTab
                  workspaceId={activeWorkspace?._id || ""}
                  canEditSettings={["owner", "admin"].includes(currentUserRole)}
                />
              </Suspense>
            ) : activeTab === "dashboard" || activeTab === "goals" || activeTab === "reports" || activeTab === "gantt" || activeTab === "calendar" ? (
              <Suspense fallback={
                <div className="flex-1 flex items-center justify-center p-8 bg-zinc-50/50 dark:bg-zinc-950/20">
                  <Loader2 className="h-8 w-8 animate-spin text-purple-500" />
                </div>
              }>
                {activeTab === "dashboard" ? (
                  <DashboardTab
                    workspaceName={activeWorkspace?.name}
                    tasks={workspaceTasks}
                    members={members}
                  />
                ) : activeTab === "goals" ? (
                  <GoalsTab
                    workspaceId={activeWorkspace?._id || ""}
                    members={members}
                    currentUserRole={currentUserRole}
                  />
                ) : activeTab === "reports" ? (
                  <ReportsTab
                    workspaceName={activeWorkspace?.name}
                    tasks={workspaceTasks}
                    members={members}
                  />
                ) : activeTab === "gantt" ? (
                  <GanttTab
                    workspaceName={activeWorkspace?.name}
                    tasks={workspaceTasks}
                    onTaskClick={(task) => setSelectedTask(task)}
                  />
                ) : (
                  <CalendarTab
                    workspaceName={activeWorkspace?.name}
                    tasks={workspaceTasks}
                    onTaskClick={(task) => setSelectedTask(task)}
                  />
                )}
              </Suspense>
            ) : activeSpace?.isLocked ? (
              <div className="flex-1 flex flex-col items-center justify-center p-6 sm:p-12 text-center bg-[#f8fafc] dark:bg-brand-black">
                <div className="max-w-md w-full p-8 rounded-3xl border border-zinc-200 dark:border-zinc-800 bg-white/90 dark:bg-zinc-900/80 backdrop-blur-xl shadow-2xl flex flex-col items-center">
                  <div className="relative mb-5">
                    <div className="h-20 w-20 rounded-3xl bg-amber-500/10 dark:bg-amber-500/15 border border-amber-500/20 flex items-center justify-center text-amber-500 shadow-inner">
                      <Lock className="h-9 w-9 stroke-[2.2]" />
                    </div>
                    <div
                      className="absolute -bottom-1 -right-1 h-5 w-5 rounded-full border-2 border-white dark:border-zinc-900 shadow-xs"
                      style={{ backgroundColor: activeSpace.color || "#b57ede" }}
                      title={activeSpace.name}
                    />
                  </div>

                  <h2 className="text-xl sm:text-2xl font-black text-zinc-900 dark:text-white mb-2">
                    {activeSpace.name}
                  </h2>

                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 text-xs font-bold mb-4">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    <span>{isAr ? "قسم خاص ومقفل" : "Private & Restricted Space"}</span>
                  </span>

                  <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mb-6 leading-relaxed">
                    {isAr
                      ? "أنت لست عضواً مصرحاً له في هذا القسم، ولا يمكنك استعراض المهام أو القوائم الخاصة به. يتم تحديد الصلاحيات حصراً من قِبل مسؤول مساحة العمل."
                      : "You are not an authorized member of this department and cannot view its tasks or columns. Access is managed exclusively by the workspace admin."}
                  </p>

                  <div className="w-full pt-4 border-t border-zinc-100 dark:border-zinc-800/80 flex flex-col gap-2.5">
                    {requestedSpaceIds.includes(activeSpace._id) ? (
                      <div className="w-full py-3 px-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs font-bold flex items-center justify-center gap-2">
                        <Check className="h-4 w-4 stroke-3" />
                        <span>{isAr ? "تم إرسال طلب الوصول إلى المسؤولين بنجاح" : "Access request has been sent to admins"}</span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => requestSpaceAccessMutation.mutate(activeSpace._id)}
                        disabled={requestSpaceAccessMutation.isPending}
                        className="w-full py-3 px-5 rounded-xl bg-[#843ec0] hover:bg-[#7232a8] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-purple-500/25 transition-all cursor-pointer active:scale-98 disabled:opacity-50"
                      >
                        {requestSpaceAccessMutation.isPending ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Send className="h-4 w-4 rtl:rotate-180" />
                        )}
                        <span>{isAr ? "طلب إذن الدخول من الأدمن" : "Request Access from Admin"}</span>
                      </button>
                    )}

                    <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
                      {isAr
                        ? "سيصل إشعار فوري لمدراء الشركة للنظر في منحك الصلاحية لهذا القسم"
                        : "Workspace admins will receive an instant notification to review your request"}
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex-1 overflow-x-auto overflow-y-hidden p-3 sm:p-6 bg-[#eef1f5] dark:bg-zinc-950/20 transition-theme kanban-scrollbar">
                <div className="flex gap-3 sm:gap-4 h-full items-start snap-x snap-mandatory sm:snap-none">
                  {lists.map((list) => (
                    <KanbanColumn
                      key={list._id}
                      list={list}
                      onAddTaskClick={openAddTaskModal}
                      onDeleteTask={(taskId) => deleteTaskMutation.mutate(taskId)}
                      deletingTaskId={deleteTaskMutation.isPending ? deleteTaskMutation.variables : undefined}
                      onMoveTask={(taskId, listId, status) =>
                        moveTaskMutation.mutate({ taskId, listId, status })
                      }
                      onDeleteList={(listId) => deleteListMutation.mutate(listId)}
                      onTaskClick={(task) => setSelectedTask(task)}
                      allLists={lists}
                      currentUserRole={currentUserRole}
                    />
                  ))}

                  {/* Create Column Column Trigger */}
                  <button
                    onClick={handleOpenListModal}
                    className="w-72 bg-white/80 dark:bg-transparent border border-dashed border-zinc-300 dark:border-zinc-800 hover:border-[#843ec0] dark:hover:border-purple-500 py-3 flex items-center justify-center gap-2 rounded-xl text-sm font-semibold text-zinc-600 dark:text-zinc-500 hover:text-[#843ec0] dark:hover:text-purple-400 hover:bg-[#843ec0]/10 shrink-0 transition-all cursor-pointer shadow-xs"
                  >
                    <PlusCircle className="h-4.5 w-4.5" />
                    <span>{t('kanban.createColumn')}</span>
                  </button>
                </div>
              </div>
            )}
              </motion.div>
            </AnimatePresence>
          </div>
        )}
      </main>

      {/* --- MODALS BLOCK --- */}

      {/* Trello Task Details Modal */}
      {currentTaskDetails && (
        <TaskDetailsModal
          key={currentTaskDetails._id}
          task={currentTaskDetails}
          onClose={() => setSelectedTask(null)}
          workspaceMembers={members}
          spaceAccess={spaceAccessFor(String((currentTaskDetails.spaceId as unknown as { _id?: string } | null)?._id || currentTaskDetails.spaceId || ""))}
          allLists={lists}
          onOpenProfile={(uid) => {
            setSelectedTask(null);
            openProfile(uid);
          }}
        />
      )}

      {/* 1. Create Workspace Modal */}
      <CreateWorkspaceModal
        isOpen={isWorkspaceModalOpen}
        onClose={() => setIsWorkspaceModalOpen(false)}
        onSubmit={(name) => createWorkspaceMutation.mutate(name)}
        isPending={createWorkspaceMutation.isPending}
      />

      {/* 2. Create Space Modal */}
      <CreateSpaceModal
        isOpen={isSpaceModalOpen}
        onClose={() => setIsSpaceModalOpen(false)}
        onSubmit={(data) =>
          createSpaceMutation.mutate({
            workspaceId: activeWorkspace!._id,
            name: data.name,
            description: data.description,
            color: data.color,
          })
        }
        isPending={createSpaceMutation.isPending}
      />

      {/* 3. Create List Modal */}
      <CreateListModal
        isOpen={isListModalOpen}
        onClose={() => setIsListModalOpen(false)}
        onSubmit={(name) =>
          createListMutation.mutate({
            spaceId: activeSpace!._id,
            name,
            position: (lists.length + 1) * 1000,
          })
        }
        isPending={createListMutation.isPending}
      />

      {/* 4. Create Task Modal */}
      <CreateTaskModal
        isOpen={isTaskModalOpen}
        onClose={() => setIsTaskModalOpen(false)}
        onSubmit={(data) => {
          const listId = data.listId || targetListIdForTask || lists[0]?._id;
          if (!listId) {
            useToastStore.getState().addToast(isAr ? "يرجى إنشاء قائمة/عمود أولاً" : "Please create a column/list first", "warning");
            return;
          }
          createTaskMutation.mutate({
            listId,
            title: data.title,
            description: data.description,
            priority: data.priority,
            startDate: data.startDate,
            dueDate: data.dueDate,
            assignees: data.assignees,
            viewers: data.viewers,
          });
        }}
        isPending={createTaskMutation.isPending}
        lists={lists}
        defaultListId={targetListIdForTask || lists[0]?._id}
        members={members}
        spaceAccess={spaceAccessFor(activeSpace?._id)}
      />

      {/* 5. Invite/Manage Members Modal */}
      <InviteMembersModal
        isOpen={isInviteModalOpen}
        onClose={() => setIsInviteModalOpen(false)}
        members={members}
        spaces={spaces}
        currentUserRole={currentUserRole}
        currentUserId={user?.id}
        onInvite={(email, role, permissions, allowedSpaces, jobTitle) =>
          inviteMemberMutation.mutateAsync({ email, role, permissions, allowedSpaces, jobTitle })
        }
        onUpdateRole={(userId, role) => updateMemberRoleMutation.mutate({ userId, role })}
        onUpdateJobTitle={(userId, jobTitle) => updateJobTitleMutation.mutateAsync({ userId, jobTitle })}
        onRemoveMember={(userId) => removeMemberMutation.mutate(userId)}
        onOpenProfile={(uid) => {
          setIsInviteModalOpen(false);
          openProfile(uid);
        }}
        initialTab={inviteModalTab}
        isInvitePending={inviteMemberMutation.isPending}
      />

      {/* Global Widgets & Drawers */}
      <ScratchpadDrawer
        isOpen={isScratchpadOpen}
        onClose={() => setIsScratchpadOpen(false)}
      />

      {activeWorkspace && !user?.isSystemAdmin && (
        <TimeTrackerWidget tasks={workspaceTasks} />
      )}

      {/* Nesr: AI assistant (floating eagle) */}
      <NesrAssistant key={user?.id || "anon"} workspaceId={activeWorkspace?._id} />

    </div>
  );
};
