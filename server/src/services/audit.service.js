const DISCLAIMER =
  'Informational aid only — confirm weights, purity (BIS HUID), making charges, and GST with your jeweller.';

const WEIGHT_TOLERANCE = 0.02;
const MONEY_TOLERANCE = 2.0;
const HIGH_WASTAGE_PCT = 18;

function roundCents(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

function roundWeight(value) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 1000) / 1000;
}

/**
 * Automatically detects billType and detectedMetals from an items[] array.
 * @param {Array<Record<string, any>>} items
 */
function detectBillType(items = []) {
  const metals = Array.from(
    new Set(
      items
        .map((it) => String(it.metalType || 'gold').toLowerCase())
        .filter(Boolean)
    )
  );
  if (metals.length === 0) {
    return { billType: 'gold_only', detectedMetals: ['gold'] };
  }
  const hasOther = metals.some((m) => ['platinum', 'diamond', 'coin', 'other'].includes(m));
  if (hasOther) {
    return { billType: 'multi_metal', detectedMetals: metals };
  }
  if (metals.includes('gold') && metals.includes('silver')) {
    return { billType: 'combined_gold_silver', detectedMetals: metals };
  }
  if (metals.length === 1 && metals[0] === 'silver') {
    return { billType: 'silver_only', detectedMetals: metals };
  }
  return { billType: 'gold_only', detectedMetals: metals };
}

/**
 * Deterministic Gold & Silver Jewellery Bill Audit.
 * Computes netWeight, metalValue, wastage, making charges, 3% GST (or flags 5% job-work),
 * old exchange & discount deductions, and compares computedGrandTotal vs printedTotal.
 *
 * @param {Record<string, any>} bill
 */
