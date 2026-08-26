const mongoose = require('mongoose');

const operationSchema = new mongoose.Schema({
  documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Document', required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  operation: {
    type: { type: String, enum: ['insert', 'delete'], required: true },
    position: { type: String, required: true }, // Fractional index string
    char: { type: String }
  },
}, { timestamps: true });

module.exports = mongoose.model('Operation', operationSchema);
