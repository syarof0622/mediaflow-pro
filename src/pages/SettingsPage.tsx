import { useNavigate } from 'react-router-dom';
import React, { useState, useEffect } from 'react';
import { useAuthStore } from '../store/authStore';
import { useAppStore } from '../store/appStore';
import { 
  User, Building, Bell, Palette, Blocks, AlertTriangle,
  Loader2, Save, Terminal, Lock, Plus, X, Key,
  Database, RefreshCw, Download, Upload, Mail, Settings
} from 'lucide-react';
import { settingsService, UserPreferences } from '../services/settingsService';
import { SystemLogsTab } from '../components/settings/SystemLogsTab';
import { UserProfile, Workspace } from '../types';
import { showToast } from '../lib/toast';
import { storageService } from '../services/storageService';
import { exportService } from '../services/exportService';
import { workspaceService } from '../services/workspaceService';
import { useLicense } from '../contexts/LicenseContext';
import { isPlanAtLeast } from '../lib/permissions';
import { upgradeCenterService } from '../services/upgradeCenterService';
import { emailService } from '../services/emailService';
import { taskService } from '../services/taskService';

type Tab = 'profile' | 'workspace' | 'notifications' | 'appearance' | 'integrations' | 'system_logs' | 'danger';

export function SettingsPage() {
  const navigate = useNavigate();
  const { workspace: authWorkspace, profile, session, updateProfile, refreshWorkspaces } = useAuthStore();
  const { 
    currentWorkspace, 
    isFloatingTimerOpen, 
    toggleFloatingTimer,
    themeColor,
    setThemeColor,
    landingPageConfig,
    updateLandingPageConfig
  } = useAppStore();
  const activeWorkspace = authWorkspace || currentWorkspace;
  const { details: licenseDetails } = useLicense();
  const currentPlan = licenseDetails?.plan || 'Free';
  const hasStandardPlan = isPlanAtLeast(currentPlan, 'Standard');
  const hasProPlan = isPlanAtLeast(currentPlan, 'Pro');

  const [activeTab, setActiveTab] = useState<Tab>('profile');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [isUploadingFavicon, setIsUploadingFavicon] = useState(false);
  const [isUploadingOgImage, setIsUploadingOgImage] = useState(false);
  const [role, setRole] = useState<string>('member');

  // Form States
  const [profileData, setProfileData] = useState<Partial<UserProfile>>({});
  const [workspaceData, setWorkspaceData] = useState<Partial<Workspace>>({});
  const [preferences, setPreferences] = useState<UserPreferences>({});
  
  // Theme State
  const [theme, setTheme] = useState(localStorage.getItem('theme') || 'system');
  const [compactMode, setCompactMode] = useState(localStorage.getItem('compact_mode') === 'true');

  const [integrations, setIntegrations] = useState<any>(null);

  const isAdmin = role === 'owner' || role === 'admin';

  // Danger Zone States
  const [workspaceMembers, setWorkspaceMembers] = useState<any[]>([]);
  const [isExporting, setIsExporting] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [transferToUserId, setTransferToUserId] = useState('');
  const [transferConfirmText, setTransferConfirmText] = useState('');
  const [isTransferring, setIsTransferring] = useState(false);
  const [showDeleteWorkspaceModal, setShowDeleteWorkspaceModal] = useState(false);
  const [deleteWorkspaceConfirmText, setDeleteWorkspaceConfirmText] = useState('');
  const [isDeletingWorkspace, setIsDeletingWorkspace] = useState(false);

  // App Connection Settings (SMTP)
  const [connectionSettings, setConnectionSettings] = useState<any>(null);
  const [smtpConfig, setSmtpConfig] = useState({
    host: '', port: '', user: '', pass: '', fromName: '', fromEmail: '', secure: true
  });
  const [isSavingSmtp, setIsSavingSmtp] = useState(false);
  const [isTestingSmtp, setIsTestingSmtp] = useState(false);

  const loadData = async () => {
    if (!profile?.id || !activeWorkspace?.id) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const [fetchedProfile, fetchedWorkspace, fetchedPrefs, fetchedRole, fetchedMembers, appSettings] = await Promise.all([
        settingsService.getProfile(profile.id),
        settingsService.getWorkspaceSettings(activeWorkspace.id),
        settingsService.getUserPreferences(activeWorkspace.id),
        settingsService.getCurrentUserWorkspaceRole(activeWorkspace.id),
        workspaceService.getWorkspaceMembers(activeWorkspace.id),
        activeWorkspace.id ? upgradeCenterService.getAppConnectionSettings(activeWorkspace.id) : null
      ]);

      setProfileData(fetchedProfile || {
        full_name: session?.user?.email?.split('@')[0] || 'User'
      });
      setWorkspaceData(fetchedWorkspace || activeWorkspace);
      setRole(fetchedRole);
      setWorkspaceMembers(fetchedMembers || []);
      setConnectionSettings(appSettings);
      
      const smtp = appSettings?.metadata?.smtp || { host: '', port: '', user: '', pass: '', fromName: '', fromEmail: '', secure: true };
      setSmtpConfig(smtp);
      
      const defaultPrefs: UserPreferences = {
        email_notifications: true,
        in_app_notifications: true,
        campaign_updates: true,
        task_assignments: true,
        review_requests: true,
        comments_mentions: true,
        approval_updates: true,
        weekly_summary: false,
        theme: 'system',
        compact_mode: false
      };
      
      setPreferences({ ...defaultPrefs, ...fetchedPrefs });
      setIntegrations(settingsService.getIntegrationStatus({ ...defaultPrefs, ...fetchedPrefs }));
      
      if (fetchedPrefs?.theme) {
        setTheme(fetchedPrefs.theme);
        localStorage.setItem('theme', fetchedPrefs.theme);
      }
      if (fetchedPrefs?.compact_mode !== undefined) {
        setCompactMode(fetchedPrefs.compact_mode);
        localStorage.setItem('compact_mode', fetchedPrefs.compact_mode ? 'true' : 'false');
      }
      if (fetchedPrefs?.gemini_api_key) {
        localStorage.setItem('gemini_api_key', fetchedPrefs.gemini_api_key);
      }
      
      if (fetchedPrefs?.gemini_relay_enabled) {
        localStorage.setItem('gemini_relay_enabled', 'true');
        localStorage.setItem('gemini_relay_keys', JSON.stringify(fetchedPrefs.gemini_relay_keys || []));
      } else {
        localStorage.removeItem('gemini_relay_enabled');
        localStorage.removeItem('gemini_relay_keys');
      }

    } catch (err) {
      console.error(err);
      showToast.error('Failed to load settings.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [profile?.id, activeWorkspace?.id]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile?.id) return;
    setIsSaving(true);
    try {
      await settingsService.updateProfile(profile.id, profileData);
      updateProfile(profileData);
      showToast.success('Profile updated successfully.');
      loadData();
    } catch (err) {
      showToast.error('Failed to update profile.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !profile?.id) return;
    setIsUploadingAvatar(true);
    try {
      // Delete old avatar if it exists to prevent orphaned files
      if (profileData.avatar_url && profileData.avatar_url.includes('/storage/')) {
        await storageService.deleteFromCpanel(profileData.avatar_url);
      } else if (profileData.avatar_url && !profileData.avatar_url.includes('http')) {
        // If it was a supabase path
        await taskService.deleteMediaAsset('dummy', profileData.avatar_url).catch(() => {});
      }

      const url = await storageService.uploadAvatar(file, profile.id);
      setProfileData({ ...profileData, avatar_url: url });
      await settingsService.updateProfile(profile.id, { avatar_url: url });
      updateProfile({ avatar_url: url });
      showToast.success('Avatar uploaded successfully');
    } catch (err: any) {
      console.error(err);
      showToast.error(err.message || 'Failed to upload avatar');
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const handleFaviconUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeWorkspace?.id) return;
    setIsUploadingFavicon(true);
    try {
      if (workspaceData.seo_favicon_url && workspaceData.seo_favicon_url.includes('/storage/')) {
        await storageService.deleteFromCpanel(workspaceData.seo_favicon_url).catch(() => {});
      }
      const url = await storageService.uploadWorkspaceAsset(file, activeWorkspace.id);
      setWorkspaceData({ ...workspaceData, seo_favicon_url: url });
      showToast.success('Favicon uploaded successfully');
    } catch (err: any) {
      console.error(err);
      showToast.error(err.message || 'Failed to upload favicon');
    } finally {
      setIsUploadingFavicon(false);
    }
  };

  const handleOgImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeWorkspace?.id) return;
    setIsUploadingOgImage(true);
    try {
      if (workspaceData.seo_og_image_url && workspaceData.seo_og_image_url.includes('/storage/')) {
        await storageService.deleteFromCpanel(workspaceData.seo_og_image_url).catch(() => {});
      }
      const url = await storageService.uploadWorkspaceAsset(file, activeWorkspace.id);
      setWorkspaceData({ ...workspaceData, seo_og_image_url: url });
      showToast.success('OG Image uploaded successfully');
    } catch (err: any) {
      console.error(err);
      showToast.error(err.message || 'Failed to upload OG image');
    } finally {
      setIsUploadingOgImage(false);
    }
  };

  const handleExportData = async () => {
    if (!activeWorkspace?.id || !profile?.id) return;
    setIsExporting(true);
    try {
      // The exportService handles the download internally
      await exportService.exportWorkspaceData(activeWorkspace.id, activeWorkspace.name);
      
      showToast.success('Export completed successfully');
    } catch (err: any) {
      showToast.error(err.message || 'Failed to export workspace data');
    } finally {
      setIsExporting(false);
    }
  };

  /**
   * [SECURITY] Encrypt SMTP password before storing in the database.
   * Uses AES-GCM with a key derived from the workspace ID.
   * The Edge Function decrypts using SMTP_ENCRYPTION_KEY env secret.
   * Format: base64(iv):base64(ciphertext)
   */
  const encryptSmtpPassword = async (password: string): Promise<string> => {
    if (!password) return '';
    // If already encrypted (contains the separator), skip
    if (password.includes(':') && password.length > 30) return password;
    
    try {
      // Derive a key from workspace ID — the Edge Function uses SMTP_ENCRYPTION_KEY
      // to decrypt. We use the same key material approach.
      const keyMaterial = activeWorkspace?.id || 'default-key-material';
      const encoder = new TextEncoder();
      const keyData = await crypto.subtle.digest('SHA-256', encoder.encode(`mfp-smtp-${keyMaterial}`));
      
      const cryptoKey = await crypto.subtle.importKey(
        'raw', keyData, 'AES-GCM', false, ['encrypt']
      );
      
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const encrypted = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv }, cryptoKey, encoder.encode(password)
      );
      
      const ivB64 = btoa(String.fromCharCode(...iv));
      const cipherB64 = btoa(String.fromCharCode(...new Uint8Array(encrypted)));
      
      return `${ivB64}:${cipherB64}`;
    } catch (err) {
      console.error('Failed to encrypt SMTP password:', err);
      // Fallback: store as-is (backward compatibility)
      return password;
    }
  };

  const handleSaveSmtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace?.id) return;
    setIsSavingSmtp(true);
    try {
      const currentMetadata = connectionSettings?.metadata || {};
      
      // [SECURITY] Encrypt the SMTP password before saving to database
      const encryptedPass = await encryptSmtpPassword(smtpConfig.pass);
      const secureSmtpConfig = {
        ...smtpConfig,
        pass: encryptedPass
      };

      const newSettings = await upgradeCenterService.saveAppConnectionSettings(activeWorkspace.id, {
        ...connectionSettings,
        metadata: {
          ...currentMetadata,
          smtp: secureSmtpConfig
        }
      });
      setConnectionSettings(newSettings);
      showToast.success('SMTP configuration saved successfully');
    } catch (err: any) {
      console.error(err);
      showToast.error(err.message || 'Failed to save SMTP settings');
    } finally {
      setIsSavingSmtp(false);
    }
  };

  const handleTestSmtp = async () => {
    if (!activeWorkspace?.id || !profile?.email) return;
    setIsTestingSmtp(true);
    try {
      const result = await emailService.sendEmail({
        workspaceId: activeWorkspace.id,
        to: profile.email,
        subject: 'SMTP Connection Test - MediaFlow Pro',
        templateType: 'test',
        templateData: { workspaceName: workspaceData.name || 'Workspace' }
      });
      if (result.success) {
        showToast.success('Test email sent! Please check your inbox.');
      } else {
        throw new Error(result.error);
      }
    } catch (err: any) {
      console.error('SMTP Test Failed:', err);
      showToast.error(err.message || 'Failed to send test email. Check your configuration.');
    } finally {
      setIsTestingSmtp(false);
    }
  };

  const handleTransferOwnership = async () => {
    if (!activeWorkspace?.id || !transferToUserId || isTransferring) return;
    if (transferConfirmText !== workspaceData.name) {
      showToast.error('Workspace name does not match');
      return;
    }
    
    setIsTransferring(true);
    try {
      await workspaceService.transferOwnership(activeWorkspace.id, transferToUserId);
      showToast.success('Ownership transferred successfully!');
      setShowTransferModal(false);
      setTransferToUserId('');
      setTransferConfirmText('');
      await loadData(); // Reload data to update role to admin
    } catch (err: any) {
      console.error(err);
      showToast.error(err.message || 'Failed to transfer ownership');
    } finally {
      setIsTransferring(false);
    }
  };

  const handleDeleteWorkspace = async () => {
    if (!activeWorkspace?.id || !isAdmin || isDeletingWorkspace) return;
    if (deleteWorkspaceConfirmText !== activeWorkspace.name) {
      showToast.error('Workspace name does not match');
      return;
    }

    setIsDeletingWorkspace(true);
    try {
      await workspaceService.deleteWorkspace(activeWorkspace.id);
      showToast.success('Workspace deleted successfully.');
      setShowDeleteWorkspaceModal(false);
      
      await refreshWorkspaces();
      navigate('/');
    } catch (err: any) {
      console.error(err);
      showToast.error(err.message || 'Failed to delete workspace');
    } finally {
      setIsDeletingWorkspace(false);
    }
  };

  const handleIntegrationsSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace?.id || !isAdmin) return;
    setIsSaving(true);
    try {
      await settingsService.updateWorkspaceSettings(activeWorkspace.id, workspaceData);
      showToast.success('Workspace updated successfully.');
      loadData();
    } catch (err) {
      showToast.error('Failed to update workspace.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace?.id || !isAdmin) return;
    setIsSaving(true);
    try {
      await settingsService.updateWorkspaceSettings(activeWorkspace.id, workspaceData);
      showToast.success('Workspace updated successfully.');
      loadData();
    } catch (err) {
      showToast.error('Failed to update workspace.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace?.id) return;
    setIsSaving(true);
    try {
      await settingsService.updateUserPreferences(activeWorkspace.id, preferences);
      setIntegrations(settingsService.getIntegrationStatus(preferences));
      if (preferences.gemini_api_key) {
        localStorage.setItem('gemini_api_key', preferences.gemini_api_key);
      } else {
        localStorage.removeItem('gemini_api_key');
      }
      
      if (preferences.gemini_relay_enabled && preferences.gemini_relay_keys) {
        localStorage.setItem('gemini_relay_enabled', 'true');
        localStorage.setItem('gemini_relay_keys', JSON.stringify(preferences.gemini_relay_keys));
      } else {
        localStorage.removeItem('gemini_relay_enabled');
        localStorage.removeItem('gemini_relay_keys');
      }
      showToast.success('Preferences saved successfully.');
    } catch (err) {
      showToast.error('Failed to save preferences.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleThemeChange = (newTheme: string) => {
    setTheme(newTheme);
    localStorage.setItem('theme', newTheme);
    if (newTheme === 'dark' || (newTheme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    setPreferences(prev => ({ ...prev, theme: newTheme }));
    if (activeWorkspace?.id) {
       settingsService.updateUserPreferences(activeWorkspace.id, { ...preferences, theme: newTheme }).catch(()=>null);
    }
  };

  const handleCompactModeToggle = (val: boolean) => {
    setCompactMode(val);
    localStorage.setItem('compact_mode', val ? 'true' : 'false');
    setPreferences(prev => ({ ...prev, compact_mode: val }));
    if (activeWorkspace?.id) {
       settingsService.updateUserPreferences(activeWorkspace.id, { ...preferences, compact_mode: val }).catch(()=>null);
    }
  };

  if (isLoading) {
    return (
      <div className="h-[calc(100vh-64px)] flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-900/50">
        <Loader2 className="w-10 h-10 animate-spin text-indigo-600 mb-4" />
        <p className="text-slate-500 font-medium">Loading Settings...</p>
      </div>
    );
  }

  const tabs = [
    { id: 'profile', label: 'Profile', icon: User },
  ];

  if (isAdmin) {
    tabs.push({ id: 'workspace', label: 'Workspace', icon: Building });
  }

  tabs.push(
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'appearance', label: 'Appearance', icon: Palette },
    { id: 'integrations', label: 'Integrations', icon: Blocks }
  );

  if (role === 'owner' || role === 'admin') {
    tabs.push({ id: 'system_logs', label: 'System Logs', icon: Terminal });
  }

  tabs.push({ id: 'danger', label: 'Danger Zone', icon: AlertTriangle });

  const SETTINGS_SHELL = "h-full overflow-y-auto w-full max-w-[1080px] mx-auto px-6 py-8 pb-24";
  const SETTINGS_GRID = "grid grid-cols-1 md:grid-cols-[260px_minmax(0,1fr)] gap-8 md:gap-12 items-start";
  const SETTINGS_PANEL = "w-full rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm p-4 sm:p-8 lg:p-12 min-h-[740px]";
  const SETTINGS_INNER_SECTION = "rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/30 p-6";
  const SETTINGS_FORM_WIDTH = "w-full";

  const INPUT_CLASS = "h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100 dark:border-slate-700 dark:bg-slate-800/50 dark:text-white dark:focus:border-indigo-400 dark:focus:ring-indigo-900/30 transition-all";
  const LABEL_CLASS = "block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5";
  const HELPER_CLASS = "text-sm text-slate-500 mt-1.5";
  const SAVE_BTN_CLASS = "flex items-center gap-2 h-11 px-6 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-sm transition-colors shadow-sm disabled:opacity-50";

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50 dark:bg-slate-900/40 overflow-hidden relative">
      {/* Header */}
      <div className="flex-shrink-0 px-4 sm:px-6 py-4 sm:py-6 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 z-10 relative">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
            <div className="w-9 h-9 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-xl flex items-center justify-center shadow-sm shadow-indigo-500/20">
              <Settings size={18} className="text-white" />
            </div>
            Settings
          </h1>
          <p className="text-slate-500 text-xs mt-1.5 ml-[46px]">
            Manage your account and workspace preferences.
          </p>
        </div>
      </div>

      <div className={SETTINGS_SHELL}>
        <div className={SETTINGS_GRID}>
        
        {/* Sidebar Navigation */}
        <div className="w-full shrink-0">
        <nav className="flex md:flex-col overflow-x-auto space-x-2 md:space-x-0 md:space-y-1 pb-2 md:pb-0 scrollbar-hide">
          {tabs.map(tab => (
            <button type="button"
              key={tab.id}
              onClick={() => setActiveTab(tab.id as Tab)}
              className={`flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap shrink-0 md:w-full md:shrink ${
                activeTab === tab.id
                  ? tab.id === 'danger' 
                    ? 'bg-rose-50 text-rose-600 dark:bg-rose-900/20 dark:text-rose-400'
                    : 'bg-indigo-50 text-indigo-600 dark:bg-indigo-900/20 dark:text-indigo-400'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50'
              }`}
            >
              <tab.icon size={18} />
              {tab.label}
            </button>
          ))}
        </nav>
      </div>

      {/* Main Content Area */}
      <div className={SETTINGS_PANEL}>
        
        {/* TAB 1: PROFILE */}
        {activeTab === 'profile' && (
          <div className="animate-in fade-in w-full">
            <div className="mb-8 flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-900/20 dark:text-indigo-400">
                <User size={24} />
              </div>
              <div>
                <h2 className="text-2xl font-bold text-slate-950 dark:text-white">Profile Settings</h2>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Manage your personal identity and display information.</p>
              </div>
            </div>
            
            <form onSubmit={handleSaveProfile} className={`space-y-6 ${SETTINGS_FORM_WIDTH}`}>
              <div className="flex items-center gap-6 mb-2">
                 <div className="relative group">
                   <div className="w-20 h-20 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center overflow-hidden shrink-0 border border-slate-200 dark:border-slate-700 shadow-sm relative">
                      {profileData.avatar_url ? (
                        <img src={profileData.avatar_url} alt="Avatar" className="w-full h-full object-cover" />
                      ) : (
                        <User size={32} className="text-slate-400" />
                      )}
                      
                      {isUploadingAvatar && (
                        <div className="absolute inset-0 bg-white/50 dark:bg-slate-900/50 flex items-center justify-center">
                          <Loader2 size={24} className="animate-spin text-indigo-600" />
                        </div>
                      )}
                   </div>
                   
                   <label className="absolute inset-0 w-full h-full rounded-full cursor-pointer bg-black/50 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white text-xs font-bold">
                     <span className="mb-1">Upload</span>
                     <input type="file" accept="image/*" className="hidden" onChange={handleAvatarUpload} disabled={isUploadingAvatar} />
                   </label>
                 </div>
                 <div className="flex-1">
                   <label className={LABEL_CLASS}>Avatar URL</label>
                   <input 
                     type="url" 
                     value={profileData.avatar_url || ''}
                     onChange={e => setProfileData({...profileData, avatar_url: e.target.value})}
                     placeholder="https://example.com/avatar.jpg"
                     className={INPUT_CLASS}
                   />
                   <p className={HELPER_CLASS}>You can upload an image or paste a URL directly.</p>
                 </div>
              </div>

              <div>
                <label className={LABEL_CLASS}>Full Name</label>
                <input 
                  type="text" 
                  value={profileData.full_name || ''}
                  onChange={e => setProfileData({...profileData, full_name: e.target.value})}
                  required
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label className={LABEL_CLASS}>Email Address</label>
                <div className="relative">
                  <Mail className="absolute left-4 top-3.5 text-slate-400" size={18} />
                  <input 
                    type="email" 
                    value={session?.user?.email || ''}
                    readOnly
                    className="h-12 w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-11 pr-4 text-sm text-slate-500 shadow-sm cursor-not-allowed dark:border-slate-700 dark:bg-slate-900/50"
                  />
                </div>
                <p className={HELPER_CLASS}>Email cannot be changed directly in this MVP.</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={LABEL_CLASS}>Job Title</label>
                  <input 
                    type="text" 
                    value={profileData.job_title || ''}
                    onChange={e => setProfileData({...profileData, job_title: e.target.value})}
                    placeholder="e.g. Marketing Manager"
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Department</label>
                  <input 
                    type="text" 
                    value={profileData.department || ''}
                    onChange={e => setProfileData({...profileData, department: e.target.value})}
                    placeholder="e.g. Design"
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              <div className="pt-4">
                <button
                  type="submit"
                  disabled={isSaving}
                  className={SAVE_BTN_CLASS}
                >
                  {isSaving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                  Save Profile
                </button>
              </div>
            </form>
          </div>
        )}

        {/* TAB 2: WORKSPACE */}
        {activeTab === 'workspace' && (
          <div className="animate-in fade-in w-full">
            <div className="mb-8 flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-900/20 dark:text-indigo-400">
                <Building size={24} />
              </div>
              <div>
                <h2 className="text-2xl font-bold text-slate-950 dark:text-white">Workspace Settings</h2>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Manage the name, slug, and branding for this workspace.</p>
              </div>
            </div>
            
            {!isAdmin ? (
               <div className={`bg-slate-50 dark:bg-slate-800/30 border border-slate-200 dark:border-slate-800/50 rounded-2xl p-6 flex gap-4 items-start ${SETTINGS_FORM_WIDTH}`}>
                 <div className="bg-slate-200 dark:bg-slate-700 p-2 rounded-xl text-slate-500 dark:text-slate-400 shrink-0">
                   <Lock size={20} />
                 </div>
                 <div>
                    <h3 className="font-bold text-slate-900 dark:text-white">Access Restricted</h3>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Only workspace owners and admins can edit workspace settings. You currently have <strong className="uppercase">{role}</strong> access.</p>
                 </div>
               </div>
            ) : (
               <form onSubmit={handleSaveWorkspace} className={`space-y-8 ${SETTINGS_FORM_WIDTH}`}>
                 {/* Workspace Details Section */}
                 <div className="space-y-6">
                   <h3 className="font-bold text-slate-900 dark:text-white text-lg border-b border-slate-200 dark:border-slate-800 pb-2">Workspace Details</h3>
                   
                   <div>
                      <label className={LABEL_CLASS}>Workspace Name</label>
                      <input 
                        type="text" 
                        value={workspaceData.name || ''}
                        onChange={e => setWorkspaceData({...workspaceData, name: e.target.value})}
                        required
                        className={INPUT_CLASS}
                      />
                   </div>
                 
                 <div>
                    <label className={LABEL_CLASS}>Workspace Slug</label>
                    <div className="flex rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-100 dark:focus-within:border-indigo-400 dark:focus-within:ring-indigo-900/30 overflow-hidden transition-all bg-white dark:bg-slate-800/50">
                      <span className="flex items-center px-4 bg-slate-50 dark:bg-slate-800/80 border-r border-slate-200 dark:border-slate-700 text-slate-500 text-sm">{window.location.host}/</span>
                      <input 
                        type="text" 
                        value={workspaceData.slug || ''}
                        onChange={e => setWorkspaceData({...workspaceData, slug: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '')})}
                        required
                        className="h-12 flex-1 px-4 text-sm text-slate-900 dark:text-white bg-transparent outline-none font-mono"
                      />
                    </div>
                    <p className={HELPER_CLASS}>Used for your unique workspace URL. Letters, numbers, hyphens, and underscores only.</p>
                 </div>

                 <div className="flex items-center gap-6">
                    <div className="w-16 h-16 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center overflow-hidden shrink-0 border border-slate-200 dark:border-slate-700 shadow-sm">
                       {workspaceData.logo_url ? (
                         <img src={workspaceData.logo_url} alt="Logo" className="w-full h-full object-cover" />
                       ) : (
                         <Building size={24} className="text-slate-400" />
                       )}
                    </div>
                     <div className="flex-1">
                       <label className={LABEL_CLASS}>Logo URL</label>
                       <input 
                         type="url" 
                         value={workspaceData.logo_url || ''}
                         onChange={e => setWorkspaceData({...workspaceData, logo_url: e.target.value})}
                         placeholder="https://example.com/logo.png"
                         className={INPUT_CLASS}
                       />
                     </div>
                  </div>
                 </div>

                 {/* SEO & Metadata Section */}
                 <div className="space-y-6 pt-4">
                   <h3 className="font-bold text-slate-900 dark:text-white text-lg border-b border-slate-200 dark:border-slate-800 pb-2">SEO & Metadata</h3>
                   <p className="text-sm text-slate-500 dark:text-slate-400">Configure how your workspace appears on search engines and social media.</p>

                   <div>
                      <label className={LABEL_CLASS}>SEO Title (Head)</label>
                      <input 
                        type="text" 
                        value={workspaceData.seo_title || ''}
                        onChange={e => setWorkspaceData({...workspaceData, seo_title: e.target.value})}
                        placeholder="e.g. MediaFlow Pro - Content Management"
                        className={INPUT_CLASS}
                      />
                   </div>

                   <div>
                      <label className={LABEL_CLASS}>SEO Description (Meta)</label>
                      <textarea 
                        value={workspaceData.seo_description || ''}
                        onChange={e => setWorkspaceData({...workspaceData, seo_description: e.target.value})}
                        placeholder="A short description of your workspace for search engines..."
                        rows={3}
                        className={INPUT_CLASS}
                      />
                   </div>

                   <div className="flex items-center gap-6">
                      <div className="relative group">
                        <div className="w-16 h-16 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center overflow-hidden shrink-0 border border-slate-200 dark:border-slate-700 shadow-sm relative">
                           {workspaceData.seo_favicon_url ? (
                             <img src={workspaceData.seo_favicon_url} alt="Favicon" className="w-full h-full object-cover" />
                           ) : (
                             <span className="text-xs font-bold text-slate-400">FAV</span>
                           )}
                           
                           {isUploadingFavicon && (
                             <div className="absolute inset-0 bg-white/50 dark:bg-slate-900/50 flex items-center justify-center">
                               <Loader2 size={24} className="animate-spin text-indigo-600" />
                             </div>
                           )}
                        </div>
                        <label className="absolute inset-0 w-full h-full rounded-xl cursor-pointer bg-black/50 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white text-xs font-bold">
                          <span className="mb-1">Upload</span>
                          <input type="file" accept=".ico,.png,.svg" className="hidden" onChange={handleFaviconUpload} disabled={isUploadingFavicon} />
                        </label>
                      </div>
                      <div className="flex-1">
                        <label className={LABEL_CLASS}>Favicon URL</label>
                        <input 
                          type="url" 
                          value={workspaceData.seo_favicon_url || ''}
                          onChange={e => setWorkspaceData({...workspaceData, seo_favicon_url: e.target.value})}
                          placeholder="https://example.com/favicon.ico"
                          className={INPUT_CLASS}
                        />
                        <p className={HELPER_CLASS}>Square image, ideally 32x32px (.ico, .png, .svg).</p>
                      </div>
                   </div>

                   <div className="flex items-center gap-6">
                      <div className="relative group">
                        <div className="w-24 h-16 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center overflow-hidden shrink-0 border border-slate-200 dark:border-slate-700 shadow-sm relative">
                           {workspaceData.seo_og_image_url ? (
                             <img src={workspaceData.seo_og_image_url} alt="OG Placeholder" className="w-full h-full object-cover" />
                           ) : (
                             <span className="text-xs font-bold text-slate-400 text-center leading-tight">OG<br/>Image</span>
                           )}
                           
                           {isUploadingOgImage && (
                             <div className="absolute inset-0 bg-white/50 dark:bg-slate-900/50 flex items-center justify-center">
                               <Loader2 size={24} className="animate-spin text-indigo-600" />
                             </div>
                           )}
                        </div>
                        <label className="absolute inset-0 w-full h-full rounded-xl cursor-pointer bg-black/50 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white text-xs font-bold">
                          <span className="mb-1">Upload</span>
                          <input type="file" accept="image/*" className="hidden" onChange={handleOgImageUpload} disabled={isUploadingOgImage} />
                        </label>
                      </div>
                      <div className="flex-1">
                        <label className={LABEL_CLASS}>Search Console / OG Image URL</label>
                        <input 
                          type="url" 
                          value={workspaceData.seo_og_image_url || ''}
                          onChange={e => setWorkspaceData({...workspaceData, seo_og_image_url: e.target.value})}
                          placeholder="https://example.com/og-image.jpg"
                          className={INPUT_CLASS}
                        />
                        <p className={HELPER_CLASS}>Displayed when sharing links or in search consoles (1200x630px recommended).</p>
                      </div>
                   </div>
                 </div>

                 <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                    <button
                      type="submit"
                      disabled={isSaving || !workspaceData.name || !workspaceData.slug}
                      className={SAVE_BTN_CLASS}
                    >
                      {isSaving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                      Save Workspace
                    </button>
                 </div>
               </form>
            )}
          </div>
        )}

        {/* TAB 3: NOTIFICATIONS */}
        {activeTab === 'notifications' && (
          <div className="animate-in fade-in w-full">
            <div className="mb-8 flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-900/20 dark:text-indigo-400">
                <Bell size={24} />
              </div>
              <div>
                <h2 className="text-2xl font-bold text-slate-950 dark:text-white">Notification Preferences</h2>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Choose how and when MediaFlow should notify you.</p>
              </div>
            </div>

            <form onSubmit={handleSavePreferences} className={SETTINGS_FORM_WIDTH}>
               <div className="space-y-6">
                  
                  {/* Delivery Methods */}
                  <div className={SETTINGS_INNER_SECTION}>
                    <h3 className="font-bold text-slate-900 dark:text-white mb-4">Delivery Methods</h3>
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                         <div>
                            <p className="font-semibold text-slate-900 dark:text-white text-sm">In-App Notifications</p>
                            <p className="text-xs text-slate-500 mt-0.5">Receive alerts inside the MediaFlow application.</p>
                         </div>
                         <button 
                           type="button"
                           onClick={() => setPreferences({...preferences, in_app_notifications: !preferences.in_app_notifications})}
                           className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none ${preferences.in_app_notifications ? 'bg-indigo-600' : 'bg-slate-200 dark:bg-slate-700'}`}
                         >
                            <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${preferences.in_app_notifications ? 'translate-x-6' : 'translate-x-1'}`} />
                         </button>
                      </div>
                      <div className="h-px bg-slate-200 dark:bg-slate-700/50" />
                      <div className="flex items-center justify-between">
                         <div>
                            <div className="flex items-center gap-2">
                               <p className={`font-semibold text-sm ${hasStandardPlan ? 'text-slate-900 dark:text-white' : 'text-slate-500'}`}>Email Notifications</p>
                               {!hasStandardPlan && <Lock size={12} className="text-slate-400" />}
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5">Receive summaries and urgent alerts via email. {hasStandardPlan ? '' : '(Requires Standard Plan)'}</p>
                         </div>
                         <button 
                           type="button"
                           disabled={!hasStandardPlan}
                           onClick={() => setPreferences({...preferences, email_notifications: !preferences.email_notifications})}
                           className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none disabled:opacity-50 ${preferences.email_notifications && hasStandardPlan ? 'bg-indigo-600' : 'bg-slate-200 dark:bg-slate-700'}`}
                         >
                            <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${preferences.email_notifications && hasStandardPlan ? 'translate-x-6' : 'translate-x-1'}`} />
                         </button>
                      </div>
                    </div>
                  </div>

                  {/* Triggers */}
                  <div className={SETTINGS_INNER_SECTION}>
                    <h3 className="font-bold text-slate-900 dark:text-white mb-4">Notification Triggers</h3>
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                         <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Campaign Updates</span>
                         <button type="button" onClick={() => setPreferences({...preferences, campaign_updates: !preferences.campaign_updates})} className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none ${preferences.campaign_updates ? 'bg-indigo-600' : 'bg-slate-200 dark:bg-slate-700'}`}>
                            <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${preferences.campaign_updates ? 'translate-x-6' : 'translate-x-1'}`} />
                         </button>
                      </div>
                      <div className="h-px bg-slate-200 dark:bg-slate-700/50" />
                      <div className="flex items-center justify-between">
                         <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Task Assignments</span>
                         <button type="button" onClick={() => setPreferences({...preferences, task_assignments: !preferences.task_assignments})} className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none ${preferences.task_assignments ? 'bg-indigo-600' : 'bg-slate-200 dark:bg-slate-700'}`}>
                            <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${preferences.task_assignments ? 'translate-x-6' : 'translate-x-1'}`} />
                         </button>
                      </div>
                      <div className="h-px bg-slate-200 dark:bg-slate-700/50" />
                      <div className="flex items-center justify-between">
                         <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Review Requests</span>
                         <button type="button" onClick={() => setPreferences({...preferences, review_requests: !preferences.review_requests})} className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none ${preferences.review_requests ? 'bg-indigo-600' : 'bg-slate-200 dark:bg-slate-700'}`}>
                            <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${preferences.review_requests ? 'translate-x-6' : 'translate-x-1'}`} />
                         </button>
                      </div>
                      <div className="h-px bg-slate-200 dark:bg-slate-700/50" />
                      <div className="flex items-center justify-between">
                         <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Comments & Mentions</span>
                         <button type="button" onClick={() => setPreferences({...preferences, comments_mentions: !preferences.comments_mentions})} className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none ${preferences.comments_mentions ? 'bg-indigo-600' : 'bg-slate-200 dark:bg-slate-700'}`}>
                            <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${preferences.comments_mentions ? 'translate-x-6' : 'translate-x-1'}`} />
                         </button>
                      </div>
                      <div className="h-px bg-slate-200 dark:bg-slate-700/50" />
                      <div className="flex items-center justify-between">
                         <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Approval Workflow Updates</span>
                         <button type="button" onClick={() => setPreferences({...preferences, approval_updates: !preferences.approval_updates})} className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none ${preferences.approval_updates ? 'bg-indigo-600' : 'bg-slate-200 dark:bg-slate-700'}`}>
                            <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${preferences.approval_updates ? 'translate-x-6' : 'translate-x-1'}`} />
                         </button>
                      </div>
                    </div>
                  </div>
                  
                  {/* Digessts */}
                  <div className={SETTINGS_INNER_SECTION}>
                    <div className="flex items-center justify-between">
                       <div>
                          <div className="flex items-center gap-2">
                             <p className={`font-semibold text-sm ${hasProPlan ? 'text-slate-900 dark:text-white' : 'text-slate-500'}`}>Weekly Summary Digest</p>
                             {!hasProPlan && <Lock size={12} className="text-slate-400" />}
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">A weekly email summarizing workspace activity. {hasProPlan ? '' : '(Requires Pro Plan)'}</p>
                       </div>
                       <button 
                         type="button"
                         disabled={!hasProPlan}
                         onClick={() => setPreferences({...preferences, weekly_summary: !preferences.weekly_summary})}
                         className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none disabled:opacity-50 ${preferences.weekly_summary && hasProPlan ? 'bg-indigo-600' : 'bg-slate-200 dark:bg-slate-700'}`}
                       >
                          <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${preferences.weekly_summary && hasProPlan ? 'translate-x-6' : 'translate-x-1'}`} />
                       </button>
                    </div>
                  </div>
               </div>
               
               <div className="pt-4">
                  <button
                    type="submit"
                    disabled={isSaving}
                    className={SAVE_BTN_CLASS}
                  >
                    {isSaving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                    Save Preferences
                  </button>
               </div>
            </form>
          </div>
        )}

        {/* TAB 4: APPEARANCE */}
        {activeTab === 'appearance' && (
          <div className="animate-in fade-in w-full">
            <div className="mb-8 flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-900/20 dark:text-indigo-400">
                <Palette size={24} />
              </div>
              <div>
                <h2 className="text-2xl font-bold text-slate-950 dark:text-white">Appearance</h2>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Customize how MediaFlow looks on your device.</p>
              </div>
            </div>
            
            <div className={`space-y-6 ${SETTINGS_FORM_WIDTH}`}>
               <div className={SETTINGS_INNER_SECTION}>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-4">Theme</h3>
                  <div className="grid grid-cols-3 gap-4">
                     {['light', 'dark', 'system'].map(t => (
                       <button type="button"
                         key={t}
                         onClick={() => handleThemeChange(t)}
                         className={`p-4 rounded-2xl border-2 transition-all flex flex-col items-center gap-3 ${
                           theme === t 
                             ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-900/20' 
                             : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-white dark:bg-slate-900'
                         }`}
                       >
                         <div className={`w-12 h-12 rounded-full flex items-center justify-center mb-1 ${
                           theme === t ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-800 dark:text-indigo-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                         }`}>
                           {t === 'light' ? '☀️' : t === 'dark' ? '🌙' : '💻'}
                         </div>
                         <span className="text-sm font-bold capitalize text-slate-700 dark:text-slate-300">{t}</span>
                       </button>
                     ))}
                  </div>
               </div>

               <div className={SETTINGS_INNER_SECTION}>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-4">Layout Density</h3>
                  <div className="flex items-center justify-between">
                     <div>
                        <p className="font-semibold text-slate-900 dark:text-white text-sm">Compact Mode</p>
                        <p className="text-xs text-slate-500">Reduce padding and use smaller fonts to fit more data on screen.</p>
                     </div>
                     <button type="button" 
                        onClick={() => handleCompactModeToggle(!compactMode)}
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none ${compactMode ? 'bg-indigo-600' : 'bg-slate-200 dark:bg-slate-700'}`}
                      >
                         <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${compactMode ? 'translate-x-6' : 'translate-x-1'}`} />
                      </button>
                   </div>
                </div>

                <div className={SETTINGS_INNER_SECTION}>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-4">Primary Theme Color</h3>
                  <div className="flex items-center gap-4">
                    <label className="relative w-12 h-12 rounded-2xl shadow-sm border-2 border-slate-200 dark:border-slate-700 cursor-pointer flex items-center justify-center overflow-hidden transition-transform hover:scale-105">
                      <div className="absolute inset-0" style={{ backgroundColor: themeColor }}></div>
                      <input 
                        type="color" 
                        value={themeColor} 
                        onChange={(e) => setThemeColor(e.target.value)}
                        className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                      />
                    </label>
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white text-sm">Accent Color</p>
                      <p className="text-xs text-slate-500">Choose the primary color used for buttons, active states, and highlights.</p>
                      <div className="flex gap-2 mt-2">
                        {['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#8b5cf6'].map(color => (
                          <button type="button"
                            key={color}
                            onClick={() => setThemeColor(color)}
                            className={`w-6 h-6 rounded-full shadow-sm border transition-transform hover:scale-110 ${themeColor === color ? 'ring-2 ring-offset-2 ring-indigo-500 dark:ring-offset-slate-900' : 'border-transparent'}`}
                            style={{ backgroundColor: color }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                <div className={SETTINGS_INNER_SECTION}>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-4">Landing Page Configuration</h3>
                  
                  <div className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Layout Template</label>
                      <div className="grid grid-cols-3 gap-3">
                        {['default', 'split', 'minimalist'].map(tpl => (
                          <button type="button"
                            key={tpl}
                            onClick={() => updateLandingPageConfig({ template: tpl as any })}
                            className={`p-3 rounded-xl border transition-all text-left ${
                              landingPageConfig.template === tpl 
                                ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-900/20' 
                                : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                            }`}
                          >
                            <span className="text-sm font-bold capitalize text-slate-700 dark:text-slate-300 block mb-1">{tpl}</span>
                            <div className="w-full h-12 bg-slate-100 dark:bg-slate-800 rounded overflow-hidden flex items-center justify-center text-[8px] text-slate-400">
                              Preview
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Hero Title</label>
                      <input 
                        type="text" 
                        value={landingPageConfig.heroTitle}
                        onChange={(e) => updateLandingPageConfig({ heroTitle: e.target.value })}
                        className="w-full p-2.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Hero Subtitle</label>
                      <textarea 
                        value={landingPageConfig.heroSubtitle}
                        onChange={(e) => updateLandingPageConfig({ heroSubtitle: e.target.value })}
                        className="w-full p-2.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white min-h-[80px]"
                      />
                    </div>
                  </div>
                </div>

                <div className={SETTINGS_INNER_SECTION}>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-4">Productivity Tools</h3>
                  <div className="flex items-center justify-between">
                     <div>
                        <p className="font-semibold text-slate-900 dark:text-white text-sm">Floating Countdown Timer</p>
                        <p className="text-xs text-slate-500">Enable a floating timer widget to help manage your time and focus sessions.</p>
                     </div>
                     <button type="button" 
                        onClick={toggleFloatingTimer}
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none ${isFloatingTimerOpen ? 'bg-indigo-600' : 'bg-slate-200 dark:bg-slate-700'}`}
                      >
                         <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${isFloatingTimerOpen ? 'translate-x-6' : 'translate-x-1'}`} />
                      </button>
                   </div>
               </div>
               
               {/* UI Preview Card */}
               <div className="pt-6">
                 <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-4">Preview</h3>
                 <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden select-none">
                    <div className={`border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 flex items-center gap-3 ${compactMode ? 'p-2' : 'p-4'}`}>
                       <div className="w-3 h-3 rounded-full bg-rose-400" />
                       <div className="w-3 h-3 rounded-full bg-amber-400" />
                       <div className="w-3 h-3 rounded-full bg-emerald-400" />
                    </div>
                    <div className={`flex ${compactMode ? 'p-4 gap-4' : 'p-6 gap-6'}`}>
                       <div className="w-48 space-y-3 hidden sm:block">
                          <div className="h-8 rounded-lg bg-slate-100 dark:bg-slate-800 w-full" />
                          <div className="h-8 rounded-lg bg-indigo-50 dark:bg-indigo-900/20 w-3/4" />
                          <div className="h-8 rounded-lg bg-slate-100 dark:bg-slate-800 w-5/6" />
                       </div>
                       <div className="flex-1 space-y-4">
                          <div className={`h-6 rounded bg-slate-200 dark:bg-slate-700 w-1/3`} />
                          <div className={`space-y-2 ${compactMode ? 'mt-2' : ''}`}>
                             <div className={`${compactMode ? 'h-3' : 'h-4'} rounded bg-slate-100 dark:bg-slate-800 w-full`} />
                             <div className={`${compactMode ? 'h-3' : 'h-4'} rounded bg-slate-100 dark:bg-slate-800 w-5/6`} />
                             <div className={`${compactMode ? 'h-3' : 'h-4'} rounded bg-slate-100 dark:bg-slate-800 w-4/6`} />
                          </div>
                          <div className={`${compactMode ? 'h-8' : 'h-10'} rounded-xl bg-indigo-600 w-32 mt-4`} />
                       </div>
                    </div>
                 </div>
               </div>
               
            </div>
          </div>
        )}

        {/* TAB 5: INTEGRATIONS */}
        {activeTab === 'integrations' && (
          <div className="animate-in fade-in w-full">
            <div className="mb-8 flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-900/20 dark:text-indigo-400">
                <Blocks size={24} />
              </div>
              <div>
                <h2 className="text-2xl font-bold text-slate-950 dark:text-white">Integrations</h2>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Review connected services and configuration status.</p>
              </div>
            </div>
            
            <div className={`space-y-4 ${SETTINGS_FORM_WIDTH}`}>
               {integrations && Object.entries(integrations).map(([key, data]: [string, any]) => {
                  const isConnected = data.status === 'Connected' || data.status === 'Configured';
                  
                  return (
                    <React.Fragment key={key}>
                      <div className={`${SETTINGS_INNER_SECTION} flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
                         <div className="flex items-center gap-4">
                            <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-xl shrink-0 ${isConnected ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-900/30' : 'bg-slate-100 text-slate-400 dark:bg-slate-800'}`}>
                               {key === 'supabase' ? <Database size={24} /> : 
                                key === 'gemini' ? '✨' : 
                                key === 'realtime' ? <RefreshCw size={24} /> : 
                                key === 'storage' ? <Download size={24} /> : 
                                <Blocks size={24} />}
                            </div>
                            <div>
                               <h4 className="font-bold text-slate-900 dark:text-white capitalize">{key.replace(/([A-Z])/g, ' $1').trim()}</h4>
                               <p className="text-xs text-slate-500">{data.description}</p>
                            </div>
                         </div>
                         
                         <div className="flex items-center gap-3 w-full sm:w-auto mt-3 sm:mt-0">
                           {key === 'gemini' ? (
                              <form 
                                onSubmit={handleSavePreferences} 
                                className="flex items-center gap-2 w-full sm:w-auto"
                              >
                                 {isConnected && preferences.gemini_api_key ? (
                                    <>
                                      <div className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 rounded-md text-[11px] font-bold uppercase tracking-wide border border-emerald-200 dark:border-emerald-500/20 shadow-sm">
                                        <Database size={12} />
                                        CONNECTED
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const newPrefs = { ...preferences, gemini_api_key: '' };
                                          setPreferences(newPrefs);
                                          if (activeWorkspace?.id) {
                                            settingsService.updateUserPreferences(activeWorkspace.id, newPrefs)
                                              .then(() => {
                                                setIntegrations(settingsService.getIntegrationStatus(newPrefs));
                                                showToast.success('API Key disconnected');
                                              });
                                          }
                                        }}
                                        className="h-9 px-4 bg-rose-50 hover:bg-rose-100 text-rose-600 dark:bg-rose-900/20 dark:hover:bg-rose-900/40 dark:text-rose-400 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ml-2"
                                      >
                                        Remove
                                      </button>
                                    </>
                                 ) : (
                                    <>
                                      <input 
                                        type="password"
                                        placeholder="Enter API Key"
                                        value={preferences.gemini_api_key || ''}
                                        onChange={e => setPreferences({...preferences, gemini_api_key: e.target.value})}
                                        className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs flex-1 sm:w-48 outline-none focus:border-indigo-500 dark:text-white"
                                      />
                                      <button 
                                        type="submit" 
                                        disabled={isSaving}
                                        className="h-9 px-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition-colors disabled:opacity-50 whitespace-nowrap"
                                      >
                                        {isSaving ? 'Saving...' : 'Connect'}
                                      </button>
                                    </>
                                 )}
                              </form>
                           ) : (
                              <div className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                                isConnected ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400' : 'bg-slate-100 text-slate-500 dark:bg-slate-800'
                              }`}>
                                 {data.status}
                              </div>
                           )}
                         </div>
                      </div>

                      {key === 'gemini' && isConnected && (
                        <div className="mt-2 p-5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50">
                          <div className="flex items-center justify-between mb-4">
                            <div>
                              <h5 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                <Key size={16} className="text-indigo-600 dark:text-indigo-400" />
                                Activate Relay API
                              </h5>
                              <p className="text-xs text-slate-500 mt-1">Add backup API keys. If one key hits the rate limit (429), the system will seamlessly switch to the next key.</p>
                            </div>
                            <label className="relative inline-flex items-center cursor-pointer">
                              <input 
                                type="checkbox" 
                                className="sr-only peer"
                                checked={preferences.gemini_relay_enabled || false}
                                onChange={(e) => {
                                  const enabled = e.target.checked;
                                  const newPrefs = { ...preferences, gemini_relay_enabled: enabled, gemini_relay_keys: preferences.gemini_relay_keys || [] };
                                  setPreferences(newPrefs);
                                }}
                              />
                              <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-indigo-300 dark:peer-focus:ring-indigo-800 rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-slate-600 peer-checked:bg-indigo-600"></div>
                            </label>
                          </div>

                          {preferences.gemini_relay_enabled && (
                            <div className="space-y-3 mt-4">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                                  Backup Keys ({(preferences.gemini_relay_keys?.length || 0)}/10)
                                </span>
                              </div>
                              
                              {(preferences.gemini_relay_keys || []).map((relayKey, idx) => (
                                <div key={idx} className="flex items-center gap-2">
                                  <div className="flex-1 relative">
                                    <input
                                      type="password"
                                      value={relayKey}
                                      onChange={(e) => {
                                        const newKeys = [...(preferences.gemini_relay_keys || [])];
                                        newKeys[idx] = e.target.value;
                                        setPreferences({ ...preferences, gemini_relay_keys: newKeys });
                                      }}
                                      placeholder="Enter backup Gemini API Key"
                                      className="w-full h-9 pl-3 pr-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs outline-none focus:border-indigo-500 dark:text-white"
                                    />
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const newKeys = [...(preferences.gemini_relay_keys || [])];
                                      newKeys.splice(idx, 1);
                                      setPreferences({ ...preferences, gemini_relay_keys: newKeys });
                                    }}
                                    className="p-2 text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/30 rounded-lg transition-colors"
                                  >
                                    <X size={16} />
                                  </button>
                                </div>
                              ))}

                              <div className="flex items-center gap-3 pt-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const currentKeys = preferences.gemini_relay_keys || [];
                                    if (currentKeys.length < 10) {
                                      setPreferences({ ...preferences, gemini_relay_keys: [...currentKeys, ''] });
                                    }
                                  }}
                                  disabled={(preferences.gemini_relay_keys?.length || 0) >= 10}
                                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/30 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 rounded-lg transition-colors disabled:opacity-50"
                                >
                                  <Plus size={14} /> Add Backup Key
                                </button>
                                <button
                                  type="button"
                                  onClick={handleSavePreferences}
                                  disabled={isSaving}
                                  className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors disabled:opacity-50 ml-auto"
                                >
                                  {isSaving ? 'Saving...' : 'Save Configuration'}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </React.Fragment>
                  );
               })}

               {/* Custom SMTP Email Configuration */}
               {isAdmin && (
                 <div className="mt-8 pt-8 border-t border-slate-200 dark:border-slate-800">
                   <div className="mb-6">
                     <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                       <Mail size={20} className="text-indigo-600 dark:text-indigo-400" />
                       Custom SMTP Email Server
                     </h3>
                     <p className="text-sm text-slate-500 mt-1">Configure your own SMTP server to send workspace notifications (e.g., Task Assigned, Access Alerts). Credentials are encrypted.</p>
                   </div>
                   
                   <form onSubmit={handleSaveSmtp} className={`${SETTINGS_INNER_SECTION} space-y-6`}>
                     <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                       <div>
                         <label className={LABEL_CLASS}>SMTP Host</label>
                         <input 
                           type="text" 
                           required
                           placeholder="smtp.example.com"
                           value={smtpConfig.host}
                           onChange={e => setSmtpConfig({...smtpConfig, host: e.target.value})}
                           className={INPUT_CLASS}
                         />
                       </div>
                       <div>
                         <label className={LABEL_CLASS}>SMTP Port</label>
                         <input 
                           type="text" 
                           required
                           placeholder="465 or 587"
                           value={smtpConfig.port}
                           onChange={e => setSmtpConfig({...smtpConfig, port: e.target.value})}
                           className={INPUT_CLASS}
                         />
                       </div>
                       <div>
                         <label className={LABEL_CLASS}>SMTP Username</label>
                         <input 
                           type="text" 
                           required
                           placeholder="noreply@example.com"
                           value={smtpConfig.user}
                           onChange={e => setSmtpConfig({...smtpConfig, user: e.target.value})}
                           className={INPUT_CLASS}
                         />
                       </div>
                       <div>
                         <label className={LABEL_CLASS}>SMTP Password</label>
                         <input 
                           type="password" 
                           required
                           placeholder="••••••••"
                           value={smtpConfig.pass}
                           onChange={e => setSmtpConfig({...smtpConfig, pass: e.target.value})}
                           className={INPUT_CLASS}
                         />
                       </div>
                       <div>
                         <label className={LABEL_CLASS}>From Name</label>
                         <input 
                           type="text" 
                           required
                           placeholder="My Company System"
                           value={smtpConfig.fromName}
                           onChange={e => setSmtpConfig({...smtpConfig, fromName: e.target.value})}
                           className={INPUT_CLASS}
                         />
                       </div>
                       <div>
                         <label className={LABEL_CLASS}>From Email</label>
                         <input 
                           type="email" 
                           required
                           placeholder="noreply@example.com"
                           value={smtpConfig.fromEmail}
                           onChange={e => setSmtpConfig({...smtpConfig, fromEmail: e.target.value})}
                           className={INPUT_CLASS}
                         />
                       </div>
                     </div>
                     
                     <div className="flex items-center gap-3 pt-2">
                       <input 
                         type="checkbox" 
                         id="smtp-secure"
                         checked={smtpConfig.secure}
                         onChange={e => setSmtpConfig({...smtpConfig, secure: e.target.checked})}
                         className="w-4 h-4 text-indigo-600 rounded border-slate-300"
                       />
                       <label htmlFor="smtp-secure" className="text-sm font-medium text-slate-700 dark:text-slate-300">
                         Use SSL/TLS (Secure Connection)
                       </label>
                     </div>

                     <div className="flex items-center justify-end gap-3 pt-6 border-t border-slate-200 dark:border-slate-700">
                        <button 
                          type="button"
                          onClick={handleTestSmtp}
                          disabled={isTestingSmtp || !smtpConfig.host}
                          className="px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-lg text-sm font-bold transition-colors disabled:opacity-50 flex items-center gap-2"
                        >
                          {isTestingSmtp ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
                          Test Connection
                        </button>
                        <button 
                          type="submit"
                          disabled={isSavingSmtp}
                          className="px-6 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-bold transition-colors disabled:opacity-50 flex items-center gap-2"
                        >
                          {isSavingSmtp ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                          Save SMTP Config
                        </button>
                     </div>
                   </form>
                 </div>
               )}
            </div>
          </div>
        )}

        {/* TAB 6: DANGER ZONE */}
        {activeTab === 'danger' && (
          <div className="animate-in fade-in w-full">
            <div className="mb-8 flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 dark:bg-rose-900/20 dark:text-rose-400">
                <AlertTriangle size={24} />
              </div>
              <div>
                <h2 className="text-2xl font-bold text-slate-950 dark:text-white">Danger Zone</h2>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Review sensitive workspace and account actions. Destructive actions are disabled in this MVP.</p>
              </div>
            </div>
            
            <div className={`space-y-6 border border-rose-200 dark:border-rose-900/50 rounded-2xl p-6 bg-rose-50/30 dark:bg-rose-950/10 ${SETTINGS_FORM_WIDTH}`}>
               
               <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-6 border-b border-rose-100 dark:border-rose-900/30">
                  <div className="flex-1 sm:pr-4">
                    <h4 className="font-bold text-slate-900 dark:text-white">Export Workspace Data</h4>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">Download all campaigns, tasks, and media assets in a single JSON file for backup.</p>
                  </div>
                  <button type="button" 
                    onClick={handleExportData}
                    disabled={isExporting}
                    className="w-full sm:w-auto justify-center shrink-0 h-10 px-4 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-lg text-sm font-bold border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 flex items-center gap-2"
                  >
                    {isExporting ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
                    {isExporting ? 'Exporting...' : 'Export Data'}
                  </button>
               </div>
               
               <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-6 border-b border-rose-100 dark:border-rose-900/30">
                  <div className="flex-1 sm:pr-4">
                    <h4 className="font-bold text-slate-900 dark:text-white">Import Workspace Data</h4>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">Restore data from a JSON backup file. This will safely overwrite existing matching records.</p>
                  </div>
                  <label className={`w-full sm:w-auto justify-center shrink-0 h-10 px-4 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-lg text-sm font-bold border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center gap-2 ${isExporting ? 'opacity-50 cursor-not-allowed pointer-events-none' : 'cursor-pointer'}`}>
                    <input 
                      type="file" 
                      accept=".json" 
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        if (!activeWorkspace?.id) return;
                        
                        setIsExporting(true); // Re-use loading state
                        try {
                          const text = await file.text();
                          const { exportService } = await import('../services/exportService');
                          await exportService.importWorkspaceData(activeWorkspace.id, text);
                          showToast.success('Data imported successfully!');
                          // Trigger a reload to show imported data
                          setTimeout(() => window.location.reload(), 1500);
                        } catch (err: any) {
                          showToast.error(err.message || 'Failed to import data');
                        } finally {
                          setIsExporting(false);
                          e.target.value = ''; // Reset input
                        }
                      }}
                      disabled={isExporting}
                    />
                    {isExporting ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
                    {isExporting ? 'Importing...' : 'Import Data'}
                  </label>
               </div>
               
               <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-6 border-b border-rose-100 dark:border-rose-900/30">
                  <div className="flex-1 sm:pr-4">
                    <h4 className="font-bold text-slate-900 dark:text-white">Transfer Ownership</h4>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">Transfer full admin rights to another user. You will be demoted to an Admin.</p>
                  </div>
                  <button type="button" 
                    onClick={() => setShowTransferModal(true)}
                    disabled={role !== 'owner'}
                    className="w-full sm:w-auto justify-center shrink-0 h-10 px-4 bg-white dark:bg-slate-800 text-rose-600 dark:text-rose-400 rounded-lg text-sm font-bold border border-rose-200 dark:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-900/30 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    Transfer
                  </button>
               </div>
               
               <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-6 border-b border-rose-100 dark:border-rose-900/30">
                  <div className="flex-1 sm:pr-4">
                    <h4 className="font-bold text-rose-600 dark:text-rose-500">Delete Workspace</h4>
                    <p className="text-xs text-rose-500/70 mt-1 leading-relaxed">Permanently remove this workspace and all its data. Disabled to prevent accidental data loss.</p>
                  </div>
                  <button type="button" 
                    onClick={() => setShowDeleteWorkspaceModal(true)}
                    disabled={role !== 'owner'}
                    className="w-full sm:w-auto justify-center shrink-0 h-10 px-4 bg-rose-100 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400 rounded-lg text-sm font-bold border border-rose-200 dark:border-rose-800 hover:bg-rose-200 dark:hover:bg-rose-900/50 disabled:opacity-50 disabled:cursor-not-allowed flex items-center transition-colors">
                    Delete Workspace
                  </button>
               </div>

               <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pt-2">
                  <div className="flex-1 sm:pr-4">
                    <h4 className="font-bold text-rose-600 dark:text-rose-500">Delete Account</h4>
                    <p className="text-xs text-rose-500/70 mt-1 leading-relaxed">Permanently delete your personal profile and data. Disabled until account deletion flow is safely implemented.</p>
                  </div>
                  <button type="button" disabled className="w-full sm:w-auto justify-center shrink-0 h-10 px-4 bg-rose-100 dark:bg-rose-900/30 text-rose-500 dark:text-rose-400 rounded-lg text-sm font-bold cursor-not-allowed border border-rose-200 dark:border-rose-800 flex items-center">
                    Disabled for MVP
                  </button>
               </div>
             </div>
           </div>
         )}

        {/* TAB 7: SYSTEM LOGS */}
        {activeTab === 'system_logs' && (
          <div className="animate-in fade-in w-full">
            <div className="mb-8 flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                <Terminal size={24} />
              </div>
              <div>
                <h2 className="text-2xl font-bold text-slate-950 dark:text-white">System Debug Logs</h2>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Review system errors and debugging information (Visible to Owners & Admins only).</p>
              </div>
            </div>
            
            <SystemLogsTab />
          </div>
        )}

      </div>
      </div>

      {/* Transfer Ownership Modal */}
      {showTransferModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-6 space-y-4">
              <div className="w-12 h-12 bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 rounded-full flex items-center justify-center mb-4">
                <AlertTriangle size={24} />
              </div>
              <h3 className="text-xl font-bold text-slate-900 dark:text-white">Transfer Ownership</h3>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Are you sure you want to transfer the ownership of <strong>{workspaceData.name}</strong>? You will lose Owner privileges and be demoted to an Admin. This action cannot be easily undone.
              </p>
              
              <div className="space-y-3 mt-4">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Select New Owner</label>
                <select
                  value={transferToUserId}
                  onChange={(e) => setTransferToUserId(e.target.value)}
                  className="w-full px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500 text-sm dark:text-white"
                >
                  <option value="">-- Select Member --</option>
                  {workspaceMembers
                    .filter(m => m.user_id !== profile?.id)
                    .map(m => (
                      <option key={m.user_id} value={m.user_id}>
                        {m.profiles?.full_name} ({m.profiles?.email})
                      </option>
                    ))
                  }
                </select>
              </div>

              <div className="space-y-3 mt-4">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Type workspace name to confirm</label>
                <input
                  type="text"
                  value={transferConfirmText}
                  onChange={(e) => setTransferConfirmText(e.target.value)}
                  placeholder={workspaceData.name}
                  className="w-full px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500 text-sm dark:text-white"
                />
              </div>

            </div>
            <div className="p-4 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-700 flex gap-3">
              <button type="button"
                onClick={() => {
                  setShowTransferModal(false);
                  setTransferToUserId('');
                  setTransferConfirmText('');
                }}
                className="flex-1 px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
              >
                Cancel
              </button>
              <button type="button"
                onClick={handleTransferOwnership}
                disabled={!transferToUserId || transferConfirmText !== workspaceData.name || isTransferring}
                className="flex-1 px-4 py-2 text-sm font-semibold text-white bg-rose-600 rounded-xl hover:bg-rose-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {isTransferring ? <Loader2 size={16} className="animate-spin" /> : null}
                Transfer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Workspace Modal */}
      {showDeleteWorkspaceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-rose-200 dark:border-rose-900/50 w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-6 space-y-4">
              <div className="w-12 h-12 bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 rounded-full flex items-center justify-center mb-4">
                <AlertTriangle size={24} />
              </div>
              <h3 className="text-xl font-bold text-slate-900 dark:text-white">Delete Workspace</h3>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Deleting a workspace means deleting all data permanently. This action cannot be undone.
              </p>
              
              <div className="space-y-3 mt-4">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Type workspace name to confirm</label>
                <input
                  type="text"
                  value={deleteWorkspaceConfirmText}
                  onChange={(e) => setDeleteWorkspaceConfirmText(e.target.value)}
                  placeholder={workspaceData.name}
                  className="w-full px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500 text-sm dark:text-white"
                />
              </div>
            </div>
            <div className="p-4 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-700 flex gap-3">
              <button type="button"
                onClick={() => {
                  setShowDeleteWorkspaceModal(false);
                  setDeleteWorkspaceConfirmText('');
                }}
                className="flex-1 px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
              >
                Cancel
              </button>
              <button type="button"
                onClick={handleDeleteWorkspace}
                disabled={deleteWorkspaceConfirmText !== workspaceData.name || isDeletingWorkspace}
                className="flex-1 px-4 py-2 text-sm font-semibold text-white bg-rose-600 rounded-xl hover:bg-rose-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {isDeletingWorkspace ? <Loader2 size={16} className="animate-spin" /> : null}
                Delete Workspace
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
