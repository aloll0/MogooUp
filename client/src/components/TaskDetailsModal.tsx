import React, { useState, useEffect, useRef, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../contexts/AuthContext";
import { useTranslation } from "react-i18next";
import { taskflowService } from "../services/taskflowService";
import type { List, Task, Attachment, TaskUpdate } from "../services/taskflowService";
import { useTimeTrackerStore } from "../stores/useTimeTrackerStore";
import {
  X,
  ImagePlus,
  Trash2,
  Clock,
  MessageSquare,
  Check,
  Loader2,
  Shield,
  Eye,
  RefreshCw,
  Layers,
  CalendarDays,
  Flag,
  Tag,
  Users,
  CircleDot,
  ArrowRightLeft,
  MessageSquareWarning,
  Paperclip,
  ListChecks,
  ChevronDown,
  Send,
  Plus,
  Search,
  Activity,
  PenLine,
  Timer,
  Play,
  Pause,
  Square,
  AlertTriangle,
  Link2,
  CopyPlus,
  MessageCircle,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { taskShareUrl, whatsappShareUrl, copyToClipboard } from "../utils/taskLink";
import { useToastStore } from "../stores/useToastStore";
import { useConfirmStore } from "../stores/useConfirmStore";
import { RichTextEditor } from "./editor/RichTextEditor";
import type { RichTextEditorHandle, MentionCandidate } from "./editor/RichTextEditor";
import { RichTextContent } from "./editor/RichTextContent";
import { UserAvatar } from "./UserAvatar";
import { sanitizeHtml, isRichTextEmpty, extractMentionIds, readImageAsDataUrl } from "../utils/richText";
import { statusMeta, priorityMeta, PRIORITIES, formatRelativeTime, formatDateTime, columnLabel } from "../utils/taskLabels";
import { confirmTaskAccess, NO_SPACE_ACCESS_CHECK } from "../utils/spaceAccess";
import type { SpaceAccess } from "../utils/spaceAccess";
import { fieldLabel } from "./admin/adminUtils";
import { TASK_DATE_MAX, TASK_DATE_MIN, toPlausibleDate } from "../utils/taskDates";

// Static reference to prevent empty array literals from re-allocating memory and triggering render loops
const EMPTY_ARRAY: any[] = [];

/** ISO date → value for <input type="datetime-local">, in the viewer's own timezone. */
const toLocalInput = (iso?: string | null): string => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${String(d.getFullYear()).padStart(4, "0")}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** Assignee IDs from a task, whether they came populated ({ _id }) or as bare IDs. Never null. */
const assigneeIdsOf = (assignees: unknown): string[] =>
  (Array.isArray(assignees) ? assignees : [])
    .map((a) => (typeof a === "string" ? a : a && typeof a === "object" ? (a as { _id?: string })._id : undefined))
    .filter((id): id is string => typeof id === "string" && id.length > 0);

interface TaskDetailsModalProps {
  task: Task;
  onClose: () => void;
  workspaceMembers: any[];
  allLists: List[];
  /** Opens a member's profile page */
  onOpenProfile?: (userId: string) => void;
  /** Who sits outside this task's space (they need approval before they can see it) */
  spaceAccess?: SpaceAccess;
}

const SectionTitle: React.FC<{ icon: React.ReactNode; title: string; extra?: React.ReactNode }> = ({ icon, title, extra }) => (
  <div className="flex items-center justify-between gap-3 mb-3">
    <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-800 dark:text-zinc-100">
      <span className="text-zinc-400 dark:text-zinc-500">{icon}</span>
      {title}
    </h3>
    {extra}
  </div>
);

const PropertyRow: React.FC<{ icon: React.ReactNode; label: string; children: React.ReactNode }> = ({ icon, label, children }) => (
  <div className="flex items-start gap-3 min-h-10 py-1">
    <div className="w-28 shrink-0 flex items-center gap-2 pt-2 text-[13px] text-zinc-500 dark:text-zinc-400">
      <span className="shrink-0">{icon}</span>
      <span className="truncate">{label}</span>
    </div>
    <div className="flex-1 min-w-0">{children}</div>
  </div>
);

const inputBase =
  "w-full bg-transparent hover:bg-zinc-100 dark:hover:bg-white/5 focus:bg-white dark:focus:bg-zinc-900 border border-transparent focus:border-purple-500/60 rounded-lg px-2.5 py-1.5 text-sm text-zinc-900 dark:text-zinc-100 outline-none transition-colors cursor-pointer";

export const TaskDetailsModal: React.FC<TaskDetailsModalProps> = ({
  task,
  onClose,
  workspaceMembers,
  allLists,
  onOpenProfile,
  spaceAccess = NO_SPACE_ACCESS_CHECK,
}) => {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const lang = isAr ? "ar" : "en";
  const tr = (ar: string, en: string) => (isAr ? ar : en);
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const assigneeMenuRef = useRef<HTMLDivElement>(null);
  const commentEditorRef = useRef<RichTextEditorHandle | null>(null);

  // Editable task state
  const [title, setTitle] = useState(task.title);
  const [descDraft, setDescDraft] = useState(task.description || "");
  const [isEditingDesc, setIsEditingDesc] = useState(false);
  const [priority, setPriority] = useState(task.priority);
  const [listId, setListId] = useState(task.listId);
  const [isUploading, setIsUploading] = useState(false);
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const [isCoverDragOver, setIsCoverDragOver] = useState(false);
  const [deletingAttachmentId, setDeletingAttachmentId] = useState<string | null>(null);
  const [isAssigneeMenuOpen, setIsAssigneeMenuOpen] = useState(false);
  const [assigneeSearch, setAssigneeSearch] = useState("");
  const [isTimeSectionOpen, setIsTimeSectionOpen] = useState(false);
  const [feedFilter, setFeedFilter] = useState<"all" | "comments" | "activity">("all");

  // Transfer states
  const [isTransferOpen, setIsTransferOpen] = useState(false);
  const [targetWorkspaceId, setTargetWorkspaceId] = useState(task.workspaceId.toString());
  const [targetSpaceId, setTargetSpaceId] = useState(task.spaceId.toString());
  const [targetListId, setTargetListId] = useState(task.listId.toString());

  // Revision states
  const [isRevisionOpen, setIsRevisionOpen] = useState(false);
  const [revisionNotesText, setRevisionNotesText] = useState("");
  const [revisionAssigneeId, setRevisionAssigneeId] = useState("");
  const [revisionListId, setRevisionListId] = useState(task.listId.toString());

  // Status Overrides Reason states
  const [showReasonPromptFor, setShowReasonPromptFor] = useState<string | null>(null);
  const [reasonText, setReasonText] = useState("");

  // Date states
  const [startDate, setStartDate] = useState(toLocalInput(task.startDate));
  const [dueDate, setDueDate] = useState(toLocalInput(task.dueDate));

  // Time tracking states
  const [timeEstimate, setTimeEstimate] = useState(task.timeEstimate || 0);
  const [logHours, setLogHours] = useState("");
  const [logComment, setLogComment] = useState("");
  const [logDate, setLogDate] = useState(new Date().toISOString().substring(0, 10));

  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);

  // Comments
  const [commentHtml, setCommentHtml] = useState("");
  const [newChecklistItemTitle, setNewChecklistItemTitle] = useState("");
  const [newTagText, setNewTagText] = useState("");

  const tracker = useTimeTrackerStore();
  const isThisTaskTracked = tracker.activeTaskId === task._id;
  const [elapsedStr, setElapsedStr] = useState("00:00:00");

  const formatMsToHoursMinutes = (ms: number) => {
    if (!ms || ms <= 0) return isAr ? "0س 0د" : "0h 0m";
    const minutes = Math.floor((ms / (1000 * 60)) % 60);
    const hours = Math.floor(ms / (1000 * 60 * 60));
    return isAr ? `${hours}س ${minutes}د` : `${hours}h ${minutes}m`;
  };

  const formatTime = (totalSeconds: number) => {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    return [hours, minutes, seconds].map((val) => (val < 10 ? `0${val}` : `${val}`)).join(":");
  };

  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;
    if (isThisTaskTracked && !tracker.isPaused) {
      interval = setInterval(() => {
        setElapsedStr(formatTime(tracker.getElapsedSeconds()));
      }, 1000);
    } else {
      setElapsedStr(formatTime(tracker.getElapsedSeconds()));
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isThisTaskTracked, tracker.isPaused, tracker.startTime, tracker.elapsedSeconds]);

  // ---------- members ----------
  const memberCandidates: MentionCandidate[] = useMemo(
    () =>
      workspaceMembers
        .filter((m) => m?.userId?._id)
        .map((m) => ({
          _id: m.userId._id,
          fullName: m.userId.fullName,
          email: m.userId.email,
          avatarUrl: m.userId.avatarUrl,
          jobTitle: m.userId.jobTitle,
        })),
    [workspaceMembers]
  );

  // Workspace role checks
  const currentUserMemberObj = workspaceMembers.find((m) => m.userId?._id === user?.id || m.userId === user?.id);
  // System admins manage every company, whatever their membership row says (same as the dashboard)
  const currentUserRole = user?.isSystemAdmin ? "owner" : currentUserMemberObj?.role || "member";
  const canModifyTask = ["owner", "admin", "manager"].includes(currentUserRole);
  const canDuplicate = currentUserRole !== "guest" && currentUserMemberObj?.permissions?.canCreateTasks !== false;

  // Queries for Transfer dropdowns
  const { data: workspaces = [] } = useQuery({
    queryKey: ["adminWorkspacesList"],
    queryFn: taskflowService.getWorkspaces,
    enabled: canModifyTask,
  });

  const { data: spaces = [] } = useQuery({
    queryKey: ["spacesList", targetWorkspaceId],
    queryFn: () => taskflowService.getSpaces(targetWorkspaceId),
    enabled: !!targetWorkspaceId && canModifyTask,
  });

  const { data: lists = [] } = useQuery({
    queryKey: ["listsList", targetSpaceId],
    queryFn: () => taskflowService.getLists(targetSpaceId),
    enabled: !!targetSpaceId && canModifyTask,
  });

  // Sync space and list IDs when workspace or space changes
  useEffect(() => {
    if (spaces.length > 0 && !spaces.some((s: any) => s._id === targetSpaceId)) {
      setTargetSpaceId(spaces[0]._id);
    }
  }, [spaces]);

  useEffect(() => {
    if (lists.length > 0 && !lists.some((l: any) => l._id === targetListId)) {
      setTargetListId(lists[0]._id);
    }
  }, [lists]);

  // Get comments query
  const { data: comments = EMPTY_ARRAY, isLoading: isLoadingComments } = useQuery({
    queryKey: ["comments", task._id],
    queryFn: () => taskflowService.getComments(task._id),
  });

  // Get activities query
  const { data: activities = EMPTY_ARRAY, isLoading: isLoadingActivities } = useQuery({
    queryKey: ["activities", task._id],
    queryFn: () => taskflowService.getTaskActivities(task._id),
  });

  const feedItems = useMemo(
    () =>
      [
        ...comments.map((c: any) => ({ ...c, itemType: "comment" as const })),
        ...activities.map((act: any) => ({ ...act, itemType: "activity" as const })),
      ].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()),
    [comments, activities]
  );

  const visibleFeed = feedItems.filter((item) =>
    feedFilter === "all" ? true : feedFilter === "comments" ? item.itemType === "comment" : item.itemType === "activity"
  );

  const feedEndRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ block: "end" });
  }, [feedItems.length, feedFilter]);

  const renderActivityText = (act: any) => {
    if (act.action === "created") return tr("أنشأ هذه المهمة", "created this task");
    if (act.action === "deleted") return tr("حذف هذه المهمة", "deleted this task");
    if (act.action === "restored") return tr("استعاد هذه المهمة", "restored this task");

    const changes = act.details?.changes || {};
    const changeKeys = Object.keys(changes);
    if (act.action === "moved" && changeKeys.length === 0) return tr("نقل هذه المهمة", "moved this task");

    if (changeKeys.length > 0) {
      const descriptions = changeKeys.map((key) => {
        const { old: oldVal, new: newVal } = changes[key] || {};
        if (key === "status") {
          return tr(
            `غيّر الحالة من «${statusMeta(oldVal, "ar").label}» إلى «${statusMeta(newVal, "ar").label}»`,
            `changed status from “${statusMeta(oldVal, "en").label}” to “${statusMeta(newVal, "en").label}”`
          );
        }
        if (key === "priority") {
          return tr(
            `غيّر الأهمية من «${priorityMeta(oldVal, "ar").label}» إلى «${priorityMeta(newVal, "ar").label}»`,
            `changed priority from “${priorityMeta(oldVal, "en").label}” to “${priorityMeta(newVal, "en").label}”`
          );
        }
        if (key === "dueDate") {
          const d = (v: unknown) => (v ? formatDateTime(String(v), isAr ? "ar" : "en") : "—");
          return tr(`غيّر موعد التسليم إلى ${d(newVal)}`, `changed the due time to ${d(newVal)}`);
        }
        if (key === "startDate") {
          const d = (v: unknown) => (v ? formatDateTime(String(v), isAr ? "ar" : "en") : "—");
          return tr(`غيّر موعد البداية إلى ${d(newVal)}`, `changed the start time to ${d(newVal)}`);
        }
        if (key === "listId") return tr(`نقل المهمة إلى «${newVal}»`, `moved the task to “${newVal}”`);
        if (key === "assignees") return tr("عدّل المسؤولين عن المهمة", "updated the assignees");
        if (key === "description") return tr("عدّل الوصف", "updated the description");
        if (key === "title") return tr(`غيّر العنوان إلى «${newVal}»`, `renamed the task to “${newVal}”`);
        if (key === "coverImage") return newVal ? tr("حدّث صورة الغلاف", "updated the cover image") : tr("أزال صورة الغلاف", "removed the cover image");
        if (key.endsWith("Reason")) return tr(`أضاف سبباً: «${newVal}»`, `added a reason: “${newVal}”`);
        return tr(`عدّل ${fieldLabel(key, true)}`, `updated ${fieldLabel(key, false).toLowerCase()}`);
      });
      return descriptions.join(isAr ? "، " : ", ");
    }

    return tr("عدّل هذه المهمة", "updated this task");
  };

  // Sync state if task updates (but never clobber an in-progress description edit)
  useEffect(() => {
    setTitle(task.title);
    if (!isEditingDesc) setDescDraft(task.description || "");
    setPriority(task.priority);
    setListId(task.listId);
    setTimeEstimate(task.timeEstimate || 0);
    setStartDate(toLocalInput(task.startDate));
    setDueDate(toLocalInput(task.dueDate));
  }, [task]);

  // ---------- mutations ----------
  // The server takes assignees as user IDs, but every screen renders them as people
  // ({ _id, fullName, avatarUrl }). The optimistic cache copy must keep that shape:
  // bare IDs there used to break the chips and, on the next change, crash the page.
  const toCachePatch = (updateData: TaskUpdate): Partial<Task> => {
    const { assignees, ...rest } = updateData;
    if (!assignees) return rest;
    const people = new Map<string, Task["assignees"][number]>();
    for (const m of memberCandidates) {
      people.set(m._id, { _id: m._id, fullName: m.fullName, email: m.email || "", avatarUrl: m.avatarUrl });
    }
    for (const a of task.assignees || []) {
      if (a && typeof a === "object" && a._id) people.set(a._id, a);
    }
    return { ...rest, assignees: assignees.map((id) => people.get(id) || { _id: id, fullName: "", email: "" }) };
  };

  const updateTaskMutation = useMutation({
    mutationFn: (updateData: TaskUpdate) => taskflowService.updateTask(task._id, updateData),
    onMutate: async (updateData) => {
      const patch = toCachePatch(updateData);
      await queryClient.cancelQueries({ queryKey: ["tasks"] });
      await queryClient.cancelQueries({ queryKey: ["workspaceTasks"] });

      const previousWorkspaceQueries = queryClient.getQueriesData({ queryKey: ["workspaceTasks"] });
      const previousColumnTasks = queryClient.getQueryData(["tasks", task.listId]);

      queryClient.setQueriesData({ queryKey: ["workspaceTasks"] }, (oldData: Task[] | undefined) => {
        if (!oldData) return oldData;
        return oldData.map((t) => (t._id === task._id ? { ...t, ...patch } : t));
      });

      queryClient.setQueryData(["tasks", task.listId], (oldData: Task[] | undefined) => {
        if (!oldData) return oldData;
        if (updateData.listId && updateData.listId !== task.listId) {
          return oldData.filter((t) => t._id !== task._id);
        }
        return oldData.map((t) => (t._id === task._id ? { ...t, ...patch } : t));
      });

      let previousTargetTasks: Task[] | undefined;
      if (updateData.listId && updateData.listId !== task.listId) {
        previousTargetTasks = queryClient.getQueryData(["tasks", updateData.listId]);
        queryClient.setQueryData(["tasks", updateData.listId], (oldData: Task[] | undefined) => {
          const targetTasks = oldData || [];
          const updatedTask = { ...task, ...patch };
          if (!targetTasks.some((t) => t._id === task._id)) return [...targetTasks, updatedTask];
          return targetTasks.map((t) => (t._id === task._id ? updatedTask : t));
        });
      }

      return { previousWorkspaceQueries, previousColumnTasks, previousTargetTasks, targetListId: updateData.listId };
    },
    onError: (err: any, _updateData, context) => {
      if (context) {
        context.previousWorkspaceQueries.forEach(([queryKey, oldData]) => {
          queryClient.setQueryData(queryKey, oldData);
        });
        queryClient.setQueryData(["tasks", task.listId], context.previousColumnTasks);
        if (context.targetListId && context.previousTargetTasks) {
          queryClient.setQueryData(["tasks", context.targetListId], context.previousTargetTasks);
        }
      }
      useToastStore
        .getState()
        .addToast(err?.response?.data?.error?.message || tr("تعذّر حفظ التعديل", "Couldn't save the change"), "error");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
      queryClient.invalidateQueries({ queryKey: ["workspaceTasks"] });
      queryClient.invalidateQueries({ queryKey: ["activities", task._id] });
    },
  });

  const moveTaskMutation = useMutation({
    mutationFn: (data: { workspaceId: string; spaceId: string; listId: string; status: string }) =>
      taskflowService.updateTask(task._id, data as any),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
      queryClient.invalidateQueries({ queryKey: ["workspaceTasks"] });
      useToastStore.getState().addToast(tr("تم نقل المهمة بنجاح", "Task transferred successfully"), "success");
      onClose();
    },
    onError: (err: any) => {
      useToastStore.getState().addToast(err?.response?.data?.error?.message || tr("تعذّر نقل المهمة", "Failed to transfer task"), "error");
    },
  });

  const requestRevisionMutation = useMutation({
    mutationFn: (data: { notes: string; assigneeId?: string; listId?: string }) => taskflowService.requestTaskRevision(task._id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
      queryClient.invalidateQueries({ queryKey: ["workspaceTasks"] });
      useToastStore.getState().addToast(tr("تم إرسال طلب التعديل", "Client revision requested and assigned"), "success");
      setRevisionNotesText("");
      setIsRevisionOpen(false);
      onClose();
    },
    onError: (err: any) => {
      useToastStore.getState().addToast(err?.response?.data?.error?.message || tr("تعذّر إرسال طلب التعديل", "Failed to request revision"), "error");
    },
  });

  const createCommentMutation = useMutation({
    mutationFn: (payload: { content: string; mentions: string[] }) =>
      taskflowService.createComment(task._id, payload.content, payload.mentions),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["comments", task._id] });
      setCommentHtml("");
      commentEditorRef.current?.clear();
    },
    onError: (err: any) => {
      useToastStore.getState().addToast(err?.response?.data?.error?.message || tr("تعذّر إرسال التعليق", "Couldn't post the comment"), "error");
    },
  });

  // ---------- handlers ----------
  const handleStatusOverrideChange = (overrideStatus: string) => {
    if (!overrideStatus) {
      const matchedList = allLists.find((l) => l._id === listId);
      const normalStatus = matchedList ? matchedList.name.toLowerCase().replace(/\s+/g, "-") : "to-do";
      updateTaskMutation.mutate({ status: normalStatus });
      return;
    }
    if (["cancelled", "delayed", "blocked", "rejected"].includes(overrideStatus)) {
      setShowReasonPromptFor(overrideStatus);
      setReasonText("");
    } else {
      updateTaskMutation.mutate({ status: overrideStatus });
    }
  };

  const submitStatusOverride = () => {
    if (!showReasonPromptFor || !reasonText.trim()) return;
    const updateData: Record<string, any> = { status: showReasonPromptFor };
    if (showReasonPromptFor === "delayed") updateData.delayReason = reasonText.trim();
    if (showReasonPromptFor === "cancelled") updateData.cancellationReason = reasonText.trim();
    if (showReasonPromptFor === "blocked") updateData.blockedReason = reasonText.trim();
    if (showReasonPromptFor === "rejected") updateData.rejectedReason = reasonText.trim();
    updateTaskMutation.mutate(updateData);
    setShowReasonPromptFor(null);
    setReasonText("");
  };

  const handleAddTagSubmit = () => {
    const val = newTagText.trim();
    if (val) {
      const currentTags = task.tags || [];
      if (!currentTags.includes(val)) updateTaskMutation.mutate({ tags: [...currentTags, val] });
      setNewTagText("");
    }
  };

  const handleRemoveTag = (tagToRemove: string) => {
    updateTaskMutation.mutate({ tags: (task.tags || []).filter((tg) => tg !== tagToRemove) });
  };

  const handleAddChecklistItem = (e: React.FormEvent) => {
    e.preventDefault();
    const itemTitle = newChecklistItemTitle.trim();
    if (!itemTitle) return;
    updateTaskMutation.mutate({ checklist: [...(task.checklist || []), { title: itemTitle, isCompleted: false }] as any });
    setNewChecklistItemTitle("");
  };

  const handleToggleChecklistItem = (itemId: string | undefined, isCompleted: boolean) => {
    if (!itemId) return;
    updateTaskMutation.mutate({
      checklist: (task.checklist || []).map((item) => (item._id === itemId ? { ...item, isCompleted } : item)) as any,
    });
  };

  const handleRemoveChecklistItem = (itemId: string | undefined) => {
    if (!itemId) return;
    updateTaskMutation.mutate({ checklist: (task.checklist || []).filter((item) => item._id !== itemId) as any });
  };

  const handleTitleBlur = () => {
    if (title.trim().length >= 2 && title !== task.title) {
      updateTaskMutation.mutate({ title: title.trim() });
    } else if (title.trim().length < 2) {
      setTitle(task.title);
    }
  };

  const hasUnsavedDescription = isEditingDesc && (descDraft || "") !== (task.description || "");

  const handleSaveDescription = () => {
    const clean = isRichTextEmpty(descDraft) ? "" : sanitizeHtml(descDraft);
    if (clean !== (task.description || "")) {
      updateTaskMutation.mutate({ description: clean });
    }
    setDescDraft(clean);
    setIsEditingDesc(false);
  };

  const handleCancelDescription = () => {
    setDescDraft(task.description || "");
    setIsEditingDesc(false);
  };

  const handlePriorityChange = (val: Task["priority"]) => {
    if (val === priority) return;
    setPriority(val);
    updateTaskMutation.mutate({ priority: val });
  };

  const handleListChange = (val: string) => {
    setListId(val);
    const matchedList = allLists.find((l) => l._id === val);
    const status = matchedList ? matchedList.name.toLowerCase().replace(/\s+/g, "-") : "to-do";
    updateTaskMutation.mutate({ listId: val, status });
  };

  const commitDate = (field: "startDate" | "dueDate", val: string) => {
    if (val === toLocalInput(task[field])) return;
    if (val && !toPlausibleDate(val)) {
      useToastStore.getState().addToast(tr("السنة غير صحيحة، راجع التاريخ.", "That year isn't right. Check the date."), "warning");
      if (field === "startDate") setStartDate(toLocalInput(task.startDate));
      else setDueDate(toLocalInput(task.dueDate));
      return;
    }
    const start = field === "startDate" ? val : startDate;
    const end = field === "dueDate" ? val : dueDate;
    if (start && end && new Date(end).getTime() < new Date(start).getTime()) {
      useToastStore.getState().addToast(tr("النهاية لازم تكون بعد البداية.", "The due time must be after the start."), "warning");
      if (field === "startDate") setStartDate(toLocalInput(task.startDate));
      else setDueDate(toLocalInput(task.dueDate));
      return;
    }
    updateTaskMutation.mutate({ [field]: val ? new Date(val).toISOString() : null });
  };

  // People already on this task never need asking
  const onTaskIds = new Set<string>([
    ...assigneeIdsOf(task.assignees),
    ...((task.viewers || []) as unknown[]).map((v) => String(v)),
    String((task.reporterId as unknown as { _id?: string })?._id || task.reporterId || ""),
  ]);
  const isOutsider = (userId: string) => spaceAccess.isOutside(userId) && !onTaskIds.has(userId);

  /** Mentioning/assigning someone who can't see this space: ask first, then let them see this task. */
  const approveOutsider = async (person: MentionCandidate): Promise<boolean> => {
    if (!isOutsider(person._id)) return true;
    const ok = await confirmTaskAccess(person.fullName, spaceAccess.spaceName, isAr);
    if (!ok) return false;
    try {
      await taskflowService.grantTaskViewers(task._id, [person._id]);
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
      queryClient.invalidateQueries({ queryKey: ["workspaceTasks"] });
      useToastStore.getState().addToast(tr(`صار ${person.fullName} يقدر يشوف هالمهمة`, `${person.fullName} can now see this task`), "success");
      return true;
    } catch (err) {
      const message = (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message;
      useToastStore.getState().addToast(message || tr("تعذّر إعطاء الصلاحية", "Couldn't give access"), "error");
      return false;
    }
  };

  // Latest assignee IDs, kept between clicks so two quick picks don't overwrite each other
  // (the task prop only catches up after the optimistic update lands).
  const assigneeIdsRef = useRef<string[]>(assigneeIdsOf(task.assignees));
  useEffect(() => {
    assigneeIdsRef.current = assigneeIdsOf(task.assignees);
  }, [task.assignees]);

  const handleToggleAssignee = async (userId: string) => {
    if (!assigneeIdsRef.current.includes(userId)) {
      const person = memberCandidates.find((m) => m._id === userId);
      if (person && !(await approveOutsider(person))) return;
    }
    const currentAssigneeIds = assigneeIdsRef.current;
    const updatedIds = currentAssigneeIds.includes(userId)
      ? currentAssigneeIds.filter((id) => id !== userId)
      : [...currentAssigneeIds, userId];
    assigneeIdsRef.current = updatedIds;
    updateTaskMutation.mutate({ assignees: updatedIds });
  };

  // ---------- cover ----------
  const legacyCover = task.attachments?.find(
    (att) => att.url.startsWith("data:image/") || /\.(jpe?g|gif|png|webp)$/i.test(att.name)
  );
  const coverUrl = task.coverImage === undefined || task.coverImage === null ? legacyCover?.url || "" : task.coverImage;

  const uploadCover = async (file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      useToastStore.getState().addToast(tr("اختر ملف صورة (PNG, JPG, WEBP)", "Please choose an image file"), "warning");
      return;
    }
    setIsUploadingCover(true);
    try {
      const dataUrl = await readImageAsDataUrl(file, 1800, 0.85);
      await updateTaskMutation.mutateAsync({ coverImage: dataUrl });
    } catch {
      useToastStore.getState().addToast(t("taskModal.uploadCoverFailed"), "error");
    } finally {
      setIsUploadingCover(false);
    }
  };

  const removeCover = async () => {
    const confirmed = await useConfirmStore.getState().show({
      title: tr("إزالة صورة الغلاف", "Remove cover image"),
      message: tr("سيتم إزالة صورة الغلاف من هذه المهمة.", "The cover image will be removed from this task."),
      confirmText: tr("إزالة", "Remove"),
      cancelText: tr("إلغاء", "Cancel"),
    });
    if (confirmed) updateTaskMutation.mutate({ coverImage: "" });
  };

  // ---------- attachments ----------
  const handleFilesUpload = async (files: File[]) => {
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (images.length === 0) return;
    setIsUploading(true);
    try {
      const newAttachments: Attachment[] = [];
      for (const file of images) {
        const url = await readImageAsDataUrl(file, 2400, 0.9);
        newAttachments.push({ name: file.name, url, publicId: `b64-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, size: file.size });
      }
      await updateTaskMutation.mutateAsync({ attachments: [...(task.attachments || []), ...newAttachments] });
    } catch {
      useToastStore.getState().addToast(t("taskModal.uploadCoverFailed"), "error");
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteAttachment = async (publicId: string) => {
    setDeletingAttachmentId(publicId);
    try {
      const updatedAttachments = (task.attachments || []).filter((att) => (att.publicId || att.name) !== publicId);
      await updateTaskMutation.mutateAsync({ attachments: updatedAttachments });
    } finally {
      setDeletingAttachmentId(null);
    }
  };

  // ---------- comments ----------
  const handlePostComment = () => {
    if (isRichTextEmpty(commentHtml) || createCommentMutation.isPending) return;
    const content = sanitizeHtml(commentHtml);
    const memberIds = new Set(memberCandidates.map((m) => m._id));
    const mentions = extractMentionIds(content).filter((id) => memberIds.has(id));
    createCommentMutation.mutate({ content, mentions });
  };

  // ---------- time ----------
  const handleTimeEstimateBlur = () => {
    const val = Number(timeEstimate);
    if (!isNaN(val) && val >= 0 && val !== task.timeEstimate) {
      updateTaskMutation.mutate({ timeEstimate: val });
    }
  };

  const handleLogTimeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const hours = Number(logHours);
    if (isNaN(hours) || hours <= 0) {
      useToastStore.getState().addToast(tr("أدخل عدد ساعات صحيح", "Please enter a valid number of hours."), "warning");
      return;
    }
    const newLog = { userId: user!.id, hours, comment: logComment, date: new Date(logDate).toISOString() };
    updateTaskMutation.mutate({ loggedTime: [...(task.loggedTime || []), newLog] });
    setLogHours("");
    setLogComment("");
    setLogDate(new Date().toISOString().substring(0, 10));
  };

  const totalLoggedHours = (task.loggedTime || []).reduce((sum: number, l: any) => sum + (Number(l.hours) || 0), 0);

  // ---------- share & duplicate ----------
  const shareUrl = taskShareUrl(task._id);
  const copyLink = async () => {
    const ok = await copyToClipboard(shareUrl);
    if (ok) {
      useToastStore.getState().addToast(tr("تم نسخ رابط المهمة", "Task link copied"), "success");
    } else {
      useToastStore.getState().addToast(`${tr("تعذّر النسخ، انسخ الرابط يدويًا:", "Couldn't copy, copy it manually:")} ${shareUrl}`, "warning");
    }
  };
  const shareOnWhatsApp = () => {
    window.open(whatsappShareUrl(`${task.title}\n${shareUrl}`), "_blank", "noopener,noreferrer");
  };

  const duplicateMutation = useMutation({
    mutationFn: () => taskflowService.duplicateTask(task._id, `${title.trim() || task.title} ${tr("(نسخة)", "(copy)")}`),
    onSuccess: (copy) => {
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
      queryClient.invalidateQueries({ queryKey: ["workspaceTasks"] });
      useToastStore.getState().addToast(tr("تم إنشاء نسخة من المهمة — عدّل فيها كما تريد", "Task duplicated — edit the copy as you like"), "success");
      // Open the copy (it has its own link)
      const wsId = String((copy as any).workspaceId?._id || copy.workspaceId);
      const spId = String((copy as any).spaceId?._id || copy.spaceId);
      navigate(`/w/${wsId}/space/${spId}?task=${copy._id}`);
    },
    onError: (err: any) => {
      useToastStore.getState().addToast(err?.response?.data?.error?.message || tr("تعذّر تكرار المهمة", "Couldn't duplicate the task"), "error");
    },
  });

  const duplicateTask = async () => {
    if (hasUnsavedDescription) {
      useToastStore.getState().addToast(tr("احفظ تعديلات الوصف أولاً", "Save your description changes first"), "warning");
      return;
    }
    duplicateMutation.mutate();
  };

  // ---------- close handling ----------
  const requestClose = async () => {
    if (hasUnsavedDescription) {
      const discard = await useConfirmStore.getState().show({
        title: tr("تعديلات غير محفوظة", "Unsaved changes"),
        message: tr("لديك تعديلات على الوصف لم تُحفظ. هل تريد الخروج بدون حفظ؟", "You have unsaved description changes. Close without saving?"),
        confirmText: tr("خروج بدون حفظ", "Discard"),
        cancelText: tr("الرجوع", "Keep editing"),
      });
      if (!discard) return;
    }
    onClose();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (previewImageUrl) {
        setPreviewImageUrl(null);
        return;
      }
      if (isAssigneeMenuOpen) {
        setIsAssigneeMenuOpen(false);
        return;
      }
      if (document.querySelector("[data-mention-popup]")) return;
      requestClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    if (!isAssigneeMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!assigneeMenuRef.current?.contains(e.target as Node)) setIsAssigneeMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [isAssigneeMenuOpen]);

  const currentList = allLists.find((l) => l._id === listId);
  const overrideStatuses = ["blocked", "delayed", "cancelled", "rejected", "revision-requested"];
  const activeOverride = overrideStatuses.includes(task.status) ? task.status : "";
  const checklist = task.checklist || [];
  const completedChecklist = checklist.filter((i) => i.isCompleted).length;
  const checklistPct = checklist.length > 0 ? Math.round((completedChecklist / checklist.length) * 100) : 0;
  const isOverdue = !!task.dueDate && new Date(task.dueDate).getTime() < Date.now() && task.status !== "done";
  const commentCount = comments.length;
  const assignedIds = assigneeIdsOf(task.assignees);
  const filteredAssigneeMembers = memberCandidates.filter((m) =>
    !assigneeSearch.trim() ? true : `${m.fullName} ${m.email || ""} ${m.jobTitle || ""}`.toLowerCase().includes(assigneeSearch.toLowerCase())
  );

  const openProfile = (userId?: string) => {
    if (userId && onOpenProfile) onOpenProfile(userId);
  };

  return (
    <div
      className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 z-50"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={task.title}
        className="bg-white dark:bg-[#111014] border border-zinc-200 dark:border-zinc-800 w-full max-w-6xl rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col lg:flex-row h-[94vh] sm:h-[90vh] relative overflow-y-auto lg:overflow-hidden animate-fade-in"
      >
        {/* Close */}
        <button
          onClick={requestClose}
          title={tr("إغلاق (Esc)", "Close (Esc)")}
          className="absolute top-3 end-3 z-30 h-9 w-9 bg-black/50 hover:bg-black/70 backdrop-blur text-white rounded-full flex items-center justify-center transition-colors cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        {/* ================= MAIN COLUMN ================= */}
        <div className="flex-1 min-w-0 lg:overflow-y-auto">
          {/* Cover banner: click or drop an image to set it */}
          <div
            className={`relative w-full shrink-0 group transition-all ${coverUrl ? "h-44 sm:h-56" : "h-28"} ${
              isCoverDragOver ? "ring-4 ring-inset ring-purple-500" : ""
            }`}
            onDragOver={(e) => {
              if (Array.from(e.dataTransfer.items || []).some((it) => it.kind === "file")) {
                e.preventDefault();
                setIsCoverDragOver(true);
              }
            }}
            onDragLeave={() => setIsCoverDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsCoverDragOver(false);
              uploadCover(e.dataTransfer.files?.[0]);
            }}
          >
            {coverUrl ? (
              <>
                <img src={coverUrl} alt={tr("صورة الغلاف", "Cover image")} className="w-full h-full object-cover lg:rounded-ss-2xl" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-black/20" />
                <div className="absolute bottom-3 start-4 flex items-center gap-2 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={() => coverInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/90 hover:bg-white text-zinc-900 text-xs font-semibold shadow cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    {tr("تغيير الغلاف", "Change cover")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewImageUrl(coverUrl)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-black/60 hover:bg-black/80 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    {tr("عرض", "View")}
                  </button>
                  <button
                    type="button"
                    onClick={removeCover}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-black/60 hover:bg-red-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {tr("إزالة", "Remove")}
                  </button>
                </div>
              </>
            ) : (
              <button
                type="button"
                onClick={() => coverInputRef.current?.click()}
                className="absolute inset-0 w-full h-full flex flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-purple-100 via-zinc-50 to-zinc-100 dark:from-[#2a1747] dark:via-[#17111f] dark:to-[#111014] text-purple-700/80 dark:text-purple-200/70 hover:text-purple-700 dark:hover:text-purple-100 cursor-pointer lg:rounded-ss-2xl"
              >
                <span className="flex items-center gap-2 px-4 py-2 rounded-xl border border-dashed border-purple-400/50 bg-white/60 dark:bg-white/5 group-hover:border-purple-400 transition-colors">
                  <ImagePlus className="h-4.5 w-4.5" />
                  <span className="text-sm font-semibold">{tr("إضافة صورة غلاف", "Add a cover image")}</span>
                </span>
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">{tr("اضغط للرفع أو اسحب صورة هنا", "Click to upload or drop an image here")}</span>
              </button>
            )}
            {isUploadingCover && (
              <div className="absolute inset-0 bg-black/50 flex items-center justify-center gap-2 text-white text-sm font-semibold">
                <Loader2 className="h-5 w-5 animate-spin" />
                {tr("جارٍ رفع الغلاف...", "Uploading cover...")}
              </div>
            )}
            <input
              ref={coverInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                uploadCover(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </div>

          <div className="px-5 sm:px-8 pt-5 pb-10 space-y-7">
            {/* Breadcrumb + manager actions */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                <Layers className="h-3.5 w-3.5" />
                <span>{currentList?.name ? columnLabel(currentList.name, lang) : tr("مهمة", "Task")}</span>
                {isOverdue && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-500/10 text-red-600 dark:text-red-400 font-semibold">
                    <AlertTriangle className="h-3 w-3" />
                    {tr("متأخرة عن موعدها", "Overdue")}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={copyLink}
                  title={shareUrl}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 transition-colors cursor-pointer"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  {tr("نسخ الرابط", "Copy link")}
                </button>
                <button
                  type="button"
                  onClick={shareOnWhatsApp}
                  title={tr("مشاركة الرابط على واتساب", "Share the link on WhatsApp")}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-emerald-500/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10 transition-colors cursor-pointer"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  {tr("واتساب", "WhatsApp")}
                </button>
                {canDuplicate && (
                  <button
                    type="button"
                    onClick={duplicateTask}
                    disabled={duplicateMutation.isPending}
                    title={tr("إنشاء نسخة من المهمة برابط جديد", "Make a copy of this task with its own link")}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {duplicateMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CopyPlus className="h-3.5 w-3.5" />}
                    {tr("تكرار", "Duplicate")}
                  </button>
                )}
              {canModifyTask && (
                <>
                  <button
                    onClick={() => {
                      setIsTransferOpen(!isTransferOpen);
                      setIsRevisionOpen(false);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      isTransferOpen
                        ? "bg-purple-600 text-white border-purple-600"
                        : "border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/5"
                    }`}
                  >
                    <ArrowRightLeft className="h-3.5 w-3.5" />
                    {tr("نقل لقسم آخر", "Transfer")}
                  </button>
                  <button
                    onClick={() => {
                      setIsRevisionOpen(!isRevisionOpen);
                      setIsTransferOpen(false);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      isRevisionOpen
                        ? "bg-amber-500 text-white border-amber-500"
                        : "border-amber-500/40 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10"
                    }`}
                  >
                    <MessageSquareWarning className="h-3.5 w-3.5" />
                    {tr("طلب تعديل من العميل", "Client revision")}
                  </button>
                </>
              )}
              </div>
            </div>

            {/* Transfer panel */}
            {canModifyTask && isTransferOpen && (
              <div className="rounded-xl border border-purple-500/30 bg-purple-500/5 p-4 space-y-3 animate-fade-in">
                <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">{tr("نقل المهمة إلى مكان آخر", "Move this task somewhere else")}</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    { label: tr("مساحة العمل", "Workspace"), value: targetWorkspaceId, set: setTargetWorkspaceId, options: workspaces },
                    { label: tr("القسم", "Space"), value: targetSpaceId, set: setTargetSpaceId, options: spaces },
                    { label: tr("العمود", "Column"), value: targetListId, set: setTargetListId, options: lists },
                  ].map((field) => (
                    <label key={field.label} className="space-y-1 block">
                      <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">{field.label}</span>
                      <select
                        value={field.value}
                        onChange={(e) => field.set(e.target.value)}
                        className="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg px-2.5 py-2 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:border-purple-500"
                      >
                        {(field.options as any[]).map((o: any) => (
                          <option key={o._id} value={o._id}>
                            {field.options === lists ? columnLabel(o.name, lang) : o.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    onClick={() => setIsTransferOpen(false)}
                    className="px-3 py-1.5 rounded-lg text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer"
                  >
                    {tr("إلغاء", "Cancel")}
                  </button>
                  <button
                    onClick={() => {
                      const selList = lists.find((l: any) => l._id === targetListId);
                      const statusName = selList ? selList.name.toLowerCase().replace(/\s+/g, "-") : "to-do";
                      moveTaskMutation.mutate({ workspaceId: targetWorkspaceId, spaceId: targetSpaceId, listId: targetListId, status: statusName });
                    }}
                    disabled={moveTaskMutation.isPending || !targetListId}
                    className="inline-flex items-center gap-2 px-4 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                  >
                    {moveTaskMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                    {tr("تأكيد النقل", "Confirm transfer")}
                  </button>
                </div>
              </div>
            )}

            {/* Revision panel */}
            {canModifyTask && isRevisionOpen && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-3 animate-fade-in">
                <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">{tr("طلب تعديل من العميل", "Request a client revision")}</p>
                <textarea
                  rows={3}
                  placeholder={tr("اكتب المطلوب تعديله بالتفصيل...", "Describe what the client wants changed...")}
                  value={revisionNotesText}
                  onChange={(e) => setRevisionNotesText(e.target.value)}
                  className="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg p-2.5 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:border-amber-500"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1 block">
                    <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">{tr("إسناد إلى", "Reassign to")}</span>
                    <select
                      value={revisionAssigneeId}
                      onChange={(e) => setRevisionAssigneeId(e.target.value)}
                      className="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg px-2.5 py-2 text-sm text-zinc-900 dark:text-zinc-100 outline-none"
                    >
                      <option value="">{tr("بدون تغيير", "No reassignment")}</option>
                      {memberCandidates.map((m) => (
                        <option key={m._id} value={m._id}>
                          {m.fullName}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1 block">
                    <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">{tr("نقل إلى العمود", "Move to column")}</span>
                    <select
                      value={revisionListId}
                      onChange={(e) => setRevisionListId(e.target.value)}
                      className="w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg px-2.5 py-2 text-sm text-zinc-900 dark:text-zinc-100 outline-none"
                    >
                      {allLists.map((l: any) => (
                        <option key={l._id} value={l._id}>
                          {columnLabel(l.name, lang)}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    onClick={() => setIsRevisionOpen(false)}
                    className="px-3 py-1.5 rounded-lg text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer"
                  >
                    {tr("إلغاء", "Cancel")}
                  </button>
                  <button
                    onClick={() => {
                      if (!revisionNotesText.trim()) {
                        useToastStore.getState().addToast(tr("اكتب تفاصيل التعديل المطلوب أولاً", "Please describe the revision first"), "warning");
                        return;
                      }
                      requestRevisionMutation.mutate({
                        notes: revisionNotesText.trim(),
                        assigneeId: revisionAssigneeId || undefined,
                        listId: revisionListId || undefined,
                      });
                    }}
                    disabled={requestRevisionMutation.isPending}
                    className="inline-flex items-center gap-2 px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                  >
                    {requestRevisionMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                    {tr("إرسال الطلب", "Send request")}
                  </button>
                </div>
              </div>
            )}

            {/* Revision Warning Banner */}
            {task.needsRevision && task.revisionNotes && task.revisionNotes.length > 0 && (
              <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4 space-y-1.5">
                <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 font-semibold text-sm">
                  <Shield className="h-4 w-4" />
                  <span>{tr("العميل طلب تعديلات", "Client revision requested")}</span>
                </div>
                <p className="text-sm text-zinc-700 dark:text-zinc-200 whitespace-pre-wrap">{task.revisionNotes[task.revisionNotes.length - 1].notes}</p>
                <p className="text-xs text-zinc-500">{formatDateTime(task.revisionNotes[task.revisionNotes.length - 1].createdAt, lang)}</p>
              </div>
            )}

            {/* Title */}
            <textarea
              value={title}
              rows={1}
              onChange={(e) => setTitle(e.target.value.replace(/\n/g, " "))}
              onBlur={handleTitleBlur}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  (e.target as HTMLTextAreaElement).blur();
                }
              }}
              aria-label={t("taskModal.taskTitleLabel")}
              className="w-full resize-none overflow-hidden text-2xl sm:text-[28px] leading-snug font-bold text-zinc-900 dark:text-white bg-transparent rounded-lg px-2 -mx-2 py-1 hover:bg-zinc-100 dark:hover:bg-white/5 focus:bg-zinc-100 dark:focus:bg-white/5 outline-none transition-colors field-sizing-content"
            />

            {/* Properties */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-0.5 -mt-2">
              <PropertyRow icon={<CircleDot className="h-4 w-4" />} label={tr("الحالة", "Status")}>
                <div className="relative">
                  <span className={`absolute top-1/2 -translate-y-1/2 start-3 h-2.5 w-2.5 rounded-full ${statusMeta(task.status, lang).dot}`} />
                  <select value={listId} onChange={(e) => handleListChange(e.target.value)} className={`${inputBase} ps-8 appearance-none font-medium`}>
                    {allLists.map((l) => (
                      <option key={l._id} value={l._id}>
                        {columnLabel(l.name, lang)}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute top-1/2 -translate-y-1/2 end-2.5 h-4 w-4 text-zinc-400" />
                </div>
              </PropertyRow>

              <PropertyRow icon={<Flag className="h-4 w-4" />} label={tr("الأهمية", "Priority")}>
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {PRIORITIES.map((p) => {
                    const meta = priorityMeta(p, lang);
                    const selected = priority === p;
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => handlePriorityChange(p)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                          selected ? meta.active : "border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/5"
                        }`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
                        {meta.label}
                      </button>
                    );
                  })}
                </div>
              </PropertyRow>

              <PropertyRow icon={<Users className="h-4 w-4" />} label={tr("المسؤولون", "Assignees")}>
                <div className="relative" ref={assigneeMenuRef}>
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {(task.assignees || []).map((a) => (
                      <span
                        key={a._id}
                        className="group inline-flex items-center gap-1.5 ps-1 pe-1.5 py-0.5 rounded-full bg-zinc-100 dark:bg-white/5 border border-zinc-200 dark:border-zinc-800"
                      >
                        <button type="button" onClick={() => openProfile(a._id)} className="inline-flex items-center gap-1.5 cursor-pointer" title={tr("عرض الملف الشخصي", "View profile")}>
                          <UserAvatar name={a.fullName} url={a.avatarUrl} seed={a._id} size="xs" />
                          <span className="text-xs font-medium text-zinc-800 dark:text-zinc-200 max-w-32 truncate">{a.fullName}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleAssignee(a._id)}
                          className="text-zinc-400 hover:text-red-500 cursor-pointer"
                          title={tr("إزالة", "Remove")}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                    <button
                      type="button"
                      onClick={() => setIsAssigneeMenuOpen((o) => !o)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-dashed border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:border-purple-500 hover:text-purple-600 dark:hover:text-purple-300 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {(task.assignees || []).length === 0 ? tr("إسناد لشخص", "Assign") : tr("إضافة", "Add")}
                    </button>
                  </div>
                  {isAssigneeMenuOpen && (
                    <div className="absolute z-40 top-full mt-2 start-0 w-72 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-2xl p-2">
                      <div className="relative mb-1.5">
                        <Search className="absolute top-1/2 -translate-y-1/2 start-2.5 h-4 w-4 text-zinc-400" />
                        <input
                          autoFocus
                          value={assigneeSearch}
                          onChange={(e) => setAssigneeSearch(e.target.value)}
                          placeholder={tr("ابحث عن عضو...", "Search members...")}
                          className="w-full ps-8 pe-2 py-2 rounded-lg bg-zinc-100 dark:bg-zinc-950 border border-transparent focus:border-purple-500 text-sm text-zinc-900 dark:text-zinc-100 outline-none"
                        />
                      </div>
                      <div className="max-h-64 overflow-y-auto">
                        {filteredAssigneeMembers.length === 0 && (
                          <p className="text-xs text-zinc-500 text-center py-4">{tr("لا يوجد أعضاء مطابقون", "No matching members")}</p>
                        )}
                        {filteredAssigneeMembers.map((m) => {
                          const isAssigned = assignedIds.includes(m._id);
                          return (
                            <button
                              key={m._id}
                              type="button"
                              onClick={() => void handleToggleAssignee(m._id)}
                              className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-lg text-start hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer"
                            >
                              <UserAvatar name={m.fullName} url={m.avatarUrl} seed={m._id} size="sm" />
                              <span className="flex-1 min-w-0">
                                <span className="block text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">{m.fullName}</span>
                                <span className="block text-[11px] text-zinc-500 truncate">{m.jobTitle || m.email}</span>
                              </span>
                              {!isAssigned && isOutsider(m._id) && (
                                <span className="shrink-0 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                                  {tr("خارج المساحة", "Outside space")}
                                </span>
                              )}
                              <span
                                className={`h-5 w-5 rounded-md border flex items-center justify-center ${
                                  isAssigned ? "bg-purple-600 border-purple-600 text-white" : "border-zinc-300 dark:border-zinc-600"
                                }`}
                              >
                                {isAssigned && <Check className="h-3.5 w-3.5" />}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </PropertyRow>

              <PropertyRow icon={<AlertTriangle className="h-4 w-4" />} label={tr("حالة خاصة", "Flag")}>
                <div className="relative">
                  <select
                    value={activeOverride}
                    onChange={(e) => handleStatusOverrideChange(e.target.value)}
                    className={`${inputBase} appearance-none ${activeOverride ? "font-semibold text-orange-600 dark:text-orange-400" : "text-zinc-500 dark:text-zinc-400"}`}
                  >
                    <option value="">{tr("لا يوجد (حسب العمود)", "None (follows column)")}</option>
                    {overrideStatuses.map((s) => (
                      <option key={s} value={s}>
                        {statusMeta(s, lang).label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute top-1/2 -translate-y-1/2 end-2.5 h-4 w-4 text-zinc-400" />
                </div>
              </PropertyRow>

              {/* Full width so the time fits next to the date */}
              <div className="md:col-span-2">
                <PropertyRow icon={<CalendarDays className="h-4 w-4" />} label={tr("البداية", "Starts")}>
                  <input
                    type="datetime-local"
                    value={startDate}
                    min={TASK_DATE_MIN}
                    max={TASK_DATE_MAX}
                    onChange={(e) => setStartDate(e.target.value)}
                    onBlur={(e) => commitDate("startDate", e.target.value)}
                    className={`${inputBase} sm:max-w-64 dark:[color-scheme:dark]`}
                  />
                </PropertyRow>
              </div>

              <div className="md:col-span-2">
                <PropertyRow icon={<CalendarDays className="h-4 w-4" />} label={tr("النهاية (التسليم)", "Due")}>
                  <input
                    type="datetime-local"
                    value={dueDate}
                    min={startDate || TASK_DATE_MIN}
                    max={TASK_DATE_MAX}
                    onChange={(e) => setDueDate(e.target.value)}
                    onBlur={(e) => commitDate("dueDate", e.target.value)}
                    className={`${inputBase} sm:max-w-64 dark:[color-scheme:dark] ${isOverdue ? "text-red-600 dark:text-red-400 font-semibold" : ""}`}
                  />
                </PropertyRow>
              </div>

              <div className="md:col-span-2">
                <PropertyRow icon={<Tag className="h-4 w-4" />} label={tr("الوسوم", "Tags")}>
                  <div className="flex flex-wrap gap-1.5 items-center pt-0.5">
                    {(task.tags || []).map((tag: string) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 text-xs font-medium ps-2.5 pe-1.5 py-1 rounded-lg bg-purple-500/10 text-purple-700 dark:text-purple-300 border border-purple-500/20"
                      >
                        {tag}
                        <button type="button" onClick={() => handleRemoveTag(tag)} className="text-purple-400 hover:text-red-500 cursor-pointer" title={tr("حذف", "Remove")}>
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                    <input
                      type="text"
                      placeholder={tr("+ أضف وسماً واضغط Enter", "+ Add tag, press Enter")}
                      value={newTagText}
                      onChange={(e) => setNewTagText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddTagSubmit();
                        }
                      }}
                      onBlur={handleAddTagSubmit}
                      className="min-w-40 flex-1 bg-transparent px-2 py-1 text-xs text-zinc-800 dark:text-zinc-200 placeholder:text-zinc-400 outline-none rounded-lg hover:bg-zinc-100 dark:hover:bg-white/5 focus:bg-zinc-100 dark:focus:bg-white/5"
                    />
                  </div>
                </PropertyRow>
              </div>
            </div>

            {/* Reason prompt for override flags */}
            {showReasonPromptFor && (
              <div className="rounded-xl border border-orange-500/30 bg-orange-500/5 p-4 space-y-2 animate-fade-in">
                <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">
                  {tr(`سبب تحويل المهمة إلى «${statusMeta(showReasonPromptFor, "ar").label}»`, `Why is this task “${statusMeta(showReasonPromptFor, "en").label}”?`)}
                </p>
                <div className="flex gap-2">
                  <input
                    autoFocus
                    type="text"
                    value={reasonText}
                    onChange={(e) => setReasonText(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && submitStatusOverride()}
                    placeholder={tr("اكتب السبب...", "Type the reason...")}
                    className="flex-1 px-3 py-2 text-sm bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg outline-none focus:border-orange-500 text-zinc-900 dark:text-zinc-100"
                  />
                  <button
                    type="button"
                    onClick={submitStatusOverride}
                    disabled={!reasonText.trim()}
                    className="px-4 py-2 bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white rounded-lg text-sm font-semibold cursor-pointer"
                  >
                    {tr("تأكيد", "Confirm")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowReasonPromptFor(null)}
                    className="px-3 py-2 rounded-lg text-sm text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer"
                  >
                    {tr("إلغاء", "Cancel")}
                  </button>
                </div>
              </div>
            )}

            {(task.delayReason || task.cancellationReason || task.blockedReason || task.rejectedReason) && (
              <div className="rounded-xl bg-zinc-50 dark:bg-white/[0.03] border border-zinc-200 dark:border-zinc-800 p-3.5 space-y-1.5 text-sm">
                {task.delayReason && (
                  <p>
                    <span className="font-semibold text-orange-600 dark:text-orange-400">{tr("سبب التأخير: ", "Delay reason: ")}</span>
                    <span className="text-zinc-700 dark:text-zinc-300">{task.delayReason}</span>
                  </p>
                )}
                {task.cancellationReason && (
                  <p>
                    <span className="font-semibold text-red-600 dark:text-red-400">{tr("سبب الإلغاء: ", "Cancellation reason: ")}</span>
                    <span className="text-zinc-700 dark:text-zinc-300">{task.cancellationReason}</span>
                  </p>
                )}
                {task.blockedReason && (
                  <p>
                    <span className="font-semibold text-zinc-600 dark:text-zinc-300">{tr("سبب التعطيل: ", "Blocked reason: ")}</span>
                    <span className="text-zinc-700 dark:text-zinc-300">{task.blockedReason}</span>
                  </p>
                )}
                {task.rejectedReason && (
                  <p>
                    <span className="font-semibold text-red-600 dark:text-red-400">{tr("سبب الرفض: ", "Rejection reason: ")}</span>
                    <span className="text-zinc-700 dark:text-zinc-300">{task.rejectedReason}</span>
                  </p>
                )}
              </div>
            )}

            {/* Description */}
            <section>
              <SectionTitle
                icon={<PenLine className="h-4 w-4" />}
                title={tr("الوصف", "Description")}
                extra={
                  !isEditingDesc && !isRichTextEmpty(task.description) ? (
                    <button
                      type="button"
                      onClick={() => setIsEditingDesc(true)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold text-purple-700 dark:text-purple-300 hover:bg-purple-500/10 cursor-pointer"
                    >
                      <PenLine className="h-3.5 w-3.5" />
                      {tr("تعديل", "Edit")}
                    </button>
                  ) : null
                }
              />
              {isEditingDesc ? (
                <div className="space-y-2.5">
                  <RichTextEditor
                    value={descDraft}
                    onChange={setDescDraft}
                    members={memberCandidates}
                    isOutside={isOutsider}
                    canMention={approveOutsider}
                    autoFocus
                    minHeight={200}
                    maxHeight={520}
                    onSubmit={handleSaveDescription}
                    placeholder={tr(
                      "اكتب تفاصيل المهمة... استخدم @ لعمل منشن، والصق الصور مباشرة (Ctrl+V)",
                      "Describe the task... type @ to mention someone, paste images with Ctrl+V"
                    )}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">{tr("Ctrl+Enter للحفظ", "Ctrl+Enter to save")}</span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={handleCancelDescription}
                        className="px-4 py-1.5 rounded-lg text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/5 cursor-pointer"
                      >
                        {tr("إلغاء", "Cancel")}
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveDescription}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-sm font-semibold cursor-pointer"
                      >
                        <Check className="h-4 w-4" />
                        {tr("حفظ الوصف", "Save description")}
                      </button>
                    </div>
                  </div>
                </div>
              ) : isRichTextEmpty(task.description) ? (
                <button
                  type="button"
                  onClick={() => setIsEditingDesc(true)}
                  className="w-full text-start px-4 py-5 rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 text-sm text-zinc-400 dark:text-zinc-500 hover:border-purple-500 hover:text-purple-600 dark:hover:text-purple-300 cursor-text transition-colors"
                >
                  {tr("أضف وصفاً للمهمة... (عناوين، قوائم، روابط، صور ومنشن)", "Add a description... (headings, lists, links, images and mentions)")}
                </button>
              ) : (
                <div
                  onDoubleClick={() => setIsEditingDesc(true)}
                  className="rounded-xl px-1 py-1 -mx-1 max-h-[560px] overflow-y-auto"
                  title={tr("دبل كليك للتعديل", "Double-click to edit")}
                >
                  <RichTextContent
                    value={task.description}
                    className="text-[15px]"
                    onImageClick={setPreviewImageUrl}
                    onMentionClick={openProfile}
                    currentUserId={user?.id}
                  />
                </div>
              )}
            </section>

            {/* Checklist */}
            <section>
              <SectionTitle
                icon={<ListChecks className="h-4 w-4" />}
                title={tr("المهام الفرعية", "Subtasks")}
                extra={
                  checklist.length > 0 ? (
                    <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                      {completedChecklist}/{checklist.length} · {checklistPct}%
                    </span>
                  ) : null
                }
              />
              {checklist.length > 0 && (
                <div className="w-full bg-zinc-100 dark:bg-zinc-800 h-1.5 rounded-full overflow-hidden mb-3">
                  <div className="bg-emerald-500 h-full rounded-full transition-all duration-300" style={{ width: `${checklistPct}%` }} />
                </div>
              )}
              <div className="space-y-1">
                {checklist.map((item: any) => (
                  <div key={item._id} className="flex items-center gap-2 group px-2 py-1.5 rounded-lg hover:bg-zinc-50 dark:hover:bg-white/[0.03]">
                    <label className="flex items-center gap-2.5 cursor-pointer select-none text-sm flex-1 min-w-0">
                      <input
                        type="checkbox"
                        checked={item.isCompleted}
                        onChange={() => handleToggleChecklistItem(item._id, !item.isCompleted)}
                        className="h-4 w-4 rounded accent-purple-600 cursor-pointer shrink-0"
                      />
                      <span className={item.isCompleted ? "line-through text-zinc-400 dark:text-zinc-500" : "text-zinc-800 dark:text-zinc-200"}>{item.title}</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => handleRemoveChecklistItem(item._id)}
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 text-zinc-400 hover:text-red-500 transition-opacity cursor-pointer"
                      title={tr("حذف", "Delete")}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <form onSubmit={handleAddChecklistItem} className="flex gap-2 items-center mt-2">
                <input
                  type="text"
                  value={newChecklistItemTitle}
                  onChange={(e) => setNewChecklistItemTitle(e.target.value)}
                  placeholder={tr("أضف مهمة فرعية واضغط Enter...", "Add a subtask and press Enter...")}
                  className="flex-1 bg-zinc-50 dark:bg-white/[0.03] border border-zinc-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-sm focus:border-purple-500 text-zinc-900 dark:text-zinc-100 outline-none"
                />
                <button
                  type="submit"
                  disabled={!newChecklistItemTitle.trim()}
                  className="px-3.5 py-2 bg-zinc-900 dark:bg-white/10 hover:bg-zinc-800 dark:hover:bg-white/15 disabled:opacity-40 text-white rounded-lg text-sm font-semibold cursor-pointer"
                >
                  {tr("إضافة", "Add")}
                </button>
              </form>
            </section>

            {/* Attachments */}
            <section>
              <SectionTitle
                icon={<Paperclip className="h-4 w-4" />}
                title={tr("المرفقات", "Attachments")}
                extra={
                  (task.attachments || []).length > 0 ? (
                    <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">{(task.attachments || []).length}</span>
                  ) : null
                }
              />
              <div
                className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  handleFilesUpload(Array.from(e.dataTransfer.files || []));
                }}
              >
                {(task.attachments || []).map((att, idx) => {
                  const uniqueId = att.publicId || att.name || `b64-${idx}`;
                  const isDeleting = deletingAttachmentId === uniqueId;
                  const isCover = coverUrl && coverUrl === att.url;
                  return (
                    <div
                      key={uniqueId}
                      className="group relative aspect-[4/3] rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900"
                    >
                      <img
                        src={att.url}
                        alt={att.name}
                        onClick={() => !isDeleting && setPreviewImageUrl(att.url)}
                        className="w-full h-full object-cover cursor-zoom-in"
                      />
                      {isCover && (
                        <span className="absolute top-1.5 start-1.5 px-1.5 py-0.5 rounded-md bg-purple-600 text-white text-[10px] font-semibold">{tr("الغلاف", "Cover")}</span>
                      )}
                      <div className="absolute inset-x-0 bottom-0 p-1.5 bg-gradient-to-t from-black/80 to-transparent flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                        <span className="flex-1 min-w-0 text-[11px] text-white truncate px-1">{att.name}</span>
                        {!isCover && (
                          <button
                            type="button"
                            onClick={() => updateTaskMutation.mutate({ coverImage: att.url })}
                            className="p-1 rounded-md bg-white/20 hover:bg-white/30 text-white cursor-pointer"
                            title={tr("تعيين كغلاف", "Set as cover")}
                          >
                            <ImagePlus className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            const confirmed = await useConfirmStore.getState().show({
                              title: tr("حذف المرفق", "Delete attachment"),
                              message: tr("هل أنت متأكد من حذف هذا المرفق؟", "Are you sure you want to delete this attachment?"),
                              confirmText: tr("حذف", "Delete"),
                              cancelText: tr("إلغاء", "Cancel"),
                            });
                            if (confirmed) handleDeleteAttachment(uniqueId);
                          }}
                          className="p-1 rounded-md bg-red-600/90 hover:bg-red-600 text-white cursor-pointer"
                          title={tr("حذف", "Delete")}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {isDeleting && (
                        <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                          <Loader2 className="h-5 w-5 animate-spin text-white" />
                        </div>
                      )}
                    </div>
                  );
                })}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploading}
                  className="aspect-[4/3] rounded-xl border-2 border-dashed border-zinc-300 dark:border-zinc-700 hover:border-purple-500 text-zinc-400 hover:text-purple-600 dark:hover:text-purple-300 flex flex-col items-center justify-center gap-1.5 text-xs font-medium cursor-pointer transition-colors"
                >
                  {isUploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
                  {isUploading ? tr("جارٍ الرفع...", "Uploading...") : tr("إضافة صور", "Add images")}
                </button>
                <input
                  type="file"
                  ref={fileInputRef}
                  accept="image/*"
                  multiple
                  onChange={(e) => {
                    handleFilesUpload(Array.from(e.target.files || []));
                    e.target.value = "";
                  }}
                  className="hidden"
                />
              </div>
            </section>

            {/* Time & performance (collapsible) */}
            <section className="rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
              <button
                type="button"
                onClick={() => setIsTimeSectionOpen((o) => !o)}
                className="w-full flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-zinc-50 dark:bg-white/[0.02] hover:bg-zinc-100 dark:hover:bg-white/[0.04] cursor-pointer"
              >
                <span className="flex items-center gap-2 text-sm font-semibold text-zinc-800 dark:text-zinc-100">
                  <Timer className="h-4 w-4 text-zinc-400" />
                  {tr("الوقت والأداء", "Time & performance")}
                </span>
                <span className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                  {isThisTaskTracked && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-500/15 text-purple-700 dark:text-purple-300 font-semibold tabular-nums">
                      <span className="h-1.5 w-1.5 rounded-full bg-purple-500 animate-pulse" />
                      {elapsedStr}
                    </span>
                  )}
                  <span>
                    {tr("المسجّل", "Logged")}: <b className="text-zinc-700 dark:text-zinc-200">{totalLoggedHours.toFixed(1)}{tr("س", "h")}</b>
                  </span>
                  {task.timeEstimate ? (
                    <span>
                      · {tr("التقدير", "Estimate")}: <b className="text-zinc-700 dark:text-zinc-200">{task.timeEstimate}{tr("س", "h")}</b>
                    </span>
                  ) : null}
                  <ChevronDown className={`h-4 w-4 transition-transform ${isTimeSectionOpen ? "rotate-180" : ""}`} />
                </span>
              </button>

              {isTimeSectionOpen && (
                <div className="p-4 space-y-5">
                  {/* Timer */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
                      <Clock className={`h-4 w-4 ${isThisTaskTracked && !tracker.isPaused ? "text-purple-500 animate-pulse" : "text-zinc-400"}`} />
                      <span className="font-medium">
                        {isThisTaskTracked ? (tracker.isPaused ? tr("المؤقت متوقف مؤقتاً", "Timer paused") : tr("المؤقت يعمل", "Timer running")) : tr("مؤقت العمل", "Work timer")}
                      </span>
                      {isThisTaskTracked && <span className="font-semibold tabular-nums text-purple-700 dark:text-purple-300">{elapsedStr}</span>}
                    </div>
                    <div className="flex gap-2">
                      {isThisTaskTracked ? (
                        <>
                          {tracker.isPaused ? (
                            <button type="button" onClick={tracker.resume} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold cursor-pointer">
                              <Play className="h-3.5 w-3.5" />
                              {tr("استئناف", "Resume")}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={tracker.pause}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-100 text-xs font-semibold cursor-pointer"
                            >
                              <Pause className="h-3.5 w-3.5" />
                              {tr("إيقاف مؤقت", "Pause")}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              const totalSec = tracker.stop();
                              const hoursDecimal = Math.max(0.01, Number((totalSec / 3600).toFixed(2)));
                              setLogHours(hoursDecimal.toString());
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                          >
                            <Square className="h-3.5 w-3.5" />
                            {tr("إيقاف وتسجيل", "Stop & log")}
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => tracker.start(task._id, task.title)}
                          disabled={tracker.activeTaskId !== null}
                          title={tracker.activeTaskId !== null ? tr("يوجد مؤقت آخر يعمل", "Another timer is running") : ""}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                        >
                          <Play className="h-3.5 w-3.5" />
                          {tr("ابدأ المؤقت", "Start timer")}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Estimate + log */}
                  <div className="grid grid-cols-1 md:grid-cols-[auto_1fr] gap-4 items-end">
                    <label className="space-y-1 block">
                      <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">{tr("الوقت المقدّر (ساعات)", "Estimate (hours)")}</span>
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        value={timeEstimate === 0 ? "" : timeEstimate}
                        onChange={(e) => setTimeEstimate(e.target.value === "" ? 0 : Number(e.target.value))}
                        onBlur={handleTimeEstimateBlur}
                        placeholder="0"
                        className="w-28 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 py-2 px-3 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:border-purple-500"
                      />
                    </label>
                    <form onSubmit={handleLogTimeSubmit} className="space-y-1">
                      <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 block">{tr("تسجيل وقت عمل", "Log work time")}</span>
                      <div className="flex flex-wrap gap-2">
                        <input
                          type="number"
                          min="0.1"
                          step="0.1"
                          placeholder={tr("ساعات", "Hours")}
                          required
                          value={logHours}
                          onChange={(e) => setLogHours(e.target.value)}
                          className="w-24 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 py-2 px-3 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:border-purple-500"
                        />
                        <input
                          type="date"
                          value={logDate}
                          onChange={(e) => setLogDate(e.target.value)}
                          className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 py-2 px-3 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:border-purple-500"
                        />
                        <input
                          type="text"
                          placeholder={tr("ملاحظة (اختياري)", "Note (optional)")}
                          value={logComment}
                          onChange={(e) => setLogComment(e.target.value)}
                          className="flex-1 min-w-32 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 py-2 px-3 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:border-purple-500"
                        />
                        <button type="submit" className="px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-sm font-semibold cursor-pointer">
                          {tr("تسجيل", "Log")}
                        </button>
                      </div>
                    </form>
                  </div>

                  {/* Logs */}
                  {(task.loggedTime || []).length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">{tr("سجل الأوقات", "Time entries")}</p>
                      <div className="divide-y divide-zinc-100 dark:divide-zinc-800 rounded-lg border border-zinc-200 dark:border-zinc-800 max-h-48 overflow-y-auto">
                        {(task.loggedTime || []).map((log: any, idx: number) => {
                          const member = memberCandidates.find((m) => m._id === (log.userId?._id || log.userId));
                          return (
                            <div key={idx} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                              <div className="flex items-center gap-2 min-w-0">
                                <UserAvatar name={member?.fullName || "?"} url={member?.avatarUrl} seed={member?._id} size="xs" />
                                <span className="font-medium text-zinc-800 dark:text-zinc-200 truncate">{member?.fullName || tr("مستخدم محذوف", "Deleted user")}</span>
                                {log.comment && <span className="text-xs text-zinc-500 truncate">— {log.comment}</span>}
                              </div>
                              <div className="flex items-center gap-3 shrink-0 text-xs">
                                <span className="font-semibold text-purple-700 dark:text-purple-300">
                                  {log.hours}
                                  {tr("س", "h")}
                                </span>
                                <span className="text-zinc-400">{log.date ? new Date(log.date).toLocaleDateString(isAr ? "ar-EG" : "en-US") : ""}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Stage timing */}
                  <div>
                    <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-2">
                      {tr("الوقت في كل مرحلة (يُحسب تلقائياً)", "Time per stage (calculated automatically)")}
                    </p>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                      {[
                        { label: tr("في الانتظار", "In queue"), value: task.timeInQueueMs },
                        { label: tr("قيد التنفيذ", "In progress"), value: task.timeInProgressMs },
                        { label: tr("في المراجعة", "In review"), value: task.timeInReviewMs },
                        { label: tr("الدورة كاملة", "Total cycle"), value: task.totalCycleTimeMs, accent: true },
                      ].map((s) => (
                        <div key={s.label} className="rounded-lg border border-zinc-200 dark:border-zinc-800 px-3 py-2">
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">{s.label}</p>
                          <p className={`text-sm font-semibold tabular-nums ${s.accent ? "text-purple-700 dark:text-purple-300" : "text-zinc-900 dark:text-zinc-100"}`}>
                            {formatMsToHoursMinutes(s.value || 0)}
                          </p>
                        </div>
                      ))}
                    </div>
                    {task.statusHistory && task.statusHistory.length > 0 && (
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-2">
                        {tr("دخلت المرحلة الحالية: ", "Entered current stage: ")}
                        <span className="text-zinc-700 dark:text-zinc-300">{formatDateTime(task.statusHistory[task.statusHistory.length - 1].enteredAt, lang)}</span>
                      </p>
                    )}
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>

        {/* ================= SIDE COLUMN: comments & activity ================= */}
        <aside className="w-full lg:w-[400px] shrink-0 border-t lg:border-t-0 lg:border-s border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-[#0c0b0f] flex flex-col lg:h-full min-h-[480px]">
          <div className="px-4 pt-4 pb-3 pe-14 border-b border-zinc-200 dark:border-zinc-800 shrink-0">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-800 dark:text-zinc-100 mb-3">
              <MessageSquare className="h-4 w-4 text-zinc-400" />
              {tr("التعليقات والنشاط", "Comments & activity")}
            </h3>
            <div className="inline-flex p-0.5 rounded-lg bg-zinc-200/70 dark:bg-white/5 text-xs font-medium">
              {[
                { id: "all", label: tr("الكل", "All") },
                { id: "comments", label: `${tr("التعليقات", "Comments")}${commentCount ? ` (${commentCount})` : ""}` },
                { id: "activity", label: tr("النشاط", "Activity") },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFeedFilter(f.id as any)}
                  className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
                    feedFilter === f.id ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm" : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 max-h-[60vh] lg:max-h-none">
            {isLoadingComments || isLoadingActivities ? (
              <div className="flex justify-center py-10">
                <Loader2 className="h-5 w-5 animate-spin text-zinc-400" />
              </div>
            ) : visibleFeed.length === 0 ? (
              <div className="text-center py-10 px-4">
                <MessageSquare className="h-8 w-8 mx-auto text-zinc-300 dark:text-zinc-700 mb-2" />
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  {feedFilter === "activity" ? tr("لا يوجد نشاط بعد", "No activity yet") : tr("لا توجد تعليقات بعد. ابدأ النقاش!", "No comments yet. Start the conversation!")}
                </p>
              </div>
            ) : (
              visibleFeed.map((item: any) =>
                item.itemType === "comment" ? (
                  <div key={`c-${item._id}`} className="flex gap-2.5 items-start">
                    <button type="button" onClick={() => openProfile(item.userId?._id)} className="shrink-0 cursor-pointer">
                      <UserAvatar name={item.userId?.fullName} url={item.userId?.avatarUrl} seed={item.userId?._id} size="sm" />
                    </button>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-baseline gap-2 mb-1">
                        <button
                          type="button"
                          onClick={() => openProfile(item.userId?._id)}
                          className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 hover:underline truncate cursor-pointer"
                        >
                          {item.userId?.fullName || tr("مستخدم", "User")}
                        </button>
                        <span className="text-[11px] text-zinc-400 shrink-0" title={formatDateTime(item.createdAt, lang)}>
                          {formatRelativeTime(item.createdAt, lang)}
                        </span>
                      </div>
                      <div className="rounded-xl rounded-ss-sm bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 px-3 py-2 shadow-sm">
                        <RichTextContent
                          value={item.content}
                          className="text-sm"
                          onImageClick={setPreviewImageUrl}
                          onMentionClick={openProfile}
                          currentUserId={user?.id}
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div key={`a-${item._id}`} className="flex gap-2.5 items-start ps-1.5">
                    <span className="mt-1 h-5 w-5 shrink-0 rounded-full bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center">
                      <Activity className="h-3 w-3 text-zinc-500" />
                    </span>
                    <div className="flex-1 min-w-0 text-[13px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                      <span className="font-semibold text-zinc-800 dark:text-zinc-200">{item.userId?.fullName || tr("مستخدم", "User")}</span>{" "}
                      <span>{renderActivityText(item)}</span>
                      <span className="block text-[11px] text-zinc-400 dark:text-zinc-500 mt-0.5" title={formatDateTime(item.createdAt, lang)}>
                        {formatRelativeTime(item.createdAt, lang)}
                      </span>
                    </div>
                  </div>
                )
              )
            )}
            <div ref={feedEndRef} />
          </div>

          {/* Composer */}
          <div className="shrink-0 p-3 border-t border-zinc-200 dark:border-zinc-800 bg-white/60 dark:bg-black/20">
            <RichTextEditor
              value={commentHtml}
              onChange={setCommentHtml}
              members={memberCandidates}
              isOutside={isOutsider}
              canMention={approveOutsider}
              variant="compact"
              minHeight={56}
              maxHeight={200}
              editorRef={commentEditorRef}
              onSubmit={handlePostComment}
              placeholder={tr("اكتب تعليقاً... استخدم @ لعمل منشن", "Write a comment... use @ to mention")}
            />
            <div className="flex items-center justify-between mt-2">
              <span className="text-[11px] text-zinc-400">{tr("Ctrl+Enter للإرسال", "Ctrl+Enter to send")}</span>
              <button
                type="button"
                onClick={handlePostComment}
                disabled={createCommentMutation.isPending || isRichTextEmpty(commentHtml)}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-semibold cursor-pointer"
              >
                {createCommentMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4 rtl:-scale-x-100" />}
                {tr("إرسال", "Send")}
              </button>
            </div>
          </div>
        </aside>
      </div>

      {/* Full-screen Image Lightbox */}
      {previewImageUrl && (
        <div
          onClick={() => setPreviewImageUrl(null)}
          className="fixed inset-0 z-[60] bg-black/90 backdrop-blur-md flex items-center justify-center cursor-zoom-out p-4 animate-fade-in"
        >
          <img src={previewImageUrl} alt="Preview" className="max-w-full max-h-full object-contain rounded-lg shadow-2xl" />
          <button
            type="button"
            onClick={() => setPreviewImageUrl(null)}
            className="absolute top-4 end-4 bg-white/10 hover:bg-white/20 text-white rounded-full p-2 cursor-pointer"
          >
            <X className="h-6 w-6" />
          </button>
        </div>
      )}
    </div>
  );
};
