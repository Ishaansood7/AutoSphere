const { z } = require('zod');
const { plainText } = require('./common');

const qcItemSchema = z
  .object({
    label: plainText(60, 1),
    beforeUrl: z.string().trim().max(1000).optional().default(''),
    qcStatus: z.enum(['Passed', 'Failed']),
    afterUrl: z.string().trim().max(1000).optional().default(''),
    reason: plainText(300).optional().default(''),
    repairCostInr: z.coerce.number().finite().min(0).max(500000).optional().default(0),
  })
  .strict();

const otherDamageSchema = z
  .object({
    label: plainText(80, 1),
    photoUrl: z.string().trim().min(1, 'Photo is required for any damage charge').max(1000),
    reason: plainText(300, 2),
    repairCostInr: z.coerce.number().finite().min(0).max(500000),
  })
  .strict();

const damageReportSubmitSchema = z
  .object({
    qcItems: z.array(qcItemSchema).max(20).optional().default([]),
    otherDamages: z.array(otherDamageSchema).max(20).optional().default([]),
    notes: plainText(500).optional().default(''),
  })
  .strict();

module.exports = {
  damageReportSubmitSchema,
};