function auditJewelleryBill(bill = {}) {
  const items = Array.isArray(bill.items) ? bill.items : [];
  const flags = [];

  let totalGrossWeight = 0;
  let totalStoneWeight = 0;
  let totalNetWeight = 0;
  let totalMetalValue = 0;
  let totalWastage = 0;
  let totalMaking = 0;
  let totalStoneCharge = 0;

  if (items.length > 0 && items.some((it) => Number(it.grossWeight || it.netWeight || 0) > 0)) {
    items.forEach((item, idx) => {
      const gross = Number(item.grossWeight ?? 0);
      const stone = Number(item.stoneWeight ?? 0);
      const expectedNet = roundWeight(Math.max(0, gross - stone));
      const net = item.netWeight !== undefined && item.netWeight !== null ? Number(item.netWeight) : expectedNet;
      const rate = Number(item.ratePerGram ?? 0);
      const metalVal = roundCents(net * rate);
      const wastagePct = Number(item.wastagePct ?? 0);
      const wastageAmt = Number(item.wastageAmount ?? 0);
      const makingAmt = Number(item.makingCharge ?? 0);
      const stoneAmt = Number(item.stoneCharge ?? 0);

      if (gross > 0 && Math.abs(net - expectedNet) > WEIGHT_TOLERANCE) {
        flags.push({
          type: 'weight_mismatch',
          itemIndex: idx,
          description: item.name || `Item #${idx + 1}`,
          expected: expectedNet,
          reported: net,
          message: `"${item.name || `Item #${idx + 1}`}" net weight (${net}g) does not match Gross (${gross}g) - Stone (${stone}g) = ${expectedNet}g.`,
        });
      }

      if (wastagePct > HIGH_WASTAGE_PCT) {
        flags.push({
          type: 'high_wastage',
          itemIndex: idx,
          description: item.name || `Item #${idx + 1}`,
          wastagePct,
          message: `"${item.name || `Item #${idx + 1}`}" has a high wastage/VA of ${wastagePct}% (typical range is 8%–16%).`,
        });
      }

      const isGold = String(item.metalType || bill.metalType || 'gold').toLowerCase() === 'gold';
      if (isGold && net > 2 && !item.huidCode && !bill.huidCode) {
        flags.push({
          type: 'missing_huid',
          itemIndex: idx,
          description: item.name || `Item #${idx + 1}`,
          message: `Gold item "${item.name || `Item #${idx + 1}`}" (${net}g) is missing a 6-character BIS HUID hallmark code.`,
        });
      }

      totalGrossWeight = roundWeight(totalGrossWeight + gross);
      totalStoneWeight = roundWeight(totalStoneWeight + stone);
      totalNetWeight = roundWeight(totalNetWeight + net);
      totalMetalValue = roundCents(totalMetalValue + metalVal);
      totalWastage = roundCents(totalWastage + wastageAmt);
      totalMaking = roundCents(totalMaking + makingAmt);
      totalStoneCharge = roundCents(totalStoneCharge + stoneAmt);
    });
  } else {
    totalGrossWeight = roundWeight(Number(bill.grossWeight ?? 0));
    totalStoneWeight = roundWeight(Number(bill.stoneWeight ?? 0));
    const expectedNet = roundWeight(Math.max(0, totalGrossWeight - totalStoneWeight));
    totalNetWeight =
      bill.netWeight !== undefined && bill.netWeight !== null
        ? roundWeight(Number(bill.netWeight))
        : expectedNet;
    const rate = Number(bill.ratePerGram ?? 0);
    totalMetalValue = roundCents(totalNetWeight * rate);
    totalWastage = roundCents(Number(bill.wastageAmount ?? 0));
    totalMaking = roundCents(Number(bill.makingCharge ?? 0));
    totalStoneCharge = roundCents(Number(bill.stoneCharge ?? 0));

    if (totalGrossWeight > 0 && Math.abs(totalNetWeight - expectedNet) > WEIGHT_TOLERANCE) {
      flags.push({
        type: 'weight_mismatch',
        itemIndex: 0,
        description: bill.metalType || 'Jewellery',
        expected: expectedNet,
        reported: totalNetWeight,
        message: `Net weight (${totalNetWeight}g) does not match Gross (${totalGrossWeight}g) - Stone (${totalStoneWeight}g) = ${expectedNet}g.`,
      });
    }

    const wastagePct = Number(bill.wastagePct ?? 0);
    if (wastagePct > HIGH_WASTAGE_PCT) {
      flags.push({
        type: 'high_wastage',
        itemIndex: 0,
        description: bill.metalType || 'Jewellery',
        wastagePct,
        message: `Wastage/VA is ${wastagePct}% (above ${HIGH_WASTAGE_PCT}%).`,
      });
    }

    const isGold = String(bill.metalType || 'gold').toLowerCase() === 'gold';
    if (isGold && totalNetWeight > 2 && !bill.huidCode) {
      flags.push({
        type: 'missing_huid',
        itemIndex: 0,
        description: 'Gold Jewellery',
        message: `Gold item (${totalNetWeight}g) is missing a 6-character BIS HUID hallmark code.`,
      });
    }
  }

  const discount = roundCents(Number(bill.discount ?? 0));
  const oldExchangeAmount = roundCents(Number(bill.oldExchangeAmount ?? 0));

  // Support invoice-level service breakdown (e.g. Sri Venkateswara Jewellers)
  const gstOnMaking = roundCents(Number(bill.gstOnMaking ?? 0));
  const gstOnWastage = roundCents(Number(bill.gstOnWastage ?? 0));
  const otherCharges = roundCents(Number(bill.otherCharges ?? 0));
  const hasInvoiceServiceSplit =
    gstOnMaking > 0 ||
    gstOnWastage > 0 ||
    otherCharges > 0 ||
    (bill.totalServiceCharges !== undefined && bill.totalServiceCharges !== null);

  if (hasInvoiceServiceSplit) {
    const serviceChargesSum = roundCents(
      totalMaking + totalWastage + gstOnMaking + gstOnWastage + otherCharges
    );
    const printedService =
      bill.totalServiceCharges !== undefined && bill.totalServiceCharges !== null
        ? roundCents(Number(bill.totalServiceCharges))
        : null;
    if (printedService !== null && Math.abs(printedService - serviceChargesSum) > MONEY_TOLERANCE) {
      flags.push({
        type: 'SERVICE_TOTAL_MISMATCH',
        itemIndex: null,
        description: 'Total Service Charges',
        expected: serviceChargesSum,
        reported: printedService,
        difference: roundCents(printedService - serviceChargesSum),
        message: `SERVICE_TOTAL_MISMATCH: Printed Total Service Charges (Rs. ${printedService.toFixed(2)}) differs from sum of Making + Wastage + GST on Making/Wastage + Other (Rs. ${serviceChargesSum.toFixed(2)}).`,
      });
    }

    const metalBase =
      bill.totalGoldValue !== undefined && bill.totalGoldValue !== null && Number(bill.totalGoldValue) > 0
        ? roundCents(Number(bill.totalGoldValue))
        : totalMetalValue;
    const recomputedGrandTotal = roundCents(
      Math.max(0, metalBase + serviceChargesSum + totalStoneCharge - discount - oldExchangeAmount)
    );
    const printedGrand =
      bill.printedTotal !== undefined && bill.printedTotal !== null
        ? roundCents(Number(bill.printedTotal))
        : recomputedGrandTotal;

    if (Math.abs(printedGrand - recomputedGrandTotal) > MONEY_TOLERANCE) {
      flags.push({
        type: 'GRAND_TOTAL_MISMATCH',
        itemIndex: null,
        description: 'Grand Total',
        expected: recomputedGrandTotal,
        reported: printedGrand,
        difference: roundCents(printedGrand - recomputedGrandTotal),
        message: `GRAND_TOTAL_MISMATCH: Printed Grand Total (Rs. ${printedGrand.toFixed(2)}) differs from recomputed total (Rs. ${recomputedGrandTotal.toFixed(2)}) by Rs. ${Math.abs(printedGrand - recomputedGrandTotal).toFixed(2)}.`,
      });
    }

    if (gstOnMaking > 0 || gstOnWastage > 0) {
      const fullTaxable = roundCents(metalBase + totalMaking + totalWastage + totalStoneCharge);
      const expected3PctFull = roundCents(fullTaxable * 0.03);
      const actualServiceGst = roundCents(gstOnMaking + gstOnWastage);
      if (actualServiceGst < expected3PctFull * 0.5) {
        flags.push({
          type: 'GST_BASE_CHECK',
          itemIndex: null,
          description: 'GST Base Check',
          expected: expected3PctFull,
          reported: actualServiceGst,
          message: `GST_BASE_CHECK: GST (Rs. ${actualServiceGst.toFixed(2)}) appears to be charged only on making/wastage instead of the full taxable jewellery value (3% would be Rs. ${expected3PctFull.toFixed(2)}).`,
        });
      }
    }
  }

  const taxableValue = roundCents(
    Math.max(0, totalMetalValue + totalWastage + totalMaking + totalStoneCharge - discount)
  );

  const cgst = roundCents(Number(bill.cgstAmount ?? 0));
  const sgst = roundCents(Number(bill.sgstAmount ?? 0));
  const igst = roundCents(Number(bill.igstAmount ?? 0));
  const reportedGst = roundCents(
    cgst + sgst + igst + gstOnMaking + gstOnWastage
  );
  const expectedGst3Pct = roundCents(taxableValue * 0.03);
  const expectedJobWork5Pct = roundCents(taxableValue * 0.05);

  if (!hasInvoiceServiceSplit && taxableValue > 0 && reportedGst > 0) {
    if (Math.abs(reportedGst - expectedJobWork5Pct) <= MONEY_TOLERANCE && Math.abs(reportedGst - expectedGst3Pct) > MONEY_TOLERANCE) {
      flags.push({
        type: 'job_work_gst_5pct',
        itemIndex: null,
        description: 'GST Rate (5%)',
        expected: expectedGst3Pct,
        reported: reportedGst,
        message: `GST billed (Rs. ${reportedGst.toFixed(2)}) matches a 5% job-work rate rather than the standard 3% ready-made jewellery GST (Rs. ${expectedGst3Pct.toFixed(2)}).`,
      });
    } else if (Math.abs(reportedGst - expectedGst3Pct) > MONEY_TOLERANCE) {
      flags.push({
        type: 'gst_mismatch',
        itemIndex: null,
        description: 'GST (3%)',
        expected: expectedGst3Pct,
        reported: reportedGst,
        message: `Reported GST (Rs. ${reportedGst.toFixed(2)}) differs from expected 3% composite jewellery GST (Rs. ${expectedGst3Pct.toFixed(2)}).`,
      });
    }
  }

  const computedGrandTotal = roundCents(
    Math.max(0, taxableValue + reportedGst + otherCharges - oldExchangeAmount)
  );
  const printedTotal =
    bill.printedTotal !== undefined && bill.printedTotal !== null
      ? roundCents(Number(bill.printedTotal))
      : computedGrandTotal;
  const totalDelta = roundCents(printedTotal - computedGrandTotal);

  if (Math.abs(totalDelta) > MONEY_TOLERANCE && !hasInvoiceServiceSplit) {
    flags.push({
      type: 'total_mismatch',
      itemIndex: null,
      description: 'Grand Total',
      expected: computedGrandTotal,
      reported: printedTotal,
      difference: totalDelta,
      message: `Printed total (Rs. ${printedTotal.toFixed(2)}) differs from computed total (Rs. ${computedGrandTotal.toFixed(2)}) by Rs. ${Math.abs(totalDelta).toFixed(2)}.`,
    });
  }

  // Deduplicate flags by type/code so the same mismatch is never shown twice
  const seenFlagTypes = new Set();
  const dedupedFlags = flags.filter((f) => {
    const key = `${f.type}:${f.itemIndex ?? 'all'}`;
    if (seenFlagTypes.has(key)) return false;
    seenFlagTypes.add(key);
    return true;
  });

  const discrepancyCount = dedupedFlags.length;
  const recommendedNextStep =
    discrepancyCount > 0
      ? 'Review the flagged weight, wastage/GST, or total differences with the jeweller using the polite questions below.'
      : 'All weights, making/VA charges, 3% GST, and total math look consistent. Keep this summary with your BIS HUID receipt.';

  const breakdown = {
    metalType: bill.metalType || 'gold',
    purity: bill.purity || '22K',
    huidCode: bill.huidCode || null,
    grossWeight: totalGrossWeight,
    stoneWeight: totalStoneWeight,
    netWeight: totalNetWeight,
    ratePerGram: Number(bill.ratePerGram ?? 0),
    metalValue: totalMetalValue,
    wastagePct: Number(bill.wastagePct ?? 0),
    wastageAmount: totalWastage,
    makingCharge: totalMaking,
    stoneCharge: totalStoneCharge,
    discount,
    oldExchangeAmount,
    taxableValue,
    cgstAmount: cgst,
    sgstAmount: sgst,
    igstAmount: igst,
    gstOnMaking,
    gstOnWastage,
    otherCharges,
    totalGst: reportedGst,
    expectedGst3Pct,
  };

  const totals = {
    computedGrandTotal,
    printedTotal,
    totalDelta,
  };

  const savingsAnalysis = computeSavingsAnalysis({ breakdown, totals }, bill);

  return {
    status: discrepancyCount === 0 ? 'verified' : 'discrepancies_found',
    discrepancyCount,
    visitSummary:
      bill.visitSummary ||
      `${String(bill.purity || '22K')} ${String(bill.metalType || 'gold')} bill review (${totalNetWeight}g net)`,
    recommendedNextStep,
    flags: dedupedFlags,
    breakdown,
    totals,
    savingsAnalysis,
    disclaimer: DISCLAIMER,
  };
}

