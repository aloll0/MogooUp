import { Router } from "express";
import { accessRequestController } from "./accessRequest.controller";
import { authMiddleware } from "../../middlewares/auth";

const router = Router();

router.use(authMiddleware);

// Shared task links: can I open it? / ask to be let in
router.get("/task/:taskId", accessRequestController.checkTask);
router.post("/task/:taskId", accessRequestController.requestTask);

// Owners/admins of a company (and system admins) answer requests
router.get("/", accessRequestController.list);
router.post("/:requestId/approve", accessRequestController.approve);
router.post("/:requestId/reject", accessRequestController.reject);

export default router;
