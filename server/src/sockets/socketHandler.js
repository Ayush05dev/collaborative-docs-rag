const Operation = require('../models/Operation');
const jwt = require('jsonwebtoken');

const presence = new Map(); // docId -> Map(userId -> { username, cursor: { start, end } })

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

    socket.on('join_document', (documentId) => {
      socket.join(documentId);
      socket.currentDocument = documentId;

      if (!presence.has(documentId)) {
        presence.set(documentId, new Map());
      }
      const docPresence = presence.get(documentId);
      docPresence.set(socket.user._id.toString(), {
        username: socket.user.username,
        cursor: null
      });

      // Broadcast updated presence
      io.to(documentId).emit('presence_update', Array.from(docPresence.entries()));
      socket.broadcast.to(documentId).emit('user_joined', socket.user.username);

      // Request initial Yjs state from another user in the same room
      socket.to(documentId).emit('request_initial_state', { socketId: socket.id });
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
            
            // Broadcast the message to everyone in the room (including sender if needed, but usually sender adds locally)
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

    socket.on('cursor_move', (cursor) => {
      const documentId = socket.currentDocument;
      if (!documentId) return;

      const docPresence = presence.get(documentId);
      if (docPresence) {
        const userPresence = docPresence.get(socket.user._id.toString());
        if (userPresence) {
          userPresence.cursor = cursor;
          socket.broadcast.to(documentId).emit('cursor_update', {
            userId: socket.user._id,
            username: socket.user.username,
            cursor
          });
        }
      }
    });

    socket.on('leave_document', () => {
      handleLeave(socket);
    });

    socket.on('disconnect', () => {
      handleLeave(socket);
      console.log(`User disconnected: ${socket.user.username}`);
    });

    function handleLeave(socket) {
      const documentId = socket.currentDocument;
      if (documentId) {
        socket.leave(documentId);
        const docPresence = presence.get(documentId);
        if (docPresence) {
          docPresence.delete(socket.user._id.toString());
          io.to(documentId).emit('presence_update', Array.from(docPresence.entries()));
          socket.broadcast.to(documentId).emit('user_left', socket.user.username);
        }
        socket.currentDocument = null;
      }
    }
  });
};
