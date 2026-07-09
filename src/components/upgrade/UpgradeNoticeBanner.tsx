import React from 'react';
import { UpgradeNotice } from '../../services/upgradeCenterService';
import { AlertCircle, AlertTriangle, Info, ShieldAlert, Sparkles, X, ArrowRight, Database } from 'lucide-react';
import { Link } from 'react-router-dom';

interface UpgradeNoticeBannerProps {
  notice: UpgradeNotice;
  onDismiss: () => void;
  onAcknowledge: () => void;
}

export function UpgradeNoticeBanner({ notice, onDismiss, onAcknowledge }: UpgradeNoticeBannerProps) {
  const isCritical = notice.priority === 'critical' || notice.priority === 'high';
  
  return (
    <div className={`w-full ${isCritical ? 'bg-rose-500 dark:bg-rose-600' : 'bg-indigo-600'} text-white px-4 py-3 flex items-center justify-between`}>
      <div className="flex items-center gap-3">
        <AlertCircle size={20} className="shrink-0" />
        <div className="text-sm font-medium">
          <span className="font-bold mr-2">{notice.title}:</span>
          {notice.description}
        </div>
      </div>
      
      <div className="flex items-center gap-3 ml-4 pl-4 border-l border-slate-200/50 dark:border-slate-700/50 shrink-0">
        {notice.cta_url ? (
          <a 
            href={notice.cta_url}
            target="_blank"
            rel="noreferrer"
            className="text-xs font-bold px-3 py-1.5 bg-slate-900 dark:bg-white text-white dark:text-slate-900 rounded-lg hover:bg-slate-800 dark:hover:bg-slate-100 transition-colors flex items-center gap-1.5"
          >
            {notice.cta_label || 'Details'} <ArrowRight size={14} />
          </a>
        ) : notice.notice_type.includes('database') ? (
          <Link 
            to="/admin/upgrade-center"
            className="text-xs font-bold px-3 py-1.5 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors flex items-center gap-1.5"
          >
            {notice.cta_label || 'View Instructions'} <ArrowRight size={14} />
          </Link>
        ) : (
          <button type="button" 
            onClick={onAcknowledge}
            className="text-xs font-bold px-3 py-1.5 bg-slate-900 dark:bg-white text-white dark:text-slate-900 rounded-lg hover:bg-slate-800 dark:hover:bg-slate-100 transition-colors flex items-center gap-1.5"
          >
            {notice.cta_label || 'Done'} <ArrowRight size={14} />
          </button>
        )}
        
        {!notice.mandatory && notice.dismissible && (
          <button type="button" 
            onClick={onDismiss}
            className="p-1 hover:bg-white/20 rounded-md transition-colors"
          >
            <X size={18} />
          </button>
        )}
      </div>
    </div>
  );
}
