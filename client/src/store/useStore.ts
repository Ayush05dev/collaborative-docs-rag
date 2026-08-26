import { create } from 'zustand';

interface User {
  _id: string;
  username: string;
  email: string;
}

const getInitialDarkMode = (): boolean => {
  const stored = localStorage.getItem('darkMode');
  if (stored !== null) {
    return stored === 'true';
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
};

const applyDarkModeClass = (isDark: boolean) => {
  if (isDark) {
    document.documentElement.classList.add('dark');
  } else {
    document.documentElement.classList.remove('dark');
  }
};

interface AppState {
  user: User | null;
  token: string | null;
  darkMode: boolean;
  setAuth: (user: User, token: string) => void;
  setUser: (user: User) => void;
  logout: () => void;
  toggleDarkMode: () => void;
  setDarkMode: (isDark: boolean) => void;
}

export const useStore = create<AppState>((set) => ({
  user: JSON.parse(localStorage.getItem('user') || 'null'),
  token: localStorage.getItem('token') || null,
  darkMode: getInitialDarkMode(),
  setAuth: (user, token) => {
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(user));
    set({ user, token });
  },
  setUser: (user) => {
    localStorage.setItem('user', JSON.stringify(user));
    set({ user });
  },
  logout: () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    set({ user: null, token: null });
  },
  toggleDarkMode: () => {
    set((state) => {
        const next = !state.darkMode;
        localStorage.setItem('darkMode', String(next));
        applyDarkModeClass(next);
        return { darkMode: next };
    });
  },
  setDarkMode: (isDark: boolean) => {
    localStorage.setItem('darkMode', String(isDark));
    applyDarkModeClass(isDark);
    set({ darkMode: isDark });
  }
}));

applyDarkModeClass(getInitialDarkMode());
