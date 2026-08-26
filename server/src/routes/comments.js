const express = require('express');
const auth = require('../middleware/auth');
const Document = require('../models/Document');
const Comment = require('../models/Comment');

const router = express.Router();

/**
 * Helper function to check if the user has access to the document.
 * Returns the document and role, or throws an error.
 */
async function checkDocumentAccess(documentId, userId) {
  const doc = await Document.findById(documentId);
  if (!doc) {
    const error = new Error('Document not found');
    error.status = 404;
    throw error;
  }

  const isOwner = String(doc.owner) === String(userId);
  const userRoleObj = doc.roles ? doc.roles.find(r => String(r.userId) === String(userId)) : null;
  const role = isOwner ? 'owner' : (userRoleObj ? userRoleObj.role : null);

  if (!role) {
    const error = new Error('Unauthorized access');
    error.status = 403;
    throw error;
  }

  return { doc, role };
}

// 1. Get paginated comments for a document
router.get('/:documentId', auth, async (req, res) => {
  try {
    const { documentId } = req.params;
    const { page = 1, limit = 20 } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    // Enforce view permission check
    await checkDocumentAccess(documentId, req.user._id);

    const comments = await Comment.find({ documentId })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit))
      .populate('authorId', 'username email')
      .populate('replies.authorId', 'username email');

    res.json(comments);
  } catch (error) {
    console.error('[GET_COMMENTS_ERROR]:', error);
    res.status(error.status || 500).json({ error: error.message });
  }
});

// 2. Create a new comment thread
router.post('/', auth, async (req, res) => {
  try {
    const { documentId, blockId, selectedText, content } = req.body;

    if (!documentId || !content) {
      return res.status(400).json({ error: 'documentId and content are required.' });
    }

    // Verify commenting permissions (Owner & Editor only)
    const { role } = await checkDocumentAccess(documentId, req.user._id);
    if (role !== 'owner' && role !== 'editor') {
      return res.status(403).json({ error: 'Unauthorized: Viewers cannot create comments.' });
    }

    const comment = new Comment({
      documentId,
      authorId: req.user._id,
      username: req.user.username,
      blockId,
      selectedText,
      content
    });

    await comment.save();
    res.status(201).json(comment);
  } catch (error) {
    console.error('[POST_COMMENT_ERROR]:', error);
    res.status(error.status || 500).json({ error: error.message });
  }
});

// 3. Reply to a comment thread
router.post('/:commentId/reply', auth, async (req, res) => {
  try {
    const { commentId } = req.params;
    const { text } = req.body;

    if (!text) {
      return res.status(400).json({ error: 'Reply text is required.' });
    }

    const comment = await Comment.findById(commentId);
    if (!comment) {
      return res.status(404).json({ error: 'Comment thread not found.' });
    }

    // Verify commenting permissions on the document
    const { role } = await checkDocumentAccess(comment.documentId, req.user._id);
    if (role !== 'owner' && role !== 'editor') {
      return res.status(403).json({ error: 'Unauthorized: Viewers cannot reply to comments.' });
    }

    comment.replies.push({
      authorId: req.user._id,
      username: req.user.username,
      text
    });

    await comment.save();
    res.status(201).json(comment);
  } catch (error) {
    console.error('[REPLY_COMMENT_ERROR]:', error);
    res.status(error.status || 500).json({ error: error.message });
  }
});

// 4. Resolve / Unresolve a comment thread
router.patch('/:commentId/resolve', auth, async (req, res) => {
  try {
    const { commentId } = req.params;
    const { resolved } = req.body;

    if (resolved === undefined) {
      return res.status(400).json({ error: 'resolved field (boolean) is required.' });
    }

    const comment = await Comment.findById(commentId);
    if (!comment) {
      return res.status(404).json({ error: 'Comment thread not found.' });
    }

    // Verify resolve permissions
    const { role } = await checkDocumentAccess(comment.documentId, req.user._id);
    if (role !== 'owner' && role !== 'editor') {
      return res.status(403).json({ error: 'Unauthorized: Viewers cannot resolve comments.' });
    }

    comment.resolved = !!resolved;
    comment.resolvedBy = resolved ? req.user._id : null;
    await comment.save();

    res.json(comment);
  } catch (error) {
    console.error('[RESOLVE_COMMENT_ERROR]:', error);
    res.status(error.status || 500).json({ error: error.message });
  }
});

// 5. Delete own comment thread (or document owner can delete any)
router.delete('/:commentId', auth, async (req, res) => {
  try {
    const { commentId } = req.params;

    const comment = await Comment.findById(commentId);
    if (!comment) {
      return res.status(404).json({ error: 'Comment thread not found.' });
    }

    const { doc } = await checkDocumentAccess(comment.documentId, req.user._id);

    const isAuthor = String(comment.authorId) === String(req.user._id);
    const isDocOwner = String(doc.owner) === String(req.user._id);

    if (!isAuthor && !isDocOwner) {
      return res.status(403).json({ error: 'Unauthorized: Only the comment author or document owner can delete comments.' });
    }

    await Comment.findByIdAndDelete(commentId);
    res.json({ message: 'Comment thread deleted successfully.' });
  } catch (error) {
    console.error('[DELETE_COMMENT_ERROR]:', error);
    res.status(error.status || 500).json({ error: error.message });
  }
});

module.exports = router;
