import crypto from "crypto";
import { Response } from "express";
import type { OAuthServerProvider, AuthorizationParams } from "@modelcontextprotocol/sdk/server/auth/provider.js";
import type { OAuthRegisteredClientsStore } from "@modelcontextprotocol/sdk/server/auth/clients.js";
import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import type {
  OAuthClientInformationFull,
  OAuthTokenRevocationRequest,
  OAuthTokens,
} from "@modelcontextprotocol/sdk/shared/auth.js";
import {
  InvalidClientMetadataError,
  InvalidGrantError,
  InvalidTokenError,
} from "@modelcontextprotocol/sdk/server/auth/errors.js";
import { config } from "../../config";
import { UserModel } from "../user/user.model";
import {
  McpAuthRequestModel,
  McpClientModel,
  McpGrantModel,
  McpTokenModel,
} from "./mcp.models";

export const MCP_SCOPE = "read";
const ACCESS_TOKEN_TTL_SECONDS = 60 * 60; // 1 hour
const REFRESH_TOKEN_TTL_SECONDS = 60 * 24 * 60 * 60; // 60 days, renewed on every refresh
const LOGIN_WINDOW_SECONDS = 15 * 60; // time to sign in and press "Allow"
const CODE_TTL_SECONDS = 5 * 60;
const LAST_USED_RESOLUTION_MS = 5 * 60 * 1000;

export const mcpResourceUrl = () => `${config.mcp.publicUrl}/mcp`;

export const hashToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex");
const newSecret = (bytes = 32) => crypto.randomBytes(bytes).toString("base64url");

/**
 * Only Claude's own sign-in callbacks (and a program on the person's own computer, for
 * Claude Code) may receive a login. This stops someone from making their own "app" and
 * tricking a manager into approving it.
 */
