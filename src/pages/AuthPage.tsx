import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { Sparkles, Loader2, KeyRound, Mail, User } from 'lucide-react';
import { useAppStore } from '../store/appStore';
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
  const { currentUser } = useAppStore(); // fallback if mock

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
          redirectTo: `${window.location.origin}/update-password`,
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
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-2">
      {/* Left side - Image & Quote */}
      <div className="hidden lg:flex relative flex-col justify-between p-12 text-white bg-slate-900">
        <div className="absolute inset-0 z-0">
          <img 
            src="https://images.unsplash.com/photo-1522071820081-009f0129c71c?ixlib=rb-4.0.3&auto=format&fit=crop&w=2850&q=80" 
            alt="Workspace" 
            className="w-full h-full object-cover opacity-40"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-slate-900/50 via-slate-900/20 to-slate-900/80"></div>
        </div>
        
        <div className="relative z-10 flex items-center gap-2 font-bold text-2xl tracking-tight">
          <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-indigo-500 to-violet-500 flex items-center justify-center shadow-lg">
            <Sparkles size={20} strokeWidth={2.5} />
          </div>
          MediaFlow Pro
        </div>

        <div className="relative z-10 max-w-xl">
          <h1 className="text-4xl md:text-5xl font-bold leading-tight mb-6">
            "Empowering your creative workflow. Manage projects, collaborate with your team, and deliver stunning results faster than ever."
          </h1>
          <p className="text-lg text-slate-300 font-medium">
            — The MediaFlow Pro Team
          </p>
        </div>

        <div className="relative z-10 text-sm text-slate-400">
          © {new Date().getFullYear()} MediaFlow Pro. All rights reserved.
        </div>
      </div>

      {/* Right side - Form */}
      <div className="flex flex-col justify-center px-6 sm:px-12 lg:px-16 xl:px-24 bg-white relative">
        <div className="w-full max-w-md mx-auto">
          {!isSupabaseConfigured && (
             <div className="mb-6 bg-amber-50 border border-amber-200 text-amber-700 px-4 py-3 rounded-lg text-sm font-medium text-center">
               Demo Mode Active. No Supabase credentials found. Authentication is simulated.
             </div>
          )}

          <div className="mb-8">
            <h2 className="text-3xl font-extrabold text-slate-900 mb-2">
              {mode === 'login' ? 'Welcome Back!' : mode === 'register' ? 'Create an Account!' : 'Reset Password'}
            </h2>
            <p className="text-slate-500 text-sm">
              {mode === 'login' 
                ? 'Please sign in to your account to continue.' 
                : mode === 'register' ? 'Please fill in your details to register.' 
                : 'Enter your email and we will send you a reset link.'}
            </p>
          </div>

          <form className="space-y-5" onSubmit={handleAuth}>
            {error && (
              <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-lg text-sm font-medium text-center">
                {error}
              </div>
            )}
            {success && (
              <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 px-4 py-3 rounded-lg text-sm font-medium text-center">
                {success}
              </div>
            )}

            {mode === 'register' && (
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Full Name</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                     <User size={18} />
                  </div>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={e => setName(e.target.value)}
                    className="block w-full pl-10 pr-3 py-3 border-0 bg-slate-50 rounded-xl text-slate-900 placeholder-slate-400 focus:ring-2 focus:ring-indigo-500 sm:text-sm font-medium transition-shadow"
                    placeholder="Your Full Name"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-sm font-bold text-slate-700 mb-1">Email Address</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                   <Mail size={18} />
                </div>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  className="block w-full pl-10 pr-3 py-3 border-0 bg-slate-50 rounded-xl text-slate-900 placeholder-slate-400 focus:ring-2 focus:ring-indigo-500 sm:text-sm font-medium transition-shadow"
                  placeholder="name@email.com"
                />
              </div>
            </div>

            {mode !== 'forgot_password' && (
              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="block text-sm font-bold text-slate-700">Password</label>
                  {mode === 'login' && (
                    <button type="button" onClick={() => setMode('forgot_password')} className="text-xs font-semibold text-indigo-600 hover:text-indigo-500">
                      Forgot Password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                     <KeyRound size={18} />
                  </div>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    className="block w-full pl-10 pr-3 py-3 border-0 bg-slate-50 rounded-xl text-slate-900 placeholder-slate-400 focus:ring-2 focus:ring-indigo-500 sm:text-sm font-medium transition-shadow"
                    placeholder="••••••••"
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
                  className="h-4 w-4 text-indigo-600 focus:ring-indigo-500 border-slate-300 rounded"
                />
                <label htmlFor="remember-me" className="ml-2 block text-sm text-slate-700">
                  Remember me
                </label>
              </div>
            )}

            <div className="pt-2">
              <button
                type="submit"
                disabled={loading}
                className="w-full flex justify-center py-3 px-4 border border-transparent rounded-xl shadow-sm text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 disabled:opacity-50 transition-colors"
              >
                {loading ? <Loader2 size={20} className="animate-spin" /> : (mode === 'login' ? 'Sign In Now' : mode === 'register' ? 'Sign Up Now' : 'Send Reset Link')}
              </button>
            </div>
          </form>

          <div className="mt-8 text-center">
            {mode === 'forgot_password' ? (
              <p className="text-sm text-slate-600">
                Remember your password?{' '}
                <button type="button"
                  onClick={() => setMode('login')}
                  className="font-bold text-indigo-600 hover:text-indigo-500 transition-colors"
                >
                  Back to Sign In
                </button>
              </p>
            ) : (
              <p className="text-sm text-slate-600">
                {mode === 'login' ? "Don't have an account? " : "Already have an account? "}
                <button type="button"
                  onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
                  className="font-bold text-indigo-600 hover:text-indigo-500 transition-colors"
                >
                  {mode === 'login' ? 'Sign Up Now' : 'Sign In Now'}
                </button>
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
