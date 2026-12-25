const fsPromises = require('fs/promises');
const path = require('path');
const sampleBill = require('../data/sampleBill.json');
const { extractWithGeminiVision } = require('./vision.service');

const OCR_TIMEOUT_MS = 60000;

function guessMimeType(filePath) {
  const ext = path.extname(filePath || '').toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.pdf') return 'application/pdf';
  return 'image/jpeg';
}

/**
 * Stage 1+2 extraction: forwards uploaded bill images to `${ML_SERVICE_URL}/extract-and-analyze`
 * as multipart/form-data. Returns HTTP 422 if OCR finds 0 readable lines.
 * Falls back to sampleBill only when no file is uploaded or when ML service is unreachable in DEMO_MODE.
 * Never logs raw file contents or patient identifiers.
 *
 * @param {{
 *   filePath?: string,
 *   originalName?: string,
 *   mimeType?: string,
 *   config: { isDemoMode: boolean, mlServiceUrl?: string },
 *   fetchImpl?: typeof fetch
 * }} params
 */
async function extractTextFromBill({
  filePath,
  originalName,
  mimeType,
  config,
  fetchImpl,
}) {
  if (!filePath) {
    return {
      mode: 'demo',
      source: 'sample',
      warnings: [],
      rawText: null,
      sampleBill,
    };
  }

  // Phase B: Try Gemini Vision extractor first when LLM_API_KEY is configured
  if (config.llmApiKey && !fetchImpl) {
    const visionResult = await extractWithGeminiVision({
      filePath,
      mimeType,
      apiKey: config.llmApiKey,
    });
    if (visionResult) {
      return visionResult;
    }
  }

  // Phase A: Fall back to local RapidOCR (with OpenCV preprocessing & row grouping)
  const baseUrl = (config.mlServiceUrl || 'http://127.0.0.1:8001').replace(/\/+$/, '');
  const fetchFn = fetchImpl || fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OCR_TIMEOUT_MS);

  try {
    const fileBytes = await fsPromises.readFile(filePath);
    const form = new FormData();
    const blob = new Blob([fileBytes], {
      type: mimeType || guessMimeType(filePath),
    });
    form.append('file', blob, path.basename(originalName || filePath));

    const response = await fetchFn(`${baseUrl}/extract-and-analyze`, {
      method: 'POST',
      body: form,
      signal: controller.signal,
    });

    if (response.status === 422) {
      const errBody = await response.json().catch(() => ({}));
      const err = new Error(
        errBody.detail || 'No readable text was detected in the uploaded image.'
      );
      err.statusCode = 422;
      throw err;
    }

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      console.error(
        `[clearbill-server] ML service error HTTP ${response.status}: ${errBody.slice(0, 200)}`
      );
      const err = new Error(`OCR/ML service returned HTTP ${response.status}.`);
      err.statusCode = response.status >= 400 && response.status < 500 ? response.status : 502;
      throw err;
    }

    const data = await response.json();
    const lines = Array.isArray(data.lines) ? data.lines : [];
    if (lines.length === 0) {
      const err = new Error('No readable text was detected in the uploaded image.');
      err.statusCode = 422;
      throw err;
    }

    return {
      mode: 'ocr+ml',
      source: 'ocr+ml',
      warnings: [],
      rawText: data.rawText || lines.join('\n'),
      lines,
      detectedMetals: data.detectedMetals || [],
      billType: data.billType || null,
      items: Array.isArray(data.items) ? data.items : [],
      parsedBill: data.parsedBill || {},
      ocrEngine: data.ocrEngine || 'rapidocr-onnx',
      modelVersion: data.modelVersion || 'jewellery-tfidf-logreg-v1',
    };
  } catch (err) {
    if (err.statusCode === 422 || err.statusCode === 502 || (err.statusCode >= 400 && err.statusCode < 500)) {
      throw err;
    }

    console.error(`[clearbill-server] Failed to reach ML service at ${baseUrl}: ${err.message}`);
    const isTimeout = err.name === 'AbortError' || /abort/i.test(err.message);
    const serviceErr = new Error(
      isTimeout
        ? `OCR/ML service at ${baseUrl} timed out after ${OCR_TIMEOUT_MS / 1000}s. Try a smaller/clearer photo or retry.`
        : `Unable to reach local OCR/ML service at ${baseUrl}. Ensure FastAPI is running on port 8001.`
    );
    serviceErr.statusCode = 503;
    throw serviceErr;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { extractTextFromBill };
