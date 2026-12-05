import { clearQueryCache } from '../lib/queryCache';
import { profileService } from '../services/profileService';
import { useAppStore } from './appStore';
import { create } from 'zustand';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { UserProfile } from '../types';
import { activityService } from '../services/activityService';

let initialization: Promise<void> | null = null;
let authSubscription: { unsubscribe: () => void } | null = null;
let authRevision = 0;

export interface WorkspaceInfo {
  id: string;
  name: string;
  slug?: string;
  logo_url?: string;
  owner_id?: string;
  member_role?: string; // The current user's role in this workspace
  license_plan?: string;
  license_status?: string;
  feature_flags?: any;
}

interface AuthState {
  session: any | null;
  profile: UserProfile | null;
  workspace: WorkspaceInfo | null;        // Currently active workspace
  workspaceRole: string | null;           // Current user's role in active workspace
  allWorkspaces: WorkspaceInfo[];         // All workspaces user has access to
  loading: boolean;
  initialized: boolean;
  
  initialize: () => Promise<void>;
  signOut: () => Promise<void>;
  updateProfile: (updates: Partial<UserProfile>) => void;
  switchWorkspace: (workspace: WorkspaceInfo) => void;
  refreshWorkspaces: () => Promise<void>;
}

/**
 * Fetches all workspaces the current user belongs to.
 */