/**
 * Deterministic "How Much You Saved / Overpaid" calculator against typical market VA%.
 *
 * @param {{ breakdown: Record<string, any>, totals: Record<string, any> }} auditData
 * @param {{ benchmarkWastagePct?: number }} [options]
 */
function computeSavingsAnalysis(auditData, options = {}) {
  const b = auditData.breakdown || {};
  const t = auditData.totals || {};
  const isSilver = String(b.metalType || 'gold').toLowerCase() === 'silver';
  const benchmarkWastagePct =
    options.benchmarkWastagePct !== undefined && options.benchmarkWastagePct !== null
      ? Number(options.benchmarkWastagePct)
      : isSilver
        ? 5
        : 10;

  const metalValue = Number(b.metalValue ?? 0);
  const benchmarkMakingTotal = roundCents(metalValue * (benchmarkWastagePct / 100));
  const actualMakingTotal = roundCents(Number(b.wastageAmount ?? 0) + Number(b.makingCharge ?? 0));

  // Avoid faking a huge "saved" amount when OCR missed wastage/making completely
  if (actualMakingTotal <= 0 && metalValue > 0) {
    return {
      benchmarkWastagePct,
      benchmarkMakingTotal,
      actualMakingTotal: 0,
      benchmarkTotal: roundCents(Number(t.printedTotal ?? t.computedGrandTotal ?? 0)),
      amountSavedOrOverpaid: 0,
      status: 'fair',
    };
  }

  const amountSavedOrOverpaid = roundCents(benchmarkMakingTotal - actualMakingTotal);
  const benchmarkTotal = roundCents(
    Math.max(
      0,
      metalValue +
        benchmarkMakingTotal +
        Number(b.stoneCharge ?? 0) -
        Number(b.discount ?? 0)
    ) * 1.03 -
      Number(b.oldExchangeAmount ?? 0)
  );

  let status = 'fair';
  if (amountSavedOrOverpaid > 100) {
    status = 'saved';
  } else if (amountSavedOrOverpaid < -100) {
    status = 'overpaid';
  }

  return {
    benchmarkWastagePct,
    benchmarkMakingTotal,
    actualMakingTotal,
    benchmarkTotal,
    amountSavedOrOverpaid,
    status,
  };
}

