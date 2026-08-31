const { createClient } = require('redis');

let redisClient = null;

if (process.env.REDIS_URL) {
  redisClient = createClient({ 
    url: process.env.REDIS_URL,
    pingInterval: 15000, // Send a PING heartbeat every 15s to keep proxy socket open
    socket: {
      keepAlive: true,
      rejectUnauthorized: false // Bypasses local TLS handshake blocks on Windows
    }
  });
  
  redisClient.on('error', (err) => {
    // Log errors but let the client attempt its automatic reconnects
    console.error('[REDIS_ERROR]:', err.message || err);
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
