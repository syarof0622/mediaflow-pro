import { create } from 'zustand';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { UserProfile } from '../types';

export interface WorkspaceInfo {
  id: string;
  name: string;
  slug?: string;
  logo_url?: string;
  owner_id?: string;
  member_role?: string; // The current user's role in this workspace
  license_plan?: string;
  license_status?: string;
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
    const { data, error } = await supabase.rpc('list_my_workspaces');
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

  initialize: async () => {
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

    // Subscribe to auth changes
    supabase.auth.onAuthStateChange(async (event, session) => {
      set({ session });
      if (session) {
        const { profile, workspace, workspaceRole, allWorkspaces } = await ensureProfileAndWorkspace(session);
        set({ profile, workspace, workspaceRole, allWorkspaces });
      } else {
        set({ profile: null, workspace: null, workspaceRole: null, allWorkspaces: [] });
        localStorage.removeItem('activeWorkspaceId');
      }
    });
  },

  signOut: async () => {
    if (!isSupabaseConfigured || !supabase) return;
    await supabase.auth.signOut();
    localStorage.removeItem('activeWorkspaceId');
    localStorage.removeItem('mfp_license_token');
    localStorage.removeItem('mfp_install_id');
    localStorage.removeItem('gemini_api_key');
    // [SECURITY] Complete cleanup — these were previously missed
    localStorage.removeItem('mfp_setup_config'); // Contains Supabase URL + anon key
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
    set({ allWorkspaces });
  },
}));
