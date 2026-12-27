import PDFDocument from "pdfkit";
import fs from "fs";

export interface ShippingLabelOrder {
  order_code: string;
  customer_name: string;
  customer_phone: string;
  shipping_address: string;
  payment_method: "cod" | "gateway" | "card";
  payment_status: "unpaid" | "pending" | "paid" | "failed" | "refunded";
  grand_total: number | string;
  status: string;
  courier_provider?: string | null;
  tracking_code?: string | null;
  items: Array<{ name_bn: string; qty: number; unit_price: number | string }>;
}

export function generateShippingLabelPdf(
  order: ShippingLabelOrder,
  bnFontPath?: string
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    // 4x6 inch parcel sticker (288 x 432 pt)
    const doc = new PDFDocument({ size: [288, 432], margin: 14 });
    const chunks: Buffer[] = [];

    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const hasBnFont = Boolean(bnFontPath && fs.existsSync(bnFontPath));
    if (hasBnFont && bnFontPath) {
      doc.registerFont("bn", bnFontPath);
      doc.font("bn");
    }

    // Header
    doc.rect(14, 14, 260, 48).stroke();
    doc.fontSize(11).text("মেসার্স প্রাচীন কেয়ার লিমিটেড", 22, 20);
    doc.fontSize(8).text("Prachin Omni Care AI — Parcel Label", 22, 36);
    doc.fontSize(9).text(`ORDER: ${order.order_code}`, 155, 22, { align: "right", width: 112 });
    doc.fontSize(8).text(`STATUS: ${order.status.toUpperCase()}`, 155, 38, { align: "right", width: 112 });

    // Courier & Tracking Box
    doc.rect(14, 68, 260, 34).stroke();
    doc.fontSize(9).text(
      `Courier: ${(order.courier_provider || "PENDING_QUEUE").toUpperCase()}`,
      22,
      75
    );
    doc.fontSize(8).text(`Tracking: ${order.tracking_code || "Awaiting Super Admin Approval"}`, 22, 88);

    // Recipient
    doc.rect(14, 108, 260, 108).stroke();
    doc.fontSize(8).text("TO / প্রাপক:", 22, 114);
    doc.fontSize(11).text(order.customer_name, 22, 126);
    doc.fontSize(10).text(`Phone: ${order.customer_phone}`, 22, 142);
    doc.fontSize(9).text(order.shipping_address, 22, 158, { width: 244, height: 52 });

    // Payment & Amount
    const isCod = order.payment_method === "cod" && order.payment_status !== "paid";
    doc.rect(14, 222, 260, 42).stroke();
    doc.fontSize(10).text(
      isCod ? `COD COLLECT: BDT ${order.grand_total}` : `PAID (${order.payment_method.toUpperCase()}): BDT 0`,
      22,
      230
    );
    doc.fontSize(8).text(`Payment Status: ${order.payment_status.toUpperCase()}`, 22, 246);

    // Items summary
    doc.rect(14, 270, 260, 86).stroke();
    doc.fontSize(8).text("ITEMS:", 22, 276);
    let y = 289;
    for (const item of order.items.slice(0, 4)) {
      doc.fontSize(8).text(`• ${item.name_bn} x${item.qty} (৳${item.unit_price})`, 22, y, { width: 244 });
      y += 14;
    }

    // Barcode / QR Placeholder for courier scanner
    doc.rect(14, 362, 180, 54).stroke();
    doc.fontSize(8).text(`*${order.order_code}*`, 24, 384);
    doc.rect(202, 362, 72, 54).stroke();
    doc.fontSize(8).text("QR SLOT", 220, 385);

    doc.end();
  });
}
