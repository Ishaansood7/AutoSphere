const express = require('express');
const { protect, optionalProtect, authorize } = require('../middleware/authMiddleware');
const { validate } = require('../middleware/validateMiddleware');
const { idParamSchema } = require('../validators/common');
const { hubCreateSchema, hubUpdateSchema } = require('../validators/hubSchemas');
const {
  listHubs,
  geocodeHubAddress,
  createHub,
  updateHub,
} = require('../controllers/hubController');

const router = express.Router();

router.get('/', optionalProtect, listHubs);
router.get('/geocode', protect, authorize('admin'), geocodeHubAddress);
router.post('/', protect, authorize('admin'), validate({ body: hubCreateSchema }), createHub);
router.patch('/:id', protect, authorize('admin'), validate({ params: idParamSchema, body: hubUpdateSchema }), updateHub);

module.exports = router;
