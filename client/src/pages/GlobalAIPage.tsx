import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Send, Sparkles, Plus, Trash2, Bot, User, Paperclip, X, Menu, FileText, Image as ImageIcon } from 'lucide-react';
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
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isDragging, setIsDragging] = useState(false);

  const { token } = useStore();
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isInitializingRef = useRef(false);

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
        // Automatically create a default global chat if none exist (lock to prevent double-initialization)
        if (!isInitializingRef.current) {
          isInitializingRef.current = true;
          await handleCreateSession();
          isInitializingRef.current = false;
        }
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
      console.error('Failed to create new chat session:', err);
    }
  };

  // 4. Delete the active global chat session
  const handleDeleteSession = async () => {
    if (!activeSessionId || !token) return;
    if (!window.confirm('Are you sure you want to delete this chat session?')) return;

    try {
      await axios.delete(`http://localhost:5000/api/ai/chats/${activeSessionId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const updatedSessions = sessions.filter((s) => s._id !== activeSessionId);
      setSessions(updatedSessions);
      setMessages([]);
      setSelectedFile(null);
      setFilePreview(null);

      if (updatedSessions.length > 0) {
        setActiveSessionId(updatedSessions[0]._id);
      } else {
        setActiveSessionId(null);
      }
    } catch (err) {
      console.error('Failed to delete chat session:', err);
    }
  };

  // 5. Handle file selection changes
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Check size limit client-side (10MB)
    const limitBytes = 10 * 1024 * 1024;
    if (file.size > limitBytes) {
      alert(`The attached file "${file.name}" exceeds the 10MB size limit. Please choose a smaller attachment.`);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setSelectedFile(file);

    // If image, create a local preview URL
    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = (event) => {
        setFilePreview(event.target?.result as string);
      };
      reader.readAsDataURL(file);
    } else {
      setFilePreview(null); // PDFs won't show visual previews
    }
  };

  // Clear selected file helper
  const handleClearFile = () => {
    setSelectedFile(null);
    setFilePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // Drag-and-drop file upload handlers
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      const limitBytes = 10 * 1024 * 1024;
      if (file.size > limitBytes) {
        alert(`The attached file "${file.name}" exceeds the 10MB size limit. Please choose a smaller attachment.`);
        return;
      }
      setSelectedFile(file);
      if (file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = (event) => setFilePreview(event.target?.result as string);
        reader.readAsDataURL(file);
      } else {
        setFilePreview(null);
      }
    }
  };

  // 6. Submit a message with SSE streaming
  const handleAskAI = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || !activeSessionId || !token || loading) return;

    const question = inputText;
    setInputText('');
    setLoading(true);

    // Optimistically insert user's message including file attachment indicator
    const userMsg: ChatMessage = {
      sender: 'user',
      text: selectedFile
        ? `[File Attachment: ${selectedFile.name}] ${question}`
        : question
    };
    setMessages((prev) => [...prev, userMsg]);

    // Append placeholder for streaming AI response
    const aiPlaceholder: ChatMessage = { sender: 'ai', text: '', isStreaming: true };
    setMessages((prev) => [...prev, aiPlaceholder]);

    try {
      const formData = new FormData();
      formData.append('question', question);
      if (selectedFile) {
        formData.append('file', selectedFile);
      }

      // Clear selection immediately on submit
      handleClearFile();

      // Submit route
      const response = await fetch(`http://localhost:5000/api/ai/chats/${activeSessionId}/ask`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`
        },
        body: formData
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'Server responded with an error');
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let aiText = '';

      if (reader) {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;

          const chunk = decoder.decode(value);
          const lines = chunk.split('\n');

          for (const line of lines) {
            if (line.startsWith('data: ')) {
              const dataText = line.substring(6).trim();
              if (dataText === '[DONE]') continue;

              try {
                const parsed = JSON.parse(dataText);
                if (parsed && typeof parsed === 'object' && 'text' in parsed) {
                  aiText += parsed.text;
                } else {
                  aiText += parsed;
                }
              } catch {
                aiText += dataText;
              }

              // Update the streaming message text
              setMessages((prev) =>
                prev.map((msg, idx) =>
                  idx === prev.length - 1 ? { ...msg, text: aiText } : msg
                )
              );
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

  // Helper parser to format Markdown styles inside bubbles
  const formatMessageText = (text: string) => {
    if (!text) return '';

    // Split code blocks: ```code```
    const parts = text.split(/(```[\s\S]*?```)/g);

    return parts.map((part, index) => {
      if (part.startsWith('```') && part.endsWith('```')) {
        const codeLines = part.slice(3, -3).trim();
        const lineBreakIndex = codeLines.indexOf('\n');
        const lang = lineBreakIndex !== -1 ? codeLines.substring(0, lineBreakIndex).trim() : '';
        const code = lineBreakIndex !== -1 ? codeLines.substring(lineBreakIndex + 1) : codeLines;

        return (
          <div key={index} className="my-3 rounded-xl border border-theme overflow-hidden bg-slate-950 font-mono text-[11px] text-slate-200">
            <div className="flex items-center justify-between bg-slate-900 px-4 py-2 border-b border-theme/30 text-[10px] uppercase font-black text-theme-muted tracking-wider">
              <span>{lang || 'Code'}</span>
              <button
                onClick={() => navigator.clipboard.writeText(code)}
                type="button"
                className="hover:text-white transition-colors cursor-pointer text-[10px] font-bold"
              >
                Copy
              </button>
            </div>
            <pre className="p-4 overflow-x-auto whitespace-pre">
              <code>{code}</code>
            </pre>
          </div>
        );
      }

      // Format bold (**text**) and inline code (`code`) and lists
      const lines = part.split('\n');
      return (
        <div key={index} className="space-y-1">
          {lines.map((line, lineIdx) => {
            const isList = line.trim().startsWith('- ') || line.trim().startsWith('* ');
            const cleanLine = isList ? line.trim().substring(2) : line;

            // Parse bold tags **bold**
            const boldParts = cleanLine.split(/(\*\*.*?\*\*)/g);
            const parsedLine = boldParts.map((bPart, bIdx) => {
              if (bPart.startsWith('**') && bPart.endsWith('**')) {
                return <strong key={bIdx} className="font-extrabold">{bPart.slice(2, -2)}</strong>;
              }
              // Parse inline code `code`
              const codeParts = bPart.split(/(`.*?`)/g);
              return codeParts.map((cPart, cIdx) => {
                if (cPart.startsWith('`') && cPart.endsWith('`')) {
                  return <code key={cIdx} className="rounded bg-theme-tertiary px-1.5 py-0.5 font-mono text-[10px] text-purple-400 border border-theme">{cPart.slice(1, -1)}</code>;
                }
                return cPart;
              });
            });

            if (isList) {
              return (
                <div key={lineIdx} className="flex items-start space-x-2 pl-3 my-0.5">
                  <span className="text-purple-500 mt-1 shrink-0">•</span>
                  <span>{parsedLine}</span>
                </div>
              );
            }

            return (
              <span key={lineIdx} className="block min-h-[1.2em]">
                {parsedLine}
              </span>
            );
          })}
        </div>
      );
    });
  };

  const activeSession = sessions.find((s) => s._id === activeSessionId);

  return (
    <div className="flex h-[calc(100vh-100px)] w-full overflow-hidden rounded-2xl border border-theme bg-theme-secondary shadow-theme-lg transition-colors duration-300">

      {/* Sidebar: Chats Selector (collapsable) */}
      <div className={`transition-all duration-300 ease-in-out flex flex-col bg-theme-tertiary/20 ${isSidebarOpen ? 'w-64 border-r border-theme opacity-100' : 'w-0 border-r-0 opacity-0 overflow-hidden'
        }`}>
        <div className="flex items-center justify-between border-b border-theme p-4 min-w-[240px]">
          <span className="text-[10px] font-black uppercase tracking-wider text-theme-muted">
            Global Assistants
          </span>
          <button
            onClick={handleCreateSession}
            title="Create New Chat"
            className="rounded p-1.5 hover:bg-theme-tertiary text-theme-secondary hover:text-purple-500 transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1 min-w-[240px]">
          {sessions.map((s) => (
            <button
              key={s._id}
              onClick={() => {
                setActiveSessionId(s._id);
                handleClearFile();
              }}
              className={`w-full text-left text-xs rounded-xl px-3.5 py-3 transition-all truncate flex items-center justify-between cursor-pointer border ${s._id === activeSessionId
                  ? 'bg-purple-500/10 border-purple-500/35 text-purple-400 font-extrabold shadow-sm'
                  : 'border-transparent hover:bg-theme-tertiary/60 text-theme-primary'
                }`}
            >
              <span className="truncate flex-1">{s.title}</span>
              {s._id === activeSessionId && (
                <span className="h-2 w-2 rounded-full bg-purple-500 shadow-[0_0_8px_rgba(168,85,247,0.5)] animate-pulse shrink-0 ml-2" />
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Main Chat Container */}
      <div
        className="flex flex-1 flex-col bg-theme-secondary relative"
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {/* Drag-and-drop backdrop overlay */}
        {isDragging && (
          <div className="absolute inset-0 bg-theme-accent/5 backdrop-blur-[2px] border-2 border-dashed border-theme-accent z-50 flex items-center justify-center pointer-events-none rounded-2xl m-4">
            <div className="bg-theme-secondary/95 border border-theme p-6 rounded-2xl shadow-xl flex flex-col items-center space-y-3">
              <Paperclip className="h-8 w-8 text-theme-accent animate-bounce" />
              <p className="text-xs font-black text-theme-primary uppercase tracking-wider">Drop file to attach</p>
            </div>
          </div>
        )}

        {/* Chat Header */}
        <div className="flex items-center justify-between border-b border-theme px-6 py-4">
          <div className="flex items-center">
            {/* Sidebar toggle button */}
            <button
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              title={isSidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
              className="mr-3 rounded-lg p-1.5 hover:bg-theme-tertiary text-theme-secondary transition-colors cursor-pointer"
            >
              <Menu className="h-4.5 w-4.5" />
            </button>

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
                You can also attach **images** or **PDFs (up to 10MB)** or drag them here to analyze.
              </p>
            </div>
          ) : (
            messages.map((msg, index) => {
              const isAI = msg.sender === 'ai';

              return (
                <div key={index} className={`flex space-x-3.5 ${isAI ? 'items-start animate-in slide-in-from-left-2 duration-150' : 'items-start flex-row-reverse space-x-reverse animate-in slide-in-from-right-2 duration-150'}`}>
                  <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-xs shadow-sm ${isAI ? 'bg-purple-500/10 border-purple-500/20 text-purple-500' : 'bg-purple-500/10 border-purple-500/20 text-purple-500'
                    }`}>
                    {isAI ? <Bot className="h-4.5 w-4.5" /> : <User className="h-4.5 w-4.5" />}
                  </div>

                  <div className={`flex flex-col max-w-[75%] ${isAI ? 'items-start' : 'items-end'}`}>
                    <span className="text-[9px] font-black text-theme-muted uppercase tracking-tighter mb-0.5">
                      {isAI ? 'AI Assistant' : 'You'}
                    </span>

                    <div className={`px-4.5 py-3 text-xs leading-relaxed shadow-sm break-words whitespace-pre-wrap ${isAI
                        ? 'bg-theme-tertiary text-theme-primary border border-theme rounded-2xl rounded-tl-none'
                        : 'bg-purple-600 text-white rounded-2xl rounded-tr-none font-medium'
                      }`}>
                      {isAI ? (
                        <>
                          {formatMessageText(msg.text) || (msg.isStreaming ? 'Thinking...' : '')}
                          {msg.isStreaming && <span className="inline-block h-2 w-2 animate-ping rounded-full bg-purple-400 ml-1.5" />}
                        </>
                      ) : (
                        (() => {
                          const match = msg.text.match(/^\[File Attachment:\s*(.*?)\]\s*(.*)$/);
                          if (match) {
                            const fileName = match[1];
                            const questionText = match[2];
                            const isImage = /\.(png|jpe?g|webp|gif|svg)$/i.test(fileName);

                            return (
                              <div className="space-y-2">
                                <div className="inline-flex items-center space-x-1.5 bg-black/20 rounded-lg px-2.5 py-1.5 w-fit border border-white/5 text-[10px] font-bold">
                                  {isImage ? (
                                    <ImageIcon className="h-3.5 w-3.5 text-purple-200" />
                                  ) : (
                                    <FileText className="h-3.5 w-3.5 text-purple-200" />
                                  )}
                                  <span className="truncate max-w-[180px] text-purple-100">{fileName}</span>
                                </div>

                                {isImage && filePreview && (
                                  <div className="mt-1 max-w-[180px] rounded-lg overflow-hidden border border-white/10 shadow">
                                    <img src={filePreview} alt="Attached Preview" className="max-h-24 w-auto object-cover" />
                                  </div>
                                )}

                                <div className="leading-relaxed">{questionText}</div>
                              </div>
                            );
                          }
                          return msg.text;
                        })()
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input Form with Attachment Tray */}
        <form onSubmit={handleAskAI} className="border-t border-theme p-4 space-y-3 bg-theme-secondary">

          {/* Selected File Preview Capsule (slide up transition) */}
          {selectedFile && (
            <div className="flex items-center space-x-2 bg-theme-tertiary border border-theme rounded-xl px-3 py-1.5 w-fit shadow-sm animate-in slide-in-from-bottom-2 duration-200">
              {filePreview ? (
                <img src={filePreview} alt="upload preview" className="h-8 w-8 object-cover rounded-lg" />
              ) : (
                <FileText className="h-4 w-4 text-purple-500" />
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
                className="rounded-full p-1 hover:bg-theme-secondary text-theme-muted hover:text-red-500 transition-colors cursor-pointer"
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
              className="flex-1 rounded-xl border border-theme bg-theme-tertiary px-4 py-2.5 text-xs focus:bg-theme-secondary focus:border-purple-500 focus:ring-4 focus:ring-purple-500/10 outline-none transition-all text-theme-primary"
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
