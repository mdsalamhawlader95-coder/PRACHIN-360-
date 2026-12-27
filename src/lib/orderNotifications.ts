import nodemailer from 'nodemailer';

export interface OrderNotificationPayload {
  orderCode: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  customerAddress: string;
  customerAge?: string;
  issueNote?: string;
  paymentMethod: string;
  status: string;
}

export interface NotificationChannelStatus {
  smtpConfigured: boolean;
  adminNotifyEmailSet: boolean;
  whatsappApiConfigured: boolean;
  adminWhatsappNumber: string;
}

function isSet(key: string): boolean {
  return Boolean((process.env[key] || '').trim());
}

export function getNotificationStatus(): NotificationChannelStatus {
  return {
    smtpConfigured: isSet('SMTP_HOST') && isSet('SMTP_USER') && isSet('SMTP_PASS'),
    adminNotifyEmailSet: isSet('ADMIN_NOTIFY_EMAIL'),
    whatsappApiConfigured:
      isSet('WHATSAPP_API_URL') &&
      isSet('WHATSAPP_TOKEN') &&
      isSet('WHATSAPP_PHONE_NUMBER_ID') &&
      isSet('ADMIN_WHATSAPP_NUMBER'),
    adminWhatsappNumber: (process.env.ADMIN_WHATSAPP_NUMBER || '8801758401861').replace(/\D/g, ''),
  };
}

export function buildWhatsAppOrderUrl(order: OrderNotificationPayload, targetPhone?: string): string {
  const digits = (targetPhone || process.env.ADMIN_WHATSAPP_NUMBER || '8801758401861').replace(/\D/g, '');
  const phone = digits.startsWith('01') ? `88${digits}` : digits;
  const text = [
    `নতুন অর্ডার — প্রাচীন বাজার`,
    `অর্ডার কোড: ${order.orderCode}`,
    `পণ্য: ${order.productName} × ${order.quantity}`,
    `মোট: ৳${order.totalPrice}`,
    `পেমেন্ট: ${order.paymentMethod}`,
    `স্ট্যাটাস: ${order.status}`,
    `নাম: ${order.customerName}`,
    `ফোন: ${order.customerPhone}`,
    `ঠিকানা: ${order.customerAddress}`,
    order.issueNote ? `নোট: ${order.issueNote}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

async function sendSmtpEmail(to: string, subject: string, text: string): Promise<boolean> {
  if (!isSet('SMTP_HOST') || !isSet('SMTP_USER') || !isSet('SMTP_PASS')) {
    return false;
  }
  const port = Number(process.env.SMTP_PORT || 587);
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST!.trim(),
    port,
    secure: port === 465,
    auth: {
      user: process.env.SMTP_USER!.trim(),
      pass: process.env.SMTP_PASS!.trim(),
    },
  });
  await transporter.sendMail({
    from: process.env.SMTP_FROM?.trim() || process.env.SMTP_USER!.trim(),
    to,
    subject,
    text,
  });
  return true;
}

async function sendWhatsAppCloudAlert(order: OrderNotificationPayload): Promise<boolean> {
  if (
    !isSet('WHATSAPP_API_URL') ||
    !isSet('WHATSAPP_TOKEN') ||
    !isSet('WHATSAPP_PHONE_NUMBER_ID') ||
    !isSet('ADMIN_WHATSAPP_NUMBER')
  ) {
    return false;
  }
  const baseUrl = process.env.WHATSAPP_API_URL!.trim().replace(/\/+$/, '');
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID!.trim();
  const token = process.env.WHATSAPP_TOKEN!.trim();
  const adminNumberRaw = process.env.ADMIN_WHATSAPP_NUMBER!.replace(/\D/g, '');
  const adminNumber = adminNumberRaw.startsWith('01') ? `88${adminNumberRaw}` : adminNumberRaw;

  const message = [
    `নতুন অর্ডার (${order.orderCode}) — প্রাচীন বাজার`,
    `পণ্য: ${order.productName} × ${order.quantity}`,
    `মোট: ৳${order.totalPrice} | ${order.paymentMethod}`,
    `স্ট্যাটাস: ${order.status}`,
    `কাস্টমার: ${order.customerName} (${order.customerPhone})`,
    `ঠিকানা: ${order.customerAddress}`,
  ].join('\n');

  const res = await fetch(`${baseUrl}/${encodeURIComponent(phoneNumberId)}/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: adminNumber,
      type: 'text',
      text: { body: message },
    }),
  });
  return res.ok;
}

/**
 * Non-blocking order notification pipeline.
 * Failures in SMTP or WhatsApp never fail or roll back the database order creation.
 */
export async function notifyNewOrder(order: OrderNotificationPayload): Promise<{
  adminEmailSent: boolean;
  customerEmailSent: boolean;
  whatsappSent: boolean;
}> {
  const result = {
    adminEmailSent: false,
    customerEmailSent: false,
    whatsappSent: false,
  };

  const summary = [
    `অর্ডার কোড: ${order.orderCode}`,
    `পণ্য: ${order.productName} × ${order.quantity}`,
    `একক মূল্য: ৳${order.unitPrice}`,
    `মোট মূল্য: ৳${order.totalPrice}`,
    `পেমেন্ট পদ্ধতি: ${order.paymentMethod}`,
    `স্ট্যাটাস: ${order.status}`,
    `কাস্টমারের নাম: ${order.customerName}`,
    `মোবাইল নম্বর: ${order.customerPhone}`,
    order.customerAge ? `বয়স: ${order.customerAge}` : '',
    `ঠিকানা: ${order.customerAddress}`,
    order.issueNote ? `সমস্যা/নোট: ${order.issueNote}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  // 1. Admin Gmail / SMTP alert
  try {
    const adminEmail = (process.env.ADMIN_NOTIFY_EMAIL || '').trim();
    if (adminEmail) {
      result.adminEmailSent = await sendSmtpEmail(
        adminEmail,
        `[প্রাচীন বাজার] নতুন অর্ডার ${order.orderCode} (৳${order.totalPrice})`,
        `একটি নতুন অর্ডার এসেছে।\n\n${summary}`,
      );
    }
  } catch (err) {
    console.error('Admin order email notification failed (non-blocking):', err);
  }

  // 2. Customer confirmation email (only if customer provided email)
  try {
    if (order.customerEmail) {
      result.customerEmailSent = await sendSmtpEmail(
        order.customerEmail,
        `প্রাচীন বাজার — আপনার অর্ডার গ্রহণ করা হয়েছে (${order.orderCode})`,
        `প্রিয় ${order.customerName},\n\nপ্রাচীন বাজারে অর্ডার করার জন্য ধন্যবাদ। আপনার অর্ডারের বিবরণ:\n\n${summary}\n\nআমাদের প্রতিনিধি শীঘ্রই আপনার সাথে যোগাযোগ করবেন।\n\nধন্যবাদ,\nপ্রাচীন বাজার`,
      );
    }
  } catch (err) {
    console.error('Customer order email notification failed (non-blocking):', err);
  }

  // 3. Meta WhatsApp Cloud API notification to Admin
  try {
    result.whatsappSent = await sendWhatsAppCloudAlert(order);
  } catch (err) {
    console.error('WhatsApp Cloud API notification failed (non-blocking):', err);
  }

  return result;
}
