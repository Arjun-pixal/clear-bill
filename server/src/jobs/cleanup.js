const fsPromises = require('fs/promises');
const path = require('path');
const mongoose = require('mongoose');
const { BillReport } = require('../models/BillReport');

/**
 * Deletes expired BillReport records and stale temporary upload files.
 * Never logs raw patient identifiers or file contents.
 *
 * @param {{ uploadTempDir?: string, maxTempAgeMs?: number }} [options]
 */
async function cleanupExpiredData(options = {}) {
  const uploadTempDir = options.uploadTempDir
    ? path.resolve(options.uploadTempDir)
    : null;
  const maxTempAgeMs = Number(options.maxTempAgeMs) || 15 * 60 * 1000;
  let deletedReports = 0;
  let deletedTempFiles = 0;

  if (mongoose.connection.readyState === 1) {
    const result = await BillReport.deleteMany({
      expiresAt: { $lt: new Date() },
    });
    deletedReports = result.deletedCount || 0;
  }

  if (uploadTempDir) {
    try {
      const entries = await fsPromises.readdir(uploadTempDir, { withFileTypes: true });
      const cutoff = Date.now() - maxTempAgeMs;

      for (const entry of entries) {
        if (!entry.isFile()) continue;
        const fullPath = path.join(uploadTempDir, entry.name);
        const stat = await fsPromises.stat(fullPath).catch(() => null);
        if (stat && stat.mtimeMs < cutoff) {
          await fsPromises.unlink(fullPath).catch(() => {});
          deletedTempFiles += 1;
        }
      }
    } catch {
      // Directory may not exist yet; ignore safely
    }
  }

  return { deletedReports, deletedTempFiles };
}

/**
 * Starts a periodic background cleanup interval.
 * @param {{ uploadTempDir?: string, intervalMs?: number, maxTempAgeMs?: number }} [options]
 */
function startCleanupJob(options = {}) {
  const intervalMs = Number(options.intervalMs) || 10 * 60 * 1000;
  const timer = setInterval(() => {
    cleanupExpiredData(options).catch((err) => {
      console.warn('[clearbill-server] Cleanup job error:', err.message);
    });
  }, intervalMs);

  if (typeof timer.unref === 'function') {
    timer.unref();
  }
  return timer;
}

module.exports = {
  cleanupExpiredData,
  startCleanupJob,
};
