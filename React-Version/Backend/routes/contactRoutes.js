const express = require('express');
const router = express.Router();

const {
    createContactMessage,
    getAllContactMessages,
    updateContactMessage
} = require('../controllers/contactController');
const { protect, authorize } = require('../middleware/authMiddleware');
const { contactSubmitLimiter } = require('../middleware/rateLimitMiddleware');
const { validate } = require('../middleware/validateMiddleware');
const { idParamSchema } = require('../validators/common');
const {
    contactCreateBodySchema,
    contactListQuerySchema,
    contactUpdateBodySchema
} = require('../validators/contactSchemas');

// POST /api/contact — public: any visitor can send a message (rate limited & honeypot checked)
router.post('/', contactSubmitLimiter, validate({ body: contactCreateBodySchema }), createContactMessage);

// GET /api/contact — admin only: messages contain personal data
router.get('/', protect, authorize('admin'), validate({ query: contactListQuerySchema }), getAllContactMessages);

// PATCH /api/contact/:id — admin only: triage status and notes
router.patch('/:id', protect, authorize('admin'), validate({ params: idParamSchema, body: contactUpdateBodySchema }), updateContactMessage);

module.exports = router;