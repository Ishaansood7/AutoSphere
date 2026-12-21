const { z } = require('zod');
const { dateInputSchema, plainText } = require('./common');

const adminBookingsQuerySchema = z
  .object({
    status: z.enum(['All', 'Pending', 'Confirmed', 'Active', 'Completed', 'Cancelled']).optional(),
    paymentStatus: z.enum(['All', 'Unpaid', 'Paid', 'Refunded']).optional(),
    from: dateInputSchema.optional(),
    to: dateInputSchema.optional(),
    q: plainText(120).optional(),
    page: z.coerce.number().int().min(1).max(1000).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();

const adminUsersQuerySchema = z
  .object({
    q: plainText(120).optional(),
    role: z.enum(['All', 'customer', 'admin']).optional(),
    isActive: z.enum(['All', 'true', 'false']).optional(),
    page: z.coerce.number().int().min(1).max(1000).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();

const adminUserUpdateBodySchema = z
  .object({
    isActive: z.boolean().optional(),
    role: z.enum(['customer', 'admin']).optional(),
  })
  .strict()
  .refine((data) => data.isActive !== undefined || data.role !== undefined, {
    message: 'Provide isActive or role to update',
  });

const adminPaymentsQuerySchema = z
  .object({
    status: z
      .enum(['All', 'Created', 'Authorized', 'Captured', 'PartiallyRefunded', 'Refunded', 'Failed'])
      .optional(),
    mode: z.enum(['All', 'test', 'live']).optional(),
    q: plainText(120).optional(),
    page: z.coerce.number().int().min(1).max(1000).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();

const adminAuditLogsQuerySchema = z
  .object({
    entityType: z
      .enum(['All', 'Vehicle', 'Booking', 'User', 'Contact', 'Payment', 'MediaAsset'])
      .optional(),
    action: plainText(80).optional(),
    entityId: z.string().trim().max(80).optional(),
    page: z.coerce.number().int().min(1).max(1000).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();

const adminBookingSettlementSchema = z
  .object({
    odometerStartKm: z.coerce.number().finite().min(0).max(2000000).optional(),
    odometerEndKm: z.coerce.number().finite().min(0).max(2000000).optional(),
    lateFee: z.coerce.number().finite().min(0).max(500000).optional(),
    fuelFee: z.coerce.number().finite().min(0).max(500000).optional(),
    damageFee: z.coerce.number().finite().min(0).max(500000).optional(),
    tollOrFineFee: z.coerce.number().finite().min(0).max(500000).optional(),
    inspectionPassed: z.boolean().optional(),
    inspectionChecklist: z
      .object({
        exteriorClean: z.boolean().optional(),
        interiorClean: z.boolean().optional(),
        tiresAndLightsOk: z.boolean().optional(),
        documentsAndKeysReturned: z.boolean().optional(),
        fastagIntact: z.boolean().optional(),
      })
      .strict()
      .optional(),
    notes: plainText(500).optional(),
  })
  .strict();

const adminDepositRefundSchema = z
  .object({
    forceDeduct: z.boolean().optional(),
    notes: plainText(500).optional(),
  })
  .strict()
  .optional();

const adminCollectBalanceSchema = z
  .object({
    method: z.enum(['cash', 'upi', 'card_pos', 'bank_transfer']).optional().default('upi'),
    reference: plainText(120).optional().default(''),
    notes: plainText(300).optional().default(''),
  })
  .strict()
  .optional();

module.exports = {
  adminBookingsQuerySchema,
  adminUsersQuerySchema,
  adminUserUpdateBodySchema,
  adminPaymentsQuerySchema,
  adminAuditLogsQuerySchema,
  adminBookingSettlementSchema,
  adminDepositRefundSchema,
  adminCollectBalanceSchema,
};
