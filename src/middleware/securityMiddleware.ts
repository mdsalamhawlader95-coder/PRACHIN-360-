import { Request, Response, NextFunction } from "express";

export type ServiceMode = "normal" | "maintenance" | "read_only" | "locked";

export interface SystemControlsRow {
  super_admin_email: string;
  service_mode: ServiceMode;
  ui_icons_hidden: 0 | 1 | boolean;
  session_epoch: number;
}

export interface AuthUser {
  id: number;
  email: string;
  role: "customer" | "staff" | "admin" | "super_admin";
  session_epoch: number;
  mfa_verified?: boolean;
}

export interface SecurityDeps {
  getSystemControls: () => Promise<SystemControlsRow>;
  writeAuditLog: (entry: {
    actor_user_id?: number | null;
    actor_email?: string | null;
    actor_role: string;
    agent_name?: "none" | "omni_care_ai" | "care_ai";
    action: string;
    target_type?: string;
    target_id?: string;
    ip_address?: string;
    metadata_json?: Record<string, unknown>;
  }) => Promise<void>;
  onSecurityAlert?: (payload: { action: string; ip?: string; email?: string }) => Promise<void>;
}

export function createSecurityMiddleware(deps: SecurityDeps) {
  // 1. Global Kill-Switch & Service Mode Gate
  const enforceSystemState = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const controls = await deps.getSystemControls();
      (req as any).systemControls = controls;

      const isSuperAdminRoute = req.path.startsWith("/api/super-admin") || req.path.startsWith("/api/v1/super-admin");
      const isAuthRoute = req.path.startsWith("/api/auth") || req.path.startsWith("/api/v1/auth");

      // Invalidate stale sessions after Master Kill-Switch
      const user = (req as any).user as AuthUser | undefined;
      if (user && user.session_epoch !== controls.session_epoch) {
        return res.status(401).json({
          code: "SESSION_REVOKED",
          message: "সেশন বাতিল করা হয়েছে। পুনরায় লগইন করুন।",
        });
      }

      if (controls.service_mode === "locked" && !isSuperAdminRoute && !isAuthRoute) {
        return res.status(503).json({
          code: "SERVICE_LOCKED",
          ui_icons_hidden: Boolean(controls.ui_icons_hidden),
          message: "সিস্টেম সাময়িকভাবে লক করা আছে।",
        });
      }

      if (
        controls.service_mode === "read_only" &&
        ["POST", "PUT", "PATCH", "DELETE"].includes(req.method) &&
        !isSuperAdminRoute
      ) {
        return res.status(423).json({
          code: "READ_ONLY_MODE",
          message: "বর্তমানে সিস্টেম রিড-ওনলি মোডে আছে।",
        });
      }

      return next();
    } catch {
      return next();
    }
  };

  // 2. Strict Super Admin RBAC + Email Binding + MFA
  const requireSuperAdmin = async (req: Request, res: Response, next: NextFunction) => {
    const user = (req as any).user as AuthUser | undefined;
    const controls = (req as any).systemControls ?? (await deps.getSystemControls());
    const ip = req.ip;

    const boundEmail = (controls.super_admin_email || "mdsalamhawlader95@gmail.com").toLowerCase();
    const userEmail = (user?.email || "").toLowerCase();

    const authorized =
      Boolean(user) &&
      user?.role === "super_admin" &&
      userEmail === boundEmail &&
      Boolean(user?.mfa_verified);

    if (!authorized) {
      await deps.writeAuditLog({
        actor_user_id: user?.id ?? null,
        actor_email: user?.email ?? null,
        actor_role: user?.role ?? "anonymous",
        agent_name: "omni_care_ai",
        action: "unauthorized_super_admin_attempt",
        target_type: "super_admin",
        target_id: req.originalUrl,
        ip_address: ip,
        metadata_json: { method: req.method },
      });

      if (deps.onSecurityAlert) {
        await deps.onSecurityAlert({
          action: "unauthorized_super_admin_attempt",
          ip,
          email: user?.email,
        });
      }

      return res.status(403).json({
        code: "SUPER_ADMIN_DENIED",
        message: "সুপার অ্যাডমিনে প্রবেশের অনুমতি নেই। এই অনুরোধটি লগ করা হয়েছে।",
      });
    }

    return next();
  };

  return { enforceSystemState, requireSuperAdmin };
}