/**
 * Generates contextual customer buying suggestions in 'en' | 'ta' | 'hi'.
 *
 * @param {Record<string, any>} audit
 * @param {'en' | 'ta' | 'hi'} [lang='en']
 */
function buildCustomerSuggestions(audit = {}, lang = 'en') {
  const safeLang = lang === 'ta' || lang === 'hi' ? lang : 'en';
  const b = audit.breakdown || (audit.audit && audit.audit.breakdown) || {};
  const isSilver = String(b.metalType || 'gold').toLowerCase() === 'silver';
  const wastagePct = Number(b.wastagePct ?? 0);
  const suggestions = [];

  if (!isSilver && wastagePct > 12) {
    suggestions.push({
      id: 'lower-va',
      en: `Your wastage/VA is ${wastagePct}%. Ask if plain machine-made designs or a lower VA% (10%–12%) are available.`,
      ta: `சேதாரம்/VA ${wastagePct}% ஆக உள்ளது. இயந்திர நகைகள் அல்லது குறைந்த VA% (10%–12%) உள்ளதா எனக் கேளுங்கள்.`,
      hi: `आपका वेस्टेज/VA ${wastagePct}% है। कम VA% (10%–12%) या मशीन-मेड डिज़ाइन के बारे में पूछें।`,
    }[safeLang]);
  }

  suggestions.push({
    id: 'investment',
    en: 'If buying for pure investment rather than wearing, consider 24K Gold Coins/Bars or Gold ETFs to avoid making/VA loss on resale.',
    ta: 'அணிவதற்கு அல்லாமல் முதலீட்டிற்காக வாங்கினால், செய்கூலி இழப்பைத் தவிர்க்க 24K தங்க நாணயங்கள் அல்லது Gold ETF-களைப் பரிசீலிக்கவும்.',
    hi: 'यदि आप पहनने के बजाय निवेश के लिए खरीद रहे हैं, तो मेकिंग चार्ज के नुकसान से बचने के लिए 24K गोल्ड कॉइन/बार या Gold ETF पर विचार करें।',
  }[safeLang]);

  suggestions.push({
    id: 'silver-alt',
    en: 'For small gifts or budget diversification, 999 Fine Silver or 925 Sterling Silver offers a lower-ticket alternative.',
    ta: 'சிறிய பரிசுகள் அல்லது குறைந்த பட்ஜெட் சேமிப்பிற்கு, 999 சுத்த வெள்ளி அல்லது 925 ஸ்டெர்லிங் வெள்ளி சிறந்த மாற்றாகும்.',
    hi: 'छोटे उपहार या कम बजट निवेश के लिए, 999 फाइन सिल्वर या 925 स्टर्लिंग सिल्वर एक किफायती विकल्प है।',
  }[safeLang]);

  if (!isSilver) {
    suggestions.push({
      id: 'huid-reminder',
      en: 'Always verify the 6-digit BIS HUID hallmark code in the BIS Care app before finalizing gold purchases.',
      ta: 'தங்கம் வாங்கும் முன் BIS Care செயலியில் 6 இலக்க BIS HUID ஹால்மார்க் எண்ணை எப்போதும் சரிபார்க்கவும்.',
      hi: 'सोना खरीदने से पहले हमेशा BIS Care ऐप में 6-अंकीय BIS HUID हॉलमार्क कोड की जांच करें।',
    }[safeLang]);
  }

  return suggestions;
}

