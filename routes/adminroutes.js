const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const { JWT_SECRET, JWT_EXPIRES_IN } = require('../config/jwtConfig');
const authmiddleware = require('../middlewares/zodauth');
const tokenVerificationMiddleware = require('../middlewares/tokenauth');
const adminAuthorizationMiddleware = require('../middlewares/adminauth');
const { authRateLimiter } = require('../middlewares/rateLimit');
const User = require('../database/users');
const Admin = require('../database/admin');
const { verifyAndUpgradePassword } = require('../utils/passwordAuth');

/**
 * @swagger
 * /admin/signin:
 *   post:
 *     summary: Admin login
 *     tags: [Admin]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - email
 *               - password
 *             properties:
 *               email:
 *                 type: string
 *               password:
 *                 type: string
 *     responses:
 *       200:
 *         description: Admin login successful
 *       403:
 *         description: Admin not found
 */

router.post('/signin', authRateLimiter, authmiddleware, async function (req, res) {
  try {
    const email = req.body.email.trim().toLowerCase();
    const password = req.body.password;

    const existingAdmin =
      (await Admin.findOne({ email })) ||
      (await Admin.findOne({ username: req.body.email.trim() }));

    if (!existingAdmin) {
      return res.status(403).send({
        message: 'admin not found!!',
      });
    }

    const passwordMatches = await verifyAndUpgradePassword(existingAdmin, password);
    if (!passwordMatches) {
      return res.status(403).send({
        message: 'admin not found!!',
      });
    }

    const role = existingAdmin.role || 'admin';
    const token = jwt.sign(
      {
        id: existingAdmin._id,
        email: existingAdmin.email || existingAdmin.username,
        role,
      },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );

    return res.send({
      middlewareMessage: req.authMessage,
      token,
      message: 'you got a token for your sign-in!!!',
    });
  } catch (err) {
    console.error('Admin sign-in error:', err);
    return res.status(500).send({ message: 'Internal server error' });
  }
});

router.get('/userlist', tokenVerificationMiddleware, adminAuthorizationMiddleware, async function (req, res) {
  try {
    const users = await User.find().select('-password');
    return res.send({ users });
  } catch (err) {
    console.error('Admin userlist error:', err);
    return res.status(500).send({ message: 'Internal server error' });
  }
});



module.exports= router;


