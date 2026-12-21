const { z } = require('zod');
const { plainText } = require('./common');

const CONTACT_STATUSES = ['New', 'Read', 'InProgress', 'Resolved', 'Closed'];

const contactCreateBodySchema = z
  .object({
    name: plainText(120).optional(),
    fullName: plainText(120).optional(),
    email: z.string().trim().email('Please provide a valid email address').max(200),
    phone: plainText(30).optional(),
    topic: plainText(120).optional(),
    subject: plainText(200).optional(),
    branch: plainText(120).optional(),
    message: plainText(3000, 2),
    website: z.string().max(200).optional(),
  })
  .strict()
  .refine((data) => Boolean((data.name && data.name.trim()) || (data.fullName && data.fullName.trim())), {
    message: 'Please provide your name',
    path: ['name'],
  })
  .refine((data) => !data.website || data.website.trim() === '', {
    message: 'Automated spam submission rejected',
    path: ['website'],
  });

const contactListQuerySchema = z
  .object({
    status: z.enum(['All', ...CONTACT_STATUSES]).optional(),
  })
  .strict();

const contactUpdateBodySchema = z
  .object({
    status: z.enum(CONTACT_STATUSES).optional(),
    adminNotes: plainText(2000).optional(),
  })
  .strict()
  .refine((data) => data.status !== undefined || data.adminNotes !== undefined, {
    message: 'Provide status or adminNotes to update',
  });

module.exports = {
  contactCreateBodySchema,
  contactListQuerySchema,
  contactUpdateBodySchema,
};
