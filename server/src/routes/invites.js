const express = require('express');
const Invitation = require('../models/Invitation');
const User = require('../models/User');
const Document = require('../models/Document');
const auth = require('../middleware/auth');

const router = express.Router();

router.get('/', auth, async (req, res) => {
  try {
    const invites = await Invitation.find({ inviteeId: req.user._id, status: 'pending' })
      .populate('inviterId', 'username')
      .populate('documentId', 'title');
    res.json(invites);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/invite', auth, async (req, res) => {
  try {
    const { documentId, email, role } = req.body;
    const cleanEmail = String(email).trim().toLowerCase();
    
    // Verify target document permissions (User must be Owner)
    const doc = await Document.findById(documentId);
    if (!doc || doc.owner.toString() !== req.user._id) {
      return res.status(403).json({ error: 'Unauthorized to invite others to this document' });
    }

    console.log(`[INVITE] Searching for user with email: "${cleanEmail}"`);
    const invitee = await User.findOne({ email: cleanEmail });

    // Check for existing pending invitation for this email
    const existingInvite = await Invitation.findOne({ 
      documentId, 
      email: cleanEmail, 
      status: 'pending' 
    });
    if (existingInvite) {
      return res.status(400).json({ error: 'Invitation already sent to this email address' });
    }
    
    let invite;
    if (!invitee) {
        console.log(`[INVITE] User with email "${cleanEmail}" not found. Saving unregistered pending invite.`);
        invite = new Invitation({ 
          documentId, 
          inviterId: req.user._id, 
          email: cleanEmail, 
          role: role || 'editor' 
        });
        await invite.save();
        
        // Return 201 with success note warning the client they aren't registered yet
        return res.status(201).json({
          ...invite.toJSON(),
          message: `Invitation registered! "${cleanEmail}" is not signed up on MindMesh yet, but they will receive document access as soon as they register.`
        });
    }
    
    if (invitee._id.toString() === req.user._id) {
      return res.status(400).json({ error: 'Cannot invite yourself' });
    }

    invite = new Invitation({ 
      documentId, 
      inviterId: req.user._id, 
      inviteeId: invitee._id, 
      email: cleanEmail, 
      role: role || 'editor' 
    });
    await invite.save();

    // Real-time notify via Socket.io
    const io = req.app.get('io');
    if (io) {
        io.to(`user:${invitee._id}`).emit('new_invitation', { documentId });
    }

    res.status(201).json(invite);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/:id/respond', auth, async (req, res) => {
  try {
    const { status } = req.body; // 'accepted' or 'rejected'
    const invite = await Invitation.findOne({ _id: req.params.id, inviteeId: req.user._id });
    if (!invite) return res.status(404).json({ error: 'Invitation not found' });

    invite.status = status;
    await invite.save();

    if (status === 'accepted') {
      await Document.findByIdAndUpdate(invite.documentId, { 
          $addToSet: { 
              collaborators: req.user._id,
              roles: { userId: req.user._id, role: invite.role }
          } 
      });
    }

    // Real-time notify the document room so the owner's UI updates
    const io = req.app.get('io');
    if (io) {
        io.to(invite.documentId.toString()).emit('invitation_responded', { 
            inviteId: invite._id, 
            status,
            inviteeId: req.user._id 
        });
    }

    res.json(invite);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
