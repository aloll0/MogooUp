import { Router, Request, Response, NextFunction } from "express";
import { authMiddleware } from "../../middlewares/auth";
import { workService } from "./work.service";

const router = Router();
router.use(authMiddleware);

type Handler = (req: Request) => Promise<unknown>;
const handle = (fn: Handler) => async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.status(200).json({ success: true, data: await fn(req) });
  } catch (error) {
    next(error);
  }
};

const uid = (req: Request) => req.user!.userId;
const ws = (req: Request) => String(req.params.workspaceId);
const isActive = (req: Request) => req.body?.active !== false;

// The employee's own shift
router.get("/:workspaceId/me", handle((req) => workService.me(ws(req), uid(req))));
router.post("/:workspaceId/start", handle((req) => workService.start(ws(req), uid(req))));
router.post("/:workspaceId/heartbeat", handle((req) => workService.heartbeat(ws(req), uid(req), isActive(req))));
router.post("/:workspaceId/break", handle((req) => workService.setBreak(ws(req), uid(req), req.body?.on === true, isActive(req))));
router.post("/:workspaceId/end", handle((req) => workService.end(ws(req), uid(req), isActive(req))));

// Managers
router.get("/:workspaceId/live", handle((req) => workService.live(ws(req), uid(req))));
router.get("/:workspaceId/summary", handle((req) =>
  workService.summary(ws(req), uid(req), String(req.query.from ?? ""), String(req.query.to ?? ""))
));
router.get("/:workspaceId/settings", handle((req) => workService.getSettings(ws(req), uid(req))));
router.put("/:workspaceId/settings", handle((req) => workService.updateSettings(ws(req), uid(req), req.body ?? {})));

export default router;
