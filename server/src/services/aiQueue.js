const { Queue } = require('bullmq');
const url = require('url');

let connection = null;

if (process.env.REDIS_URL) {
  try {
    const parsed = url.parse(process.env.REDIS_URL);
    connection = {
      host: parsed.hostname,
      port: parsed.port ? parseInt(parsed.port) : 6379,
      username: parsed.auth ? parsed.auth.split(':')[0] : undefined,
      password: parsed.auth ? parsed.auth.split(':')[1] : undefined,
      tls: parsed.protocol === 'rediss:' ? { rejectUnauthorized: false } : undefined,
      maxRetriesPerRequest: null
    };
    console.log('[AI_QUEUE]: BullMQ Redis connection configured.');
  } catch (err) {
    console.error('[AI_QUEUE_INIT_ERROR]: Failed to parse REDIS_URL:', err.message || err);
  }
}

// Instantiate Queue only if Redis is configured
const aiQueue = connection ? new Queue('ai-indexing-queue', { connection }) : null;

/**
 * Queue a background job to index document content updates.
 */
async function queueDocumentIndexing(documentId) {
  if (!aiQueue) {
    console.log('[AI_QUEUE]: Redis is not running. Falling back to skipping background indexing.');
    return;
  }
  try {
    await aiQueue.add('index-document', { documentId }, { 
      removeOnComplete: true, 
      removeOnFail: true,
      attempts: 3,
      backoff: { type: 'exponential', delay: 1000 }
    });
    console.log(`[AI_QUEUE]: Queued document index job for ID: ${documentId}`);
  } catch (err) {
    console.error('Failed to queue document indexing job:', err);
  }
}

/**
 * Queue a background job to parse and index an uploaded PDF.
 */
async function queueAssetIndexing(assetId) {
  if (!aiQueue) {
    console.log('[AI_QUEUE]: Redis is not running. Falling back to skipping asset indexing.');
    return;
  }
  try {
    await aiQueue.add('index-asset', { assetId }, { 
      removeOnComplete: true, 
      removeOnFail: true,
      attempts: 3,
      backoff: { type: 'exponential', delay: 1000 }
    });
    console.log(`[AI_QUEUE]: Queued asset index job for ID: ${assetId}`);
  } catch (err) {
    console.error('Failed to queue asset indexing job:', err);
  }
}

module.exports = {
  queueDocumentIndexing,
  queueAssetIndexing,
  connection
};
