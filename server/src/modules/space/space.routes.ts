import { Router } from "express";
import { spaceController } from "./space.controller";
import { authMiddleware } from "../../middlewares/auth";
import { validateRequest } from "../../middlewares/validation";
import { createSpaceSchema, updateSpaceSchema } from "./space.validation";

const router = Router();

// Secure all space operations with JWT Auth Middleware
router.use(authMiddleware);

router.post("/", validateRequest(createSpaceSchema), spaceController.create);
router.get("/workspace/:workspaceId", spaceController.list);
router.put("/:spaceId", validateRequest(updateSpaceSchema), spaceController.update);
router.delete("/:spaceId", spaceController.delete);
router.post("/:spaceId/request-access", spaceController.requestAccess);

export default router;
