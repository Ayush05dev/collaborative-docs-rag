const express = require('express');
const DocumentSnapshot = require('../models/DocumentSnapshot');
const Document = require('../models/Document');
const auth = require('../middleware/auth');

const router = express.Router();

router.get('/:id/snapshots', auth, async (req, res) => {
  try {
    const { id } = req.params;
    const { page = 1, limit = 20 } = req.query;
    
    const doc = await Document.findOne({
      _id: id,
      $or: [{ owner: req.user._id }, { collaborators: req.user._id }]
    });
    
    if (!doc) {
      return res.status(404).json({ error: 'Document not found or unauthorized' });
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    
    const [snapshots, total, stats] = await Promise.all([
      DocumentSnapshot.find({ documentId: id })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parseInt(limit))
        .select('-content -contentHash'),
      DocumentSnapshot.countDocuments({ documentId: id }),
      DocumentSnapshot.getSnapshotStats(id)
    ]);

    res.json({
      snapshots,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / parseInt(limit))
      },
      stats
    });
  } catch (error) {
    console.error('Error fetching snapshots:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id/snapshots/:snapshotId', auth, async (req, res) => {
  try {
    const { id, snapshotId } = req.params;
    
    const doc = await Document.findOne({
      _id: id,
      $or: [{ owner: req.user._id }, { collaborators: req.user._id }]
    });
    
    if (!doc) {
      return res.status(404).json({ error: 'Document not found or unauthorized' });
    }

    const snapshot = await DocumentSnapshot.findOne({ _id: snapshotId, documentId: id });
    if (!snapshot) {
      return res.status(404).json({ error: 'Snapshot not found' });
    }

    res.json(snapshot);
  } catch (error) {
    console.error('Error fetching snapshot:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/:id/snapshots', auth, async (req, res) => {
  try {
    const { id } = req.params;
    const { description } = req.body;
    
    const doc = await Document.findOne({
      _id: id,
      $or: [{ owner: req.user._id }, { collaborators: req.user._id }]
    });
    
    if (!doc) {
      return res.status(404).json({ error: 'Document not found or unauthorized' });
    }

    const snapshot = await DocumentSnapshot.createSnapshot(id, doc, req.user);
    
    if (!snapshot) {
      return res.status(200).json({ 
        message: 'No changes since last snapshot',
        skipped: true 
      });
    }

    if (description) {
      snapshot.description = description;
      await snapshot.save();
    }

    res.status(201).json(snapshot);
  } catch (error) {
    console.error('Error creating snapshot:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/:id/snapshots/:snapshotId/restore', auth, async (req, res) => {
  try {
    const { id, snapshotId } = req.params;
    const { createBackup = true } = req.body;
    
    const doc = await Document.findOne({
      _id: id,
      owner: req.user._id
    });
    
    if (!doc) {
      return res.status(404).json({ error: 'Document not found or you must be the owner to restore' });
    }

    const snapshot = await DocumentSnapshot.findOne({ _id: snapshotId, documentId: id });
    if (!snapshot) {
      return res.status(404).json({ error: 'Snapshot not found' });
    }

    if (createBackup) {
      await DocumentSnapshot.createSnapshot(id, doc, req.user);
    }

    const previousContent = doc.content;
    doc.content = snapshot.content;
    doc.previewText = snapshot.previewText;
    await doc.save();

    const io = req.app.get('io');
    if (io) {
      io.to(id).emit('content_restored', {
        content: snapshot.content,
        previousContent,
        restoredFrom: snapshotId,
        restoredBy: req.user.username,
        timestamp: new Date().toISOString()
      });
    }

    res.json({ 
      message: 'Document restored successfully',
      document: doc
    });
  } catch (error) {
    console.error('Error restoring snapshot:', error);
    res.status(500).json({ error: error.message });
  }
});

router.delete('/:id/snapshots/:snapshotId', auth, async (req, res) => {
  try {
    const { id, snapshotId } = req.params;
    
    const doc = await Document.findOne({
      _id: id,
      owner: req.user._id
    });
    
    if (!doc) {
      return res.status(404).json({ error: 'Document not found or you must be the owner to delete snapshots' });
    }

    const snapshot = await DocumentSnapshot.findOneAndDelete({ _id: snapshotId, documentId: id });
    if (!snapshot) {
      return res.status(404).json({ error: 'Snapshot not found' });
    }

    res.json({ message: 'Snapshot deleted successfully' });
  } catch (error) {
    console.error('Error deleting snapshot:', error);
    res.status(500).json({ error: error.message });
  }
});

router.delete('/:id/snapshots', auth, async (req, res) => {
  try {
    const { id } = req.params;
    const { keepLatest = true, keepCount = 5 } = req.query;
    
    const doc = await Document.findOne({
      _id: id,
      owner: req.user._id
    });
    
    if (!doc) {
      return res.status(404).json({ error: 'Document not found or you must be the owner to manage snapshots' });
    }

    let deleteQuery = { documentId: id };
    
    if (keepLatest === 'true' || keepLatest === true) {
      const snapshotsToKeep = await DocumentSnapshot.find({ documentId: id })
        .sort({ createdAt: -1 })
        .limit(parseInt(keepCount) || 5)
        .select('_id');
      
      const idsToKeep = snapshotsToKeep.map(s => s._id);
      deleteQuery._id = { $nin: idsToKeep };
    }

    const result = await DocumentSnapshot.deleteMany(deleteQuery);

    res.json({ 
      message: 'Snapshots cleaned up successfully',
      deletedCount: result.deletedCount
    });
  } catch (error) {
    console.error('Error cleaning up snapshots:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id/snapshots/stats', auth, async (req, res) => {
  try {
    const { id } = req.params;
    
    const doc = await Document.findOne({
      _id: id,
      $or: [{ owner: req.user._id }, { collaborators: req.user._id }]
    });
    
    if (!doc) {
      return res.status(404).json({ error: 'Document not found or unauthorized' });
    }

    const stats = await DocumentSnapshot.getSnapshotStats(id);

    res.json(stats);
  } catch (error) {
    console.error('Error fetching snapshot stats:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id/snapshots/:snapshotId/preview', auth, async (req, res) => {
  try {
    const { id, snapshotId } = req.params;
    
    const doc = await Document.findOne({
      _id: id,
      $or: [{ owner: req.user._id }, { collaborators: req.user._id }]
    });
    
    if (!doc) {
      return res.status(404).json({ error: 'Document not found or unauthorized' });
    }

    const snapshot = await DocumentSnapshot.findOne({ _id: snapshotId, documentId: id });
    if (!snapshot) {
      return res.status(404).json({ error: 'Snapshot not found' });
    }

    let preview = '';
    try {
      const blocks = JSON.parse(snapshot.content);
      preview = blocks
        .slice(0, 10)
        .map(block => {
          if (block.content && Array.isArray(block.content)) {
            return block.content.map(c => c.text || '').join('');
          }
          return '';
        })
        .filter(text => text.length > 0)
        .join('\n');
      
      if (preview.length > 500) {
        preview = preview.substring(0, 500) + '...';
      }
    } catch (e) {
      preview = snapshot.previewText || '';
    }

    res.json({ preview });
  } catch (error) {
    console.error('Error fetching snapshot preview:', error);
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
