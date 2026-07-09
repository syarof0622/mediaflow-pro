import React, { useState, useEffect } from 'react';
import { UpgradeNotice } from '../../services/upgradeCenterService';
import { X, Clock, ExternalLink, ShieldAlert, ArrowRight, Sparkles } from 'lucide-react';
import { formatDistanceToNow, parseISO } from 'date-fns';
import { useNavigate } from 'react-router-dom';

interface UpgradeCountdownModalProps {
  notice: UpgradeNotice;
  onDismiss: () => void;
  onAcknowledge: () => void;
}

export function UpgradeCountdownModal({ notice, onDismiss, onAcknowledge }: UpgradeCountdownModalProps) {
  const [timeLeft, setTimeLeft] = useState<{ d: number; h: number; m: number; s: number } | null>(null);
  const [isExpired, setIsExpired] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (!notice.deadline_at) return;

    const deadline = parseISO(notice.deadline_at).getTime();

    const updateTimer = () => {
      const now = new Date().getTime();
      const diff = deadline - now;

      if (diff <= 0) {
        setIsExpired(true);
        setTimeLeft({ d: 0, h: 0, m: 0, s: 0 });
        return;
      }

      setIsExpired(false);
      setTimeLeft({
        d: Math.floor(diff / (1000 * 60 * 60 * 24)),
        h: Math.floor((diff / (1000 * 60 * 60)) % 24),
        m: Math.floor((diff / 1000 / 60) % 60),
        s: Math.floor((diff / 1000) % 60),
      });
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [notice.deadline_at]);

  const isDatabaseUpgrade = notice.notice_type === 'database_upgrade' || notice.notice_type === 'supabase_upgrade';

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-md animate-in fade-in duration-300">
      <div className="bg-white dark:bg-slate-900 rounded-[2rem] shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200/50 dark:border-slate-700/50 relative">
        
        {/* Top Decorative Header */}
        <div className={`h-32 w-full absolute top-0 left-0 bg-gradient-to-br ${
          notice.priority === 'critical' ? 'from-rose-500 to-orange-500' :
          notice.priority === 'high' ? 'from-orange-400 to-amber-500' :
          'from-indigo-500 to-purple-600'
        } opacity-10`} />

        <div className="relative pt-10 px-8 pb-8 flex flex-col items-center text-center">
          
          <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mb-6 shadow-sm border ${
            notice.priority === 'critical' ? 'bg-rose-100 text-rose-600 border-rose-200 dark:bg-rose-900/30 dark:border-rose-800' :
            notice.priority === 'high' ? 'bg-orange-100 text-orange-600 border-orange-200 dark:bg-orange-900/30 dark:border-orange-800' :
            'bg-indigo-100 text-indigo-600 border-indigo-200 dark:bg-indigo-900/30 dark:border-indigo-800'
          }`}>
            {notice.priority === 'critical' ? <ShieldAlert size={32} /> : <Sparkles size={32} />}
          </div>

          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white mb-3">
            {notice.title}
          </h2>
          
          {notice.description && (
            <p className="text-slate-500 dark:text-slate-400 mb-8 max-w-sm">
              {notice.description}
            </p>
          )}

          {/* Countdown Blocks */}
          {notice.countdown_enabled && timeLeft && (
            <div className="w-full mb-8">
              {isExpired ? (
                <div className="bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800 rounded-2xl p-4 text-rose-600 dark:text-rose-400 font-bold flex items-center justify-center gap-2">
                  <Clock size={20} />
                  Upgrade deadline has passed.
                </div>
              ) : (
                <div className="flex gap-2 sm:gap-4 justify-center">
                  {[
                    { label: 'DAYS', value: timeLeft.d },
                    { label: 'HRS', value: timeLeft.h },
                    { label: 'MIN', value: timeLeft.m },
                    { label: 'SEC', value: timeLeft.s }
                  ].map((unit, idx) => (
                    <div key={idx} className="flex flex-col items-center">
                      <div className="w-16 h-16 sm:w-20 sm:h-20 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl flex items-center justify-center shadow-inner mb-2">
                        <span className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white font-mono">
                          {unit.value.toString().padStart(2, '0')}
                        </span>
                      </div>
                      <span className="text-[10px] font-bold text-slate-400 tracking-widest">{unit.label}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Actions */}
          <div className="w-full flex flex-col gap-3">
            {notice.cta_url ? (
              <a 
                href={notice.cta_url}
                target="_blank"
                rel="noreferrer"
                className="w-full py-4 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-2xl flex items-center justify-center gap-2 transition-all shadow-md shadow-indigo-600/20"
              >
                {notice.cta_label || 'Update Now'} <ExternalLink size={18} />
              </a>
            ) : isDatabaseUpgrade ? (
              <button type="button" 
                onClick={() => navigate('/admin/upgrade-center')}
                className="w-full py-4 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-2xl flex items-center justify-center gap-2 transition-all shadow-md shadow-indigo-600/20"
              >
                {notice.cta_label || 'View Upgrade Instructions'} <ArrowRight size={18} />
              </button>
            ) : (
              <button type="button" 
                onClick={onAcknowledge}
                className="w-full py-4 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-2xl flex items-center justify-center gap-2 transition-all shadow-md shadow-indigo-600/20"
              >
                {notice.cta_label || 'I have completed this upgrade'}
              </button>
            )}

            {!notice.mandatory && notice.dismissible && (
              <button type="button" 
                onClick={onDismiss}
                className="w-full py-3 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 font-bold rounded-2xl transition-colors"
              >
                Dismiss for now
              </button>
            )}
          </div>

        </div>
      </div>
    </div>
  );
}
