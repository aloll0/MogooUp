import { Schema, model, Document, Types } from "mongoose";

export type AccessRequestStatus = "pending" | "approved" | "rejected";

/**
 * Someone opened a shared task link for a company (workspace) or department (space)
 * they can't see yet, and asked to be let in. A workspace owner/admin or a system
 * administrator approves (which adds them to the company and the task's space) or rejects it.
 */
export interface IAccessRequest extends Document {
  workspaceId: Types.ObjectId;
  spaceId?: Types.ObjectId;
  taskId?: Types.ObjectId;
  userId: Types.ObjectId;
  status: AccessRequestStatus;
  message?: string;
  /** Role given on approval when the person wasn't a member of the company yet */
  grantedRole?: string;
  decidedBy?: Types.ObjectId;
  decidedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const accessRequestSchema = new Schema<IAccessRequest>(
  {
    workspaceId: { type: Schema.Types.ObjectId, ref: "Workspace", required: true, index: true },
    spaceId: { type: Schema.Types.ObjectId, ref: "Space" },
    taskId: { type: Schema.Types.ObjectId, ref: "Task" },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending", index: true },
    message: { type: String, default: "", trim: true, maxlength: 500 },
    grantedRole: { type: String },
    decidedBy: { type: Schema.Types.ObjectId, ref: "User" },
    decidedAt: { type: Date },
  },
  { timestamps: true, versionKey: false }
);

accessRequestSchema.index({ workspaceId: 1, userId: 1, spaceId: 1, status: 1 });

export const AccessRequestModel = model<IAccessRequest>("AccessRequest", accessRequestSchema);
