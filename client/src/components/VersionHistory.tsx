import { useState, useEffect, useCallback } from 'react';
import { X, Clock, RotateCcw, Trash2, ChevronRight, FileText, Loader2, Plus } from 'lucide-react';
import { useStore } from '../store/useStore';
import axios from 'axios';

interface Snapshot {
  _id: string;
  title: string;
  previewText: string;
  createdByName: string;
  description: string;
  createdAt: string;
}

interface VersionHistoryProps {
  documentId: string;
  isOwner: boolean;
  onClose: () => void;
  onRestore: () => void;
}

export default function VersionHistory({ documentId, isOwner, onClose, onRestore }: VersionHistoryProps) {
  const { token } = useStore();
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [selectedSnapshot, setSelectedSnapshot] = useState<Snapshot | null>(null);
  const [preview, setPreview] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [stats, setStats] = useState({ totalSnapshots: 0, latestSnapshot: null as string | null });
  const [creatingSnapshot, setCreatingSnapshot] = useState(false);

  const fetchSnapshots = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const res = await axios.get(`http://localhost:5000/api/docs/${documentId}/snapshots`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setSnapshots(res.data.snapshots);
      setStats(res.data.stats);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to load version history');
    } finally {
      setLoading(false);
    }
  }, [documentId, token]);

  useEffect(() => {
    fetchSnapshots();
  }, [fetchSnapshots]);

  const handleCreateSnapshot = async () => {
    if (!token || creatingSnapshot) return;
    setCreatingSnapshot(true);
    try {
      await axios.post(`http://localhost:5000/api/docs/${documentId}/snapshots`,
        { description: 'Manual snapshot' },
        { headers: { Authorization: `Bearer ${token}` }}
      );
      fetchSnapshots();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to create snapshot');
    } finally {
      setCreatingSnapshot(false);
    }
  };

  const handlePreview = async (snapshot: Snapshot) => {
    if (!token) return;
    try {
      const res = await axios.get(`http://localhost:5000/api/docs/${documentId}/snapshots/${snapshot._id}/preview`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setPreview(res.data.preview);
      setSelectedSnapshot(snapshot);
      setShowPreview(true);
    } catch (err) {
      console.error('Failed to load preview:', err);
    }
  };

  const handleRestore = async (snapshotId: string) => {
    if (!token || !isOwner) return;
    
    const confirmed = window.confirm('Are you sure you want to restore this version? A backup of the current version will be created automatically.');
    if (!confirmed) return;

    setRestoringId(snapshotId);
    try {
      await axios.post(`http://localhost:5000/api/docs/${documentId}/snapshots/${snapshotId}/restore`, 
        { createBackup: true },
        { headers: { Authorization: `Bearer ${token}` }}
      );
      onRestore();
      onClose();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to restore version');
    } finally {
      setRestoringId(null);
    }
  };

  const handleDeleteSnapshot = async (snapshotId: string) => {
    if (!token || !isOwner) return;
    
    const confirmed = window.confirm('Are you sure you want to delete this snapshot?');
    if (!confirmed) return;

    try {
      await axios.delete(`http://localhost:5000/api/docs/${documentId}/snapshots/${snapshotId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      fetchSnapshots();
    } catch (err: any) {
      alert(err.response?.data?.error || 'Failed to delete snapshot');
    }
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins} minute${diffMins > 1 ? 's' : ''} ago`;
    if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;
    if (diffDays < 7) return `${diffDays} day${diffDays > 1 ? 's' : ''} ago`;
    
    return date.toLocaleDateString('en-US', { 
      month: 'short', 
      day: 'numeric',
      year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div className="flex h-[85vh] w-full max-w-4xl overflow-hidden rounded-2xl bg-theme-secondary shadow-2xl border border-theme">
        <div className="flex flex-1 flex-col">
          <div className="flex items-center justify-between border-b border-theme px-6 py-4">
            <div className="flex items-center space-x-3">
              <div className="rounded-lg bg-theme-accent/10 p-2">
                <Clock className="h-5 w-5 text-theme-accent" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-theme-primary">Version History</h2>
                <p className="text-xs text-theme-secondary">{stats.totalSnapshots} saved version{stats.totalSnapshots !== 1 ? 's' : ''}</p>
              </div>
            </div>
            <div className="flex items-center space-x-2">
              {isOwner && (
                <button
                  onClick={handleCreateSnapshot}
                  disabled={creatingSnapshot}
                  className="flex items-center space-x-1.5 rounded-lg bg-theme-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 transition-all"
                >
                  {creatingSnapshot ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Plus className="h-4 w-4" />
                  )}
                  <span>Save Now</span>
                </button>
              )}
              <button 
                onClick={onClose}
                className="rounded-full p-2 text-theme-secondary hover:bg-theme-tertiary hover:text-theme-primary transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            {loading ? (
              <div className="flex h-full items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-theme-accent" />
              </div>
            ) : error ? (
              <div className="flex h-full items-center justify-center">
                <p className="text-red-500">{error}</p>
              </div>
            ) : snapshots.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center">
                <div className="mb-4 rounded-full bg-theme-tertiary p-4">
                  <FileText className="h-8 w-8 text-theme-muted" />
                </div>
                <h3 className="mb-2 text-lg font-semibold text-theme-primary">No versions yet</h3>
                <p className="max-w-xs text-sm text-theme-secondary">
                  Versions are automatically saved when you close the document editor, or you can save manually.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="mb-4 rounded-xl border-2 border-theme-accent/50 bg-theme-accent/5 p-4">
                  <div className="flex items-center space-x-2 mb-2">
                    <span className="inline-flex items-center rounded-full bg-green-500/20 px-2 py-0.5 text-xs font-bold text-green-500">
                      Current Version
                    </span>
                  </div>
                  <p className="text-sm text-theme-secondary">
                    This is the latest state of your document. Any changes you make will be saved when you leave.
                  </p>
                </div>

                <div className="relative">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-theme"></div>
                  </div>
                  <div className="relative flex justify-center">
                    <span className="bg-theme-secondary px-3 text-xs font-medium text-theme-muted">
                      Previous Versions
                    </span>
                  </div>
                </div>

                {snapshots.map((snapshot, index) => (
                  <div 
                    key={snapshot._id}
                    className="group relative rounded-xl border border-theme bg-theme-tertiary/50 p-4 transition-all hover:border-theme-accent/50 hover:bg-theme-tertiary"
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <div className="flex items-center space-x-2">
                          <span className="text-xs font-medium text-theme-accent">Version {snapshots.length - index}</span>
                          <span className="text-[10px] text-theme-muted">•</span>
                          <span className="text-xs text-theme-secondary">{snapshot.createdByName}</span>
                        </div>
                        <p className="mt-1 text-sm font-medium text-theme-primary">
                          {formatDate(snapshot.createdAt)}
                        </p>
                        {snapshot.description && (
                          <p className="mt-1 text-xs text-theme-muted">{snapshot.description}</p>
                        )}
                        {snapshot.previewText && (
                          <p className="mt-2 line-clamp-2 text-xs text-theme-secondary">
                            {snapshot.previewText.substring(0, 150)}
                            {snapshot.previewText.length > 150 ? '...' : ''}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center space-x-2 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          onClick={() => handlePreview(snapshot)}
                          className="rounded-lg p-2 text-theme-secondary hover:bg-theme-secondary hover:text-theme-primary transition-colors"
                          title="Preview"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                        {isOwner && (
                          <>
                            <button
                              onClick={() => handleRestore(snapshot._id)}
                              disabled={restoringId === snapshot._id}
                              className="rounded-lg p-2 text-theme-secondary hover:bg-green-500/10 hover:text-green-500 transition-colors disabled:opacity-50"
                              title="Restore this version"
                            >
                              {restoringId === snapshot._id ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <RotateCcw className="h-4 w-4" />
                              )}
                            </button>
                            <button
                              onClick={() => handleDeleteSnapshot(snapshot._id)}
                              className="rounded-lg p-2 text-theme-secondary hover:bg-red-500/10 hover:text-red-500 transition-colors"
                              title="Delete snapshot"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-theme px-6 py-3">
            <p className="text-xs text-theme-muted text-center">
              Versions are saved automatically when you close the editor, or use "Save Now" to save manually
            </p>
          </div>
        </div>

        {showPreview && selectedSnapshot && (
          <div className="w-96 border-l border-theme bg-theme-tertiary/30 p-4 overflow-y-auto">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-semibold text-theme-primary">Preview</h3>
              <button
                onClick={() => setShowPreview(false)}
                className="rounded-lg p-1 text-theme-secondary hover:bg-theme-tertiary hover:text-theme-primary transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mb-4">
              <p className="text-xs text-theme-muted">Version from {formatDate(selectedSnapshot.createdAt)}</p>
              <p className="text-xs text-theme-secondary">by {selectedSnapshot.createdByName}</p>
            </div>
            <div className="rounded-lg border border-theme bg-theme-secondary p-4">
              <p className="whitespace-pre-wrap text-sm text-theme-primary font-mono leading-relaxed">
                {preview || selectedSnapshot.previewText || 'No preview available'}
              </p>
            </div>
            {isOwner && (
              <div className="mt-4 flex space-x-2">
                <button
                  onClick={() => {
                    setShowPreview(false);
                    handleRestore(selectedSnapshot._id);
                  }}
                  disabled={restoringId === selectedSnapshot._id}
                  className="flex flex-1 items-center justify-center rounded-lg bg-theme-accent px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 transition-all"
                >
                  {restoringId === selectedSnapshot._id ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Restoring...
                    </>
                  ) : (
                    <>
                      <RotateCcw className="mr-2 h-4 w-4" />
                      Restore This Version
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
