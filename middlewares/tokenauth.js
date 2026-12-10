// middleware/auth.js
const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../config/jwtConfig');

function tokenVerificationMiddleware(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    return res.status(401).json({ message: 'Authorization header missing!' });
  }

  // Expect header of form "Bearer <token>"
  const parts = authHeader.split(' ');
  if (parts.length !== 2 || parts[0] !== 'Bearer') {
    return res.status(401).json({ message: 'Malformed Authorization header!' });
  }
  const token = parts[1];

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    if (!payload || !payload.id) {
      return res.status(401).json({ message: 'Invalid token payload!' });
    }
    req.user = {
      _id: payload.id,
      email: payload.email,
      name: payload.name,
      role: payload.role || 'user',
    };
    return next();
  } catch (err) {
    return res.status(401).json({ message: 'Invalid or expired token!' });
  }
}

module.exports = tokenVerificationMiddleware;
