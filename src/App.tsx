import { useDemoStore } from './store/demoStore';
import React, { useEffect } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, HashRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { queryClient, attachLegacyEventQueryBridge } from './lib/queryClient';
import { LicenseProvider } from './contexts/LicenseContext';
import LicenseGuard from './components/LicenseGuard';
import { lazyWithRetry, isChunkLoadError, triggerChunkReloadOnce } from './lib/lazyWithRetry';
const AppLayout = lazyWithRetry(() => import('./components/layout/AppLayout').then(module => ({ default: module.AppLayout })));
const LandingPage = lazyWithRetry(() => import('./pages/LandingPage').then(module => ({ default: module.LandingPage })));
const DashboardPage = lazyWithRetry(() => import('./pages/DashboardPage').then(module => ({ default: module.DashboardPage })));
const ProjectListPage = lazyWithRetry(() => import('./pages/ProjectListPage').then(module => ({ default: module.ProjectListPage })));
const ProjectPage = lazyWithRetry(() => import('./pages/ProjectPage').then(module => ({ default: module.ProjectPage })));
const PublicProjectPage = lazyWithRetry(() => import('./pages/PublicProjectPage').then(module => ({ default: module.PublicProjectPage })));
const MyTasksPage = lazyWithRetry(() => import('./pages/MyTasksPage').then(module => ({ default: module.MyTasksPage })));
const InboxPage = lazyWithRetry(() => import('./pages/InboxPage').then(module => ({ default: module.InboxPage })));
const AuthPage = lazyWithRetry(() => import('./pages/AuthPage').then(module => ({ default: module.AuthPage })));
const UpdatePasswordPage = lazyWithRetry(() => import('./pages/UpdatePasswordPage').then(module => ({ default: module.UpdatePasswordPage })));
const HelpCenterPage = lazyWithRetry(() => import('./pages/HelpCenterPage').then(module => ({ default: module.HelpCenterPage })));
const ReportsPage = lazyWithRetry(() => import('./pages/ReportsPage').then(module => ({ default: module.ReportsPage })));
const SocialMonitoringPage = lazyWithRetry(() => import('./pages/SocialMonitoringPage').then(module => ({ default: module.SocialMonitoringPage })));
const MediaProgramsPage = lazyWithRetry(() => import('./pages/MediaProgramsPage').then(module => ({ default: module.MediaProgramsPage })));
const GoalsPage = lazyWithRetry(() => import('./pages/GoalsPage').then(module => ({ default: module.GoalsPage })));
const TeamCapacityPage = lazyWithRetry(() => import('./pages/TeamCapacityPage').then(module => ({ default: module.TeamCapacityPage })));
const AutomationsPage = lazyWithRetry(() => import('./pages/AutomationsPage').then(module => ({ default: module.AutomationsPage })));
const CreativeRequestsPage = lazyWithRetry(() => import('./pages/CreativeRequestsPage').then(module => ({ default: module.CreativeRequestsPage })));
const TemplatesPage = lazyWithRetry(() => import('./pages/TemplatesPage').then(module => ({ default: module.TemplatesPage })));
const WorkspaceAdminPage = lazyWithRetry(() => import('./pages/WorkspaceAdminPage').then(module => ({ default: module.WorkspaceAdminPage })));
const BrainstormingPage = lazyWithRetry(() => import('./pages/BrainstormingPage').then(module => ({ default: module.BrainstormingPage })));
const BrainstormingBoardPage = lazyWithRetry(() => import('./pages/BrainstormingBoardPage').then(module => ({ default: module.BrainstormingBoardPage })));
const SettingsPage = lazyWithRetry(() => import('./pages/SettingsPage').then(module => ({ default: module.SettingsPage })));
const ChatPage = lazyWithRetry(() => import('./pages/ChatPage').then(module => ({ default: module.ChatPage })));
const InviteAcceptPage = lazyWithRetry(() => import('./pages/InviteAcceptPage').then(module => ({ default: module.InviteAcceptPage })));
const AccessDeniedPage = lazyWithRetry(() => import('./pages/AccessDeniedPage').then(module => ({ default: module.AccessDeniedPage })));
const AiAssistantPage = lazyWithRetry(() => import('./pages/AiAssistantPage').then(module => ({ default: module.AiAssistantPage })));
const UpgradeCenterPage = lazyWithRetry(() => import('./pages/UpgradeCenterPage').then(module => ({ default: module.UpgradeCenterPage })));
const ActivateLicensePage = lazyWithRetry(() => import('./pages/ActivateLicensePage').then(module => ({ default: module.ActivateLicensePage })));
const LicenseLockedPage = lazyWithRetry(() => import('./pages/LicenseLockedPage').then(module => ({ default: module.LicenseLockedPage })));
const SupportCenterPage = lazyWithRetry(() => import('./pages/SupportCenterPage').then(module => ({ default: module.SupportCenterPage })));
const TermsOfServicePage = lazyWithRetry(() => import('./pages/TermsOfServicePage').then(module => ({ default: module.TermsOfServicePage })));
const PrivacyPolicyPage = lazyWithRetry(() => import('./pages/PrivacyPolicyPage').then(module => ({ default: module.PrivacyPolicyPage })));
const DesktopWidgetPage = lazyWithRetry(() => import('./pages/DesktopWidgetPage').then(module => ({ default: module.DesktopWidgetPage })));
import { useAuthStore } from './store/authStore';
import { useAppStore } from './store/appStore';
import { applyCompactMode, applyThemeMode, getStoredCompactMode, getStoredThemeMode } from './lib/theme';
import { settingsService } from './services/settingsService';
import { useWorkspaceSEO } from './hooks/useWorkspaceSEO';
import { isSupabaseConfigured } from './lib/supabase';
import {
  canViewAllWorkspaceData,
  canViewWorkspaceAdmin,
  canViewTeamCapacity,
  canViewReports,
  canViewMediaPrograms,
  canViewGoals,
  canViewAutomations,
  canViewTemplates,
} from './lib/permissions';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  AppShellSkeleton,
  AuthPreloadSkeleton,
  BoardCanvasSkeleton,
  InboxSkeleton,
  ReportsSkeleton,
} from './components/layout/LoadingSkeleton';
import {
  AiAssistantSkeleton,
  AuthCardSkeleton,
  AutomationsSkeleton,
  BrainstormingListSkeleton,
  CampaignsRouteSkeleton,
  ChatPageSkeleton,
  CreativeRequestsSkeleton,
  DashboardRouteSkeleton,
  DesktopWidgetSkeleton,
  GoalsSkeleton,
  HelpCenterSkeleton,
  InviteAcceptSkeleton,
  LandingPageSkeleton,
  LegalDocumentSkeleton,
  MediaProgramsSkeleton,
  MyTasksPageSkeleton,
  ProjectDetailSkeleton,
  PublicProjectSkeleton,
  SettingsSkeleton,
  SocialMonitoringPageSkeleton,
  SupportCenterSkeleton,
  TeamCapacitySkeleton,
  TemplatesSkeleton,
  UpgradeCenterSkeleton,
  WorkspaceAdminSkeleton,
} from './components/layout/PageSkeletons';

