/**
 * Returns deterministic sample bill data when DEMO_MODE is active.
 */
function getDemoBillData() {
  return {
    mode: 'demo',
    lineItems: [
      {
        description: 'Comprehensive Metabolic Panel (CPT 80053)',
        quantity: 1,
        unitPrice: 145.0,
        lineTotal: 145.0,
        serviceDate: '2026-12-01',
      },
      {
        description: 'Outpatient Clinic Visit - Level 3 (CPT 99213)',
        quantity: 2,
        unitPrice: 120.0,
        lineTotal: 260.0, // Intentional $20 arithmetic discrepancy for demo
        serviceDate: '2026-12-01',
      },
      {
        description: 'Comprehensive Metabolic Panel (CPT 80053)',
        quantity: 1,
        unitPrice: 145.0,
        lineTotal: 145.0,
        serviceDate: '2026-12-01',
      },
    ],
    subtotal: 550.0,
    tax: 0,
    discount: 50.0,
    grandTotal: 500.0,
  };
}

/**
 * Extracts structured bill fields from an uploaded file or falls back to DEMO_MODE.
 * Never logs raw file contents or patient identifiers.
 *
 * @param {{ filePath?: string, config: { isDemoMode: boolean } }} params
 */
async function extractBillData({ filePath, config }) {
  if (config.isDemoMode || !filePath) {
    return getDemoBillData();
  }

  throw new Error(
    'Live OCR/LLM extraction provider is not configured yet. Enable DEMO_MODE=true or wire OCR/LLM client.'
  );
}

module.exports = {
  getDemoBillData,
  extractBillData,
};
