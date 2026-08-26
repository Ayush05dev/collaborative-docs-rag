import { useEffect, useState, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { useStore } from '../store/useStore';
import { initSocket, disconnectSocket } from '../socket';
import Editor from '../components/Editor';
import Header from '../components/Header';
import ChatSidebar from '../components/ChatSidebar';
import CommentsSidebar from '../components/CommentsSidebar';
import AISidebar from '../components/AISidebar';

interface ContentRestoredEvent {
  content: string;
  previousContent: string;
  restoredFrom: string;
  restoredBy: string;
  timestamp: string;
}

export default function EditorPage() {
  const { id } = useParams<{ id: string }>();
  const [doc, setDoc] = useState<any>(null);
  const [showChat, setShowChat] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const [showAI, setShowAI] = useState(false);
  const [activeSelection, setActiveSelection] = useState('');
  const [contentKey, setContentKey] = useState(0);
  const [restoredContent, setRestoredContent] = useState<string | null>(null);
  const showChatRef = useRef(showChat);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    const handleSelection = () => {
      const selection = window.getSelection();
      const text = selection ? selection.toString().trim() : '';
      
      const activeElement = document.activeElement;
      // Do not clear the selection if focus shifted to comment input/textarea fields
      if (!text && activeElement && (activeElement.tagName === 'INPUT' || activeElement.tagName === 'TEXTAREA')) {
        return;
      }

      if (text && selection?.anchorNode) {
        const anchorElement = selection.anchorNode.nodeType === Node.TEXT_NODE 
          ? selection.anchorNode.parentElement 
          : selection.anchorNode as Element;
        
        const isInsideEditor = anchorElement && (
          anchorElement.closest('.bn-editor') || 
          anchorElement.closest('.bn-container') || 
          anchorElement.closest('[contenteditable="true"]')
        );
        
        if (isInsideEditor) {
          setActiveSelection(text);
          return;
        }
      }

      if (!text) {
        setActiveSelection('');
      }
    };
    document.addEventListener('selectionchange', handleSelection);
    return () => document.removeEventListener('selectionchange', handleSelection);
  }, []);

  useEffect(() => {
    showChatRef.current = showChat;
  }, [showChat]);

  const { token, user } = useStore();
  const navigate = useNavigate();

  const handleContentRestored = useCallback((data: ContentRestoredEvent) => {
    setRestoredContent(data.content);
    setContentKey(prev => prev + 1);
  }, []);

  useEffect(() => {
    if (!id || !token || !user) return;

    const socket = initSocket(token);
    socket.emit('connection_ready');
    socket.emit('join_document', id);

    const onMessage = (msg: any) => {
        if (!showChatRef.current && String(msg.userId) !== String(user._id)) {
            setUnreadCount(prev => prev + 1);
        }
    };

    socket.on('receive_message', onMessage);

    const fetchDoc = async () => {
      try {
        const res = await axios.get(`http://localhost:5000/api/docs/${id}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        setDoc(res.data.doc);
      } catch (err) {
        console.error(err);
        navigate('/');
      }
    };
    fetchDoc();

    const fetchCollabs = async () => {
      try {
        const res = await axios.get(`http://localhost:5000/api/docs/${id}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        setDoc((prev: any) => prev ? { 
            ...prev, 
            collaborators: res.data.doc.collaborators,
            roles: res.data.doc.roles 
        } : prev);
      } catch (err) {
        console.error('Failed to re-fetch collabs:', err);
      }
    };

    const onTitleUpdated = ({ title }: { title: string }) => {
      setDoc((prev: any) => prev ? { ...prev, title } : prev);
    };

    const onRoleUpdated = ({ userId: targetUserId, role }: { userId: string, role: string }) => {
        setDoc((prev: any) => {
            if (!prev) return prev;
            const newRoles = (prev.roles || []).map((r: any) => 
                String(r.userId) === String(targetUserId) ? { ...r, role } : r
            );
            return { ...prev, roles: newRoles };
        });
    };

    const onCollaboratorRemoved = ({ userId: removedId }: { userId: string }) => {
      if (user && String(user._id) === String(removedId)) {
          alert('You have been removed from this document.');
          navigate('/');
      } else {
          setDoc((prev: any) => prev ? { 
              ...prev, 
              collaborators: prev.collaborators.filter((c: any) => String(c._id) !== String(removedId)),
              roles: (prev.roles || []).filter((r: any) => String(r.userId) !== String(removedId))
          } : prev);
      }
    };

    socket.on('title_updated', onTitleUpdated);
    socket.on('role_updated', onRoleUpdated);
    socket.on('collaborator_removed', onCollaboratorRemoved);
    socket.on('invitation_responded', () => {
        fetchCollabs();
    });

    return () => {
      socket.off('title_updated', onTitleUpdated);
      socket.off('role_updated', onRoleUpdated);
      socket.off('collaborator_removed', onCollaboratorRemoved);
      socket.off('invitation_responded');
      socket.off('receive_message', onMessage);
      socket.emit('leave_document');
      disconnectSocket();
    };
  }, [id, token, user, navigate, handleContentRestored]);

  if (!doc) return <div className="flex h-screen items-center justify-center text-theme-secondary">Loading...</div>;

  const currentUserRole = (String(doc.owner) === String(user?._id)) ? 'owner' : (doc.roles?.find((r: any) => String(r.userId) === String(user?._id))?.role || 'viewer');
  const isOwner = String(doc.owner) === String(user?._id);

  const toggleChat = () => {
      if (!showChat) {
        setUnreadCount(0);
        setShowComments(false);
        setShowAI(false);
      }
      setShowChat(!showChat);
  };

  const toggleComments = () => {
      if (!showComments) {
        setShowChat(false);
        setShowAI(false);
      }
      setShowComments(!showComments);
  };

  const toggleAI = () => {
      if (!showAI) {
        setShowChat(false);
        setShowComments(false);
      }
      setShowAI(!showAI);
  };

  return (
    <div className="flex h-screen flex-col bg-theme-primary overflow-hidden transition-colors duration-300">
      <Header 
        type="editor" 
        docTitle={doc.title} 
        docOwner={doc} 
        docCollaborators={doc.collaborators}
        unreadMessages={unreadCount}
        onTitleChange={(newTitle) => setDoc({ ...doc, title: newTitle })}
        onCollaboratorsChange={(updatedDoc: any) => setDoc({ ...doc, collaborators: updatedDoc.collaborators, roles: updatedDoc.roles })}
        onChatToggle={toggleChat}
        onCommentsToggle={toggleComments}
        onAIToggle={toggleAI}
      />
      <div className="flex flex-1 overflow-hidden">
        <main className="flex-1 overflow-hidden p-6 lg:p-8 bg-theme-primary transition-all">
          <div className="mx-auto h-full max-w-4xl overflow-hidden rounded-2xl bg-theme-secondary shadow-[0_24px_48px_rgba(0,0,0,0.12)] border border-theme" key={`editor-${contentKey}`}>
            <Editor 
              documentId={id!} 
              role={currentUserRole}
              initialContent={restoredContent || undefined}
            />
          </div>
        </main>
        
        {/* Slide-In Chat Drawer */}
        <div className={`transition-all duration-300 ease-in-out h-full overflow-hidden border-l border-theme ${
          showChat ? 'w-80 opacity-100 translate-x-0' : 'w-0 opacity-0 translate-x-12 pointer-events-none'
        }`}>
          <ChatSidebar 
              documentId={id!} 
              onClose={() => setShowChat(false)} 
          />
        </div>

        {/* Slide-In Comments Drawer */}
        <div className={`transition-all duration-300 ease-in-out h-full overflow-hidden border-l border-theme ${
          showComments ? 'w-80 opacity-100 translate-x-0' : 'w-0 opacity-0 translate-x-12 pointer-events-none'
        }`}>
          <CommentsSidebar 
              documentId={id!} 
              currentUserRole={currentUserRole}
              activeSelection={activeSelection}
              onCommentCreated={() => setActiveSelection('')}
              onClose={() => setShowComments(false)} 
          />
        </div>

        {/* Slide-In AI Drawer */}
        <div className={`transition-all duration-300 ease-in-out h-full overflow-hidden border-l border-theme ${
          showAI ? 'w-80 opacity-100 translate-x-0' : 'w-0 opacity-0 translate-x-12 pointer-events-none'
        }`}>
          <AISidebar 
              documentId={id!} 
              onClose={() => setShowAI(false)} 
          />
        </div>
      </div>
    </div>
  );
}
