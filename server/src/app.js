const express = require('express');
const cors = require('cors');
const { resolveConfig } = require('./config/env');
const { DISCLAIMER } = require('./services/audit.service');
const { createUploadMiddleware } = require('./middleware/upload');
const { createRateLimiter } = require('./middleware/rateLimit');
const { errorHandler } = require('./middleware/errorHandler');
const { createBillsRouter } = require('./routes/bills.routes');
const { createShareRouter } = require('./routes/share.routes');

function createApp(customConfig) {
  const config = customConfig || resolveConfig();
  const upload = createUploadMiddleware({
    uploadTempDir: config.uploadTempDir,
    maxUploadMb: config.maxUploadMb,
  });
  const rateLimiter = createRateLimiter({ windowMs: 60 * 1000, maxRequests: 60 });

  const app = express();
  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json());
  app.use('/api', rateLimiter);

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'clearbill-server',
      demoMode: config.isDemoMode,
      demoReason: config.demoReason,
      disclaimer: DISCLAIMER,
    });
  });

  app.use('/api/bills', createBillsRouter({ config, upload }));
  app.use('/api/share', createShareRouter());

  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
