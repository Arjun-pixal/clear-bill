const path = require('path');

/**
 * Resolves runtime configuration from environment variables.
 * Automatically enables DEMO_MODE when DEMO_MODE=true or when OCR/LLM API keys are missing.
 *
 * @param {Record<string, string | undefined>} rawEnv
 */
function resolveConfig(rawEnv = process.env) {
  const ocrApiKey = (rawEnv.OCR_API_KEY || '').trim();
  const llmApiKey = (rawEnv.LLM_API_KEY || '').trim();
  const explicitDemo = String(rawEnv.DEMO_MODE || '').toLowerCase() === 'true';
  const missingKeys = !llmApiKey && !ocrApiKey;

  return {
    port: Number(rawEnv.PORT) || 5000,
    nodeEnv: rawEnv.NODE_ENV || 'development',
    mongoUri: rawEnv.MONGO_URI || 'mongodb://localhost:27017/clearbill',
    corsOrigin: rawEnv.CORS_ORIGIN || 'http://localhost:4200',
    uploadTempDir: path.resolve(rawEnv.UPLOAD_TEMP_DIR || './uploads'),
    maxUploadMb: Number(rawEnv.MAX_UPLOAD_MB) || 10,
    ocrApiKey,
    llmApiKey,
    mlServiceUrl: (rawEnv.ML_SERVICE_URL || 'http://127.0.0.1:8001').replace(/\/+$/, ''),
    isDemoMode: explicitDemo || missingKeys,
    demoReason: explicitDemo
      ? 'DEMO_MODE=true'
      : missingKeys
        ? 'Missing LLM_API_KEY (and OCR_API_KEY)'
        : null,
  };
}

module.exports = { resolveConfig };
