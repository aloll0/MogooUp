import { Request, Response, NextFunction } from "express";
import { accessRequestService } from "./accessRequest.service";

export class AccessRequestController {
  checkTask = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const access = await accessRequestService.checkTaskAccess(req.params.taskId, req.user!.userId);
      res.status(200).json({ success: true, data: { access } });
    } catch (error) {
      next(error);
    }
  };

  requestTask = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const message = typeof req.body?.message === "string" ? req.body.message : "";
      const access = await accessRequestService.requestTaskAccess(req.params.taskId, req.user!.userId, message);
      res.status(200).json({ success: true, message: "Access requested", data: { access } });
    } catch (error) {
      next(error);
    }
  };

  list = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const status = typeof req.query.status === "string" ? req.query.status : "pending";
      const requests = await accessRequestService.listRequests(req.user!.userId, status);
      res.status(200).json({ success: true, data: { requests } });
    } catch (error) {
      next(error);
    }
  };

  approve = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const role = typeof req.body?.role === "string" ? req.body.role : "member";
      const request = await accessRequestService.approve(req.params.requestId, req.user!.userId, role);
      res.status(200).json({ success: true, message: "Access granted", data: { request } });
    } catch (error) {
      next(error);
    }
  };

  reject = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const request = await accessRequestService.reject(req.params.requestId, req.user!.userId);
      res.status(200).json({ success: true, message: "Access request rejected", data: { request } });
    } catch (error) {
      next(error);
    }
  };
}

export const accessRequestController = new AccessRequestController();
