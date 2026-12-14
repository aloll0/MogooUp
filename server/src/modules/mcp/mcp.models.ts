import { Schema, model, Types } from "mongoose";

/**
 * Storage for the Claude (MCP) connection. Only these collections are ever written by the
 * Claude feature; the tools themselves only read platform data.
 */

/** An app that registered itself to sign people in (Claude registers once per install). */
export interface IMcpClient {
  clientId: string;
  /** Full registration record as returned to the client (RFC 7591). */
  info: Record<string, unknown>;
  createdAt: Date;
}

const mcpClientSchema = new Schema<IMcpClient>(
  {
    clientId: { type: String, required: true, unique: true, index: true },
    info: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false, collection: "mcp_clients" }
);

export const McpClientModel = model<IMcpClient>("McpClient", mcpClientSchema);

/**
 * One "Connect" attempt: created when Claude sends the person to sign in, approved or denied on
 * the consent page, then traded once for tokens. Expires on its own.
 */
export type McpAuthRequestStatus = "pending" | "approved" | "denied" | "used";

export interface IMcpAuthRequest {
  requestId: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  state?: string;
  scopes: string[];
  status: McpAuthRequestStatus;
  userId?: Types.ObjectId;
  codeHash?: string;
  expiresAt: Date;
}

const mcpAuthRequestSchema = new Schema<IMcpAuthRequest>(
  {
    requestId: { type: String, required: true, unique: true, index: true },
    clientId: { type: String, required: true },
    redirectUri: { type: String, required: true },
    codeChallenge: { type: String, required: true },
    state: { type: String },
    scopes: { type: [String], default: [] },
    status: { type: String, enum: ["pending", "approved", "denied", "used"], default: "pending" },
    userId: { type: Schema.Types.ObjectId, ref: "User" },
    codeHash: { type: String, index: true, sparse: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, versionKey: false, collection: "mcp_auth_requests" }
);
mcpAuthRequestSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const McpAuthRequestModel = model<IMcpAuthRequest>("McpAuthRequest", mcpAuthRequestSchema);

/** A live connection between one person and one Claude install. Revoking it cuts access at once. */
export interface IMcpGrant {
  userId: Types.ObjectId;
  clientId: string;
  clientName: string;
  scopes: string[];
  lastUsedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const mcpGrantSchema = new Schema<IMcpGrant>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    clientId: { type: String, required: true },
    clientName: { type: String, default: "Claude" },
    scopes: { type: [String], default: [] },
    lastUsedAt: { type: Date },
  },
  { timestamps: true, versionKey: false, collection: "mcp_grants" }
);
mcpGrantSchema.index({ userId: 1, clientId: 1 }, { unique: true });

export const McpGrantModel = model<IMcpGrant>("McpGrant", mcpGrantSchema);

/** Access and refresh tokens. Only a SHA-256 hash is stored, never the token itself. */
export interface IMcpToken {
  tokenHash: string;
  kind: "access" | "refresh";
  grantId: Types.ObjectId;
  userId: Types.ObjectId;
  clientId: string;
  scopes: string[];
  expiresAt: Date;
}

const mcpTokenSchema = new Schema<IMcpToken>(
  {
    tokenHash: { type: String, required: true, unique: true, index: true },
    kind: { type: String, enum: ["access", "refresh"], required: true },
    grantId: { type: Schema.Types.ObjectId, ref: "McpGrant", required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    clientId: { type: String, required: true },
    scopes: { type: [String], default: [] },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false, collection: "mcp_tokens" }
);
mcpTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const McpTokenModel = model<IMcpToken>("McpToken", mcpTokenSchema);

/** Who asked Claude what, and when. Kept for 90 days. */
export interface IMcpAuditLog {
  userId: Types.ObjectId;
  clientId: string;
  tool: string;
  args: Record<string, unknown>;
  ok: boolean;
  resultCount?: number;
  durationMs: number;
  createdAt: Date;
}

const mcpAuditLogSchema = new Schema<IMcpAuditLog>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    clientId: { type: String, required: true },
    tool: { type: String, required: true },
    args: { type: Schema.Types.Mixed, default: {} },
    ok: { type: Boolean, default: true },
    resultCount: { type: Number },
    durationMs: { type: Number, default: 0 },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false, collection: "mcp_audit_logs" }
);
mcpAuditLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

export const McpAuditLogModel = model<IMcpAuditLog>("McpAuditLog", mcpAuditLogSchema);
