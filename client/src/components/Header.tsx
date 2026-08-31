import React, { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useStore } from '../store/useStore';
import { ArrowLeft, UserPlus, LogOut, FileText, X, Trash2, MessageSquare, MessageCircle, Sparkles, Sun, Moon, User } from 'lucide-react';
import NotificationBell from './NotificationBell';
import UserPresence from './UserPresence';
import { getSocket } from '../socket';
import axios from 'axios';

interface HeaderProps {
  type: 'dashboard' | 'editor';
  docTitle?: string;
  docOwner?: any;
  docCollaborators?: any[];
  unreadMessages?: number;
  onTitleChange?: (newTitle: string) => void;
  onCollaboratorsChange?: (newCollaborators: any[]) => void;
  onChatToggle?: () => void;
  onCommentsToggle?: () => void;
  onAIToggle?: () => void;
}

export default function Header({ type, docTitle, docOwner, docCollaborators, unreadMessages, onTitleChange, onCollaboratorsChange, onChatToggle, onCommentsToggle, onAIToggle }: HeaderProps) {
  const navigate = useNavigate();
  const { id } = useParams();
  const { user, token, logout, darkMode, toggleDarkMode, setUser, setAuth } = useStore();
  
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'editor' | 'viewer'>('editor');
  const [inviteStatus, setInviteStatus] = useState('');
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [currentTitle, setCurrentTitle] = useState(docTitle || '');
  const [invitations, setInvitations] = useState<any[]>([]);

  const [showProfileModal, setShowProfileModal] = useState(false);
  const [profileName, setProfileName] = useState(user?.username || '');
  const [profileStatus, setProfileStatus] = useState('');

  useEffect(() => {
    if (user?.username) {
      setProfileName(user.username);
    }
  }, [user]);

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileName.trim() || !token) return;
    setProfileStatus('Saving...');
    try {
      const res = await axios.patch('http://localhost:5000/api/auth/profile', 
        { username: profileName },
        { headers: { Authorization: `Bearer ${token}` }}
      );
      setAuth(res.data.user, res.data.token);
      setProfileStatus('Name updated successfully!');
      setTimeout(() => {
        setProfileStatus('');
        setShowProfileModal(false);
      }, 1500);
    } catch (err: any) {
      console.error('Failed to update profile:', err);
      setProfileStatus(err.response?.data?.error || 'Failed to update profile name');
    }
  };

  useEffect(() => {
    if (docTitle) setCurrentTitle(docTitle);
  }, [docTitle]);

  const fetchInvitations = async () => {
    if (!id || !token) return;
    try {
      const res = await axios.get(`http://localhost:5000/api/docs/${id}/invitations`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setInvitations(res.data);
    } catch (err) {
      console.error('Failed to fetch invitations:', err);
    }
  };

  useEffect(() => {
    if (showInviteModal) {
        fetchInvitations();
    }
  }, [showInviteModal, id, token]);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;

    const handleInviteResponded = () => {
      if (showInviteModal) {
        fetchInvitations();
      }
    };

    socket.on('invitation_responded', handleInviteResponded);
    return () => {
      socket.off('invitation_responded', handleInviteResponded);
    };
  }, [id, token, showInviteModal]);

  const isOwner = user && docOwner && (
    (typeof docOwner === 'string' && docOwner === user._id) ||
    (docOwner.owner && String(docOwner.owner) === String(user._id)) ||
    (String(docOwner) === String(user._id))
  );

  const handleTitleSubmit = async () => {
    if (!id || !isOwner || currentTitle === docTitle) {
      setIsEditingTitle(false);
      return;
    }
    try {
      await axios.put(`http://localhost:5000/api/docs/${id}`, 
        { title: currentTitle },
        { headers: { Authorization: `Bearer ${token}` }}
      );
      if (onTitleChange) onTitleChange(currentTitle);
      setIsEditingTitle(false);
    } catch (err) {
      console.error('Failed to update title:', err);
      setCurrentTitle(docTitle || '');
      setIsEditingTitle(false);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteStatus('Sending...');
    try {
      await axios.post('http://localhost:5000/api/invites/invite', 
        { documentId: id, email: inviteEmail, role: inviteRole },
        { headers: { Authorization: `Bearer ${token}` }}
      );
      setInviteStatus('Invitation sent!');
      setInviteEmail('');
      fetchInvitations();
      setTimeout(() => {
        setInviteStatus('');
      }, 3000);
    } catch (err: any) {
      console.error('Invite error:', err.response?.data || err.message);
      setInviteStatus(err.response?.data?.error || 'Failed to send invite. Make sure the user exists.');
    }
  };

  const updateCollaboratorRole = async (collabId: string, role: string) => {
    if (!id || !isOwner) return;
    try {
      const res = await axios.patch(`http://localhost:5000/api/docs/${id}/collaborators/${collabId}`, 
        { role },
        { headers: { Authorization: `Bearer ${token}` }}
      );
      if (onCollaboratorsChange) onCollaboratorsChange(res.data);
    } catch (err) {
      console.error('Failed to update role:', err);
    }
  };

  const cancelInvitation = async (inviteId: string) => {
    if (!id || !token) return;
    try {
      await axios.delete(`http://localhost:5000/api/docs/${id}/invitations/${inviteId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      fetchInvitations();
    } catch (err) {
      console.error('Failed to cancel invitation:', err);
    }
  };

  const removeCollaborator = async (collabId: string) => {
    if (!id || !isOwner) return;
    try {
      const res = await axios.delete(`http://localhost:5000/api/docs/${id}/collaborators/${collabId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (onCollaboratorsChange) onCollaboratorsChange(res.data);
    } catch (err) {
      console.error('Failed to remove collaborator:', err);
    }
  };

  const handleLogout = async () => {
    try {
      await axios.post('http://localhost:5000/api/auth/logout');
    } catch (err) {
      console.error('Backend logout failed:', err);
    }
    logout();
  };

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-theme bg-theme-secondary/80 backdrop-blur-md px-6 py-3 shadow-theme transition-all duration-300">
        <div className="mx-auto flex max-w-7xl items-center justify-between">
          <div className="flex items-center space-x-4">
            {type === 'editor' ? (
              <>
                <button onClick={() => navigate('/')} className="text-theme-secondary hover:text-theme-primary transition-colors">
                  <ArrowLeft className="h-6 w-6" />
                </button>
                <FileText className="h-5 w-5 text-theme-accent" />
                {isEditingTitle && isOwner ? (
                  <input
                    type="text"
                    className="rounded border border-theme-accent bg-transparent px-2 py-1 text-lg font-bold text-theme-primary outline-none focus:ring-2 focus:ring-theme-accent/20"
                    value={currentTitle}
                    onChange={(e) => setCurrentTitle(e.target.value)}
                    onBlur={handleTitleSubmit}
                    onKeyDown={(e) => e.key === 'Enter' && handleTitleSubmit()}
                    autoFocus
                  />
                ) : (
                  <div className="flex items-center space-x-2.5">
                    <h1 
                      className={`text-lg font-bold text-theme-primary ${isOwner ? 'cursor-pointer hover:bg-theme-tertiary px-2 py-1 rounded transition-colors' : ''}`}
                      onClick={() => isOwner && setIsEditingTitle(true)}
                      title={isOwner ? "Click to rename" : ""}
                    >
                      {currentTitle || 'Loading...'}
                    </h1>
                    {(() => {
                      if (isOwner) {
                        return (
                          <span className="rounded-full bg-purple-500/10 px-2.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-purple-400 border border-purple-500/20">
                            Owner
                          </span>
                        );
                      }
                      const roleObj = docOwner?.roles?.find((r: any) => String(r.userId) === String(user?._id));
                      const role = roleObj ? roleObj.role : 'editor';
                      if (role === 'editor') {
                        return (
                          <span className="rounded-full bg-blue-500/10 px-2.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-blue-400 border border-blue-500/20">
                            Editor
                          </span>
                        );
                      } else {
                        return (
                          <span className="rounded-full bg-yellow-500/10 px-2.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-yellow-400 border border-yellow-500/20">
                            Viewer
                          </span>
                        );
                      }
                    })()}
                  </div>
                )}
              </>
            ) : (
              <div className="flex items-center space-x-2">
                 <div className="rounded bg-theme-accent p-1.5 shadow-lg shadow-blue-600/20">
                    <FileText className="h-5 w-5 text-white" />
                 </div>
                 <h1 className="text-xl font-black tracking-tight text-theme-primary">OpSync</h1>
              </div>
            )}
          </div>

          <div className="flex items-center space-x-3">
            {type === 'editor' && id && (
              <>
                <UserPresence documentId={id} />
                
                <button 
                  onClick={onChatToggle}
                  title="Toggle Chat"
                  className="relative flex h-10 w-10 items-center justify-center rounded-full bg-theme-tertiary text-theme-secondary hover:bg-theme-secondary transition-all border border-theme shadow-sm"
                >
                  <MessageSquare className="h-5 w-5" />
                  {unreadMessages && unreadMessages > 0 ? (
                      <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white ring-2 ring-theme-secondary">
                          {unreadMessages}
                      </span>
                  ) : null}
                </button>

                <button 
                  onClick={onCommentsToggle}
                  title="Toggle Comments"
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-theme-tertiary text-theme-secondary hover:bg-theme-secondary transition-all border border-theme shadow-sm"
                >
                  <MessageCircle className="h-5 w-5" />
                </button>

                <button 
                  onClick={onAIToggle}
                  title="AI Assistant"
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-theme-tertiary text-theme-secondary hover:bg-theme-secondary transition-all border border-theme shadow-sm cursor-pointer"
                >
                  <Sparkles className="h-5 w-5 text-purple-500 animate-pulse" />
                </button>

                {isOwner && (
                  <button 
                    onClick={() => setShowInviteModal(true)}
                    title="Invite Collaborator"
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-theme-accent-light text-theme-accent hover:bg-theme-accent/20 transition-all border border-theme-accent/20 shadow-sm"
                  >
                    <UserPlus className="h-5 w-5" />
                  </button>
                )}


              </>
            )}
            
            <button 
              onClick={() => {
                setProfileName(user?.username || '');
                setProfileStatus('');
                setShowProfileModal(true);
              }}
              title="Edit Profile"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-theme-tertiary text-theme-secondary hover:bg-theme-secondary transition-all border border-theme shadow-sm cursor-pointer"
            >
              <User className="h-5 w-5" />
            </button>

            <button 
              onClick={toggleDarkMode}
              title="Toggle Dark Mode"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-theme-tertiary text-theme-secondary hover:bg-theme-secondary transition-all border border-theme shadow-sm"
            >
              {darkMode ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>

            {type === 'dashboard' && <NotificationBell />}
            
            <button 
              onClick={handleLogout} 
              title="Logout"
              className="flex h-10 w-10 items-center justify-center rounded-full text-theme-secondary hover:text-red-500 hover:bg-red-500/10 transition-all"
            >
              <LogOut className="h-5 w-5" />
            </button>
          </div>
        </div>
      </header>

      {showProfileModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-2xl bg-theme-secondary p-8 shadow-2xl animate-in fade-in zoom-in duration-200 border border-theme">
            <div className="mb-6 flex items-center space-x-3">
              <div className="rounded-xl bg-purple-600 p-2 shadow-lg shadow-purple-600/20 text-white">
                <User className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-black tracking-tight text-theme-primary">Edit Profile</h2>
                <p className="text-xs text-theme-muted uppercase font-bold tracking-tighter">Update your personal details</p>
              </div>
            </div>

            <form onSubmit={handleUpdateProfile} className="space-y-4">
              <div>
                <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-theme-secondary text-left">Full Name</label>
                <input
                  type="text"
                  placeholder="Your Name"
                  className="w-full rounded-xl border border-theme bg-theme-tertiary px-4 py-3 text-sm focus:bg-theme-secondary focus:border-theme-accent focus:ring-4 focus:ring-theme-accent/10 outline-none transition-all text-theme-primary"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  required
                />
              </div>

              {profileStatus && (
                <div className={`rounded-lg px-4 py-2 text-sm font-medium ${
                  profileStatus.includes('successfully') ? 'bg-theme-success text-theme-success' : 'bg-theme-accent-light text-theme-accent'
                }`}>
                  {profileStatus}
                </div>
              )}

              <div className="mt-6 flex justify-end space-x-3 pt-2">
                <button 
                  type="button" 
                  onClick={() => setShowProfileModal(false)}
                  className="rounded-xl px-5 py-2.5 text-sm font-bold text-theme-secondary hover:text-theme-primary transition-colors"
                >
                  Cancel
                </button>
                <button 
                  type="submit"
                  className="rounded-xl bg-purple-600 px-6 py-2.5 text-sm font-bold text-white shadow-lg shadow-purple-600/10 hover:bg-purple-700 active:scale-95 transition-all cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showInviteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-2xl bg-theme-secondary p-8 shadow-2xl animate-in fade-in zoom-in duration-200 border border-theme">
            <div className="mb-6 flex items-center space-x-3">
              <div className="rounded-full bg-theme-accent-light p-3 text-theme-accent">
                <UserPlus className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-theme-primary">Invite Collaborator</h2>
                <p className="text-sm text-theme-secondary">Collaborators will be able to edit in real-time.</p>
              </div>
            </div>
            
            <form onSubmit={handleInvite} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-theme-muted">Collaborator Email & Role</label>
                <div className="flex space-x-2">
                    <input 
                      type="email" 
                      placeholder="name@company.com"
                      className="flex-1 rounded-xl border border-theme bg-theme-tertiary px-4 py-2.5 text-sm focus:bg-theme-secondary focus:border-theme-accent focus:ring-4 focus:ring-theme-accent/10 outline-none transition-all"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      required
                    />
                    <select 
                        value={inviteRole}
                        onChange={(e) => setInviteRole(e.target.value as any)}
                        className="rounded-xl border border-theme bg-theme-tertiary px-3 py-2 text-sm outline-none focus:bg-theme-secondary text-theme-primary"
                    >
                        <option value="editor" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}>Editor</option>
                        <option value="viewer" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}>Viewer</option>
                    </select>
                    <button 
                      type="submit"
                      className="rounded-xl bg-theme-accent px-6 py-2.5 text-sm font-bold text-white shadow-lg shadow-blue-600/20 hover:bg-blue-700 active:scale-95 transition-all"
                    >
                      Invite
                    </button>
                </div>
              </div>
              {inviteStatus && (
                <div className={`rounded-lg px-4 py-2 text-sm font-medium ${
                  inviteStatus.includes('sent') ? 'bg-theme-success text-theme-success' : 'bg-theme-accent-light text-theme-accent'
                }`}>
                  {inviteStatus}
                </div>
              )}
            </form>

            <div className="mt-8 border-t border-theme pt-6">
                <h3 className="mb-4 text-xs font-bold uppercase tracking-widest text-theme-muted">Collaborators & Access</h3>
                <div className="max-h-64 space-y-2 overflow-y-auto pr-2 text-left">
                    {[
                        ...(docCollaborators || []).map(c => ({ 
                            ...c, 
                            isInvite: false, 
                            displayStatus: 'ACCEPTED'
                        })),
                        ...invitations.filter(i => {
                            if (i.status === 'accepted') return false;
                            const inviteEmail = i.inviteeId ? i.inviteeId.email : i.email;
                            const isAlreadyCollab = (docCollaborators || []).some(
                                c => c.email?.toLowerCase() === inviteEmail?.toLowerCase()
                            );
                            return !isAlreadyCollab;
                        }).map(i => ({ 
                            _id: i._id, 
                            username: i.inviteeId ? i.inviteeId.username : i.email,
                            email: i.inviteeId ? i.inviteeId.email : i.email,
                            isInvite: true, 
                            displayStatus: i.status.toUpperCase(),
                            role: i.role
                        }))
                    ].map((item, idx) => {
                        const currentRole = item.isInvite ? item.role : (docOwner?.roles?.find((r: any) => String(r.userId) === String(item._id))?.role || 'editor');

                        return (
                        <div key={item._id || idx} className={`flex items-center justify-between rounded-xl border px-4 py-3 transition-all ${
                            item.displayStatus === 'ACCEPTED' ? 'border-green-500/20 bg-green-500/5' : 'border-theme bg-theme-tertiary'
                        }`}>
                            <div className="overflow-hidden">
                                <div className="flex items-center space-x-2">
                                    <p className="truncate text-sm font-bold text-theme-primary">{item.username}</p>
                                    <span className={`rounded px-1.5 py-0.5 text-[9px] font-black tracking-tighter ${
                                        item.displayStatus === 'ACCEPTED' ? 'bg-green-500/20 text-green-400' : 
                                        item.displayStatus === 'REJECTED' ? 'bg-red-500/20 text-red-400' : 'bg-blue-500/20 text-blue-400'
                                    }`}>
                                        {item.displayStatus}
                                    </span>
                                </div>
                                <p className="truncate text-xs text-theme-muted font-mono">{item.email}</p>
                            </div>
                            
                            <div className="flex items-center space-x-2">
                                {!item.isInvite && isOwner ? (
                                    <select 
                                        value={currentRole}
                                        onChange={(e) => updateCollaboratorRole(item._id, e.target.value)}
                                        className="rounded-lg border border-theme bg-theme-secondary px-2 py-1 text-xs font-bold outline-none focus:ring-2 focus:ring-theme-accent/20 text-theme-primary"
                                    >
                                        <option value="editor" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}>Editor</option>
                                        <option value="viewer" style={{ backgroundColor: 'var(--bg-secondary)', color: 'var(--text-primary)' }}>Viewer</option>
                                    </select>
                                ) : (
                                    <span className="text-[10px] font-bold uppercase text-theme-muted">{currentRole}</span>
                                )}

                                {item.isInvite ? (
                                    <button 
                                        onClick={() => cancelInvitation(item._id)}
                                        className="ml-2 rounded-lg p-2 text-theme-muted hover:bg-red-500/10 hover:text-red-500 transition-all"
                                        title="Cancel Invitation"
                                    >
                                        <X className="h-4 w-4" />
                                    </button>
                                ) : (
                                    isOwner && (
                                        <button 
                                            onClick={() => removeCollaborator(item._id)}
                                            className="ml-2 rounded-lg p-2 text-theme-muted hover:bg-red-500/10 hover:text-red-500 transition-all"
                                            title="Revoke Access"
                                        >
                                            <Trash2 className="h-4 w-4" />
                                        </button>
                                    )
                                )}
                            </div>
                        </div>
                    )})}
                    {(!docCollaborators?.length && !invitations.length) && (
                        <p className="py-4 text-center text-sm text-theme-muted italic">No collaborators or pending invites.</p>
                    )}
                </div>
            </div>

            <div className="mt-6 flex justify-end pt-2">
                <button 
                  type="button" 
                  onClick={() => setShowInviteModal(false)}
                  className="rounded-xl px-6 py-2.5 text-sm font-bold text-theme-secondary hover:text-theme-primary transition-colors"
                >
                  Close
                </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
