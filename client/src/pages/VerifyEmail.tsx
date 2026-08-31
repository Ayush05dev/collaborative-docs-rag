import { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { useStore } from '../store/useStore';
import { CheckCircle2, XCircle, Loader2 } from 'lucide-react';

export default function VerifyEmail() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const navigate = useNavigate();
  const setAuth = useStore((state) => state.setAuth);
  
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('Verifying your email, please wait...');

  useEffect(() => {
    if (!token) {
      setStatus('error');
      setMessage('No verification token provided.');
      return;
    }

    const verify = async () => {
      try {
        const res = await axios.post('http://localhost:5000/api/auth/verify', { token });
        setStatus('success');
        setMessage('Your email has been verified successfully!');
        
        // Save the authenticated credentials and user object
        setAuth(res.data.user, res.data.token);
        
        // Redirect to dashboard after 3 seconds
        setTimeout(() => {
          navigate('/');
        }, 3000);
      } catch (err: any) {
        console.error('Verification error:', err);
        setStatus('error');
        setMessage(err.response?.data?.error || 'Verification failed. The link may have expired or is invalid.');
      }
    };

    verify();
  }, [token, navigate, setAuth]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-theme-primary px-4">
      <div className="w-full max-w-md rounded-2xl bg-theme-secondary p-8 shadow-theme border border-theme text-center">
        {status === 'loading' && (
          <div className="flex flex-col items-center space-y-4">
            <Loader2 className="h-12 w-12 text-purple-600 animate-spin" />
            <h2 className="text-xl font-bold text-theme-primary">Verifying Email</h2>
            <p className="text-sm text-theme-secondary">{message}</p>
          </div>
        )}

        {status === 'success' && (
          <div className="flex flex-col items-center space-y-4">
            <CheckCircle2 className="h-12 w-12 text-green-500 animate-bounce" />
            <h2 className="text-xl font-bold text-theme-primary">Verification Success!</h2>
            <p className="text-sm text-green-600 font-semibold">{message}</p>
            <p className="text-xs text-theme-muted">Redirecting you to dashboard...</p>
          </div>
        )}

        {status === 'error' && (
          <div className="flex flex-col items-center space-y-4">
            <XCircle className="h-12 w-12 text-red-500" />
            <h2 className="text-xl font-bold text-theme-primary">Verification Failed</h2>
            <p className="text-sm text-red-600 dark:text-red-400 font-semibold">{message}</p>
            <button
              onClick={() => navigate('/auth')}
              className="mt-4 rounded-xl bg-purple-600 px-6 py-2.5 text-sm font-bold text-white shadow hover:bg-purple-700 active:scale-95 transition-all cursor-pointer"
            >
              Back to Sign In
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
