import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { useStore } from '../store/useStore';
import { Plus, FileText, Trash2, Search, X, Sparkles } from 'lucide-react';
import Header from '../components/Header';
import { initSocket } from '../socket';
import GlobalAIPage from './GlobalAIPage';

interface Document {
  _id: string;
  title: string;
  previewText?: string;
  updatedAt: string;
  owner: string;
  roles?: { userId: string; role: 'editor' | 'viewer' }[];
}

export default function Dashboard() {
  const [docs, setDocs] = useState<Document[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'docs' | 'ai'>('docs');
  const { token, user } = useStore();
  const navigate = useNavigate();

  useEffect(() => {
    if (token) {
        const socket = initSocket(token);
        socket.emit('connection_ready');
    }
    fetchDocs();
  }, [token]);

  const handleSearch = async () => {
    try {
      const res = await axios.get(`http://localhost:5000/api/search?q=${encodeURIComponent(searchQuery)}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setDocs(res.data);
    } catch (err) {
      console.error('Search failed:', err);
    }
  };

  useEffect(() => {
    if (!searchQuery.trim()) {
      fetchDocs();
      return;
    }

    const delayDebounceFn = setTimeout(() => {
      handleSearch();
    }, 250);

    return () => clearTimeout(delayDebounceFn);
  }, [searchQuery]);

  const fetchDocs = async () => {
    try {
      const res = await axios.get('http://localhost:5000/api/docs', {
        headers: { Authorization: `Bearer ${token}` }
      });
      setDocs(res.data);
    } catch (err) {
      console.error(err);
    }
  };

  const createDoc = async () => {
    try {
      const res = await axios.post('http://localhost:5000/api/docs', 
        { title: 'Untitled Document' },
        { headers: { Authorization: `Bearer ${token}` }}
      );
      navigate(`/editor/${res.data._id}`);
    } catch (err) {
      console.error(err);
    }
  };

  const deleteDoc = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm('Delete this document forever?')) return;
    try {
      await axios.delete(`http://localhost:5000/api/docs/${id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setDocs(docs.filter(d => d._id !== id));
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="min-h-screen bg-theme-primary transition-colors duration-300">
      <Header type="dashboard" />
      
      <div className="mx-auto max-w-7xl px-8 py-12">
        {/* Navigation Tabs */}
        <div className="mb-10 flex border-b border-theme space-x-6">
          <button
            onClick={() => setActiveTab('docs')}
            className={`pb-4 text-xs font-black uppercase tracking-wider transition-colors cursor-pointer border-b-2 flex items-center space-x-1.5 ${
              activeTab === 'docs'
                ? 'border-theme-accent text-theme-accent'
                : 'border-transparent text-theme-muted hover:text-theme-primary'
            }`}
          >
            <FileText className="h-4 w-4" />
            <span>Documents</span>
          </button>
          <button
            onClick={() => setActiveTab('ai')}
            className={`pb-4 text-xs font-black uppercase tracking-wider transition-colors cursor-pointer border-b-2 flex items-center space-x-1.5 ${
              activeTab === 'ai'
                ? 'border-theme-accent text-theme-accent'
                : 'border-transparent text-theme-muted hover:text-theme-primary'
            }`}
          >
            <Sparkles className="h-4 w-4 text-purple-500 animate-pulse" />
            <span>AI Assistant</span>
          </button>
        </div>

        {activeTab === 'ai' ? (
          <GlobalAIPage />
        ) : (
          <>
            <div className="mb-10 flex items-center justify-between">
              <div>
                <h1 className="text-4xl font-black tracking-tight text-theme-primary">Workspace Documents</h1>
                <p className="mt-1 text-sm text-theme-secondary font-medium">Manage and collaborate on your workspace</p>
              </div>
              <button 
                onClick={createDoc}
                className="flex items-center rounded-xl bg-theme-accent px-6 py-3 text-sm font-bold text-white shadow-xl shadow-blue-600/20 hover:bg-blue-700 hover:-translate-y-0.5 transition-all active:scale-95 cursor-pointer"
              >
                <Plus className="mr-2 h-5 w-5" /> Create New
              </button>
            </div>

            {/* Search Input */}
            <div className="mb-8 relative max-w-md">
              <input
                type="text"
                placeholder="Search documents by title or content..."
                className="w-full pl-10 pr-10 py-3 rounded-xl border border-theme bg-theme-secondary text-sm focus:border-theme-accent focus:ring-4 focus:ring-theme-accent/10 outline-none transition-all text-theme-primary"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <Search className="absolute left-3.5 top-3.5 h-4 w-4 text-theme-muted" />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3.5 top-3.5 text-theme-muted hover:text-theme-primary cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            
            {/* Section A: Owned Documents */}
            <div className="mb-12">
              <h2 className="text-lg font-black uppercase tracking-wider text-theme-primary mb-6 flex items-center space-x-2">
                <span>My Documents</span>
                <span className="rounded-full bg-theme-tertiary px-2.5 py-0.5 text-xs font-bold text-theme-secondary">
                  {docs.filter(d => String(d.owner) === String(user?._id)).length}
                </span>
              </h2>

              <div className="grid grid-cols-1 gap-8 md:grid-cols-3 lg:grid-cols-4">
                <div 
                  onClick={createDoc}
                  className="flex h-64 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-theme bg-theme-secondary/50 hover:border-theme-accent hover:bg-theme-tertiary transition-all group"
                >
                  <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-theme-accent-light text-theme-accent group-hover:bg-theme-accent/20 transition-all">
                      <Plus className="h-8 w-8" />
                  </div>
                  <span className="text-sm font-bold text-theme-secondary group-hover:text-theme-accent transition-colors">Start New Document</span>
                </div>
                
                {docs.filter(d => String(d.owner) === String(user?._id)).map(doc => (
                  <div 
                    key={doc._id}
                    onClick={() => navigate(`/editor/${doc._id}`)}
                    className="group relative flex h-64 cursor-pointer flex-col overflow-hidden rounded-2xl bg-theme-secondary shadow-theme ring-1 border border-theme transition-all hover:shadow-theme-lg hover:ring-theme-accent"
                  >
                    <div className="flex-1 bg-theme-tertiary p-5 border-b border-theme overflow-hidden relative">
                      <div className="absolute inset-0 bg-gradient-to-b from-transparent to-theme-secondary/20 pointer-events-none" />
                      {doc.previewText ? (
                          <p className="text-[11px] leading-relaxed text-theme-muted font-mono line-clamp-[9] break-words">
                              {doc.previewText}
                          </p>
                      ) : (
                          <div className="flex h-full items-center justify-center opacity-10">
                              <FileText className="h-20 w-20 text-theme-secondary" />
                          </div>
                      )}
                    </div>

                    <div className="p-5 bg-theme-secondary">
                      <div className="flex items-start justify-between mb-1">
                          <h3 className="text-sm font-black text-theme-primary line-clamp-1 group-hover:text-theme-accent transition-colors uppercase tracking-tight">
                              {doc.title}
                          </h3>
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-theme-muted font-bold uppercase tracking-widest mt-2">
                          <span className="rounded-full bg-purple-500/10 px-2.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-purple-400 border border-purple-500/20">
                            Owner
                          </span>
                          <div className="flex items-center space-x-2">
                              <span>{new Date(doc.updatedAt).toLocaleDateString()}</span>
                              <button 
                                  onClick={(e) => deleteDoc(doc._id, e)} 
                                  className="rounded-lg p-1.5 text-theme-muted hover:bg-red-500/10 hover:text-red-500 transition-all opacity-0 group-hover:opacity-100 animate-in fade-in"
                              >
                                  <Trash2 className="h-4 w-4" />
                              </button>
                          </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Section B: Shared Documents */}
            <div className="mb-12">
              <h2 className="text-lg font-black uppercase tracking-wider text-theme-primary mb-6 flex items-center space-x-2">
                <span>Shared with Me</span>
                <span className="rounded-full bg-theme-tertiary px-2.5 py-0.5 text-xs font-bold text-theme-secondary">
                  {docs.filter(d => String(d.owner) !== String(user?._id)).length}
                </span>
              </h2>

              {docs.filter(d => String(d.owner) !== String(user?._id)).length === 0 ? (
                <div className="rounded-2xl border border-dashed border-theme bg-theme-secondary/20 p-8 text-center text-sm text-theme-muted italic">
                  No documents shared with you yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-8 md:grid-cols-3 lg:grid-cols-4">
                  {docs.filter(d => String(d.owner) !== String(user?._id)).map(doc => {
                    const roleObj = doc.roles?.find((r: any) => String(r.userId) === String(user?._id));
                    const role = roleObj ? roleObj.role : 'editor';

                    return (
                      <div 
                        key={doc._id}
                        onClick={() => navigate(`/editor/${doc._id}`)}
                        className="group relative flex h-64 cursor-pointer flex-col overflow-hidden rounded-2xl bg-theme-secondary shadow-theme ring-1 border border-theme transition-all hover:shadow-theme-lg hover:ring-theme-accent"
                      >
                        <div className="flex-1 bg-theme-tertiary p-5 border-b border-theme overflow-hidden relative">
                          <div className="absolute inset-0 bg-gradient-to-b from-transparent to-theme-secondary/20 pointer-events-none" />
                          {doc.previewText ? (
                              <p className="text-[11px] leading-relaxed text-theme-muted font-mono line-clamp-[9] break-words">
                                  {doc.previewText}
                              </p>
                          ) : (
                              <div className="flex h-full items-center justify-center opacity-10">
                                  <FileText className="h-20 w-20 text-theme-secondary" />
                              </div>
                          )}
                        </div>

                        <div className="p-5 bg-theme-secondary">
                          <div className="flex items-start justify-between mb-1">
                              <h3 className="text-sm font-black text-theme-primary line-clamp-1 group-hover:text-theme-accent transition-colors uppercase tracking-tight">
                                  {doc.title}
                              </h3>
                          </div>
                          <div className="flex items-center justify-between text-[10px] text-theme-muted font-bold uppercase tracking-widest mt-2">
                              {role === 'editor' ? (
                                <span className="rounded-full bg-blue-500/10 px-2.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-blue-400 border border-blue-500/20">
                                  Editor
                                </span>
                              ) : (
                                <span className="rounded-full bg-yellow-500/10 px-2.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-yellow-400 border border-yellow-500/20">
                                  Viewer
                                </span>
                              )}
                              <div className="flex items-center space-x-2">
                                  <span>{new Date(doc.updatedAt).toLocaleDateString()}</span>
                              </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
