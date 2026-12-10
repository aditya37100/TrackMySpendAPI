const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const { JWT_SECRET, JWT_EXPIRES_IN } = require('../config/jwtConfig');
const authmiddleware = require('../middlewares/zodauth');
const tokenVerificationMiddleware = require('../middlewares/tokenauth');
const { authRateLimiter } = require('../middlewares/rateLimit');
const User = require('../database/users');
const { hashPassword, verifyAndUpgradePassword } = require('../utils/passwordAuth');

/**
 * @swagger
 * /user/signin:
 *   post:
 *     summary: Sign in as a user
 *     tags: [User]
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
 *         description: Login successful with token
 *       403:
 *         description: Invalid credentials
 */
// routes/auth.js

// SIGN IN
router.post('/signin', authRateLimiter, authmiddleware, async (req, res) => {
  try {
    const { email, password } = req.body;
    const normalizedEmail = email.trim().toLowerCase();
    const user =
      (await User.findOne({ email: normalizedEmail })) ||
      (await User.findOne({ email: email.trim() }));

    if (!user) {
      return res.status(403).json({ message: 'Invalid credentials' });
    }

    const passwordMatches = await verifyAndUpgradePassword(user, password);
    if (!passwordMatches) {
      return res.status(403).json({ message: 'Invalid credentials' });
    }

    const token = jwt.sign(
      { id: user._id, email: user.email, name: user.name, role: 'user' },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );

    return res.json({
      middlewareMessage: req.authMessage,
      token,
      user: { name: user.name, email: user.email },
      message: 'Sign-in successful',
    });
  } catch (err) {
    console.error('Sign-in error:', err);
    return res.status(500).json({ message: 'Internal server error' });
  }
});

// SIGN UP
router.post('/signup', authRateLimiter, authmiddleware, async (req, res) => {
  try {
    const { name, email, password } = req.body;
    const normalizedEmail = email.trim().toLowerCase();

    const existingUser =
      (await User.findOne({ email: normalizedEmail })) ||
      (await User.findOne({ email: email.trim() }));
    if (existingUser) {
      return res.status(409).json({ message: 'Email already taken' });
    }

    const hashedPassword = await hashPassword(password);
    const newUser = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      password: hashedPassword,
    });

    const token = jwt.sign(
      { id: newUser._id, email: newUser.email, name: newUser.name, role: 'user' },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );

    return res.status(201).json({
      middlewareMessage: req.authMessage,
      message: 'Sign-up successful',
      user: { name: newUser.name, email: newUser.email },
      token,
    });
  } catch (err) {
    console.error('Sign-up error:', err);
    return res.status(500).json({ message: 'Internal server error' });
  }
});

module.exports = router;

router.get("/aboutme" ,tokenVerificationMiddleware, function(req,res){
    res.send({
        message: `Welcome, ${req.user.name}!`,
        data: req.user
    })
    console.log("i have entered in aboutme page");
})





module.exports=router;

