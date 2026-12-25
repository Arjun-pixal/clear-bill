const test = require('node:test');
const assert = require('node:assert/strict');
const fsPromises = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { resolveConfig } = require('../src/config/env');
const {
  auditJewelleryBill,
  buildJewellerQuestions,
  DISCLAIMER,
} = require('../src/services/audit.service');
const sampleBill = require('../src/data/sampleBill.json');
const { createApp } = require('../src/app');
const { cleanupExpiredData } = require('../src/jobs/cleanup');

test('resolveConfig enables DEMO_MODE when both OCR and LLM API keys are missing', () => {
  const config = resolveConfig({
    DEMO_MODE: 'false',
    OCR_API_KEY: '',
    LLM_API_KEY: '',
  });
  assert.equal(config.isDemoMode, true);

  const liveWithGemini = resolveConfig({
    DEMO_MODE: 'false',
    OCR_API_KEY: '',
    LLM_API_KEY: 'test-llm',
  });
  assert.equal(liveWithGemini.isDemoMode, false);
});

test('auditJewelleryBill verifies a clean 22K gold bill with 3% GST', () => {
  // 10g * 6850 = 68500; + 6850 (10% VA) + 3000 (making) = 78350 taxable; 3% GST = 2350.50; total = 80700.50
  const result = auditJewelleryBill({
    metalType: 'gold',
    purity: '22K',
    huidCode: 'AB12CD',
    grossWeight: 11.5,
    stoneWeight: 1.5,
    netWeight: 10.0,
    ratePerGram: 6850,
    wastagePct: 10,
    wastageAmount: 6850,
    makingCharge: 3000,
    stoneCharge: 0,
    cgstAmount: 1175.25,
    sgstAmount: 1175.25,
    igstAmount: 0,
    printedTotal: 80700.5,
  });

  assert.equal(result.status, 'verified');
  assert.equal(result.discrepancyCount, 0);
  assert.equal(result.breakdown.metalValue, 68500);
  assert.equal(result.breakdown.expectedGst3Pct, 2350.5);
  assert.equal(result.disclaimer, DISCLAIMER);
});

test('auditJewelleryBill flags weight mismatch, high VA%, missing HUID, 5% job-work GST, and total delta', () => {
  const result = auditJewelleryBill({
    metalType: 'gold',
    purity: '22K',
    huidCode: null,
    grossWeight: 12.0,
    stoneWeight: 1.0,
    netWeight: 11.5, // should be 11.0
    ratePerGram: 6000,
    wastagePct: 22, // > 18%
    wastageAmount: 15000,
    makingCharge: 2000,
    stoneCharge: 0,
    cgstAmount: 2150,
    sgstAmount: 2150, // 4300 ~ 5% of 86000
    igstAmount: 0,
    printedTotal: 92000,
  });

  assert.equal(result.status, 'discrepancies_found');
  const types = result.flags.map((f) => f.type);
  assert.ok(types.includes('weight_mismatch'));
  assert.ok(types.includes('high_wastage'));
  assert.ok(types.includes('missing_huid'));
  assert.ok(types.includes('job_work_gst_5pct'));
  assert.ok(types.includes('total_mismatch'));
});

test('buildJewellerQuestions generates polite en, ta, and hi questions', () => {
  const audit = auditJewelleryBill({
    metalType: 'gold',
    purity: '22K',
    huidCode: null,
    grossWeight: 10,
    stoneWeight: 1,
    netWeight: 9,
    ratePerGram: 6500,
    wastagePct: 20,
    wastageAmount: 11700,
    makingCharge: 3000,
    cgstAmount: 1100,
    sgstAmount: 1100,
    printedTotal: 75400,
  });

  const enQ = buildJewellerQuestions(audit, 'en');
  const taQ = buildJewellerQuestions(audit, 'ta');
  const hiQ = buildJewellerQuestions(audit, 'hi');

  assert.ok(enQ.length >= 2);
  assert.equal(enQ.length, taQ.length);
  assert.equal(enQ.length, hiQ.length);
});

