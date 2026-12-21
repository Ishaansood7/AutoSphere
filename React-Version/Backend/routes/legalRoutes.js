const express = require('express');
const { getPublicLegalConfig } = require('../services/legalConfigService');

const router = express.Router();

// GET /api/legal/config — public entity, policy version, and compliance rules
router.get('/config', (req, res) => {
  return res.status(200).json({
    success: true,
    ...getPublicLegalConfig(),
  });
});

module.exports = router;

