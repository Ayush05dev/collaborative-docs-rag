import React, { useState, useEffect, useRef } from 'react';
import { Send, Sparkles, Plus, Trash2, Bot, User, Paperclip, X, RefreshCw } from 'lucide-react';
import { useStore } from '../store/useStore';
import axios from 'axios';

interface ChatSession {
  _id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

interface ChatMessage {
  sender: 'user' | 'ai';
  text: string;
  timestamp?: string;
  isStreaming?: boolean;
}

export default function GlobalAIPage() {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);
  
  const { token } = useStore();
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // 1. Fetch global chat sessions for the user
  const fetchSessions = async (selectFirst = false) => {
    if (!token) return;
    try {
      const res = await axios.get('http://localhost:5000/api/ai/chats/document/global', {
        headers: { Authorization: `Bearer ${token}` }
      });
      const chatSessions = res.data;
      setSessions(chatSessions);

      if (chatSessions.length > 0) {
        if (selectFirst || !activeSessionId) {
          setActiveSessionId(chatSessions[0]._id);
        }
      } else {
        // Automatically create a default global chat if none exist
        await handleCreateSession();
      }
    } catch (err) {
      console.error('Failed to fetch global chat sessions:', err);
    }
  };

  useEffect(() => {
    fetchSessions(true);
  }, [token]);

