const mongoose = require('mongoose');
const Contact = require('../models/Contact');
const { recordAuditLog } = require('../services/auditService');

const ALLOWED_CONTACT_STATUSES = ['New', 'Read', 'InProgress', 'Resolved', 'Closed'];

// POST /api/contact
const createContactMessage = async (req, res) => {
    try {
        const { name, fullName, email, phone, subject, message, website } = req.body || {};

        if (typeof website === 'string' && website.trim() !== '') {
            return res.status(400).json({
                success: false,
                message: 'Automated spam submission rejected',
                code: 'BOT_DETECTED'
            });
        }

        const resolvedName = String(name || fullName || '').trim();
        if (!resolvedName || !email || !message) {
            return res.status(400).json({
                success: false,
                message: 'Please provide name, email, and message',
                code: 'VALIDATION_ERROR'
            });
        }

        const contact = await Contact.create({
            name: resolvedName,
            email: String(email).toLowerCase().trim(),
            phone: phone ? String(phone).trim() : '',
            subject: (subject && String(subject).trim()) || 'General Inquiry',
            message: String(message).trim()
        });

        return res.status(201).json({
            success: true,
            message: 'Your message has been received',
            contact
        });
    } catch (error) {
        console.error('Create contact error:', error.message);
        return res.status(500).json({
            success: false,
            message: 'Failed to submit contact message'
        });
    }
};

// GET /api/contact
const getAllContactMessages = async (req, res) => {
    try {
        const filter = {};
        if (req.query.status && ALLOWED_CONTACT_STATUSES.includes(String(req.query.status))) {
            filter.status = String(req.query.status);
        }

        const messages = await Contact.find(filter)
            .populate('handledBy', 'name email')
            .sort({ createdAt: -1 });

        return res.status(200).json({
            success: true,
            count: messages.length,
            messages
        });
    } catch (error) {
        console.error('Get contact messages error:', error.message);
        return res.status(500).json({
            success: false,
            message: 'Failed to fetch contact messages'
        });
    }
};

// PATCH /api/contact/:id — admin only
const updateContactMessage = async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid contact message ID'
            });
        }

        const { status, adminNotes } = req.body || {};
        if (status === undefined && adminNotes === undefined) {
            return res.status(400).json({
                success: false,
                message: 'Provide status or adminNotes to update'
            });
        }

        if (status !== undefined && !ALLOWED_CONTACT_STATUSES.includes(status)) {
            return res.status(400).json({
                success: false,
                message: `Invalid status. Allowed values: ${ALLOWED_CONTACT_STATUSES.join(', ')}`
            });
        }

        const contact = await Contact.findById(id);
        if (!contact) {
            return res.status(404).json({
                success: false,
                message: 'Contact message not found'
            });
        }

        const before = {
            status: contact.status,
            adminNotes: contact.adminNotes,
            handledBy: contact.handledBy ? contact.handledBy.toString() : null,
            handledAt: contact.handledAt,
        };

        if (status !== undefined) {
            contact.status = status;
        }
        if (adminNotes !== undefined) {
            contact.adminNotes = String(adminNotes).trim().slice(0, 2000);
        }

        contact.handledBy = req.user._id;
        contact.handledAt = new Date();
        await contact.save();
        await contact.populate('handledBy', 'name email');

        await recordAuditLog({
            req,
            action: 'CONTACT_UPDATED',
            entityType: 'Contact',
            entityId: contact._id.toString(),
            before,
            after: {
                status: contact.status,
                adminNotes: contact.adminNotes,
                handledBy: req.user._id.toString(),
                handledAt: contact.handledAt,
            },
        });

        return res.status(200).json({
            success: true,
            message: 'Contact message updated',
            contact
        });
    } catch (error) {
        console.error('Update contact message error:', error.message);
        return res.status(500).json({
            success: false,
            message: 'Failed to update contact message'
        });
    }
};

module.exports = {
    createContactMessage,
    getAllContactMessages,
    updateContactMessage
};