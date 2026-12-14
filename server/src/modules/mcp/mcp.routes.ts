import { Router, Request, Response, NextFunction, Express } from "express";
import mongoose from "mongoose";
import { mcpAuthRouter, getOAuthProtectedResourceMetadataUrl } from "@modelcontextprotocol/sdk/server/auth/router.js";
import { requireBearerAuth } from "@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { config } from "../../config";
import { logger } from "../../utils/logger";
import { authMiddleware } from "../../middlewares/auth";
import { adminMiddleware } from "../../middlewares/admin";
import { ForbiddenError, NotFoundError, BadRequestError } from "../../utils/errors";
import { UserModel } from "../user/user.model";
import { McpAuditLogModel, McpClientModel, McpGrantModel, McpTokenModel } from "./mcp.models";
import {
  MCP_SCOPE,
  approveRequest,
  clientDisplayName,
  denyRequest,
  findAllowedUser,
  findPendingRequest,
  mcpOAuthProvider,
  mcpResourceUrl,
  revokeGrants,
} from "./mcp.oauth";
import { buildMcpServer } from "./mcp.tools";
import { isUsingReadonlyConnection } from "./mcp.data";

const asyncRoute =
  (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) =>
    fn(req, res).catch(next);

const methodNotAllowed = (_req: Request, res: Response) => {
  res.status(405).set("Allow", "POST").json({
    jsonrpc: "2.0",
    error: { code: -32000, message: "Method not allowed." },
    id: null,
  });
};

/**
 * The Claude connection:
 *  - OAuth endpoints Claude signs in through (/authorize, /token, /register, /revoke, /.well-known/...)
 *  - POST /mcp, the read-only tools, for a signed-in and allowed person only.
 * Must be mounted at the app root, before the 404 handler.
 */
export const mountMcp = (app: Express) => {
  const resourceUrl = new URL(mcpResourceUrl());
  try {
    app.use(
      mcpAuthRouter({
        provider: mcpOAuthProvider,
        issuerUrl: new URL(config.mcp.publicUrl),
        resourceServerUrl: resourceUrl,
        scopesSupported: [MCP_SCOPE],
        resourceName: "Arab Pro (عرب برو)",
        // Claude keeps its registration; it never needs to register again.
        clientRegistrationOptions: { clientSecretExpirySeconds: 0 },
      }) as any
    );
  } catch (error: any) {
    logger.error("Claude connection is off: the public API address is not valid for sign-in.", {
      publicUrl: config.mcp.publicUrl,
      message: error?.message,
    });
    return;
  }

  const bearer = requireBearerAuth({
    verifier: mcpOAuthProvider,
    resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(resourceUrl),
  });

  app.post("/mcp", bearer as any, async (req: Request, res: Response) => {
    const auth = req.auth;
    const userId = String(auth?.extra?.userId || "");
    const server = buildMcpServer(userId, auth?.clientId || "");
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => {
      transport.close().catch(() => undefined);
      server.close().catch(() => undefined);
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req as any, res as any, req.body);
    } catch (error: any) {
      logger.error("MCP request failed", { message: error?.message });
      if (!res.headersSent) {
        res.status(500).json({ jsonrpc: "2.0", error: { code: -32603, message: "Internal server error" }, id: null });
      }
    }
  });
  app.get("/mcp", methodNotAllowed);
  app.delete("/mcp", methodNotAllowed);

  logger.info(`Claude (MCP) endpoint ready at ${resourceUrl.toString()}`);
};

/* ------------------------------------------------------------------ */
/* The web app's "Allow Claude" page                                    */
/* ------------------------------------------------------------------ */

export const mcpConnectRoutes = Router();
mcpConnectRoutes.use(authMiddleware);

mcpConnectRoutes.get(
  "/requests/:requestId",
  asyncRoute(async (req, res) => {
    const request = await findPendingRequest(String(req.params.requestId));
    if (!request) throw new NotFoundError("This connection link has expired. Start again from Claude.");
    const [client, user] = await Promise.all([
      McpClientModel.findOne({ clientId: request.clientId }).lean().exec(),
      UserModel.findById(req.user!.userId).select("fullName email isApproved claudeAccess").lean().exec(),
    ]);
    res.json({
      success: true,
      data: {
        clientName: clientDisplayName(client?.info as any),
        redirectHost: new URL(request.redirectUri).host,
        user: { fullName: user?.fullName, email: user?.email },
        allowed: !!(user?.isApproved && user?.claudeAccess),
        expiresAt: request.expiresAt,
      },
    });
  })
);