/**
 * Generates polite, copy-ready questions for the jeweller in 'en' | 'ta' | 'hi'.
 *
 * @param {Record<string, any>} report
 * @param {'en' | 'ta' | 'hi'} [lang='en']
 */
function buildJewellerQuestions(report = {}, lang = 'en') {
  const safeLang = lang === 'ta' || lang === 'hi' ? lang : 'en';
  const audit = report.audit || report;
  const flags = Array.isArray(audit.flags) ? audit.flags : [];
  const b = audit.breakdown || {};
  const questions = [];

  flags.forEach((flag, idx) => {
    let q = { en: '', ta: '', hi: '' };

    if (flag.type === 'weight_mismatch') {
      q = {
        en: `Could you verify the net weight (${flag.reported}g) after subtracting stone weight from gross weight (expected ${flag.expected}g)?`,
        ta: `மொத்த எடையிலிருந்து கல் எடையை கழித்த பின் நிகர எடை (${flag.expected}g vs ${flag.reported}g) சரியாக உள்ளதா என சரிபார்க்க முடியுமா?`,
        hi: `क्या आप कुल वजन से पत्थर का वजन घटाने के बाद शुद्ध वजन (${flag.expected}g बनाम ${flag.reported}g) की पुष्टि कर सकते हैं?`,
      };
    } else if (flag.type === 'high_wastage') {
      q = {
        en: `The wastage/VA is ${flag.wastagePct}%. Could you confirm if a lower VA% or flat making charge applies to this piece?`,
        ta: `சேதாரம்/VA ${flag.wastagePct}% ஆக உள்ளது. இதில் சலுகை அல்லது குறைந்த செய்கூலி உள்ளதா என பார்க்க முடியுமா?`,
        hi: `वेस्टेज/VA ${flag.wastagePct}% लगा है। क्या इस आभूषण पर कम VA% या फिक्स मेकिंग चार्ज लागू हो सकता है?`,
      };
    } else if (flag.type === 'missing_huid') {
      q = {
        en: `Could you please add the 6-digit BIS HUID hallmark code for this gold item onto the invoice?`,
        ta: `இந்த தங்க நகையின் 6 இலக்க BIS HUID ஹால்மார்க் எண்ணை பில்லில் சேர்க்க முடியுமா?`,
        hi: `क्या आप इस सोने के आभूषण का 6-अंकीय BIS HUID हॉलमार्क कोड बिल पर लिख सकते हैं?`,
      };
    } else if (flag.type === 'gst_mismatch' || flag.type === 'job_work_gst_5pct') {
      q = {
        en: `Could you check the GST amount (Rs. ${Number(flag.reported).toFixed(2)})? Standard 3% composite jewellery GST comes to Rs. ${Number(flag.expected).toFixed(2)}.`,
        ta: `GST தொகையை (Rs. ${Number(flag.reported).toFixed(2)}) சரிபார்க்க முடியுமா? 3% நகை GST கணக்கின்படி Rs. ${Number(flag.expected).toFixed(2)} வருகிறது.`,
        hi: `क्या आप GST राशि (Rs. ${Number(flag.reported).toFixed(2)}) जांच सकते हैं? मानक 3% ज्वेलरी GST के हिसाब से Rs. ${Number(flag.expected).toFixed(2)} बनता है।`,
      };
    } else if (flag.type === 'total_mismatch') {
      q = {
        en: `Could you walk me through the final total? Adding metal, making/VA, stones, and GST minus deductions comes to Rs. ${Number(flag.expected).toFixed(2)}, while Rs. ${Number(flag.reported).toFixed(2)} is printed.`,
        ta: `மொத்த தொகையை விளக்க முடியுமா? கணக்கின்படி Rs. ${Number(flag.expected).toFixed(2)} வருகிறது, ஆனால் பில்லில் Rs. ${Number(flag.reported).toFixed(2)} என உள்ளது.`,
        hi: `क्या आप अंतिम कुल राशि समझा सकते हैं? हिसाब से Rs. ${Number(flag.expected).toFixed(2)} बनता है, जबकि बिल में Rs. ${Number(flag.reported).toFixed(2)} लिखा है।`,
      };
    }

    if (q.en) {
      questions.push({
        id: `flag-${idx}`,
        type: flag.type,
        description: flag.description || flag.type,
        question: q[safeLang],
      });
    }
  });

  // Always include a helpful HUID/purity verification prompt if no HUID flag was raised
  if (!flags.some((f) => f.type === 'missing_huid') && b.huidCode) {
    const huidQ = {
      en: `Can we verify HUID ${b.huidCode} in the BIS Care app before completing payment?`,
      ta: `பணம் செலுத்தும் முன் BIS Care செயலியில் HUID ${b.huidCode} எண்ணை சரிபார்க்கலாமா?`,
      hi: `क्या भुगतान से पहले हम BIS Care ऐप में HUID ${b.huidCode} की पुष्टि कर सकते हैं?`,
    };
    questions.push({
      id: 'huid-verify',
      type: 'hallmark_verify',
      description: `HUID ${b.huidCode}`,
      question: huidQ[safeLang],
    });
  }

  return questions;
}