  // 2. Fetch messages for the active global session
  useEffect(() => {
    if (!activeSessionId || !token) return;

    const fetchMessages = async () => {
      try {
        const res = await axios.get(`http://localhost:5000/api/ai/chats/${activeSessionId}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        setMessages(res.data.messages);
      } catch (err) {
        console.error('Failed to fetch session messages:', err);
      }
    };

    fetchMessages();
  }, [activeSessionId, token]);

  // 3. Create a new global chat session
  const handleCreateSession = async () => {
    if (!token) return;
    try {
      const res = await axios.post(
        'http://localhost:5000/api/ai/chats',
        { documentId: 'global', title: 'New Chat' },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const newSession = res.data;
      setSessions((prev) => [newSession, ...prev]);
      setActiveSessionId(newSession._id);
      setMessages([]);
      setSelectedFile(null);
      setFilePreview(null);
    } catch (err) {
      console.error('Failed to create global chat session:', err);
    }
  };

  // 4. Delete active global session
  const handleDeleteSession = async () => {
    if (!activeSessionId || !token) return;
    if (!window.confirm('Delete this AI Assistant chat session?')) return;

    try {
      await axios.delete(`http://localhost:5000/api/ai/chats/${activeSessionId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      
      const updatedSessions = sessions.filter((s) => s._id !== activeSessionId);
      setSessions(updatedSessions);

      if (updatedSessions.length > 0) {
        setActiveSessionId(updatedSessions[0]._id);
      } else {
        setActiveSessionId(null);
        setMessages([]);
        await handleCreateSession();
      }
    } catch (err) {
      console.error('Failed to delete global chat session:', err);
    }
  };

  // 5. File picker helper
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Enforce 10MB size limit
    if (file.size > 10 * 1024 * 1024) {
      alert('File size exceeds the 10MB limit.');
      return;
    }

    setSelectedFile(file);

    // Show preview for images
    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = () => {
        setFilePreview(reader.result as string);
      };
      reader.readAsDataURL(file);
    } else {
      setFilePreview(null); // No preview for PDF, just display file name
    }
  };

  const handleClearFile = () => {
    setSelectedFile(null);
    setFilePreview(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // 6. Ask Global AI (SSE streaming with attachments)
  const handleAskAI = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || loading || !activeSessionId) return;

    const userQuestion = inputText.trim();
    const fileToUpload = selectedFile;
    
    setInputText('');
    setSelectedFile(null);
    setFilePreview(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setLoading(true);

    // Display user question with indicator
    const displayMsg = fileToUpload 
      ? `[Attached: ${fileToUpload.name}] ${userQuestion}` 
      : userQuestion;

    const tempUserMsg: ChatMessage = { sender: 'user', text: displayMsg };
    const tempAiMsg: ChatMessage = { sender: 'ai', text: '', isStreaming: true };

    setMessages((prev) => [...prev, tempUserMsg, tempAiMsg]);

    try {
      const formData = new FormData();
      formData.append('question', userQuestion);
      if (fileToUpload) {
        formData.append('file', fileToUpload);
      }

      // POST to streaming endpoint
      const response = await fetch(`http://localhost:5000/api/ai/chats/${activeSessionId}/ask`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        },
        body: formData
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Server error: ${response.status}`);
      }

      if (!response.body) {
        throw new Error('No readable response stream.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let done = false;
      let compiledAnswer = '';

      while (!done) {
        const { value, done: doneReading } = await reader.read();
        done = doneReading;
        const chunkValue = decoder.decode(value);

        const lines = chunkValue.split('\n');
        for (const line of lines) {
          if (line.trim().startsWith('data: ')) {
            const dataStr = line.replace('data: ', '').trim();
            if (dataStr === '[DONE]') {
              done = true;
              break;
            }
            try {
              const data = JSON.parse(dataStr);
              if (data.error) {
                compiledAnswer = `Error: ${data.error}`;
                done = true;
                break;
              }
              if (data.text) {
                compiledAnswer += data.text;
                setMessages((prev) =>
                  prev.map((msg, idx) =>
                    idx === prev.length - 1 ? { ...msg, text: compiledAnswer } : msg
                  )
                );
              }
            } catch (e) {
              // Ignore partial parsing errors
            }
          }
        }
      }

      // Mark stream complete
      setMessages((prev) =>
        prev.map((msg, idx) =>
          idx === prev.length - 1 ? { ...msg, isStreaming: false } : msg
        )
      );

      // Re-fetch session list to sync titles
      await fetchSessions();

    } catch (err: any) {
      console.error('[AI_CHAT_STREAM_ERROR]:', err);
      setMessages((prev) =>
        prev.map((msg, idx) =>
          idx === prev.length - 1
            ? { ...msg, text: `Error: ${err.message || 'AI request failed.'}`, isStreaming: false }
            : msg
        )
      );
    } finally {
      setLoading(false);
    }
  };

  const activeSession = sessions.find((s) => s._id === activeSessionId);

  return (
    <div className="flex h-[calc(100vh-100px)] w-full overflow-hidden rounded-2xl border border-theme bg-theme-secondary shadow-theme-lg transition-colors duration-300">
      
      {/* Sidebar: Chats Selector */}
      <div className="flex w-64 flex-col border-r border-theme bg-theme-tertiary/20">
        <div className="flex items-center justify-between border-b border-theme p-4">
          <span className="text-[10px] font-black uppercase tracking-wider text-theme-muted">
            Global Assistants
          </span>
          <button
            onClick={handleCreateSession}
            title="Create New Chat"
            className="rounded p-1 hover:bg-theme-tertiary text-theme-secondary transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {sessions.map((s) => (
            <button
              key={s._id}
              onClick={() => {
                setActiveSessionId(s._id);
                handleClearFile();
              }}
              className={`w-full text-left text-xs rounded-xl px-3 py-2.5 transition-all truncate block cursor-pointer ${
                s._id === activeSessionId
                  ? 'bg-purple-600 text-white font-semibold shadow-md shadow-purple-600/10'
                  : 'hover:bg-theme-tertiary text-theme-primary'
              }`}
            >
              {s.title}
            </button>
          ))}
        </div>
      </div>

      {/* Main Chat Container */}
      <div className="flex flex-1 flex-col bg-theme-secondary">
        
        {/* Chat Header */}
        <div className="flex items-center justify-between border-b border-theme px-6 py-4">
          <div className="flex items-center space-x-2.5">
            <div className="h-8 w-8 rounded-lg bg-purple-500/10 flex items-center justify-center border border-purple-500/20 text-purple-500">
              <Sparkles className="h-4.5 w-4.5 animate-pulse" />
            </div>
            <div>
              <h2 className="text-xs font-black uppercase tracking-widest text-theme-primary">
                {activeSession ? activeSession.title : 'AI Assistant'}
              </h2>
              <span className="text-[9px] text-theme-muted uppercase font-semibold">
                Authorization-Aware Cross-Document RAG
              </span>
            </div>
          </div>

          <button
            onClick={handleDeleteSession}
            disabled={!activeSessionId}
            title="Delete Session"
            className="rounded-lg p-2 hover:bg-theme-tertiary text-red-500 hover:text-red-600 transition-colors disabled:opacity-30 cursor-pointer"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>

        {/* Message Thread */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center p-8 max-w-md mx-auto space-y-4">
              <div className="h-12 w-12 rounded-2xl bg-purple-500/10 flex items-center justify-center border border-purple-500/20 text-purple-500">
                <Bot className="h-6 w-6 animate-bounce" />
              </div>
              <h3 className="text-xs font-black text-theme-primary uppercase tracking-widest">
                Global Workspace Assistant
              </h3>
              <p className="text-xs text-theme-muted leading-relaxed">
                I can search and answer questions across **all documents** you have access to. 
                You can also attach **images** or **PDFs (up to 10MB)** to analyze them in real-time.
              </p>
            </div>
          ) : (
            messages.map((msg, index) => {
              const isAI = msg.sender === 'ai';

              return (
                <div key={index} className={`flex space-x-3.5 ${isAI ? 'items-start' : 'items-start flex-row-reverse space-x-reverse'}`}>
                  <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-xs shadow-sm ${
                    isAI ? 'bg-purple-500/10 border-purple-500/20 text-purple-500' : 'bg-blue-500/10 border-blue-500/20 text-blue-500'
                  }`}>
                    {isAI ? <Bot className="h-4.5 w-4.5" /> : <User className="h-4.5 w-4.5" />}
                  </div>

                  <div className="flex flex-col max-w-[75%]">
                    <span className="text-[9px] font-black text-theme-muted uppercase tracking-tighter mb-0.5">
                      {isAI ? 'AI Assistant' : 'You'}
                    </span>
                    
                    <div className={`rounded-2xl px-4 py-3 text-xs leading-relaxed shadow-sm break-words whitespace-pre-wrap ${
                      isAI ? 'bg-theme-tertiary text-theme-primary border border-theme' : 'bg-theme-accent text-white'
                    }`}>
                      {msg.text || (msg.isStreaming ? 'Thinking...' : '')}
                      {msg.isStreaming && <span className="inline-block h-2 w-2 animate-ping rounded-full bg-purple-400 ml-1.5" />}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input Form with Attachment Tray */}
        <form onSubmit={handleAskAI} className="border-t border-theme p-4 space-y-3">
          
          {/* Selected File Preview Capsule */}
          {selectedFile && (
            <div className="flex items-center space-x-2 bg-theme-tertiary border border-theme rounded-xl px-3 py-1.5 w-fit">
              {filePreview ? (
                <img src={filePreview} alt="upload preview" className="h-8 w-8 object-cover rounded-lg" />
              ) : (
                <Paperclip className="h-4 w-4 text-purple-500" />
              )}
              <div className="flex flex-col min-w-0">
                <span className="text-[10px] font-bold text-theme-primary truncate max-w-[150px]">
                  {selectedFile.name}
                </span>
                <span className="text-[8px] text-theme-muted">
                  {(selectedFile.size / 1024 / 1024).toFixed(2)} MB
                </span>
              </div>
              <button
                type="button"
                onClick={handleClearFile}
                className="rounded-full p-0.5 hover:bg-theme-secondary text-theme-muted hover:text-red-500 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div className="flex items-center space-x-2">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileChange}
              accept="image/*,application/pdf"
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={loading || !activeSessionId}
              title="Attach Image or PDF (Max 10MB)"
              className="rounded-xl border border-theme bg-theme-tertiary p-2.5 text-theme-secondary hover:bg-theme-secondary hover:text-purple-500 transition-colors disabled:opacity-45 cursor-pointer"
            >
              <Paperclip className="h-4 w-4" />
            </button>

            <input
              type="text"
              placeholder={activeSessionId ? "Ask AI about workspace documents..." : "Select or create a chat session..."}
              className="flex-1 rounded-xl border border-theme bg-theme-tertiary px-4 py-2.5 text-xs focus:bg-theme-secondary focus:border-theme-accent focus:ring-4 focus:ring-theme-accent/10 outline-none transition-all text-theme-primary"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              disabled={loading || !activeSessionId}
            />
            
            <button
              type="submit"
              disabled={loading || !inputText.trim() || !activeSessionId}
              className="rounded-xl bg-purple-600 p-2.5 text-white hover:bg-purple-700 transition-all shadow-lg shadow-purple-600/20 active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