mcpConnectRoutes.post(
  "/requests/:requestId/approve",
  asyncRoute(async (req, res) => {
    if (!(await findAllowedUser(req.user!.userId))) {
      throw new ForbiddenError("Your account is not allowed to connect Claude. Ask a system admin to turn it on.");
    }
    const redirectUrl = await approveRequest(String(req.params.requestId), req.user!.userId);
    if (!redirectUrl) throw new NotFoundError("This connection link has expired. Start again from Claude.");
    res.json({ success: true, data: { redirectUrl } });
  })
);

mcpConnectRoutes.post(
  "/requests/:requestId/deny",
  asyncRoute(async (req, res) => {
    const redirectUrl = await denyRequest(String(req.params.requestId));
    if (!redirectUrl) throw new NotFoundError("This connection link has expired. Start again from Claude.");
    res.json({ success: true, data: { redirectUrl } });
  })
);

/* ------------------------------------------------------------------ */
/* Admin: who may connect, live connections, recent activity           */
/* ------------------------------------------------------------------ */

export const mcpAdminRoutes = Router();
mcpAdminRoutes.use(authMiddleware);
mcpAdminRoutes.use(adminMiddleware);

mcpAdminRoutes.get(
  "/",
  asyncRoute(async (_req, res) => {
    const [users, grants, activity] = await Promise.all([
      UserModel.find({ isApproved: true }).select("fullName email avatarUrl isSystemAdmin claudeAccess").sort({ fullName: 1 }).lean().exec(),
      McpGrantModel.find({}).sort({ lastUsedAt: -1 }).lean().exec(),
      McpAuditLogModel.find({}).sort({ createdAt: -1 }).limit(30).lean().exec(),
    ]);
    const names = new Map(users.map((u) => [String(u._id), u]));
    const missing = [...grants.map((g) => g.userId), ...activity.map((a) => a.userId)].filter((id) => !names.has(String(id)));
    if (missing.length) {
      const extra = await UserModel.find({ _id: { $in: missing } }).select("fullName email avatarUrl isSystemAdmin claudeAccess").lean().exec();
      extra.forEach((u) => names.set(String(u._id), u));
    }
    res.json({
      success: true,
      data: {
        mcpUrl: mcpResourceUrl(),
        readonlyDatabase: isUsingReadonlyConnection(),
        users: users.map((u) => ({
          id: String(u._id),
          fullName: u.fullName,
          email: u.email,
          avatarUrl: u.avatarUrl || "",
          isSystemAdmin: !!u.isSystemAdmin,
          claudeAccess: !!u.claudeAccess,
        })),
        connections: grants.map((g) => ({
          id: String(g._id),
          userId: String(g.userId),
          fullName: names.get(String(g.userId))?.fullName || "",
          email: names.get(String(g.userId))?.email || "",
          clientName: g.clientName,
          connectedAt: g.createdAt,
          lastUsedAt: g.lastUsedAt,
        })),
        activity: activity.map((a) => ({
          id: String(a._id),
          fullName: names.get(String(a.userId))?.fullName || "",
          tool: a.tool,
          ok: a.ok,
          resultCount: a.resultCount,
          at: a.createdAt,
        })),
      },
    });
  })
);

mcpAdminRoutes.put(
  "/access/:userId",
  asyncRoute(async (req, res) => {
    const userId = String(req.params.userId);
    if (!mongoose.isValidObjectId(userId)) throw new BadRequestError("Invalid user id");
    if (typeof req.body?.enabled !== "boolean") throw new BadRequestError("`enabled` must be true or false");
    const user = await UserModel.findByIdAndUpdate(userId, { $set: { claudeAccess: req.body.enabled } }, { new: true })
      .select("fullName claudeAccess")
      .lean()
      .exec();
    if (!user) throw new NotFoundError("User not found");
    // Turning access off also cuts any live connection right away.
    const disconnected = req.body.enabled ? 0 : await revokeGrants({ userId });
    res.json({ success: true, data: { id: userId, claudeAccess: !!user.claudeAccess, disconnected } });
  })
);

mcpAdminRoutes.delete(
  "/connections/:grantId",
  asyncRoute(async (req, res) => {
    const grantId = String(req.params.grantId);
    if (!mongoose.isValidObjectId(grantId)) throw new BadRequestError("Invalid connection id");
    const grant = await McpGrantModel.findById(grantId).lean().exec();
    if (!grant) throw new NotFoundError("Connection not found");
    await McpTokenModel.deleteMany({ grantId: grant._id }).exec();
    await McpGrantModel.deleteOne({ _id: grant._id }).exec();
    res.json({ success: true, data: { id: grantId } });
  })
);
