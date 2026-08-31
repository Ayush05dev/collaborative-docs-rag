const Operation = require('../models/Operation');
const jwt = require('jsonwebtoken');
const redisClient = require('../services/redis');

// In-memory fallback presence if Redis is not configured
const localPresence = new Map(); 

/**
 * Updates a user's presence state in Redis (or memory).
 */
async function updatePresence(documentId, userId, data) {
  try {
    if (redisClient) {
      const key = `presence:${documentId}`;
      if (data) {
        await redisClient.hSet(key, userId, JSON.stringify(data));
        await redisClient.expire(key, 86400); // Expire presence after 1 day of inactivity
      } else {
        await redisClient.hDel(key, userId);
      }
    } else {
      if (!localPresence.has(documentId)) {
        localPresence.set(documentId, new Map());
      }
      const docPresence = localPresence.get(documentId);
      if (data) {
        docPresence.set(userId, data);
      } else {
        docPresence.delete(userId);
      }
    }
  } catch (err) {
    console.error('Failed to update presence state:', err);
  }
}

/**
 * Retrieves the presence list of all active users in a document room.
 */
async function getPresence(documentId) {
  try {
    if (redisClient) {
      const raw = await redisClient.hGetAll(`presence:${documentId}`);
      if (!raw) return [];
      return Object.entries(raw).map(([userId, val]) => [userId, JSON.parse(val)]);
    } else {
      const docPresence = localPresence.get(documentId);
      return docPresence ? Array.from(docPresence.entries()) : [];
    }
  } catch (err) {
    console.error('Failed to get presence state:', err);
    return [];
  }
}

module.exports = (io) => {
  // Authentication middleware for socket
  io.use((socket, next) => {
    const token = socket.handshake.auth.token;
    if (!token) return next(new Error('Authentication error'));
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET || 'secret');
      socket.user = decoded;
      next();
    } catch (err) {
      next(new Error('Authentication error'));
    }
  });

  io.on('connection', (socket) => {
    console.log(`User connected: ${socket.user.username}`);
    socket.join(`user:${socket.user._id.toString()}`);

    socket.on('join_document', async (documentId) => {
      socket.join(documentId);
      socket.currentDocument = documentId;

      // Add user to presence tracking
      await updatePresence(documentId, socket.user._id.toString(), {
        username: socket.user.username,
        cursor: null
      });

      // Broadcast updated presence list to the document room
      const presenceList = await getPresence(documentId);
      io.to(documentId).emit('presence_update', presenceList);
      socket.broadcast.to(documentId).emit('user_joined', socket.user.username);

      // Get count of users in the room to help client decide if they are the first user
      const clients = io.sockets.adapter.rooms.get(documentId);
      const numUsers = clients ? clients.size : 0;
      socket.emit('joined_document', { numUsers });

      // Request initial Yjs state from another user in the same room
      socket.to(documentId).emit('request_initial_state', { socketId: socket.id });
    });

    socket.on('get_current_presence', async (documentId) => {
      const presenceList = await getPresence(documentId);
      socket.emit('presence_update', presenceList);
    });

    socket.on('send_initial_state', ({ socketId, state }) => {
        io.to(socketId).emit('receive_initial_state', state);
    });

    socket.on('yjs_update', (update) => {
        const documentId = socket.currentDocument;
        if (!documentId) return;
        socket.broadcast.to(documentId).emit('yjs_update', update);
    });

    socket.on('awareness_update', (update) => {
        const documentId = socket.currentDocument;
        if (!documentId) return;
        socket.broadcast.to(documentId).emit('awareness_update', update);
    });

    socket.on('send_message', async (data) => {
        const documentId = socket.currentDocument;
        if (!documentId) return;
        
        try {
            const Message = require('../models/Message');
            const newMessage = new Message({
                documentId,
                userId: socket.user._id,
                username: socket.user.username,
                text: data.text
            });
            await newMessage.save();
            
            // Broadcast the message to everyone in the room
            io.to(documentId).emit('receive_message', newMessage);
        } catch (err) {
            console.error('Failed to send message:', err);
        }
    });

    socket.on('edit_message', async (data) => {
        try {
            const Message = require('../models/Message');
            const updatedMessage = await Message.findOneAndUpdate(
                { _id: data.messageId, userId: socket.user._id },
                { text: data.text, isEdited: true },
                { new: true }
            );
            if (updatedMessage) {
                io.to(socket.currentDocument).emit('message_edited', updatedMessage);
            }
        } catch (err) {
            console.error('Failed to edit message:', err);
        }
    });

    socket.on('delete_message', async (data) => {
        try {
            const Message = require('../models/Message');
            const deletedMessage = await Message.findOneAndDelete({ 
                _id: data.messageId, 
                userId: socket.user._id 
            });
            if (deletedMessage) {
                io.to(socket.currentDocument).emit('message_deleted', data.messageId);
            }
        } catch (err) {
            console.error('Failed to delete message:', err);
        }
    });

    socket.on('send_invitation', ({ inviteeId, documentId }) => {
        io.to(`user:${inviteeId}`).emit('new_invitation', { documentId });
    });

    socket.on('connection_ready', () => {
        socket.join(`user:${socket.user._id}`);
    });

    socket.on('send_operation', async (data) => {
      try {
        const { documentId, operation } = data;
        
        // Save operation to DB
        const op = new Operation({
          documentId,
          userId: socket.user._id,
          operation
        });
        await op.save();

        // Broadcast to others
        socket.broadcast.to(documentId).emit('receive_operation', {
          userId: socket.user._id,
          operation: op.operation,
          _id: op._id
        });
      } catch (err) {
        console.error('Error processing operation:', err);
      }
    });

    socket.on('cursor_move', async (cursor) => {
      const documentId = socket.currentDocument;
      if (!documentId) return;

      await updatePresence(documentId, socket.user._id.toString(), {
        username: socket.user.username,
        cursor
      });

      socket.broadcast.to(documentId).emit('cursor_update', {
        userId: socket.user._id,
        username: socket.user.username,
        cursor
      });
    });

    socket.on('leave_document', async () => {
      await handleLeave(socket);
    });

    socket.on('disconnect', async () => {
      await handleLeave(socket);
      console.log(`User disconnected: ${socket.user.username}`);
    });

    async function handleLeave(socket) {
      const documentId = socket.currentDocument;
      if (documentId) {
        socket.leave(documentId);
        
        // Remove user presence
        await updatePresence(documentId, socket.user._id.toString(), null);
        
        // Broadcast updated presence list
        const presenceList = await getPresence(documentId);
        io.to(documentId).emit('presence_update', presenceList);
        socket.broadcast.to(documentId).emit('user_left', socket.user.username);
        socket.currentDocument = null;
      }
    }
  });
};
