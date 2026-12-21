const { z } = require('zod');
const { dateInputSchema, plainText } = require('./common');

const pricingRuleBaseShape = {
  name: plainText(80, 2),
  ruleType: z.enum(['weekend', 'seasonal', 'demand', 'duration', 'hub']),
  adjustmentPercent: z.coerce.number().finite().min(-35).max(60),
  category: plainText(40).optional().default(''),
  hub: plainText(120).optional().default(''),
  daysOfWeek: z.array(z.coerce.number().int().min(0).max(6)).max(7).optional(),
  startDate: dateInputSchema.nullable().optional(),
  endDate: dateInputSchema.nullable().optional(),
  minDays: z.coerce.number().int().min(1).max(365).optional(),
  minUtilizationPercent: z.coerce.number().finite().min(0).max(100).optional(),
  isActive: z.boolean().optional(),
};

const pricingRuleCreateSchema = z
  .object(pricingRuleBaseShape)
  .strict()
  .superRefine((data, ctx) => {
    if (data.ruleType === 'seasonal' && (!data.startDate || !data.endDate)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['startDate'],
        message: 'Seasonal rules require both startDate and endDate',
      });
    }
    if (data.ruleType === 'hub' && !String(data.hub || '').trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['hub'],
        message: 'Hub-wise surge rules require selecting a hub',
      });
    }
  });

const pricingRuleUpdateSchema = z
  .object({
    name: plainText(80, 2).optional(),
    adjustmentPercent: z.coerce.number().finite().min(-35).max(60).optional(),
    category: plainText(40).optional(),
    hub: plainText(120).optional(),
    daysOfWeek: z.array(z.coerce.number().int().min(0).max(6)).max(7).optional(),
    startDate: dateInputSchema.nullable().optional(),
    endDate: dateInputSchema.nullable().optional(),
    minDays: z.coerce.number().int().min(1).max(365).optional(),
    minUtilizationPercent: z.coerce.number().finite().min(0).max(100).optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one pricing rule field to update',
  });

module.exports = {
  pricingRuleCreateSchema,
  pricingRuleUpdateSchema,
};
