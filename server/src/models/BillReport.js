const mongoose = require('mongoose');
const { DISCLAIMER } = require('../services/audit.service');

const LineItemSchema = new mongoose.Schema(
  {
    description: { type: String, required: true, trim: true },
    quantity: { type: Number, required: true, default: 1 },
    unitPrice: { type: Number, required: true, default: 0 },
    lineTotal: { type: Number, required: true, default: 0 },
    serviceDate: { type: String, default: null },
    brandName: { type: String, default: null },
    genericEquivalent: { type: String, default: null },
    estimatedGenericPrice: { type: Number, default: null },
    category: { type: String, default: null },
    genericSalt: { type: String, default: null },
    plainRoleEn: { type: String, default: null },
    confidence: { type: Number, default: null },
    needsReview: { type: Boolean, default: false },
  },
  { _id: false }
);

const BillReportSchema = new mongoose.Schema(
  {
    reportId: { type: String, required: true, unique: true, index: true },
    shareToken: { type: String, unique: true, sparse: true, index: true },
    shareExpiresAt: { type: Date, default: null },
    mode: { type: String, enum: ['demo', 'live'], default: 'demo' },
    source: { type: String, enum: ['ocr+ml', 'fallback', 'sample'], default: 'sample' },
    warnings: { type: [String], default: [] },
    rawText: { type: String, default: null },
    ocrEngine: { type: String, default: null },
    mlStatus: { type: String, enum: ['active', 'fallback'], default: 'fallback' },
    modelVersion: { type: String, default: 'rule-fallback-v1' },
    providerName: { type: String, default: 'Unknown Provider' },
    billDate: { type: String, default: null },
    currency: { type: String, default: 'USD' },
    lineItems: { type: [LineItemSchema], default: [] },
    items: { type: [mongoose.Schema.Types.Mixed], default: [] },
    questionsToAsk: { type: mongoose.Schema.Types.Mixed, default: {} },
    audit: { type: mongoose.Schema.Types.Mixed, required: true },
    jewelleryReport: { type: mongoose.Schema.Types.Mixed, default: null },
    disclaimer: { type: String, required: true, default: DISCLAIMER },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      index: true,
    },
  },
  { timestamps: true }
);

const BillReport =
  mongoose.models.BillReport || mongoose.model('BillReport', BillReportSchema);

module.exports = { BillReport, BillReportSchema };
