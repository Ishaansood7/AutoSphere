const express = require('express');
const multer = require('multer');
const { protect, authorize } = require('../middleware/authMiddleware');
const { uploadLimiter } = require('../middleware/rateLimitMiddleware');
const { validate } = require('../middleware/validateMiddleware');
const { idParamSchema } = require('../validators/common');
const {
  adminBookingsQuerySchema,
  adminUsersQuerySchema,
  adminUserUpdateBodySchema,
  adminPaymentsQuerySchema,
  adminAuditLogsQuerySchema,
  adminBookingSettlementSchema,
  adminDepositRefundSchema,
  adminCollectBalanceSchema,
} = require('../validators/adminSchemas');
const { MAX_IMAGE_BYTES } = require('../services/storageService');
const {
  getAdminStats,
  getAdminBookings,
  getAdminUsers,
  updateAdminUser,
  getAdminPayments,
  getAuditLogs,
  uploadImage,
  getAdminKyc,
  getAdminKycDocument,
  reviewAdminKyc,
  settleAdminBooking,
  collectAdminPickupBalance,
  refundAdminDeposit,
  getAdminBookingEvidencePack,
} = require('../controllers/adminController');
const {
  listPricingRules,
  createPricingRule,
  updatePricingRule,
  deletePricingRule,
} = require('../controllers/pricingController');
const {
  pricingRuleCreateSchema,
  pricingRuleUpdateSchema,
} = require('../validators/pricingSchemas');
const { submitAdminDamageReport } = require('../controllers/damageReportController');
const { damageReportSubmitSchema } = require('../validators/damageSchemas');

const router = express.Router();

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_BYTES,
    files: 1,
  },
}).any();

function handleImageUpload(req, res, next) {
  uploadMiddleware(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          success: false,
          message: 'Image exceeds maximum allowed size of 5 MB',
          code: 'FILE_TOO_LARGE',
        });
      }
      if (err.code === 'LIMIT_UNEXPECTED_FILE' || err.code === 'LIMIT_FILE_COUNT') {
        return res.status(400).json({
          success: false,
          message: 'Only one image file can be uploaded per request',
          code: 'TOO_MANY_FILES',
        });
      }
      return res.status(400).json({
        success: false,
        message: err.message || 'Invalid multipart upload',
        code: 'UPLOAD_ERROR',
      });
    }
    return next();
  });
}

// Every route under /api/admin requires an authenticated admin account
router.use(protect, authorize('admin'));

router.get('/stats', getAdminStats);
router.get('/bookings', validate({ query: adminBookingsQuerySchema }), getAdminBookings);
router.get('/users', validate({ query: adminUsersQuerySchema }), getAdminUsers);
router.patch(
  '/users/:id',
  validate({ params: idParamSchema, body: adminUserUpdateBodySchema }),
  updateAdminUser
);
router.get('/payments', validate({ query: adminPaymentsQuerySchema }), getAdminPayments);
router.get('/audit-logs', validate({ query: adminAuditLogsQuerySchema }), getAuditLogs);
router.post('/uploads', uploadLimiter, handleImageUpload, uploadImage);
router.get('/kyc', getAdminKyc);
router.get('/kyc/:id/document', validate({ params: idParamSchema }), getAdminKycDocument);
router.patch('/kyc/:id', validate({ params: idParamSchema }), reviewAdminKyc);
router.patch(
  '/bookings/:id/settlement',
  validate({ params: idParamSchema, body: adminBookingSettlementSchema }),
  settleAdminBooking
);
router.post(
  '/bookings/:id/collect-balance',
  validate({ params: idParamSchema, body: adminCollectBalanceSchema }),
  collectAdminPickupBalance
);
router.post(
  '/bookings/:id/refund-deposit',
  validate({ params: idParamSchema, body: adminDepositRefundSchema }),
  refundAdminDeposit
);
router.get(
  '/bookings/:id/evidence-pack',
  validate({ params: idParamSchema }),
  getAdminBookingEvidencePack
);

router.get('/pricing/rules', listPricingRules);
router.post('/pricing/rules', validate({ body: pricingRuleCreateSchema }), createPricingRule);
router.patch(
  '/pricing/rules/:id',
  validate({ params: idParamSchema, body: pricingRuleUpdateSchema }),
  updatePricingRule
);
router.delete('/pricing/rules/:id', validate({ params: idParamSchema }), deletePricingRule);
router.post(
  '/bookings/:id/damage-report',
  validate({ params: idParamSchema, body: damageReportSubmitSchema }),
  submitAdminDamageReport
);

module.exports = router;
