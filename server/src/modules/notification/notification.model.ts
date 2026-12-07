import { Schema, model, Document, Types } from "mongoose";

export const NOTIFICATION_TYPES = [
  "task_assigned",
  "task_updated",
  "comment_mentioned",
  "workspace_invite",
  "space_access_request",
  // Shared task links: someone asked to be let in / got an answer
  "access_request",
  "access_granted",
  "access_rejected",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const NOTIFICATION_ENTITY_TYPES = ["task", "workspace", "space", "access_request"] as const;
export type NotificationEntityType = (typeof NOTIFICATION_ENTITY_TYPES)[number];

export interface INotification extends Document {
  recipientId: Types.ObjectId;
  senderId?: Types.ObjectId;
  title: string;
  message: string;
  type: NotificationType;
  entityId?: Types.ObjectId;
  entityType?: NotificationEntityType;
  isRead: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    recipientId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    senderId: {
      type: Schema.Types.ObjectId,
      ref: "User",
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
    },
    type: {
      type: String,
      enum: NOTIFICATION_TYPES as unknown as string[],
      required: true,
    },
    entityId: {
      type: Schema.Types.ObjectId,
    },
    entityType: {
      type: String,
      enum: NOTIFICATION_ENTITY_TYPES as unknown as string[],
    },
    isRead: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

export const NotificationModel = model<INotification>("Notification", notificationSchema);
