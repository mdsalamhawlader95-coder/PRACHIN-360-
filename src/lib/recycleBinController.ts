import { Request, Response } from "express";

export interface RecycleBinItemRow {
  id: number;
  entity_type: "product" | "category" | "specialist" | "campaign_job";
  entity_id: number;
  title_snapshot: string;
  original_parent_path: string | null;
  snapshot_json: Record<string, unknown>;
  deleted_by_user_id: number | null;
  deleted_by_role: string;
  restored_at: string | null;
  purged_at: string | null;
}

export interface RecycleBinDeps {
  getItem: (id: number) => Promise<RecycleBinItemRow | null>;
  checkSlugOrSkuConflict: (params: {
    entityType: RecycleBinItemRow["entity_type"];
    entityId: number;
    snapshot: Record<string, unknown>;
    overrideSlug?: string;
    overrideSku?: string;
  }) => Promise<boolean>;
  restoreEntityFromSnapshot: (params: {
    item: RecycleBinItemRow;
    overrideSlug?: string;
    overrideSku?: string;
    restoredByUserId: number;
  }) => Promise<void>;
  purgeEntityPermanently: (params: {
    item: RecycleBinItemRow;
    purgedByUserId: number;
  }) => Promise<void>;
  writeAuditLog: (entry: {
    actor_user_id?: number | null;
    actor_email?: string | null;
    actor_role: string;
    agent_name?: "none" | "omni_care_ai" | "care_ai";
    action: string;
    target_type: string;
    target_id: string;
    ip_address?: string;
    metadata_json?: Record<string, unknown>;
  }) => Promise<void>;
}

export function createRecycleBinController(deps: RecycleBinDeps) {
  const restoreItem = async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ code: "INVALID_ID", message: "অবৈধ রিসাইকেল বিন আইডি।" });
    }

    const item = await deps.getItem(id);
    if (!item) {
      return res.status(404).json({ code: "NOT_FOUND", message: "আইটেমটি পাওয়া যায়নি।" });
    }
    if (item.purged_at) {
      return res.status(410).json({ code: "ALREADY_PURGED", message: "এটি ইতিমধ্যে স্থায়ীভাবে ডিলিট হয়েছে।" });
    }
    if (item.restored_at) {
      return res.status(409).json({ code: "ALREADY_RESTORED", message: "এটি ইতিমধ্যে রিস্টোর করা হয়েছে।" });
    }

    const overrideSlug = typeof req.body?.override_slug === "string" ? req.body.override_slug.trim() : undefined;
    const overrideSku = typeof req.body?.override_sku === "string" ? req.body.override_sku.trim() : undefined;

    const hasConflict = await deps.checkSlugOrSkuConflict({
      entityType: item.entity_type,
      entityId: item.entity_id,
      snapshot: item.snapshot_json,
      overrideSlug,
      overrideSku,
    });

    if (hasConflict) {
      return res.status(409).json({
        code: "CONFLICT_SLUG_OR_SKU",
        message: "একই slug বা SKU দিয়ে নতুন রেকর্ড তৈরি হয়েছে। override_slug বা override_sku দিন।",
      });
    }

    const user = (req as any).user;
    await deps.restoreEntityFromSnapshot({
      item,
      overrideSlug,
      overrideSku,
      restoredByUserId: user?.id ?? 1,
    });

    await deps.writeAuditLog({
      actor_user_id: user?.id ?? null,
      actor_email: user?.email ?? null,
      actor_role: user?.role ?? "admin",
      agent_name: "omni_care_ai",
      action: "recycle_bin_restored",
      target_type: item.entity_type,
      target_id: String(item.entity_id),
      ip_address: req.ip,
      metadata_json: {
        recycle_bin_id: item.id,
        original_parent_path: item.original_parent_path,
        override_slug: overrideSlug ?? null,
        override_sku: overrideSku ?? null,
      },
    });

    return res.json({
      ok: true,
      restored_id: item.id,
      entity_type: item.entity_type,
      entity_id: item.entity_id,
      restored_to: item.original_parent_path,
    });
  };

  const permanentDeleteItem = async (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const confirmText = String(req.body?.confirm_text || "");

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ code: "INVALID_ID", message: "অবৈধ রিসাইকেল বিন আইডি।" });
    }
    if (confirmText !== "DELETE") {
      return res.status(400).json({
        code: "CONFIRMATION_REQUIRED",
        message: "স্থায়ীভাবে ডিলিট করতে confirm_text হিসেবে DELETE পাঠান।",
      });
    }

    const item = await deps.getItem(id);
    if (!item) {
      return res.status(404).json({ code: "NOT_FOUND", message: "আইটেমটি পাওয়া যায়নি।" });
    }
    if (item.purged_at) {
      return res.status(410).json({ code: "ALREADY_PURGED", message: "এটি ইতিমধ্যে স্থায়ীভাবে ডিলিট হয়েছে।" });
    }

    const user = (req as any).user;
    await deps.purgeEntityPermanently({ item, purgedByUserId: user?.id ?? 1 });

    await deps.writeAuditLog({
      actor_user_id: user?.id ?? null,
      actor_email: user?.email ?? null,
      actor_role: user?.role ?? "admin",
      agent_name: "omni_care_ai",
      action: "recycle_bin_permanent_delete",
      target_type: item.entity_type,
      target_id: String(item.entity_id),
      ip_address: req.ip,
      metadata_json: {
        recycle_bin_id: item.id,
        title_snapshot: item.title_snapshot,
        deleted_by_user_id: item.deleted_by_user_id,
      },
    });

    return res.json({ ok: true, purged_id: item.id, status: "permanently_deleted" });
  };

  return { restoreItem, permanentDeleteItem };
}
