const mongoose = require('mongoose');

const assetSchema = new mongoose.Schema({
  url: { type: String, required: true },
  publicId: { type: String, required: true },
  fileType: { type: String, required: true },
  size: { type: Number, required: true }, // size in bytes
  documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', required: true },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

module.exports = mongoose.model('Asset', assetSchema);
