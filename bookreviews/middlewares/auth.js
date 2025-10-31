const jwt = require('jsonwebtoken');

const parseApiKeys = (raw) => {
  const map = new Map(); // key -> { username, isAdmin }
  if (!raw) return map;
  raw.split(',').forEach(pair => {
    const p = pair.trim();
    if (!p) return;
    const idx = p.indexOf(':');
    if (idx === -1) return;
    const username = p.slice(0, idx).trim();
    const key = p.slice(idx + 1).trim();
    if (key) map.set(key, { username, isAdmin: username.toLowerCase() === 'admin' });
  });
  return map;
};

const apiKeysMap = parseApiKeys(process.env.API_KEYS);

module.exports = function requireAuth(req, res, next) {
  // First try Bearer JWT if present
  const authHeader = req.header('Authorization') || req.header('authorization') || '';
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    const secret = process.env.JWT_SECRET;
    if (!secret) {
      return res.status(401).json({ message: 'JWT secret not configured on server' });
    }
    try {
      const payload = jwt.verify(token, secret);
      const username = payload.username || payload.sub || '';
      if (!username) return res.status(401).json({ message: 'Token payload missing username' });
      const isAdmin = !!payload.isAdmin || username.toLowerCase() === 'admin';
      req.user = { username, isAdmin };
      return next();
    } catch (err) {
      return res.status(401).json({ message: 'Invalid or expired token' });
    }
  }

  // Fallback to x-api-key header
  const key = req.header('x-api-key') || '';
  if (!key) return res.status(401).json({ message: 'Missing x-api-key header or Authorization Bearer token' });
  const entry = apiKeysMap.get(key);
  if (!entry) return res.status(401).json({ message: 'Invalid API key' });
  req.user = { username: entry.username, isAdmin: !!entry.isAdmin };
  next();
};
