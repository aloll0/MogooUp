import { Schema, model, Document } from "mongoose";

export interface IUser extends Document {
  email: string;
  passwordHash: string;
  fullName: string;
  avatarUrl?: string;
  phoneNumber?: string;
  /** Position / job title, e.g. "Senior Video Editor". Editable by the user and by workspace admins. */
  jobTitle?: string;
  /** Free text: what this person works on */
  bio?: string;
  skills?: string[];
  isVerified: boolean;
  isApproved: boolean;
  isSystemAdmin: boolean;
  /** Allowed to connect Claude (read-only reports over MCP). Set by a system admin. */
  claudeAccess: boolean;
  verificationToken?: string;
  resetPasswordToken?: string;
  resetPasswordExpires?: Date;
  tokenVersion: number;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      trim: true,
      lowercase: true,
      index: true,
    },
    passwordHash: {
      type: String,
      required: [true, "Password is required"],
    },
    fullName: {
      type: String,
      required: [true, "Full name is required"],
      trim: true,
    },
    avatarUrl: {
      type: String,
      default: "",
    },
    phoneNumber: {
      type: String,
      default: "",
    },
    jobTitle: {
      type: String,
      default: "",
      trim: true,
      maxlength: 80,
    },
    bio: {
      type: String,
      default: "",
      maxlength: 2000,
    },
    skills: {
      type: [String],
      default: [],
    },
    isVerified: {
      type: Boolean,
      default: false,
    },
    isApproved: {
      type: Boolean,
      default: false,
    },
    isSystemAdmin: {
      type: Boolean,
      default: false,
    },
    claudeAccess: {
      type: Boolean,
      default: false,
    },
    verificationToken: {
      type: String,
      default: "",
    },
    resetPasswordToken: {
      type: String,
      default: "",
    },
    resetPasswordExpires: {
      type: Date,
    },
    tokenVersion: {
      type: Number,
      default: 0,
      required: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

export const UserModel = model<IUser>("User", userSchema);
