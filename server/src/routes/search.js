const express = require('express');
const auth = require('../middleware/auth');
const Document = require('../models/Document');
const redisClient = require('../services/redis');

const router = express.Router();

/**
 * Utility function to clear all search cache keys for a specific user.
 * @param {string} userId - ID of the user whose cache should be invalidated.
 */
async function invalidateUserSearchCache(userId) {
  if (!redisClient) return;
  try {
    const pattern = `search:user:${userId}:*`;
    const keys = await redisClient.keys(pattern);
    if (keys.length > 0) {
      await redisClient.del(keys);
      console.log(`[REDIS_CACHE]: Invalidated ${keys.length} search cache keys for user ${userId}`);
    }
  } catch (err) {
    console.error('Failed to invalidate search cache:', err);
  }
}

// 1. Paginated search across user's accessible documents (with Redis caching)
router.get('/', auth, async (req, res) => {
  try {
    const { q = '', page = 1, limit = 20 } = req.query;
    const userId = req.user._id;

    if (!q.trim()) {
      return res.json([]);
    }

    const currentPage = Math.max(1, parseInt(page));
    const currentLimit = Math.max(1, parseInt(limit));
    const skip = (currentPage - 1) * currentLimit;

    // Define search query cache key
    const cacheKey = `search:user:${userId}:q:${q.trim().toLowerCase()}:page:${currentPage}:limit:${currentLimit}`;

    // Check Upstash Redis cache first
    if (redisClient) {
      try {
        const cachedResults = await redisClient.get(cacheKey);
        if (cachedResults) {
          console.log(`[REDIS_CACHE]: Hit for key: ${cacheKey}`);
          return res.json(JSON.parse(cachedResults));
        }
        console.log(`[REDIS_CACHE]: Miss for key: ${cacheKey}`);
      } catch (err) {
        console.error('Redis read error:', err);
      }
    }

    // Query database with case-insensitive partial regex matching on title and preview
    const docs = await Document.find({
      $and: [
        { $or: [{ owner: userId }, { collaborators: userId }] },
        {
          $or: [
            { title: { $regex: q, $options: 'i' } },
            { previewText: { $regex: q, $options: 'i' } }
          ]
        }
      ]
    })
    .select('-content') // Exclude heavy content body
    .sort({ updatedAt: -1 }) // Sort by last updated
    .skip(skip)
    .limit(currentLimit);

    console.log(`[SEARCH_API]: Query="${q}", Found=${docs.length} documents.`);

    // Save results in Redis cache for 5 minutes (300 seconds)
    if (redisClient && docs.length > 0) {
      try {
        await redisClient.set(cacheKey, JSON.stringify(docs), { EX: 300 });
        console.log(`[REDIS_CACHE]: Cached results for key: ${cacheKey}`);
      } catch (err) {
        console.error('Redis write error:', err);
      }
    }

    res.json(docs);
  } catch (error) {
    console.error('[SEARCH_ERROR]:', error);
    res.status(500).json({ error: 'Failed to search documents.' });
  }
});

module.exports = {
  router,
  invalidateUserSearchCache
};
