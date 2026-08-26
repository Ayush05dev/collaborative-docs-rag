# 🧠 Collaborative Real-Time Document Editing System

## Full Project Specification (React + Vite + Node.js + MongoDB)

---

# 🚀 Project Overview

Build a **real-time collaborative document editing platform** where multiple users can edit the same document simultaneously with:

* Conflict-free editing (CRDT-based)
* Real-time updates (WebSockets)
* Presence tracking (cursors, users)
* Version history
* Persistent storage

This is a **distributed system**, not just a web app.

---

# 🏗️ High-Level Architecture

```
Frontend (React + Vite)
        ↓
WebSocket + REST API
        ↓
Backend (Node.js + Express)
        ↓
Redis (Pub/Sub for scaling - optional but recommended)
        ↓
MongoDB (Persistence)
```

---

# 🧩 Core Features

## 1. Authentication

* JWT-based authentication
* Signup/Login
* Protected routes

---

## 2. Document Management

* Create document
* Fetch documents
* Delete document
* Share document (optional)

---

## 3. Real-Time Collaboration

* Multi-user editing
* Instant updates via WebSockets
* Conflict resolution using CRDT

---

## 4. Presence System

* Show active users
* Cursor positions
* Typing indicators

---

## 5. Versioning

* Undo/Redo
* Save snapshots
* View history

---

## 6. Persistence

* Store document state
* Store operations (diff-based)

---

# ⚙️ Tech Stack

## Frontend

* React (with Vite)
* Zustand / Redux (state management)
* Socket.IO client
* Tailwind CSS (optional)

## Backend

* Node.js
* Express.js
* Socket.IO
* JWT (authentication)

## Database

* MongoDB (Mongoose)

## Optional (Recommended)

* Redis (pub/sub for scaling WebSockets)

---

# 📁 Folder Structure

## Frontend

```
client/
├── src/
│   ├── components/
│   │   ├── Editor.jsx
│   │   ├── Toolbar.jsx
│   │   ├── UserPresence.jsx
│   │   └── Cursor.jsx
│   ├── pages/
│   │   ├── Dashboard.jsx
│   │   ├── EditorPage.jsx
│   │   └── Auth.jsx
│   ├── store/
│   ├── socket/
│   ├── utils/
│   └── App.jsx
```

---

## Backend

```
server/
├── src/
│   ├── controllers/
│   ├── models/
│   │   ├── User.js
│   │   ├── Document.js
│   │   └── Operation.js
│   ├── routes/
│   ├── services/
│   │   ├── crdt.js
│   │   └── documentService.js
│   ├── sockets/
│   │   └── socketHandler.js
│   ├── middleware/
│   └── server.js
```

---

# 🧠 Core System Design

---

## 🔥 1. Document Model (MongoDB)

```js
{
  _id: ObjectId,
  title: String,
  content: String,
  owner: ObjectId,
  collaborators: [ObjectId],
  createdAt: Date,
  updatedAt: Date
}
```

---

## 🔥 2. Operation Model (CRDT-based)

```js
{
  documentId: ObjectId,
  userId: ObjectId,
  operation: {
    type: "insert" | "delete",
    position: Number,
    character: String
  },
  timestamp: Date
}
```

---

# 🔄 Real-Time Flow

### Client:

1. User types
2. Generate operation
3. Apply locally (optimistic update)
4. Send to server via WebSocket

### Server:

1. Receive operation
2. Apply CRDT transformation
3. Broadcast to other clients
4. Persist operation

---

# 🧠 CRDT Implementation (Basic)

## Operation Types

```js
Insert: { type: "insert", position, char }
Delete: { type: "delete", position }
```

## Key Rules:

* Operations must be **commutative**
* Order-independent merging
* Maintain consistent state across clients

---

# 🔌 WebSocket Events

## Client → Server

* `join_document`
* `leave_document`
* `send_operation`
* `cursor_move`

## Server → Client

* `receive_operation`
* `user_joined`
* `user_left`
* `cursor_update`

---

# 🧑‍🤝‍🧑 Presence System

Track:

* Active users per document
* Cursor positions

Store in:

* Memory (Map)
* Redis (for scaling)

---

# ⚡ Performance Considerations

* Debounce operations (optional)
* Batch updates
* Avoid full document sync
* Use diffs instead

---

# 💾 Persistence Strategy

## Hybrid Approach:

* Store operations continuously
* Save full snapshot every N operations

---

# 🔐 Authentication Flow

1. User logs in → gets JWT
2. JWT sent with API + WebSocket
3. Middleware validates token

---

# 🌐 API Endpoints

## Auth

* POST `/api/auth/signup`
* POST `/api/auth/login`

## Documents

* GET `/api/docs`
* POST `/api/docs`
* GET `/api/docs/:id`
* DELETE `/api/docs/:id`

---

# 🎯 Frontend Editor Requirements

* ContentEditable or custom editor
* Capture cursor position
* Apply remote updates without breaking cursor
* Highlight other users' cursors

---

# ⚠️ Edge Cases to Handle

* Simultaneous edits at same position
* Network delay
* Duplicate operations
* Out-of-order messages

---

# 🧪 Testing Strategy

* Simulate multiple clients
* Test concurrent edits
* Test latency scenarios

---

# 🚀 Deployment (Optional)

* Frontend: Vercel
* Backend: Render
* DB: MongoDB Atlas

---

# 📈 Future Enhancements

* Rich text editing
* Comments
* Offline support
* CRDT optimization
* Horizontal scaling

---

# 💣 Non-Negotiables

The system MUST:

* Handle concurrent edits correctly
* Maintain consistency across clients
* Not rely on polling
* Use WebSockets properly

---

# 🧠 Final Goal

This project should demonstrate:

* Distributed systems understanding
* Real-time architecture
* Backend engineering depth
* State synchronization complexity

---

# ✅ Deliverables

* Fully working app (local minimum)
* Clean GitHub repo
* Architecture explanation
* Demo video (multi-user editing)

---

# ⚡ Execution Order

1. Setup backend + WebSocket
2. Build basic editor (single user)
3. Add real-time sync
4. Implement CRDT
5. Add persistence
6. Add presence
7. Optimize

---

**Build this like an engineer, not a tutorial follower.**
