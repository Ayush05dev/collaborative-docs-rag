const { Worker } = require('bullmq');
const axios = require('axios');
const pdfParse = require('pdf-parse');
const crypto = require('crypto');
const Document = require('../models/Document');
const Asset = require('../models/Asset');
const { getEmbedding } = require('./gemini');
const { upsertVectors, deleteVectorsByDocument } = require('./pinecone');
const { connection } = require('./aiQueue');

/**
 * MD5 hash computation helper.
 */
function computeHash(text) {
  return crypto.createHash('md5').update(text).digest('hex');
}

/**
 * Traverses nested BlockNote JSON content blocks and extracts full text.
 */
function extractPlainText(contentJson) {
  try {
    const blocks = JSON.parse(contentJson);
    const extract = (items) => {
      let text = '';
      for (const item of items) {
        if (item.content && Array.isArray(item.content)) {
          text += item.content.map(c => c.text || '').join(' ') + ' ';
        }
        if (item.children && Array.isArray(item.children)) {
          text += extract(item.children);
        }
      }
      return text;
    };
    return extract(blocks).trim();
  } catch (e) {
    return '';
  }
}

/**
 * Text splitting helper for semantic chunking with word overlap.
 */
function chunkText(text, maxChunkWords = 300, overlapWords = 30) {
  if (!text) return [];
  const words = text.split(/\s+/).filter(w => w.length > 0);
  const chunks = [];
  let i = 0;
  
  while (i < words.length) {
    const chunkWords = words.slice(i, i + maxChunkWords);
    if (chunkWords.length > 0) { // Allow tiny documents to index successfully
      chunks.push(chunkWords.join(' '));
    }
    i += (maxChunkWords - overlapWords);
  }
  
  return chunks;
}

// 1. Initialize BullMQ indexing worker
let worker = null;

if (connection) {
  worker = new Worker('ai-indexing-queue', async (job) => {
    console.log(`[AI_WORKER]: Received job "${job.name}" (ID: ${job.id})`);
    
    try {
      if (job.name === 'index-document') {
        const { documentId } = job.data;
        const doc = await Document.findById(documentId);
        
        if (!doc) {
          console.warn(`[AI_WORKER]: Document ${documentId} not found. Skipping.`);
          return;
        }

        const text = doc.content ? extractPlainText(doc.content) : '';
        if (!text.trim()) {
          console.log(`[AI_WORKER]: Document ${documentId} has no text content. Skipping.`);
          return;
        }

        const currentHash = computeHash(text);
        if (doc.lastIndexedHash === currentHash) {
          console.log(`[AI_WORKER]: Document ${documentId} content hash has not changed. Skipping redundant index.`);
          return;
        }

        console.log(`[AI_WORKER]: Indexing Document "${doc.title}"...`);
        const chunks = chunkText(text, 250, 25);
        const vectors = [];

        for (let idx = 0; idx < chunks.length; idx++) {
          const chunkTextVal = chunks[idx];
          const embedding = await getEmbedding(chunkTextVal);
          vectors.push({
            id: `doc:${doc._id}:chunk:${idx}`,
            values: embedding,
            metadata: {
              documentId: doc._id.toString(),
              text: chunkTextVal,
              source: 'document',
              title: doc.title
            }
          });
        }

        if (vectors.length > 0) {
          // Clear any old document text chunks in Pinecone to prevent orphans
          await deleteVectorsByDocument(doc._id);
          // Upload fresh vectors
          await upsertVectors(vectors);
        }

        // Save last indexed state
        doc.lastIndexedHash = currentHash;
        await doc.save();
        console.log(`[AI_WORKER]: Finished indexing document ${doc._id}.`);
      } 
      
      else if (job.name === 'index-asset') {
        const { assetId } = job.data;
        const asset = await Asset.findById(assetId);

        if (!asset) {
          console.warn(`[AI_WORKER]: Asset ${assetId} not found. Skipping.`);
          return;
        }

        if (asset.fileType !== 'application/pdf' && asset.fileType !== 'pdf') {
          console.log(`[AI_WORKER]: Asset ${assetId} is filetype "${asset.fileType}". BullMQ only processes PDF files.`);
          return;
        }

        console.log(`[AI_WORKER]: Downloading PDF asset from URL: ${asset.url}`);
        const response = await axios.get(asset.url, { responseType: 'arraybuffer' });
        
        console.log(`[AI_WORKER]: Parsing PDF text for asset ${assetId}...`);
        const pdfData = await pdfParse(response.data);
        const text = pdfData.text || '';

        if (!text.trim()) {
          console.warn(`[AI_WORKER]: PDF text extraction returned empty for asset ${assetId}. Skipping.`);
          return;
        }

        const currentHash = computeHash(text);
        if (asset.contentHash === currentHash) {
          console.log(`[AI_WORKER]: PDF asset ${assetId} content hash unchanged. Skipping redundant index.`);
          return;
        }

        const chunks = chunkText(text, 300, 30);
        const vectors = [];

        console.log(`[AI_WORKER]: Generating embeddings for PDF asset ${assetId}...`);
        for (let idx = 0; idx < chunks.length; idx++) {
          const chunkTextVal = chunks[idx];
          const embedding = await getEmbedding(chunkTextVal);
          vectors.push({
            id: `asset:${asset._id}:chunk:${idx}`,
            values: embedding,
            metadata: {
              documentId: asset.documentId.toString(),
              assetId: asset._id.toString(),
              text: chunkTextVal,
              source: 'pdf',
              fileName: asset.publicId
            }
          });
        }

        if (vectors.length > 0) {
          // Upload new chunks
          await upsertVectors(vectors);
        }

        asset.contentHash = currentHash;
        await asset.save();
        console.log(`[AI_WORKER]: Finished indexing PDF asset ${assetId}.`);
      }
    } catch (err) {
      console.error(`[AI_WORKER_JOB_ERROR] on job ${job.id}:`, err.message || err);
      throw err; // Re-throw so BullMQ registers the failure and retries
    }
  }, { connection });

  worker.on('completed', (job) => {
    console.log(`[AI_WORKER]: Job ${job.id} completed successfully.`);
  });

  worker.on('failed', (job, err) => {
    console.error(`[AI_WORKER]: Job ${job?.id} failed with error:`, err.message || err);
  });
}

module.exports = worker;
