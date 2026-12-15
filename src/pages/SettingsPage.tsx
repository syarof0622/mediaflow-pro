import { readableOn } from '../lib/accentTheme';
import { LANGUAGES, getLanguage, setLanguage } from '../i18n';
import { CustomSelect } from '../components/ui/CustomSelect';
import { isSupabaseConfigured } from '../lib/supabase';
import { useDemoStore } from '../store/demoStore';
import { useNavigate } from 'react-router-dom';
import React, { useState, useEffect } from 'react';
import { useAuthStore } from '../store/authStore';
import { useAppStore } from '../store/appStore';
import {
  User, Building, Bell, Palette, Blocks, AlertTriangle, Languages,
  Loader2, Save, Terminal, Lock, Plus, X, Key,
  Database, RefreshCw, Download, Upload, Mail, Settings,
  ChevronUp, ChevronDown, RotateCcw, Eye, Link2, ExternalLink,
  Shield, Sparkles, Zap, Check, Briefcase, FileText, Copy
} from 'lucide-react';
import { settingsService, UserPreferences } from '../services/settingsService';
import { AI_MODEL_CATALOG, DEFAULT_AI_MODEL, normalizeAiModelId, setSelectedAiModel } from '../services/aiAgentService';
import { useSelectedAiModel } from '../hooks/useSelectedAiModel';
import { SystemLogsTab } from '../components/settings/SystemLogsTab';
import { McpAccessPanel } from '../components/settings/McpAccessPanel';
import { UserProfile, Workspace } from '../types';
import { showToast } from '../lib/toast';
import { storageService } from '../services/storageService';
import { exportService } from '../services/exportService';
import { workspaceService } from '../services/workspaceService';
import { accountService, type AccountDeletionImpact } from '../services/accountService';
import { systemLogService } from '../services/systemLogService';
import { useLicense } from '../contexts/LicenseContext';
import { isPlanAtLeast } from '../lib/permissions';
import { upgradeCenterService } from '../services/upgradeCenterService';
import { emailService } from '../services/emailService';
import { SettingsSkeleton } from '../components/layout/PageSkeletons';
import { PageHeader } from '../components/layout/PageShell';
import { taskService } from '../services/taskService';
import { DEFAULT_LANDING_PAGE_CONFIG, type LandingPageLink } from '../store/appStore';

type Tab = 'profile' | 'workspace' | 'notifications' | 'appearance' | 'integrations' | 'system_logs' | 'danger';

