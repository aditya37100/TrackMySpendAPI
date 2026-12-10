const TTL_MS = 60 * 1000;
const cache = new Map();

function pruneExpired() {
  const now = Date.now();
  for (const [k, entry] of cache.entries()) {
    if (now - entry.createdAt > TTL_MS) {
      cache.delete(k);
    }
  }
}

/**
 * Deduplicates retried POST requests carrying the same Idempotency-Key header.
 */
function idempotencyMiddleware(req, res, next) {
  const key = req.headers['idempotency-key'];
  if (!key) return next();

  pruneExpired();
  const cacheKey = `${req.user?._id || 'anon'}:${req.originalUrl}:${key}`;
  const existing = cache.get(cacheKey);

  if (existing) {
    if (existing.pending) {
      return res.status(409).json({ message: 'Duplicate request already in progress' });
    }
    return res.status(existing.status).json(existing.body);
  }

  cache.set(cacheKey, { pending: true, createdAt: Date.now() });

  const originalSend = res.send.bind(res);
  res.send = (body) => {
    if (res.statusCode >= 200 && res.statusCode < 400) {
      let parsed = body;
      if (typeof body === 'string') {
        try { parsed = JSON.parse(body); } catch { /* keep string */ }
      }
      cache.set(cacheKey, { pending: false, status: res.statusCode, body: parsed, createdAt: Date.now() });
    } else {
      cache.delete(cacheKey);
    }
    return originalSend(body);
  };

  return next();
}

module.exports = idempotencyMiddleware;
