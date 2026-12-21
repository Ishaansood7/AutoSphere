const { z } = require('zod');
const { plainText } = require('./common');

const registerBodySchema = z
  .object({
    name: plainText(80, 2),
    email: z.string().trim().min(3, 'Valid email is required').max(200),
    phone: z.string().trim().min(7, 'Phone number is required').max(30),
    password: z.string().min(1, 'Password is required').max(256),
    termsAccepted: z.boolean().optional(),
    privacyAccepted: z.boolean().optional(),
    consentVersion: z.string().trim().max(40).optional(),
  })
  .strict();

const deleteAccountBodySchema = z
  .object({
    password: z.string().min(1, 'Password is required to delete account').max(256),
  })
  .strict();

const loginBodySchema = z
  .object({
    email: z.string().trim().min(1, 'Email is required').max(200),
    password: z.string().min(1, 'Password is required').max(256),
  })
  .strict();

const forgotPasswordBodySchema = z
  .object({
    email: z.string().trim().min(3, 'Email is required').max(200),
  })
  .strict();

const resetPasswordBodySchema = z
  .object({
    token: z.string().trim().min(10, 'Invalid reset token').max(256),
    password: z.string().min(8, 'Password must be at least 8 characters long').max(128),
  })
  .strict();

const verifyEmailBodySchema = z
  .object({
    token: z.string().trim().min(10, 'Invalid verification token').max(256),
  })
  .strict();

const optionalEmptyBodySchema = z.object({}).strict().optional();

module.exports = {
  registerBodySchema,
  loginBodySchema,
  forgotPasswordBodySchema,
  resetPasswordBodySchema,
  verifyEmailBodySchema,
  optionalEmptyBodySchema,
  deleteAccountBodySchema,
};