const withSkeleton = (node: React.ReactNode, fallback: React.ReactNode) => (
  <React.Suspense fallback={fallback}>{node}</React.Suspense>
);
import { errorLogService } from './services/errorLogService';
import { systemLogService } from './services/systemLogService';
import { RequirePlan } from './components/layout/RequirePlan';

// ─── Theme, Density & Accent Injector ────────────────────────────
function ThemeInjector() {
  const themeColor = useAppStore(state => state.themeColor);
  const setThemeColor = useAppStore(state => state.setThemeColor);
  const themeMode = useAppStore(state => state.themeMode);
  const setThemeMode = useAppStore(state => state.setThemeMode);
  const compactMode = useAppStore(state => state.compactMode);
  const setCompactMode = useAppStore(state => state.setCompactMode);
  const { workspace, initialized } = useAuthStore();

  // Apply theme mode & listen for live OS color-scheme changes + cross-tab storage sync
  useEffect(() => {
    applyThemeMode(themeMode, false);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleMediaChange = () => {
      if (getStoredThemeMode() === 'system' || themeMode === 'system') {
        applyThemeMode('system', false);
      }
    };
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'theme') {
        const next = getStoredThemeMode();
        setThemeMode(next);
      } else if (e.key === 'compact_mode') {
        setCompactMode(getStoredCompactMode());
      } else if (e.key === 'themeColor' && e.newValue && /^#[0-9A-Fa-f]{6}$/.test(e.newValue)) {
        setThemeColor(e.newValue);
      }
    };
    mq.addEventListener('change', handleMediaChange);
    window.addEventListener('storage', handleStorage);
    return () => {
      mq.removeEventListener('change', handleMediaChange);
      window.removeEventListener('storage', handleStorage);
    };
  }, [themeMode, setThemeMode, setCompactMode, setThemeColor]);

  // Apply compact density class across the entire document
  useEffect(() => {
    applyCompactMode(compactMode, false);
  }, [compactMode]);

  // Hydrate saved user appearance preferences from Supabase once workspace is active
  useEffect(() => {
    if (!initialized || !isSupabaseConfigured || !workspace?.id) return;
    let cancelled = false;
    settingsService.getUserPreferences(workspace.id).then((prefs) => {
      if (cancelled || !prefs) return;
      if (prefs.theme === 'light' || prefs.theme === 'dark' || prefs.theme === 'system') {
        setThemeMode(prefs.theme);
      }
      if (typeof prefs.compact_mode === 'boolean') {
        setCompactMode(prefs.compact_mode);
      }
      if (typeof prefs.theme_color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(prefs.theme_color)) {
        setThemeColor(prefs.theme_color);
      }
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [initialized, workspace?.id, setThemeMode, setCompactMode, setThemeColor]);

  // Validate HEX color format to prevent XSS injections
  if (!themeColor || !/^#[0-9A-F]{6}$/i.test(themeColor)) return null;

  const isDefaultViolet = themeColor.toLowerCase() === '#7c6af2';

  return (
    <style dangerouslySetInnerHTML={{__html: `
      :root {
        --color-indigo-50: color-mix(in srgb, ${themeColor} 10%, white);
        --color-indigo-100: color-mix(in srgb, ${themeColor} 20%, white);
        --color-indigo-200: color-mix(in srgb, ${themeColor} 30%, white);
        --color-indigo-300: color-mix(in srgb, ${themeColor} 40%, white);
        --color-indigo-400: color-mix(in srgb, ${themeColor} 60%, white);
        --color-indigo-500: color-mix(in srgb, ${themeColor} 85%, black 15%);
        --color-indigo-600: ${themeColor};
        --color-indigo-700: color-mix(in srgb, ${themeColor} 70%, black 30%);
        --color-indigo-800: color-mix(in srgb, ${themeColor} 50%, black 50%);
        --color-indigo-900: color-mix(in srgb, ${themeColor} 30%, black 70%);
        --color-indigo-950: color-mix(in srgb, ${themeColor} 20%, black 80%);
        --color-primary: ${themeColor};
        --color-primary-focus: color-mix(in srgb, ${themeColor} 82%, black 18%);
        --color-status-progress: ${themeColor};
        --accent-violet: ${themeColor};
      }
      ${isDefaultViolet ? '' : `
      [class~="text-[#7C6AF2]"]:not(.theme-preview-swatch),
      .dark [class~="dark:text-[#7C6AF2]"]:not(.theme-preview-swatch) {
        color: ${themeColor} !important;
      }
      [class~="bg-[#7C6AF2]"]:not(.theme-preview-swatch),
      .dark [class~="dark:bg-[#7C6AF2]"]:not(.theme-preview-swatch) {
        background-color: ${themeColor} !important;
      }
      [class~="border-[#7C6AF2]"]:not(.theme-preview-swatch),
      .dark [class~="dark:border-[#7C6AF2]"]:not(.theme-preview-swatch) {
        border-color: ${themeColor} !important;
      }
      [class~="bg-[#F4F1FE]"]:not(.theme-preview-swatch) {
        background-color: color-mix(in srgb, ${themeColor} 12%, white) !important;
      }
      .dark [class~="bg-[#F4F1FE]"]:not(.theme-preview-swatch) {
        background-color: color-mix(in srgb, ${themeColor} 18%, #0F172A) !important;
      }
      [class~="hover:text-[#7C6AF2]"]:hover {
        color: ${themeColor} !important;
      }
      [class~="hover:border-[#7C6AF2]"]:hover {
        border-color: ${themeColor} !important;
      }
      [class~="focus:border-[#7C6AF2]"]:focus {
        border-color: ${themeColor} !important;
      }
      `}
    `}} />
  );
}

function SystemAuditTracker() {
  const location = useLocation();
  const { workspace, profile, initialized, loading } = useAuthStore();
  const { currentWorkspace } = useDemoStore();
  const activeWorkspace = (isSupabaseConfigured ? workspace : currentWorkspace);
  const lastPathRef = React.useRef<string>('');
  const bootLoggedRef = React.useRef(false);

  useEffect(() => {
    if (!initialized || loading || !activeWorkspace?.id || !profile?.id) return;

    const currentPath = `${location.pathname}${location.search}`;
    if (lastPathRef.current === currentPath) return;
    lastPathRef.current = currentPath;

    void systemLogService.recordPageView(activeWorkspace.id, profile.id, location.pathname, document.title);
  }, [activeWorkspace?.id, initialized, loading, location.pathname, location.search, profile?.id]);

  useEffect(() => {
    if (!initialized || loading || bootLoggedRef.current || !activeWorkspace?.id || !profile?.id) return;

    bootLoggedRef.current = true;
    void systemLogService.recordEvent({
      workspaceId: activeWorkspace.id,
      actorId: profile.id,
      action: 'app_loaded',
      entityType: 'system',
      metadata: {
        note: 'Application shell loaded successfully.',
        path: `${location.pathname}${location.search}`,
        page_title: document.title,
      },
    });
  }, [activeWorkspace?.id, initialized, loading, location.pathname, location.search, profile?.id]);

  return null;
}

// ─── Auth Guards ─────────────────────────────────────────────────

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { session, loading, initialized } = useAuthStore();
  const location = useLocation();

  if (!initialized || loading) {
    return <AppShellSkeleton label="Loading workspace..." />;
  }

  // Allow access in demo mode if Supabase is not configured
  if (!isSupabaseConfigured) {
    return <>{children}</>;
  }

  if (!session) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <>{children}</>;
}

function PublicAuthRoute({ children }: { children: React.ReactNode }) {
  const { session, loading, initialized } = useAuthStore();

  if (!initialized || loading) {
    return <AuthPreloadSkeleton />;
  }

  if (isSupabaseConfigured && session) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}

/**
 * Route guard that checks workspace role permission.
 * Shows AccessDeniedPage if the user's role doesn't satisfy the check.
 */
function RoleProtectedRoute({
  children,
  permissionCheck,
}: {
  children: React.ReactNode;
  permissionCheck: (role: string | null) => boolean;
}) {
  const { workspaceRole, profile } = useAuthStore();

  // In demo mode (no Supabase), allow all routes
  if (!isSupabaseConfigured) {
    return <>{children}</>;
  }

  // Super admins bypass workspace role checks
  if (profile?.is_super_admin) {
    return <>{children}</>;
  }

  if (!permissionCheck(workspaceRole)) {
    return <Navigate to="/access-denied" replace />;
  }

  return <>{children}</>;
}

function SuperAdminProtectedRoute({ children }: { children: React.ReactNode }) {
  const { profile } = useAuthStore();

  if (!isSupabaseConfigured) {
    return <>{children}</>;
  }

  if (!profile?.is_super_admin) {
    return <Navigate to="/access-denied" replace />;
  }

  return <>{children}</>;
}

function FeatureGuard({ featureId, children }: { featureId: string; children: React.ReactNode }) {
  const { profile, workspaceRole, workspace: authWorkspace } = useAuthStore();
  const { currentWorkspace } = useDemoStore();
  const activeWorkspace = (isSupabaseConfigured ? authWorkspace : currentWorkspace);

  if (!isSupabaseConfigured) return <>{children}</>;
  if (profile?.is_super_admin) return <>{children}</>;
  if (!activeWorkspace) return <>{children}</>;

  const flag = activeWorkspace.feature_flags?.[featureId] || 'all';
  
  if (flag === 'hidden') {
    return <Navigate to="/dashboard" replace />;
  }
  
  if (flag === 'owner_only' && workspaceRole !== 'owner' && workspaceRole !== 'admin') {
    return <Navigate to="/access-denied" replace />;
  }

  return <>{children}</>;
}

// ─── App ─────────────────────────────────────────────────────────

export default function App() {
  const { initialize, workspace: authWorkspace } = useAuthStore();
  const { currentWorkspace } = useDemoStore();
  
  const activeWorkspace = (isSupabaseConfigured ? authWorkspace : currentWorkspace);
  useWorkspaceSEO(activeWorkspace);

  useEffect(() => {
    initialize();

    const handleError = (event: ErrorEvent) => {
      if (isChunkLoadError(event.error || event.message)) {
        if (triggerChunkReloadOnce()) {
          event.preventDefault();
          return;
        }
      }
      errorLogService.logError(
        event.error?.message || event.message || 'Unknown global error',
        event.error?.stack || '',
        undefined, undefined, { source: 'window.onerror' }
      );
    };

    const handleRejection = (event: PromiseRejectionEvent) => {
      if (isChunkLoadError(event.reason)) {
        if (triggerChunkReloadOnce()) {
          event.preventDefault();
          return;
        }
      }
      let errorMessage = 'Unhandled Promise Rejection';
      let stack = '';
      if (event.reason instanceof Error) {
        errorMessage = event.reason.message;
        stack = event.reason.stack || '';
      } else if (typeof event.reason === 'string') {
        errorMessage = event.reason;
      }
      
      errorLogService.logError(errorMessage, stack, undefined, undefined, { source: 'unhandledrejection', reason: event.reason });
    };

    window.addEventListener('error', handleError);
    window.addEventListener('unhandledrejection', handleRejection);

    attachLegacyEventQueryBridge();
    return () => {
      window.removeEventListener('error', handleError);
      window.removeEventListener('unhandledrejection', handleRejection);
    };
  }, [initialize]);

  const Router =
    window.location.protocol === 'mediaflow:' || window.location.protocol === 'file:'
      ? HashRouter
      : BrowserRouter;

  return (
    <QueryClientProvider client={queryClient}>
    <Router>
      <ErrorBoundary>
        <ThemeInjector />
        <SystemAuditTracker />
        <React.Suspense fallback={<AppShellSkeleton label="Loading view..." />}>
          <Routes>
        <Route path="/" element={withSkeleton(<LandingPage />, <LandingPageSkeleton />)} />
        <Route path="/login" element={
          <PublicAuthRoute>
            {withSkeleton(<AuthPage />, <AuthPreloadSkeleton />)}
          </PublicAuthRoute>
        } />
        <Route path="/update-password" element={withSkeleton(<UpdatePasswordPage />, <AuthCardSkeleton />)} />
        <Route path="/invite/:token" element={withSkeleton(<InviteAcceptPage />, <InviteAcceptSkeleton />)} />
        <Route path="/activate-license" element={withSkeleton(<ActivateLicensePage />, <AuthCardSkeleton />)} />
        <Route path="/license-locked" element={withSkeleton(<LicenseLockedPage />, <AuthCardSkeleton />)} />
        <Route path="/access-denied" element={withSkeleton(<AccessDeniedPage />, <AuthCardSkeleton />)} />
        <Route path="/term-of-service" element={withSkeleton(<TermsOfServicePage />, <LegalDocumentSkeleton />)} />
        <Route path="/term-service" element={<Navigate to="/term-of-service" replace />} />
        <Route path="/terms" element={<Navigate to="/term-of-service" replace />} />
        <Route path="/privacy-policy" element={withSkeleton(<PrivacyPolicyPage />, <LegalDocumentSkeleton />)} />
        <Route path="/privacy" element={<Navigate to="/privacy-policy" replace />} />
        <Route path="/support" element={<Navigate to="/help" replace />} />
        <Route path="/upgrade" element={<Navigate to="/admin/upgrade-center" replace />} />
        <Route path="/widget" element={withSkeleton(<DesktopWidgetPage />, <DesktopWidgetSkeleton />)} />
        
        {/* ── Public Share Routes ── */}
        <Route path="/share/c/:permalink" element={withSkeleton(<PublicProjectPage />, <PublicProjectSkeleton />)} />
        <Route path="/share/p/:projectId" element={withSkeleton(<PublicProjectPage />, <PublicProjectSkeleton />)} />
        <Route path="/share/b/:id" element={withSkeleton(<BrainstormingBoardPage isPublicRoute />, <BoardCanvasSkeleton />)} />
        
        <Route element={
          <ProtectedRoute>
            <LicenseProvider>
              <LicenseGuard>
                <React.Suspense fallback={<AppShellSkeleton />}>
                  <AppLayout />
                </React.Suspense>
              </LicenseGuard>
            </LicenseProvider>
          </ProtectedRoute>
        }>
          {/* ── Always visible (scoped by RLS) ── */}
          <Route path="/dashboard" element={withSkeleton(<DashboardPage />, <DashboardRouteSkeleton />)} />
          <Route path="/my-tasks" element={withSkeleton(<MyTasksPage />, <MyTasksPageSkeleton />)} />
          <Route path="/inbox" element={withSkeleton(<InboxPage />, <InboxSkeleton />)} />
          <Route path="/chat" element={withSkeleton(<ChatPage />, <ChatPageSkeleton />)} />
          <Route path="/projects" element={<FeatureGuard featureId="projects">{withSkeleton(<ProjectListPage />, <CampaignsRouteSkeleton />)}</FeatureGuard>} />
          <Route path="/projects/:projectId" element={<FeatureGuard featureId="projects">{withSkeleton(<ProjectPage />, <ProjectDetailSkeleton />)}</FeatureGuard>} />
          <Route path="/ai" element={<RequirePlan plan="Pro">{withSkeleton(<AiAssistantPage />, <AiAssistantSkeleton />)}</RequirePlan>} />
          <Route path="/settings" element={withSkeleton(<SettingsPage />, <SettingsSkeleton />)} />
          <Route path="/help" element={withSkeleton(<HelpCenterPage />, <HelpCenterSkeleton />)} />

          {/* ── Forms: visible to all workspace members ── */}
          <Route path="/forms" element={<FeatureGuard featureId="forms"><RequirePlan plan="Enterprise">{withSkeleton(<CreativeRequestsPage />, <CreativeRequestsSkeleton />)}</RequirePlan></FeatureGuard>} />
          <Route path="/brainstorming" element={<FeatureGuard featureId="brainstorming"><RequirePlan plan="Pro">{withSkeleton(<BrainstormingPage />, <BrainstormingListSkeleton />)}</RequirePlan></FeatureGuard>} />
          <Route path="/brainstorming/:id" element={<FeatureGuard featureId="brainstorming"><RequirePlan plan="Pro">{withSkeleton(<BrainstormingBoardPage />, <BoardCanvasSkeleton />)}</RequirePlan></FeatureGuard>} />

          {/* ── Editor+ only routes ── */}
          <Route path="/portfolios" element={
            <RoleProtectedRoute permissionCheck={canViewMediaPrograms}>
              <FeatureGuard featureId="portfolios">
                <RequirePlan plan="Enterprise">{withSkeleton(<MediaProgramsPage />, <MediaProgramsSkeleton />)}</RequirePlan>
              </FeatureGuard>
            </RoleProtectedRoute>
          } />
          <Route path="/goals" element={
            <RoleProtectedRoute permissionCheck={canViewGoals}>
              <FeatureGuard featureId="goals">
                <RequirePlan plan="Standard">{withSkeleton(<GoalsPage />, <GoalsSkeleton />)}</RequirePlan>
              </FeatureGuard>
            </RoleProtectedRoute>
          } />
          <Route path="/templates" element={
            <RoleProtectedRoute permissionCheck={canViewTemplates}>
              <FeatureGuard featureId="templates">
                <RequirePlan plan="Basic">{withSkeleton(<TemplatesPage />, <TemplatesSkeleton />)}</RequirePlan>
              </FeatureGuard>
            </RoleProtectedRoute>
          } />
          <Route path="/admin/upgrade-center" element={
            <RoleProtectedRoute permissionCheck={canViewWorkspaceAdmin}>
              {withSkeleton(<UpgradeCenterPage />, <UpgradeCenterSkeleton />)}
            </RoleProtectedRoute>
          } />
          <Route path="/reports" element={
            <RoleProtectedRoute permissionCheck={canViewReports}>
              <FeatureGuard featureId="reports">
                <RequirePlan plan="Standard">{withSkeleton(<ReportsPage />, <ReportsSkeleton />)}</RequirePlan>
              </FeatureGuard>
            </RoleProtectedRoute>
          } />
          <Route path="/social-monitoring" element={
            <RoleProtectedRoute permissionCheck={canViewReports}>
              <FeatureGuard featureId="social_monitoring">
                <RequirePlan plan="Standard">{withSkeleton(<SocialMonitoringPage />, <SocialMonitoringPageSkeleton />)}</RequirePlan>
              </FeatureGuard>
            </RoleProtectedRoute>
          } />
          <Route path="/workload" element={
            <RoleProtectedRoute permissionCheck={canViewTeamCapacity}>
              <FeatureGuard featureId="workload">
                <RequirePlan plan="Enterprise">{withSkeleton(<TeamCapacityPage />, <TeamCapacitySkeleton />)}</RequirePlan>
              </FeatureGuard>
            </RoleProtectedRoute>
          } />
          <Route path="/automations" element={
            <RoleProtectedRoute permissionCheck={canViewAutomations}>
              <FeatureGuard featureId="automations">
                <RequirePlan plan="Pro">{withSkeleton(<AutomationsPage />, <AutomationsSkeleton />)}</RequirePlan>
              </FeatureGuard>
            </RoleProtectedRoute>
          } />

          {/* ── Admin only routes ── */}
          <Route path="/admin" element={
            <RoleProtectedRoute permissionCheck={canViewWorkspaceAdmin}>
              <RequirePlan plan="Enterprise">{withSkeleton(<WorkspaceAdminPage />, <WorkspaceAdminSkeleton />)}</RequirePlan>
            </RoleProtectedRoute>
          } />
          
          <Route path="/admin/support" element={
            <SuperAdminProtectedRoute>
              {withSkeleton(<SupportCenterPage />, <SupportCenterSkeleton />)}
            </SuperAdminProtectedRoute>
          } />

          {/* Installer Lock Redirects */}
          <Route path="/install" element={<Navigate to="/dashboard" replace />} />
          <Route path="/setup" element={<Navigate to="/dashboard" replace />} />
          <Route path="/wizard" element={<Navigate to="/dashboard" replace />} />
          
          {/* Catch-all */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
          </Routes>
        </React.Suspense>
      </ErrorBoundary>
    </Router>
    </QueryClientProvider>
  );
}
