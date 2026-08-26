const mongoose = require('mongoose');

const replySchema = new mongoose.Schema({
  authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  username: { type: String, required: true },
  text: { type: String, required: true }
}, { timestamps: true });

const commentSchema = new mongoose.Schema({
  documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', required: true },
  authorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  username: { type: String, required: true },
  blockId: { type: String }, // Maps to specific editor block (useful for BlockNote integration)
  selectedText: { type: String }, // Highlighted snippet text
  content: { type: String, required: true }, // Root comment content
  resolved: { type: Boolean, default: false },
  resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  replies: [replySchema]
}, { timestamps: true });

module.exports = mongoose.model('Comment', commentSchema);
