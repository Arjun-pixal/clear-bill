const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');
const { BillReport } = require('../models/BillReport');
const { buildJewellerQuestions, DISCLAIMER } = require('../services/audit.service');

/**
 * Creates the /api/share router for read-only report sharing links.
 */
function createShareRouter() {
  const router = express.Router();

  router.post('/:reportId', async (req, res, next) => {
    try {
      if (mongoose.connection.readyState !== 1) {
        return res.status(503).json({
          error: 'Database is not connected.',
          disclaimer: DISCLAIMER,
        });
      }

      const shareToken = crypto.randomBytes(16).toString('hex');
      const shareExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

      const report = await BillReport.findOneAndUpdate(
        { reportId: req.params.reportId },
        { shareToken, shareExpiresAt },
        { new: true }
      ).lean();

      if (!report) {
        return res.status(404).json({
          error: 'Bill report not found.',
          disclaimer: DISCLAIMER,
        });
      }

      return res.json({
        reportId: report.reportId,
        shareToken: report.shareToken,
        shareExpiresAt: report.shareExpiresAt,
        disclaimer: DISCLAIMER,
      });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/:token', async (req, res, next) => {
    try {
      if (mongoose.connection.readyState !== 1) {
        return res.status(503).json({
          error: 'Database is not connected.',
          disclaimer: DISCLAIMER,
        });
      }

      const report = await BillReport.findOne({
        shareToken: req.params.token,
        shareExpiresAt: { $gt: new Date() },
      }).lean();

      if (!report) {
        return res.status(404).json({
          error: 'Shared report not found or expired.',
          disclaimer: DISCLAIMER,
        });
      }

      const questionsToAsk =
        report.questionsToAsk && report.questionsToAsk.en
          ? report.questionsToAsk
          : {
              en: buildJewellerQuestions(report, 'en'),
              ta: buildJewellerQuestions(report, 'ta'),
              hi: buildJewellerQuestions(report, 'hi'),
            };

      return res.json({
        reportId: report.reportId,
        source: report.source || 'sample',
        mlStatus: report.mlStatus || 'fallback',
        modelVersion: report.modelVersion || 'sample-jewellery-v1',
        providerName: report.providerName,
        billDate: report.billDate,
        currency: report.currency,
        items: report.items || [],
        questionsToAsk,
        audit: report.audit,
        disclaimer: report.disclaimer || DISCLAIMER,
      });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}

module.exports = { createShareRouter };