const CLAUDE_CALLBACKS = new Set([
  "https://claude.ai/api/mcp/auth_callback",
  "https://claude.com/api/mcp/auth_callback",
]);
const EXTRA_CALLBACKS = (process.env.MCP_ALLOWED_REDIRECT_URIS || "")
  .split(",")
  .map((u) => u.trim())
  .filter(Boolean);
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export const isAllowedRedirectUri = (uri: string): boolean => {
  if (CLAUDE_CALLBACKS.has(uri) || EXTRA_CALLBACKS.includes(uri)) return true;
  try {
    const url = new URL(uri);
    return url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
};

export const clientDisplayName = (info: Partial<OAuthClientInformationFull> | undefined): string => {
  const name = typeof info?.client_name === "string" ? info.client_name.trim() : "";
  return name ? name.slice(0, 80) : "Claude";
};

const clientsStore: OAuthRegisteredClientsStore = {
  async getClient(clientId: string) {
    const doc = await McpClientModel.findOne({ clientId }).lean().exec();
    return (doc?.info as OAuthClientInformationFull | undefined) ?? undefined;
  },

  async registerClient(client) {
    const full = client as OAuthClientInformationFull;
    const uris = full.redirect_uris || [];
    if (uris.length === 0 || !uris.every((u) => isAllowedRedirectUri(String(u)))) {
      throw new InvalidClientMetadataError("This server only accepts Claude as a client.");
    }
    await McpClientModel.create({ clientId: full.client_id, info: full });
    return full;
  },
};

/** Live user who is still allowed to use Claude, or null. */
export const findAllowedUser = async (userId: string) => {
  const user = await UserModel.findById(userId).select("fullName email isApproved claudeAccess").lean().exec();
  if (!user || !user.isApproved || !user.claudeAccess) return null;
  return user;
};

const issueTokens = async (grantId: string, userId: string, clientId: string, scopes: string[]): Promise<OAuthTokens> => {
  const accessToken = newSecret();
  const refreshToken = newSecret();
  const now = Date.now();
  await McpTokenModel.insertMany([
    {
      tokenHash: hashToken(accessToken),
      kind: "access",
      grantId,
      userId,
      clientId,
      scopes,
      expiresAt: new Date(now + ACCESS_TOKEN_TTL_SECONDS * 1000),
    },
    {
      tokenHash: hashToken(refreshToken),
      kind: "refresh",
      grantId,
      userId,
      clientId,
      scopes,
      expiresAt: new Date(now + REFRESH_TOKEN_TTL_SECONDS * 1000),
    },
  ]);
  return {
    access_token: accessToken,
    token_type: "bearer",
    expires_in: ACCESS_TOKEN_TTL_SECONDS,
    refresh_token: refreshToken,
    scope: scopes.join(" "),
  };
};

export const mcpOAuthProvider: OAuthServerProvider = {
  get clientsStore() {
    return clientsStore;
  },

  /** Park the request and send the person to the web app to sign in and approve. */
  async authorize(client: OAuthClientInformationFull, params: AuthorizationParams, res: Response) {
    const requestId = newSecret(24);
    await McpAuthRequestModel.create({
      requestId,
      clientId: client.client_id,
      redirectUri: params.redirectUri,
      codeChallenge: params.codeChallenge,
      state: params.state,
      scopes: [MCP_SCOPE],
      expiresAt: new Date(Date.now() + LOGIN_WINDOW_SECONDS * 1000),
    });
    res.redirect(302, `${config.mcp.clientUrl}/connect/claude?request=${encodeURIComponent(requestId)}`);
  },

  async challengeForAuthorizationCode(client: OAuthClientInformationFull, authorizationCode: string) {
    const request = await McpAuthRequestModel.findOne({
      codeHash: hashToken(authorizationCode),
      clientId: client.client_id,
      status: "approved",
      expiresAt: { $gt: new Date() },
    })
      .lean()
      .exec();
    if (!request) throw new InvalidGrantError("Invalid or expired authorization code");
    return request.codeChallenge;
  },

  async exchangeAuthorizationCode(client: OAuthClientInformationFull, authorizationCode: string, _codeVerifier?: string, redirectUri?: string) {
    // Single use: flip approved -> used atomically so a replayed code gets nothing.
    const request = await McpAuthRequestModel.findOneAndUpdate(
      {
        codeHash: hashToken(authorizationCode),
        clientId: client.client_id,
        status: "approved",
        expiresAt: { $gt: new Date() },
      },
      { $set: { status: "used" } },
      { new: true }
    ).exec();
    if (!request || !request.userId) throw new InvalidGrantError("Invalid or expired authorization code");
    if (redirectUri && redirectUri !== request.redirectUri) {
      throw new InvalidGrantError("redirect_uri does not match the one used to sign in");
    }

    const userId = request.userId.toString();
    if (!(await findAllowedUser(userId))) throw new InvalidGrantError("This account is not allowed to connect Claude");

    const grant = await McpGrantModel.findOneAndUpdate(
      { userId: request.userId, clientId: client.client_id },
      { $set: { clientName: clientDisplayName(client), scopes: request.scopes, lastUsedAt: new Date() } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).exec();
    return issueTokens(grant._id.toString(), userId, client.client_id, request.scopes);
  },

  async exchangeRefreshToken(client: OAuthClientInformationFull, refreshToken: string) {
    // Rotation: the old refresh token is consumed whether or not the rest succeeds.
    const old = await McpTokenModel.findOneAndDelete({
      tokenHash: hashToken(refreshToken),
      kind: "refresh",
      clientId: client.client_id,
      expiresAt: { $gt: new Date() },
    }).exec();
    if (!old) throw new InvalidGrantError("Invalid or expired refresh token");

    const grant = await McpGrantModel.findById(old.grantId).lean().exec();
    const userId = old.userId.toString();
    if (!grant || !(await findAllowedUser(userId))) {
      await McpTokenModel.deleteMany({ grantId: old.grantId }).exec();
      throw new InvalidGrantError("Access to Claude was removed for this account");
    }
    return issueTokens(grant._id.toString(), userId, client.client_id, old.scopes);
  },

  async verifyAccessToken(token: string): Promise<AuthInfo> {
    const record = await McpTokenModel.findOne({
      tokenHash: hashToken(token),
      kind: "access",
      expiresAt: { $gt: new Date() },
    })
      .lean()
      .exec();
    if (!record) throw new InvalidTokenError("Invalid or expired access token");

    const userId = record.userId.toString();
    const [grant, user] = await Promise.all([
      McpGrantModel.findById(record.grantId).lean().exec(),
      findAllowedUser(userId),
    ]);
    if (!grant || !user) throw new InvalidTokenError("Access to Claude was removed for this account");

    if (!grant.lastUsedAt || Date.now() - new Date(grant.lastUsedAt).getTime() > LAST_USED_RESOLUTION_MS) {
      McpGrantModel.updateOne({ _id: grant._id }, { $set: { lastUsedAt: new Date() } }).exec().catch(() => undefined);
    }

    return {
      token,
      clientId: record.clientId,
      scopes: record.scopes,
      expiresAt: Math.floor(new Date(record.expiresAt).getTime() / 1000),
      resource: new URL(mcpResourceUrl()),
      extra: { userId },
    };
  },

  async revokeToken(client: OAuthClientInformationFull, request: OAuthTokenRevocationRequest) {
    await McpTokenModel.deleteOne({ tokenHash: hashToken(request.token), clientId: client.client_id }).exec();
  },
};

/* ------------------------------------------------------------------ */
/* Consent page (web app) helpers                                      */
/* ------------------------------------------------------------------ */

const withParams = (base: string, params: Record<string, string | undefined>) => {
  const url = new URL(base);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) url.searchParams.set(key, value);
  }
  return url.toString();
};

export const findPendingRequest = (requestId: string) =>
  McpAuthRequestModel.findOne({ requestId, status: "pending", expiresAt: { $gt: new Date() } }).exec();

/** Approve: make a one-time code and give back where the browser should go next. */
export const approveRequest = async (requestId: string, userId: string): Promise<string | null> => {
  const code = newSecret();
  const request = await McpAuthRequestModel.findOneAndUpdate(
    { requestId, status: "pending", expiresAt: { $gt: new Date() } },
    {
      $set: {
        status: "approved",
        userId,
        codeHash: hashToken(code),
        expiresAt: new Date(Date.now() + CODE_TTL_SECONDS * 1000),
      },
    },
    { new: true }
  ).exec();
  if (!request) return null;
  return withParams(request.redirectUri, { code, state: request.state });
};

export const denyRequest = async (requestId: string): Promise<string | null> => {
  const request = await McpAuthRequestModel.findOneAndUpdate(
    { requestId, status: "pending", expiresAt: { $gt: new Date() } },
    { $set: { status: "denied" } },
    { new: true }
  ).exec();
  if (!request) return null;
  return withParams(request.redirectUri, {
    error: "access_denied",
    error_description: "The request was declined",
    state: request.state,
  });
};

/** Cut a person's Claude connection(s) right away. */
export const revokeGrants = async (filter: { userId: string; clientId?: string }) => {
  const grants = await McpGrantModel.find(filter).select("_id").lean().exec();
  const ids = grants.map((g) => g._id);
  if (ids.length === 0) return 0;
  await McpTokenModel.deleteMany({ grantId: { $in: ids } }).exec();
  await McpGrantModel.deleteMany({ _id: { $in: ids } }).exec();
  return ids.length;
};
