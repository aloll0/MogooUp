import { Request, Response, NextFunction } from "express";
import { AppError } from "../../utils/errors";
import { logger } from "../../utils/logger";
import { streamAnswer, validateTurns } from "./assistant.service";

export class AssistantController {
  /**
   * Streams the answer as NDJSON lines: {type:"start"} {type:"delta",text} ... {type:"done"}
   * (or {type:"error",message} if Gemini fails half way). Errors before the first line are normal JSON errors.
   */
  chat = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const abort = new AbortController();
    res.on("close", () => {
      if (!res.writableEnded) abort.abort();
    });

    let started = false;
    try {
      const turns = validateTurns(req.body?.messages);
      const workspaceId = typeof req.body?.workspaceId === "string" ? req.body.workspaceId : undefined;

      for await (const event of streamAnswer(req.user!.userId, turns, workspaceId, abort.signal)) {
        if (!started) {
          res.status(200).set({
            "Content-Type": "application/x-ndjson; charset=utf-8",
            // no-transform keeps the compression middleware from buffering the stream
            "Cache-Control": "no-cache, no-transform",
            "X-Accel-Buffering": "no",
          });
          res.flushHeaders();
          started = true;
        }
        res.write(JSON.stringify(event) + "\n");
      }
      if (started) res.end();
      else if (!res.headersSent) res.status(204).end();
    } catch (error: any) {
      if (!started) return next(error);
      if (!abort.signal.aborted) {
        logger.warn("assistant: stream interrupted", { error: error?.message });
        const message = error instanceof AppError ? error.message : "انقطع الرد في النص، جرّب مرة ثانية.";
        res.write(JSON.stringify({ type: "error", message }) + "\n");
      }
      res.end();
    }
  };
}

export const assistantController = new AssistantController();