/**
 * Builds the unified `jewelleryReport` contract shared across Python, Express, and Angular.
 *
 * @param {{
 *   parsed: Record<string, any>,
 *   audit: Record<string, any>,
 *   questionsToAsk: { en: Array<any>, ta: Array<any>, hi: Array<any> }
 * }} params
 */
function buildJewelleryReport({ parsed = {}, audit = {}, questionsToAsk }) {
  const b = audit.breakdown || {};
  const t = audit.totals || {};
  const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
  const hasNeedsReview = rawItems.some((it) => Boolean(it.needsReview));

  const normalizedItems = rawItems.map((it, idx) => {
    const grossGrams = roundWeight(Number(it.grossGrams ?? it.grossWeight ?? 0));
    const stoneGrams = roundWeight(Number(it.stoneGrams ?? it.stoneWeight ?? 0));
    const netGrams = roundWeight(
      it.netGrams !== undefined && it.netGrams !== null
        ? Number(it.netGrams)
        : it.netWeight !== undefined && it.netWeight !== null
          ? Number(it.netWeight)
          : Math.max(0, grossGrams - stoneGrams)
    );
    const ratePerGram = roundCents(Number(it.ratePerGram ?? parsed.ratePerGram ?? 0));
    const metalValue = roundCents(netGrams * ratePerGram);
    const wastagePct = roundCents(Number(it.wastagePct ?? 0));
    const wastageAmount = roundCents(
      it.wastageAmount !== undefined && it.wastageAmount !== null
        ? Number(it.wastageAmount)
        : metalValue * (wastagePct / 100)
    );
    const makingCharge = roundCents(Number(it.makingCharge ?? 0));
    const stoneCharge = roundCents(Number(it.stoneCharge ?? 0));
    const itemTaxable = roundCents(metalValue + wastageAmount + makingCharge + stoneCharge);
    const metalType = String(it.metalType || parsed.metalType || 'gold').toLowerCase();

    return {
      id: it.id || `item-${idx + 1}`,
      name: it.name || `Item #${idx + 1}`,
      metalType,
      purity: it.purity || (metalType === 'silver' ? '925 Sterling' : '22K (916)'),
      huidCode: it.huidCode || null,
      grossGrams,
      stoneGrams,
      netGrams,
      ratePerGram,
      wastagePct,
      wastageAmount,
      makingType: it.makingType || 'flat',
      makingRate: roundCents(Number(it.makingRate ?? makingCharge)),
      makingCharge,
      stoneCharge,
      metalValue,
      itemTaxable,
    };
  });

  const { billType, detectedMetals } = detectBillType(
    normalizedItems.length > 0 ? normalizedItems : [{ metalType: b.metalType || parsed.metalType || 'gold' }]
  );

  const subtotalsByMetal = {};
  normalizedItems.forEach((it) => {
    subtotalsByMetal[it.metalType] = roundCents(
      (subtotalsByMetal[it.metalType] || 0) + it.itemTaxable
    );
  });

  const auditStatus =
    audit.discrepancyCount > 0
      ? 'mismatch'
      : hasNeedsReview
        ? 'needs_review'
        : 'verified';

  const netGrams = roundWeight(Number(b.netWeight ?? 0));
  const makingCharge = roundCents(Number(b.makingCharge ?? 0));
  const makingType = parsed.makingType || 'flat';
  const makingRate =
    parsed.makingRate !== undefined && parsed.makingRate !== null
      ? Number(parsed.makingRate)
      : makingType === 'per_gram' && netGrams > 0
        ? roundCents(makingCharge / netGrams)
        : makingCharge;

  return {
    billMode:
      billType === 'silver_only'
        ? 'silver'
        : billType === 'combined_gold_silver' || billType === 'multi_metal'
          ? 'gold'
          : 'gold',
    billType,
    detectedMetals,
    subtotalsByMetal,
    items: normalizedItems,
    jewellerName: parsed.providerName || 'Jeweller',
    billDate: parsed.billDate || '',
    huidCode: b.huidCode || '',
    purity: b.purity || '22K (916)',
    weights: {
      grossGrams: roundWeight(Number(b.grossWeight ?? 0)),
      stoneGrams: roundWeight(Number(b.stoneWeight ?? 0)),
      netGrams,
    },
    rates: {
      ratePerGram: roundCents(Number(b.ratePerGram ?? parsed.ratePerGram ?? 0)),
      wastagePct: roundCents(Number(b.wastagePct ?? parsed.wastagePct ?? 0)),
      makingType,
      makingRate,
    },
    charges: {
      metalValue: roundCents(Number(b.metalValue ?? 0)),
      wastageAmount: roundCents(Number(b.wastageAmount ?? 0)),
      makingCharge,
      stoneCharge: roundCents(Number(b.stoneCharge ?? 0)),
      oldExchangeDeduction: roundCents(Number(b.oldExchangeAmount ?? 0)),
      taxableValue: roundCents(Number(b.taxableValue ?? 0)),
      cgst: roundCents(Number(b.cgstAmount ?? 0) + Number(b.gstOnMaking ?? 0)),
      sgst: roundCents(Number(b.sgstAmount ?? 0) + Number(b.gstOnWastage ?? 0)),
      igst: roundCents(Number(b.igstAmount ?? 0)),
      totalGst: roundCents(Number(b.totalGst ?? 0)),
      computedTotal: roundCents(Number(t.computedGrandTotal ?? 0)),
      printedTotal: roundCents(Number(t.printedTotal ?? 0)),
      difference: roundCents(Number(t.totalDelta ?? 0)),
    },
    auditStatus,
    flags: Array.isArray(audit.flags) ? audit.flags : [],
    questionsToAsk: questionsToAsk || { en: [], ta: [], hi: [] },
    savingsAnalysis: audit.savingsAnalysis || computeSavingsAnalysis({ breakdown: b, totals: t }, parsed),
    customerSuggestions: {
      en: buildCustomerSuggestions(audit, 'en'),
      ta: buildCustomerSuggestions(audit, 'ta'),
      hi: buildCustomerSuggestions(audit, 'hi'),
    },
    source: parsed.source || 'sample',
    rawText: parsed.rawText || '',
  };
}

module.exports = {
  DISCLAIMER,
  roundCents,
  roundWeight,
  detectBillType,
  auditJewelleryBill,
  auditBill: auditJewelleryBill,
  computeSavingsAnalysis,
  buildCustomerSuggestions,
  buildJewellerQuestions,
  buildJewelleryReport,
};
