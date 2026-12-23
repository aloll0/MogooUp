import { Schema, model, Document, Types } from "mongoose";

/** One employee's override of the company's shift rules. */
export interface IWorkMemberRule {
  userId: Types.ObjectId;
  /** Daily target in hours (for example 8 or 4). */
  targetHours?: number;
  /** When true, time with no mouse/keyboard activity counts as idle for this employee. */
  strictIdle?: boolean;
}

/** A company's «نبض» settings. One document per workspace. */
export interface IWorkSettings extends Document {
  workspaceId: Types.ObjectId;
  enabled: boolean;
  /** Default daily target in hours. */
  targetHours: number;
  /** Count only time with real activity as work (otherwise any connected time counts). */
  strictIdle: boolean;
  /** Minutes without activity before an employee is idle (only when strictIdle applies). */
  idleMinutes: number;
  /** Weekly days off, 0 = Sunday … 6 = Saturday. */
  weekendDays: number[];
  /** IANA time zone used to decide which calendar day a shift belongs to. */
  timezone: string;
  members: IWorkMemberRule[];
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const memberRuleSchema = new Schema<IWorkMemberRule>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    targetHours: { type: Number, min: 0.5, max: 16 },
    strictIdle: { type: Boolean },
  },
  { _id: false }
);

const workSettingsSchema = new Schema<IWorkSettings>(
  {
    workspaceId: { type: Schema.Types.ObjectId, ref: "Workspace", required: true, unique: true },
    enabled: { type: Boolean, default: false },
    targetHours: { type: Number, default: 8, min: 0.5, max: 16 },
    strictIdle: { type: Boolean, default: false },
    idleMinutes: { type: Number, default: 5, min: 1, max: 60 },
    weekendDays: { type: [Number], default: [5, 6] },
    timezone: { type: String, default: "Africa/Cairo" },
    members: { type: [memberRuleSchema], default: [] },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true, versionKey: false }
);

export const WorkSettingsModel = model<IWorkSettings>("WorkSettings", workSettingsSchema);

export type WorkDayStatus = "working" | "break" | "ended" | "completed";

/** One employee's shift on one calendar day. */
export interface IWorkDay extends Document {
  workspaceId: Types.ObjectId;
  userId: Types.ObjectId;
  /** Calendar day in the company's time zone, YYYY-MM-DD. */
  date: string;
  status: WorkDayStatus;
  isWeekend: boolean;
  targetSeconds: number;
  strictIdle: boolean;
  activeSeconds: number;
  idleSeconds: number;
  breakSeconds: number;
  /** Gaps longer than the heartbeat limit: shown to managers, never counted as work. */
  offlineSeconds: number;
  disconnects: number;
  startedAt: Date;
  endedAt?: Date;
  lastBeatAt: Date;
  lastActiveAt?: Date;
  /** State reported by the last heartbeat. */
  lastActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const workDaySchema = new Schema<IWorkDay>(
  {
    workspaceId: { type: Schema.Types.ObjectId, ref: "Workspace", required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    date: { type: String, required: true },
    status: { type: String, enum: ["working", "break", "ended", "completed"], default: "working" },
    isWeekend: { type: Boolean, default: false },
    targetSeconds: { type: Number, required: true },
    strictIdle: { type: Boolean, default: false },
    activeSeconds: { type: Number, default: 0 },
    idleSeconds: { type: Number, default: 0 },
    breakSeconds: { type: Number, default: 0 },
    offlineSeconds: { type: Number, default: 0 },
    disconnects: { type: Number, default: 0 },
    startedAt: { type: Date, required: true },
    endedAt: { type: Date },
    lastBeatAt: { type: Date, required: true },
    lastActiveAt: { type: Date },
    lastActive: { type: Boolean, default: true },
  },
  { timestamps: true, versionKey: false }
);

workDaySchema.index({ workspaceId: 1, userId: 1, date: 1 }, { unique: true });
workDaySchema.index({ workspaceId: 1, date: 1 });

export const WorkDayModel = model<IWorkDay>("WorkDay", workDaySchema);
