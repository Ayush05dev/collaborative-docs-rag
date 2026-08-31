const express = require('express');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { OAuth2Client } = require('google-auth-library');
const User = require('../models/User');
const RefreshToken = require('../models/RefreshToken');
const { sendVerificationEmail } = require('../services/email');

const router = express.Router();
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

// Token generation helpers
const generateAccessToken = (user) => {
  return jwt.sign(
    { _id: user._id, username: user.username, email: user.email },
    process.env.JWT_SECRET || 'secret',
    { expiresIn: '15m' }
  );
};

const generateRefreshToken = (user) => {
  return jwt.sign(
    { _id: user._id },
    process.env.JWT_REFRESH_SECRET || 'refresh_secret',
    { expiresIn: '7d' }
  );
};

const sendRefreshTokenCookie = (res, token) => {
  res.cookie('refreshToken', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
  });
};

// 1. SIGNUP route (Traditional Email/Password verification)
router.post('/signup', async (req, res) => {
  try {
    const { username, email, password } = req.body;
    const cleanEmail = email.trim().toLowerCase();
    
    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanEmail)) {
      return res.status(400).json({ error: 'Invalid email format' });
    }
    
    // Verify email uniqueness
    const existingUser = await User.findOne({ email: cleanEmail });
    if (existingUser) {
      return res.status(400).json({ error: 'Email already registered' });
    }

    const verificationToken = crypto.randomBytes(32).toString('hex');
    const verificationTokenExpires = Date.now() + 24 * 60 * 60 * 1000; // 24 hours

    const user = new User({
      username,
      email: cleanEmail,
      password,
      isVerified: false,
      verificationToken,
      verificationTokenExpires
    });

    await user.save();

    // Send verification email
    try {
      await sendVerificationEmail(cleanEmail, username, verificationToken);
    } catch (emailErr) {
      console.error('Failed to send verification email:', emailErr);
      return res.status(201).json({
        message: 'User registered, but failed to send verification email. Please contact support.',
        user: { username, email: cleanEmail }
      });
    }

    res.status(201).json({
      message: 'Registration successful! Please check your email to verify your account.'
    });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// 2. VERIFY EMAIL route
router.post('/verify', async (req, res) => {
  try {
    const { token } = req.body;
    if (!token) return res.status(400).json({ error: 'Token is required' });

    const user = await User.findOne({
      verificationToken: token,
      verificationTokenExpires: { $gt: Date.now() }
    });

    if (!user) {
      return res.status(400).json({ error: 'Invalid or expired verification token.' });
    }

    user.isVerified = true;
    user.verificationToken = undefined;
    user.verificationTokenExpires = undefined;
    await user.save();

    // Link any pending invitations matching this email to the new user ID
    const Invitation = require('../models/Invitation');
    await Invitation.updateMany(
      { email: user.email },
      { inviteeId: user._id }
    );

    // Auto-login upon verification: generate tokens
    const accessToken = generateAccessToken(user);
    const refreshToken = generateRefreshToken(user);

    // Save refresh token in DB
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);
    await new RefreshToken({ userId: user._id, token: refreshToken, expiresAt }).save();

    // Set cookie
    sendRefreshTokenCookie(res, refreshToken);

    res.json({
      token: accessToken,
      user: { _id: user._id, username: user.username, email: user.email }
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 3. LOGIN route
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email) return res.status(400).json({ error: 'Email is required.' });
    
    const user = await User.findOne({ email: email.trim().toLowerCase() });

    if (!user) return res.status(400).json({ error: 'Invalid email or password.' });
    
    const isMatch = await user.comparePassword(password);
    if (!isMatch) return res.status(400).json({ error: 'Invalid email or password.' });

    if (!user.isVerified) {
      return res.status(401).json({ error: 'Please verify your email address before logging in.' });
    }

    const accessToken = generateAccessToken(user);
    const refreshToken = generateRefreshToken(user);

    // Save refresh token in DB
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);
    await new RefreshToken({ userId: user._id, token: refreshToken, expiresAt }).save();

    // Set cookie
    sendRefreshTokenCookie(res, refreshToken);

    res.json({
      token: accessToken,
      user: { _id: user._id, username: user.username, email: user.email }
    });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// 4. GOOGLE OAUTH Sign-in/Sign-up
router.post('/google', async (req, res) => {
  try {
    const { credential } = req.body;
    if (!credential) return res.status(400).json({ error: 'Credential token is required' });

    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID
    });
    
    const payload = ticket.getPayload();
    const { sub: googleId, email, name } = payload;
    const cleanEmail = email.trim().toLowerCase();

    let user = await User.findOne({ $or: [{ googleId }, { email: cleanEmail }] });

    if (user) {
      // Link googleId if they signed up traditionally earlier
      if (!user.googleId) {
        user.googleId = googleId;
        user.isVerified = true;
        await user.save();
      }
    } else {
      // Create new Google OAuth verified account
      let username = name.replace(/\s+/g, '').toLowerCase();
      const existingUser = await User.findOne({ username });
      if (existingUser) {
        username += `_${Math.random().toString(36).substring(2, 6)}`;
      }

      user = new User({
        username,
        email: cleanEmail,
        googleId,
        isVerified: true
      });
      await user.save();
    }

    // Link any pending invitations matching this email to the new user ID
    const Invitation = require('../models/Invitation');
    await Invitation.updateMany(
      { email: cleanEmail },
      { inviteeId: user._id }
    );

    const accessToken = generateAccessToken(user);
    const refreshToken = generateRefreshToken(user);

    // Save refresh token in DB
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);
    await new RefreshToken({ userId: user._id, token: refreshToken, expiresAt }).save();

    // Set cookie
    sendRefreshTokenCookie(res, refreshToken);

    res.json({
      token: accessToken,
      user: { _id: user._id, username: user.username, email: user.email }
    });
  } catch (error) {
    console.error('Google Auth Error:', error);
    res.status(400).json({ error: 'Google OAuth verification failed' });
  }
});

