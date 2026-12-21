const express = require('express');
const { protect, authorize } = require('../middleware/authMiddleware');
const { searchLimiter } = require('../middleware/rateLimitMiddleware');
const { validate } = require('../middleware/validateMiddleware');
const { idParamSchema } = require('../validators/common');
const {
  vehicleQuerySchema,
  vehicleSearchBodySchema,
  availabilityQuerySchema,
  vehicleCreateBodySchema,
  vehicleUpdateBodySchema,
} = require('../validators/vehicleSchemas');
const {
  getVehicles,
  getVehicleById,
  getVehicleAvailability,
  searchVehicles,
  createVehicle,
  updateVehicle,
  deleteVehicle,
  getCatalogBrands,
  getCatalogModels,
} = require('../controllers/vehicleController');

const router = express.Router();

// Public catalog, search & availability endpoints
router.get('/catalog/brands', getCatalogBrands);
router.get('/catalog/models', getCatalogModels);
router.get('/', searchLimiter, validate({ query: vehicleQuerySchema }), getVehicles);
router.post('/search', searchLimiter, validate({ body: vehicleSearchBodySchema }), searchVehicles);
router.get(
  '/:id/availability',
  searchLimiter,
  validate({ params: idParamSchema, query: availabilityQuerySchema }),
  getVehicleAvailability
);
router.get('/:id', validate({ params: idParamSchema }), getVehicleById);

// Admin-only fleet management endpoints
router.post('/', protect, authorize('admin'), validate({ body: vehicleCreateBodySchema }), createVehicle);
router.put(
  '/:id',
  protect,
  authorize('admin'),
  validate({ params: idParamSchema, body: vehicleUpdateBodySchema }),
  updateVehicle
);
router.patch(
  '/:id',
  protect,
  authorize('admin'),
  validate({ params: idParamSchema, body: vehicleUpdateBodySchema }),
  updateVehicle
);
router.delete('/:id', protect, authorize('admin'), validate({ params: idParamSchema }), deleteVehicle);

module.exports = router;
