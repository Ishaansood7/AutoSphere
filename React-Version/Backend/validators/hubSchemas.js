const { z } = require('zod');
const { plainText } = require('./common');

const hubCreateSchema = z
  .object({
    name: plainText(120, 2),
    city: plainText(80, 2),
    state: plainText(80).optional(),
    address: plainText(300).optional(),
    lat: z.coerce.number().finite().min(-90).max(90),
    lng: z.coerce.number().finite().min(-180).max(180),
    isActive: z.boolean().optional(),
  })
  .strict();

const hubUpdateSchema = hubCreateSchema
  .partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one hub field to update',
  });

module.exports = {
  hubCreateSchema,
  hubUpdateSchema,
};
