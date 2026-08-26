const mongoose = require('mongoose');

const snapshotSchema = new mongoose.Schema({
  documentId: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'Document', 
    required: true,
    index: true
  },
  title: { 
    type: String, 
    required: true 
  },
  content: { 
    type: String, 
    required: true 
  },
  previewText: { 
    type: String, 
    default: '' 
  },
  createdBy: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'User' 
  },
  createdByName: {
    type: String,
    default: 'Unknown'
  },
  description: {
    type: String,
    default: ''
  },
  contentHash: {
    type: String,
    default: ''
  }
}, { timestamps: true });

snapshotSchema.index({ documentId: 1, createdAt: -1 });

snapshotSchema.statics.createSnapshot = async function(documentId, document, user) {
  const contentHash = await this.generateHash(document.content);
  
  const lastSnapshot = await this.findOne({ documentId }).sort({ createdAt: -1 });
  if (lastSnapshot && lastSnapshot.contentHash === contentHash) {
    return null;
  }

  const snapshot = new this({
    documentId,
    title: document.title,
    content: document.content,
    previewText: document.previewText || '',
    createdBy: user?._id,
    createdByName: user?.username || 'System',
    description: `Snapshot created on ${new Date().toLocaleString()}`,
    contentHash
  });

  await snapshot.save();
  return snapshot;
};

snapshotSchema.statics.generateHash = async function(content) {
  const crypto = require('crypto');
  return crypto.createHash('md5').update(content || '').digest('hex');
};

snapshotSchema.statics.getSnapshotStats = async function(documentId) {
  const count = await this.countDocuments({ documentId });
  const first = await this.findOne({ documentId }).sort({ createdAt: 1 });
  const latest = await this.findOne({ documentId }).sort({ createdAt: -1 });
  
  return {
    totalSnapshots: count,
    firstSnapshot: first?.createdAt || null,
    latestSnapshot: latest?.createdAt || null
  };
};

module.exports = mongoose.model('DocumentSnapshot', snapshotSchema);
