import { useDemoStore } from './store/demoStore';
import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AppLayout } from './components/layout/AppLayout';
import { LicenseProvider } from './contexts/LicenseContext';
import LicenseGuard from './components/LicenseGuard';
const LandingPage = React.lazy(() => import('./pages/LandingPage').then(module => ({ default: module.LandingPage })));
const DashboardPage = React.lazy(() => import('./pages/DashboardPage').then(module => ({ default: module.DashboardPage })));
const ProjectListPage = React.lazy(() => import('./pages/ProjectListPage').then(module => ({ default: module.ProjectListPage })));
const ProjectPage = React.lazy(() => import('./pages/ProjectPage').then(module => ({ default: module.ProjectPage })));
const PublicProjectPage = React.lazy(() => import('./pages/PublicProjectPage').then(module => ({ default: module.PublicProjectPage })));
const MyTasksPage = React.lazy(() => import('./pages/MyTasksPage').then(module => ({ default: module.MyTasksPage })));
const InboxPage = React.lazy(() => import('./pages/InboxPage').then(module => ({ default: module.InboxPage })));
const AuthPage = React.lazy(() => import('./pages/AuthPage').then(module => ({ default: module.AuthPage })));
const UpdatePasswordPage = React.lazy(() => import('./pages/UpdatePasswordPage').then(module => ({ default: module.UpdatePasswordPage })));
const HelpCenterPage = React.lazy(() => import('./pages/HelpCenterPage').then(module => ({ default: module.HelpCenterPage })));
const ReportsPage = React.lazy(() => import('./pages/ReportsPage').then(module => ({ default: module.ReportsPage })));
const MediaProgramsPage = React.lazy(() => import('./pages/MediaProgramsPage').then(module => ({ default: module.MediaProgramsPage })));
const GoalsPage = React.lazy(() => import('./pages/GoalsPage').then(module => ({ default: module.GoalsPage })));
const TeamCapacityPage = React.lazy(() => import('./pages/TeamCapacityPage').then(module => ({ default: module.TeamCapacityPage })));
const AutomationsPage = React.lazy(() => import('./pages/AutomationsPage').then(module => ({ default: module.AutomationsPage })));
const CreativeRequestsPage = React.lazy(() => import('./pages/CreativeRequestsPage').then(module => ({ default: module.CreativeRequestsPage })));
const TemplatesPage = React.lazy(() => import('./pages/TemplatesPage').then(module => ({ default: module.TemplatesPage })));
const WorkspaceAdminPage = React.lazy(() => import('./pages/WorkspaceAdminPage').then(module => ({ default: module.WorkspaceAdminPage })));
const BrainstormingPage = React.lazy(() => import('./pages/BrainstormingPage').then(module => ({ default: module.BrainstormingPage })));
const BrainstormingBoardPage = React.lazy(() => import('./pages/BrainstormingBoardPage').then(module => ({ default: module.BrainstormingBoardPage })));
const SettingsPage = React.lazy(() => import('./pages/SettingsPage').then(module => ({ default: module.SettingsPage })));
const ChatPage = React.lazy(() => import('./pages/ChatPage').then(module => ({ default: module.ChatPage })));
const InviteAcceptPage = React.lazy(() => import('./pages/InviteAcceptPage').then(module => ({ default: module.InviteAcceptPage })));
const AccessDeniedPage = React.lazy(() => import('./pages/AccessDeniedPage').then(module => ({ default: module.AccessDeniedPage })));
const AiAssistantPage = React.lazy(() => import('./pages/AiAssistantPage').then(module => ({ default: module.AiAssistantPage })));
const UpgradeCenterPage = React.lazy(() => import('./pages/UpgradeCenterPage').then(module => ({ default: module.UpgradeCenterPage })));
const ActivateLicensePage = React.lazy(() => import('./pages/ActivateLicensePage').then(module => ({ default: module.ActivateLicensePage })));
const LicenseLockedPage = React.lazy(() => import('./pages/LicenseLockedPage').then(module => ({ default: module.LicenseLockedPage })));
const SupportCenterPage = React.lazy(() => import('./pages/SupportCenterPage').then(module => ({ default: module.SupportCenterPage })));
const TermsOfServicePage = React.lazy(() => import('./pages/TermsOfServicePage').then(module => ({ default: module.TermsOfServicePage })));
const PrivacyPolicyPage = React.lazy(() => import('./pages/PrivacyPolicyPage').then(module => ({ default: module.PrivacyPolicyPage })));
import { useAuthStore } from './store/authStore';
import { useAppStore } from './store/appStore';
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
import { Loader2 } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { errorLogService } from './services/errorLogService';
import { systemLogService } from './services/systemLogService';
import { RequirePlan } from './components/layout/RequirePlan';

