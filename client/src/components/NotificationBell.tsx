import { useEffect, useState, useRef } from 'react';
import axios from 'axios';
import { useStore } from '../store/useStore';
import { getSocket } from '../socket';
import { Check, X, Bell } from 'lucide-react';

interface Invitation {
  _id: string;
  inviterId: { username: string };
  documentId: { _id: string, title: string };
}

export default function NotificationBell() {
  const [invites, setInvites] = useState<Invitation[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const { token } = useStore();
  const dropdownRef = useRef<HTMLDivElement>(null);

  const fetchInvites = async () => {
    try {
      const res = await axios.get('http://localhost:5000/api/invites', {
        headers: { Authorization: `Bearer ${token}` }
      });
      setInvites(res.data);
    } catch (err) {
      console.error('Error fetching invites:', err);
    }
  };

  useEffect(() => {
    fetchInvites();
    const socket = getSocket();
    if (socket) {
      socket.on('new_invitation', () => {
        fetchInvites();
      });
    }
    return () => {
        socket?.off('new_invitation');
    };
  }, [token]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const respond = async (id: string, status: 'accepted' | 'rejected') => {
    try {
      await axios.post(`http://localhost:5000/api/invites/${id}/respond`, 
        { status },
        { headers: { Authorization: `Bearer ${token}` }}
      );
      setInvites(invites.filter(i => i._id !== id));
      if (status === 'accepted') {
          window.location.reload(); 
      }
    } catch (err) {
      console.error('Error responding to invite:', err);
    }
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <button 
        onClick={() => setIsOpen(!isOpen)}
        className="relative rounded-full p-2 text-theme-secondary hover:bg-theme-tertiary transition-colors"
      >
        <Bell className="h-6 w-6" />
        {invites.length > 0 && (
          <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white">
            {invites.length}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-80 rounded-xl border bg-theme-secondary shadow-2xl border-theme z-50 overflow-hidden">
          <div className="border-b border-theme bg-theme-tertiary px-4 py-3 text-sm font-bold text-theme-primary">
            Notifications
          </div>
          <div className="max-h-64 overflow-y-auto">
            {invites.length === 0 ? (
              <div className="px-4 py-8 text-center text-sm text-theme-muted">
                No new invitations
              </div>
            ) : (
              invites.map(invite => (
                <div key={invite._id} className="border-b border-theme p-4 last:border-0 hover:bg-theme-tertiary transition-colors">
                  <p className="text-sm text-theme-primary">
                    <strong className="font-bold">{invite.inviterId.username}</strong> invited you to collaborate on <strong className="font-bold">{invite.documentId.title}</strong>
                  </p>
                  <div className="mt-3 flex space-x-2">
                    <button 
                      onClick={() => respond(invite._id, 'accepted')}
                      className="flex flex-1 items-center justify-center rounded-lg bg-theme-accent py-2 text-xs font-bold text-white hover:bg-blue-700 active:scale-[0.98] transition-all"
                    >
                      <Check className="mr-1.5 h-3.5 w-3.5" /> Accept
                    </button>
                    <button 
                      onClick={() => respond(invite._id, 'rejected')}
                      className="flex flex-1 items-center justify-center rounded-lg bg-theme-tertiary py-2 text-xs font-bold text-theme-secondary hover:bg-theme-primary active:scale-[0.98] transition-all border border-theme"
                    >
                      <X className="mr-1.5 h-3.5 w-3.5" /> Decline
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}