async function fetchAllWorkspaces(): Promise<WorkspaceInfo[]> {
  if (!supabase) return [];
  try {
    let { data, error } = await supabase.rpc('get_my_workspaces');
    if (error || !data) {
      const fallbackRpc = await supabase.rpc('list_my_workspaces');
      data = fallbackRpc.data;
      error = fallbackRpc.error;
    }
    if (error || !data) {
      // Fallback: manual query
      const { data: memberRows } = await supabase
        .from('workspace_members')
        .select('workspace_id, role, workspaces(id, name, slug, logo_url, owner_id, license_plan, license_status)')
        .eq('user_id', (await supabase.auth.getUser()).data.user?.id || '')
        .eq('status', 'active');

      if (memberRows) {
        return memberRows
          .filter((r: any) => r.workspaces)
          .map((r: any) => ({
            ...r.workspaces,
            member_role: r.role,
          }));
      }
      return [];
    }
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export const useAuthStore = create<AuthState>((set, get) => ({
  session: null,
  profile: null,
  workspace: null,
  workspaceRole: null,
  allWorkspaces: [],
  loading: true,
  initialized: false,

  initialize: () => {
    if (initialization) return initialization;
    initialization = (async () => {
    if (!isSupabaseConfigured || !supabase) {
      set({ loading: false, initialized: true });
      return;
    }

    const ensureProfileAndWorkspace = async (session: any) => {
      if (!session) return { profile: null, workspace: null, workspaceRole: null, allWorkspaces: [] };
      
      // Step 1: Get profile
      let { data: profile } = await supabase!
        .from('profiles')
        .select('*')
        .eq('id', session.user.id)
        .maybeSingle();

      // Fallback: If profile is somehow missing (e.g., trigger failed), create it
      if (!profile) {
        const { data: newProfile } = await supabase!
          .from('profiles')
          .insert({
            id: session.user.id,
            email: session.user.email,
            full_name: session.user.email?.split('@')[0] || 'User',
            role: 'owner'
          })
          .select()
          .maybeSingle();
        profile = newProfile;
      }

      // Step 2: Get or create USER'S OWN workspace via RPC
      let ownWorkspace: WorkspaceInfo | null = null;
      let workspaceRole: string | null = 'owner';
      
      try {
        const { data, error } = await supabase!.rpc('get_or_create_my_workspace');
        if (!error && data) {
          ownWorkspace = data as WorkspaceInfo;
          workspaceRole = (data as any).member_role || 'owner';
        }
      } catch (wsErr) {
        console.error('Failed to get/create own workspace:', wsErr);
      }

      // Fallback: query directly
      if (!ownWorkspace) {
        const { data: memberRows } = await supabase!
          .from('workspace_members')
          .select('workspace_id, role, workspaces(id, name, slug, logo_url, owner_id, license_plan, license_status)')
          .eq('user_id', session.user.id)
          .eq('status', 'active')
          .eq('role', 'owner')
          .limit(1);

        if (memberRows && memberRows.length > 0) {
          const row = memberRows[0] as any;
          ownWorkspace = { ...row.workspaces, member_role: row.role };
          workspaceRole = row.role;
        }
      }

      // Step 3: Fetch all workspaces
      let allWorkspaces: WorkspaceInfo[] = [];
      try {
        allWorkspaces = await fetchAllWorkspaces();
      } catch {
        if (ownWorkspace) allWorkspaces = [ownWorkspace];
      }

      // Restore previously selected workspace from localStorage if it's in the user's list
      const savedWorkspaceId = localStorage.getItem('activeWorkspaceId');
      let activeWorkspace = ownWorkspace;
      let activeRole = workspaceRole;

      if (savedWorkspaceId && savedWorkspaceId !== ownWorkspace?.id) {
        const saved = allWorkspaces.find(w => w.id === savedWorkspaceId);
        if (saved) {
          activeWorkspace = saved;
          activeRole = saved.member_role || 'member';
        }
      }

      if (activeWorkspace) {
        localStorage.setItem('activeWorkspaceId', activeWorkspace.id);
      }
      
      return { 
        profile, 
        workspace: activeWorkspace, 
        workspaceRole: activeRole,
        allWorkspaces 
      };
    };

    try {
      const { data: { session } } = await supabase.auth.getSession();
      
      if (!session) {
        set({ session: null, profile: null, workspace: null, workspaceRole: null, allWorkspaces: [], loading: false, initialized: true });
      } else {
        const { profile, workspace, workspaceRole, allWorkspaces } = await ensureProfileAndWorkspace(session);
        set({ 
          session, 
          profile, 
          workspace,
          workspaceRole,
          allWorkspaces,
          loading: false, 
          initialized: true 
        });
      }

    } catch (error) {
      console.error('Error initializing auth:', error);
      set({ session: null, profile: null, workspace: null, workspaceRole: null, allWorkspaces: [], loading: false, initialized: true });
    }

    // Keep the callback synchronous: Supabase auth callbacks run under its auth lock.
    if (!authSubscription) {
      const { data } = supabase.auth.onAuthStateChange((event, session) => {
        if (event === 'INITIAL_SESSION') return;
        const revision = ++authRevision;
        const prevState = get();
        const sameUser = Boolean(prevState.profile?.id && prevState.profile.id === session?.user?.id);
        if (prevState.session?.user?.id !== session?.user?.id) {
          clearQueryCache();
          profileService.clearCache();
          useAppStore.setState({ selectedTaskId: null, pinnedProjectIds: [], pinnedTaskIds: [] });
        }
        set({ session });
        if (!session) {
          set({ profile: null, workspace: null, workspaceRole: null, allWorkspaces: [], loading: false });
          localStorage.removeItem('activeWorkspaceId');
          return;
        }
        // Supabase JS v2 re-emits SIGNED_IN & TOKEN_REFRESHED on tab/window focus and cross-window storage sync.
        // Avoid setting loading=true (which unmounts the entire app shell) when the same user is already loaded.
        if (sameUser && prevState.workspace?.id) {
          if (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN') return;
          setTimeout(() => {
            void ensureProfileAndWorkspace(session).then(context => {
              if (revision === authRevision) set({ ...context });
            }).catch(error => {
              console.error('Failed to silently refresh session context:', error);
            });
          }, 0);
          return;
        }
        set({ loading: true });
        setTimeout(() => {
          void ensureProfileAndWorkspace(session).then(context => {
            if (revision === authRevision) set({ ...context, loading: false });
          }).catch(error => {
            console.error('Failed to refresh session context:', error);
            if (revision === authRevision) set({ loading: false });
          });
        }, 0);
      });
      authSubscription = data.subscription;
    }
    })().finally(() => { initialization = null; });
    return initialization;
  },

  signOut: async () => {
    ++authRevision;
    clearQueryCache();
    profileService.clearCache();
    useAppStore.setState({ selectedTaskId: null, pinnedProjectIds: [], pinnedTaskIds: [] });
    const currentWorkspace = get().workspace;
    const currentProfile = get().profile;

    if (currentWorkspace?.id && currentProfile?.id) {
      void activityService.logActivity({
        workspace_id: currentWorkspace.id,
        actor_id: currentProfile.id,
        entity_type: 'system',
        entity_id: currentWorkspace.id,
        action: 'signed_out',
        metadata: {
          note: 'User signed out from the application.',
          workspace_name: currentWorkspace.name,
        },
      });
    }

    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut();
    }
    localStorage.removeItem('activeWorkspaceId');
    localStorage.removeItem('mfp_license_token');
    localStorage.removeItem('mfp_install_id');
    localStorage.removeItem('gemini_api_key');
    // [SECURITY] Complete cleanup — these were previously missed
    // Installation configuration is not session data; retain it across logout.
    localStorage.removeItem('pendingInviteToken');
    localStorage.removeItem('mediaflow_install_id');
    set({ session: null, profile: null, workspace: null, workspaceRole: null, allWorkspaces: [] });
  },

  updateProfile: (updates: Partial<UserProfile>) => {
    set((state) => ({
      profile: state.profile ? { ...state.profile, ...updates } : null
    }));
  },

  /**
   * Switch to a different workspace the user has access to.
   * Persists the selection to localStorage.
   */
  switchWorkspace: (workspace: WorkspaceInfo) => {
    clearQueryCache();
    profileService.clearCache();
    useAppStore.setState({ selectedTaskId: null });
    localStorage.setItem('activeWorkspaceId', workspace.id);
    set({ 
      workspace, 
      workspaceRole: workspace.member_role || 'member' 
    });
  },

  /**
   * Refresh workspace list (e.g., after accepting an invite).
   */
  refreshWorkspaces: async () => {
    const allWorkspaces = await fetchAllWorkspaces();
    const active = allWorkspaces.find(workspace => workspace.id === get().workspace?.id);
    set({ allWorkspaces, ...(active ? { workspace: active, workspaceRole: active.member_role || 'member' } : {}) });
  },
}));

function syncMacWidgetAuth(session: any | null, workspace: WorkspaceInfo | null) {
  try {
    const handler = (window as any)?.webkit?.messageHandlers?.macAuth;
    if (!handler) return;
    if (!session?.access_token) {
      handler.postMessage({ signedIn: false });
      return;
    }
    handler.postMessage({
      signedIn: true,
      accessToken: session.access_token || '',
      refreshToken: session.refresh_token || '',
      userId: session.user?.id || '',
      email: session.user?.email || '',
      workspaceId: workspace?.id || '',
      workspaceName: workspace?.name || '',
    });
  } catch {
    // Ignore outside macOS WKWebView
  }
}

useAuthStore.subscribe((state, prevState) => {
  if (
    state.session?.access_token !== prevState.session?.access_token ||
    state.workspace?.id !== prevState.workspace?.id ||
    (state.initialized && !prevState.initialized)
  ) {
    syncMacWidgetAuth(state.session, state.workspace);
  }
});
