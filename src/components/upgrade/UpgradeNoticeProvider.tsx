import { isSupabaseConfigured } from '../../lib/supabase';
import { useDemoStore } from '../../store/demoStore';
import React, { createContext, useContext, useState, useEffect } from 'react';
import { UpgradeNotice, upgradeCenterService } from '../../services/upgradeCenterService';
import { useAuthStore } from '../../store/authStore';
import { useAppStore } from '../../store/appStore';
import { UpgradeCountdownModal } from './UpgradeCountdownModal';
import { UpgradeNoticeBanner } from './UpgradeNoticeBanner';
import { useLocation } from 'react-router-dom';

interface UpgradeNoticeContextType {
  activeNotice: UpgradeNotice | null;
  refreshNotices: () => Promise<void>;
}

const UpgradeNoticeContext = createContext<UpgradeNoticeContextType>({
  activeNotice: null,
  refreshNotices: async () => {}
});

export const useUpgradeNotice = () => useContext(UpgradeNoticeContext);

export function UpgradeNoticeProvider({ children }: { children: React.ReactNode }) {
  const { profile, workspace: authWorkspace, workspaceRole } = useAuthStore();
  const { currentWorkspace } = useDemoStore();
  const activeWorkspace = (isSupabaseConfigured ? authWorkspace : currentWorkspace);
  const location = useLocation();
  const isUpgradeCenter = location.pathname.includes('/upgrade-center');

  const [activeNotice, setActiveNotice] = useState<UpgradeNotice | null>(null);

  const fetchNotices = async () => {
    if (!activeWorkspace?.id || !profile?.id) return;
    try {
      const notices = await upgradeCenterService.getActiveNoticesForUser(
        activeWorkspace.id,
        profile.id,
        workspaceRole || 'member'
      );
      
      // Select the highest priority or most recent notice
      if (notices.length > 0) {
        // Simple priority sort: critical > high > medium > low
        const priorityScore = { critical: 4, high: 3, medium: 2, low: 1 };
        notices.sort((a, b) => priorityScore[b.priority] - priorityScore[a.priority]);
        setActiveNotice(notices[0]);
      } else {
        setActiveNotice(null);
      }
    } catch (err) {
      console.error('Failed to fetch upgrade notices:', err);
    }
  };

  useEffect(() => {
    fetchNotices();
    
    // Poll every 5 minutes
    const interval = setInterval(fetchNotices, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, [activeWorkspace?.id, profile?.id, workspaceRole]);

  const handleDismiss = async () => {
    if (!activeNotice || !activeWorkspace || !profile) return;
    try {
      await upgradeCenterService.markNoticeDismissed(activeNotice.id, activeWorkspace.id, profile.id);
      setActiveNotice(null);
      fetchNotices();
    } catch (err) {
      console.error('Failed to dismiss notice', err);
    }
  };

  const handleAcknowledge = async () => {
    if (!activeNotice || !activeWorkspace || !profile) return;
    try {
      await upgradeCenterService.markNoticeAcknowledged(activeNotice.id, activeWorkspace.id, profile.id);
      setActiveNotice(null);
      fetchNotices();
    } catch (err) {
      console.error('Failed to acknowledge notice', err);
    }
  };

  return (
    <UpgradeNoticeContext.Provider value={{ activeNotice, refreshNotices: fetchNotices }}>
      {activeNotice && !activeNotice.countdown_enabled && !isUpgradeCenter && (
        <UpgradeNoticeBanner 
          notice={activeNotice} 
          onDismiss={handleDismiss} 
          onAcknowledge={handleAcknowledge} 
        />
      )}
      {children}
      {activeNotice && activeNotice.countdown_enabled && !isUpgradeCenter && (
        <UpgradeCountdownModal 
          notice={activeNotice} 
          onDismiss={handleDismiss}
          onAcknowledge={handleAcknowledge}
        />
      )}
    </UpgradeNoticeContext.Provider>
  );
}
