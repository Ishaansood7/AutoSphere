const { z } = require('zod');
const { dateInputSchema, objectIdSchema, plainText } = require('./common');

const PROTECTION_PLANS = ['basic', 'standard', 'premium'];
const ADDONS = ['gps', 'delivery', 'child_seat'];
const BOOKING_STATUSES = ['Pending', 'Confirmed', 'Active', 'Completed', 'Cancelled'];

const addOnsSchema = z.union([
  z.array(z.enum(ADDONS)).max(10),
  z.string().trim().max(120),
]);

const bookingQuoteSchema = z
  .object({
    vehicleId: objectIdSchema,
    pickupDate: dateInputSchema.optional(),
    from: dateInputSchema.optional(),
    returnDate: dateInputSchema.optional(),
    to: dateInputSchema.optional(),
    protectionPlan: z.enum(PROTECTION_PLANS).optional(),
    addOns: addOnsSchema.optional(),
    campaignCode: z.string().trim().max(32).optional(),
    pickupLocation: plainText(200).optional(),
    paymentPlan: z.enum(['full', 'deposit_first']).optional(),
  })
  .strict();

// Server ignores any client-submitted monetary or booking-status properties (`bookingController` computes them).
const bookingCreateBodySchema = z.object({
  userId: z.string().trim().max(64).optional(),
  vehicleId: z.string().trim().min(1, 'vehicleId is required').max(64),
  pickupDate: dateInputSchema,
  returnDate: dateInputSchema,
  pickupLocation: plainText(200, 1),
  dropoffLocation: plainText(200).optional(),
  protectionPlan: z.enum(PROTECTION_PLANS).optional(),
  paymentPlan: z.enum(['full', 'deposit_first']).optional(),
  addOns: z.array(z.string().trim().max(40)).max(10).optional(),
  agreementAccepted: z.boolean().optional(),
  idempotencyKey: z.string().trim().max(128).optional(),
  campaignCode: z.string().trim().max(32).optional(),
});

const bookingIdQuoteQuerySchema = z
  .object({
    newReturnDate: dateInputSchema.optional(),
  })
  .strict();

const bookingCancelBodySchema = z
  .object({
    reason: plainText(500).optional(),
  })
  .strict()
  .optional();

const bookingExtendBodySchema = z
  .object({
    newReturnDate: dateInputSchema.optional(),
    extraDays: z.coerce.number().int().min(1).max(30).optional(),
  })
  .strict();

const bookingStatusBodySchema = z
  .object({
    status: z.enum(BOOKING_STATUSES),
    reason: plainText(500).optional(),
  })
  .strict();

module.exports = {
  bookingQuoteSchema,
  bookingCreateBodySchema,
  bookingIdQuoteQuerySchema,
  bookingCancelBodySchema,
  bookingExtendBodySchema,
  bookingStatusBodySchema,
};
