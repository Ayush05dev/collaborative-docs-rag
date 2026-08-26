import { useEffect, useState } from 'react';
import { getSocket } from '../socket';

interface PresenceData {
  username: string;
  cursor: any;
}

export default function UserPresence({ documentId }: { documentId: string }) {
  const [users, setUsers] = useState<Map<string, PresenceData>>(new Map());

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;

    socket.on('presence_update', (entries: [string, PresenceData][]) => {
      setUsers(new Map(entries));
    });

    return () => {
      socket.off('presence_update');
    };
  }, [documentId]);

  return (
    <div className="flex items-center space-x-3">
      <span className="text-sm font-medium text-theme-secondary">{users.size} active</span>
      <div className="flex -space-x-2">
        {Array.from(users.entries()).map(([userId, data]) => (
          <div
            key={userId}
            className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-theme-secondary bg-theme-accent text-xs font-bold text-white shadow-sm ring-2 ring-transparent hover:z-10 hover:ring-theme-accent transition-all"
            title={data.username}
          >
            {data.username.charAt(0).toUpperCase()}
          </div>
        ))}
      </div>
    </div>
  );
}