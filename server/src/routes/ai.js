const express = require('express');
const multer = require('multer');
const auth = require('../middleware/auth');
const Document = require('../models/Document');
const AIChatSession = require('../models/AIChatSession');
const Asset = require('../models/Asset');
const { getEmbedding, getClient } = require('../services/gemini');
const { querySimilarity } = require('../services/pinecone');
const { uploadToCloudinary } = require('../services/cloudinary');

const router = express.Router();

// Configure multer for memory storage uploads up to 10MB
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }
});

/**
 * Text splitting helper for semantic chunking.
 */
function chunkText(text, maxChunkWords = 300, overlapWords = 30) {
  if (!text) return [];
  const words = text.split(/\s+/).filter(w => w.length > 0);
  const chunks = [];
  let i = 0;

  while (i < words.length) {
    const chunkWords = words.slice(i, i + maxChunkWords);
    if (chunkWords.length > 0) {
      chunks.push(chunkWords.join(' '));
    }
    i += (maxChunkWords - overlapWords);
  }
  return chunks;
}

/**
 * Computes cosine similarity between two float vectors.
 */
function cosineSimilarity(a, b) {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Helper to fetch all document IDs the user is authorized to access.
 */
async function getAllowedDocumentIds(userId, targetDocumentId = null) {
  if (targetDocumentId && targetDocumentId !== 'global') {
    const doc = await Document.findById(targetDocumentId);
    if (!doc) return [];

    const isOwner = String(doc.owner) === String(userId);
    const hasRole = doc.roles && doc.roles.some(r => String(r.userId) === String(userId));
    if (isOwner || hasRole) {
      return [doc._id.toString()];
    }
    return [];
  } else {
    const docs = await Document.find({
      $or: [
        { owner: userId },
        { collaborators: userId }
      ]
    }).select('_id');
    return docs.map(d => d._id.toString());
  }
}

// 1. Create a new chat session (global or document-specific)
router.post('/chats', auth, async (req, res) => {
  try {
    const { documentId, title } = req.body;
    const isGlobal = !documentId || documentId === 'global';

    if (!isGlobal) {
      // Verify document access permissions
      const allowedDocIds = await getAllowedDocumentIds(req.user._id, documentId);
      if (allowedDocIds.length === 0) {
        return res.status(403).json({ error: 'Unauthorized document access.' });
      }
    }

    const session = new AIChatSession({
      userId: req.user._id,
      documentId: isGlobal ? undefined : documentId,
      title: title || 'New Chat',
      messages: []
    });

    await session.save();
    res.status(201).json(session);
  } catch (err) {
    console.error('[AI_CHAT_CREATE_ERROR]:', err);
    res.status(500).json({ error: 'Failed to create chat session.' });
  }
});

// 2. Get all chat sessions (document-specific or global)
router.get('/chats/document/:documentId', auth, async (req, res) => {
  try {
    const { documentId } = req.params;
    let query = { userId: req.user._id };

    if (documentId === 'global') {
      // Fetch global chats where documentId is undefined/null
      query.$or = [
        { documentId: { $exists: false } },
        { documentId: null }
      ];
    } else {
      // Verify document access permissions
      const allowedDocIds = await getAllowedDocumentIds(req.user._id, documentId);
      if (allowedDocIds.length === 0) {
        return res.status(403).json({ error: 'Unauthorized document access.' });
      }
      query.documentId = documentId;
    }

    const sessions = await AIChatSession.find(query).sort({ updatedAt: -1 });
    res.json(sessions);
  } catch (err) {
    console.error('[AI_CHATS_GET_ERROR]:', err);
    res.status(500).json({ error: 'Failed to retrieve chat sessions.' });
  }
});

// 3. Get messages for a specific session
router.get('/chats/:sessionId', auth, async (req, res) => {
  try {
    const { sessionId } = req.params;

    const session = await AIChatSession.findById(sessionId);
    if (!session) {
      return res.status(404).json({ error: 'Chat session not found.' });
    }

    // Security check
    if (String(session.userId) !== String(req.user._id)) {
      return res.status(403).json({ error: 'Unauthorized access to this chat session.' });
    }

    res.json(session);
  } catch (err) {
    console.error('[AI_SESSION_GET_ERROR]:', err);
    res.status(500).json({ error: 'Failed to retrieve chat session messages.' });
  }
});

// 4. Delete a chat session
router.delete('/chats/:sessionId', auth, async (req, res) => {
  try {
    const { sessionId } = req.params;

    const session = await AIChatSession.findById(sessionId);
    if (!session) {
      return res.status(404).json({ error: 'Chat session not found.' });
    }

    // Security check
    if (String(session.userId) !== String(req.user._id)) {
      return res.status(403).json({ error: 'Unauthorized.' });
    }

    await AIChatSession.findByIdAndDelete(sessionId);
    res.json({ message: 'Chat session deleted successfully.' });
  } catch (err) {
    console.error('[AI_SESSION_DELETE_ERROR]:', err);
    res.status(500).json({ error: 'Failed to delete chat session.' });
  }
});

// 5. Context-aware Streaming RAG Chat with File Upload support via Server-Sent Events (SSE)
router.post('/chats/:sessionId/ask', auth, upload.single('file'), async (req, res) => {
  try {
    const { sessionId } = req.params;
    const { question } = req.body;
    const file = req.file;

    if (!question || !question.trim()) {
      return res.status(400).json({ error: 'question is required in request body.' });
    }

    // 1. Fetch chat session
    const session = await AIChatSession.findById(sessionId);
    if (!session) {
      return res.status(404).json({ error: 'Chat session not found.' });
    }

    if (String(session.userId) !== String(req.user._id)) {
      return res.status(403).json({ error: 'Unauthorized access to this chat session.' });
    }

    // 2. Get document permissions:
    // If it's a global chat session, allowedDocIds lists all documents the user owns/collaborates on.
    // If it's document-specific, allowedDocIds is locked to that single document.
    const allowedDocIds = await getAllowedDocumentIds(req.user._id, session.documentId || null);

    // 3. Generate query vector embedding
    const queryVector = await getEmbedding(question);

    // 4. Retrieve semantic context chunks from Pinecone vector search
    let matches = [];
    if (allowedDocIds.length > 0) {
      matches = await querySimilarity(queryVector, allowedDocIds, 5);
    }

    let contextText = matches
      .map((m, idx) => `[Source ${idx + 1}]: (Document Title: ${m.metadata.title || 'Untitled'})\nContent: ${m.metadata.text}`)
      .join('\n\n');

    // 5. Handle File Attachments in prompt (images and PDFs)
    let imagePart = null;
    let fileUploadUrl = '';

    if (file) {
      // Limit file size to 10MB
      if (file.size > 10 * 1024 * 1024) {
        return res.status(400).json({ error: 'Attached file size exceeds the 10MB limit.' });
      }

      // Upload to Cloudinary for persistence
      const uploadResult = await uploadToCloudinary(file.buffer);
      fileUploadUrl = uploadResult.secure_url;

      // Save asset log in DB
      const asset = new Asset({
        url: uploadResult.secure_url,
        publicId: uploadResult.public_id,
        fileType: file.mimetype,
        size: file.size,
        documentId: session.documentId || undefined,
        uploadedBy: req.user._id
      });
      await asset.save();

      // CASE A: Image Multimodal input
      if (file.mimetype.startsWith('image/')) {
        imagePart = {
          inlineData: {
            data: file.buffer.toString('base64'),
            mimeType: file.mimetype
          }
        };
      }
      // CASE B: PDF Hybrid RAG
      else if (file.mimetype === 'application/pdf') {
        let pdfText = '';
        try {
          const { PDFParse } = require('pdf-parse');
          // pdf-parse (v2.4.5) requires a Uint8Array, and throws an error if passed a Node.js Buffer directly
          const parser = new PDFParse(new Uint8Array(file.buffer));
          const parsedPdf = await parser.getText();
          pdfText = parsedPdf.text || '';
        } catch (parseErr) {
          console.error('[PDF_PARSE_ERROR]: Failed to extract text from PDF buffer:', parseErr.message || parseErr);
        }

        if (pdfText.trim()) {
          // If PDF is short (under 4,000 characters), send it all directly
          if (pdfText.length <= 4000) {
            contextText += `\n\n=== Attached PDF Context (Title: ${file.originalname}) ===\n${pdfText}`;
          }
          // If PDF is large, run in-memory cosine-similarity chunk filters
          else {
            const pdfChunks = chunkText(pdfText, 250, 25);

            // Heuristic check for generic summarization queries (where semantic search fails)
            const genericTerms = ['summary', 'summarize', 'about', 'analyse', 'analysis', 'what does', 'explain this', 'overview', 'tells', 'says'];
            const isGenericQuery = genericTerms.some(term => question.toLowerCase().includes(term));

            let topScoredChunks = [];
            if (isGenericQuery) {
              console.log(`[PDF_SUMMARIZATION_HEURISTIC]: Generic query detected ("${question}"). Directly feeding first 4 introductory chunks of PDF.`);
              topScoredChunks = pdfChunks.slice(0, 4);
            } else {
              console.log('[PDF_RAG]: Specific query detected. Running in-memory cosine similarity.');
              const chunkEmbeddings = [];
              for (const chunk of pdfChunks) {
                const emb = await getEmbedding(chunk);
                chunkEmbeddings.push({ chunk, embedding: emb });
              }

              const scoredChunks = chunkEmbeddings.map(item => ({
                chunk: item.chunk,
                score: cosineSimilarity(queryVector, item.embedding)
              }));

              topScoredChunks = scoredChunks
                .sort((a, b) => b.score - a.score)
                .slice(0, 3)
                .map(item => item.chunk);
            }

            contextText += `\n\n=== Attached PDF Context Chunks (Title: ${file.originalname}) ===\n` + topScoredChunks.join('\n\n');
          }
        }
      }
    }

    // 6. Fetch actual workspace document titles and count from MongoDB for metadata awareness
    let docsSummaryText = '';
    try {
      const allowedDocsMeta = await Document.find({
        $or: [
          { owner: req.user._id },
          { collaborators: req.user._id }
        ]
      }).select('title updatedAt').sort({ updatedAt: -1 });

      docsSummaryText = `The user has access to ${allowedDocsMeta.length} total documents in this workspace:\n` +
        allowedDocsMeta.map((d, idx) => `- "${d.title || 'Untitled Document'}" (Last updated: ${new Date(d.updatedAt).toLocaleDateString()})`).join('\n');
    } catch (err) {
      console.warn('[DOCS_SUMMARY_WARNING]: Failed to fetch document summary block. Error:', err.message || err);
    }

    // 7. Compile last 10 messages of conversation history to pass as LLM memory context
    const conversationHistoryText = session.messages
      .slice(-10)
      .map(msg => `${msg.sender === 'user' ? 'User' : 'Assistant'}: ${msg.text}`)
      .join('\n');

    // 8. Build prompt enforcing context restrictions and general knowledge fallbacks
    const prompt = `
You are a helpful AI workspace assistant. You can chat with the user and answer questions about their documents.

Follow these rules:
1. If the user is saying a standard conversational greeting (like "hi", "hello", "hey", "how are you"), or asking who you are, reply naturally and briefly in a friendly, conversational tone (e.g., "Hello! How can I help you today?"). Avoid emphasizing document-wide searches or assistant scope in casual greetings so that the reply fits naturally in both a single-document sidebar chat and the global workspace assistant page.
2. If the user asks a question about their documents, files, or attachments, try to answer the question using the provided context blocks below. Cite the document source title if possible.
3. If the provided context does not contain the answer, explicitly state: "I cannot find this information in your documents, but here is a general answer based on my knowledge: " and then answer their question accurately using your general knowledge.
4. Keep the recent conversation history in mind to answer follow-up questions contextually.
5. Use the "Available Workspace Documents List" to accurately answer metadata questions about the documents (like how many documents exist, their titles, or list of files).
6. If the user has attached a file or PDF (where context blocks contain "Attached PDF Context" or "Attached PDF Context Chunks"), prioritize answering the question using that attached file's content first, before looking at other workspace documents context.

---
Available Workspace Documents List:
${docsSummaryText || "No documents found."}
---

---
Context Chunks:
${contextText || "No context documents found matching this query."}
---

Recent Conversation History:
${conversationHistoryText || "(No previous messages in this conversation)"}

Question:
${question}

Answer:
`;

    // 8. Set headers for SSE streaming
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const genAI = getClient();
    if (!genAI) {
      res.write(`data: ${JSON.stringify({ error: 'Gemini client is not initialized.' })}\n\n`);
      res.end();
      return;
    }

    const model = genAI.getGenerativeModel({ model: 'gemini-3.5-flash-lite' });

    // Trigger multimodal stream generator if image is attached
    const payload = imagePart ? [prompt, imagePart] : prompt;
    const resultStream = await model.generateContentStream(payload);

    let compiledAnswer = '';
    for await (const chunk of resultStream.stream) {
      const chunkText = chunk.text();
      compiledAnswer += chunkText;
      res.write(`data: ${JSON.stringify({ text: chunkText })}\n\n`);
    }

    // 9. Save user question (with attachment indicators) and AI response to MongoDB
    const displayQuestion = file
      ? `[File Attachment: ${file.originalname}] ${question}`
      : question;

    session.messages.push({ sender: 'user', text: displayQuestion });
    session.messages.push({ sender: 'ai', text: compiledAnswer });

    // Update title dynamically if it was a default "New Chat" session
    if (session.title === 'New Chat') {
      session.title = question.length > 30 ? question.substring(0, 30) + '...' : question;
    }

    await session.save();

    res.write('data: [DONE]\n\n');
    res.end();

  } catch (err) {
    console.error('[AI_CHAT_STREAM_ERROR]:', err);
    if (res.headersSent) {
      res.write(`data: ${JSON.stringify({ error: err.message || 'Streaming failed.' })}\n\n`);
      res.end();
    } else {
      res.status(500).json({ error: err.message || 'Failed to process AI chat request.' });
    }
  }
});

module.exports = router;