// ─── Theme Injector ──────────────────────────────────────────────
function ThemeInjector() {
  const themeColor = useAppStore(state => state.themeColor);
  
  if (!themeColor || themeColor === '#4f46e5') return null; // No override needed for default

  // Validate HEX color format to prevent XSS injections
  if (!/^#[0-9A-F]{6}$/i.test(themeColor)) return null;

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
      }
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
    return (
      <div className="h-screen w-full flex items-center justify-center bg-slate-50 dark:bg-slate-900">
        <div className="flex flex-col items-center gap-4 text-slate-500">
          <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
          <p className="font-medium">Loading workspace...</p>
        </div>
      </div>
    );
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
    return (
      <div className="h-screen w-full flex items-center justify-center bg-slate-50 dark:bg-slate-900">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
      </div>
    );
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
      errorLogService.logError(
        event.error?.message || event.message || 'Unknown global error',
        event.error?.stack || '',
        undefined, undefined, { source: 'window.onerror' }
      );
    };

    const handleRejection = (event: PromiseRejectionEvent) => {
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

    return () => {
      window.removeEventListener('error', handleError);
      window.removeEventListener('unhandledrejection', handleRejection);
    };
  }, [initialize]);

  return (
    <BrowserRouter>
      <ErrorBoundary>
        <ThemeInjector />
        <SystemAuditTracker />
        <React.Suspense fallback={
          <div className="h-screen w-full flex items-center justify-center bg-slate-50 dark:bg-slate-900">
            <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
          </div>
        }>
          <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={
          <PublicAuthRoute>
            <AuthPage />
          </PublicAuthRoute>
        } />
        <Route path="/update-password" element={
          <UpdatePasswordPage />
        } />
        <Route path="/invite/:token" element={<InviteAcceptPage />} />
        <Route path="/activate-license" element={<ActivateLicensePage />} />
        <Route path="/license-locked" element={<LicenseLockedPage />} />
        <Route path="/access-denied" element={<AccessDeniedPage />} />
        <Route path="/term-of-service" element={<TermsOfServicePage />} />
        <Route path="/term-service" element={<Navigate to="/term-of-service" replace />} />
        <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
        
        {/* ── Public Share Routes ── */}
        <Route path="/share/c/:permalink" element={<PublicProjectPage />} />
        <Route path="/share/p/:projectId" element={<PublicProjectPage />} />
        
        <Route element={
          <ProtectedRoute>
            <LicenseProvider>
              <LicenseGuard>
                <AppLayout />
              </LicenseGuard>
            </LicenseProvider>
          </ProtectedRoute>
        }>
          {/* ── Always visible (scoped by RLS) ── */}
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/my-tasks" element={<MyTasksPage />} />
          <Route path="/inbox" element={<InboxPage />} />
          <Route path="/chat" element={<ChatPage />} />
          <Route path="/projects" element={<FeatureGuard featureId="projects"><ProjectListPage /></FeatureGuard>} />
          <Route path="/projects/:projectId" element={<FeatureGuard featureId="projects"><ProjectPage /></FeatureGuard>} />
          <Route path="/ai" element={<RequirePlan plan="Pro"><AiAssistantPage /></RequirePlan>} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/help" element={<HelpCenterPage />} />

          {/* ── Forms: visible to all workspace members ── */}
          <Route path="/forms" element={<FeatureGuard featureId="forms"><RequirePlan plan="Enterprise"><CreativeRequestsPage /></RequirePlan></FeatureGuard>} />
          <Route path="/brainstorming" element={<FeatureGuard featureId="brainstorming"><RequirePlan plan="Pro"><BrainstormingPage /></RequirePlan></FeatureGuard>} />
          <Route path="/brainstorming/:id" element={<FeatureGuard featureId="brainstorming"><RequirePlan plan="Pro"><BrainstormingBoardPage /></RequirePlan></FeatureGuard>} />

          {/* ── Editor+ only routes ── */}
          <Route path="/portfolios" element={
            <RoleProtectedRoute permissionCheck={canViewMediaPrograms}>
              <FeatureGuard featureId="portfolios">
                <RequirePlan plan="Enterprise"><MediaProgramsPage /></RequirePlan>
              </FeatureGuard>
            </RoleProtectedRoute>
          } />
          <Route path="/goals" element={
            <RoleProtectedRoute permissionCheck={canViewGoals}>
              <FeatureGuard featureId="goals">
                <RequirePlan plan="Standard"><GoalsPage /></RequirePlan>
              </FeatureGuard>
            </RoleProtectedRoute>
          } />
          <Route path="/templates" element={
            <RoleProtectedRoute permissionCheck={canViewTemplates}>
              <FeatureGuard featureId="templates">
                <RequirePlan plan="Basic"><TemplatesPage /></RequirePlan>
              </FeatureGuard>
            </RoleProtectedRoute>
          } />
          <Route path="/admin/upgrade-center" element={
            <RoleProtectedRoute permissionCheck={canViewWorkspaceAdmin}>
              <UpgradeCenterPage />
            </RoleProtectedRoute>
          } />
          <Route path="/reports" element={
            <RoleProtectedRoute permissionCheck={canViewReports}>
              <FeatureGuard featureId="reports">
                <RequirePlan plan="Standard"><ReportsPage /></RequirePlan>
              </FeatureGuard>
            </RoleProtectedRoute>
          } />
          <Route path="/workload" element={
            <RoleProtectedRoute permissionCheck={canViewTeamCapacity}>
              <FeatureGuard featureId="workload">
                <RequirePlan plan="Enterprise"><TeamCapacityPage /></RequirePlan>
              </FeatureGuard>
            </RoleProtectedRoute>
          } />
          <Route path="/automations" element={
            <RoleProtectedRoute permissionCheck={canViewAutomations}>
              <FeatureGuard featureId="automations">
                <RequirePlan plan="Pro"><AutomationsPage /></RequirePlan>
              </FeatureGuard>
            </RoleProtectedRoute>
          } />

          {/* ── Admin only routes ── */}
          <Route path="/admin" element={
            <RoleProtectedRoute permissionCheck={canViewWorkspaceAdmin}>
              <RequirePlan plan="Enterprise"><WorkspaceAdminPage /></RequirePlan>
            </RoleProtectedRoute>
          } />
          
          <Route path="/admin/support" element={
            <SuperAdminProtectedRoute>
              <SupportCenterPage />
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
    </BrowserRouter>
  );
}
