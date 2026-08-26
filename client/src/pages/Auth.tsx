import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { useStore } from '../store/useStore';
import { FileText, Moon, Sun } from 'lucide-react';

export default function Auth() {
  const [isLogin, setIsLogin] = useState(true);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const setAuth = useStore((state) => state.setAuth);
  const { darkMode, toggleDarkMode } = useStore();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const endpoint = isLogin ? '/api/auth/login' : '/api/auth/signup';
      const res = await axios.post(`http://localhost:5000${endpoint}`, { username, email, password });
      setAuth(res.data.user, res.data.token);
      navigate('/');
    } catch (err: any) {
      console.error('Auth error details:', err.response?.data || err.message);
      setError(err.response?.data?.error || err.message || 'Authentication failed');
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-100 dark:bg-[#0f111a] transition-colors duration-300">
      <div className="absolute top-6 right-6">
        <button
          onClick={toggleDarkMode}
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white dark:bg-[#1a1d2b] text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-[#2d3142] transition-all border border-gray-200 dark:border-[#2d3142] shadow-sm"
        >
          {darkMode ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
        </button>
      </div>
      
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-xl dark:bg-[#1a1d2b] dark:border dark:border-[#2d3142] transition-colors duration-300">
        <div className="mb-8 flex items-center justify-center space-x-3">
          <div className="rounded-xl bg-blue-600 p-2.5 shadow-lg shadow-blue-600/20">
            <FileText className="h-6 w-6 text-white" />
          </div>
          <h1 className="text-2xl font-black tracking-tight text-gray-900 dark:text-white">OpSync</h1>
        </div>
        
        <h2 className="mb-6 text-center text-2xl font-bold text-gray-900 dark:text-white">
          {isLogin ? 'Welcome back' : 'Create your account'}
        </h2>
        
        {error && (
          <div className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm font-medium text-red-600 dark:bg-red-500/10 dark:text-red-400 border border-red-100 dark:border-red-500/20">
            {error}
          </div>
        )}
        
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <input
              type="text"
              placeholder="Username"
              className="w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm transition-all focus:bg-white focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 outline-none dark:bg-white/5 dark:border-[#2d3142] dark:text-white dark:focus:bg-white/10 dark:placeholder:text-gray-500"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </div>
          {!isLogin && (
            <div>
              <input
                type="email"
                placeholder="Email"
                className="w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm transition-all focus:bg-white focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 outline-none dark:bg-white/5 dark:border-[#2d3142] dark:text-white dark:focus:bg-white/10 dark:placeholder:text-gray-500"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          )}
          <div>
            <input
              type="password"
              placeholder="Password"
              className="w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm transition-all focus:bg-white focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 outline-none dark:bg-white/5 dark:border-[#2d3142] dark:text-white dark:focus:bg-white/10 dark:placeholder:text-gray-500"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <button 
            type="submit" 
            className="w-full rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-blue-600/20 hover:bg-blue-700 active:scale-[0.98] transition-all"
          >
            {isLogin ? 'Sign In' : 'Create Account'}
          </button>
        </form>
        
        <p className="mt-6 text-center text-sm text-gray-500 dark:text-gray-400">
          {isLogin ? "Don't have an account?" : "Already have an account?"}{' '}
          <button 
            onClick={() => { setIsLogin(!isLogin); setError(''); }} 
            className="font-bold text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 transition-colors"
          >
            {isLogin ? 'Sign up' : 'Sign in'}
          </button>
        </p>
      </div>
    </div>
  );
}