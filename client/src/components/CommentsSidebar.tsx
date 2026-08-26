import React, { useState, useEffect, useRef } from 'react';
import { X, Send, Trash2, CheckCircle2, MessageSquare, CornerDownRight } from 'lucide-react';
import { useStore } from '../store/useStore';
import axios from 'axios';

interface Reply {
  _id: string;
  authorId: {
    _id: string;
    username: string;
    email: string;
  } | string;
  username: string;
  text: string;
  createdAt: string;
}

interface Comment {
  _id: string;
  authorId: {
    _id: string;
    username: string;
    email: string;
  } | string;
  username: string;
  blockId?: string;
  selectedText?: string;
  content: string;
  resolved: boolean;
  replies: Reply[];
  createdAt: string;
}

interface CommentsSidebarProps {
  documentId: string;
  currentUserRole: string;
  activeSelection?: string;
  onCommentCreated?: () => void;
  onClose: () => void;
}

export default function CommentsSidebar({ documentId, currentUserRole, activeSelection, onCommentCreated, onClose }: CommentsSidebarProps) {
  const [comments, setComments] = useState<Comment[]>([]);
  const [newCommentText, setNewCommentText] = useState('');
  const [replyTexts, setReplyTexts] = useState<{ [commentId: string]: string }>({});
  const [showResolved, setShowResolved] = useState(false);
  const { user, token } = useStore();
  const commentsEndRef = useRef<HTMLDivElement>(null);

  const isViewer = currentUserRole === 'viewer';

  const fetchComments = async () => {
    try {
      const res = await axios.get(`http://localhost:5000/api/comments/${documentId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setComments(res.data);
    } catch (err) {
      console.error('Failed to fetch comments:', err);
    }
  };

  useEffect(() => {
    if (token && documentId) {
      fetchComments();
    }
  }, [documentId, token]);

  const handleCreateComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCommentText.trim() || isViewer) return;

    try {
      const res = await axios.post(
        'http://localhost:5000/api/comments',
        {
          documentId,
          content: newCommentText,
          selectedText: activeSelection || undefined
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setComments((prev) => [res.data, ...prev]);
      setNewCommentText('');
      if (onCommentCreated) onCommentCreated();
    } catch (err) {
      console.error('Failed to create comment:', err);
    }
  };

  const handleCreateReply = async (commentId: string) => {
    const text = replyTexts[commentId];
    if (!text?.trim() || isViewer) return;

    try {
      const res = await axios.post(
        `http://localhost:5000/api/comments/${commentId}/reply`,
        { text },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      // Replace comment in list with updated version
      setComments((prev) => prev.map((c) => (c._id === commentId ? res.data : c)));
      setReplyTexts((prev) => ({ ...prev, [commentId]: '' }));
    } catch (err) {
      console.error('Failed to add reply:', err);
    }
  };

  const handleResolveComment = async (commentId: string, currentStatus: boolean) => {
    if (isViewer) return;
    try {
      const res = await axios.patch(
        `http://localhost:5000/api/comments/${commentId}/resolve`,
        { resolved: !currentStatus },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setComments((prev) => prev.map((c) => (c._id === commentId ? res.data : c)));
    } catch (err) {
      console.error('Failed to resolve comment:', err);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!window.confirm('Delete this comment thread forever?')) return;
    try {
      await axios.delete(`http://localhost:5000/api/comments/${commentId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setComments((prev) => prev.filter((c) => c._id !== commentId));
    } catch (err) {
      console.error('Failed to delete comment:', err);
    }
  };

  const filteredComments = comments.filter((c) => c.resolved === showResolved);

  return (
    <div className="flex h-full w-80 flex-col border-l border-theme bg-theme-secondary shadow-2xl animate-in slide-in-from-right duration-300 transition-colors duration-300">
      <div className="flex items-center justify-between border-b border-theme px-4 py-4">
        <div className="flex items-center space-x-2">
          <MessageSquare className="h-5 w-5 text-theme-accent" />
          <h2 className="text-sm font-black uppercase tracking-widest text-theme-primary">
            Comments
          </h2>
        </div>
        <button onClick={onClose} className="rounded-full p-1.5 hover:bg-theme-tertiary transition-colors">
          <X className="h-4 w-4 text-theme-secondary" />
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="flex border-b border-theme text-xs font-bold uppercase tracking-wider">
        <button
          onClick={() => setShowResolved(false)}
          className={`flex-1 py-3 text-center transition-colors border-b-2 ${
            !showResolved
              ? 'border-theme-accent text-theme-accent'
              : 'border-transparent text-theme-muted hover:text-theme-secondary'
          }`}
        >
          Active
        </button>
        <button
          onClick={() => setShowResolved(true)}
          className={`flex-1 py-3 text-center transition-colors border-b-2 ${
            showResolved
              ? 'border-theme-accent text-theme-accent'
              : 'border-transparent text-theme-muted hover:text-theme-secondary'
          }`}
        >
          Resolved
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {filteredComments.map((comment) => {
          const isCommentAuthor =
            (typeof comment.authorId === 'string' && comment.authorId === user?._id) ||
            (typeof comment.authorId === 'object' && comment.authorId?._id === user?._id);
          const isDocOwner = currentUserRole === 'owner';
          const canDelete = isCommentAuthor || isDocOwner;

          return (
            <div key={comment._id} className="rounded-xl border border-theme bg-theme-tertiary p-4 space-y-3 relative shadow-sm">
              {/* Comment Header */}
              <div className="flex items-start justify-between">
                <div>
                  <span className="text-xs font-black text-theme-primary uppercase tracking-tight block">
                    {comment.username}
                  </span>
                  <span className="text-[10px] text-theme-muted font-bold">
                    {new Date(comment.createdAt).toLocaleDateString()} at {new Date(comment.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                
                <div className="flex items-center space-x-1">
                  {!isViewer && (
                    <button
                      onClick={() => handleResolveComment(comment._id, comment.resolved)}
                      title={comment.resolved ? "Reopen comment" : "Resolve comment"}
                      className={`rounded p-1 hover:bg-theme-secondary transition-all ${
                        comment.resolved ? 'text-green-500' : 'text-theme-muted hover:text-green-500'
                      }`}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                    </button>
                  )}
                  {canDelete && (
                    <button
                      onClick={() => handleDeleteComment(comment._id)}
                      title="Delete comment thread"
                      className="rounded p-1 text-theme-muted hover:text-red-500 hover:bg-theme-secondary transition-all"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Range context highlight blockquote */}
              {comment.selectedText && (
                <div className="border-l-2 border-theme-accent bg-theme-secondary/40 px-3 py-1.5 text-xs text-theme-muted italic line-clamp-3">
                  "{comment.selectedText}"
                </div>
              )}

              {/* Root Content */}
              <p className="text-sm text-theme-secondary leading-relaxed break-words">{comment.content}</p>

              {/* Replies */}
              {comment.replies.length > 0 && (
                <div className="mt-3 pt-3 border-t border-theme/60 space-y-3">
                  {comment.replies.map((reply) => (
                    <div key={reply._id} className="flex items-start space-x-2 pl-1">
                      <CornerDownRight className="h-3.5 w-3.5 text-theme-muted mt-0.5 shrink-0" />
                      <div className="flex-1 overflow-hidden">
                        <div className="flex items-baseline space-x-2">
                          <span className="text-[10px] font-black text-theme-primary uppercase tracking-tight">
                            {reply.username}
                          </span>
                          <span className="text-[8px] text-theme-muted font-bold">
                            {new Date(reply.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <p className="text-xs text-theme-muted mt-0.5 break-words">{reply.text}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Inline Reply Form */}
              {!isViewer && !comment.resolved && (
                <div className="mt-3 flex items-center space-x-2 border-t border-theme/50 pt-3">
                  <input
                    type="text"
                    placeholder="Reply..."
                    className="flex-1 rounded-lg border border-theme bg-theme-secondary px-3 py-1.5 text-xs focus:border-theme-accent outline-none text-theme-primary"
                    value={replyTexts[comment._id] || ''}
                    onChange={(e) =>
                      setReplyTexts((prev) => ({ ...prev, [comment._id]: e.target.value }))
                    }
                    onKeyDown={(e) => e.key === 'Enter' && handleCreateReply(comment._id)}
                  />
                  <button
                    onClick={() => handleCreateReply(comment._id)}
                    className="rounded-lg bg-theme-accent-light p-1.5 text-theme-accent hover:bg-theme-accent hover:text-white transition-all active:scale-95"
                  >
                    <Send className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>
          );
        })}

        {filteredComments.length === 0 && (
          <div className="flex flex-col items-center justify-center py-12 text-center text-theme-muted">
            <MessageSquare className="h-10 w-10 opacity-30 mb-2" />
            <p className="text-xs font-bold uppercase tracking-wider italic">No {showResolved ? 'resolved' : 'active'} comments.</p>
          </div>
        )}
      </div>

      {/* General Add Comment Form (Bottom) */}
      {!isViewer && !showResolved && (
        <form onSubmit={handleCreateComment} className="border-t border-theme p-4 space-y-2">
          {activeSelection && (
            <div className="flex items-center justify-between rounded-lg bg-theme-accent/10 px-3 py-1.5 text-[10px] text-theme-secondary border border-theme-accent/20">
              <span className="truncate flex-1 font-mono">Commenting on: "{activeSelection}"</span>
              {onCommentCreated && (
                <button
                  type="button"
                  onClick={onCommentCreated}
                  className="ml-2 text-theme-muted hover:text-theme-primary cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          )}
          <div className="flex items-center space-x-2">
            <input
              type="text"
              placeholder={activeSelection ? "Add inline comment..." : "Add document comment..."}
              className="flex-1 rounded-xl border border-theme bg-theme-tertiary px-4 py-2.5 text-sm focus:bg-theme-secondary focus:border-theme-accent focus:ring-4 focus:ring-theme-accent/10 outline-none transition-all"
              value={newCommentText}
              onChange={(e) => setNewCommentText(e.target.value)}
            />
            <button
              type="submit"
              className="rounded-xl bg-theme-accent p-2.5 text-white hover:bg-blue-700 transition-all shadow-lg shadow-blue-600/20 active:scale-95 cursor-pointer"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
