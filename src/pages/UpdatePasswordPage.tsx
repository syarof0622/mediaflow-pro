import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { KeyRound, Loader2, Sparkles } from 'lucide-react';

export function UpdatePasswordPage() {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  
  const navigate = useNavigate();

  useEffect(() => {
    if (!isSupabaseConfigured) return;

    // Listen for the hash change, which supabase auth uses to parse access tokens for recovery
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        // We are successfully in the recovery state
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters long');
      return;
    }

    setLoading(true);
    setError('');
    setSuccess('');

    try {
      if (!isSupabaseConfigured) {
        throw new Error('Password recovery is unavailable until the workspace connection is configured.');
      }

      const { error } = await supabase.auth.updateUser({ password });
      
      if (error) throw error;
      
      setSuccess('Password has been updated successfully!');
      
      // Redirect to dashboard after 2 seconds
      setTimeout(() => {
        navigate('/dashboard');
      }, 2000);
      
    } catch (err: any) {
      setError(err.message || 'Failed to update password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#F8F9FB] flex flex-col justify-center px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white py-7 px-6 rounded-[16px] sm:px-8 border border-[#EAECEF]">
          <div className="mb-6">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#7C6AF2] block mb-1.5">
              MediaFlow Pro
            </span>
            <h2 className="text-[20px] font-bold tracking-[-0.02em] text-[#14151A]">
              Set New Password
            </h2>
            <p className="mt-1 text-[13px] text-[#666D7C]">
              Enter your new workspace password below.
            </p>
          </div>

          <form className="space-y-4" onSubmit={handleUpdatePassword}>
            {error && (
              <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] px-4 py-2.5 rounded-[9px] text-[12.5px] font-medium text-center">
                {error}
              </div>
            )}
            {success && (
              <div className="bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D] px-4 py-2.5 rounded-[9px] text-[12.5px] font-medium text-center">
                {success}
              </div>
            )}

            <div>
              <label className="block text-[12px] font-semibold text-[#14151A] mb-1.5">New Password</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#667085]">
                  <KeyRound size={16} />
                </div>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  className="block w-full h-[40px] pl-9 pr-3 border border-[#EAECEF] dark:border-slate-600 bg-[#F4F5F7] dark:bg-slate-800 rounded-[9px] text-[#14151A] dark:text-white placeholder-[#667085] focus:border-[#7C6AF2] focus:bg-white focus:outline-none text-[13px]"
                  placeholder="••••••••"
                />
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-semibold text-[#14151A] mb-1.5">Confirm New Password</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#667085]">
                  <KeyRound size={16} />
                </div>
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  className="block w-full h-[40px] pl-9 pr-3 border border-[#EAECEF] dark:border-slate-600 bg-[#F4F5F7] dark:bg-slate-800 rounded-[9px] text-[#14151A] dark:text-white placeholder-[#667085] focus:border-[#7C6AF2] focus:bg-white focus:outline-none text-[13px]"
                  placeholder="••••••••"
                />
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={loading}
                className="w-full h-[40px] flex items-center justify-center px-4 rounded-[9px] text-[13px] font-semibold text-white bg-[#18181B] hover:bg-[#27272A] disabled:opacity-50 transition-colors cursor-pointer"
              >
                {loading ? <Loader2 size={18} className="animate-spin" /> : 'Update Password'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
