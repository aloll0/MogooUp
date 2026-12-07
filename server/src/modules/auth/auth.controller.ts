import { Request, Response, NextFunction } from "express";
import { authService } from "./auth.service";
import { config } from "../../config";
import { UserModel } from "../user/user.model";
import { WorkspaceModel } from "../workspace/workspace.model";
import mongoose from "mongoose";

export class AuthController {
  private setRefreshTokenCookie(res: Response, refreshToken: string): void {
    const isProduction = config.env === "production" || process.env.NODE_ENV === "production";
    res.cookie("refreshToken", refreshToken, {
      httpOnly: true,
      secure: isProduction,
      sameSite: isProduction ? "none" : "lax",
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days matching token lifespan
    });
  }

  register = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { email, fullName, password } = req.body;
      const user = await authService.register(email, fullName, password);

      res.status(201).json({
        success: true,
        message: user.isApproved
          ? "Registration successful. You can now log in."
          : "Registration successful. Pending admin approval.",
        data: {
          id: user._id,
          email: user.email,
          fullName: user.fullName,
          isApproved: user.isApproved,
          isSystemAdmin: user.isSystemAdmin,
        },
      });
    } catch (error) {
      next(error);
    }
  };

  login = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { email, password } = req.body;
      const { user, tokens } = await authService.login(email, password);

      this.setRefreshTokenCookie(res, tokens.refreshToken);

      res.status(200).json({
        success: true,
        message: "Login successful",
        data: {
          user: {
            id: user._id,
            email: user.email,
            fullName: user.fullName,
            avatarUrl: user.avatarUrl,
            phoneNumber: user.phoneNumber,
            jobTitle: user.jobTitle || "",
            bio: user.bio || "",
            skills: user.skills || [],
            isVerified: user.isVerified,
            isApproved: user.isApproved,
            isSystemAdmin: user.isSystemAdmin,
          },
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
        },
      });
    } catch (error) {
      next(error);
    }
  };

  refresh = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const refreshToken =
        req.cookies?.refreshToken ||
        req.body?.refreshToken ||
        (req.headers["x-refresh-token"] as string);

      if (!refreshToken || typeof refreshToken !== "string") {
        res.status(401).json({
          success: false,
          error: { message: "Access denied. Refresh token missing." },
        });
        return;
      }

      const tokens = await authService.refresh(refreshToken);
      this.setRefreshTokenCookie(res, tokens.refreshToken);

      res.status(200).json({
        success: true,
        data: {
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
        },
      });
    } catch (error) {
      // Clear cookie if session is invalid or revoked
      const isProduction = config.env === "production" || process.env.NODE_ENV === "production";
      res.clearCookie("refreshToken", {
        httpOnly: true,
        secure: isProduction,
        sameSite: isProduction ? "none" : "lax",
      });
      next(error);
    }
  };

  logout = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      // req.user will be populated by authMiddleware
      if (req.user?.userId) {
        await authService.logout(req.user.userId);
      }

      const isProduction = config.env === "production";
      res.clearCookie("refreshToken", {
        httpOnly: true,
        secure: isProduction,
        sameSite: isProduction ? "none" : "lax",
      });

      res.status(200).json({
        success: true,
        message: "Logged out successfully",
      });
    } catch (error) {
      next(error);
    }
  };

  forgotPassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { email } = req.body;
      const resetToken = await authService.forgotPassword(email);

      // In production, send email with resetToken. For dev, we send token back in response
      res.status(200).json({
        success: true,
        message: "Password reset link sent to your email.",
        ...(config.env !== "production" && { data: { resetToken } }),
      });
    } catch (error) {
      next(error);
    }
  };

  resetPassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { token, password } = req.body;
      await authService.resetPassword(token, password);

      res.status(200).json({
        success: true,
        message: "Password updated successfully. You can now log in.",
      });
    } catch (error) {
      next(error);
    }
  };

  me = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ success: false, error: { message: "Unauthorized access" } });
        return;
      }
      const user = await authService.getMe(userId);
      res.status(200).json({
        success: true,
        data: {
          user: {
            id: user._id,
            email: user.email,
            fullName: user.fullName,
            avatarUrl: user.avatarUrl,
            phoneNumber: user.phoneNumber,
            jobTitle: user.jobTitle || "",
            bio: user.bio || "",
            skills: user.skills || [],
            isVerified: user.isVerified,
            isApproved: user.isApproved,
            isSystemAdmin: user.isSystemAdmin,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  };

  getAdminUsers = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const users = await UserModel.find({}, "email fullName avatarUrl phoneNumber jobTitle isVerified isApproved isSystemAdmin createdAt");
      res.status(200).json({
        success: true,
        data: { users },
      });
    } catch (error) {
      next(error);
    }
  };

  approveUser = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { userId } = req.params;
      const user = await UserModel.findByIdAndUpdate(userId, { isApproved: true }, { new: true });
      res.status(200).json({
        success: true,
        message: "User approved successfully",
        data: { user },
      });
    } catch (error) {
      next(error);
    }
  };

  suspendUser = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { userId } = req.params;
      const user = await UserModel.findByIdAndUpdate(userId, { isApproved: false }, { new: true });
      res.status(200).json({
        success: true,
        message: "User suspended successfully",
        data: { user },
      });
    } catch (error) {
      next(error);
    }
  };

  deleteUser = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { userId } = req.params;
      const adminId = req.user!.userId;

      if (userId === adminId) {
        res.status(400).json({ success: false, error: { message: "Cannot delete your own admin account" } });
        return;
      }

      const user = await UserModel.findById(userId);
      if (!user) {
        res.status(404).json({ success: false, error: { message: "User not found" } });
        return;
      }

      // Delete user's memberships
      await mongoose.model("Membership").deleteMany({ userId });
      // Remove from task assignees
      await mongoose.model("Task").updateMany({ assignees: userId }, { $pull: { assignees: userId } });
      // Delete user document
      await UserModel.findByIdAndDelete(userId);

      res.status(200).json({
        success: true,
        message: "User deleted successfully",
      });
    } catch (error) {
      next(error);
    }
  };

  toggleSystemAdmin = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { userId } = req.params;
      const { isSystemAdmin } = req.body;
      const adminId = req.user!.userId;

      if (userId === adminId && isSystemAdmin === false) {
        res.status(400).json({ success: false, error: { message: "Cannot revoke your own super admin rights" } });
        return;
      }

      const user = await UserModel.findByIdAndUpdate(
        userId,
        { isSystemAdmin: !!isSystemAdmin },
        { new: true }
      );

      res.status(200).json({
        success: true,
        message: "User admin role updated successfully",
        data: { user },
      });
    } catch (error) {
      next(error);
    }
  };

  getAdminWorkspaces = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const workspaces = await WorkspaceModel.find({})
        .populate("ownerId", "fullName email")
        .exec();

      const populatedWorkspaces = await Promise.all(
        workspaces.map(async (ws) => {
          const spaces = await mongoose.model("Space").find({ workspaceId: ws._id }, "name color");
          const members = await mongoose.model("Membership").find({ workspaceId: ws._id })
            .populate("userId", "fullName email avatarUrl");
          return {
            _id: ws._id,
            name: ws.name,
            slug: ws.slug,
            owner: ws.ownerId,
            spaces,
            members,
            createdAt: ws.createdAt,
          };
        })
      );

      res.status(200).json({
        success: true,
        data: { workspaces: populatedWorkspaces },
      });
    } catch (error) {
      next(error);
    }
  };

  updateProfile = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ success: false, error: { message: "Unauthorized access" } });
        return;
      }
      const { fullName, phoneNumber, avatarUrl, jobTitle, bio, skills } = req.body;
      const user = await authService.updateProfile(userId, { fullName, phoneNumber, avatarUrl, jobTitle, bio, skills });

      res.status(200).json({
        success: true,
        message: "Profile updated successfully",
        data: {
          user: {
            id: user._id,
            email: user.email,
            fullName: user.fullName,
            avatarUrl: user.avatarUrl,
            phoneNumber: user.phoneNumber,
            jobTitle: user.jobTitle || "",
            bio: user.bio || "",
            skills: user.skills || [],
            isVerified: user.isVerified,
            isApproved: user.isApproved,
            isSystemAdmin: user.isSystemAdmin,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  };

  changePassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ success: false, error: { message: "Unauthorized access" } });
        return;
      }
      const { currentPassword, newPassword } = req.body;
      await authService.changePassword(userId, currentPassword, newPassword);

      res.status(200).json({
        success: true,
        message: "Password changed successfully",
      });
    } catch (error) {
      next(error);
    }
  };

  adminChangePassword = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { userId } = req.params;
      const { newPassword } = req.body;
      await authService.adminChangePassword(userId, newPassword);

      res.status(200).json({
        success: true,
        message: "User password reset successfully by administrator",
      });
    } catch (error) {
      next(error);
    }
  };
}

export const authController = new AuthController();
