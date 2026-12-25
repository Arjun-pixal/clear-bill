require('dotenv').config();
const mongoose = require('mongoose');
const { resolveConfig } = require('./config/env');
const { createApp } = require('./app');
const { startCleanupJob } = require('./jobs/cleanup');

async function start() {
  const config = resolveConfig();

  try {
    await mongoose.connect(config.mongoUri);
    console.log('[clearbill-server] Connected to MongoDB');
  } catch (err) {
    console.warn('[clearbill-server] MongoDB connection unavailable at startup:', err.message);
  }

  startCleanupJob({ uploadTempDir: config.uploadTempDir });

  const app = createApp(config);
  app.listen(config.port, () => {
    console.log(
      `[clearbill-server] Listening on port ${config.port} (DEMO_MODE=${config.isDemoMode})`
    );
  });
}

start();
