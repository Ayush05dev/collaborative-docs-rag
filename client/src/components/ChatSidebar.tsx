import React, { useState, useEffect, useRef } from 'react';
import { Send, X, Pencil, Trash2, Check } from 'lucide-react';
import { getSocket } from '../socket';
import { useStore } from '../store/useStore';
import axios from 'axios';

interface Message {
  _id: string;
  userId: string;
  username: string;
  text: string;
  isEdited: boolean;
  createdAt: string;
}

interface ChatSidebarProps {
  documentId: string;
  onClose: () => void;
}

export default function ChatSidebar({ documentId, onClose }: ChatSidebarProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const { user, token } = useStore();
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    const fetchHistory = async () => {
      try {
        const res = await axios.get(`http://localhost:5000/api/docs/${documentId}/messages`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        setMessages(res.data);
      } catch (err) {
        console.error('Failed to fetch chat history:', err);
      }
    };
    fetchHistory();

    const socket = getSocket();
    if (!socket) return;

    const handleReceiveMessage = (msg: Message) => {
      setMessages((prev) => [...prev, msg]);
    };

    const handleMessageEdited = (updatedMsg: Message) => {
      setMessages((prev) => prev.map(m => m._id === updatedMsg._id ? updatedMsg : m));
    };

    const handleMessageDeleted = (messageId: string) => {
      setMessages((prev) => prev.filter(m => m._id !== messageId));
    };

    socket.on('receive_message', handleReceiveMessage);
    socket.on('message_edited', handleMessageEdited);
    socket.on('message_deleted', handleMessageDeleted);

    return () => {
      socket.off('receive_message', handleReceiveMessage);
      socket.off('message_edited', handleMessageEdited);
      socket.off('message_deleted', handleMessageDeleted);
    };
  }, [documentId, token]);

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;

    const socket = getSocket();
    if (socket) {
      socket.emit('send_message', { text: inputText });
      setInputText('');
    }
  };

  const startEditing = (msg: Message) => {
    setEditingMessageId(msg._id);
    setEditText(msg.text);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editText.trim() || !editingMessageId) return;

    const socket = getSocket();
    if (socket) {
      socket.emit('edit_message', { messageId: editingMessageId, text: editText });
      setEditingMessageId(null);
      setEditText('');
    }
  };

  const handleDeleteMessage = (messageId: string) => {
    if (!window.confirm('Are you sure you want to delete this message?')) return;
    
    const socket = getSocket();
    if (socket) {
      socket.emit('delete_message', { messageId });
    }
  };

  return (
    <div className="flex h-full w-80 flex-col border-l border-theme bg-theme-secondary shadow-2xl animate-in slide-in-from-right duration-300 transition-colors duration-300">
      <div className="flex items-center justify-between border-b border-theme px-4 py-4">
        <h2 className="text-sm font-black uppercase tracking-widest text-theme-primary">
            Collaborators
        </h2>
        <button onClick={onClose} className="rounded-full p-1.5 hover:bg-theme-tertiary transition-colors">
          <X className="h-4 w-4 text-theme-secondary" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.map((msg) => {
          const isMe = String(msg.userId) === String(user?._id);
          const isEditing = editingMessageId === msg._id;

          return (
            <div key={msg._id} className={`group flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
              <div className="flex items-center space-x-1 mb-1">
                {!isMe && <span className="text-[10px] font-black text-theme-muted uppercase tracking-tighter">{msg.username}</span>}
              </div>
              
              <div className="relative flex items-center max-w-[90%]">
                {isMe && !isEditing && (
                  <div className="mr-2 flex space-x-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button onClick={() => startEditing(msg)} className="p-1 text-theme-muted hover:text-theme-accent rounded">
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button onClick={() => handleDeleteMessage(msg._id)} className="p-1 text-theme-muted hover:text-red-500 rounded">
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                )}

                {isEditing ? (
                  <form onSubmit={handleSaveEdit} className="flex items-center space-x-1">
                    <input 
                      autoFocus
                      className="rounded-lg border border-theme-accent bg-transparent px-2 py-1 text-sm outline-none focus:ring-2 focus:ring-theme-accent/20 text-theme-primary"
                      value={editText}
                      onChange={(e) => setEditText(e.target.value)}
                    />
                    <button type="submit" className="p-1 text-green-500 hover:bg-green-500/10 rounded">
                      <Check className="h-4 w-4" />
                    </button>
                    <button onClick={() => setEditingMessageId(null)} className="p-1 text-red-500 hover:bg-red-500/10 rounded">
                      <X className="h-4 w-4" />
                    </button>
                  </form>
                ) : (
                  <div className={`rounded-2xl px-4 py-2 text-sm shadow-sm ${
                    isMe ? 'bg-theme-accent text-white rounded-tr-none shadow-blue-600/20' : 'bg-theme-tertiary text-theme-primary rounded-tl-none'
                  }`}>
                    {msg.text}
                  </div>
                )}
              </div>

              <div className="mt-1 flex items-center space-x-1.5 text-[9px] font-bold text-theme-muted uppercase tracking-tight">
                <span>{new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                {msg.isEdited && <span>• EDITED</span>}
              </div>
            </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>

      <form onSubmit={handleSendMessage} className="border-t border-theme p-4">
        <div className="flex items-center space-x-2">
          <input
            type="text"
            placeholder="Write a message..."
            className="flex-1 rounded-xl border border-theme bg-theme-tertiary px-4 py-2.5 text-sm focus:bg-theme-secondary focus:border-theme-accent focus:ring-4 focus:ring-theme-accent/10 outline-none transition-all"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
          />
          <button 
            type="submit"
            className="rounded-xl bg-theme-accent p-2.5 text-white hover:bg-blue-700 transition-all shadow-lg shadow-blue-600/20 active:scale-95"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </form>
    </div>
  );
}
