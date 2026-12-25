const fsPromises = require('fs/promises');
const path = require('path');

const VISION_TIMEOUT_MS = 45000;
const DEFAULT_GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash';

const EXTRACTION_PROMPT = `You are a careful jewellery invoice reader. Extract ONLY what is visibly printed on this Indian gold/silver jewellery bill image into a strict JSON object.
Do NOT invent missing numbers and do NOT compute or fix the jeweller's math — return the exact printed figures (use 0 or null if not printed).

Return ONLY valid JSON with this exact shape:
{
  "jewellerName": string | null,
  "billDate": string | null,
  "metalType": "gold" | "silver",
  "purity": string | null,
  "huidCode": string | null,
  "grossWeight": number,
  "stoneWeight": number,
  "netWeight": number,
  "ratePerGram": number,
  "wastagePct": number,
  "wastageAmount": number,
  "makingCharge": number,
  "stoneCharge": number,
  "gstOnMaking": number,
  "gstOnWastage": number,
  "otherCharges": number,
  "totalGoldValue": number | null,
  "totalServiceCharges": number | null,
  "oldExchangeAmount": number,
  "discount": number,
  "cgstAmount": number,
  "sgstAmount": number,
  "igstAmount": number,
  "printedTotal": number | null,
  "rawText": string,
  "items": [
    {
      "name": string,
      "metalType": "gold" | "silver" | "platinum" | "diamond" | "coin" | "other",
      "purity": string | null,
      "huidCode": string | null,
      "grossGrams": number,
      "stoneGrams": number,
      "netGrams": number,
      "ratePerGram": number,
      "wastagePct": number,
      "wastageAmount": number,
      "makingCharge": number,
      "stoneCharge": number
    }
  ]
}
Never include summary/total rows ("Total Gold Value", "Total Service Charges", "Grand Total", "Gross Amount", "Rupees ... Only") inside items[].`;

function guessMimeType(filePath) {
  const ext = path.extname(filePath || '').toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.pdf') return 'application/pdf';
  return 'image/jpeg';
}

function stripJsonFences(text) {
  const trimmed = String(text || '').trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

/**
 * Extracts structured jewellery bill fields from an image using Gemini Vision API.
 * Strictly used for reading text/layout — all math verification stays deterministic in audit.service.js.
 * Never logs raw image bytes or customer PII.
 *
 * @param {{
 *   filePath: string,
 *   mimeType?: string,
 *   apiKey?: string,
 *   model?: string,
 *   timeoutMs?: number,
 *   fetchImpl?: typeof fetch
 * }} params
 */
async function extractWithGeminiVision({
  filePath,
  mimeType,
  apiKey,
  model = DEFAULT_GEMINI_MODEL,
  timeoutMs = VISION_TIMEOUT_MS,
  fetchImpl,
}) {
  const key = (apiKey || '').trim();
  if (!key) {
    return null;
  }

  const fetchFn = fetchImpl || fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const fileBytes = await fsPromises.readFile(filePath);
    const base64Data = fileBytes.toString('base64');
    const resolvedMime = mimeType || guessMimeType(filePath);
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(key)}`;

    const response = await fetchFn(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: EXTRACTION_PROMPT },
              {
                inlineData: {
                  mimeType: resolvedMime,
                  data: base64Data,
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0,
          responseMimeType: 'application/json',
        },
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      console.error(`[clearbill-server] Gemini Vision HTTP ${response.status}`);
      return null;
    }

    const payload = await response.json();
    const rawContent =
      payload?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    if (!rawContent) {
      return null;
    }

    const parsed = JSON.parse(stripJsonFences(rawContent));
    const items = Array.isArray(parsed.items) ? parsed.items : [];
    const rawText = String(parsed.rawText || '').trim();
    const lines = rawText ? rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean) : [];

    return {
      mode: 'ocr+ml',
      source: 'ocr+ml',
      warnings: [],
      rawText,
      lines,
      items,
      parsedBill: {
        jewellerName: parsed.jewellerName || null,
        billDate: parsed.billDate || null,
        metalType: parsed.metalType || 'gold',
        purity: parsed.purity || null,
        huidCode: parsed.huidCode || null,
        grossWeight: Number(parsed.grossWeight ?? 0),
        stoneWeight: Number(parsed.stoneWeight ?? 0),
        netWeight: Number(parsed.netWeight ?? 0),
        ratePerGram: Number(parsed.ratePerGram ?? 0),
        wastagePct: Number(parsed.wastagePct ?? 0),
        wastageAmount: Number(parsed.wastageAmount ?? 0),
        makingCharge: Number(parsed.makingCharge ?? 0),
        stoneCharge: Number(parsed.stoneCharge ?? 0),
        gstOnMaking: Number(parsed.gstOnMaking ?? 0),
        gstOnWastage: Number(parsed.gstOnWastage ?? 0),
        otherCharges: Number(parsed.otherCharges ?? 0),
        totalGoldValue: parsed.totalGoldValue ?? null,
        totalServiceCharges: parsed.totalServiceCharges ?? null,
        oldExchangeAmount: Number(parsed.oldExchangeAmount ?? 0),
        discount: Number(parsed.discount ?? 0),
        cgstAmount: Number(parsed.cgstAmount ?? 0),
        sgstAmount: Number(parsed.sgstAmount ?? 0),
        igstAmount: Number(parsed.igstAmount ?? 0),
        printedTotal: parsed.printedTotal ?? null,
      },
      ocrEngine: `gemini-vision:${model}`,
      modelVersion: `gemini-vision:${model}`,
    };
  } catch (err) {
    console.error(`[clearbill-server] Gemini Vision fallback triggered: ${err.message}`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  DEFAULT_GEMINI_MODEL,
  stripJsonFences,
  extractWithGeminiVision,
};
