const { GoogleGenerativeAI } = require('@google/generative-ai');

let genAI = null;

if (process.env.GEMINI_API_KEY) {
  genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  console.log('[GEMINI_SERVICE]: Gemini API client initialized successfully.');
} else {
  console.warn('[GEMINI_SERVICE]: GEMINI_API_KEY is missing. AI functionality will fail.');
}

/**
 * Generates a vector embedding for the given text snippet.
 * Model used: text-embedding-004 (768 dimensions)
 * @param {string} text - The input string to embed.
 * @returns {Promise<number[]>} - The embedding vector values.
 */
async function getEmbedding(text) {
  if (!genAI) {
    throw new Error('Gemini API client not initialized. Set GEMINI_API_KEY.');
  }
  try {
    const model = genAI.getGenerativeModel({ model: 'gemini-embedding-001' });
    const result = await model.embedContent({
      content: { parts: [{ text }] },
      outputDimensionality: 768
    });
    if (!result || !result.embedding || !result.embedding.values) {
      throw new Error('Invalid embedding response from Gemini API.');
    }
    return result.embedding.values;
  } catch (err) {
    console.error('[GEMINI_EMBED_ERROR]:', err.message || err);
    throw err;
  }
}

/**
 * Generates an text generation answer using a context prompt.
 * Model used: gemini-1.5-flash
 * @param {string} prompt - Ready-made context-enriched prompt template.
 * @returns {Promise<string>} - The model generated text answer.
 */
async function generateAnswer(prompt) {
  if (!genAI) {
    throw new Error('Gemini API client not initialized. Set GEMINI_API_KEY.');
  }
  try {
    const model = genAI.getGenerativeModel({ model: 'gemini-3.5-flash-lite' });
    const result = await model.generateContent(prompt);
    if (!result || !result.response) {
      throw new Error('Invalid generation response from Gemini API.');
    }
    return result.response.text();
  } catch (err) {
    console.error('[GEMINI_GENERATE_ERROR]:', err.message || err);
    throw err;
  }
}

/**
 * Returns the raw GoogleGenerativeAI client instance for advanced usage (e.g. streaming).
 */
function getClient() {
  return genAI;
}

module.exports = {
  getEmbedding,
  generateAnswer,
  getClient
};
