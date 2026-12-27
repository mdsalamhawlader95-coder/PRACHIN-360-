import { Request, Response } from "express";

export type CourierProvider = "redx" | "pathao" | "steadfast" | "paperfly" | "ecourier";

export interface CourierQueueRow {
  id: number;
  order_id: number;
  order_code: string;
  courier_provider: CourierProvider;
  queue_status: "pending_approval" | "booking_in_progress" | "booked" | "failed" | "rto";
  tracking_code: string | null;
  customer_name: string;
  customer_phone: string;
  shipping_address: string;
  grand_total: number;
  payment_method: "cod" | "gateway" | "card";
  payment_status: "unpaid" | "pending" | "paid" | "failed" | "refunded";
  item_description?: string;
  quantity?: number;
  note?: string;
}

export interface CourierProviderAdapter {
  createParcel(input: {
    orderCode: string;
    recipientName: string;
    recipientPhone: string;
    recipientAddress: string;
    codAmount: number;
    note?: string;
    quantity?: number;
    weightKg?: number;
    itemDescription?: string;
    deliveryArea?: string;
  }): Promise<{
    consignmentId: string;
    trackingCode: string;
    status?: string;
    rawResponse: Record<string, unknown>;
  }>;
}

export interface CourierControllerDeps {
  adapters: Record<CourierProvider, CourierProviderAdapter>;
  getQueueItem: (queueId: number) => Promise<CourierQueueRow | null>;
  claimQueueItemForBooking: (queueId: number) => Promise<boolean>;
  markQueueBooked: (params: {
    queueId: number;
    orderId: number;
    courierProvider: CourierProvider;
    consignmentId: string;
    trackingCode: string;
    bookedByUserId: number;
    providerResponse: Record<string, unknown>;
  }) => Promise<void>;
  markQueueFailed: (params: {
    queueId: number;
    providerResponse: Record<string, unknown>;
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

export function createCourierQueueController(deps: CourierControllerDeps) {
  const bookCourierItem = async (req: Request, res: Response) => {
    const queueId = Number(req.params.id);
    if (!Number.isInteger(queueId) || queueId <= 0) {
      return res.status(400).json({ code: "INVALID_QUEUE_ID", message: "অবৈধ কিউ আইডি।" });
    }

    const item = await deps.getQueueItem(queueId);
    if (!item) {
      return res.status(404).json({ code: "NOT_FOUND", message: "কুরিয়ার কিউ রেকর্ড পাওয়া যায়নি।" });
    }

    if (item.queue_status === "booked" && item.tracking_code) {
      return res.status(409).json({
        code: "ALREADY_BOOKED",
        tracking_code: item.tracking_code,
        message: "এই অর্ডারটি ইতিমধ্যে কুরিয়ারে বুক করা হয়েছে।",
      });
    }

    const claimed = await deps.claimQueueItemForBooking(queueId);
    if (!claimed) {
      return res.status(409).json({
        code: "BOOKING_IN_PROGRESS",
        message: "এই অর্ডারটির বুকিং বর্তমানে প্রক্রিয়াধীন আছে।",
      });
    }

    const rawProvider = String(req.body?.courier_provider || item.courier_provider || "").toLowerCase();
    const provider = (["redx", "pathao", "steadfast", "paperfly", "ecourier"].includes(rawProvider)
      ? rawProvider
      : item.courier_provider) as CourierProvider;
    const adapter = deps.adapters[provider];
    if (!adapter) {
      await deps.markQueueFailed({ queueId, providerResponse: { error: "UNSUPPORTED_PROVIDER" } });
      return res.status(400).json({ code: "UNSUPPORTED_PROVIDER", message: "কুরিয়ার অ্যাডাপ্টার কনফিগার করা নেই।" });
    }

    const codAmount =
      item.payment_method === "cod" && item.payment_status !== "paid" ? Number(item.grand_total) : 0;
    const user = (req as any).user;

    try {
      const result = await adapter.createParcel({
        orderCode: item.order_code,
        recipientName: item.customer_name,
        recipientPhone: item.customer_phone,
        recipientAddress: item.shipping_address,
        codAmount,
        itemDescription: item.item_description,
        quantity: item.quantity,
        note: item.note,
      });

      await deps.markQueueBooked({
        queueId,
        orderId: item.order_id,
        courierProvider: provider,
        consignmentId: result.consignmentId,
        trackingCode: result.trackingCode,
        bookedByUserId: user?.id ?? 1,
        providerResponse: result.rawResponse,
      });

      await deps.writeAuditLog({
        actor_user_id: user?.id ?? null,
        actor_email: user?.email ?? null,
        actor_role: user?.role ?? "admin",
        agent_name: "omni_care_ai",
        action: "courier_booking_confirmed",
        target_type: "courier_queue",
        target_id: String(queueId),
        ip_address: req.ip,
        metadata_json: {
          order_id: item.order_id,
          order_code: item.order_code,
          provider,
          consignment_id: result.consignmentId,
          tracking_code: result.trackingCode,
          cod_amount: codAmount,
        },
      });

      return res.json({
        ok: true,
        queue_id: queueId,
        order_code: item.order_code,
        courier_provider: provider,
        consignment_id: result.consignmentId,
        tracking_code: result.trackingCode,
        courier_status: result.status || "booked",
        status: "Courier Booked",
      });
    } catch (err) {
      const errorObj = err as { code?: string; message?: string };
      const isNotConfigured = errorObj?.code === "COURIER_NOT_CONFIGURED";
      const errorMessage = errorObj?.message || "Courier API failed";
      await deps.markQueueFailed({ queueId, providerResponse: { error: errorMessage } });

      await deps.writeAuditLog({
        actor_user_id: user?.id ?? null,
        actor_email: user?.email ?? null,
        actor_role: user?.role ?? "admin",
        agent_name: "omni_care_ai",
        action: "courier_booking_failed",
        target_type: "courier_queue",
        target_id: String(queueId),
        ip_address: req.ip,
        metadata_json: { order_code: item.order_code, provider, error: errorMessage },
      });

      return res.status(isNotConfigured ? 400 : 502).json({
        code: isNotConfigured ? "COURIER_NOT_CONFIGURED" : "COURIER_BOOKING_FAILED",
        message: isNotConfigured
          ? errorMessage
          : `কুরিয়ার বুকিং সম্পন্ন করা যায়নি: ${errorMessage}`,
      });
    }
  };

  return { bookCourierItem };
}
