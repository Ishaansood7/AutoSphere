const express = require('express');
const { protect, authorize } = require('../middleware/authMiddleware');
const { validate } = require('../middleware/validateMiddleware');
const { idParamSchema } = require('../validators/common');
const {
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
} = require('../validators/growthSchemas');
const {
  getApprovedReviews,
  createReview,
  getMyLoyaltyProfile,
  createCorporateAccount,
  getMyCorporateAccounts,
  validateCampaignCode,
  getAdminReviews,
  moderateAdminReview,
  moderateCorporateAccount,
  createAdminCampaign,
  createBranchTransfer,
  updateBranchTransfer,
  ingestTelemetry,
  getVehicleTelemetry,
  getAdminLoyaltyOverview,
  issueAdminLoyaltyCard,
  updateAdminLoyaltyCard,
  subscribeNewsletter,
} = require('../controllers/growthController');

const router = express.Router();

// Public approved reviews & newsletter
router.get('/reviews', getApprovedReviews);
router.post('/newsletter', validate({ body: newsletterSubscribeSchema }), subscribeNewsletter);

// Customer growth endpoints
router.post('/reviews', protect, authorize('customer', 'admin'), validate({ body: reviewCreateSchema }), createReview);
router.get('/loyalty/me', protect, authorize('customer', 'admin'), getMyLoyaltyProfile);
router.post('/corporate', protect, authorize('customer', 'admin'), validate({ body: corporateCreateSchema }), createCorporateAccount);
router.get('/corporate/me', protect, authorize('customer', 'admin'), getMyCorporateAccounts);
router.post('/campaigns/validate', protect, authorize('customer', 'admin'), validate({ body: campaignValidateSchema }), validateCampaignCode);

// Admin growth & fleet operations endpoints
router.get('/admin/reviews', protect, authorize('admin'), getAdminReviews);
router.patch('/admin/reviews/:id', protect, authorize('admin'), validate({ params: idParamSchema, body: reviewModerateSchema }), moderateAdminReview);
router.patch('/admin/corporate/:id', protect, authorize('admin'), validate({ params: idParamSchema, body: corporateModerateSchema }), moderateCorporateAccount);
router.post('/admin/campaigns', protect, authorize('admin'), validate({ body: campaignCreateSchema }), createAdminCampaign);
router.post('/admin/transfers', protect, authorize('admin'), validate({ body: branchTransferCreateSchema }), createBranchTransfer);
router.patch('/admin/transfers/:id', protect, authorize('admin'), validate({ params: idParamSchema, body: branchTransferUpdateSchema }), updateBranchTransfer);
router.post('/admin/telemetry', protect, authorize('admin'), validate({ body: telemetryIngestSchema }), ingestTelemetry);
router.get('/admin/telemetry/:id', protect, authorize('admin'), validate({ params: idParamSchema }), getVehicleTelemetry);
router.get('/admin/loyalty/overview', protect, authorize('admin'), getAdminLoyaltyOverview);
router.post('/admin/loyalty/cards', protect, authorize('admin'), validate({ body: loyaltyCardCreateSchema }), issueAdminLoyaltyCard);
router.patch('/admin/loyalty/cards/:id', protect, authorize('admin'), validate({ params: idParamSchema, body: loyaltyCardUpdateSchema }), updateAdminLoyaltyCard);

module.exports = router;
