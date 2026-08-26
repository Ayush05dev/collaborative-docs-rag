const mongoose = require('mongoose');

const assetSchema = new mongoose.Schema({
  url: { type: String, required: true },
  publicId: { type: String, required: true },
  fileType: { type: String, required: true },
  size: { type: Number, required: true }, // size in bytes
  documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', required: false },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  contentHash: { type: String } // Prevents redundant embedding generation
}, { timestamps: true });

module.exports = mongoose.model('Asset', assetSchema);
