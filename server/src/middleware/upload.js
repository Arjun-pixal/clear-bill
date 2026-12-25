const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const multer = require('multer');

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.jpg', '.jpeg', '.png', '.webp']);
const MAX_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB

/**
 * Creates a Multer upload middleware enforcing MIME type, file extension, and 50MB limit.
 * @param {{ uploadTempDir?: string, maxUploadMb?: number }} [options]
 */
function createUploadMiddleware(options = {}) {
  const uploadTempDir = path.resolve(options.uploadTempDir || './uploads');
  const maxBytes = Math.min(
    (Number(options.maxUploadMb) || 50) * 1024 * 1024,
    MAX_UPLOAD_BYTES
  );

  fs.mkdirSync(uploadTempDir, { recursive: true });

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => {
      cb(null, uploadTempDir);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : '';
      cb(null, `${crypto.randomUUID()}${safeExt}`);
    },
  });

  const fileFilter = (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const mimeOk = ALLOWED_MIME_TYPES.has(file.mimetype);
    const extOk = ALLOWED_EXTENSIONS.has(ext);

    if (!mimeOk || !extOk) {
      const err = new Error(
        'Unsupported file type. Allowed formats: PDF, JPG, JPEG, PNG, WEBP.'
      );
      err.statusCode = 400;
      return cb(err);
    }

    return cb(null, true);
  };

  return multer({
    storage,
    fileFilter,
    limits: {
      fileSize: maxBytes,
      files: 1,
    },
  });
}

module.exports = {
  ALLOWED_MIME_TYPES,
  ALLOWED_EXTENSIONS,
  MAX_UPLOAD_BYTES,
  createUploadMiddleware,
};
