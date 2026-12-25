const { DISCLAIMER } = require('../services/audit.service');

/**
 * Creates a simple in-memory rate limiter middleware.
 * @param {{ windowMs?: number, maxRequests?: number }} [options]
 */
function createRateLimiter(options = {}) {
  const windowMs = Number(options.windowMs) || 60 * 1000;
  const maxRequests = Number(options.maxRequests) || 30;
  const hits = new Map();

  return function rateLimitMiddleware(req, res, next) {
    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    const now = Date.now();
    const entry = hits.get(key);

    if (!entry || now > entry.resetAt) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    entry.count += 1;
    if (entry.count > maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.set('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: 'Too many requests. Please try again shortly.',
        retryAfterSeconds: retryAfterSec,
        disclaimer: DISCLAIMER,
      });
    }

    return next();
  };
}

module.exports = { createRateLimiter };
