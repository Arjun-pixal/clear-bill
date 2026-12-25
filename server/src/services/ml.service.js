const { resolveConfig } = require('../config/env');

const DEFAULT_TIMEOUT_MS = 3000;

function buildFallbackItems(items = []) {
  return items.map((item) => {
    const hasMed = Boolean(item.brandName || item.genericEquivalent);
    return {
      ...item,
      category: item.category || (hasMed ? 'medicine' : 'other'),
      genericSalt: item.genericSalt || item.genericEquivalent || 'N/A',
      plainRoleEn:
        item.plainRoleEn ||
        (hasMed ? 'Pharmacy medicine item' : 'Hospital or diagnostic line item'),
      confidence: typeof item.confidence === 'number' ? item.confidence : 1,
      needsReview: Boolean(item.needsReview),
    };
  });
}

/**
 * Enriches parsed line items via the Python FastAPI ML service (`POST /predict-lines`)
 * with a 3-second AbortController timeout and graceful fallback.
 *
 * @param {Array<Record<string, any>>} items
 * @param {{ mlServiceUrl?: string, timeoutMs?: number, fetchImpl?: typeof fetch }} [options]
 */
async function enrichLineItems(items = [], options = {}) {
  if (!Array.isArray(items) || items.length === 0) {
    return {
      items: [],
      mlStatus: 'fallback',
      modelVersion: 'rule-fallback-v1',
    };
  }

  const config = resolveConfig();
  const baseUrl = (options.mlServiceUrl || config.mlServiceUrl || 'http://127.0.0.1:8001').replace(
    /\/+$/,
    ''
  );
  const timeoutMs = Number(options.timeoutMs) || DEFAULT_TIMEOUT_MS;
  const fetchFn = options.fetchImpl || fetch;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchFn(`${baseUrl}/predict-lines`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: items.map((item) => ({
          name: item.description || 'Unknown item',
          quantity: Number(item.quantity ?? 1),
          unitPrice: Number(item.unitPrice ?? 0),
        })),
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        items: buildFallbackItems(items),
        mlStatus: 'fallback',
        modelVersion: 'rule-fallback-v1',
      };
    }

    const data = await response.json();
    const predictions = Array.isArray(data.items) ? data.items : [];

    const enriched = items.map((item, idx) => {
      const pred = predictions[idx];
      if (!pred) {
        return buildFallbackItems([item])[0];
      }
      const genericSalt =
        pred.genericSalt && pred.genericSalt !== 'N/A'
          ? pred.genericSalt
          : item.genericEquivalent || 'N/A';

      return {
        ...item,
        category: pred.category || item.category || 'other',
        genericSalt,
        plainRoleEn: pred.plainRoleEn || item.plainRoleEn || '',
        confidence: typeof pred.confidence === 'number' ? pred.confidence : 0,
        needsReview: Boolean(pred.needsReview),
      };
    });

    return {
      items: enriched,
      mlStatus: 'active',
      modelVersion: data.modelVersion || 'ml-service-v1',
    };
  } catch {
    return {
      items: buildFallbackItems(items),
      mlStatus: 'fallback',
      modelVersion: 'rule-fallback-v1',
    };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  DEFAULT_TIMEOUT_MS,
  buildFallbackItems,
  enrichLineItems,
};
