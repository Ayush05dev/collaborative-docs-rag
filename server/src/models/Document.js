const mongoose = require('mongoose');

const documentSchema = new mongoose.Schema({
  title: { type: String, default: 'Untitled Document' },
  content: { type: String, default: '' }, // Compiled content
  previewText: { type: String, default: '' }, // Plain text for dashboard preview
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  collaborators: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  roles: [{
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    role: { type: String, enum: ['viewer', 'editor'], default: 'editor' }
  }],
  operationCount: { type: Number, default: 0 },
  lastIndexedHash: { type: String } // Track last semantic chunking hash to avoid redundant jobs
}, { timestamps: true });

// Define text indexes for keyword search matching
documentSchema.index({ title: 'text', previewText: 'text' });

module.exports = mongoose.model('Document', documentSchema);