export function SettingsPage() {
  const navigate = useNavigate();
  const { workspace: authWorkspace, profile, session, updateProfile, refreshWorkspaces, allWorkspaces } = useAuthStore();
  const {
    isFloatingTimerOpen,
    toggleFloatingTimer,
    themeMode: theme,
    setThemeMode,
    compactMode,
    setCompactMode,
    themeColor,
    setThemeColor,
    landingPageConfig,
    updateLandingPageConfig,
  } = useAppStore();
  const { currentWorkspace } = useDemoStore();
  const activeWorkspace = (isSupabaseConfigured ? authWorkspace : currentWorkspace);
  const selectedAiModel = useSelectedAiModel(activeWorkspace?.id);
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

  // Track current OS color scheme so "System" card displays "(Dark)" or "(Light)"
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)').matches : false
  );

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const [integrations, setIntegrations] = useState<any>(null);
  const [deepseekApiKeyInput, setDeepseekApiKeyInput] = useState('');
  const [isSavingDeepSeek, setIsSavingDeepSeek] = useState(false);

  const isAdmin = role === 'owner' || role === 'admin';
  const ownedWorkspaces = allWorkspaces.filter(workspace => workspace.owner_id === profile?.id);
  const deleteAccountPhrase = 'DELETE MY ACCOUNT';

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
  const [showDeleteAccountModal, setShowDeleteAccountModal] = useState(false);
  const [deleteAccountConfirmText, setDeleteAccountConfirmText] = useState('');
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [deleteAccountImpact, setDeleteAccountImpact] = useState<AccountDeletionImpact | null>(null);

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
      const [fetchedProfile, fetchedWorkspace, fetchedPrefs, fetchedRole, fetchedMembers, appSettings, aiServiceStatus] = await Promise.all([
        settingsService.getProfile(profile.id),
        settingsService.getWorkspaceSettings(activeWorkspace.id),
        settingsService.getUserPreferences(activeWorkspace.id),
        settingsService.getCurrentUserWorkspaceRole(activeWorkspace.id),
        workspaceService.getWorkspaceMembers(activeWorkspace.id),
        activeWorkspace.id ? upgradeCenterService.getAppConnectionSettings(activeWorkspace.id) : null,
        settingsService.getAiServiceStatus(activeWorkspace.id)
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
      setIntegrations(settingsService.getIntegrationStatus({ ...defaultPrefs, ...fetchedPrefs }, aiServiceStatus));

      if (fetchedPrefs?.theme === 'light' || fetchedPrefs?.theme === 'dark' || fetchedPrefs?.theme === 'system') {
        setThemeMode(fetchedPrefs.theme);
      }
      if (fetchedPrefs?.compact_mode !== undefined) {
        setCompactMode(Boolean(fetchedPrefs.compact_mode));
      }
      if (typeof fetchedPrefs?.theme_color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(fetchedPrefs.theme_color)) {
        setThemeColor(fetchedPrefs.theme_color);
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
      void systemLogService.recordEvent({
        workspaceId: activeWorkspace?.id || profile.id,
        actorId: profile.id,
        action: 'settings_updated',
        entityType: 'profile',
        metadata: { section: 'profile', fields: Object.keys(profileData || {}) },
      });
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
      const previousAvatarUrl = profileData.avatar_url;
      const url = await storageService.uploadAvatar(file, profile.id);
      await settingsService.updateProfile(profile.id, { avatar_url: url });
      setProfileData({ ...profileData, avatar_url: url });
      updateProfile({ avatar_url: url });
      if (previousAvatarUrl && previousAvatarUrl !== url) {
        await storageService.deleteFile(previousAvatarUrl).catch(() => false);
      }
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
      const url = await storageService.uploadWorkspaceAsset(file, activeWorkspace.id, `branding/${activeWorkspace.id}`);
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
      const url = await storageService.uploadWorkspaceAsset(file, activeWorkspace.id, `branding/${activeWorkspace.id}`);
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
      void systemLogService.recordEvent({
        workspaceId: activeWorkspace.id,
        actorId: profile.id,
        action: 'exported_workspace_data',
        entityType: 'workspace',
        metadata: { scope: 'workspace_backup', workspace_name: activeWorkspace.name },
      });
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
      void systemLogService.recordEvent({
        workspaceId: activeWorkspace.id,
        actorId: profile?.id,
        action: 'settings_updated',
        entityType: 'integrations',
        metadata: { section: 'smtp', service: 'smtp' },
      });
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
        void systemLogService.recordEvent({
          workspaceId: activeWorkspace.id,
          actorId: profile.id,
          action: 'smtp_test_sent',
          entityType: 'integrations',
          metadata: { recipient: profile.email },
        });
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
      void systemLogService.recordEvent({
        workspaceId: activeWorkspace.id,
        actorId: profile?.id,
        action: 'settings_updated',
        entityType: 'workspace',
        metadata: { section: 'ownership', workspace_name: workspaceData.name, new_owner_id: transferToUserId },
      });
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
      void systemLogService.recordEvent({
        workspaceId: activeWorkspace.id,
        actorId: profile?.id,
        action: 'workspace_deleted',
        entityType: 'workspace',
        metadata: { workspace_name: workspaceData.name },
      });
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

  const handleOpenDeleteAccountModal = async () => {
    if (!profile?.id) return;
    setShowDeleteAccountModal(true);
    setDeleteAccountConfirmText('');

    try {
      const impact = await accountService.getDeletionImpact(profile.id);
      setDeleteAccountImpact(impact);
    } catch (err) {
      console.error(err);
      setDeleteAccountImpact(null);
    }
  };

  const handleDeleteAccount = async () => {
    if (!profile?.id || isDeletingAccount) return;

    if (deleteAccountConfirmText.trim().toUpperCase() !== deleteAccountPhrase) {
      showToast.error(`Type ${deleteAccountPhrase} to confirm.`);
      return;
    }

    if (ownedWorkspaces.length > 0) {
      showToast.error('Transfer ownership of your workspaces before deleting your account.');
      return;
    }

    setIsDeletingAccount(true);
    try {
      await accountService.deleteCurrentAccount(profile.id, profileData.avatar_url);
      void systemLogService.recordEvent({
        workspaceId: activeWorkspace?.id || profile.id,
        actorId: profile.id,
        action: 'account_deleted',
        entityType: 'account',
        metadata: { note: 'Current account deleted.' },
      });
      showToast.success('Account deleted successfully.');
      setShowDeleteAccountModal(false);
      setDeleteAccountConfirmText('');
      setDeleteAccountImpact(null);
      navigate('/');
    } catch (err: any) {
      console.error(err);
      showToast.error(err.message || 'Failed to delete account');
    } finally {
      setIsDeletingAccount(false);
    }
  };

  const handleIntegrationsSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace?.id || !isAdmin) return;
    setIsSaving(true);
    try {
      await settingsService.updateWorkspaceSettings(activeWorkspace.id, workspaceData);
      void systemLogService.recordEvent({
        workspaceId: activeWorkspace.id,
        actorId: profile?.id,
        action: 'settings_updated',
        entityType: 'workspace',
        metadata: { section: 'integrations', fields: Object.keys(workspaceData || {}) },
      });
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
      void systemLogService.recordEvent({
        workspaceId: activeWorkspace.id,
        actorId: profile?.id,
        action: 'settings_updated',
        entityType: 'workspace',
        metadata: { section: 'workspace', fields: Object.keys(workspaceData || {}) },
      });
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
      const [refreshedPreferences, aiServiceStatus] = await Promise.all([
        settingsService.getUserPreferences(activeWorkspace.id),
        settingsService.getAiServiceStatus(activeWorkspace.id)
      ]);
      setPreferences(refreshedPreferences);
      setIntegrations(settingsService.getIntegrationStatus(refreshedPreferences, aiServiceStatus));
      void systemLogService.recordEvent({
        workspaceId: activeWorkspace.id,
        actorId: profile?.id,
        action: 'settings_updated',
        entityType: 'preferences',
        metadata: { section: 'preferences' },
      });
      showToast.success('Preferences saved successfully.');
    } catch (err) {
      showToast.error('Failed to save preferences.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleThemeChange = (newTheme: 'light' | 'dark' | 'system') => {
    setThemeMode(newTheme);
    setPreferences(prev => ({ ...prev, theme: newTheme }));
    if (activeWorkspace?.id) {
      settingsService.updateUserPreferences(activeWorkspace.id, { ...preferences, theme: newTheme }).catch(() => null);
    }
  };

  const handleCompactModeToggle = (val: boolean) => {
    setCompactMode(val);
    setPreferences(prev => ({ ...prev, compact_mode: val }));
    if (activeWorkspace?.id) {
      settingsService.updateUserPreferences(activeWorkspace.id, { ...preferences, compact_mode: val }).catch(() => null);
    }
  };

  const handleAccentColorChange = (color: string) => {
    setThemeColor(color);
    setPreferences(prev => ({ ...prev, theme_color: color }));
    if (activeWorkspace?.id) {
      settingsService.updateUserPreferences(activeWorkspace.id, { ...preferences, theme_color: color }).catch(() => null);
    }
  };

  const landingPageLinks = landingPageConfig.menuLinks.length > 0
    ? landingPageConfig.menuLinks
    : DEFAULT_LANDING_PAGE_CONFIG.menuLinks;

  const updateLandingPageLink = (index: number, key: keyof LandingPageLink, value: string) => {
    const nextLinks = [...landingPageLinks];
    nextLinks[index] = { ...nextLinks[index], [key]: value };
    updateLandingPageConfig({ menuLinks: nextLinks });
  };

  const addLandingPageLink = () => {
    updateLandingPageConfig({
      menuLinks: [
        ...landingPageLinks,
        { label: 'New Section', href: '#new-section' }
      ]
    });
  };

  const removeLandingPageLink = (index: number) => {
    updateLandingPageConfig({
      menuLinks: landingPageLinks.filter((_, linkIndex) => linkIndex !== index)
    });
  };

  const moveLandingPageLink = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= landingPageLinks.length) return;
    const nextLinks = [...landingPageLinks];
    [nextLinks[index], nextLinks[targetIndex]] = [nextLinks[targetIndex], nextLinks[index]];
    updateLandingPageConfig({ menuLinks: nextLinks });
  };

  const resetLandingPageConfig = () => {
    updateLandingPageConfig(DEFAULT_LANDING_PAGE_CONFIG);
  };

  if (isLoading) {
    return <SettingsSkeleton />;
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

  const SETTINGS_SHELL = "h-full overflow-y-auto overscroll-contain w-full px-4 sm:px-7 pt-3 sm:py-5 pb-52 sm:pb-10";
  const SETTINGS_GRID = "grid grid-cols-1 md:grid-cols-[240px_minmax(0,1fr)] gap-4 sm:gap-5 items-start";
  const SETTINGS_PANEL = "w-full space-y-4 min-w-0";
  const SETTINGS_INNER_SECTION = "rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5";
  const SETTINGS_FORM_WIDTH = "w-full";

  const INPUT_CLASS = "h-10 w-full rounded-[9px] border border-[#EAECEF] bg-white px-3 text-[13px] text-[#14151A] focus:border-[#7C6AF2] focus:outline-none dark:border-slate-700 dark:bg-slate-800/50 dark:text-white transition-colors";
  const LABEL_CLASS = "block text-[12px] font-semibold text-[#14151A] dark:text-slate-300 mb-1.5";
  const HELPER_CLASS = "text-[11.5px] text-[#666D7C] mt-1";
  const SAVE_BTN_CLASS = "inline-flex items-center justify-center gap-2 h-9 px-4 bg-[#18181B] hover:bg-[#27272A] text-white rounded-[8px] font-semibold text-[12.5px] transition-colors disabled:opacity-50 w-full sm:w-auto cursor-pointer";

  const connectedIntegrationsCount = integrations
    ? Object.values(integrations).filter((item: any) => item?.status === 'Connected' || item?.status === 'Configured').length
    : 0;

  const enabledTriggersCount = [
    preferences.campaign_updates,
    preferences.task_assignments,
    preferences.review_requests,
    preferences.comments_mentions,
    preferences.approval_updates,
  ].filter(Boolean).length;

  const portalHost = window.location.host;
  const portalUrl = `https://${portalHost}/${workspaceData.slug || activeWorkspace?.slug || 'workspace'}`;
  const accentLabelMap: Record<string, string> = {
    '#7c6af2': 'VIOLET',
    '#4f46e5': 'INDIGO',
    '#0ea5e9': 'SKY',
    '#10b981': 'EMERALD',
    '#f59e0b': 'AMBER',
    '#ef4444': 'ROSE',
    '#ec4899': 'PINK',
    '#8b5cf6': 'PURPLE',
  };
  const resolvedAccentLabel = accentLabelMap[themeColor.toLowerCase()] || 'CUSTOM';

  return (
    <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-[#F8F9FB] sm:bg-white dark:bg-slate-950 overflow-hidden relative">
      {/* Page Header Row matching Pendev X08RDg–UEQGz */}
      <div className="flex-shrink-0 px-4 sm:px-7 pt-4 sm:pt-6 pb-3.5 border-b border-[#EAECEF]/70 dark:border-slate-800/70 z-10 bg-white dark:bg-slate-950">
        <PageHeader
          breakpoint="lg"
          title="Settings"
          subtitle={`Configure personal identity, ${workspaceData.name || activeWorkspace?.name || 'workspace'} branding, notifications, appearance, integrations, and security logs.`}
          subtitleClassName="line-clamp-2 sm:truncate"
          actionsClassName="flex items-center gap-2.5 flex-wrap shrink-0"
          actions={
            <>
              <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#F4F5F7] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 text-[11.5px] font-semibold text-[#14151A] dark:text-slate-200 capitalize">
                {String(role).toLowerCase() === (isAdmin ? 'full access' : 'member') ? role : `${role} • ${isAdmin ? 'Full Access' : 'Member'}`}
              </span>
              {workspaceMembers.length > 0 && (
                <div className="hidden sm:flex items-center -space-x-1.5">
                  {workspaceMembers.slice(0, 4).map((m, i) => {
                    const tones = ['bg-[#EEF2FF] text-[#4338CA]', 'bg-[#FCE7F3] text-[#BE185D]', 'bg-[#FEF3C7] text-[#B45309]', 'bg-[#DCFCE7] text-[#15803D]'];
                    const initials = (m.profiles?.full_name || m.profiles?.email || 'M')
                      .split(' ')
                      .map((p: string) => p[0])
                      .join('')
                      .slice(0, 2)
                      .toUpperCase();
                    return (
                      <div
                        key={m.user_id || i}
                        title={m.profiles?.full_name || m.profiles?.email}
                        className={`w-7 h-7 rounded-full ring-2 ring-white dark:ring-slate-950 flex items-center justify-center text-[10px] font-bold ${tones[i % tones.length]}`}
                      >
                        {initials}
                      </div>
                    );
                  })}
                  {workspaceMembers.length > 4 && (
                    <div className="w-7 h-7 rounded-full ring-2 ring-white dark:ring-slate-950 bg-[#F4F5F7] dark:bg-slate-800 text-[#666D7C] flex items-center justify-center text-[10px] font-bold">
                      +{workspaceMembers.length - 4}
                    </div>
                  )}
                </div>
              )}
              {activeTab === 'workspace' && (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(portalUrl);
                    showToast.success('Workspace portal URL copied!');
                  }}
                  className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 rounded-[8px] border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 text-[12px] font-semibold text-[#14151A] dark:text-slate-200 hover:bg-[#F4F5F7] transition-colors cursor-pointer"
                >
                  <Copy size={13} /> Copy Portal Link
                </button>
              )}
              {activeTab === 'danger' && (
                <button
                  type="button"
                  onClick={handleExportData}
                  disabled={isExporting}
                  className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 rounded-[8px] border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 text-[12px] font-semibold text-[#14151A] dark:text-slate-200 hover:bg-[#F4F5F7] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Download size={13} /> {isExporting ? 'Exporting...' : 'Download JSON'}
                </button>
              )}
            </>
          }
        />
      </div>

      <div className={SETTINGS_SHELL}>
        <div className={SETTINGS_GRID}>

          {/* Left Settings Menu Rail + Workspace Summary Mini Card */}
          <div className="w-full shrink-0 md:sticky md:top-5 space-y-3">
            <nav className="flex md:flex-col overflow-x-auto gap-1 scrollbar-hide bg-[#F8F9FB] dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-xl p-2.5">
              <div className="hidden md:block text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#667085] px-2.5 pt-1 pb-1.5">
                Settings Menu
              </div>
              {tabs.map(tab => {
                const isActive = activeTab === tab.id;
                const isDanger = tab.id === 'danger';
                return (
                  <button
                    type="button"
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id as Tab)}
                    className={`min-h-10 flex items-center justify-between gap-2 px-2.5 py-2 rounded-[9px] text-[13px] transition-colors whitespace-nowrap shrink-0 md:w-full cursor-pointer ${isActive
                      ? isDanger
                        ? 'bg-[#FEE2E2] text-[#B91C1C] border border-[#FECACA] font-semibold dark:bg-rose-900/30 dark:text-rose-300 dark:border-rose-800'
                        : 'bg-white text-[#14151A] border border-[#EAECEF] font-semibold shadow-2xs dark:bg-slate-800 dark:text-white dark:border-slate-700'
                      : isDanger
                        ? 'text-[#B91C1C] hover:bg-[#FEF2F2] font-medium border border-transparent dark:text-rose-400 dark:hover:bg-rose-950/30'
                        : 'text-[#666D7C] dark:text-slate-400 hover:bg-white/70 hover:text-[#14151A] font-medium border border-transparent dark:hover:bg-slate-800/60'
                      }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <tab.icon
                        size={15}
                        className={isDanger ? 'text-[#B91C1C]' : isActive ? 'text-[#14151A] dark:text-[#7C6AF2]' : 'text-[#666D7C] dark:text-slate-400'}
                      />
                      {tab.label}
                    </span>
                    {tab.id === 'integrations' && connectedIntegrationsCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-[#ECFDF5] text-[#15803D] text-[10.5px] font-semibold dark:bg-emerald-950/50 dark:text-emerald-300">
                        {connectedIntegrationsCount}
                      </span>
                    )}
                    {tab.id === 'system_logs' && (
                      <span className="hidden md:inline-flex px-2 py-0.5 rounded-full bg-[#F4F5F7] dark:bg-slate-800 text-[#667085] text-[10.5px] font-semibold capitalize">
                        {role}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Workspace Summary Mini Card matching X08RDg–UEQGz */}
            <div className="hidden md:flex flex-col gap-2 bg-[#F8F9FB] dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-xl p-3.5">
              <p className="text-[12.5px] font-bold text-[#14151A] dark:text-white truncate">
                {workspaceData.name || activeWorkspace?.name || 'Workspace'}
              </p>
              <div>
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-white dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 text-[11px] font-semibold text-[#14151A] dark:text-slate-200">
                  {currentPlan} • {workspaceMembers.length} {workspaceMembers.length === 1 ? 'Member' : 'Members'}
                </span>
              </div>
              <div className="text-[11px] text-[#666D7C] dark:text-slate-400 leading-[1.55] break-all">
                <div>Slug: {workspaceData.slug || activeWorkspace?.slug || '—'}</div>
                <div>Role: {role.toUpperCase()}</div>
              </div>
            </div>
          </div>

          {/* Main Content Area */}
          <div className={SETTINGS_PANEL}>

            {/* TAB 1: PROFILE */}
            {activeTab === 'profile' && (
              <div className="animate-in fade-in w-full space-y-4 sm:space-y-5">
                {/* Profile Summary Banner matching AHqWw */}
                <div className="rounded-2xl border border-[#EAECEF] dark:border-slate-800 bg-[#FAFAFB] dark:bg-slate-800/40 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="relative group shrink-0">
                      <div className="w-16 h-16 rounded-full bg-[#F4F1FE] dark:bg-slate-800 flex items-center justify-center overflow-hidden border border-[#EAECEF] dark:border-slate-700 relative text-[#7C6AF2] font-bold text-lg">
                        {profileData.avatar_url ? (
                          <img src={profileData.avatar_url} alt="Avatar" className="w-full h-full object-cover" />
                        ) : (
                          (profileData.full_name || 'U').charAt(0).toUpperCase()
                        )}
                        {isUploadingAvatar && (
                          <div className="absolute inset-0 bg-white/60 dark:bg-slate-900/60 flex items-center justify-center">
                            <Loader2 size={20} className="animate-spin text-[#7C6AF2]" />
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-[17px] font-bold text-[#14151A] dark:text-white truncate">{profileData.full_name || 'Workspace Member'}</h2>
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-[10.5px] font-semibold">
                          Verified Account
                        </span>
                      </div>
                      <p className="text-xs text-[#666D7C] dark:text-slate-400 mt-0.5 truncate">
                        {profile?.email} {profileData.job_title ? `• ${profileData.job_title}` : ''} {profileData.department ? `• ${profileData.department}` : ''}
                      </p>
                    </div>
                  </div>
                  <label className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-[#14151A] dark:text-white hover:bg-[#F4F5F7] transition-colors cursor-pointer shrink-0">
                    <span>{isUploadingAvatar ? 'Uploading...' : 'Upload Photo'}</span>
                    <input type="file" accept="image/*" className="hidden" onChange={handleAvatarUpload} disabled={isUploadingAvatar} />
                  </label>
                </div>

                <form onSubmit={handleSaveProfile} className={`space-y-5 ${SETTINGS_FORM_WIDTH}`}>
                  <div className="rounded-2xl border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                    <div>
                      <h3 className="text-[15px] font-bold text-[#14151A] dark:text-white">Personal Information</h3>
                      <p className="text-xs text-[#666D7C] dark:text-slate-400 mt-0.5">Update your identity displayed on campaign tasks, comments, and chat.</p>
                    </div>

                    <div>
                      <label className={LABEL_CLASS}>Avatar URL</label>
                      <input
                        type="url"
                        value={profileData.avatar_url || ''}
                        onChange={e => setProfileData({ ...profileData, avatar_url: e.target.value })}
                        placeholder="https://example.com/avatar.jpg"
                        className={INPUT_CLASS}
                      />
                    </div>

                    <div>
                      <label className={LABEL_CLASS}>Full Name</label>
                      <input
                        type="text"
                        value={profileData.full_name || ''}
                        onChange={e => setProfileData({ ...profileData, full_name: e.target.value })}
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
                          onChange={e => setProfileData({ ...profileData, job_title: e.target.value })}
                          placeholder="e.g. Marketing Manager"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div>
                        <label className={LABEL_CLASS}>Department</label>
                        <input
                          type="text"
                          value={profileData.department || ''}
                          onChange={e => setProfileData({ ...profileData, department: e.target.value })}
                          placeholder="e.g. Design"
                          className={INPUT_CLASS}
                        />
                      </div>
                    </div>

                    <div className="pt-2">
                      <button
                        type="submit"
                        disabled={isSaving}
                        className={SAVE_BTN_CLASS}
                      >
                        {isSaving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                        Save Profile
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            )}

            {/* TAB 2: WORKSPACE (Pendev X08RDg) */}
            {activeTab === 'workspace' && (
              <div className="animate-in fade-in w-full">
                {!isAdmin ? (
                  <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex gap-4 items-start">
                    <div className="bg-[#F4F5F7] dark:bg-slate-800 p-2.5 rounded-xl text-[#666D7C] dark:text-slate-400 shrink-0">
                      <Lock size={20} />
                    </div>
                    <div>
                      <h3 className="font-bold text-[15px] text-[#14151A] dark:text-white">Access Restricted</h3>
                      <p className="text-[13px] text-[#666D7C] dark:text-slate-400 mt-1">
                        Only workspace owners and admins can edit workspace settings. You currently have <strong className="uppercase">{role}</strong> access.
                      </p>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleSaveWorkspace} className="space-y-4">
                    {/* Top 2-Col Grid: General Workspace Settings + Brand Logo & Mark */}
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-stretch">
                      <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                        <div>
                          <h2 className="text-[15px] font-bold text-[#14151A] dark:text-white">General Workspace Settings</h2>
                          <p className="text-[12px] text-[#666D7C] dark:text-slate-400 mt-0.5">
                            Core workspace naming, public portal URL slug, and storage endpoint.
                          </p>
                        </div>

                        <div>
                          <label className={LABEL_CLASS}>Workspace Name</label>
                          <input
                            type="text"
                            value={workspaceData.name || ''}
                            onChange={e => setWorkspaceData({ ...workspaceData, name: e.target.value })}
                            required
                            className={INPUT_CLASS}
                          />
                        </div>

                        <div>
                          <label className={LABEL_CLASS}>Workspace URL Slug</label>
                          <div className="h-10 flex rounded-[9px] border border-[#EAECEF] dark:border-slate-700 focus-within:border-[#7C6AF2] overflow-hidden bg-white dark:bg-slate-800/50 transition-colors">
                            <span className="flex items-center px-3 bg-[#F8F9FB] dark:bg-slate-800 border-r border-[#EAECEF] dark:border-slate-700 text-[#667085] text-[12.5px] font-medium shrink-0">
                              {portalHost}/
                            </span>
                            <input
                              type="text"
                              value={workspaceData.slug || ''}
                              onChange={e => setWorkspaceData({ ...workspaceData, slug: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '') })}
                              required
                              className="h-full flex-1 px-3 text-[12.5px] font-medium text-[#14151A] dark:text-white bg-transparent outline-none min-w-0"
                            />
                          </div>
                          <p className={HELPER_CLASS}>Used for public portal URLs. Letters, numbers, hyphens, and underscores only.</p>
                        </div>

                        <div>
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <label className="text-[12px] font-semibold text-[#14151A] dark:text-slate-300">Default Media Endpoint</label>
                            <span className="text-[11px] font-semibold text-[#15803D]">
                              {connectionSettings?.cpanel_upload_url ? 'cPanel Ready' : isSupabaseConfigured ? 'Supabase Storage' : 'Local Demo'}
                            </span>
                          </div>
                          <div className="h-10 rounded-[9px] border border-[#EAECEF] dark:border-slate-700 bg-[#F8F9FB] dark:bg-slate-800/40 px-3 flex items-center text-[12px] font-medium text-[#14151A] dark:text-slate-300 truncate">
                            {connectionSettings?.cpanel_upload_url || 'Managed Supabase Media Assets Bucket'}
                          </div>
                        </div>
                      </div>

                      <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4">
                        <div>
                          <h2 className="text-[15px] font-bold text-[#14151A] dark:text-white">Brand Logo &amp; Mark</h2>
                          <p className="text-[12px] text-[#666D7C] dark:text-slate-400 mt-0.5">
                            Displayed in the sidebar header, shared campaign briefs, and PDF exports.
                          </p>
                        </div>

                        <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-[#F8F9FB] dark:bg-slate-800/40 p-4 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-12 h-12 rounded-xl bg-[#18181B] text-white flex items-center justify-center overflow-hidden shrink-0 font-bold text-sm">
                              {workspaceData.logo_url ? (
                                <img src={workspaceData.logo_url} alt="Logo" className="w-full h-full object-cover" />
                              ) : (
                                (workspaceData.name || 'MF').slice(0, 2).toUpperCase()
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-[13.5px] font-bold text-[#14151A] dark:text-white truncate">
                                {workspaceData.name || 'Workspace'}
                              </p>
                              <p className="text-[11.5px] text-[#666D7C] dark:text-slate-400">
                                {workspaceData.logo_url ? 'Custom brand asset active' : 'Dark monogram fallback'}
                              </p>
                            </div>
                          </div>
                        </div>

                        <div>
                          <label className={LABEL_CLASS}>Logo Asset URL</label>
                          <input
                            type="url"
                            value={workspaceData.logo_url || ''}
                            onChange={e => setWorkspaceData({ ...workspaceData, logo_url: e.target.value })}
                            placeholder="https://example.com/logo.webp"
                            className={INPUT_CLASS}
                          />
                        </div>
                      </div>
                    </div>

                    {/* SEO & Open Graph Metadata Card */}
                    <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <h2 className="text-[15px] font-bold text-[#14151A] dark:text-white">SEO &amp; Open Graph Metadata</h2>
                          <p className="text-[12px] text-[#666D7C] dark:text-slate-400 mt-0.5">
                            Controls search indexing and social link previews when sharing public portal pages.
                          </p>
                        </div>
                        <button
                          type="submit"
                          disabled={isSaving || !workspaceData.name || !workspaceData.slug}
                          className={SAVE_BTN_CLASS}
                        >
                          {isSaving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                          Save Workspace Changes
                        </button>
                      </div>

                      <div className="grid grid-cols-1 xl:grid-cols-[1.1fr_0.9fr] gap-5 items-start">
                        <div className="space-y-3.5">
                          <div>
                            <label className={LABEL_CLASS}>SEO Title (Head)</label>
                            <input
                              type="text"
                              value={workspaceData.seo_title || ''}
                              onChange={e => setWorkspaceData({ ...workspaceData, seo_title: e.target.value })}
                              placeholder="e.g. MediaFlow Pro — Creative Ops & Campaign Workspace"
                              className={INPUT_CLASS}
                            />
                          </div>

                          <div>
                            <label className={LABEL_CLASS}>SEO Meta Description</label>
                            <textarea
                              value={workspaceData.seo_description || ''}
                              onChange={e => setWorkspaceData({ ...workspaceData, seo_description: e.target.value })}
                              placeholder="Centralized publication planning, AI brainstorming, and multi-channel review workflows..."
                              rows={3}
                              className="w-full rounded-[9px] border border-[#EAECEF] bg-white px-3 py-2.5 text-[13px] text-[#14151A] focus:border-[#7C6AF2] focus:outline-none dark:border-slate-700 dark:bg-slate-800/50 dark:text-white transition-colors resize-y"
                            />
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className={LABEL_CLASS}>Favicon URL</label>
                              <div className="flex gap-2">
                                <input
                                  type="url"
                                  value={workspaceData.seo_favicon_url || ''}
                                  onChange={e => setWorkspaceData({ ...workspaceData, seo_favicon_url: e.target.value })}
                                  placeholder="https://.../favicon.ico"
                                  className={INPUT_CLASS}
                                />
                                <label className="h-10 px-3 rounded-[9px] border border-[#EAECEF] dark:border-slate-700 bg-[#F8F9FB] dark:bg-slate-800 hover:bg-[#F4F5F7] text-[12px] font-semibold text-[#14151A] dark:text-white flex items-center justify-center shrink-0 cursor-pointer">
                                  {isUploadingFavicon ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                                  <input type="file" accept=".ico,.png,.svg" className="hidden" onChange={handleFaviconUpload} disabled={isUploadingFavicon} />
                                </label>
                              </div>
                            </div>

                            <div>
                              <label className={LABEL_CLASS}>OG Image URL</label>
                              <div className="flex gap-2">
                                <input
                                  type="url"
                                  value={workspaceData.seo_og_image_url || ''}
                                  onChange={e => setWorkspaceData({ ...workspaceData, seo_og_image_url: e.target.value })}
                                  placeholder="https://.../og-cover.jpg"
                                  className={INPUT_CLASS}
                                />
                                <label className="h-10 px-3 rounded-[9px] border border-[#EAECEF] dark:border-slate-700 bg-[#F8F9FB] dark:bg-slate-800 hover:bg-[#F4F5F7] text-[12px] font-semibold text-[#14151A] dark:text-white flex items-center justify-center shrink-0 cursor-pointer">
                                  {isUploadingOgImage ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                                  <input type="file" accept="image/*" className="hidden" onChange={handleOgImageUpload} disabled={isUploadingOgImage} />
                                </label>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Live Link Preview matching X08RDg */}
                        <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-[#F8F9FB] dark:bg-slate-800/40 p-4 space-y-2.5">
                          <p className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#667085]">Live Link Preview</p>
                          <div className="rounded-xl bg-[#18181B] overflow-hidden border border-black/10 min-h-[112px] p-4 flex flex-col justify-between relative">
                            {workspaceData.seo_og_image_url && (
                              <img src={workspaceData.seo_og_image_url} alt="OG preview" className="absolute inset-0 w-full h-full object-cover opacity-35" />
                            )}
                            <div className="relative z-10">
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#27272A]/90 text-[10.5px] font-semibold text-[#E4E4E7]">
                                og:image • 1200×630
                              </span>
                            </div>
                            <p className="relative z-10 text-[15px] font-bold text-white truncate mt-6">
                              {workspaceData.name || 'MediaFlow Pro Workspace'}
                            </p>
                          </div>
                          <div className="text-[11.5px] font-medium text-[#4338CA] dark:text-indigo-400 truncate">
                            {portalUrl}
                          </div>
                          <div className="text-[13.5px] font-bold text-[#14151A] dark:text-white leading-snug">
                            {workspaceData.seo_title || `${workspaceData.name || 'MediaFlow Pro'} — Creative Ops & Campaign Workspace`}
                          </div>
                          <p className="text-[11.5px] text-[#666D7C] dark:text-slate-400 leading-relaxed line-clamp-2">
                            {workspaceData.seo_description || 'Centralized publication planning, AI brainstorming, and multi-channel review workflows for media teams.'}
                          </p>
                        </div>
                      </div>
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* TAB 3: NOTIFICATIONS (Pendev LQWNk) */}
            {activeTab === 'notifications' && (
              <div className="animate-in fade-in w-full">
                <form onSubmit={handleSavePreferences} className="space-y-4">
                  {/* Card 1: Delivery Methods */}
                  <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3.5">
                    <div>
                      <h2 className="text-[15px] font-bold text-[#14151A] dark:text-white">Delivery Methods</h2>
                      <p className="text-[12px] text-[#666D7C] dark:text-slate-400 mt-0.5">
                        Choose how workspace alerts reach you across desktop, mobile PWA, and email.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                      <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-[#F8F9FB] dark:bg-slate-800/40 p-4 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[13.5px] font-bold text-[#14151A] dark:text-white">In-App Notifications</span>
                            <span className="px-2 py-0.5 rounded-full bg-white dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 text-[10.5px] font-semibold text-[#15803D]">
                              Always On
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setPreferences({ ...preferences, in_app_notifications: !preferences.in_app_notifications })}
                            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${preferences.in_app_notifications ? 'bg-[#18181B] dark:bg-[#7C6AF2]' : 'bg-[#D5D9E2] dark:bg-slate-700'}`}
                          >
                            <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${preferences.in_app_notifications ? 'translate-x-6' : 'translate-x-1'}`} />
                          </button>
                        </div>
                        <p className="text-[12px] text-[#666D7C] dark:text-slate-400">
                          Instant toast alerts, live bell feed, and sidebar unread badge inside MediaFlow Pro.
                        </p>
                      </div>

                      <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-[#F8F9FB] dark:bg-slate-800/40 p-4 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className={`text-[13.5px] font-bold ${hasStandardPlan ? 'text-[#14151A] dark:text-white' : 'text-[#666D7C]'}`}>
                              Email Notifications
                            </span>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 text-[10.5px] font-semibold text-[#666D7C]">
                              {!hasStandardPlan && <Lock size={10} />} {hasStandardPlan ? 'Standard+' : 'Locked'}
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={!hasStandardPlan}
                            onClick={() => setPreferences({ ...preferences, email_notifications: !preferences.email_notifications })}
                            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 cursor-pointer ${preferences.email_notifications && hasStandardPlan ? 'bg-[#18181B] dark:bg-[#7C6AF2]' : 'bg-[#D5D9E2] dark:bg-slate-700'}`}
                          >
                            <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${preferences.email_notifications && hasStandardPlan ? 'translate-x-6' : 'translate-x-1'}`} />
                          </button>
                        </div>
                        <p className="text-[12px] text-[#666D7C] dark:text-slate-400">
                          Actionable review digests sent directly to {session?.user?.email || 'your account email'}.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Card 2: Notification Triggers */}
                  <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h2 className="text-[15px] font-bold text-[#14151A] dark:text-white">Notification Triggers</h2>
                        <p className="text-[12px] text-[#666D7C] dark:text-slate-400 mt-0.5">
                          Fine-tune alerts for campaigns, task ownership, client reviews, and comment threads.
                        </p>
                      </div>
                      <span className="inline-flex items-center self-start px-2.5 py-1 rounded-full bg-[#DCFCE7] text-[#15803D] text-[11px] font-semibold shrink-0">
                        {enabledTriggersCount} / 5 Triggers Enabled
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      {[
                        { key: 'campaign_updates', title: 'Campaign Updates', desc: 'New campaign briefs and status shifts across active campaigns.', tag: 'Instant' },
                        { key: 'task_assignments', title: 'Task Assignments', desc: 'When team leads assign a task or move production deadlines.', tag: 'Instant + Inbox' },
                        { key: 'review_requests', title: 'Review Requests', desc: 'Approval gates awaiting sign-off from Editorial, Design, or PR leads.', tag: 'High Priority' },
                        { key: 'comments_mentions', title: 'Comments & Mentions', desc: 'Direct @mentions on campaign tasks, brainstorming nodes, and assets.', tag: 'Real-time' },
                        { key: 'approval_updates', title: 'Approval Workflow Updates', desc: 'Stage changes, revision notes, and publishing approvals.', tag: 'Workflow' },
                      ].map((item) => {
                        const checked = Boolean((preferences as any)[item.key]);
                        return (
                          <div key={item.key} className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-[#F8F9FB] dark:bg-slate-800/40 px-4 py-3 flex items-center justify-between gap-4">
                            <div className="min-w-0">
                              <p className="text-[13px] font-semibold text-[#14151A] dark:text-white">{item.title}</p>
                              <p className="text-[11.5px] text-[#666D7C] dark:text-slate-400 truncate">{item.desc}</p>
                            </div>
                            <div className="flex items-center gap-2.5 shrink-0">
                              <span className="hidden sm:inline-flex px-2.5 py-0.5 rounded-full bg-white dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 text-[10.5px] font-semibold text-[#666D7C]">
                                {item.tag}
                              </span>
                              <button
                                type="button"
                                onClick={() => setPreferences({ ...preferences, [item.key]: !checked })}
                                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${checked ? 'bg-[#18181B] dark:bg-[#7C6AF2]' : 'bg-[#D5D9E2] dark:bg-slate-700'}`}
                              >
                                <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${checked ? 'translate-x-6' : 'translate-x-1'}`} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Card 3: Weekly Digest */}
                  <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className={`text-[14px] font-bold ${hasProPlan ? 'text-[#14151A] dark:text-white' : 'text-[#666D7C]'}`}>
                          Weekly Summary Digest
                        </h3>
                        {!hasProPlan && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F4F5F7] text-[#666D7C] text-[10.5px] font-semibold">
                            <Lock size={10} /> Pro Plan
                          </span>
                        )}
                      </div>
                      <p className="text-[12px] text-[#666D7C] dark:text-slate-400 mt-0.5">
                        A weekly email summarizing workspace activity, completed deliverables, and schedule velocity.
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 justify-between sm:justify-end">
                      <button
                        type="button"
                        disabled={!hasProPlan}
                        onClick={() => setPreferences({ ...preferences, weekly_summary: !preferences.weekly_summary })}
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 cursor-pointer ${preferences.weekly_summary && hasProPlan ? 'bg-[#18181B] dark:bg-[#7C6AF2]' : 'bg-[#D5D9E2] dark:bg-slate-700'}`}
                      >
                        <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${preferences.weekly_summary && hasProPlan ? 'translate-x-6' : 'translate-x-1'}`} />
                      </button>
                      <button type="submit" disabled={isSaving} className={SAVE_BTN_CLASS}>
                        {isSaving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                        Save Preferences
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            )}

            {/* TAB 4: APPEARANCE (Pendev mpxAh) */}
            {activeTab === 'appearance' && (
              <div className="animate-in fade-in w-full space-y-4">
                {/* Language: shown in both languages so it can always be found */}
                <div data-no-translate className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <Languages size={16} className="text-[#7C6AF2]" />
                    <h2 className="text-[15px] font-bold text-[#14151A] dark:text-white">Language / Bahasa</h2>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-w-[520px]">
                    {LANGUAGES.map((lang) => {
                      const active = getLanguage() === lang.id;
                      return (
                        <button
                          type="button"
                          key={lang.id}
                          aria-pressed={active}
                          onClick={() => setLanguage(lang.id)}
                          className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${active
                            ? 'border-[#18181B] dark:border-[#7C6AF2] bg-[#F8F9FB] dark:bg-indigo-950/30 ring-1 ring-[#18181B] dark:ring-[#7C6AF2]'
                            : 'border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-[#CBD5E1]'
                            }`}
                        >
                          <div className="text-[13px] font-semibold text-[#14151A] dark:text-white">{lang.native}</div>
                          <div className="text-[11.5px] text-[#666D7C] dark:text-slate-400">{lang.id === 'id' ? 'Indonesia' : 'English'}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Top 2-Col: Theme & Density + Primary Accent Color */}
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-stretch">
                  <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                    <div>
                      <h2 className="text-[15px] font-bold text-[#14151A] dark:text-white">Theme &amp; Workspace Density</h2>
                      <p className="text-[12px] text-[#666D7C] dark:text-slate-400 mt-0.5">
                        Select color mode and layout density for creative dashboards.
                      </p>
                    </div>

                    <div className="grid grid-cols-3 gap-2.5">
                      {(['light', 'dark', 'system'] as const).map(t => {
                        const active = theme === t;
                        return (
                          <button
                            type="button"
                            key={t}
                            onClick={() => handleThemeChange(t)}
                            className={`rounded-xl border p-2.5 text-left transition-all cursor-pointer ${active
                              ? 'border-[#18181B] dark:border-[#7C6AF2] bg-[#F8F9FB] dark:bg-indigo-950/30 ring-1 ring-[#18181B] dark:ring-[#7C6AF2]'
                              : 'border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-[#CBD5E1]'
                              }`}
                          >
                            <div className={`theme-preview-swatch h-11 rounded-lg border border-[#EAECEF] dark:border-slate-700 p-1.5 flex flex-col justify-between mb-2 overflow-hidden relative ${t === 'dark' ? 'bg-[#18181B]' : t === 'system' ? 'bg-gradient-to-r from-white from-50% to-[#18181B] to-50%' : 'bg-white'
                              }`}>
                              <div className={`theme-preview-swatch h-1.5 w-3/4 rounded-full ${t === 'dark' ? 'bg-[#27272A]' : 'bg-[#E2E8F0]'}`} />
                              <div className={`theme-preview-swatch h-2 w-1/2 rounded-full ${t === 'dark' ? 'bg-[#A1A1AA]' : t === 'system' ? 'bg-[#7C6AF2]' : 'bg-[#18181B]'
                                }`} />
                            </div>
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[11.5px] sm:text-[12px] font-semibold capitalize text-[#14151A] dark:text-white truncate">
                                {t === 'system' ? (
                                  <>
                                    <span className="sm:hidden">System</span>
                                    <span className="hidden sm:inline">{`System (${systemPrefersDark ? 'Dark' : 'Light'})`}</span>
                                  </>
                                ) : t}
                              </span>
                              {active && <Check size={13} className="text-[#18181B] dark:text-[#7C6AF2] shrink-0" />}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="space-y-2.5">
                      <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-[#F8F9FB] dark:bg-slate-800/40 px-3.5 py-3 flex items-center justify-between gap-3">
                        <div>
                          <p className="text-[12.5px] font-semibold text-[#14151A] dark:text-white">Compact Mode</p>
                          <p className="text-[11px] text-[#666D7C] dark:text-slate-400">Tighten card padding &amp; kanban card density</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCompactModeToggle(!compactMode)}
                          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${compactMode ? 'bg-[#18181B] dark:bg-[#7C6AF2]' : 'bg-[#D5D9E2] dark:bg-slate-700'}`}
                        >
                          <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${compactMode ? 'translate-x-6' : 'translate-x-1'}`} />
                        </button>
                      </div>

                      <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-[#F8F9FB] dark:bg-slate-800/40 px-3.5 py-3 flex items-center justify-between gap-3">
                        <div>
                          <p className="text-[12.5px] font-semibold text-[#14151A] dark:text-white">Floating Countdown Timer</p>
                          <p className="text-[11px] text-[#666D7C] dark:text-slate-400">Enable focus timer widget across workspace views</p>
                        </div>
                        <button
                          type="button"
                          onClick={toggleFloatingTimer}
                          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${isFloatingTimerOpen ? 'bg-[#18181B] dark:bg-[#7C6AF2]' : 'bg-[#D5D9E2] dark:bg-slate-700'}`}
                        >
                          <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${isFloatingTimerOpen ? 'translate-x-6' : 'translate-x-1'}`} />
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4">
                    <div>
                      <h2 className="text-[15px] font-bold text-[#14151A] dark:text-white">Primary Accent Color</h2>
                      <p className="text-[12px] text-[#666D7C] dark:text-slate-400 mt-0.5">
                        Applied to focus rings, progress meters, and active campaign highlights.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      {['#7c6af2', '#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#ec4899'].map(color => {
                        const selected = themeColor.toLowerCase() === color.toLowerCase();
                        return (
                          <button
                            type="button"
                            key={color}
                            onClick={() => handleAccentColorChange(color)}
                            className={`w-9 h-9 rounded-full flex items-center justify-center transition-transform hover:scale-110 cursor-pointer ${selected ? 'ring-2 ring-offset-2 ring-[#18181B] dark:ring-white dark:ring-offset-slate-900' : ''}`}
                            style={{ backgroundColor: color }}
                          >
                            {selected && <Check size={14} style={{ color: readableOn(color) }} strokeWidth={2.5} />}
                          </button>
                        );
                      })}
                      <label className="relative w-9 h-9 rounded-full border border-[#EAECEF] dark:border-slate-700 bg-[#F8F9FB] dark:bg-slate-800 flex items-center justify-center cursor-pointer hover:scale-105 transition-transform" title="Pick Custom Hex Color">
                        <Palette size={14} className="text-[#666D7C]" />
                        <input
                          type="color"
                          value={themeColor}
                          onChange={(e) => handleAccentColorChange(e.target.value)}
                          className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                        />
                      </label>
                    </div>

                    <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-[#F8F9FB] dark:bg-slate-800/40 p-3.5 space-y-2.5">
                      <p className="text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#667085]">
                        LIVE TOKEN PREVIEW • {themeColor.toUpperCase()} {resolvedAccentLabel}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="px-2.5 py-1 rounded-full text-[11px] font-semibold border"
                          style={{
                            backgroundColor: 'color-mix(in srgb, var(--accent-fill) 12%, transparent)',
                            borderColor: 'color-mix(in srgb, var(--accent-fill) 45%, transparent)',
                            color: 'var(--accent-text)',
                          }}
                        >
                          Active Tab
                        </span>
                        <span className="px-2.5 py-1 rounded-full bg-[#F4F5F7] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 text-[#14151A] dark:text-slate-200 text-[11px] font-semibold">
                          AI Draft Ready
                        </span>
                        <span className="px-2.5 py-1 rounded-full bg-[#DCFCE7] dark:bg-emerald-950/60 text-[#15803D] dark:text-emerald-300 text-[11px] font-semibold">
                          On Schedule
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-[#EAECEF] dark:bg-slate-700 overflow-hidden">
                        <div className="h-full w-2/3 rounded-full transition-colors" style={{ backgroundColor: 'var(--accent-fill)' }} />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Public Landing Showcase Configuration Card */}
                <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
                  <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 border-b border-[#EAECEF] dark:border-slate-800">
                    <div className="min-w-0 space-y-1">
                      <h2 className="text-[15px] font-bold text-[#14151A] dark:text-white">
                        Public Landing Showcase Configuration
                      </h2>
                      <p className="text-[12px] text-[#666D7C] dark:text-slate-400 flex flex-wrap items-center gap-x-1.5 gap-y-1">
                        <span>Customize hero layout, copy, and header navigation for</span>
                        <a
                          href={portalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-[#7C6AF2] dark:text-[#A594FF] hover:underline break-all"
                        >
                          {portalUrl}
                          <ExternalLink size={11} className="shrink-0" />
                        </a>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <div className="inline-flex items-center p-1 rounded-xl bg-[#F4F5F7] dark:bg-slate-800/80 border border-[#EAECEF] dark:border-slate-700/80 gap-1">
                        {[
                          { id: 'split', label: 'Split showcase' },
                          { id: 'default', label: 'Balanced hero' },
                          { id: 'minimalist', label: 'Minimalist' },
                        ].map((tpl) => {
                          const active = landingPageConfig.template === tpl.id;
                          return (
                            <button
                              type="button"
                              key={tpl.id}
                              onClick={() => updateLandingPageConfig({ template: tpl.id as any })}
                              className={`px-3 py-1.5 rounded-lg text-[11.5px] font-semibold transition-all whitespace-nowrap cursor-pointer ${
                                active
                                  ? 'bg-[#18181B] text-white dark:bg-[#7C6AF2] shadow-xs'
                                  : 'text-[#666D7C] dark:text-slate-300 hover:text-[#14151A] dark:hover:text-white'
                              }`}
                            >
                              {tpl.label}
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        onClick={resetLandingPageConfig}
                        className="inline-flex items-center gap-1.5 h-[34px] px-3 rounded-xl border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800/60 text-[11.5px] font-semibold text-[#666D7C] dark:text-slate-300 hover:text-[#14151A] dark:hover:text-white hover:bg-[#F8F9FB] dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
                      >
                        <RotateCcw size={12} /> Reset
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 xl:grid-cols-[1.15fr_0.85fr] gap-6 items-start">
                    {/* Left Column: Copy & Navigation Links */}
                    <div className="space-y-4">
                      <div>
                        <label className={LABEL_CLASS}>Hero Headline</label>
                        <input
                          type="text"
                          value={landingPageConfig.heroTitle}
                          onChange={(e) => updateLandingPageConfig({ heroTitle: e.target.value })}
                          className={INPUT_CLASS}
                          placeholder="Orchestrate Every Campaign, Review & Publication in One Flow"
                        />
                      </div>

                      <div>
                        <label className={LABEL_CLASS}>Hero Subtitle</label>
                        <textarea
                          value={landingPageConfig.heroSubtitle}
                          onChange={(e) => updateLandingPageConfig({ heroSubtitle: e.target.value })}
                          rows={3}
                          className="w-full rounded-[9px] border border-[#EAECEF] bg-white px-3 py-2 text-[13px] text-[#14151A] focus:border-[#7C6AF2] focus:outline-none dark:border-slate-700 dark:bg-slate-800/50 dark:text-white transition-colors resize-y leading-relaxed"
                          placeholder="Explain the workspace value in one concise paragraph"
                        />
                      </div>

                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <label className="text-[12px] font-semibold text-[#14151A] dark:text-slate-200">
                              Navigation Links
                            </label>
                            <p className="text-[11px] text-[#666D7C] dark:text-slate-400">
                              Header menu items shown on your public landing page ({landingPageLinks.length}/8)
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={addLandingPageLink}
                            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] dark:hover:bg-[#6D5AE6] text-white text-[11.5px] font-semibold transition-colors shrink-0 cursor-pointer"
                          >
                            <Plus size={13} /> Add link
                          </button>
                        </div>

                        {landingPageLinks.length > 0 ? (
                          <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-[#F8F9FB] dark:bg-slate-950/40 overflow-hidden divide-y divide-[#EAECEF] dark:divide-slate-800/80">
                            <div className="hidden sm:grid sm:grid-cols-[1fr_1fr_92px] gap-2.5 px-3 py-2 text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#666D7C] dark:text-slate-400 bg-[#F4F5F7]/70 dark:bg-slate-900/80">
                              <span>Menu Label</span>
                              <span>Target Path / Anchor</span>
                              <span className="text-right">Order</span>
                            </div>
                            {landingPageLinks.map((link, index) => (
                              <div
                                key={index}
                                className="p-2.5 sm:px-3 sm:py-2 grid grid-cols-1 sm:grid-cols-[1fr_1fr_92px] gap-2 items-center"
                              >
                                <input
                                  type="text"
                                  value={link.label}
                                  onChange={(e) => updateLandingPageLink(index, 'label', e.target.value)}
                                  className="h-8 w-full rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-[12.5px] text-[#14151A] dark:text-white focus:border-[#7C6AF2] focus:outline-none transition-colors"
                                  placeholder="Label (e.g. Features)"
                                />
                                <input
                                  type="text"
                                  value={link.href}
                                  onChange={(e) => updateLandingPageLink(index, 'href', e.target.value)}
                                  className="h-8 w-full rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-[12.5px] font-mono text-[#14151A] dark:text-slate-200 focus:border-[#7C6AF2] focus:outline-none transition-colors"
                                  placeholder="#section or /page"
                                />
                                <div className="flex items-center gap-1 justify-end">
                                  <button
                                    type="button"
                                    onClick={() => moveLandingPageLink(index, -1)}
                                    disabled={index === 0}
                                    className="h-7 w-7 flex items-center justify-center rounded-md border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-[#666D7C] dark:text-slate-300 hover:text-[#14151A] dark:hover:text-white hover:bg-[#F4F5F7] dark:hover:bg-slate-700 disabled:opacity-35 transition-colors cursor-pointer"
                                    aria-label="Move link up"
                                  >
                                    <ChevronUp size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => moveLandingPageLink(index, 1)}
                                    disabled={index === landingPageLinks.length - 1}
                                    className="h-7 w-7 flex items-center justify-center rounded-md border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-[#666D7C] dark:text-slate-300 hover:text-[#14151A] dark:hover:text-white hover:bg-[#F4F5F7] dark:hover:bg-slate-700 disabled:opacity-35 transition-colors cursor-pointer"
                                    aria-label="Move link down"
                                  >
                                    <ChevronDown size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => removeLandingPageLink(index)}
                                    className="h-7 w-7 flex items-center justify-center rounded-md border border-[#FECACA] dark:border-rose-900/60 bg-[#FEF2F2] dark:bg-rose-950/50 text-[#B91C1C] dark:text-rose-400 hover:bg-[#FEE2E2] dark:hover:bg-rose-900/60 transition-colors cursor-pointer"
                                    aria-label="Remove link"
                                  >
                                    <X size={13} />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="rounded-xl border border-dashed border-[#EAECEF] dark:border-slate-700 p-4 text-xs text-[#666D7C] dark:text-slate-400 text-center">
                            No navigation links configured yet. Click &ldquo;Add link&rdquo; above to add one.
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Right Column: Live Template Mini Browser Preview */}
                    <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-[#F8F9FB] dark:bg-slate-800/40 p-4 space-y-3 xl:sticky xl:top-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#666D7C] dark:text-slate-400">
                          {landingPageConfig.template === 'default'
                            ? 'Balanced Hero'
                            : landingPageConfig.template === 'split'
                              ? 'Split Showcase'
                              : 'Minimalist'}{' '}
                          Preview
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 text-[10.5px] font-semibold text-[#666D7C] dark:text-slate-300">
                          <Eye size={11} /> {compactMode ? 'Compact' : 'Comfortable'}
                        </span>
                      </div>

                      {/* Mini Portal Window */}
                      <div className="rounded-xl border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
                        {/* Mini Topbar with Live Nav Links */}
                        <div className="px-3.5 py-2 border-b border-[#EAECEF] dark:border-slate-800 bg-[#F8F9FB] dark:bg-slate-950/60 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: 'var(--accent-fill)' }}
                            />
                            <span className="text-[10.5px] font-bold text-[#14151A] dark:text-white truncate">
                              {workspaceData.name || 'Workspace'}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 overflow-hidden">
                            {landingPageLinks.slice(0, 3).map((l, idx) => (
                              <span
                                key={idx}
                                className="px-1.5 py-0.5 rounded text-[9.5px] font-medium text-[#666D7C] dark:text-slate-300 bg-white dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 truncate max-w-[68px]"
                              >
                                {l.label || 'Link'}
                              </span>
                            ))}
                            {landingPageLinks.length > 3 && (
                              <span className="text-[9.5px] font-semibold text-[#667085] shrink-0">
                                +{landingPageLinks.length - 3}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Template Body */}
                        <div
                          className={`p-4 flex gap-3.5 ${
                            landingPageConfig.template === 'split'
                              ? 'flex-col sm:flex-row items-stretch'
                              : 'flex-col items-center text-center'
                          }`}
                        >
                          <div className={`flex-1 space-y-2 min-w-0 ${landingPageConfig.template === 'split' ? '' : 'max-w-md mx-auto'}`}>
                            <p className="text-[13px] leading-snug font-bold text-[#14151A] dark:text-white line-clamp-2">
                              {landingPageConfig.heroTitle || workspaceData.name || 'MediaFlow Pro Workspace'}
                            </p>
                            <p className="text-[11px] leading-relaxed text-[#666D7C] dark:text-slate-400 line-clamp-3">
                              {landingPageConfig.heroSubtitle ||
                                'Manage content schedules, approvals, and asset library in one place.'}
                            </p>
                            <div
                              className={`pt-1.5 flex items-center gap-2 ${
                                landingPageConfig.template === 'split' ? 'justify-start' : 'justify-center'
                              }`}
                            >
                              <span
                                className="inline-flex items-center px-3 py-1 rounded-lg text-white text-[11px] font-semibold shadow-xs"
                                style={{ backgroundColor: 'var(--accent-fill)' }}
                              >
                                Open Portal
                              </span>
                              <span className="px-2 py-1 rounded-lg border border-[#EAECEF] dark:border-slate-700 text-[10px] font-semibold text-[#666D7C] dark:text-slate-300">
                                Live Workspace
                              </span>
                            </div>
                          </div>

                          {landingPageConfig.template !== 'minimalist' && (
                            <div
                              className={`rounded-lg border border-[#EAECEF] dark:border-slate-700/80 bg-[#F8F9FB] dark:bg-slate-800/70 p-2.5 flex flex-col justify-between gap-2 shrink-0 ${
                                landingPageConfig.template === 'split' ? 'w-full sm:w-36' : 'w-full mt-1'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="h-1.5 w-10 rounded-full bg-[#D5D9E2] dark:bg-slate-600" />
                                <span
                                  className="h-2 w-2 rounded-full"
                                  style={{ backgroundColor: 'var(--accent-fill)' }}
                                />
                              </div>
                              <div className="grid grid-cols-2 gap-1.5">
                                <div className="h-6 rounded bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700" />
                                <div className="h-6 rounded bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700" />
                              </div>
                              <div className="h-2 w-3/4 rounded-full bg-[#E4E7EC] dark:bg-slate-700" />
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="pt-1 flex items-center justify-between gap-2 text-[11px] text-[#666D7C] dark:text-slate-400">
                        <span>{landingPageLinks.length} navigation links active</span>
                        <a
                          href={portalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-[#7C6AF2] dark:text-[#A594FF] hover:underline"
                        >
                          Preview Live Page <ExternalLink size={11} />
                        </a>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 5: INTEGRATIONS (Pendev UEQGz) */}
            {activeTab === 'integrations' && (
              <div className="animate-in fade-in w-full space-y-4">
                <McpAccessPanel />
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
                  {integrations && Object.entries(integrations).map(([key, data]: [string, any]) => {
                    const isConnected = data.status === 'Connected' || data.status === 'Configured';
                    const iconBoxClass =
                      key === 'supabase' ? 'bg-[#ECFDF5] text-[#15803D]' :
                        key === 'gemini' ? 'bg-[#F5F3FF] text-[#6D28D9]' :
                          key === 'deepseek' ? 'bg-[#EFF6FF] text-[#2563EB]' :
                            key === 'realtime' ? 'bg-[#EEF2FF] text-[#4338CA]' :
                              'bg-[#EFF6FF] text-[#1D4ED8]';

                    return (
                      <div key={key} className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col gap-3.5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className={`w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0 ${iconBoxClass}`}>
                              {key === 'supabase' ? <Database size={18} /> :
                                key === 'gemini' ? <Sparkles size={18} /> :
                                  key === 'deepseek' ? <Sparkles size={18} /> :
                                    key === 'realtime' ? <Zap size={18} /> :
                                      key === 'storage' ? <Upload size={18} /> :
                                        <Blocks size={18} />}
                            </div>
                            <h3 className="text-[14px] font-bold text-[#14151A] dark:text-white capitalize truncate">
                              {key === 'supabase' ? 'Supabase Database & Auth' :
                                key === 'gemini' ? 'Gemini AI Creative Engine' :
                                  key === 'deepseek' ? 'DeepSeek AI Engine' :
                                    key === 'realtime' ? 'Realtime Collaborative Sync' :
                                      key === 'storage' ? 'Media & Asset Storage CDN' :
                                        key.replace(/([A-Z])/g, ' $1').trim()}
                            </h3>
                          </div>
                          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${isConnected
                            ? 'bg-[#DCFCE7] text-[#15803D] dark:bg-emerald-950/50 dark:text-emerald-300'
                            : 'bg-[#F4F5F7] text-[#666D7C] dark:bg-slate-800 dark:text-slate-400'
                            }`}>
                            {data.status}
                          </span>
                        </div>

                        <p className="text-[12px] text-[#666D7C] dark:text-slate-400">{data.description}</p>

                        <div className="rounded-[9px] border border-[#EAECEF] dark:border-slate-800 bg-[#F8F9FB] dark:bg-slate-800/40 p-3 text-[11.5px] text-[#14151A] dark:text-slate-300 space-y-1">
                          {key === 'supabase' && (
                            <>
                              <div>Workspace Ref: {activeWorkspace?.slug || 'active'} • RLS Active</div>
                              <div className="text-[#666D7C]">JWT Auth &amp; PostgREST schema synchronized</div>
                            </>
                          )}
                          {key === 'gemini' && (
                            <>
                              <div>Free Tier: Gemini 4 Hydrogen, 3.5/3.1/2.5 Flash-Lite, 3.8/3.6 Flash, Gemma 4</div>
                              <div className="text-[#666D7C]">
                                API Key: {preferences.gemini_api_key ? 'Stored & encrypted in workspace' : 'Not connected yet'}
                              </div>
                            </>
                          )}
                          {key === 'deepseek' && (
                            <>
                              <div>Models: deepseek-flash (V4.1 Flash) &amp; deepseek-v4-pro (V4 Pro)</div>
                              <div className="text-[#666D7C]">
                                API Key: {isConnected ? 'Stored server-side in workspace vault' : 'Not connected yet'}
                              </div>
                            </>
                          )}
                          {key === 'realtime' && (
                            <>
                              <div>Subscriptions: tasks, campaigns, approvals, notifications</div>
                              <div className="text-[#666D7C]">{workspaceMembers.length} members synced via WebSocket</div>
                            </>
                          )}
                          {key === 'storage' && (
                            <>
                              <div>Endpoint: {connectionSettings?.cpanel_upload_url || 'Supabase Media Bucket'}</div>
                              <div className="text-[#666D7C]">Automatic WebP asset delivery</div>
                            </>
                          )}
                          {key !== 'supabase' && key !== 'gemini' && key !== 'deepseek' && key !== 'realtime' && key !== 'storage' && (
                            <div>Edge functions &amp; background automation hooks ready</div>
                          )}
                        </div>

                        {key === 'deepseek' && (
                          <div className="space-y-2.5 pt-1">
                            {isConnected ? (
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11.5px] text-[#666D7C]">Ready for Chat, Builder &amp; Brainstorming</span>
                                <button
                                  type="button"
                                  disabled={isSavingDeepSeek}
                                  onClick={async () => {
                                    if (!activeWorkspace?.id) return;
                                    setIsSavingDeepSeek(true);
                                    try {
                                      await settingsService.clearDeepSeekApiKey(activeWorkspace.id);
                                      const aiServiceStatus = await settingsService.getAiServiceStatus(activeWorkspace.id);
                                      const nextPrefs = { ...preferences, deepseek_configured: false };
                                      setPreferences(nextPrefs);
                                      setIntegrations(settingsService.getIntegrationStatus(nextPrefs, aiServiceStatus));
                                      showToast.success('DeepSeek API Key disconnected');
                                    } catch (err: any) {
                                      showToast.error(err?.message || 'Failed to disconnect DeepSeek API Key');
                                    } finally {
                                      setIsSavingDeepSeek(false);
                                    }
                                  }}
                                  className="h-9 px-3.5 rounded-[8px] border border-[#EAECEF] bg-white hover:bg-[#FEF2F2] text-[12px] font-semibold text-[#B91C1C] transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  {isSavingDeepSeek ? 'Removing...' : 'Remove Key'}
                                </button>
                              </div>
                            ) : (
                              <form
                                onSubmit={async (e) => {
                                  e.preventDefault();
                                  if (!activeWorkspace?.id) return;
                                  if (deepseekApiKeyInput.trim().length < 10) {
                                    showToast.error('Enter a valid DeepSeek API key');
                                    return;
                                  }
                                  setIsSavingDeepSeek(true);
                                  try {
                                    await settingsService.saveDeepSeekApiKey(activeWorkspace.id, deepseekApiKeyInput.trim());
                                    setDeepseekApiKeyInput('');
                                    const aiServiceStatus = await settingsService.getAiServiceStatus(activeWorkspace.id);
                                    const nextPrefs = { ...preferences, deepseek_configured: true };
                                    setPreferences(nextPrefs);
                                    setIntegrations(settingsService.getIntegrationStatus(nextPrefs, aiServiceStatus));
                                    showToast.success('DeepSeek API Key connected securely');
                                  } catch (err: any) {
                                    showToast.error(err?.message || 'Failed to save DeepSeek API Key');
                                  } finally {
                                    setIsSavingDeepSeek(false);
                                  }
                                }}
                                className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                              >
                                <input
                                  type="password"
                                  placeholder="Enter DeepSeek API Key (sk-...)"
                                  value={deepseekApiKeyInput}
                                  onChange={e => setDeepseekApiKeyInput(e.target.value)}
                                  className="h-9 px-3 rounded-[8px] border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs flex-1 outline-none focus:border-[#7C6AF2] dark:text-white"
                                />
                                <button
                                  type="submit"
                                  disabled={isSavingDeepSeek}
                                  className="h-9 px-4 bg-[#18181B] hover:bg-[#27272A] text-white rounded-[8px] text-[12px] font-semibold transition-colors disabled:opacity-50 cursor-pointer shrink-0"
                                >
                                  {isSavingDeepSeek ? 'Saving...' : 'Connect'}
                                </button>
                              </form>
                            )}
                          </div>
                        )}

                        {key === 'gemini' && (
                          <div className="space-y-3 pt-1">
                            <div className="space-y-1.5">
                              <label className="block text-[11.5px] font-semibold text-[#14151A] dark:text-slate-200">
                                Active Default AI Model
                              </label>
                              <CustomSelect
                                aria-label="Default AI Model"
                                value={normalizeAiModelId(selectedAiModel || preferences.ai_model || DEFAULT_AI_MODEL)}
                                onChange={async (e) => {
                                  const nextModel = e.target.value;
                                  const nextPrefs = { ...preferences, ai_model: nextModel };
                                  setPreferences(nextPrefs);
                                  setSelectedAiModel(nextModel);
                                  if (activeWorkspace?.id) {
                                    setSelectedAiModel(nextModel, activeWorkspace.id);
                                  }
                                  if (activeWorkspace?.id) {
                                    try {
                                      await settingsService.updateUserPreferences(activeWorkspace.id, nextPrefs);
                                      const label = AI_MODEL_CATALOG.find(m => m.id === nextModel)?.label || nextModel;
                                      showToast.success(`Default AI model updated to ${label}`);
                                    } catch {
                                      showToast.error('Failed to save model selection');
                                    }
                                  }
                                }}
                                className="w-full h-9 px-3 rounded-[8px] border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 text-[12.5px] font-medium text-[#14151A] dark:text-white"
                              >
                                <optgroup label="Google Gemini (Free Tier)">
                                  {AI_MODEL_CATALOG.filter(m => m.provider === 'gemini').map(m => (
                                    <option key={m.id} value={m.id}>
                                      {m.label} ({m.id})
                                    </option>
                                  ))}
                                </optgroup>
                                <optgroup label="DeepSeek">
                                  {AI_MODEL_CATALOG.filter(m => m.provider === 'deepseek').map(m => (
                                    <option key={m.id} value={m.id}>
                                      {m.label} ({m.id})
                                    </option>
                                  ))}
                                </optgroup>
                              </CustomSelect>
                            </div>
                            <form onSubmit={handleSavePreferences} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                              {isConnected && preferences.gemini_api_key ? (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const newPrefs = { ...preferences, gemini_api_key: '' };
                                    setPreferences(newPrefs);
                                    if (activeWorkspace?.id) {
                                      try {
                                        await settingsService.updateUserPreferences(activeWorkspace.id, newPrefs);
                                        const [refreshed, aiServiceStatus] = await Promise.all([
                                          settingsService.getUserPreferences(activeWorkspace.id),
                                          settingsService.getAiServiceStatus(activeWorkspace.id)
                                        ]);
                                        setPreferences(refreshed);
                                        setIntegrations(settingsService.getIntegrationStatus(refreshed, aiServiceStatus));
                                        showToast.success('API Key disconnected');
                                      } catch {
                                        showToast.error('Failed to disconnect API Key');
                                      }
                                    }
                                  }}
                                  className="h-9 px-3.5 rounded-[8px] border border-[#EAECEF] bg-white hover:bg-[#FEF2F2] text-[12px] font-semibold text-[#B91C1C] transition-colors cursor-pointer"
                                >
                                  Remove Key
                                </button>
                              ) : (
                                <>
                                  <input
                                    type="password"
                                    placeholder="Enter Gemini API Key"
                                    value={preferences.gemini_api_key || ''}
                                    onChange={e => setPreferences({ ...preferences, gemini_api_key: e.target.value })}
                                    className="h-9 px-3 rounded-[8px] border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs flex-1 outline-none focus:border-[#7C6AF2] dark:text-white"
                                  />
                                  <button type="submit" disabled={isSaving} className="h-9 px-4 bg-[#18181B] hover:bg-[#27272A] text-white rounded-[8px] text-[12px] font-semibold transition-colors disabled:opacity-50 cursor-pointer shrink-0">
                                    {isSaving ? 'Saving...' : 'Connect'}
                                  </button>
                                </>
                              )}
                            </form>

                            {isConnected && (
                              <div className="pt-2.5 border-t border-[#EAECEF] dark:border-slate-800 space-y-2.5">
                                <div className="flex items-center justify-between gap-2">
                                  <div>
                                    <p className="text-[12px] font-bold text-[#14151A] dark:text-white flex items-center gap-1.5">
                                      <Key size={13} className="text-[#7C6AF2]" /> Activate Relay API
                                    </p>
                                    <p className="text-[11px] text-[#666D7C]">Automatic failover when rate limited (429).</p>
                                  </div>
                                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                                    <input
                                      type="checkbox"
                                      className="sr-only peer"
                                      checked={preferences.gemini_relay_enabled || false}
                                      onChange={(e) => {
                                        const enabled = e.target.checked;
                                        setPreferences({ ...preferences, gemini_relay_enabled: enabled, gemini_relay_keys: preferences.gemini_relay_keys || [] });
                                      }}
                                    />
                                    <div className="w-10 h-5 bg-[#D5D9E2] rounded-full peer dark:bg-slate-700 peer-checked:bg-[#18181B] dark:peer-checked:bg-[#7C6AF2] after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-5" />
                                  </label>
                                </div>

                                {preferences.gemini_relay_enabled && (
                                  <div className="space-y-2">
                                    <div className="space-y-0.5">
                                      <span className="text-[11px] font-medium text-[#666D7C] block">
                                        Backup Keys ({preferences.gemini_relay_key_count || 0} stored)
                                      </span>
                                      <span className="text-[10px] text-[#667085] block">
                                        Saving non-empty entries replaces the stored backup key list in full.
                                      </span>
                                    </div>
                                    {(preferences.gemini_relay_keys || []).map((relayKey, idx) => (
                                      <div key={idx} className="flex items-center gap-1.5">
                                        <input
                                          type="password"
                                          value={relayKey}
                                          onChange={(e) => {
                                            const newKeys = [...(preferences.gemini_relay_keys || [])];
                                            newKeys[idx] = e.target.value;
                                            setPreferences({ ...preferences, gemini_relay_keys: newKeys });
                                          }}
                                          placeholder="Backup Gemini API Key"
                                          className="flex-1 min-w-0 h-8 px-2.5 rounded-lg border border-[#EAECEF] bg-white text-xs outline-none focus:border-[#7C6AF2]"
                                        />
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const newKeys = [...(preferences.gemini_relay_keys || [])];
                                            newKeys.splice(idx, 1);
                                            setPreferences({ ...preferences, gemini_relay_keys: newKeys });
                                          }}
                                          className="p-1.5 text-[#667085] hover:text-[#DC2626] rounded-lg"
                                        >
                                          <X size={14} />
                                        </button>
                                      </div>
                                    ))}
                                    <div className="flex items-center gap-2 pt-1">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const currentKeys = preferences.gemini_relay_keys || [];
                                          if (currentKeys.length < 10) setPreferences({ ...preferences, gemini_relay_keys: [...currentKeys, ''] });
                                        }}
                                        disabled={(preferences.gemini_relay_keys?.length || 0) >= 10}
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-[#4338CA] bg-[#EEF2FF] rounded-lg cursor-pointer disabled:opacity-50"
                                      >
                                        <Plus size={12} /> Add Backup Key
                                      </button>
                                      <button
                                        type="button"
                                        onClick={handleSavePreferences}
                                        disabled={isSaving}
                                        className="ml-auto inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-semibold text-white bg-[#18181B] rounded-lg cursor-pointer disabled:opacity-50"
                                      >
                                        {isSaving ? 'Saving...' : 'Save Keys'}
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {integrations && (
                  <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-[14.5px] font-bold text-[#14151A] dark:text-white">API Endpoints &amp; Integration Diagnostics</h3>
                      <span className="px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-[11px] font-semibold shrink-0">
                        {connectedIntegrationsCount} / {Object.keys(integrations).length} Services Ready
                      </span>
                    </div>
                    <div className="space-y-2">
                      {Object.entries(integrations).map(([key, data]: [string, any]) => {
                        const ok = data.status === 'Connected' || data.status === 'Configured';
                        return (
                          <div key={key} className="rounded-[9px] border border-[#EAECEF] dark:border-slate-800 bg-[#F8F9FB] dark:bg-slate-800/40 px-3.5 py-2.5 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-[12.5px] font-semibold text-[#14151A] dark:text-white capitalize">{key}</p>
                              <p className="text-[11px] text-[#666D7C] dark:text-slate-400 truncate">{data.description}</p>
                            </div>
                            <span className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold shrink-0 ${ok ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-[#F4F5F7] text-[#666D7C]'}`}>
                              {data.status}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {isAdmin && (
                  <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                    <div>
                      <h3 className="text-[15px] font-bold text-[#14151A] dark:text-white flex items-center gap-2">
                        <Mail size={17} className="text-[#7C6AF2]" />
                        Custom SMTP Email Server
                      </h3>
                      <p className="text-[12px] text-[#666D7C] mt-0.5">
                        Configure your own SMTP server to send workspace notifications. Credentials are encrypted.
                      </p>
                    </div>

                    <form onSubmit={handleSaveSmtp} className="space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                        <div>
                          <label className={LABEL_CLASS}>SMTP Host</label>
                          <input type="text" required placeholder="smtp.example.com" value={smtpConfig.host} onChange={e => setSmtpConfig({ ...smtpConfig, host: e.target.value })} className={INPUT_CLASS} />
                        </div>
                        <div>
                          <label className={LABEL_CLASS}>SMTP Port</label>
                          <input type="text" required placeholder="465 or 587" value={smtpConfig.port} onChange={e => setSmtpConfig({ ...smtpConfig, port: e.target.value })} className={INPUT_CLASS} />
                        </div>
                        <div>
                          <label className={LABEL_CLASS}>SMTP Username</label>
                          <input type="text" required placeholder="noreply@example.com" value={smtpConfig.user} onChange={e => setSmtpConfig({ ...smtpConfig, user: e.target.value })} className={INPUT_CLASS} />
                        </div>
                        <div>
                          <label className={LABEL_CLASS}>SMTP Password</label>
                          <input type="password" required placeholder="••••••••" value={smtpConfig.pass} onChange={e => setSmtpConfig({ ...smtpConfig, pass: e.target.value })} className={INPUT_CLASS} />
                        </div>
                        <div>
                          <label className={LABEL_CLASS}>From Name</label>
                          <input type="text" required placeholder="MediaFlow Pro" value={smtpConfig.fromName} onChange={e => setSmtpConfig({ ...smtpConfig, fromName: e.target.value })} className={INPUT_CLASS} />
                        </div>
                        <div>
                          <label className={LABEL_CLASS}>From Email</label>
                          <input type="email" required placeholder="noreply@example.com" value={smtpConfig.fromEmail} onChange={e => setSmtpConfig({ ...smtpConfig, fromEmail: e.target.value })} className={INPUT_CLASS} />
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[#EAECEF] dark:border-slate-800">
                        <label htmlFor="smtp-secure" className="flex items-center gap-2 text-[12.5px] font-medium text-[#14151A] dark:text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            id="smtp-secure"
                            checked={smtpConfig.secure}
                            onChange={e => setSmtpConfig({ ...smtpConfig, secure: e.target.checked })}
                            className="w-4 h-4 text-[#7C6AF2] rounded border-[#EAECEF]"
                          />
                          Use SSL/TLS (Secure Connection)
                        </label>
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
                          <button
                            type="button"
                            onClick={handleTestSmtp}
                            disabled={isTestingSmtp || !smtpConfig.host}
                            className="h-9 px-3.5 rounded-[8px] border border-[#EAECEF] bg-white hover:bg-[#F4F5F7] text-[12px] font-semibold text-[#14151A] disabled:opacity-50 inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 w-full sm:w-auto"
                          >
                            {isTestingSmtp ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                            Test Connection
                          </button>
                          <button type="submit" disabled={isSavingSmtp} className={SAVE_BTN_CLASS}>
                            {isSavingSmtp ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                            Save SMTP
                          </button>
                        </div>
                      </div>
                    </form>
                  </div>
                )}
              </div>
            )}

            {/* TAB 6: DANGER ZONE (Pendev l9e7H) */}
            {activeTab === 'danger' && (
              <div className="animate-in fade-in w-full space-y-4">
                <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] dark:bg-rose-950/20 dark:border-rose-900/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start sm:items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-[#FEE2E2] text-[#B91C1C] flex items-center justify-center shrink-0">
                      <Shield size={17} />
                    </div>
                    <div>
                      <h2 className="text-[13.5px] font-bold text-[#991B1B] dark:text-rose-200">
                        Owner-Level Safeguards Active ({profileData.full_name || 'Member'})
                      </h2>
                      <p className="text-[12px] text-[#B91C1C] dark:text-rose-300 mt-0.5">
                        Exporting, restoring, transferring ownership, or deleting {workspaceData.name || 'this workspace'} affects all {workspaceMembers.length} members.
                      </p>
                    </div>
                  </div>
                  <span className="self-start sm:self-center px-2.5 py-0.5 rounded-full bg-white border border-[#FECACA] text-[11px] font-semibold text-[#B91C1C] shrink-0">
                    Audit Logged
                  </span>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4">
                    <div className="space-y-2.5">
                      <h3 className="text-[15px] font-bold text-[#14151A] dark:text-white">Export Workspace Data (JSON)</h3>
                      <p className="text-[12px] text-[#666D7C] dark:text-slate-400">
                        Download a portable snapshot of campaigns, tasks, media metadata, templates, and channel configs.
                      </p>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {['Campaigns', 'Tasks', `${workspaceMembers.length} Members`, 'Templates'].map(badge => (
                          <span key={badge} className="px-2.5 py-0.5 rounded-full bg-[#F4F5F7] dark:bg-slate-800 text-[11px] font-semibold text-[#14151A] dark:text-slate-200">
                            {badge}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 pt-2 border-t border-[#EAECEF] dark:border-slate-800">
                      <span className="text-[11.5px] text-[#667085] shrink-0">Full JSON archive</span>
                      <button
                        type="button"
                        onClick={handleExportData}
                        disabled={isExporting}
                        className={SAVE_BTN_CLASS}
                      >
                        {isExporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                        {isExporting ? 'Exporting...' : 'Export Workspace JSON'}
                      </button>
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4">
                    <div className="space-y-2.5">
                      <h3 className="text-[15px] font-bold text-[#14151A] dark:text-white">Import &amp; Restore Workspace Backup</h3>
                      <p className="text-[12px] text-[#666D7C] dark:text-slate-400">
                        Restore data from a previous MediaFlow JSON archive. Safely overwrites matching records.
                      </p>
                    </div>

                    <label className={`rounded-xl border border-dashed border-[#D5D9E2] dark:border-slate-700 bg-[#F8F9FB] dark:bg-slate-800/40 p-4 flex items-center justify-center gap-2 text-[12px] font-medium text-[#666D7C] hover:border-[#7C6AF2] transition-colors ${isExporting ? 'opacity-50 pointer-events-none' : 'cursor-pointer'}`}>
                      <input
                        type="file"
                        accept=".json"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file || !activeWorkspace?.id) return;
                          setIsExporting(true);
                          try {
                            const text = await file.text();
                            await exportService.importWorkspaceData(activeWorkspace.id, text);
                            showToast.success('Data imported successfully!');
                            setTimeout(() => window.location.reload(), 1500);
                          } catch (err: any) {
                            showToast.error(err.message || 'Failed to import data');
                          } finally {
                            setIsExporting(false);
                            e.target.value = '';
                          }
                        }}
                        disabled={isExporting}
                      />
                      {isExporting ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
                      {isExporting ? 'Importing JSON backup...' : 'Select workspace-backup.json to restore'}
                    </label>
                  </div>
                </div>

                <div className="rounded-xl border border-[#FECACA] dark:border-rose-900/50 bg-white dark:bg-slate-900 p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-1">
                    <div>
                      <h3 className="text-[15px] font-bold text-[#991B1B] dark:text-rose-200">Critical &amp; Irreversible Actions</h3>
                      <p className="text-[12px] text-[#666D7C] dark:text-slate-400 mt-0.5">
                        Requires explicit confirmation and records an entry in System Logs.
                      </p>
                    </div>
                    <span className="self-start sm:self-center px-2.5 py-0.5 rounded-full bg-[#FEE2E2] text-[11px] font-semibold text-[#B91C1C] shrink-0">
                      Confirmation Required
                    </span>
                  </div>

                  <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-[#F8F9FB] dark:bg-slate-800/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h4 className="text-[13.5px] font-bold text-[#14151A] dark:text-white">Transfer Workspace Ownership</h4>
                      <p className="text-[12px] text-[#666D7C] dark:text-slate-400 mt-0.5">
                        Promote another workspace member to Owner. You will step down to Admin access.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowTransferModal(true)}
                      disabled={role !== 'owner'}
                      className="h-9 px-4 rounded-[8px] border border-[#FECACA] bg-white hover:bg-[#FEF2F2] text-[12.5px] font-semibold text-[#B91C1C] disabled:opacity-45 disabled:cursor-not-allowed transition-colors shrink-0 cursor-pointer"
                    >
                      Transfer Ownership
                    </button>
                  </div>

                  <div className="rounded-xl border border-[#FECACA] dark:border-rose-900/40 bg-[#FEF2F2] dark:bg-rose-950/20 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h4 className="text-[13.5px] font-bold text-[#991B1B] dark:text-rose-200">
                        Delete {workspaceData.name || 'Workspace'}
                      </h4>
                      <p className="text-[12px] text-[#B91C1C] dark:text-rose-300 mt-0.5">
                        Permanently destroy campaigns, tasks, approval trails, and media links. Owner confirmation required.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowDeleteWorkspaceModal(true)}
                      disabled={role !== 'owner'}
                      className="h-9 px-4 rounded-[8px] bg-[#DC2626] hover:bg-[#B91C1C] text-white text-[12.5px] font-semibold disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5 transition-colors shrink-0 cursor-pointer"
                    >
                      <AlertTriangle size={14} /> Delete Workspace
                    </button>
                  </div>

                  <div className="rounded-xl border border-[#FECACA] dark:border-rose-900/40 bg-[#FEF2F2]/70 dark:bg-rose-950/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h4 className="text-[13.5px] font-bold text-[#991B1B] dark:text-rose-200">Delete Account</h4>
                      <p className="text-[12px] text-[#B91C1C] dark:text-rose-300 mt-0.5">
                        Permanently remove your profile and memberships. Transfer any owned workspaces first.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleOpenDeleteAccountModal}
                      className="h-9 px-4 rounded-[8px] border border-[#FECACA] dark:border-rose-800/60 bg-white dark:bg-rose-950/30 hover:bg-[#FEE2E2] dark:hover:bg-rose-900/40 text-[#B91C1C] dark:text-rose-300 text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors shrink-0 cursor-pointer"
                    >
                      <AlertTriangle size={14} /> Delete Account
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 7: SYSTEM LOGS (Pendev gcvWr) */}
            {activeTab === 'system_logs' && (
              <div className="animate-in fade-in w-full">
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
                <h3 className="text-[16px] font-bold text-[#14151A] dark:text-white">Transfer Ownership</h3>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Are you sure you want to transfer the ownership of <strong>{workspaceData.name}</strong>? You will lose Owner privileges and be demoted to an Admin. This action cannot be easily undone.
                </p>

                <div className="space-y-3 mt-4">
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Select New Owner</label>
                  <CustomSelect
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
                  </CustomSelect>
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
                <h3 className="text-[16px] font-bold text-[#14151A] dark:text-white">Delete Workspace</h3>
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

        {/* Delete Account Modal */}
        {showDeleteAccountModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-rose-200 dark:border-rose-900/50 w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200">
              <div className="p-6 space-y-4">
                <div className="w-12 h-12 bg-rose-100 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 rounded-full flex items-center justify-center mb-4">
                  <AlertTriangle size={24} />
                </div>
                <h3 className="text-[16px] font-bold text-[#14151A] dark:text-white">Delete Account</h3>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  This will remove your personal profile and workspace memberships. Type the confirmation phrase below to continue.
                </p>

                {deleteAccountImpact && (
                  <div className="space-y-3 mt-4 rounded-2xl border border-rose-200/80 dark:border-rose-900/40 bg-rose-50/50 dark:bg-rose-950/20 p-4">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div className="rounded-xl bg-white/80 dark:bg-slate-900/60 border border-rose-100 dark:border-rose-900/30 p-3">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-rose-500/80">Owned</p>
                        <p className="mt-1 text-lg font-bold text-slate-900 dark:text-white">{deleteAccountImpact.ownedWorkspaces.length}</p>
                      </div>
                      <div className="rounded-xl bg-white/80 dark:bg-slate-900/60 border border-rose-100 dark:border-rose-900/30 p-3">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-rose-500/80">Memberships</p>
                        <p className="mt-1 text-lg font-bold text-slate-900 dark:text-white">{deleteAccountImpact.membershipCount}</p>
                      </div>
                      <div className="rounded-xl bg-white/80 dark:bg-slate-900/60 border border-rose-100 dark:border-rose-900/30 p-3">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-rose-500/80">Tasks</p>
                        <p className="mt-1 text-lg font-bold text-slate-900 dark:text-white">{deleteAccountImpact.authoredTaskCount}</p>
                      </div>
                    </div>

                    {ownedWorkspaces.length > 0 ? (
                      <div className="rounded-xl border border-[#FED7AA] bg-[#FFEDD5]/80 dark:border-amber-900/40 dark:bg-amber-900/20 px-3 py-3">
                        <p className="text-sm font-semibold text-amber-900 dark:text-amber-100">Transfer ownership first</p>
                        <p className="mt-1 text-xs leading-relaxed text-amber-800/80 dark:text-amber-200/80">
                          You still own {ownedWorkspaces.length} workspace{ownedWorkspaces.length > 1 ? 's' : ''}. Move them to another owner before deleting this account.
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          {ownedWorkspaces.map(workspace => (
                            <span key={workspace.id} className="inline-flex items-center gap-1 rounded-full bg-white dark:bg-slate-900/80 border border-[#FED7AA] dark:border-amber-900/40 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-100">
                              {workspace.name}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs leading-relaxed text-rose-600/80 dark:text-rose-300/80">
                        No owned workspaces found. You can proceed once you confirm the phrase below.
                      </p>
                    )}
                  </div>
                )}

                <div className="space-y-3 mt-4">
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Type confirmation phrase</label>
                  <input
                    type="text"
                    value={deleteAccountConfirmText}
                    onChange={(e) => setDeleteAccountConfirmText(e.target.value)}
                    placeholder={deleteAccountPhrase}
                    className="w-full px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500 text-sm dark:text-white"
                  />
                </div>
              </div>
              <div className="p-4 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-700 flex gap-3">
                <button type="button"
                  onClick={() => {
                    setShowDeleteAccountModal(false);
                    setDeleteAccountConfirmText('');
                    setDeleteAccountImpact(null);
                  }}
                  className="flex-1 px-4 py-2 text-sm font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
                >
                  Cancel
                </button>
                <button type="button"
                  onClick={handleDeleteAccount}
                  disabled={deleteAccountConfirmText.trim().toUpperCase() !== deleteAccountPhrase || ownedWorkspaces.length > 0 || isDeletingAccount}
                  className="flex-1 px-4 py-2 text-sm font-semibold text-white bg-rose-600 rounded-xl hover:bg-rose-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {isDeletingAccount ? <Loader2 size={16} className="animate-spin" /> : null}
                  Delete Account
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
