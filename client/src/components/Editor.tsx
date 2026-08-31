import { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import * as Y from 'yjs';
import * as awarenessProtocol from 'y-protocols/awareness';
import { BlockNoteView } from '@blocknote/mantine';
import { useCreateBlockNote } from '@blocknote/react';
import '@blocknote/mantine/style.css';
import '@blocknote/core/fonts/inter.css';
import { getSocket } from '../socket';
import { useStore } from '../store/useStore';
import axios from 'axios';

interface EditorProps {
  documentId: string;
  role?: string;
  initialContent?: string;
}

function getUserColor(id: string) {
  const COLORS = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4'];
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = id.charCodeAt(i) + ((hash << 5) - hash);
  }
  return COLORS[Math.abs(hash) % COLORS.length];
}

class MockProvider {
  public awareness: any;
  public doc: any;
  public synced: boolean = true;
  private listeners: { [key: string]: Function[] } = {};

  constructor(doc: any, awareness: any) {
    this.doc = doc;
    this.awareness = awareness;
  }

  on(event: string, callback: Function) {
    if (!this.listeners[event]) this.listeners[event] = [];
    this.listeners[event].push(callback);
    if (event === 'sync') {
      setTimeout(() => callback(true), 0);
    }
  }

  off(event: string, callback: Function) {
    if (!this.listeners[event]) return;
    this.listeners[event] = this.listeners[event].filter(cb => cb !== callback);
  }

  emit(event: string, ...args: any[]) {
    if (this.listeners[event]) {
      this.listeners[event].forEach(cb => cb(...args));
    }
  }
}

export default function Editor({ documentId, role, initialContent }: EditorProps) {
  const { user, token, darkMode } = useStore();
  const socket = getSocket();

  const isEditable = role === 'owner' || role === 'editor';

  const [contentLoaded, setContentLoaded] = useState(false);
  const lastSavedContentRef = useRef<string>('');

  useEffect(() => {
    setContentLoaded(false);
  }, [token]);

  const yDoc = useMemo(() => new Y.Doc(), []);
  const yBlocks = yDoc.getXmlFragment('blocks');
  const awareness = useMemo(() => new awarenessProtocol.Awareness(yDoc), [yDoc]);
  const provider = useMemo(() => new MockProvider(yDoc, awareness), [yDoc, awareness]);

  const uploadFile = async (file: File) => {
    if (!token) throw new Error('Not authenticated');
    const formData = new FormData();
    formData.append('image', file);
    formData.append('documentId', documentId);

    const res = await axios.post('http://localhost:5000/api/assets/upload', formData, {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'multipart/form-data',
      },
    });

    return res.data.url;
  };

  const editor = useCreateBlockNote({
    collaboration: {
      fragment: yBlocks,
      user: {
        name: user?.username || 'Guest',
        color: getUserColor(user?._id || 'guest'),
      },
      provider: provider as any,
    },
    uploadFile,
  });

  const saveToDB = useCallback(async () => {
    if (!token || !contentLoaded) return;
    
    const content = JSON.stringify(editor.topLevelBlocks);
    if (content === lastSavedContentRef.current) return;
    lastSavedContentRef.current = content;
    
    try {
      await axios.put(`http://localhost:5000/api/docs/${documentId}/content`, 
        { content },
        { headers: { Authorization: `Bearer ${token}` }}
      );
    } catch (err) { 
      console.error('Save failed');
    }
  }, [token, documentId, editor.topLevelBlocks, contentLoaded]);

  useEffect(() => {
    if (!socket || !token || contentLoaded) return;

    const handleJoinedDocument = async ({ numUsers }: { numUsers: number }) => {
      const isFirst = numUsers <= 1;

      if (isFirst) {
        try {
          const res = await axios.get(`http://localhost:5000/api/docs/${documentId}`, {
            headers: { Authorization: `Bearer ${token}` }
          });
          const contentToLoad = initialContent || res.data.doc.content;
          if (contentToLoad) {
            try {
              const content = JSON.parse(contentToLoad);
              editor.replaceBlocks(editor.topLevelBlocks, content);
              lastSavedContentRef.current = JSON.stringify(content);
            } catch (e) { 
              console.error('Failed to parse content'); 
            }
          }
        } catch (err) { 
          console.error('Fetch error'); 
        }
      }
      setContentLoaded(true);
      provider.emit('sync', true);
    };

    socket.on('joined_document', handleJoinedDocument);
    socket.emit('join_document', documentId);

    return () => {
      socket.off('joined_document', handleJoinedDocument);
    };
  }, [socket, token, documentId, initialContent, editor, contentLoaded, provider]);

  useEffect(() => {
    if (!socket || !token || !contentLoaded) return;

    awareness.setLocalStateField('user', {
        name: user?.username || 'Guest',
        color: getUserColor(user?._id || 'guest'),
    });

    const onYUpdate = (update: Uint8Array) => {
      Y.applyUpdate(yDoc, new Uint8Array(update), 'remote');
    };
    socket.on('yjs_update', onYUpdate);

    const onAwarenessUpdate = (update: Uint8Array) => {
        awarenessProtocol.applyAwarenessUpdate(awareness, new Uint8Array(update), 'remote');
    };
    socket.on('awareness_update', onAwarenessUpdate);

    // Listen to local document updates and broadcast to peers
    const onLocalYUpdate = (update: Uint8Array, origin: any) => {
      if (origin !== 'remote' && origin !== 'initial') {
        socket.emit('yjs_update', update);
      }
    };
    yDoc.on('update', onLocalYUpdate);

    awareness.on('update', ({ added, updated, removed }: any, origin: any) => {
        if (origin !== 'remote') {
            const update = awarenessProtocol.encodeAwarenessUpdate(awareness, [...added, ...updated, ...removed]);
            socket.emit('awareness_update', update);
        }
    });

    socket.on('request_initial_state', ({ socketId }: { socketId: string }) => {
        const state = Y.encodeStateAsUpdate(yDoc);
        socket.emit('send_initial_state', { socketId, state });
    });

    socket.on('receive_initial_state', (state: Uint8Array) => {
        Y.applyUpdate(yDoc, new Uint8Array(state), 'initial');
        provider.emit('sync', true);
    });

    return () => {
      saveToDB();
      
      socket.off('yjs_update', onYUpdate);
      socket.off('awareness_update', onAwarenessUpdate);
      socket.off('request_initial_state');
      socket.off('receive_initial_state');
      yDoc.off('update', onLocalYUpdate);
    };
  }, [socket, yDoc, awareness, token, contentLoaded, saveToDB, user, provider]);

  // Automatically trigger debounced autosave to DB as user types
  useEffect(() => {
    if (!contentLoaded) return;

    let debounceTimeout: NodeJS.Timeout;
    
    const unsubscribe = editor.onChange(() => {
      clearTimeout(debounceTimeout);
      debounceTimeout = setTimeout(() => {
        saveToDB();
      }, 1500); // 1.5 seconds of idle time triggers autosave
    });

    return () => {
      clearTimeout(debounceTimeout);
      if (typeof unsubscribe === 'function') {
        unsubscribe();
      }
    };
  }, [editor, contentLoaded, saveToDB]);

  return (
    <div className="h-full w-full overflow-y-auto bg-theme-secondary p-12 transition-colors duration-300">
      <BlockNoteView 
        editor={editor} 
        theme={darkMode ? 'dark' : 'light'} 
        editable={isEditable}
        formattingToolbar={true} 
        slashMenu={true}
        emojiPicker={true}
      />
    </div>
  );
}