// 5. REFRESH Token Route (Access Token Renewal & Rotation)
router.post('/refresh', async (req, res) => {
  try {
    const { refreshToken } = req.cookies;
    if (!refreshToken) return res.status(401).json({ error: 'Refresh token not found' });

    // Verify JWT refresh token
    let decoded;
    try {
      decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET || 'refresh_secret');
    } catch (err) {
      return res.status(403).json({ error: 'Invalid or expired refresh token' });
    }

    // Find refresh token in DB
    const dbToken = await RefreshToken.findOne({ token: refreshToken });
    if (!dbToken) {
      // Token reuse / theft detected: revoke all tokens for security
      await RefreshToken.deleteMany({ userId: decoded._id });
      res.clearCookie('refreshToken');
      return res.status(403).json({ error: 'Invalid refresh token. Access revoked.' });
    }

    const user = await User.findById(decoded._id);
    if (!user) return res.status(401).json({ error: 'User not found' });

    // Rotate tokens
    await dbToken.deleteOne();

    const newAccessToken = generateAccessToken(user);
    const newRefreshToken = generateRefreshToken(user);

    // Save new refresh token in DB
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);
    await new RefreshToken({ userId: user._id, token: newRefreshToken, expiresAt }).save();

    // Set cookie
    sendRefreshTokenCookie(res, newRefreshToken);

    res.json({ token: newAccessToken });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 6. LOGOUT Route
router.post('/logout', async (req, res) => {
  try {
    const { refreshToken } = req.cookies;
    if (refreshToken) {
      await RefreshToken.deleteOne({ token: refreshToken });
    }
    res.clearCookie('refreshToken');
    res.json({ message: 'Logged out successfully' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 7. Update User Profile Name
const authMiddleware = require('../middleware/auth');
router.patch('/profile', authMiddleware, async (req, res) => {
  try {
    const { username } = req.body;
    if (!username || !username.trim()) {
      return res.status(400).json({ error: 'Name is required' });
    }

    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    user.username = username.trim();
    await user.save();

    // Re-generate and sign tokens containing the updated username
    const accessToken = generateAccessToken(user);
    const refreshToken = generateRefreshToken(user);

    // Save refresh token in DB
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);
    await new RefreshToken({ userId: user._id, token: refreshToken, expiresAt }).save();

    // Set cookie
    sendRefreshTokenCookie(res, refreshToken);

    res.json({
      token: accessToken,
      user: {
        _id: user._id,
        username: user.username,
        email: user.email
      }
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
