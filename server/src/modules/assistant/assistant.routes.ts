import { Router } from "express";
import { authMiddleware } from "../../middlewares/auth";
import { assistantController } from "./assistant.controller";

const router = Router();

router.use(authMiddleware);

// Nesr, the in-app AI assistant (Gemini, key stays on the server)
router.post("/chat", assistantController.chat);

export default router;