test('GET /api/bills/sample returns audited gold+silver sample bill with disclaimer', async () => {
  const tempDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'clearbill-test-'));
  const config = resolveConfig({
    DEMO_MODE: 'true',
    UPLOAD_TEMP_DIR: tempDir,
  });
  const app = createApp(config);

  const server = await new Promise((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });

  try {
    const address = server.address();
    const res = await fetch(`http://127.0.0.1:${address.port}/api/bills/sample`);
    assert.equal(res.status, 200);

    const body = await res.json();
    assert.equal(body.source, 'sample');
    assert.ok(Array.isArray(body.items));
    assert.equal(body.items.length, 1);
    assert.ok(body.jewelleryReport);
    assert.equal(body.jewelleryReport.billMode, 'gold');
    assert.equal(body.jewelleryReport.weights.netGrams, 22);
    assert.equal(body.jewelleryReport.charges.metalValue, 150700);
    assert.equal(body.jewelleryReport.charges.printedTotal, 185280.52);
    assert.equal(body.disclaimer, DISCLAIMER);

    const silverRes = await fetch(`http://127.0.0.1:${address.port}/api/bills/sample?mode=silver`);
    assert.equal(silverRes.status, 200);
    const silverBody = await silverRes.json();
    assert.equal(silverBody.jewelleryReport.billMode, 'silver');
    assert.equal(silverBody.jewelleryReport.weights.netGrams, 35);
    assert.equal(silverBody.jewelleryReport.charges.metalValue, 3220);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await fsPromises.rm(tempDir, { recursive: true, force: true });
  }
});

test('cleanupExpiredData removes stale temporary upload files', async () => {
  const tempDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'clearbill-clean-'));
  const staleFile = path.join(tempDir, 'stale-upload.pdf');
  await fsPromises.writeFile(staleFile, 'temp-content');
  const oldDate = new Date(Date.now() - 60 * 60 * 1000);
  await fsPromises.utimes(staleFile, oldDate, oldDate);

  try {
    const stats = await cleanupExpiredData({
      uploadTempDir: tempDir,
      maxTempAgeMs: 5 * 60 * 1000,
    });
    assert.equal(stats.deletedTempFiles, 1);
  } finally {
    await fsPromises.rm(tempDir, { recursive: true, force: true });
  }
});

const {
  computeSavingsAnalysis,
  buildCustomerSuggestions,
} = require('../src/services/audit.service');

test('computeSavingsAnalysis calculates saved, fair, and overpaid statuses deterministically', () => {
  const saved = computeSavingsAnalysis({
    breakdown: {
      metalType: 'gold',
      metalValue: 100000,
      wastageAmount: 6000,
      makingCharge: 0,
      stoneCharge: 0,
      discount: 0,
      oldExchangeAmount: 0,
    },
    totals: { printedTotal: 109180 }, // benchmark 10% VA = 113300 -> saved 4120
  });
  assert.equal(saved.status, 'saved');
  assert.equal(saved.benchmarkWastagePct, 10);
  assert.equal(saved.amountSavedOrOverpaid, 4000);

  const overpaid = computeSavingsAnalysis({
    breakdown: {
      metalType: 'silver',
      metalValue: 10000,
      wastageAmount: 2000,
      makingCharge: 1000,
      stoneCharge: 0,
      discount: 0,
      oldExchangeAmount: 0,
    },
    totals: { printedTotal: 13390 }, // benchmark 5% VA = 10815 -> overpaid -2575
  });
  assert.equal(overpaid.status, 'overpaid');
  assert.equal(overpaid.benchmarkWastagePct, 5);
  assert.ok(overpaid.amountSavedOrOverpaid < 0);
});

