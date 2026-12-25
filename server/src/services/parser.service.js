const sampleBill = require('../data/sampleBill.json');

function normalizeItems(items = []) {
  return items.map((item, idx) => {
    const grossGrams = Number(item.grossGrams ?? item.grossWeight ?? 0);
    const stoneGrams = Number(item.stoneGrams ?? item.stoneWeight ?? 0);
    const netGrams =
      item.netGrams !== undefined && item.netGrams !== null
        ? Number(item.netGrams)
        : item.netWeight !== undefined && item.netWeight !== null
          ? Number(item.netWeight)
          : Math.max(0, grossGrams - stoneGrams);
    const ratePerGram = Number(item.ratePerGram ?? 0);
    const metalValue =
      item.metalValue !== undefined && item.metalValue !== null
        ? Number(item.metalValue)
        : netGrams * ratePerGram;
    const wastageAmount = Number(item.wastageAmount ?? 0);
    const makingCharge = Number(item.makingCharge ?? 0);
    const stoneCharge = Number(item.stoneCharge ?? 0);

    return {
      id: item.id || `item-${idx + 1}`,
      name: String(item.name || item.description || `Item #${idx + 1}`).trim(),
      category: item.category ? String(item.category).trim() : 'metal_item',
      plainLabelEn: item.plainLabelEn ? String(item.plainLabelEn).trim() : 'Jewellery Item',
      metalType: item.metalType || 'gold',
      purity: item.purity || null,
      huidCode: item.huidCode || null,
      grossGrams,
      stoneGrams,
      netGrams,
      grossWeight: grossGrams,
      stoneWeight: stoneGrams,
      netWeight: netGrams,
      ratePerGram,
      wastagePct: Number(item.wastagePct ?? 0),
      wastageAmount,
      makingType: item.makingType || 'flat',
      makingRate: Number(item.makingRate ?? makingCharge),
      makingCharge,
      stoneCharge,
      metalValue,
      itemTaxable:
        item.itemTaxable !== undefined && item.itemTaxable !== null
          ? Number(item.itemTaxable)
          : metalValue + wastageAmount + makingCharge + stoneCharge,
      amount: item.amount !== undefined && item.amount !== null ? Number(item.amount) : null,
      confidence:
        item.confidence !== undefined && item.confidence !== null
          ? Number(item.confidence)
          : 1,
      needsReview: Boolean(item.needsReview),
    };
  });
}

async function parseBillPayload({ ocrResult }) {
  if (ocrResult.mode === 'ocr+ml') {
    const pb = ocrResult.parsedBill || {};
    const items = normalizeItems(ocrResult.items || []);
    const warnings = [...(ocrResult.warnings || [])];
    if (items.length === 0) {
      warnings.push('OCR found text lines, but no jewellery line items could be classified.');
    }

    return {
      mode: 'live',
      source: 'ocr+ml',
      warnings,
      rawText: ocrResult.rawText || '',
      ocrEngine: ocrResult.ocrEngine || 'rapidocr-onnx',
      mlStatus: 'active',
      modelVersion: ocrResult.modelVersion || 'jewellery-tfidf-logreg-v1',
      providerName: pb.jewellerName || 'Uploaded Jewellery Bill (OCR + AI)',
      billDate: null,
      currency: 'INR',
      metalType: pb.metalType || 'gold',
      purity: pb.purity || '22K',
      huidCode: pb.huidCode || null,
      grossWeight: Number(pb.grossWeight ?? 0),
      stoneWeight: Number(pb.stoneWeight ?? 0),
      netWeight: Number(pb.netWeight ?? 0),
      ratePerGram: Number(pb.ratePerGram ?? 0),
      wastagePct: Number(pb.wastagePct ?? 0),
      wastageAmount: Number(pb.wastageAmount ?? 0),
      makingCharge: Number(pb.makingCharge ?? 0),
      stoneCharge: Number(pb.stoneCharge ?? 0),
      gstOnMaking: Number(pb.gstOnMaking ?? 0),
      gstOnWastage: Number(pb.gstOnWastage ?? 0),
      otherCharges: Number(pb.otherCharges ?? 0),
      totalGoldValue: pb.totalGoldValue ?? null,
      totalServiceCharges: pb.totalServiceCharges ?? null,
      oldExchangeAmount: Number(pb.oldExchangeAmount ?? 0),
      discount: Number(pb.discount ?? 0),
      cgstAmount: Number(pb.cgstAmount ?? 0),
      sgstAmount: Number(pb.sgstAmount ?? 0),
      igstAmount: Number(pb.igstAmount ?? 0),
      printedTotal: pb.printedTotal ?? null,
      items,
    };
  }

  const source = ocrResult.sampleBill || sampleBill;
  return {
    mode: 'demo',
    source: ocrResult.source || 'sample',
    warnings: ocrResult.warnings || [],
    rawText: null,
    ocrEngine: null,
    mlStatus: 'fallback',
    modelVersion: 'sample-jewellery-v1',
    providerName: source.providerName,
    billDate: source.billDate || null,
    currency: source.currency || 'INR',
    visitSummary: source.visitSummary,
    metalType: source.metalType,
    purity: source.purity,
    huidCode: source.huidCode,
    grossWeight: source.grossWeight,
    stoneWeight: source.stoneWeight,
    netWeight: source.netWeight,
    ratePerGram: source.ratePerGram,
    wastagePct: source.wastagePct,
    wastageAmount: source.wastageAmount,
    makingCharge: source.makingCharge,
    stoneCharge: source.stoneCharge,
    oldExchangeAmount: source.oldExchangeAmount,
    discount: source.discount,
    cgstAmount: source.cgstAmount,
    sgstAmount: source.sgstAmount,
    igstAmount: source.igstAmount,
    printedTotal: source.printedTotal,
    items: normalizeItems(source.items || []),
  };
}

module.exports = {
  normalizeItems,
  parseBillPayload,
};
