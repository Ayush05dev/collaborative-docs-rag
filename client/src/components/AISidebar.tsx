import React, { useState, useEffect, useRef } from 'react';
import { X, Send, Sparkles, Plus, Trash2, Bot, User, ChevronDown } from 'lucide-react';
import { useStore } from '../store/useStore';
import axios from 'axios';

interface ChatSession {
  _id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

interface ChatMessage {
  _id?: string;
  sender: 'user' | 'ai';
  text: string;
  timestamp?: string;
  isStreaming?: boolean;
}

interface AISidebarProps {
  documentId: string;
  onClose: () => void;
}

export default function AISidebar({ documentId, onClose }: AISidebarProps) {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  
  const { token } = useStore();
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const isInitializingRef = useRef(false);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Click outside to close dropdown listener
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowDropdown(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // 1. Fetch available chat sessions for the document
  const fetchSessions = async (selectFirst = false) => {
    if (!token) return;
    try {
      const res = await axios.get(`http://localhost:5000/api/ai/chats/document/${documentId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const chatSessions = res.data;
      setSessions(chatSessions);

      if (chatSessions.length > 0) {
        if (selectFirst || !activeSessionId) {
          setActiveSessionId(chatSessions[0]._id);
        }
      } else {
        // Automatically create a default chat session if none exist (lock to prevent double-initialization)
        if (!isInitializingRef.current) {
          isInitializingRef.current = true;
          await handleCreateSession('New Chat');
          isInitializingRef.current = false;
        }
      }
    } catch (err) {
      console.error('Failed to fetch chat sessions:', err);
    }
  };

  useEffect(() => {
    fetchSessions(true);
  }, [documentId, token]);

  // 2. Fetch messages for the active session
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

  // 3. Create a new chat session
  const handleCreateSession = async (title = 'New Chat') => {
    if (!token) return;
    try {
      const res = await axios.post(
        'http://localhost:5000/api/ai/chats',
        { documentId, title },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const newSession = res.data;
      setSessions((prev) => [newSession, ...prev]);
      setActiveSessionId(newSession._id);
      setMessages([]);
      setShowDropdown(false);
    } catch (err) {
      console.error('Failed to create session:', err);
    }
  };

  // 4. Delete the active session
  const handleDeleteSession = async () => {
    if (!activeSessionId || !token) return;
    if (!window.confirm('Are you sure you want to delete this chat session?')) return;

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
        // Force create a default new one
        await handleCreateSession('New Chat');
      }
    } catch (err) {
      console.error('Failed to delete chat session:', err);
    }
  };

  // 5. Ask question (stream response and update session state)
  const handleAskAI = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || loading || !activeSessionId) return;

    const userQuestion = inputText.trim();
    setInputText('');
    setLoading(true);

    const tempUserMsg: ChatMessage = { sender: 'user', text: userQuestion };
    const tempAiMsg: ChatMessage = { sender: 'ai', text: '', isStreaming: true };

    setMessages((prev) => [...prev, tempUserMsg, tempAiMsg]);

    try {
      const response = await fetch(`http://localhost:5000/api/ai/chats/${activeSessionId}/ask`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ question: userQuestion })
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `Server responded with status ${response.status}`);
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

      // Mark streaming complete
      setMessages((prev) =>
        prev.map((msg, idx) =>
          idx === prev.length - 1 ? { ...msg, isStreaming: false } : msg
        )
      );

      // Refresh session titles from DB (since the backend auto-renames "New Chat" sessions)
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
    <div className="flex h-full w-80 flex-col border-l border-theme bg-theme-secondary shadow-2xl animate-in slide-in-from-right duration-300 transition-colors duration-300">
      
      {/* Session Selector / Header */}
      <div className="flex items-center justify-between border-b border-theme px-4 py-3 relative">
        <div className="flex-1 min-w-0 mr-2" ref={dropdownRef}>
          <button
            onClick={() => setShowDropdown(!showDropdown)}
            className="flex items-center space-x-1.5 w-full text-left rounded-lg hover:bg-theme-tertiary px-2 py-1.5 transition-colors cursor-pointer text-theme-primary"
          >
            <Sparkles className="h-4 w-4 text-purple-500 shrink-0" />
            <span className="text-xs font-bold truncate max-w-[130px]">
              {activeSession ? activeSession.title : 'AI Assistant'}
            </span>
            <ChevronDown className="h-3 w-3 text-theme-muted shrink-0" />
          </button>

          {showDropdown && (
            <div className="absolute left-4 top-13 z-50 w-64 rounded-xl border border-theme bg-theme-secondary shadow-2xl p-1.5 space-y-0.5 animate-in fade-in slide-in-from-top-2 duration-150 max-h-60 overflow-y-auto">
              <div className="text-[10px] font-black text-theme-muted uppercase tracking-wider px-2.5 py-1">
                Chat History
              </div>
              {sessions.map((s) => (
                <button
                  key={s._id}
                  onClick={() => {
                    setActiveSessionId(s._id);
                    setShowDropdown(false);
                  }}
                  className={`w-full text-left text-xs rounded-lg px-2.5 py-2 transition-colors truncate block cursor-pointer ${
                    s._id === activeSessionId
                      ? 'bg-purple-600 text-white font-semibold'
                      : 'hover:bg-theme-tertiary text-theme-primary'
                  }`}
                >
                  {s.title}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center space-x-0.5 shrink-0">
          <button
            onClick={() => handleCreateSession('New Chat')}
            title="New Chat Session"
            className="rounded p-1.5 hover:bg-theme-tertiary text-theme-secondary transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            onClick={handleDeleteSession}
            title="Delete Active Chat"
            disabled={!activeSessionId}
            className="rounded p-1.5 hover:bg-theme-tertiary text-red-500 hover:text-red-600 transition-colors disabled:opacity-30 cursor-pointer"
          >
            <Trash2 className="h-4 w-4" />
          </button>
          <button
            onClick={onClose}
            className="rounded-full p-1.5 hover:bg-theme-tertiary transition-colors cursor-pointer"
          >
            <X className="h-4 w-4 text-theme-secondary" />
          </button>
        </div>
      </div>

      {/* Message Feed */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center p-6 space-y-3">
            <div className="h-10 w-10 rounded-full bg-purple-500/10 flex items-center justify-center border border-purple-500/20 text-purple-500 animate-bounce">
              <Bot className="h-5 w-5" />
            </div>
            <h3 className="text-xs font-bold text-theme-primary uppercase tracking-wider">
              AI Assistant Session
            </h3>
            <p className="text-[11px] text-theme-muted leading-relaxed">
              Ask me anything about your documents. I retain the context of our chat conversation history to answer follow-up queries contextually.
            </p>
          </div>
        ) : (
          messages.map((msg, index) => {
            const isAI = msg.sender === 'ai';

            return (
              <div key={index} className={`flex space-x-2.5 ${isAI ? 'items-start' : 'items-start flex-row-reverse space-x-reverse'}`}>
                <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border text-xs shadow-sm ${
                  isAI ? 'bg-purple-500/10 border-purple-500/20 text-purple-500' : 'bg-blue-500/10 border-blue-500/20 text-blue-500'
                }`}>
                  {isAI ? <Bot className="h-4 w-4" /> : <User className="h-4 w-4" />}
                </div>

                <div className="flex flex-col max-w-[80%]">
                  <span className="text-[9px] font-black text-theme-muted uppercase tracking-tighter mb-0.5">
                    {isAI ? 'AI Assistant' : 'You'}
                  </span>
                  
                  <div className={`rounded-xl px-4 py-2.5 text-xs leading-relaxed shadow-sm break-words whitespace-pre-wrap ${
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

      {/* Input Submit Box */}
      <form onSubmit={handleAskAI} className="border-t border-theme p-4">
        <div className="flex items-center space-x-2">
          <input
            type="text"
            placeholder="Ask AI about documents..."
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
  );
}
