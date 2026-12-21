const { z } = require('zod');
const { dateInputSchema, plainText } = require('./common');

const VEHICLE_STATUSES = ['Available', 'Maintenance', 'Retired'];
const TRANSMISSIONS = ['Manual', 'Automatic'];
const FUEL_TYPES = ['Petrol', 'Diesel', 'Electric', 'Hybrid', 'CNG'];

const filterParamsShape = {
  query: plainText(120).optional(),
  q: plainText(120).optional(),
  search: plainText(120).optional(),
  category: plainText(80).optional(),
  brand: plainText(80).optional(),
  location: plainText(120).optional(),
  branch: plainText(120).optional(),
  fuelType: plainText(40).optional(),
  transmission: plainText(40).optional(),
  seats: z.coerce.number().int().min(1).max(20).optional(),
  minSeats: z.coerce.number().int().min(1).max(20).optional(),
  minPricePerDay: z.coerce.number().finite().min(0).max(500000).optional(),
  minPrice: z.coerce.number().finite().min(0).max(500000).optional(),
  maxPricePerDay: z.coerce.number().finite().min(0).max(500000).optional(),
  maxPrice: z.coerce.number().finite().min(0).max(500000).optional(),
  status: z.enum(VEHICLE_STATUSES).optional(),
  available: z.union([z.boolean(), z.enum(['true', 'false'])]).optional(),
  pickupDate: dateInputSchema.optional(),
  from: dateInputSchema.optional(),
  returnDate: dateInputSchema.optional(),
  to: dateInputSchema.optional(),
  page: z.coerce.number().int().min(1).max(1000).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  sort: z.string().trim().max(40).optional(),
};

const vehicleQuerySchema = z.object(filterParamsShape);
const vehicleSearchBodySchema = z.object(filterParamsShape).strict();

const availabilityQuerySchema = z
  .object({
    from: dateInputSchema.optional(),
    to: dateInputSchema.optional(),
    pickupDate: dateInputSchema.optional(),
    returnDate: dateInputSchema.optional(),
  })
  .strict();

const blackoutEntrySchema = z
  .object({
    startDate: dateInputSchema,
    endDate: dateInputSchema,
    reason: plainText(200).optional(),
  })
  .strict();

const vehicleBaseFields = {
  name: plainText(120, 1),
  brand: plainText(80, 1),
  model: plainText(80, 1),
  category: plainText(60, 1),
  year: z.coerce.number().int().min(1990).max(2035),
  location: plainText(120).optional(),
  branch: plainText(120).optional(),
  registrationNumber: z.string().trim().max(40).optional(),
  status: z.enum(VEHICLE_STATUSES).optional(),
  transmission: z.enum(TRANSMISSIONS),
  fuelType: z.enum(FUEL_TYPES),
  seats: z.coerce.number().int().min(1).max(20),
  pricePerDay: z.coerce.number().finite().min(0).max(500000),
  price: z.coerce.number().finite().min(0).max(50000000).optional(),
  deposit: z.coerce.number().finite().min(0).max(500000).optional(),
  mileageLimitPerDay: z.coerce.number().finite().min(0).max(10000).optional(),
  extraKmChargeInr: z.coerce.number().finite().min(0).max(1000).optional(),
  mileageRules: z
    .array(
      z
        .object({
          minDays: z.coerce.number().int().min(1).max(365),
          maxDays: z.coerce.number().int().min(1).max(365).nullable().optional(),
          kmPerDay: z.coerce.number().finite().min(0).max(10000),
        })
        .strict()
    )
    .max(10)
    .optional(),
  image: z.string().trim().min(1, 'Vehicle image is required').max(1000),
  images: z.array(z.string().trim().max(1000)).max(20).optional(),
  qcBaselinePhotos: z
    .array(
      z
        .object({
          label: plainText(60, 1),
          url: z.string().trim().min(1).max(1000),
          note: plainText(200).optional(),
        })
        .strict()
    )
    .max(12)
    .optional(),
  description: plainText(2000).optional(),
  features: z.array(plainText(80)).max(30).optional(),
  blackoutDates: z.array(blackoutEntrySchema).max(50).optional(),
  available: z.boolean().optional(),
};

const vehicleCreateBodySchema = z.object(vehicleBaseFields).strict();

const vehicleUpdateBodySchema = z
  .object({
    ...vehicleBaseFields,
    forceMaintenance: z.boolean().optional(),
  })
  .partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one vehicle field to update',
  });

module.exports = {
  vehicleQuerySchema,
  vehicleSearchBodySchema,
  availabilityQuerySchema,
  vehicleCreateBodySchema,
  vehicleUpdateBodySchema,
};
