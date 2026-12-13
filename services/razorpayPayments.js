import Razorpay from "razorpay";
import { env } from "../config/env.js";
import { Order } from "../models/Order.js";
import { HttpError } from "../utils/httpError.js";

export const QR_VALIDITY_SECONDS = 15 * 60;

export function razorpayClient() {
  return new Razorpay({ key_id: env.RAZORPAY_KEY_ID, key_secret: env.RAZORPAY_KEY_SECRET });
}

export function amountInPaise(order) {
  return Math.round(Number(order.amountBreakup?.grandTotal ?? 0) * 100);
}

export function razorpayDescription(error) {
  return error?.error?.description
    ?? error?.error?.reason
    ?? error?.description
    ?? error?.message
    ?? "Unknown Razorpay error";
}

// Razorpay replies 404 "The requested URL was not found on the server" when the
// account does not have QR Codes enabled, because type: "upi_qr" is an on-demand
// feature. That is a configuration problem on the Razorpay account, not a bad
// request from us, so it must not be reported as a generic provider failure.
export function isQrFeatureUnavailable(error) {
  const status = error?.statusCode ?? error?.status ?? error?.response?.status;
  return status === 404 || /requested URL was not found on the server|no Route matched/i.test(razorpayDescription(error));
}

export function qrCreationHttpError(error) {
  if (isQrFeatureUnavailable(error)) {
    return new HttpError(503, "UPI QR is not enabled for this Razorpay account. Turn on QR Codes in the Razorpay Dashboard (upi_qr is an on-demand feature) or ask Razorpay support to activate it, then tap Try again.");
  }
  return new HttpError(502, `Unable to generate a UPI QR: ${razorpayDescription(error)}`);
}

// Creates a native UPI QR through Razorpay's QR Code API (POST /v1/payments/qr_codes).
// It is not a payment link and not a locally generated QR.
export async function createUpiQr(order, client = razorpayClient()) {
  const amount = amountInPaise(order);
  if (amount < 100) throw new HttpError(400, "UPI payments need an order total of at least ₹1");
  const expiresAt = Math.floor(Date.now() / 1000) + QR_VALIDITY_SECONDS;
  const qr = await client.qrCode.create({
    type: "upi_qr",
    name: "Nibble",
    usage: "single_use",
    fixed_amount: true,
    payment_amount: amount,
    description: `Nibble order ${order.orderNumber}`,
    close_by: expiresAt,
    notes: { orderId: order._id.toString(), orderNumber: order.orderNumber }
  });
  if (!qr?.id || !qr?.image_url) throw new Error("Razorpay did not return a UPI QR image");
  return { id: qr.id, imageUrl: qr.image_url, amount, expiresAt: qr.close_by ?? expiresAt };
}

export async function fetchUpiQr(qrCodeId) {
  return razorpayClient().qrCode.fetch(qrCodeId);
}

export async function closeUpiQr(qrCodeId) {
  try {
    const qr = await fetchUpiQr(qrCodeId);
    if (qr.status === "active") await razorpayClient().qrCode.close(qrCodeId);
  } catch (error) {
    console.warn(`Could not close Razorpay QR ${qrCodeId}: ${razorpayDescription(error)}`);
  }
}

// Looks up the QR's payments at Razorpay and returns one only when the provider
// confirms a captured INR payment for exactly this order's amount.
export async function findCapturedQrPayment(order, client = razorpayClient()) {
  if (!order.razorpayQrCodeId) return null;
  const expectedAmount = amountInPaise(order);
  const payments = await client.qrCode.fetchAllPayments(order.razorpayQrCodeId, { count: 10 });
  for (const candidate of payments.items ?? []) {
    if (!candidate?.id || candidate.currency !== "INR" || candidate.amount !== expectedAmount) continue;
    if (candidate.status !== "captured") continue;
    try {
      const payment = await client.payments.fetch(candidate.id);
      if (payment?.status === "captured" && payment.amount === expectedAmount && payment.currency === "INR") {
        return payment;
      }
    } catch (error) {
      console.warn(`Could not fetch Razorpay payment ${candidate.id}: ${razorpayDescription(error)}`);
    }
  }
  return null;
}

// Idempotent settlement: the condition means a duplicate webhook or a second
// polling request cannot update an already-paid or closed order again.
export async function markOrderPaid(orderId, { paymentId, qrCodeId } = {}) {
  const update = { paymentStatus: "paid", paidAt: new Date() };
  if (paymentId) update.razorpayPaymentId = paymentId;
  if (qrCodeId) update.razorpayQrCodeId = qrCodeId;
  return Order.findOneAndUpdate(
    { _id: orderId, paymentStatus: { $ne: "paid" }, status: { $nin: ["cancelled", "rejected"] } },
    { $set: update },
    { new: true }
  );
}
