const dotenv = require('dotenv');
dotenv.config();

const isProduction = process.env.NODE_ENV === 'production';
const envSecret = process.env.JWT_SECRET;

if (!envSecret) {
  if (isProduction) {
    throw new Error('FATAL: JWT_SECRET environment variable is required in production.');
  }
  console.warn('WARNING: JWT_SECRET is not set. Using development-only fallback secret.');
}

module.exports = {
  JWT_SECRET: envSecret || 'dev-only-jwt-secret-change-me',
  JWT_EXPIRES_IN: '1h',
};
