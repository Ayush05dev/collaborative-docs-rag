const { createClient } = require('redis');

let redisClient = null;

if (process.env.REDIS_URL) {
  redisClient = createClient({ url: process.env.REDIS_URL });
  
  redisClient.on('error', (err) => {
    console.error('[REDIS_ERROR]:', err);
  });

  redisClient.connect()
    .then(() => {
      console.log('Redis client connected successfully.');
    })
    .catch((err) => {
      console.error('Failed to initialize Redis client connection:', err);
    });
} else {
  console.log('REDIS_URL environment variable is missing. Redis services will be disabled.');
}

module.exports = redisClient;
