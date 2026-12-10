const bcrypt = require('bcryptjs');

const BCRYPT_HASH_PATTERN = /^\$2[aby]\$\d{2}\$/;
const SALT_ROUNDS = 10;

async function hashPassword(plainPassword) {
  return bcrypt.hash(plainPassword, SALT_ROUNDS);
}

/**
 * Verifies a password against a stored bcrypt hash or legacy plaintext password.
 * When a legacy plaintext password matches, it is immediately replaced with a bcrypt hash.
 */
async function verifyAndUpgradePassword(accountDoc, plainPassword) {
  if (!accountDoc || typeof accountDoc.password !== 'string') {
    return false;
  }

  if (BCRYPT_HASH_PATTERN.test(accountDoc.password)) {
    return bcrypt.compare(plainPassword, accountDoc.password);
  }

  if (accountDoc.password !== plainPassword) {
    return false;
  }

  accountDoc.password = await hashPassword(plainPassword);
  await accountDoc.save();
  return true;
}

module.exports = {
  hashPassword,
  verifyAndUpgradePassword,
};
