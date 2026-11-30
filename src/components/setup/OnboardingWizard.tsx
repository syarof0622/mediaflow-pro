import React, { useState, useEffect } from 'react';
import { Database, Shield, CheckCircle, Server, Key, User, Play, ChevronRight, Copy, Download, RefreshCw, AlertCircle, Eye, EyeOff, FileJson, LogIn, Palette } from 'lucide-react';
import { createClient } from '@supabase/supabase-js';
import { showToast } from '../../lib/toast';
import { DEFAULT_LANDING_PAGE_CONFIG, normalizeLandingPageConfig } from '../../store/appStore';
// @ts-ignore
import masterSchemaSql from '../../lib/master_schema.sql?raw';

type WizardStep = 'welcome' | 'supabase_setup' | 'run_sql' | 'connect' | 'admin' | 'appearance' | 'config';

export function OnboardingWizard() {
  const [step, setStep] = useState<WizardStep>('welcome');
  const [isProcessing, setIsProcessing] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showServerSecrets, setShowServerSecrets] = useState(false);
  const [sqlCopied, setSqlCopied] = useState(false);
  const [tempSupabaseClient, setTempSupabaseClient] = useState<any>(null);

  // Form Data
  const [adminData, setAdminData] = useState({
    name: '',
    email: '',
    password: ''
  });
  
  const [configData, setConfigData] = useState({
    workspaceName: 'My Workspace',
    supabaseUrl: '',
    supabaseAnonKey: '',
    supabaseServiceRoleKey: '',
    tokenEncryptionKey: '',
    geminiApiKey: '',
    themeColor: '#4f46e5',
    landingPageTemplate: 'default'
  });

  const checkTablesExist = async (client: any) => {
    try {
      const { error } = await client.from('workspaces').select('id').limit(1);
      if (error) {
        if (error.code === '42P01' || error.code === 'PGRST205' || error.message?.includes('does not exist')) {
          return false;
        }
        return false;
      }
      return true;
    } catch (e) {
      return false;
    }
  };

  const handleConnectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!configData.supabaseUrl || !configData.supabaseAnonKey || !configData.supabaseServiceRoleKey || !configData.tokenEncryptionKey) {
      showToast.error("Supabase URL, Anon Key, Service Role Key, and Encryption Key are required");
      return;
    }
    if (!/^[a-f0-9]{64}$/i.test(configData.tokenEncryptionKey)) {
      showToast.error("Token Encryption Key must be exactly 64 hexadecimal characters");
      return;
    }
    if (configData.supabaseServiceRoleKey.trim().length < 20) {
      showToast.error("Supabase Service Role Key appears to be invalid");
      return;
    }

    setIsProcessing(true);

    try {
      const client = createClient(configData.supabaseUrl.trim(), configData.supabaseAnonKey.trim());
      setTempSupabaseClient(client);

      const isConfigValid = await checkTablesExist(client);
      
      if (isConfigValid) {
        showToast.success("Successfully connected to Supabase!");
        setStep('admin');
      } else {
        showToast.error("Tables not found! Make sure you have run the SQL script in Step 3.");
      }
    } catch (err: any) {
      showToast.error("Failed to connect to Supabase: " + err.message);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminData.name || !adminData.email || !adminData.password) {
      showToast.error("Please fill in all admin details");
      return;
    }
    if (adminData.password.length < 6) {
      showToast.error("Password must be at least 6 characters");
      return;
    }

    setIsProcessing(true);
    try {
      const { data: authData, error: authError } = await tempSupabaseClient.auth.signUp({
        email: adminData.email,
        password: adminData.password,
        options: {
          data: {
            full_name: adminData.name,
            role: 'owner'
          }
        }
      });

      if (authError) throw new Error(authError.message);
      if (!authData.user) throw new Error("Failed to create admin user");

      await new Promise(r => setTimeout(r, 1000));

      await tempSupabaseClient.from('profiles').update({ full_name: adminData.name }).eq('id', authData.user.id);
      
      await tempSupabaseClient.from('workspaces')
        .update({ name: configData.workspaceName || 'My Workspace' })
        .eq('owner_id', authData.user.id);

      const { data: ownedWorkspace } = await tempSupabaseClient
        .from('workspaces')
        .select('id')
        .eq('owner_id', authData.user.id)
        .limit(1)
        .maybeSingle();

      if (configData.geminiApiKey && ownedWorkspace?.id) {
        const { error: keyError } = await tempSupabaseClient.rpc('set_my_gemini_credentials', {
          p_workspace_id: ownedWorkspace.id,
          p_api_key: configData.geminiApiKey,
          p_relay_keys: [],
          p_relay_enabled: false
        });
        if (keyError) {
          showToast.error('Admin created, but the Gemini key was not saved. Please set it again in Settings after signing in.');
        }
      }

      const finalConfig = {
        SUPABASE_URL: configData.supabaseUrl.trim(),
        SUPABASE_ANON_KEY: configData.supabaseAnonKey.trim(),
        LICENSE_SERVER_URL: "https://license.mdrsh.web.id",
        APP_ID: "mediaflow-pro",
        APP_VERSION: "1.0.0",
        DISTRIBUTION_MODE: "customer",
        DATABASE_VERSION: "1.0.0",
        VERIFIED_DOMAIN: window.location.hostname
      };

      localStorage.setItem('mfp_setup_config', JSON.stringify(finalConfig));
      
      showToast.success("Admin account created successfully!");
      setStep('appearance');
    } catch (err: any) {
      showToast.error("Failed to create admin: " + err.message);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleAppearanceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    localStorage.setItem('themeColor', configData.themeColor);
    const existingConfigStr = localStorage.getItem('landingPageConfig');
    const existingConfig = existingConfigStr
      ? normalizeLandingPageConfig(JSON.parse(existingConfigStr))
      : DEFAULT_LANDING_PAGE_CONFIG;
    const lpConfig = {
      ...existingConfig,
      template: configData.landingPageTemplate,
      menuLinks: existingConfig.menuLinks.length > 0 ? existingConfig.menuLinks : DEFAULT_LANDING_PAGE_CONFIG.menuLinks
    };
    localStorage.setItem('landingPageConfig', JSON.stringify(lpConfig));
    
    setStep('config');
  };

  const skipAdminSetup = () => {
    const finalConfig = {
      SUPABASE_URL: configData.supabaseUrl.trim(),
      SUPABASE_ANON_KEY: configData.supabaseAnonKey.trim(),
      LICENSE_SERVER_URL: "https://license.mdrsh.web.id",
      APP_ID: "mediaflow-pro",
      APP_VERSION: "1.0.0",
      DISTRIBUTION_MODE: "customer",
      DATABASE_VERSION: "1.0.0",
      VERIFIED_DOMAIN: window.location.hostname
    };

    localStorage.setItem('mfp_setup_config', JSON.stringify(finalConfig));
    
    if (configData.geminiApiKey) {
      showToast.info('Gemini key was not saved because the admin step was skipped. Set it up securely in Settings after signing in.');
    } else {
      showToast.success("Admin setup skipped. Proceeding to appearance settings.");
    }
    setStep('appearance');
  };

  const handleCopySql = () => {
    navigator.clipboard.writeText(masterSchemaSql);
    setSqlCopied(true);
    showToast.success("SQL copied to clipboard!");
    setTimeout(() => setSqlCopied(false), 2000);
  };

  const handleDownloadConfig = () => {
    const finalConfig = {
      SUPABASE_URL: configData.supabaseUrl.trim(),
      SUPABASE_ANON_KEY: configData.supabaseAnonKey.trim(),
      LICENSE_SERVER_URL: "https://license.mdrsh.web.id",
      APP_ID: "mediaflow-pro",
      APP_VERSION: "1.0.0",
      DISTRIBUTION_MODE: "customer",
      DATABASE_VERSION: "1.0.0",
      VERIFIED_DOMAIN: window.location.hostname
    };
    
    const blob = new Blob([JSON.stringify(finalConfig, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'runtime-config.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast.success("Config downloaded! Don't forget to upload it to /config/ folder.");
  };

  const generateTokenEncryptionKey = () => {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const value = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    setConfigData(previous => ({ ...previous, tokenEncryptionKey: value }));
  };

  const handleDownloadPrivateConfig = () => {
    if (!configData.supabaseServiceRoleKey || !/^[a-f0-9]{64}$/i.test(configData.tokenEncryptionKey)) {
      showToast.error('Complete the Service Role Key and generate a valid Encryption Key first.');
      return;
    }
    const escapePhp = (value: string) => value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    const php = `<?php
if (!defined('MFP_INTERNAL')) {
    http_response_code(403);
    exit;
}

return [
    'APP_ALLOWED_ORIGINS' => '',
    'SUPABASE_SERVICE_ROLE_KEY' => '${escapePhp(configData.supabaseServiceRoleKey.trim())}',
    'APP_BASE_URL' => '${escapePhp(window.location.origin)}',
    'TOKEN_ENCRYPTION_KEY' => '${escapePhp(configData.tokenEncryptionKey)}',
];
`;
    const blob = new Blob([php], { type: 'application/x-httpd-php' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'storage-config.php';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    setConfigData(previous => ({ ...previous, supabaseServiceRoleKey: '', tokenEncryptionKey: '' }));
    setShowServerSecrets(false);
    showToast.success('Private server configuration downloaded. Store it securely in /config.');
  };

  const finishAndReload = () => {
    window.location.reload();
  };

  const getStepNumber = () => {
    switch (step) {
      case 'welcome': return 1;
      case 'supabase_setup': return 2;
      case 'run_sql': return 3;
      case 'connect': return 4;
      case 'admin': return 5;
      case 'appearance': return 6;
      case 'config': return 7;
      default: return 1;
    }
  };

  const totalSteps = 7;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-3xl bg-white dark:bg-slate-800 rounded-3xl shadow-xl overflow-hidden border border-slate-200 dark:border-slate-700 animate-in fade-in slide-in-from-bottom-8 duration-500">
        
        {/* Header */}
        <div className="bg-indigo-600 p-8 text-white flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold mb-1">Mediaflow Pro Setup</h1>
            <p className="text-indigo-100 text-sm">Step {getStepNumber()} of {totalSteps}</p>
          </div>
          <div className="flex gap-2">
            {Array.from({ length: totalSteps }, (_, index) => index + 1).map(i => (
              <div key={i} className={`w-3 h-3 rounded-full ${getStepNumber() >= i ? 'bg-white' : 'bg-indigo-400'}`} />
            ))}
          </div>
        </div>

        {/* Content Area */}
        <div className="p-8">
          
          {step === 'welcome' && (
            <div className="text-center py-8">
              <div className="w-20 h-20 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded-full flex items-center justify-center mx-auto mb-6">
                <Play size={40} className="ml-1" />
              </div>
              <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-4">Welcome to Mediaflow Pro!</h2>
              <p className="text-slate-500 dark:text-slate-400 max-w-lg mx-auto mb-8">
                It looks like this is your first time running the application. Let's get your self-hosted instance connected and configured in just a few simple steps.
              </p>
              <button type="button"
                onClick={() => setStep('supabase_setup')}
                className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-8 py-3 rounded-xl font-semibold transition-colors"
              >
                Start Setup <ChevronRight size={18} />
              </button>
            </div>
          )}

          {step === 'supabase_setup' && (
            <div className="space-y-6 animate-in slide-in-from-right-8">
              <div className="mb-6">
                <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Database size={24} className="text-indigo-500" />
                  Supabase Project Setup
                </h2>
                <p className="text-slate-500 dark:text-slate-400 text-sm mt-1">Create a new database for your application.</p>
              </div>

              <div className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-6">
                <ol className="list-decimal pl-5 space-y-4 text-slate-700 dark:text-slate-300">
                  <li>Go to <a href="https://supabase.com" target="_blank" rel="noreferrer" className="text-indigo-600 font-medium">supabase.com</a> and sign in or create an account.</li>
                  <li>Click <strong>"New Project"</strong> and select your organization.</li>
                  <li>Enter a project name (e.g., <em>Mediaflow Pro</em>), create a strong database password, and select a region closest to you.</li>
                  <li>Wait a few minutes for the database to be provisioned.</li>
                </ol>
              </div>

              <div className="pt-4 flex justify-between">
                <button type="button" onClick={() => setStep('welcome')} className="px-6 py-3 text-slate-600 hover:bg-slate-100 rounded-xl font-medium">Back</button>
                <button type="button" onClick={() => setStep('run_sql')} className="bg-indigo-600 hover:bg-indigo-700 text-white px-8 py-3 rounded-xl font-semibold flex items-center gap-2">
                  I've created the project <ChevronRight size={18} />
                </button>
              </div>
            </div>
          )}

          {step === 'run_sql' && (
            <div className="space-y-6 animate-in slide-in-from-right-8">
              <div className="mb-6">
                <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Server size={24} className="text-indigo-500" />
                  Run SQL Schema
                </h2>
                <p className="text-slate-500 dark:text-slate-400 text-sm mt-1">Initialize your database tables and security policies.</p>
              </div>

              <div className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-6">
                <h4 className="font-bold text-slate-900 dark:text-white mb-4">Step 1: Copy this SQL Code</h4>
                <div className="relative mb-6">
                  <div className="h-48 overflow-y-auto bg-slate-800 text-slate-300 p-4 rounded-lg font-mono text-xs border border-slate-700">
                    <pre>{masterSchemaSql}</pre>
                  </div>
                  <button type="button" 
                    onClick={handleCopySql}
                    className="absolute top-4 right-4 bg-white/10 hover:bg-white/20 text-white px-3 py-1.5 rounded-lg backdrop-blur-sm transition-colors flex items-center gap-2 text-sm font-medium border border-white/10"
                  >
                    {sqlCopied ? <CheckCircle size={16} className="text-green-400" /> : <Copy size={16} />}
                    {sqlCopied ? "Copied!" : "Copy Full SQL"}
                  </button>
                </div>

                <h4 className="font-bold text-slate-900 dark:text-white mb-2">Step 2: Run in Supabase SQL Editor</h4>
                <ol className="list-decimal pl-5 space-y-1 text-sm text-slate-600 dark:text-slate-300">
                  <li>In your Supabase project dashboard, click <strong>"SQL Editor"</strong> on the left sidebar.</li>
                  <li>Click <strong>"New Query"</strong> and paste the copied SQL code.</li>
                  <li>Click <strong>"Run"</strong> at the bottom right. Wait for "Success. No rows returned."</li>
                </ol>
              </div>

              <div className="pt-4 flex justify-between">
                <button type="button" onClick={() => setStep('supabase_setup')} className="px-6 py-3 text-slate-600 hover:bg-slate-100 rounded-xl font-medium">Back</button>
                <button type="button" onClick={() => setStep('connect')} className="bg-indigo-600 hover:bg-indigo-700 text-white px-8 py-3 rounded-xl font-semibold flex items-center gap-2">
                  SQL Executed <ChevronRight size={18} />
                </button>
              </div>
            </div>
          )}

          {step === 'connect' && (
            <form onSubmit={handleConnectSubmit} className="space-y-6 animate-in slide-in-from-right-8">
              <div className="mb-6">
                <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Key size={24} className="text-indigo-500" />
                  Connect Database
                </h2>
                <p className="text-slate-500 dark:text-slate-400 text-sm mt-1">Provide your Supabase URL and Anon Key to connect.</p>
              </div>

              <div className="bg-indigo-50 dark:bg-indigo-900/20 text-indigo-800 dark:text-indigo-300 p-4 rounded-xl text-sm mb-6 flex gap-3">
                <AlertCircle className="shrink-0 mt-0.5" size={18} />
                <p>You can find these in your Supabase dashboard under <strong>Project Settings &rarr; API</strong>.</p>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Workspace Name</label>
                <input
                  type="text"
                  required
                  value={configData.workspaceName}
                  onChange={e => setConfigData(p => ({ ...p, workspaceName: e.target.value }))}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="My Company"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Project URL</label>
                <input
                  type="url"
                  required
                  value={configData.supabaseUrl}
                  onChange={e => setConfigData(p => ({ ...p, supabaseUrl: e.target.value }))}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono text-sm"
                  placeholder="https://xxxx.supabase.co"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Project API Key (anon / public)</label>
                <input
                  type="text"
                  required
                  value={configData.supabaseAnonKey}
                  onChange={e => setConfigData(p => ({ ...p, supabaseAnonKey: e.target.value }))}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono text-sm"
                  placeholder="eyJhbG..."
                />
              </div>

              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-800/50 dark:bg-amber-900/20">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-amber-900 dark:text-amber-200">Private server foundation</h3>
                    <p className="mt-1 text-xs leading-5 text-amber-800/80 dark:text-amber-300/80">These values are used only to generate <code>storage-config.php</code>. They are never stored in localStorage or runtime-config.json.</p>
                  </div>
                  <button type="button" onClick={() => setShowServerSecrets(value => !value)} className="rounded-lg p-2 text-amber-700 hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-amber-900/30" aria-label={showServerSecrets ? 'Hide server secrets' : 'Show server secrets'}>{showServerSecrets ? <EyeOff size={17}/> : <Eye size={17}/>}</button>
                </div>

                <label className="mt-4 block text-sm font-medium text-amber-900 dark:text-amber-200">Supabase Service Role Key
                  <input type={showServerSecrets ? 'text' : 'password'} required autoComplete="new-password" value={configData.supabaseServiceRoleKey} onChange={event => setConfigData(previous => ({ ...previous, supabaseServiceRoleKey: event.target.value }))} className="mt-1 w-full rounded-xl border border-amber-200 bg-white px-4 py-3 font-mono text-sm text-slate-900 outline-none focus:ring-2 focus:ring-amber-500 dark:border-amber-800 dark:bg-slate-900 dark:text-white" placeholder="sb_secret_... or service_role JWT"/>
                </label>

                <label className="mt-4 block text-sm font-medium text-amber-900 dark:text-amber-200">Token Encryption Key
                  <div className="mt-1 flex gap-2">
                    <input type={showServerSecrets ? 'text' : 'password'} required autoComplete="new-password" value={configData.tokenEncryptionKey} onChange={event => setConfigData(previous => ({ ...previous, tokenEncryptionKey: event.target.value.replace(/[^a-f0-9]/gi, '').slice(0, 64) }))} className="w-full min-w-0 rounded-xl border border-amber-200 bg-white px-4 py-3 font-mono text-sm text-slate-900 outline-none focus:ring-2 focus:ring-amber-500 dark:border-amber-800 dark:bg-slate-900 dark:text-white" placeholder="64 hexadecimal characters"/>
                    <button type="button" onClick={generateTokenEncryptionKey} className="rounded-xl bg-amber-600 px-4 text-sm font-bold text-white hover:bg-amber-700">Generate</button>
                  </div>
                  <span className="mt-1 block text-[11px] font-normal text-amber-800/70 dark:text-amber-300/70">Back up this key. Replacing it later makes existing encrypted credentials unreadable.</span>
                </label>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Gemini API Key <span className="text-slate-400 font-normal">(Optional for AI Assistant)</span></label>
                <input
                  type="text"
                  value={configData.geminiApiKey}
                  onChange={e => setConfigData(p => ({ ...p, geminiApiKey: e.target.value }))}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono text-sm"
                  placeholder="AIzaSy..."
                />
              </div>

              <div className="pt-4 flex justify-between">
                <button type="button" onClick={() => setStep('run_sql')} className="px-6 py-3 text-slate-600 hover:bg-slate-100 rounded-xl font-medium" disabled={isProcessing}>Back</button>
                <button type="submit" disabled={isProcessing} className="bg-indigo-600 hover:bg-indigo-700 text-white px-8 py-3 rounded-xl font-semibold flex items-center gap-2 disabled:opacity-70">
                  {isProcessing ? <RefreshCw className="animate-spin" size={18} /> : "Connect & Validate"}
                </button>
              </div>
            </form>
          )}

          {step === 'admin' && (
            <form onSubmit={handleAdminSubmit} className="space-y-6 animate-in slide-in-from-right-8">
              <div className="mb-6">
                <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <User size={24} className="text-indigo-500" />
                  Create Admin Account
                </h2>
                <p className="text-slate-500 dark:text-slate-400 text-sm mt-1">Setup the master administrator for this instance.</p>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={adminData.name}
                  onChange={e => setAdminData(p => ({ ...p, name: e.target.value }))}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="Admin Name"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  value={adminData.email}
                  onChange={e => setAdminData(p => ({ ...p, email: e.target.value }))}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="admin@example.com"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Password</label>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={6}
                    value={adminData.password}
                    onChange={e => setAdminData(p => ({ ...p, password: e.target.value }))}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-4 py-3 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="Minimum 6 characters"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <div className="pt-4 flex flex-col sm:flex-row gap-4 justify-between items-center">
                <button type="button" onClick={() => setStep('connect')} className="px-6 py-3 text-slate-600 hover:bg-slate-100 rounded-xl font-medium w-full sm:w-auto" disabled={isProcessing}>Back</button>
                <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
                  <button type="button" onClick={skipAdminSetup} disabled={isProcessing} className="px-6 py-3 text-indigo-600 bg-indigo-50 hover:bg-indigo-100 rounded-xl font-semibold flex items-center justify-center gap-2 disabled:opacity-70">
                    Skip (I have an account)
                  </button>
                  <button type="submit" disabled={isProcessing} className="bg-indigo-600 hover:bg-indigo-700 text-white px-8 py-3 rounded-xl font-semibold flex items-center justify-center gap-2 disabled:opacity-70">
                    {isProcessing ? <RefreshCw className="animate-spin" size={18} /> : "Create Account"}
                  </button>
                </div>
              </div>
            </form>
          )}

          {step === 'appearance' && (
            <form onSubmit={handleAppearanceSubmit} className="p-8 space-y-6 animate-in slide-in-from-right-8">
              <div className="border-b border-slate-100 dark:border-slate-800 pb-6 mb-6">
                <h2 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-3">
                  <Palette size={24} className="text-indigo-500" />
                  Appearance & Landing Page
                </h2>
                <p className="text-slate-500 dark:text-slate-400 text-sm mt-1">Set your brand's primary color and choose a landing page layout.</p>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Accent Color</label>
                <div className="flex gap-3 mb-3">
                  {['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#8b5cf6'].map(color => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setConfigData(p => ({ ...p, themeColor: color }))}
                      className={`w-8 h-8 rounded-full shadow-sm border-2 transition-transform hover:scale-110 ${configData.themeColor === color ? 'border-indigo-600 scale-110' : 'border-transparent'}`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
                <div className="flex items-center gap-3">
                  <label className="relative w-10 h-10 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 cursor-pointer overflow-hidden">
                    <div className="absolute inset-0" style={{ backgroundColor: configData.themeColor }}></div>
                    <input 
                      type="color" 
                      value={configData.themeColor} 
                      onChange={(e) => setConfigData(p => ({ ...p, themeColor: e.target.value }))}
                      className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                    />
                  </label>
                  <span className="text-sm font-mono text-slate-500">{configData.themeColor}</span>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Landing Page Layout</label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {['default', 'split', 'minimalist'].map(tpl => (
                    <button
                      key={tpl}
                      type="button"
                      onClick={() => setConfigData(p => ({ ...p, landingPageTemplate: tpl as any }))}
                      className={`p-4 rounded-xl border-2 transition-all text-left ${
                        configData.landingPageTemplate === tpl 
                          ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-900/20' 
                          : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                      }`}
                    >
                      <span className="text-sm font-bold capitalize text-slate-900 dark:text-white block mb-2">{tpl}</span>
                      <div className="w-full h-20 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-hidden flex items-center justify-center text-[10px] text-slate-400 font-medium">
                        Preview
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-4 flex gap-4 justify-between">
                <button type="button" onClick={() => setStep('admin')} className="px-6 py-3 text-slate-600 hover:bg-slate-100 rounded-xl font-medium w-full sm:w-auto">Back</button>
                <button type="submit" className="bg-indigo-600 hover:bg-indigo-700 text-white px-8 py-3 rounded-xl font-semibold flex items-center justify-center gap-2">
                  Continue <ChevronRight size={18} />
                </button>
              </div>
            </form>
          )}

          {step === 'config' && (
            <div className="text-center py-8 animate-in slide-in-from-right-8">
              <div className="w-20 h-20 bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 rounded-full flex items-center justify-center mx-auto mb-6">
                <CheckCircle size={40} className="stroke-[2.5px]" />
              </div>
              <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-2">Setup Complete!</h2>
              <p className="text-slate-500 dark:text-slate-400 max-w-lg mx-auto mb-8">
                Your database is connected and your admin account is ready.
              </p>

              <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700/50 rounded-xl p-6 mb-8 text-left max-w-md mx-auto">
                <h4 className="font-bold text-amber-900 dark:text-amber-300 mb-3 flex items-center gap-2">
                  <FileJson size={18} /> Final Step: Save Configuration
                </h4>
                <p className="text-sm text-amber-800 dark:text-amber-200/80 mb-4">
                  To permanently save these settings so that other users can access the app, you MUST download this config file and upload it to your server as <code>/config/runtime-config.json</code>
                </p>
                <button type="button" 
                  onClick={handleDownloadConfig}
                  className="flex items-center justify-center w-full gap-2 py-3 px-4 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-sm font-bold shadow-sm transition-colors"
                >
                  <Download size={18} /> Download runtime-config.json
                </button>
                <button type="button"
                  onClick={handleDownloadPrivateConfig}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-amber-300 bg-white px-4 py-3 text-sm font-bold text-amber-800 transition-colors hover:bg-amber-100 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-300 dark:hover:bg-amber-900/20"
                >
                  <Shield size={18} /> Download private storage-config.php
                </button>
                <p className="mt-3 text-[11px] leading-5 text-amber-800/80 dark:text-amber-200/70">Upload both files to <code>/config</code>. Keep <code>storage-config.php</code> private and never commit or distribute it in an archive.</p>
              </div>

              <button type="button"
                onClick={finishAndReload}
                className="inline-flex items-center justify-center w-full max-w-md gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-8 py-4 rounded-xl font-bold transition-colors shadow-lg shadow-indigo-600/20"
              >
                Login to Dashboard <LogIn size={20} />
              </button>
            </div>
          )}

        </div>
      </div>
    </div>
  );
}
