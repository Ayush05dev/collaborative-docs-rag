const express = require('express');
const Document = require('../models/Document');
const Operation = require('../models/Operation');
const auth = require('../middleware/auth');
const { invalidateUserSearchCache } = require('./search');
const { queueDocumentIndexing } = require('../services/aiQueue');

const router = express.Router();

async function handleSearchCacheInvalidation(doc) {
  if (!doc) return;
  try {
    // Invalidate search cache for owner
    await invalidateUserSearchCache(doc.owner);
    // Invalidate search cache for all collaborators
    if (doc.collaborators && doc.collaborators.length > 0) {
      for (const collabId of doc.collaborators) {
        await invalidateUserSearchCache(collabId);
      }
    }
  } catch (err) {
    console.warn('[CACHE_INVALIDATION_WARNING]: Failed to clear search cache (possibly Redis transient drop). Error:', err.message || err);
  }
}

router.get('/', auth, async (req, res) => {
  try {
    const { page = 1, limit = 20 } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    const docs = await Document.find({ 
      $or: [{ owner: req.user._id }, { collaborators: req.user._id }] 
    })
    .select('-content') // Project out heavy editor content for lists
    .sort({ updatedAt: -1 })
    .skip(skip)
    .limit(parseInt(limit));
    
    res.json(docs);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/', auth, async (req, res) => {
  try {
    const { title } = req.body;
    const doc = new Document({ title, owner: req.user._id });
    await doc.save();
    await handleSearchCacheInvalidation(doc);
    res.status(201).json(doc);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id', auth, async (req, res) => {
  try {
    const doc = await Document.findById(req.params.id).populate('collaborators', 'username email');
    if (!doc) return res.status(404).json({ error: 'Document not found' });
    
    // Strict RBAC: Check if current user is owner or collaborator
    const isOwner = String(doc.owner) === String(req.user._id);
    const isCollaborator = doc.collaborators.some(c => String(c._id) === String(req.user._id));
    
    if (!isOwner && !isCollaborator) {
      return res.status(403).json({ error: 'Unauthorized: You do not have access to this document.' });
    }
    
    // Automatically queue document indexing in background on open to keep Pinecone sync robust
    await queueDocumentIndexing(doc._id);
    
    res.json({ doc });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.put('/:id/content', auth, async (req, res) => {
  try {
    const { content } = req.body;

    const doc = await Document.findById(req.params.id);
    if (!doc) return res.status(404).json({ error: 'Document not found' });

    // Strict RBAC: Check if current user has editor or owner permission
    const isOwner = String(doc.owner) === String(req.user._id);
    const userRoleObj = doc.roles ? doc.roles.find(r => String(r.userId) === String(req.user._id)) : null;
    const role = isOwner ? 'owner' : (userRoleObj ? userRoleObj.role : null);

    if (role !== 'owner' && role !== 'editor') {
      return res.status(403).json({ error: 'Unauthorized: You only have view permissions for this document.' });
    }
    
    // Extract a plain text preview from the JSON blocks
    let previewText = '';
    try {
        const blocks = JSON.parse(content);
        previewText = blocks
            .map(block => {
                if (block.content && Array.isArray(block.content)) {
                    return block.content.map(c => c.text || '').join(' ');
                }
                return '';
            })
            .filter(text => text.length > 0)
            .join(' ')
            .substring(0, 200); // Store first 200 chars
    } catch (e) {
        console.error('Failed to parse preview content');
    }

    doc.content = content;
    doc.previewText = previewText;
    await doc.save();
    await handleSearchCacheInvalidation(doc);
    await queueDocumentIndexing(doc._id);
    
    res.json(doc);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.put('/:id', auth, async (req, res) => {
  try {
    const { title } = req.body;
    const doc = await Document.findOneAndUpdate(
      { _id: req.params.id, owner: req.user._id },
      { title },
      { new: true }
    );
    if (!doc) return res.status(404).json({ error: 'Document not found or unauthorized' });
    
    await handleSearchCacheInvalidation(doc);

    const io = req.app.get('io');
    if (io) {
        io.to(req.params.id).emit('title_updated', { title });
    }

    res.json(doc);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.delete('/:id/collaborators/:userId', auth, async (req, res) => {
  try {
    const doc = await Document.findOneAndUpdate(
      { _id: req.params.id, owner: req.user._id },
      { 
          $pull: { collaborators: req.params.userId, roles: { userId: req.params.userId } } 
      },
      { new: true }
    ).populate('collaborators', 'username email');
    
    if (!doc) return res.status(404).json({ error: 'Document not found or unauthorized' });
    
    const io = req.app.get('io');
    if (io) {
        io.to(req.params.id).emit('collaborator_removed', { userId: req.params.userId });
    }

    res.json(doc);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.patch('/:id/collaborators/:userId', auth, async (req, res) => {
  try {
    const { role } = req.body;
    let doc = await Document.findOne({ _id: req.params.id, owner: req.user._id });
    if (!doc) return res.status(404).json({ error: 'Document not found or unauthorized' });

    if (!doc.roles) doc.roles = [];
    const roleIndex = doc.roles.findIndex(r => String(r.userId) === String(req.params.userId));
    
    if (roleIndex > -1) {
        doc.roles[roleIndex].role = role;
    } else {
        doc.roles.push({ userId: req.params.userId, role });
    }

    await doc.save();
    await doc.populate('collaborators', 'username email');

    const io = req.app.get('io');
    if (io) {
        io.to(req.params.id).emit('role_updated', { userId: req.params.userId, role });
    }

    res.json(doc);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id/invitations', auth, async (req, res) => {
  try {
    const invitations = await require('../models/Invitation').find({ documentId: req.params.id })
      .populate('inviteeId', 'username email');
    res.json(invitations);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id/messages', auth, async (req, res) => {
  try {
    const Message = require('../models/Message');
    const messages = await Message.find({ documentId: req.params.id })
      .sort({ createdAt: 1 })
      .limit(100);
    res.json(messages);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.delete('/:id/invitations/:inviteId', auth, async (req, res) => {
  try {
    const invite = await require('../models/Invitation').findOneAndDelete({
        _id: req.params.inviteId,
        inviterId: req.user._id
    });
    if (!invite) return res.status(404).json({ error: 'Invitation not found or unauthorized' });
    res.json({ message: 'Invitation cancelled' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.delete('/:id', auth, async (req, res) => {
  try {
    const doc = await Document.findOneAndDelete({ _id: req.params.id, owner: req.user._id });
    if (!doc) return res.status(404).json({ error: 'Document not found or unauthorized' });
    
    await handleSearchCacheInvalidation(doc);

    await require('../models/Operation').deleteMany({ documentId: req.params.id });
    await require('../models/Message').deleteMany({ documentId: req.params.id });
    await require('../models/DocumentSnapshot').deleteMany({ documentId: req.params.id });
    await require('../models/Comment').deleteMany({ documentId: req.params.id });
    await require('../models/AIChatSession').deleteMany({ documentId: req.params.id });
    res.json({ message: 'Document deleted' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
