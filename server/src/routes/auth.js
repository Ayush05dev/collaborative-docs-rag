const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../models/User');

const router = express.Router();

router.post('/signup', async (req, res) => {
  try {
    const { username, email, password } = req.body;
    const user = new User({ username, email, password });
    await user.save();
    
    // Link any pending invitations matching this email to the new user ID
    const Invitation = require('../models/Invitation');
    await Invitation.updateMany(
      { email: email.trim().toLowerCase() },
      { inviteeId: user._id }
    );

    const token = jwt.sign({ _id: user._id, username: user.username, email: user.email }, process.env.JWT_SECRET || 'secret');
    res.status(201).json({ token, user: { _id: user._id, username: user.username, email: user.email } });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    const user = await User.findOne({ username });
    if (!user) return res.status(400).json({ error: 'Invalid username or password.' });
    
    const isMatch = await user.comparePassword(password);
    if (!isMatch) return res.status(400).json({ error: 'Invalid username or password.' });
    
    const token = jwt.sign({ _id: user._id, username: user.username, email: user.email }, process.env.JWT_SECRET || 'secret');
    res.json({ token, user: { _id: user._id, username: user.username, email: user.email } });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

module.exports = router;
