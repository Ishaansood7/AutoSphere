const { z } = require('zod');
const { objectIdSchema, plainText } = require('./common');

const paymentOrderBodySchema = z
  .object({
    bookingId: objectIdSchema,
    purpose: z.enum(['booking', 'pickup_balance', 'settlement_due']).optional(),
    idempotencyKey: z.string().trim().max(128).optional(),
  })
  .strict();

const paymentVerifyBodySchema = z
  .object({
    bookingId: objectIdSchema,
    razorpay_order_id: z.string().trim().min(1).max(120),
    razorpay_payment_id: z.string().trim().min(1).max(120),
    razorpay_signature: z.string().trim().min(1).max(256),
  })
  .strict();

const paymentRefundBodySchema = z
  .object({
    amount: z.coerce.number().finite().positive().max(10000000).optional(),
    reason: plainText(300).optional(),
    idempotencyKey: z.string().trim().max(128).optional(),
  })
  .strict()
  .optional();

const invoiceQuerySchema = z
  .object({
    format: z.enum(['json', 'html']).optional(),
  })
  .strict();

module.exports = {
  paymentOrderBodySchema,
  paymentVerifyBodySchema,
  paymentRefundBodySchema,
  invoiceQuerySchema,
};
