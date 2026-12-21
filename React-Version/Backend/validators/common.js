const { z } = require('zod');
const { sanitizePlainText } = require('../middleware/sanitizeMiddleware');

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

const objectIdSchema = z
  .string({ required_error: 'Identifier is required' })
  .trim()
  .regex(OBJECT_ID_REGEX, 'Invalid identifier format');

const idParamSchema = z.object({
  id: objectIdSchema,
});

const dateInputSchema = z.union([
  z.string().trim().min(1, 'Date cannot be empty').max(64),
  z.number().finite().positive('Date timestamp must be positive'),
]);

function plainText(maxLen = 500, minLen = 0) {
  let base = z.string().transform((val) => sanitizePlainText(val));
  if (minLen > 0) {
    base = base.pipe(z.string().min(minLen, `Must contain at least ${minLen} characters`));
  }
  return base.pipe(z.string().max(maxLen, `Cannot exceed ${maxLen} characters`));
}

module.exports = {
  OBJECT_ID_REGEX,
  objectIdSchema,
  idParamSchema,
  dateInputSchema,
  plainText,
};
