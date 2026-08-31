require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const mongoose = require('mongoose');
const cors = require('cors');

const authRoutes = require('./routes/auth');
const docsRoutes = require('./routes/docs');
const inviteRoutes = require('./routes/invites');
const assetRoutes = require('./routes/assets');
const commentRoutes = require('./routes/comments');
const { router: searchRoutes } = require('./routes/search');
const aiRoutes = require('./routes/ai');
const socketHandler = require('./sockets/socketHandler');

const cookieParser = require('cookie-parser');
const app = express();
const server = http.createServer(app);

const path = require('path');

app.use(cors({
  origin: process.env.CLIENT_URL || 'http://localhost:5173',
  credentials: true
}));
app.use(express.json());
app.use(cookieParser());

app.use('/api/auth', authRoutes);
app.use('/api/docs', docsRoutes);
app.use('/api/invites', inviteRoutes);
app.use('/api/assets', assetRoutes);
app.use('/api/comments', commentRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/ai', aiRoutes);

const { createClient } = require('redis');
const { createAdapter } = require('@socket.io/redis-adapter');

const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

// Configure horizontal scaling adapter via Redis if URL is provided
if (process.env.REDIS_URL) {
  const pubClient = createClient({
    url: process.env.REDIS_URL,
    pingInterval: 15000,
    socket: {
      keepAlive: true,
      rejectUnauthorized: false
    }
  });
  const subClient = pubClient.duplicate();

  pubClient.on('error', (err) => console.error('Redis Pub Client Error:', err.message || err));
  subClient.on('error', (err) => console.error('Redis Sub Client Error:', err.message || err));

  Promise.all([pubClient.connect(), subClient.connect()])
    .then(() => {
      io.adapter(createAdapter(pubClient, subClient));
      console.log('Horizontal scaling adapter configured: Socket.io connected to Redis.');
    })
    .catch(err => {
      console.error('Failed to connect to Redis adapter:', err);
    });
} else {
  console.log('REDIS_URL not set. Running WebSockets in single-instance mode.');
}

app.set('io', io);
socketHandler(io);

// Boot background AI indexing worker if Redis URL is configured and worker is enabled
if (process.env.REDIS_URL && (process.env.NODE_ENV !== 'production' || process.env.RUN_WORKER === 'true')) {
  require('./services/aiWorker');
  console.log('Background AI indexing worker booted.');
}

const PORT = process.env.PORT || 5000;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/opsync';

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on port ${PORT}`);
});

mongoose.connect(MONGO_URI)
  .then(() => {
    console.log('Connected to MongoDB');
  })
  .catch(err => console.error('MongoDB connection error:', err));
