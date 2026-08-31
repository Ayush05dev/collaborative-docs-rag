# MindMesh 🚀

**MindMesh** is a production-oriented, AI-powered real-time collaborative document workspace built with the MERN stack, Yjs CRDTs, Socket.io, Google Gemini AI, Pinecone Vector DB, and Upstash Redis.

It combines real-time document collaboration with advanced Retrieval-Augmented Generation (RAG), allowing users to chat with individual documents or query across their entire workspace collection.

---

## 🛠️ Quickstart & Local Development

Client and Server dependencies and scripts are kept independent. Follow these steps to set up and launch locally:

### 1. Environment Setup

* **Server Setup**:
  1. Navigate to the `server/` directory.
  2. Copy `.env.template` to create your local `.env` file:
     ```bash
     cp .env.template .env
     ```
  3. Fill in your credentials in `server/.env` (MongoDB URI, JWT secrets, Gemini API key, Pinecone API key, Upstash Redis URL, Cloudinary keys, and Gmail SMTP credentials).

* **Client Setup**:
  1. Navigate to the `client/` directory.
  2. Copy `.env.template` to create your local `.env` file:
     ```bash
     cp .env.template .env
     ```
  3. Configure your Google OAuth Client ID and Backend API URL in `client/.env`:
     ```env
     VITE_GOOGLE_CLIENT_ID=your_google_client_id_here
     VITE_API_URL=http://localhost:5000
     ```

---

### 2. Running Locally

Launch the server and client in separate terminals:

* **Terminal 1 (Server)**:
  ```bash
  cd server
  npm install
  npm run dev
  ```
  *(Server runs on `http://localhost:5000`)*

* **Terminal 2 (Client)**:
  ```bash
  cd client
  npm install
  npm run dev
  ```
  *(Client runs on `http://localhost:5173`)*

---

## ✨ Features Overview

### 1. 🔐 Authentication & Security
* **Google OAuth 2.0 Integration**: One-tap and popup Google Sign-In support.
* **Email Verification Flow**: Traditional sign-up dispatches real verification emails via Nodemailer and Gmail SMTP App Passwords.
* **Dual-Token Security & Rotation**: Short-lived Access Tokens paired with long-lived, rotated Refresh Tokens stored in secure HTTP-only cookies.
* **Profile Management**: Instant display name updates with active JWT re-issuance and dynamic socket reconnection.

### 2. ✍️ Real-Time Collaboration & Rich-Text Editing
* **Block-Based Editor**: BlockNote WYSIWYG editor supporting rich text, headings, checklists, tables, and image embeds.
* **CRDT Conflict-Free Sync**: Yjs document synchronization over WebSockets for multi-user editing without conflicts.
* **Live Presence & Cursors**: Real-time position tracking rendering collaborator selection highlights with distinct, user-assigned colors.
* **Document RBAC**: Fine-grained permissions (Owner, Editor, Viewer) enforcing read and write access rules on backend APIs.

### 3. 🤖 AI Assistant & Retrieval-Augmented Generation (RAG)
* **Document-Level AI Sidebar**: Isolated chat assistant retrieving semantic context strictly from the active document.
* **Global Workspace AI Assistant**: Cross-document intelligence searching across all documents the user owns or collaborates on.
* **Pinecone Vector DB & Gemini Embeddings**: Document text is chunked, embedded using Google Gemini embeddings (`gemini-embedding-001`), and indexed in Pinecone with metadata-based authorization filters.
* **Multimodal & PDF Hybrid RAG**:
  * **Images**: Direct multimodal base64 image input to Gemini.
  * **PDF Attachments**: PDF text extraction with local cosine-similarity matching for large documents and context injection for short files.
* **SSE Response Streaming**: Real-time response streaming for instant token-by-token feedback.
* **Multi-Session History**: Stored conversation threads with title auto-generation and full message history persistence.

### 4. 💬 Discussions & Engagement
* **Live Document Chat**: Document-level real-time messaging drawer for quick collaborator communication.
* **Inline Text Comments**: Highlight any text range to start comment threads, reply to peers, and mark discussions as resolved.

### 5. 🖼️ CDN Asset Management
* **Cloudinary Storage**: Direct stream uploads for embedded images and PDF attachments with strict 10MB size validation limits.

### 6. ⚡ Search & Caching
* **Real-Time Workspace Search**: Debounced text search matching document titles and preview contents.
* **Redis Cache**: Upstash Redis query caching for accelerated search and database query performance.

---

## 🚀 Deployment

* **Frontend**: Optimized for static SPA hosting on **Vercel** (pre-configured with `client/vercel.json` for client-side routing).
* **Backend**: Configured for **Render Web Services** (`RUN_WORKER=true` enables background BullMQ queue workers in single-instance deployments).

*(See [`deployment_guide.md`](file:///C:/Users/ayush/.gemini/antigravity-ide/brain/4662f1c7-26ad-4f39-badc-9a4fc045e6e7/deployment_guide.md) for full deployment instructions)*
