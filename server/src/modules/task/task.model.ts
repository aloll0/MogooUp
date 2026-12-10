import { Schema, model, Document, Types } from "mongoose";

export type TaskPriority = "low" | "medium" | "high" | "urgent";

export interface IAttachment {
  name: string;
  url: string;
  publicId: string;
  size: number;
}

export interface ILoggedTime {
  userId: Types.ObjectId;
  hours: number;
  comment?: string;
  date?: Date;
}

export interface IChecklistItem {
  _id?: Types.ObjectId;
  title: string;
  isCompleted: boolean;
}

export interface IRevisionNote {
  _id?: Types.ObjectId;
  notes: string;
  requestedBy: Types.ObjectId;
  createdAt: Date;
}

export interface IStatusHistory {
  status: string;
  enteredAt: Date;
  leftAt?: Date;
  durationMs?: number;
}

export interface ITask extends Document {
  workspaceId: Types.ObjectId;
  spaceId: Types.ObjectId;
  listId: Types.ObjectId;
  parentTaskId?: Types.ObjectId;
  clientProjectId?: Types.ObjectId;
  projectName?: string;
  title: string;
  description: string;
  coverImage?: string;
  status: string; // e.g., 'to-do', 'in-progress', 'done'
  priority: TaskPriority;
  assignees: Types.ObjectId[];
  /** People outside the task's space who were given access to this one task (mentioned/assigned with approval). */
  viewers: Types.ObjectId[];
  reporterId: Types.ObjectId;
  startDate?: Date;
  dueDate?: Date;
  tags: string[];
  attachments: IAttachment[];
  checklist: IChecklistItem[];
  position: number;
  timeEstimate?: number;
  loggedTime?: ILoggedTime[];
  needsRevision?: boolean;
  revisionNotes?: IRevisionNote[];
  statusHistory: IStatusHistory[];
  timeInQueueMs?: number;
  timeInProgressMs?: number;
  timeInReviewMs?: number;
  totalCycleTimeMs?: number;
  notes?: string;
  delayReason?: string;
  cancellationReason?: string;
  blockedReason?: string;
  rejectedReason?: string;
  revisionReason?: string;
  deleted?: boolean;
  deletedAt?: Date;
  deletedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const attachmentSchema = new Schema<IAttachment>({
  name: { type: String, required: true },
  url: { type: String, required: true },
  publicId: { type: String, required: true },
  size: { type: Number, required: true },
});

const taskSchema = new Schema<ITask>(
  {
    workspaceId: {
      type: Schema.Types.ObjectId,
      ref: "Workspace",
      required: true,
      index: true,
    },
    spaceId: {
      type: Schema.Types.ObjectId,
      ref: "Space",
      required: true,
      index: true,
    },
    listId: {
      type: Schema.Types.ObjectId,
      ref: "List",
      required: true,
      index: true,
    },
    parentTaskId: {
      type: Schema.Types.ObjectId,
      ref: "Task",
      default: null,
      index: true,
    },
    title: {
      type: String,
      required: [true, "Task title is required"],
      trim: true,
    },
    description: {
      type: String,
      default: "",
    },
    // Banner image shown at the top of the task. No default on purpose:
    // undefined = never set (falls back to the first image attachment), "" = removed by the user.
    coverImage: {
      type: String,
    },
    status: {
      type: String,
      default: "to-do",
      index: true,
    },
    priority: {
      type: String,
      enum: ["low", "medium", "high", "urgent"],
      default: "medium",
      index: true,
    },
    assignees: [
      {
        type: Schema.Types.ObjectId,
        ref: "User",
        index: true,
      },
    ],
    viewers: [
      {
        type: Schema.Types.ObjectId,
        ref: "User",
        index: true,
      },
    ],
    reporterId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    startDate: {
      type: Date,
    },
    dueDate: {
      type: Date,
    },
    tags: {
      type: [String],
      default: [],
    },
    attachments: {
      type: [attachmentSchema],
      default: [],
    },
    checklist: {
      type: [
        new Schema({
          title: { type: String, required: true },
          isCompleted: { type: Boolean, default: false },
        })
      ],
      default: [],
    },
    position: {
      type: Number,
      default: 0,
    },
    needsRevision: {
      type: Boolean,
      default: false,
    },
    revisionNotes: {
      type: [
        {
          notes: { type: String, required: true },
          requestedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
          createdAt: { type: Date, default: Date.now },
        }
      ],
      default: [],
    },
    timeEstimate: {
      type: Number,
      default: 0,
    },
    loggedTime: {
      type: [
        {
          userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
          hours: { type: Number, required: true },
          comment: { type: String, default: "" },
          date: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
    clientProjectId: {
      type: Schema.Types.ObjectId,
      ref: "ClientProject",
      default: null,
      index: true,
    },
    projectName: {
      type: String,
      default: "",
    },
    notes: {
      type: String,
      default: "",
    },
    statusHistory: {
      type: [
        {
          status: { type: String, required: true },
          enteredAt: { type: Date, default: Date.now },
          leftAt: { type: Date },
          durationMs: { type: Number },
        }
      ],
      default: [],
    },
    timeInQueueMs: { type: Number, default: 0 },
    timeInProgressMs: { type: Number, default: 0 },
    timeInReviewMs: { type: Number, default: 0 },
    totalCycleTimeMs: { type: Number, default: 0 },
    delayReason: { type: String, default: "" },
    cancellationReason: { type: String, default: "" },
    blockedReason: { type: String, default: "" },
    rejectedReason: { type: String, default: "" },
    revisionReason: { type: String, default: "" },
    deleted: {
      type: Boolean,
      default: false,
      index: true,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
    deletedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

// Compound indexes to improve query speeds on workspace pipelines
taskSchema.index({ workspaceId: 1, status: 1 });
taskSchema.index({ listId: 1, position: 1 });

export const TaskModel = model<ITask>("Task", taskSchema);
