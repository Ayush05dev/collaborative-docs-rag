const { Pinecone } = require('@pinecone-database/pinecone');

let pc = null;
let index = null;

const INDEX_NAME = process.env.PINECONE_INDEX || 'opsync-index';

if (process.env.PINECONE_API_KEY) {
  try {
    pc = new Pinecone({
      apiKey: process.env.PINECONE_API_KEY
    });
    index = pc.Index(INDEX_NAME);
    console.log(`[PINECONE_SERVICE]: Pinecone initialized. Targets index: "${INDEX_NAME}"`);
  } catch (err) {
    console.error('[PINECONE_INIT_ERROR]:', err.message || err);
  }
} else {
  console.warn('[PINECONE_SERVICE]: PINECONE_API_KEY is missing. Pinecone indexing will fail.');
}

/**
 * Upserts a batch of vectors (text chunk embeddings) into the Pinecone index.
 * Each vector contains: id, values (embedding), and metadata.
 * @param {Array<{id: string, values: number[], metadata: object}>} vectors - Array of vector objects.
 */
async function upsertVectors(vectors) {
  if (!index) {
    throw new Error('Pinecone index is not initialized. Check configuration.');
  }
  try {
    // Pinecone SDK v2.x/v3.x expects options object: { records: Record[] }
    await index.upsert({ records: vectors });
    console.log(`[PINECONE_SERVICE]: Successfully upserted ${vectors.length} vectors.`);
  } catch (err) {
    console.error('[PINECONE_UPSERT_ERROR]:', err.message || err);
    throw err;
  }
}

/**
 * Queries the Pinecone index for top matching text chunks, strictly enforcing metadata authorization filters.
 * @param {number[]} queryVector - The embedding of the search query.
 * @param {string[]} allowedDocumentIds - List of document IDs the user has authorization to retrieve context from.
 * @param {number} topK - Max matching context chunks to return (default 5).
 * @returns {Promise<Array<object>>} - Matching context nodes with metadata.
 */
async function querySimilarity(queryVector, allowedDocumentIds, topK = 5) {
  if (!index) {
    throw new Error('Pinecone index is not initialized. Check configuration.');
  }
  try {
    // If user has no access to any documents, fail fast to prevent leakage
    if (!allowedDocumentIds || allowedDocumentIds.length === 0) {
      return [];
    }

    const queryResponse = await index.query({
      vector: queryVector,
      topK: parseInt(topK),
      filter: {
        documentId: { $in: allowedDocumentIds.map(id => id.toString()) }
      },
      includeMetadata: true
    });

    return queryResponse.matches || [];
  } catch (err) {
    console.error('[PINECONE_QUERY_ERROR]:', err.message || err);
    throw err;
  }
}

/**
 * Deletes all vector chunks associated with a specific document.
 * Typically used when re-indexing a document or deleting it completely.
 * @param {string} documentId - The target document ID.
 */
async function deleteVectorsByDocument(documentId) {
  if (!index) {
    throw new Error('Pinecone index is not initialized. Check configuration.');
  }
  try {
    await index.deleteMany({
      filter: { documentId: documentId.toString() }
    });
    console.log(`[PINECONE_SERVICE]: Cleared existing vectors for Document ID: ${documentId}`);
  } catch (err) {
    // Log warning and ignore to allow subsequent deterministic upserts to overwrite vectors safely
    console.warn(`[PINECONE_DELETE_WARNING]: Could not delete vectors for Document ${documentId} (may be empty). Proceeding to overwrite. Error: ${err.message || err}`);
  }
}

module.exports = {
  upsertVectors,
  querySimilarity,
  deleteVectorsByDocument
};