test('buildCustomerSuggestions returns localized en, ta, and hi suggestions', () => {
  const audit = {
    breakdown: { metalType: 'gold', wastagePct: 16 },
  };
  const en = buildCustomerSuggestions(audit, 'en');
  const ta = buildCustomerSuggestions(audit, 'ta');
  const hi = buildCustomerSuggestions(audit, 'hi');

  assert.equal(en.length, 4);
  assert.equal(ta.length, 4);
  assert.equal(hi.length, 4);
  assert.match(en[0], /16%/);
});

const { detectBillType } = require('../src/services/audit.service');

test('detectBillType classifies gold_only, silver_only, combined_gold_silver, and multi_metal', () => {
  assert.equal(detectBillType([{ metalType: 'gold' }]).billType, 'gold_only');
  assert.equal(detectBillType([{ metalType: 'silver' }]).billType, 'silver_only');
  assert.equal(
    detectBillType([{ metalType: 'gold' }, { metalType: 'silver' }]).billType,
    'combined_gold_silver'
  );
  assert.equal(
    detectBillType([{ metalType: 'gold' }, { metalType: 'platinum' }]).billType,
    'multi_metal'
  );
});

test('GET /api/bills/sample?mode=combined returns combined_gold_silver report with subtotalsByMetal', async () => {
  const tempDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'clearbill-comb-'));
  const config = resolveConfig({ DEMO_MODE: 'true', UPLOAD_TEMP_DIR: tempDir });
  const app = createApp(config);
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });

  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/bills/sample?mode=combined`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.jewelleryReport.billType, 'combined_gold_silver');
    assert.ok(body.jewelleryReport.subtotalsByMetal.gold > 0);
    assert.ok(body.jewelleryReport.subtotalsByMetal.silver > 0);
    assert.equal(body.jewelleryReport.items.length, 2);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await fsPromises.rm(tempDir, { recursive: true, force: true });
  }
});

test('auditJewelleryBill flags SERVICE_TOTAL_MISMATCH, GRAND_TOTAL_MISMATCH, and GST_BASE_CHECK for Sri Venkateswara Jewellers style bill', () => {
  // 24K (999) 50.000g @ 8950/g = 447500.00
  // Making = 3500, Wastage = 4475, GST on Making = 630, GST on Wastage = 805.50, Other = 500
  // Service charges sum = 9910.50; if printed Total Service Charges omitted wastage = 5435.50
  // Printed Grand Total = 455568.25 -> flags mismatch!
  const result = auditJewelleryBill({
    providerName: 'Sri Venkateswara Jewellers',
    metalType: 'gold',
    purity: '24K (999)',
    huidCode: 'SV1234',
    grossWeight: 50.0,
    stoneWeight: 0,
    netWeight: 50.0,
    ratePerGram: 8950,
    makingCharge: 3500,
    wastageAmount: 4475,
    gstOnMaking: 630,
    gstOnWastage: 805.5,
    otherCharges: 500,
    totalGoldValue: 447500,
    totalServiceCharges: 5435.5,
    printedTotal: 455568.25,
  });

  const types = result.flags.map((f) => f.type);
  assert.equal(result.breakdown.metalValue, 447500);
  assert.ok(types.includes('SERVICE_TOTAL_MISMATCH'));
  assert.ok(types.includes('GRAND_TOTAL_MISMATCH'));
  assert.ok(types.includes('GST_BASE_CHECK'));
});

test('auditJewelleryBill computes exact Sri Venkateswara Jewellers totals without double-counting', () => {
  const { buildJewelleryReport } = require('../src/services/audit.service');
  const parsed = {
    providerName: 'Sri Venkateswara Jewellers',
    metalType: 'gold',
    purity: '24K (999)',
    huidCode: null,
    grossWeight: 50,
    stoneWeight: 0,
    netWeight: 50,
    ratePerGram: 8950,
    makingCharge: 6000,
    wastageAmount: 40275,
    gstOnMaking: 180,
    gstOnWastage: 1208.25,
    otherCharges: 500,
    totalGoldValue: 447500,
    totalServiceCharges: 7888.25,
    printedTotal: 455388.25,
    source: 'ocr+ml',
    items: [
      {
        id: 'item-1',
        name: '24K Gold (999 Purity)',
        metalType: 'gold',
        purity: '24K (999)',
        grossGrams: 50,
        stoneGrams: 0,
        netGrams: 50,
        ratePerGram: 8950,
        wastageAmount: 40275,
        makingCharge: 6000,
        stoneCharge: 0,
      },
    ],
  };

  const audit = auditJewelleryBill(parsed);
  const jr = buildJewelleryReport({ parsed, audit, questionsToAsk: { en: [], ta: [], hi: [] } });

  assert.equal(jr.billType, 'gold_only');
  assert.equal(jr.jewellerName, 'Sri Venkateswara Jewellers');
  assert.equal(jr.items[0].grossGrams, 50);
  assert.equal(jr.items[0].netGrams, 50);
  assert.equal(jr.items[0].ratePerGram, 8950);
  assert.equal(jr.items[0].metalValue, 447500);
  assert.equal(audit.breakdown.totalGst, 1388.25);
  assert.equal(jr.charges.computedTotal, 495663.25);
  assert.ok(jr.charges.computedTotal < 550000); // No ~9.1L double-count!
});

const { extractWithGeminiVision, stripJsonFences } = require('../src/services/vision.service');

test('stripJsonFences removes markdown code fences cleanly', () => {
  assert.equal(stripJsonFences('```json\n{"ok":true}\n```'), '{"ok":true}');
  assert.equal(stripJsonFences('{"ok":true}'), '{"ok":true}');
});

test('extractWithGeminiVision returns null without API key and parses valid Gemini JSON response', async () => {
  const tempDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'clearbill-vis-'));
  const imgPath = path.join(tempDir, 'bill.png');
  await fsPromises.writeFile(imgPath, Buffer.from([137, 80, 78, 71]));

  try {
    const noKey = await extractWithGeminiVision({ filePath: imgPath, apiKey: '' });
    assert.equal(noKey, null);

    const mockJson = JSON.stringify({
      jewellerName: 'Sri Venkateswara Jewellers',
      metalType: 'gold',
      purity: '24K (999)',
      grossWeight: 50,
      stoneWeight: 0,
      netWeight: 50,
      ratePerGram: 8950,
      makingCharge: 6000,
      wastageAmount: 40275,
      gstOnMaking: 180,
      gstOnWastage: 1208.25,
      otherCharges: 500,
      totalGoldValue: 447500,
      totalServiceCharges: 7888.25,
      printedTotal: 455388.25,
      rawText: 'Sri Venkateswara Jewellers\n24K Gold 50g @ 8950',
      items: [
        {
          name: '24K Gold (999 Purity)',
          metalType: 'gold',
          purity: '24K (999)',
          grossGrams: 50,
          stoneGrams: 0,
          netGrams: 50,
          ratePerGram: 8950,
          makingCharge: 6000,
          wastageAmount: 40275,
          stoneCharge: 0,
        },
      ],
    });

    const result = await extractWithGeminiVision({
      filePath: imgPath,
      apiKey: 'fake-key-for-unit-test',
      fetchImpl: async () => ({
        ok: true,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: mockJson }] } }],
        }),
      }),
    });

    assert.ok(result);
    assert.equal(result.mode, 'ocr+ml');
    assert.equal(result.parsedBill.jewellerName, 'Sri Venkateswara Jewellers');
    assert.equal(result.parsedBill.totalGoldValue, 447500);

    // Deterministic audit still runs on top of Vision output
    const audit = auditJewelleryBill(result.parsedBill);
    assert.equal(audit.breakdown.totalGst, 1388.25);
  } finally {
    await fsPromises.rm(tempDir, { recursive: true, force: true });
  }
});
