const express = require('express');
const multer = require('multer');
const auth = require('../middleware/auth');
const Document = require('../models/Document');
const Asset = require('../models/Asset');
const { uploadToCloudinary } = require('../services/cloudinary');
const { queueAssetIndexing } = require('../services/aiQueue');

const router = express.Router();

// Configure multer to store files in memory temporarily
const storage = multer.memoryStorage();
const upload = multer({
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit enforced by multer config
});

router.post('/upload', auth, upload.single('image'), async (req, res) => {
  try {
    const { documentId } = req.body;
    const file = req.file;

    if (!documentId) {
      return res.status(400).json({ error: 'documentId is required in request body.' });
    }

    if (!file) {
      return res.status(400).json({ error: 'No image file uploaded.' });
    }

    // 1. Enforce file size limit (10MB)
    if (file.size > 10 * 1024 * 1024) {
      return res.status(400).json({ error: 'File size exceeds the 10MB limit.' });
    }

    // 2. Enforce supported file MIME types (JPG, PNG, WEBP, PDF)
    const allowedMimeTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'application/pdf'];
    if (!allowedMimeTypes.includes(file.mimetype)) {
      return res.status(400).json({ error: 'Unsupported file format. Only JPG, PNG, WEBP, and PDF are allowed.' });
    }

    // 3. Verify target document permissions (User must be Owner or Editor)
    const doc = await Document.findById(documentId);
    if (!doc) {
      return res.status(404).json({ error: 'Document not found.' });
    }

    const isOwner = String(doc.owner) === String(req.user._id);
    const userRoleObj = doc.roles ? doc.roles.find(r => String(r.userId) === String(req.user._id)) : null;
    const role = isOwner ? 'owner' : (userRoleObj ? userRoleObj.role : null);

    if (role !== 'owner' && role !== 'editor') {
      return res.status(403).json({ error: 'Unauthorized: Only document owners and editors can upload images.' });
    }

    // 4. Upload file buffer stream to Cloudinary
    const uploadResult = await uploadToCloudinary(file.buffer);

    // 5. Store image asset metadata in MongoDB
    const asset = new Asset({
      url: uploadResult.secure_url,
      publicId: uploadResult.public_id,
      fileType: file.mimetype,
      size: file.size,
      documentId: doc._id,
      uploadedBy: req.user._id
    });
    await asset.save();
 
    // If it's a PDF, schedule background text extraction and semantic Pinecone indexing
    if (asset.fileType === 'application/pdf') {
      await queueAssetIndexing(asset._id);
    }

    // 6. Return the CDN asset URL back to the rich-text editor
    res.status(201).json({ url: asset.url });
  } catch (error) {
    console.error('[ASSET_UPLOAD_ERROR]:', error);
    res.status(500).json({ error: 'Failed to upload image or PDF. Please try again later.' });
  }
});

module.exports = router;
