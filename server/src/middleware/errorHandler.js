const multer = require('multer');
const { DISCLAIMER } = require('../services/audit.service');

/**
 * Central Express error handler.
 * Never logs raw patient identifiers or uploaded file contents.
 */
function errorHandler(err, _req, res, _next) {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'An unexpected error occurred.';

  if (err instanceof multer.MulterError) {
    statusCode = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    message =
      err.code === 'LIMIT_FILE_SIZE'
        ? 'Uploaded file exceeds the 50 MB size limit.'
        : `Upload error: ${err.message}`;
  }

  // Log only safe metadata (status + message), never request bodies or file contents
  if (statusCode >= 500) {
    console.error(`[clearbill-server] Error ${statusCode}: ${message}`);
  }

  // Expose clear messages for 4xx and controlled 502/503 upstream errors
  const exposeMessage = statusCode < 500 || statusCode === 502 || statusCode === 503;
  res.status(statusCode).json({
    error: exposeMessage ? message : 'Internal server error.',
    disclaimer: DISCLAIMER,
  });
}

module.exports = { errorHandler };
