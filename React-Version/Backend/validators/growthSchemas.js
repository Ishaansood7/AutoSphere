const { z } = require('zod');
const { dateInputSchema, objectIdSchema, plainText } = require('./common');

const reviewCreateSchema = z
  .object({
    bookingId: objectIdSchema,
    rating: z.coerce.number().int().min(1).max(5),
    title: plainText(120).optional(),
    comment: plainText(1000, 3),
  })
  .strict();

const reviewModerateSchema = z
  .object({
    status: z.enum(['Approved', 'Rejected']),
    moderationNote: plainText(300).optional(),
  })
  .strict();

const corporateCreateSchema = z
  .object({
    companyName: plainText(140, 2),
    gstin: z.string().trim().min(10).max(20),
    billingAddress: plainText(300, 5),
    billingEmail: z.string().trim().email('Invalid billing email').max(160),
  })
  .strict();

const corporateModerateSchema = z
  .object({
    status: z.enum(['Approved', 'Suspended']),
    creditLimitInr: z.coerce.number().finite().min(0).max(10000000).optional(),
  })
  .strict();

const campaignCreateSchema = z
  .object({
    code: z.string().trim().min(3).max(32),
    kind: z.enum(['campaign', 'referral']).optional(),
    discountType: z.enum(['percent', 'flat']),
    value: z.coerce.number().finite().positive().max(100000),
    minSpendInr: z.coerce.number().finite().min(0).max(1000000).optional(),
    maxDiscountInr: z.coerce.number().finite().min(0).max(500000).optional(),
    expiresAt: dateInputSchema,
    maxUses: z.coerce.number().int().min(1).max(100000).optional(),
  })
  .strict();

const campaignValidateSchema = z
  .object({
    code: z.string().trim().min(2).max(32),
    subtotalInr: z.coerce.number().finite().min(0).max(10000000),
    totalDays: z.coerce.number().int().min(1).max(365).optional(),
    vehicleCategory: z.string().trim().max(40).optional(),
    addOns: z.array(z.string().trim().max(40)).max(10).optional(),
  })
  .strict();

const branchTransferCreateSchema = z
  .object({
    vehicleId: objectIdSchema,
    fromBranch: plainText(120, 2),
    toBranch: plainText(120, 2),
    scheduledAt: dateInputSchema,
    notes: plainText(300).optional(),
  })
  .strict();

const branchTransferUpdateSchema = z
  .object({
    status: z.enum(['Scheduled', 'InTransit', 'Completed', 'Cancelled']),
  })
  .strict();

const telemetryIngestSchema = z
  .object({
    vehicleId: objectIdSchema,
    lat: z.coerce.number().finite().min(-90).max(90),
    lng: z.coerce.number().finite().min(-180).max(180),
    odometerKm: z.coerce.number().finite().min(0).max(5000000),
    fuelOrBatteryPercent: z.coerce.number().finite().min(0).max(100),
    speedKmh: z.coerce.number().finite().min(0).max(350).optional(),
  })
  .strict();

const newsletterSubscribeSchema = z
  .object({
    email: z.string().trim().email('Please enter a valid email address').max(160),
  })
  .strict();

const loyaltyCardCreateSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9_-]{3,32}$/, 'Code must be 3-32 uppercase alphanumeric characters')
      .optional()
      .or(z.literal('')),
    title: z.string().trim().min(2, 'Title is required').max(80),
    description: z.string().trim().max(240).optional().default(''),
    rewardType: z.enum(['percent', 'flat', 'free_addon']),
    value: z.coerce.number().min(0).max(50000).default(0),
    freeAddonId: z.enum(['gps', 'delivery', 'child_seat']).nullable().optional(),
    assignedUserEmail: z.string().trim().email('Invalid customer email').optional().or(z.literal('')),
    minTier: z.enum(['Bronze', 'Silver', 'Gold', 'Platinum']).default('Bronze'),
    minSpendInr: z.coerce.number().min(0).default(0),
    minDays: z.coerce.number().int().min(1).max(90).default(1),
    allowedCategories: z.array(z.string().trim().min(1).max(40)).max(12).optional().default([]),
    maxDiscountInr: z.coerce.number().min(0).default(5000),
    maxUsesTotal: z.coerce.number().int().min(1).max(10000).default(1),
    maxUsesPerUser: z.coerce.number().int().min(1).max(100).default(1),
    startsAt: z.coerce.date().optional(),
    expiresAt: z.coerce.date(),
    notes: z.string().trim().max(300).optional().default(''),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.rewardType === 'percent' && (data.value < 1 || data.value > 50)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['value'],
        message: 'Percentage reward must be between 1% and 50%',
      });
    }
    if (data.rewardType === 'flat' && data.value < 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['value'],
        message: 'Flat INR reward must be at least ₹1',
      });
    }
    if (data.rewardType === 'free_addon' && !data.freeAddonId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['freeAddonId'],
        message: 'Select a complimentary add-on for free_addon rewards',
      });
    }
  });

const loyaltyCardUpdateSchema = z
  .object({
    status: z.enum(['Active', 'Paused', 'Revoked']).optional(),
    expiresAt: z.coerce.date().optional(),
    maxUsesTotal: z.coerce.number().int().min(1).max(10000).optional(),
    notes: z.string().trim().max(300).optional(),
  })
  .strict();

module.exports = {
  reviewCreateSchema,
  reviewModerateSchema,
  corporateCreateSchema,
  corporateModerateSchema,
  campaignCreateSchema,
  campaignValidateSchema,
  branchTransferCreateSchema,
  branchTransferUpdateSchema,
  telemetryIngestSchema,
  newsletterSubscribeSchema,
  loyaltyCardCreateSchema,
  loyaltyCardUpdateSchema,
};
