import { useDemoStore } from '../store/demoStore';
import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { getPublicAppOrigin } from '../lib/runtimeConfig';
import { Layers, Loader2, KeyRound, Mail, User } from 'lucide-react';
import { getLicenseServerUrl } from '../contexts/LicenseContext';

export function AuthPage() {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot_password'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  
  const navigate = useNavigate();
  const { currentUser } = useDemoStore(); // fallback if mock

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setSuccess('');

    if (!isSupabaseConfigured) {
      // Fallback if supabase isn't connected
      setTimeout(() => {
        const pendingToken = localStorage.getItem('pendingInviteToken');
        if (pendingToken) {
          navigate(`/invite/${pendingToken}`);
        } else {
          navigate('/dashboard');
        }
      }, 800);
      return;
    }

    try {
      if (mode === 'forgot_password') {
        const { error } = await supabase!.auth.resetPasswordForEmail(email, {
          redirectTo: `${getPublicAppOrigin()}/update-password`,
        });
        if (error) throw error;
        setSuccess('Password reset link sent! Check your email.');
      } else if (mode === 'login') {
        const { error } = await supabase!.auth.signInWithPassword({ email, password });
        if (error) throw error;
        
        const pendingToken = localStorage.getItem('pendingInviteToken');
        if (pendingToken) {
          navigate(`/invite/${pendingToken}`);
        } else {
          navigate('/dashboard');
        }
      } else {
        const { error } = await supabase!.auth.signUp({ 
          email, 
          password,
          options: {
            data: {
              full_name: name
            }
          }
        });
        if (error) throw error;

        // Automatically register user as a Customer in License Manager
        try {
          await fetch(`${getLicenseServerUrl()}/api/license/customers`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, name: name || email.split('@')[0] })
          });
        } catch (err) {
          console.error("Failed to sync customer to License Manager", err);
        }

        setSuccess('Check your email for the login link!');
      }
    } catch (err: any) {
      setError(err.message || 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto grid grid-cols-1 lg:grid-cols-2 bg-[#F8F9FB]">
      {/* Left side - Editorial Workspace Summary */}
      <div className="hidden lg:flex flex-col justify-between p-12 text-slate-100 bg-[#14151A] border-r border-[#262933]">
        <Link to="/" className="inline-flex items-center gap-2.5 font-bold text-xl tracking-tight text-white w-fit">
          <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#7C6AF2] via-[#EC4899] to-[#F59E0B] flex items-center justify-center">
            <Layers size={19} strokeWidth={2.25} aria-hidden="true" />
          </span>
          <span className="font-display">MediaFlow Pro</span>
        </Link>

        <div className="max-w-lg space-y-6">
          <p className="font-data text-xs font-semibold uppercase tracking-wider text-violet-300">
            Media Operations Workspace
          </p>
          <h2 className="text-3xl xl:text-4xl font-bold leading-tight text-white tracking-[-0.02em]">
            Keep campaign briefs, editorial schedules, asset reviews, and team approvals in one place.
          </h2>
          <ul className="space-y-3 text-sm text-slate-300 border-t border-white/10 pt-6">
            <li>01. Plan campaigns across Kanban, list, timeline, and calendar views</li>
            <li>02. Route drafts through explicit review and sign-off stages</li>
            <li>03. Store campaign assets in isolated per-workspace folders</li>
          </ul>
        </div>

        <div className="text-sm text-slate-400">
          © {new Date().getFullYear()} MediaFlow Pro
        </div>
      </div>

      {/* Right side - Form */}
      <main className="flex flex-col justify-center px-6 sm:px-12 lg:px-16 xl:px-24 py-10 bg-white dark:bg-slate-950">
        <div className="w-full max-w-md mx-auto">
          {!isSupabaseConfigured && (
             <div className="mb-6 bg-[#FFEDD5] dark:bg-amber-950/50 border border-[#FED7AA] dark:border-amber-800/60 text-[#EA580C] dark:text-amber-300 px-4 py-3 rounded-xl text-sm font-medium text-center">
               Demo Mode Active. No Supabase credentials found. Authentication is simulated.
             </div>
          )}

          <div className="mb-8">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.02em] text-[#14151A] dark:text-white mb-2">
              {mode === 'login' ? 'Sign in to your workspace' : mode === 'register' ? 'Create a workspace account' : 'Reset your password'}
            </h1>
            <p className="text-[#666D7C] dark:text-slate-400 text-sm">
              {mode === 'login' 
                ? 'Enter your email and password to open your workspace.' 
                : mode === 'register' ? 'Fill in your details to register a new account.' 
                : 'Enter your account email and we will send a reset link.'}
            </p>
          </div>

          <form className="space-y-5" onSubmit={handleAuth}>
            {error && (
              <div role="alert" className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-200 px-4 py-3 rounded-lg text-sm font-medium text-center">
                {error}
              </div>
            )}
            {success && (
              <div role="status" className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200 px-4 py-3 rounded-lg text-sm font-medium text-center">
                {success}
              </div>
            )}

            {mode === 'register' && (
              <div>
                <label htmlFor="auth-full-name" className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5">Full Name</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500 dark:text-slate-400">
                     <User size={18} aria-hidden="true" />
                  </div>
                  <input
                    id="auth-full-name"
                    type="text"
                    required
                    value={name}
                    onChange={e => setName(e.target.value)}
                    className="block w-full pl-10 pr-3 py-3 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:ring-2 focus:ring-[#7C6AF2] focus:border-[#7C6AF2] sm:text-sm font-medium"
                    placeholder="Your Full Name"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5">Email Address</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500 dark:text-slate-400">
                   <Mail size={18} aria-hidden="true" />
                </div>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  className="block w-full pl-10 pr-3 py-3 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:ring-2 focus:ring-[#7C6AF2] focus:border-[#7C6AF2] sm:text-sm font-medium"
                  placeholder="name@email.com"
                />
              </div>
            </div>

            {mode !== 'forgot_password' && (
              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <label htmlFor="auth-password" className="block text-sm font-semibold text-slate-800 dark:text-slate-200">Password</label>
                  {mode === 'login' && (
                    <button type="button" onClick={() => setMode('forgot_password')} className="touch-hit text-xs font-semibold text-[#7C6AF2] hover:text-[#7C6AF2]">
                      Forgot Password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500 dark:text-slate-400">
                     <KeyRound size={18} aria-hidden="true" />
                  </div>
                  <input
                    id="auth-password"
                    type="password"
                    required
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    className="block w-full pl-10 pr-3 py-3 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded-lg text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:ring-2 focus:ring-[#7C6AF2] focus:border-[#7C6AF2] sm:text-sm font-medium"
                    placeholder="Enter your password"
                  />
                </div>
              </div>
            )}

            {mode === 'login' && (
              <div className="flex items-center">
                <input
                  id="remember-me"
                  name="remember-me"
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 text-[#7C6AF2] focus:ring-[#7C6AF2] border-slate-300 dark:border-slate-600 rounded"
                />
                <label htmlFor="remember-me" className="ml-2 block text-sm text-slate-700 dark:text-slate-300">
                  Remember me
                </label>
              </div>
            )}

            <div className="pt-2">
              <button
                type="submit"
                disabled={loading}
                className="w-full flex justify-center py-3 px-4 border border-transparent rounded-[10px] text-sm font-semibold text-white bg-[#18181B] hover:bg-[#27272A] disabled:opacity-50 transition-colors min-h-[44px] items-center cursor-pointer"
              >
                {loading ? <Loader2 size={20} className="animate-spin" aria-label="Submitting" /> : (mode === 'login' ? 'Sign In' : mode === 'register' ? 'Create Account' : 'Send Reset Link')}
              </button>
            </div>
          </form>

          <div className="mt-8 text-center">
            {mode === 'forgot_password' ? (
              <p className="text-sm text-slate-700 dark:text-slate-300">
                Remember your password?{' '}
                <button type="button"
                  onClick={() => setMode('login')}
                  className="font-semibold text-[#7C6AF2] hover:text-[#7C6AF2] transition-colors"
                >
                  Back to Sign In
                </button>
              </p>
            ) : (
              <p className="text-sm text-slate-700 dark:text-slate-300">
                {mode === 'login' ? "Don't have an account? " : "Already have an account? "}
                <button type="button"
                  onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
                  className="touch-hit font-semibold text-[#7C6AF2] hover:text-[#7C6AF2] transition-colors"
                >
                  {mode === 'login' ? 'Create Account' : 'Sign In'}
                </button>
              </p>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
