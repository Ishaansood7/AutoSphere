const PricingRule = require('../models/PricingRule');
const { recordAuditLog } = require('../services/auditService');

const DEFAULT_PRICING_RULES = [
  {
    name: 'Weekend Surge (Fri–Sun)',
    ruleType: 'weekend',
    adjustmentPercent: 15,
    daysOfWeek: [5, 6, 0],
    isActive: true,
  },
  {
    name: 'Long-Trip Discount (7+ Days)',
    ruleType: 'duration',
    adjustmentPercent: -10,
    minDays: 7,
    isActive: true,
  },
  {
    name: 'High Fleet Demand (≥75% Booked)',
    ruleType: 'demand',
    adjustmentPercent: 15,
    minUtilizationPercent: 75,
    isActive: true,
  },
];

// GET /api/admin/pricing/rules
const listPricingRules = async (req, res) => {
  try {
    const count = await PricingRule.countDocuments();
    if (count === 0) {
      await PricingRule.insertMany(DEFAULT_PRICING_RULES);
    }
    const rules = await PricingRule.find({}).sort({ createdAt: -1 }).lean();
    return res.status(200).json({ success: true, count: rules.length, rules });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load pricing rules' });
  }
};

// POST /api/admin/pricing/rules
const createPricingRule = async (req, res) => {
  try {
    const rule = await PricingRule.create({
      ...req.body,
      createdBy: req.user._id,
    });
    await recordAuditLog({
      req,
      action: 'PRICING_RULE_CREATED',
      entityType: 'PricingRule',
      entityId: rule._id.toString(),
      after: rule,
    });
    return res.status(201).json({ success: true, rule });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to create pricing rule' });
  }
};

// PATCH /api/admin/pricing/rules/:id
const updatePricingRule = async (req, res) => {
  try {
    const rule = await PricingRule.findById(req.params.id);
    if (!rule) {
      return res.status(404).json({ success: false, message: 'Pricing rule not found' });
    }
    const before = {
      isActive: rule.isActive,
      adjustmentPercent: rule.adjustmentPercent,
      hub: rule.hub,
    };
    Object.assign(rule, req.body);
    await rule.save();

    await recordAuditLog({
      req,
      action: 'PRICING_RULE_UPDATED',
      entityType: 'PricingRule',
      entityId: rule._id.toString(),
      before,
      after: {
        isActive: rule.isActive,
        adjustmentPercent: rule.adjustmentPercent,
        hub: rule.hub,
      },
    });
    return res.status(200).json({ success: true, rule });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to update pricing rule' });
  }
};

// DELETE /api/admin/pricing/rules/:id
const deletePricingRule = async (req, res) => {
  try {
    const rule = await PricingRule.findByIdAndDelete(req.params.id);
    if (!rule) {
      return res.status(404).json({ success: false, message: 'Pricing rule not found' });
    }
    await recordAuditLog({
      req,
      action: 'PRICING_RULE_DELETED',
      entityType: 'PricingRule',
      entityId: rule._id.toString(),
      before: rule,
    });
    return res.status(200).json({ success: true, message: 'Pricing rule deleted' });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to delete pricing rule' });
  }
};

module.exports = {
  listPricingRules,
  createPricingRule,
  updatePricingRule,
  deletePricingRule,
};
