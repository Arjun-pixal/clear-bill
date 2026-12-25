const crypto = require('crypto');
const fsPromises = require('fs/promises');
const express = require('express');
const mongoose = require('mongoose');
const sampleGoldBill = require('../data/sampleBill.json');
const sampleSilverBill = require('../data/sampleSilverBill.json');
const sampleCombinedBill = require('../data/sampleCombinedBill.json');
const { BillReport } = require('../models/BillReport');
const {
  auditJewelleryBill,
  buildJewellerQuestions,
  buildJewelleryReport,
  DISCLAIMER,
} = require('../services/audit.service');
const { extractTextFromBill } = require('../services/ocr.service');
const { normalizeItems, parseBillPayload } = require('../services/parser.service');

function buildMultilingualQuestions(audit) {
  return {
    en: buildJewellerQuestions(audit, 'en'),
    ta: buildJewellerQuestions(audit, 'ta'),
    hi: buildJewellerQuestions(audit, 'hi'),
  };
}

function createBillsRouter({ config, upload }) {
  const router = express.Router();

  router.get('/sample', (req, res) => {
    const mode = String(req.query.mode || 'gold').toLowerCase();
    const sample =
      mode === 'silver'
        ? sampleSilverBill
        : mode === 'combined'
          ? sampleCombinedBill
          : sampleGoldBill;
    const items = normalizeItems(sample.items || []);
    const audit = auditJewelleryBill({ ...sample, items });
    const questionsToAsk = buildMultilingualQuestions(audit);
    const jewelleryReport = buildJewelleryReport({
      parsed: { ...sample, items, source: 'sample', rawText: '' },
      audit,
      questionsToAsk,
    });

    res.json({
      mode: 'demo',
      source: 'sample',
      warnings: [],
      demoMode: config.isDemoMode,
      mlStatus: 'fallback',
      modelVersion: 'sample-jewellery-v1',
      providerName: sample.providerName,
      billDate: sample.billDate,
      currency: sample.currency,
      visitSummary: audit.visitSummary,
      items,
      questionsToAsk,
      audit,
      jewelleryReport,
      disclaimer: DISCLAIMER,
    });
  });

  const uploadAny = upload.fields([
    { name: 'bill', maxCount: 1 },
    { name: 'file', maxCount: 1 },
  ]);

  const handleAuditUpload = async (req, res, next) => {
    const uploadedFile =
      req.file ||
      (req.files && req.files.bill && req.files.bill[0]) ||
      (req.files && req.files.file && req.files.file[0]) ||
      undefined;
    const tempFilePath = uploadedFile ? uploadedFile.path : undefined;

    try {
      const ocrResult = await extractTextFromBill({
        filePath: tempFilePath,
        originalName: uploadedFile?.originalname,
        mimeType: uploadedFile?.mimetype,
        config,
      });

      const parsed = await parseBillPayload({ ocrResult, config });
      const audit = auditJewelleryBill(parsed);
      const questionsToAsk = buildMultilingualQuestions(audit);
      const jewelleryReport = buildJewelleryReport({ parsed, audit, questionsToAsk });
      const reportId = crypto.randomUUID();

      if (mongoose.connection.readyState === 1) {
        await BillReport.create({
          reportId,
          mode: parsed.mode,
          source: parsed.source,
          warnings: parsed.warnings,
          rawText: parsed.rawText,
          ocrEngine: parsed.ocrEngine,
          mlStatus: parsed.mlStatus,
          modelVersion: parsed.modelVersion,
          providerName: parsed.providerName,
          billDate: parsed.billDate,
          currency: parsed.currency,
          items: parsed.items,
          questionsToAsk,
          audit,
          jewelleryReport,
          disclaimer: DISCLAIMER,
        });
      }

      res.json({
        reportId,
        mode: parsed.mode,
        source: parsed.source,
        warnings: parsed.warnings,
        rawText: parsed.rawText,
        ocrEngine: parsed.ocrEngine,
        demoMode: config.isDemoMode,
        mlStatus: parsed.mlStatus,
        modelVersion: parsed.modelVersion,
        providerName: parsed.providerName,
        billDate: parsed.billDate,
        currency: parsed.currency,
        visitSummary: audit.visitSummary,
        items: parsed.items,
        questionsToAsk,
        audit,
        jewelleryReport,
        disclaimer: DISCLAIMER,
      });
    } catch (error) {
      next(error);
    } finally {
      if (tempFilePath) {
        await fsPromises.unlink(tempFilePath).catch(() => {});
      }
    }
  };

  router.post('/audit', uploadAny, handleAuditUpload);
  router.post('/analyze', uploadAny, handleAuditUpload);

  router.get('/:reportId', async (req, res, next) => {
    try {
      if (mongoose.connection.readyState !== 1) {
        return res.status(503).json({
          error: 'Database is not connected.',
          disclaimer: DISCLAIMER,
        });
      }

      const report = await BillReport.findOne({ reportId: req.params.reportId }).lean();
      if (!report) {
        return res.status(404).json({
          error: 'Bill report not found.',
          disclaimer: DISCLAIMER,
        });
      }

      const questionsToAsk =
        report.questionsToAsk && report.questionsToAsk.en
          ? report.questionsToAsk
          : buildMultilingualQuestions(report.audit);

      const jewelleryReport =
        report.jewelleryReport ||
        buildJewelleryReport({
          parsed: report,
          audit: report.audit,
          questionsToAsk,
        });

      return res.json({
        reportId: report.reportId,
        mode: report.mode,
        source: report.source || 'sample',
        warnings: report.warnings || [],
        rawText: report.rawText || null,
        ocrEngine: report.ocrEngine || null,
        mlStatus: report.mlStatus || 'fallback',
        modelVersion: report.modelVersion || 'sample-jewellery-v1',
        providerName: report.providerName,
        billDate: report.billDate,
        currency: report.currency,
        visitSummary: report.audit?.visitSummary,
        items: report.items || [],
        questionsToAsk,
        audit: report.audit,
        jewelleryReport,
        disclaimer: report.disclaimer || DISCLAIMER,
      });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}

module.exports = { createBillsRouter };
