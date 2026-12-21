const { ZodError } = require('zod');

/**
 * Validate `req.params`, `req.query`, and `req.body` against Zod schemas.
 * Uses parsed values cleanly without reassigning Express 5's read-only `req.query` getter.
 */
function formatZodIssues(zodErr) {
  return (zodErr.issues || []).map((issue) => ({
    field: issue.path && issue.path.length > 0 ? issue.path.join('.') : 'root',
    message: issue.message,
    code: issue.code,
  }));
}

function validate({ body: bodySchema, query: querySchema, params: paramsSchema }) {
  return (req, res, next) => {
    try {
      if (paramsSchema) {
        req.params = paramsSchema.parse(req.params || {});
      }

      if (querySchema) {
        req.validatedQuery = querySchema.parse(req.query || {});
      }

      if (bodySchema) {
        req.body = bodySchema.parse(req.body ?? {});
      }

      return next();
    } catch (err) {
      if (err instanceof ZodError) {
        const errors = formatZodIssues(err);
        const firstMessage = errors[0]?.message || 'Validation failed';
        const hasRestrictedOrUnknown = err.issues.some(
          (i) => i.code === 'unrecognized_keys'
        );

        return res.status(400).json({
          success: false,
          message: firstMessage,
          code: hasRestrictedOrUnknown ? 'RESTRICTED_OR_UNKNOWN_FIELD' : 'VALIDATION_ERROR',
          errors,
          requestId: req.id,
        });
      }
      return next(err);
    }
  };
}

module.exports = {
  validate,
  formatZodIssues,
};
