import { isSupabaseConfigured } from '../lib/supabase';
import { useDemoStore } from '../store/demoStore';
import React, { useState, useEffect } from 'react';
import { useAuthStore } from '../store/authStore';
import { useAppStore } from '../store/appStore';
import { UpgradeNotice, AppConnectionSettings, upgradeCenterService } from '../services/upgradeCenterService';
import { 
  ShieldAlert, Shield, Server, Bell, Key, Database, Globe, 
  Smartphone, Plus, Edit2, Archive, Copy, Loader2, Calendar, 
  CheckCircle2, Clock, AlertTriangle, X, Trash2
} from 'lucide-react';
import { showToast } from '../lib/toast';
import { format, parseISO } from 'date-fns';
import { isSuperAdmin } from '../lib/permissions';
import { useLocation, useNavigate } from 'react-router-dom';
import { useLicense } from '../contexts/LicenseContext';
import { PageGridSkeleton } from '../components/layout/LoadingSkeleton';

export function UpgradeCenterPage() {
  const { workspace: authWorkspace, profile, workspaceRole } = useAuthStore();
  const { currentWorkspace } = useDemoStore();
  const { details: licenseDetails, isValid } = useLicense();
  const location = useLocation();
  const navigate = useNavigate();
  const activeWorkspace = (isSupabaseConfigured ? authWorkspace : currentWorkspace);
  
  const [activeTab, setActiveTab] = useState<'notices' | 'credentials' | 'license'>(
    location.state?.requiredPlan ? 'license' : 'notices'
  );
  const [isLoading, setIsLoading] = useState(true);
  const [notices, setNotices] = useState<UpgradeNotice[]>([]);
  const [credentials, setCredentials] = useState<AppConnectionSettings | null>(null);
  
  const isAdmin = profile?.role === 'admin' || profile?.role === 'owner' || workspaceRole === 'admin' || workspaceRole === 'owner';
  const superAdmin = isSuperAdmin(profile);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingNotice, setEditingNotice] = useState<Partial<UpgradeNotice> | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  
  // Delete Confirmation Modal State
  const [deleteConfirmNotice, setDeleteConfirmNotice] = useState<UpgradeNotice | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Connection Test State
  const [isTestingConnection, setIsTestingConnection] = useState(false);
  const [testResult, setTestResult] = useState<'success' | 'fail' | null>(null);

  const loadData = async () => {
    if (!activeWorkspace?.id || !isAdmin) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const [fetchedNotices, fetchedCreds] = await Promise.all([
        upgradeCenterService.getNotices(activeWorkspace.id),
        upgradeCenterService.getAppConnectionSettings(activeWorkspace.id)
      ]);
      setNotices(fetchedNotices);
      setCredentials(fetchedCreds);
    } catch (err: any) {
      console.error(err);
      showToast.error('Failed to load Upgrade Center data');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [activeWorkspace?.id, isAdmin]);

  const handleSaveNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace?.id || !editingNotice?.title || !editingNotice?.notice_type) return;
    
    setIsSaving(true);
    try {
      if (editingNotice.id) {
        await upgradeCenterService.updateNotice(editingNotice.id, editingNotice as Partial<UpgradeNotice>);
        showToast.success('Notice updated successfully');
      } else {
        await upgradeCenterService.createNotice({
          ...editingNotice,
          workspace_id: activeWorkspace.id,
          created_by: profile?.id
        });
        showToast.success('Notice created successfully');
      }
      setIsModalOpen(false);
      setEditingNotice(null);
      loadData();
    } catch (err: any) {
      console.error(err);
      showToast.error('Failed to save notice');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace?.id || !credentials) return;
    
    setIsSaving(true);
    try {
      const saved = await upgradeCenterService.saveAppConnectionSettings(activeWorkspace.id, credentials);
      setCredentials(saved);
      showToast.success('Credentials saved securely');
    } catch (err: any) {
      console.error(err);
      showToast.error('Failed to save credentials');
    } finally {
      setIsSaving(false);
    }
  };

  const handleTestConnection = async () => {
    if (!credentials?.server_url) {
      showToast.error('Please provide a server URL first');
      return;
    }
    setIsTestingConnection(true);
    setTestResult(null);
    try {
      const ok = await upgradeCenterService.testConnection(
        credentials.server_url, 
        credentials.app_id || '', 
        credentials.app_key || ''
      );
      if (ok) {
        setTestResult('success');
        showToast.success('Connection successful');
      } else {
        setTestResult('fail');
      }
    } catch (err) {
      setTestResult('fail');
    } finally {
      setIsTestingConnection(false);
    }
  };

  const copySql = (sql: string) => {
    navigator.clipboard.writeText(sql);
    showToast.success('SQL copied to clipboard');
  };

  if (!isAdmin) {
    if (location.state?.requiredPlan) {
      return (
        <div className="mobile-page-canvas flex h-full items-center justify-center bg-slate-50 dark:bg-slate-900/40 p-6">
          <div className="bg-white dark:bg-slate-900 p-8 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 max-w-md w-full">
            <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/30 p-4 rounded-xl flex items-start gap-3 text-amber-800 dark:text-amber-400 mb-6">
              <AlertTriangle className="shrink-0 mt-0.5" size={20} />
              <div>
                <h3 className="font-bold text-amber-900 dark:text-amber-300">Upgrade Required</h3>
                <p className="mt-1 text-sm">This feature requires the <strong>{location.state.requiredPlan} Plan</strong>. Your workspace is currently on the <strong>{licenseDetails?.plan || 'Free'} Plan</strong>.</p>
              </div>
            </div>
            
            <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-2">Want to unlock this feature?</h2>
            <p className="text-slate-500 dark:text-slate-400 mb-6 text-sm">Please contact your Workspace Administrator or Owner to upgrade the subscription plan for this workspace.</p>
            
            <button type="button" onClick={() => navigate(-1)} className="w-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 text-slate-700 font-bold py-3 rounded-xl transition-colors">
              Go Back
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="mobile-page-canvas flex h-full items-center justify-center bg-slate-50 dark:bg-slate-900/40 p-6">
        <div className="bg-white dark:bg-slate-900 p-8 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 text-center max-w-md w-full">
          <ShieldAlert className="w-16 h-16 text-rose-500 mx-auto mb-4" />
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-2">Access Denied</h2>
          <p className="text-slate-500 dark:text-slate-400 mb-6">Only workspace owners and admins can access the Upgrade Center.</p>
          <button type="button" onClick={() => navigate('/')} className="w-full px-6 py-3 bg-indigo-600 text-white rounded-xl font-bold hover:bg-indigo-700 transition-colors">Return to Dashboard</button>
        </div>
      </div>
    );
  }

  return (
    <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-slate-50 dark:bg-slate-900/40 overflow-hidden relative">
      {/* Header */}
      <div className="page-command-title-only flex-shrink-0 px-4 sm:px-6 py-4 sm:py-6 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 z-10 relative">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
            <div className="w-9 h-9 bg-indigo-600 rounded-xl flex items-center justify-center shadow-sm shadow-indigo-500/20">
              <Server size={18} className="text-white" />
            </div>
            Upgrade Center
          </h1>
          <p className="text-slate-500 dark:text-slate-400 text-xs mt-1.5 ml-[46px]">
            Manage application upgrades, database migrations, and system credentials.
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto w-full p-4 sm:p-6 pb-24">
        <div className="max-w-7xl mx-auto space-y-8">

        {/* Tabs */}
        <div className="flex gap-4 border-b border-slate-200 dark:border-slate-800">
          <button type="button" 
            onClick={() => setActiveTab('notices')}
            className={`px-4 py-3 font-semibold text-sm border-b-2 transition-colors ${activeTab === 'notices' ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}
          >
            Notices & Upgrades
          </button>
          <button type="button" 
            onClick={() => setActiveTab('credentials')}
            className={`px-4 py-3 font-semibold text-sm border-b-2 transition-colors ${activeTab === 'credentials' ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}
          >
            App Credentials
          </button>
          <button type="button" 
            onClick={() => setActiveTab('license')}
            className={`px-4 py-3 font-semibold text-sm border-b-2 transition-colors ${activeTab === 'license' ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}
          >
            License & Billing
          </button>
        </div>

        {isLoading ? (
          <PageGridSkeleton cards={3} />
        ) : (
          <>
            {/* NOTICES TAB */}
            {activeTab === 'notices' && (
              <div className="space-y-6">
                <div className="flex justify-between items-center">
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white">Active Notices</h2>
                  {superAdmin && (
                    <button type="button" 
                      onClick={() => {
                        setEditingNotice({
                          notice_type: 'app_update',
                          priority: 'medium',
                          target_scope: 'workspace',
                          status: 'draft',
                          dismissible: true,
                          mandatory: false,
                          countdown_enabled: false
                        });
                        setIsModalOpen(true);
                      }}
                      className="flex-1 sm:flex-none justify-center px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold flex items-center gap-2 transition-colors"
                    >
                      <Plus size={16} /> Create Notice
                    </button>
                  )}
                </div>

                {/* Overview Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
                    <div className="flex items-center gap-3 mb-2">
                      <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 flex items-center justify-center">
                        <Bell size={16} />
                      </div>
                      <p className="text-sm font-semibold text-slate-600 dark:text-slate-400">Active Notices</p>
                    </div>
                    <p className="text-2xl font-extrabold text-slate-900 dark:text-white">
                      {notices.filter(n => n.status === 'active').length}
                    </p>
                  </div>
                  
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
                    <div className="flex items-center gap-3 mb-2">
                      <div className="w-8 h-8 rounded-lg bg-rose-50 dark:bg-rose-900/20 text-rose-600 flex items-center justify-center">
                        <AlertTriangle size={16} />
                      </div>
                      <p className="text-sm font-semibold text-slate-600 dark:text-slate-400">Critical</p>
                    </div>
                    <p className="text-2xl font-extrabold text-slate-900 dark:text-white">
                      {notices.filter(n => n.priority === 'critical' && n.status === 'active').length}
                    </p>
                  </div>
                  
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
                    <div className="flex items-center gap-3 mb-2">
                      <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-900/20 text-blue-600 flex items-center justify-center">
                        <Database size={16} />
                      </div>
                      <p className="text-sm font-semibold text-slate-600 dark:text-slate-400">Database Upgrades</p>
                    </div>
                    <p className="text-2xl font-extrabold text-slate-900 dark:text-white">
                      {notices.filter(n => n.notice_type === 'database_upgrade' && n.status === 'active').length}
                    </p>
                  </div>
                  
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
                    <div className="flex items-center gap-3 mb-2">
                      <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 flex items-center justify-center">
                        <Smartphone size={16} />
                      </div>
                      <p className="text-sm font-semibold text-slate-600 dark:text-slate-400">App Updates</p>
                    </div>
                    <p className="text-2xl font-extrabold text-slate-900 dark:text-white">
                      {notices.filter(n => n.notice_type === 'app_update' && n.status === 'active').length}
                    </p>
                  </div>
                </div>

                {/* Notices List */}
                <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden shadow-sm">
                  {notices.length === 0 ? (
                    <div className="p-12 text-center text-slate-500">
                      <Bell className="w-12 h-12 mx-auto mb-4 opacity-20" />
                      <p>No upgrade notices found.</p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="bg-slate-50 dark:bg-slate-900/50 text-slate-500 font-semibold border-b border-slate-200 dark:border-slate-700">
                          <tr>
                            <th className="p-4">Title</th>
                            <th className="p-4">Type</th>
                            <th className="p-4">Status</th>
                            <th className="p-4">Priority</th>
                            <th className="p-4">Deadline</th>
                            {superAdmin && <th className="p-4 text-right">Actions</th>}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
                          {notices.map(notice => (
                            <tr key={notice.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/50">
                              <td className="p-4 font-semibold">{notice.title}</td>
                              <td className="p-4">
                                <span className="bg-slate-100 dark:bg-slate-700 px-2 py-1 rounded text-xs capitalize">
                                  {notice.notice_type.replace('_', ' ')}
                                </span>
                              </td>
                              <td className="p-4">
                                <span className={`px-2 py-1 rounded text-xs font-bold uppercase ${
                                  notice.status === 'active' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30' : 
                                  notice.status === 'draft' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500'
                                }`}>
                                  {notice.status}
                                </span>
                              </td>
                              <td className="p-4">
                                <span className={`px-2 py-1 rounded text-xs font-bold uppercase ${
                                  notice.priority === 'critical' ? 'text-rose-600 bg-rose-50' :
                                  notice.priority === 'high' ? 'text-orange-600 bg-orange-50' : 'text-slate-600 bg-slate-50'
                                }`}>
                                  {notice.priority}
                                </span>
                              </td>
                              <td className="p-4 text-slate-500">
                                {notice.deadline_at ? format(parseISO(notice.deadline_at), 'MMM d, yyyy HH:mm') : '-'}
                              </td>
                                {superAdmin && (
                                  <td className="p-4 text-right space-x-2">
                                    <button type="button" 
                                      onClick={() => {
                                        setEditingNotice(notice);
                                        setIsModalOpen(true);
                                      }}
                                      className="p-1.5 text-slate-400 hover:text-indigo-600 transition-colors"
                                      title="Edit Notice"
                                    >
                                      <Edit2 size={16} />
                                    </button>
                                    <button type="button" 
                                      onClick={() => setDeleteConfirmNotice(notice)}
                                      className="p-1.5 text-slate-400 hover:text-rose-600 transition-colors"
                                      title="Delete Notice"
                                    >
                                      <Trash2 size={16} />
                                    </button>
                                  </td>
                                )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* LICENSE TAB */}
            {activeTab === 'license' && (
              <div className="max-w-3xl space-y-6">
                {location.state?.requiredPlan && (
                  <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/30 p-4 rounded-xl flex items-start gap-3 text-amber-800 dark:text-amber-400">
                    <AlertTriangle className="shrink-0 mt-0.5" size={20} />
                    <div>
                      <h3 className="font-bold text-amber-900 dark:text-amber-300">Upgrade Required</h3>
                      <p className="mt-1 text-sm">The feature you are trying to access requires the <strong>{location.state.requiredPlan} Plan</strong>. Your current plan is <strong>{licenseDetails?.plan || 'Free'}</strong>.</p>
                    </div>
                  </div>
                )}

                <div className="bg-white dark:bg-slate-800 p-6 sm:p-8 rounded-3xl border border-slate-200 dark:border-slate-700 shadow-sm">
                  <div className="flex items-start gap-4 mb-6">
                    <div className="w-12 h-12 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 rounded-xl flex items-center justify-center shrink-0">
                      <Key size={24} />
                    </div>
                    <div>
                      <h2 className="text-xl font-bold text-slate-900 dark:text-white">Active License</h2>
                      <p className="text-slate-500 text-sm mt-1">Manage your current subscription and access limits.</p>
                    </div>
                  </div>
                  
                  <div className="space-y-4 mb-8">
                    <div className="flex justify-between items-center py-3 border-b border-slate-100 dark:border-slate-700">
                      <span className="text-slate-500 font-medium">Current Plan</span>
                      <span className="font-bold text-lg text-indigo-600 dark:text-indigo-400 capitalize">{licenseDetails?.plan || 'Free'}</span>
                    </div>
                    <div className="flex justify-between items-center py-3 border-b border-slate-100 dark:border-slate-700">
                      <span className="text-slate-500 font-medium">Status</span>
                      <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase ${isValid ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                        {isValid ? 'Active' : 'Invalid'}
                      </span>
                    </div>
                    <div className="flex justify-between items-center py-3 border-b border-slate-100 dark:border-slate-700">
                      <span className="text-slate-500 font-medium">Features Unlocked</span>
                      <span className="text-slate-900 dark:text-white font-medium">All {licenseDetails?.plan || 'Free'} features</span>
                    </div>
                  </div>
                  
                  <div className="flex justify-end gap-3">
                    <button type="button"
                      onClick={() => navigate('/activate-license')}
                      className="bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-2.5 rounded-xl font-bold flex items-center gap-2 transition-colors"
                    >
                      <Key size={18} /> Enter New License Key
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* CREDENTIALS TAB */}
            {activeTab === 'credentials' && (
              <div className="max-w-3xl space-y-6">
                <div className="bg-white dark:bg-slate-800 p-6 sm:p-8 rounded-3xl border border-slate-200 dark:border-slate-700 shadow-sm">
                  <div className="flex items-start gap-4 mb-6">
                    <div className="w-12 h-12 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 rounded-xl flex items-center justify-center shrink-0">
                      <Shield size={24} />
                    </div>
                    <div>
                      <h2 className="text-xl font-bold text-slate-900 dark:text-white">App Credentials</h2>
                      <p className="text-slate-500 text-sm mt-1">Configure your app identity and license server connection. Keys are securely stored and masked.</p>
                    </div>
                  </div>

                  <form onSubmit={handleSaveCredentials} className="space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      <div>
                        <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1.5">App ID</label>
                        <input 
                          type="text" 
                          value={credentials?.app_id || 'mediaflow-pro'}
                          onChange={e => setCredentials({ ...credentials, app_id: e.target.value } as AppConnectionSettings)}
                          className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1.5">Verified Domain</label>
                        <input 
                          type="text" 
                          value={credentials?.verified_domain || ''}
                          onChange={e => setCredentials({ ...credentials, verified_domain: e.target.value } as AppConnectionSettings)}
                          placeholder="e.g. workspace.mediaflow.app"
                          className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1.5">App Secret Key</label>
                      <div className="relative">
                        <Key className="absolute left-4 top-3.5 text-slate-400" size={18} />
                        <input 
                          type="password" 
                          value={credentials?.app_key || ''}
                          onChange={e => setCredentials({ ...credentials, app_key: e.target.value } as AppConnectionSettings)}
                          placeholder="Enter your private app key"
                          className="w-full pl-11 pr-4 py-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                      <p className="text-xs text-slate-500 mt-1.5">This key will never be displayed in plain text after saving.</p>
                    </div>

                    <div>
                      <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1.5">License Server URL</label>
                      <div className="relative">
                        <Globe className="absolute left-4 top-3.5 text-slate-400" size={18} />
                        <input 
                          type="url" 
                          value={credentials?.server_url || ''}
                          onChange={e => setCredentials({ ...credentials, server_url: e.target.value } as AppConnectionSettings)}
                          placeholder="https://license.mediaflow.app"
                          className="w-full pl-11 pr-4 py-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="submit"
                        disabled={isSaving}
                        className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-6 py-2.5 rounded-xl font-bold flex items-center gap-2 transition-colors"
                      >
                        {isSaving ? <Loader2 className="animate-spin w-4 h-4" /> : 'Save Credentials'}
                      </button>
                      
                      <button
                        type="button"
                        onClick={handleTestConnection}
                        disabled={isTestingConnection || !credentials?.server_url}
                        className="bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 px-6 py-2.5 rounded-xl font-bold flex items-center gap-2 transition-colors"
                      >
                        {isTestingConnection ? <Loader2 className="animate-spin w-4 h-4" /> : 'Test Connection'}
                      </button>
                    </div>

                    {testResult === 'fail' && (
                      <div className="mt-4 p-4 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/30 rounded-xl flex gap-3 text-amber-700 dark:text-amber-400">
                        <AlertTriangle className="shrink-0 mt-0.5" size={18} />
                        <div className="text-sm">
                          <p className="font-bold">Connection Failed</p>
                          <p className="mt-0.5">Central server connection is not configured yet. This will be used for future license and upgrade validation.</p>
                        </div>
                      </div>
                    )}
                  </form>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* CREATE/EDIT NOTICE MODAL */}
      {isModalOpen && editingNotice && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-xl w-full max-w-2xl border border-slate-200 dark:border-slate-800 overflow-hidden my-8">
            <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex justify-between items-center sticky top-0 bg-white dark:bg-slate-900 z-10">
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                {editingNotice.id ? 'Edit Notice' : 'Create Notice'}
              </h2>
              <button type="button" onClick={() => setIsModalOpen(false)} className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 rounded-full bg-slate-100 dark:bg-slate-800">
                <X size={18} />
              </button>
            </div>
            
            <div className="p-6 overflow-y-auto max-h-[calc(100vh-200px)]">
              <form id="notice-form" onSubmit={handleSaveNotice} className="space-y-5">
                <div>
                  <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1.5">Title <span className="text-rose-500">*</span></label>
                  <input 
                    type="text" required
                    value={editingNotice.title || ''}
                    onChange={e => setEditingNotice({...editingNotice, title: e.target.value})}
                    className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                
                <div>
                  <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1.5">Description</label>
                  <textarea 
                    rows={3}
                    value={editingNotice.description || ''}
                    onChange={e => setEditingNotice({...editingNotice, description: e.target.value})}
                    className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1.5">Notice Type</label>
                    <select 
                      value={editingNotice.notice_type}
                      onChange={e => setEditingNotice({...editingNotice, notice_type: e.target.value as any})}
                      className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="app_update">App Update</option>
                      <option value="database_upgrade">Database Upgrade</option>
                      <option value="supabase_upgrade">Supabase Upgrade</option>
                      <option value="security_update">Security Update</option>
                      <option value="maintenance">Maintenance</option>
                      <option value="feature_update">Feature Update</option>
                      <option value="announcement">Announcement</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1.5">Priority</label>
                    <select 
                      value={editingNotice.priority}
                      onChange={e => setEditingNotice({...editingNotice, priority: e.target.value as any})}
                      className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                      <option value="critical">Critical</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1.5">Status</label>
                    <select 
                      value={editingNotice.status}
                      onChange={e => setEditingNotice({...editingNotice, status: e.target.value as any})}
                      className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="draft">Draft</option>
                      <option value="active">Active</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>
                </div>

                {(editingNotice.notice_type === 'database_upgrade' || editingNotice.notice_type === 'supabase_upgrade') && (
                  <div className="p-4 bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-800 rounded-xl space-y-4">
                    <div className="flex items-start gap-3 text-indigo-700 dark:text-indigo-400 text-sm">
                      <AlertTriangle className="shrink-0 mt-0.5" size={16} />
                      <p><strong>Safe SQL Instructions:</strong> For safety, MediaFlow Pro does not automatically run database upgrade queries in this version. Please provide the query below for the user to copy and run manually.</p>
                    </div>
                    <div>
                      <label className="block text-sm font-bold text-indigo-900 dark:text-indigo-200 mb-1.5">SQL Instructions</label>
                      <textarea 
                        rows={4}
                        value={editingNotice.sql_instructions || ''}
                        onChange={e => setEditingNotice({...editingNotice, sql_instructions: e.target.value})}
                        className="w-full px-4 py-3 font-mono text-sm bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-700 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500"
                        placeholder="ALTER TABLE ..."
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-slate-100 dark:border-slate-800 pt-4">
                  <div>
                    <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1.5">Deadline / End Time</label>
                    <input 
                      type="datetime-local"
                      value={editingNotice.deadline_at ? new Date(editingNotice.deadline_at).toISOString().slice(0,16) : ''}
                      onChange={e => setEditingNotice({...editingNotice, deadline_at: e.target.value ? new Date(e.target.value).toISOString() : undefined})}
                      className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1.5">Target Scope</label>
                    <select 
                      value={editingNotice.target_scope}
                      onChange={e => setEditingNotice({...editingNotice, target_scope: e.target.value as any})}
                      className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="workspace">Entire Workspace</option>
                      <option value="admins_only">Admins & Owners Only</option>
                      <option value="all_workspace_users">All Workspace Users</option>
                    </select>
                  </div>
                </div>

                <div className="flex gap-6 pt-4 border-t border-slate-100 dark:border-slate-800">
                  <label className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input 
                      type="checkbox" 
                      checked={editingNotice.countdown_enabled || false}
                      onChange={e => setEditingNotice({...editingNotice, countdown_enabled: e.target.checked})}
                      className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500"
                    />
                    Enable Countdown Pop-up
                  </label>
                  <label className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input 
                      type="checkbox" 
                      checked={editingNotice.mandatory || false}
                      onChange={e => setEditingNotice({...editingNotice, mandatory: e.target.checked})}
                      className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500"
                    />
                    Mandatory (Cannot dismiss)
                  </label>
                </div>
              </form>
            </div>
            
            <div className="p-6 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 flex justify-end gap-3 sticky bottom-0">
              <button 
                type="button" 
                onClick={() => setIsModalOpen(false)}
                className="px-5 py-2.5 text-slate-500 font-bold hover:bg-slate-200 dark:hover:bg-slate-800 rounded-xl"
              >
                Cancel
              </button>
              <button 
                type="submit" 
                form="notice-form"
                disabled={isSaving}
                className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl flex items-center gap-2"
              >
                {isSaving ? <Loader2 size={18} className="animate-spin" /> : <CheckCircle2 size={18} />} Save Notice
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteConfirmNotice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-slate-800 rounded-3xl w-full max-w-sm overflow-hidden shadow-2xl border border-slate-200 dark:border-slate-700">
            <div className="p-6 text-center">
              <div className="w-16 h-16 rounded-2xl bg-rose-50 text-rose-600 dark:bg-rose-900/20 dark:text-rose-400 flex items-center justify-center mx-auto mb-4">
                <Trash2 size={32} />
              </div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-2">Delete Notice?</h2>
              <p className="text-slate-500 text-sm mb-6">Are you sure you want to permanently delete "{deleteConfirmNotice.title}"? This action cannot be undone.</p>
              
              <div className="flex gap-3">
                <button type="button" 
                  onClick={() => setDeleteConfirmNotice(null)}
                  disabled={isDeleting}
                  className="flex-1 py-3 text-slate-600 dark:text-slate-300 font-bold bg-slate-100 hover:bg-slate-200 dark:bg-slate-700/50 dark:hover:bg-slate-700 rounded-xl transition-colors disabled:opacity-50"
                >
                  Cancel
                </button>
                <button type="button" 
                  onClick={async () => {
                    setIsDeleting(true);
                    try {
                      await upgradeCenterService.deleteNotice(deleteConfirmNotice.id);
                      setNotices(notices.filter(n => n.id !== deleteConfirmNotice.id));
                      showToast.success('Notice deleted successfully');
                      setDeleteConfirmNotice(null);
                    } catch (e: any) {
                      showToast.error('Failed to delete notice: ' + e.message);
                    } finally {
                      setIsDeleting(false);
                    }
                  }}
                  disabled={isDeleting}
                  className="flex-1 py-3 text-white font-bold bg-rose-600 hover:bg-rose-700 rounded-xl transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {isDeleting ? <Loader2 size={18} className="animate-spin" /> : 'Delete'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      </div>
    </div>
  );
}
