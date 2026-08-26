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
    <div className={`flex min-h-screen items-center justify-center transition-colors duration-500 relative overflow-hidden ${
      darkMode ? 'animated-mesh-bg-dark' : 'animated-mesh-bg-light'
    }`}>
      
      {/* Dynamic Background Style Declarations */}
      <style>{`
        @keyframes gradientMove {
          0% { background-position: 0% 50%; }
          50% { background-position: 100% 50%; }
          100% { background-position: 0% 50%; }
        }
        @keyframes formSlideUp {
          from { opacity: 0; transform: translateY(16px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .animated-mesh-bg-dark {
          background: radial-gradient(circle at 10% 20%, rgba(139, 92, 246, 0.12) 0%, transparent 40%),
                      radial-gradient(circle at 90% 80%, rgba(99, 102, 241, 0.12) 0%, transparent 40%),
                      radial-gradient(circle at 50% 50%, #0c0e17 0%, #07080d 100%);
          background-size: 200% 200%;
          animation: gradientMove 12s ease infinite;
        }
        .animated-mesh-bg-light {
          background: radial-gradient(circle at 10% 20%, rgba(139, 92, 246, 0.06) 0%, transparent 40%),
                      radial-gradient(circle at 90% 80%, rgba(99, 102, 241, 0.06) 0%, transparent 40%),
                      radial-gradient(circle at 50% 50%, #fcfdfe 0%, #f3f4f8 100%);
          background-size: 200% 200%;
          animation: gradientMove 12s ease infinite;
        }
        .animate-form-transition {
          animation: formSlideUp 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
      `}</style>

      {/* Dark/Light toggle */}
      <div className="absolute top-6 right-6 z-10">
        <button
          onClick={toggleDarkMode}
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white/75 dark:bg-[#161a29]/75 text-theme-secondary hover:bg-white dark:hover:bg-[#202538] transition-all border border-theme backdrop-blur shadow-md cursor-pointer"
        >
          {darkMode ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
        </button>
      </div>
      
      {/* Glassmorphic Container Card */}
      <div className="w-full max-w-md rounded-2xl bg-white/70 dark:bg-[#131622]/60 p-8 shadow-[0_24px_64px_rgba(0,0,0,0.12)] border border-gray-200/50 dark:border-white/10 backdrop-blur-xl transition-all duration-500 z-10 animate-form-transition">
        
        {/* Logo */}
        <div className="mb-6 flex items-center justify-center space-x-3">
          <div className="rounded-xl bg-purple-600 p-2.5 shadow-lg shadow-purple-600/25">
            <FileText className="h-6 w-6 text-white" />
          </div>
          <h1 className="text-2xl font-black tracking-tight text-theme-primary">OpSync</h1>
        </div>
        
        <h2 className="mb-6 text-center text-xl font-black uppercase tracking-wider text-theme-primary">
          {isLogin ? 'Welcome back' : 'Create your account'}
        </h2>
        
        {error && (
          <div className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-xs font-semibold text-red-600 dark:bg-red-500/10 dark:text-red-400 border border-red-100 dark:border-red-500/25">
            {error}
          </div>
        )}
        
        {/* Dynamic Key Reset triggers form transition animation on login toggle */}
        <form key={isLogin ? 'login' : 'signup'} onSubmit={handleSubmit} className="space-y-4.5 animate-form-transition">
          <div>
            <input
              type="text"
              placeholder="Username"
              className="w-full rounded-xl border border-theme bg-theme-tertiary px-4 py-3 text-sm transition-all focus:bg-theme-secondary focus:border-purple-500 focus:ring-4 focus:ring-purple-500/15 outline-none text-theme-primary placeholder:text-theme-muted"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </div>
          {!isLogin && (
            <div>
              <input
                type="email"
                placeholder="Email Address"
                className="w-full rounded-xl border border-theme bg-theme-tertiary px-4 py-3 text-sm transition-all focus:bg-theme-secondary focus:border-purple-500 focus:ring-4 focus:ring-purple-500/15 outline-none text-theme-primary placeholder:text-theme-muted"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
          )}
          <div>
            <input
              type="password"
              placeholder="Password"
              className="w-full rounded-xl border border-theme bg-theme-tertiary px-4 py-3 text-sm transition-all focus:bg-theme-secondary focus:border-purple-500 focus:ring-4 focus:ring-purple-500/15 outline-none text-theme-primary placeholder:text-theme-muted"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          <button 
            type="submit" 
            className="w-full rounded-xl bg-purple-600 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-purple-600/20 hover:bg-purple-700 active:scale-[0.98] transition-all cursor-pointer"
          >
            {isLogin ? 'Sign In' : 'Create Account'}
          </button>
        </form>
        
        <p className="mt-6 text-center text-xs font-bold uppercase tracking-wider text-theme-secondary">
          {isLogin ? "Don't have an account?" : "Already have an account?"}{' '}
          <button 
            onClick={() => { setIsLogin(!isLogin); setError(''); }} 
            className="text-purple-500 hover:text-purple-600 hover:underline ml-1 transition-all cursor-pointer font-extrabold"
          >
            {isLogin ? 'Sign Up' : 'Sign In'}
          </button>
        </p>
      </div>
    </div>
  );
}