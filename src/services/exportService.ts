import { useDemoStore } from '../store/demoStore';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { useAppStore } from '../store/appStore';
import { useAuthStore } from '../store/authStore';
import { systemLogService } from './systemLogService';

function triggerJsonDownload(filename: string, payload: unknown) {
  const jsonString = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonString], { type: 'application/json' });

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;

  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export const exportService = {
  /**
   * Mengumpulkan semua data terkait workspace dan menghasilkan file JSON untuk diunduh.
   */
  async exportWorkspaceData(workspaceId: string, workspaceName: string): Promise<void> {
    if (!workspaceId) throw new Error('Workspace ID is required for export');

    if (!isSupabaseConfigured || !supabase) {
      const state = useDemoStore.getState();
      const authState = useAuthStore.getState();
      const campaignIds = state.projects
        .filter(project => project.workspace_id === state.currentWorkspace.id)
        .map(project => project.id);

      const exportData = {
        exported_at: new Date().toISOString(),
        workspace: state.currentWorkspace,
        members: [],
        campaigns: state.projects.filter(project => project.workspace_id === state.currentWorkspace.id),
        sections: state.sections.filter(section => campaignIds.includes(section.project_id)),
        tasks: state.tasks.filter(task => task.workspace_id === state.currentWorkspace.id),
        media_assets: [],
      };

      const safeName = workspaceName.replace(/[^a-z0-9]/gi, '_').toLowerCase();
      triggerJsonDownload(`workspace_export_${safeName}_${Date.now()}.json`, exportData);
      void systemLogService.recordEvent({
        workspaceId: workspaceId,
        actorId: authState.profile?.id || null,
        action: 'exported_workspace_data',
        entityType: 'workspace',
        metadata: { scope: 'workspace_backup', mode: 'local_fallback', workspace_name: workspaceName },
      });
      return;
    }

    try {
      // 1. Fetch Workspace Details
      const { data: workspaceData, error: wError } = await supabase
        .from('workspaces')
        .select('*')
        .eq('id', workspaceId)
        .single();
      if (wError) throw wError;

      // 2. Fetch Members
      const { data: members, error: mError } = await supabase
        .from('workspace_members')
        .select('*, profiles(email, full_name)')
        .eq('workspace_id', workspaceId);
      if (mError) throw mError;

      // 3. Fetch Campaigns (Projects)
      const { data: campaigns, error: cError } = await supabase
        .from('campaigns')
        .select('*')
        .eq('workspace_id', workspaceId);
      if (cError) throw cError;

      // 4. Fetch Tasks
      const { data: tasks, error: tError } = await supabase
        .from('content_tasks')
        .select('*')
        .eq('workspace_id', workspaceId);
      if (tError) throw tError;

      const campaignIds = (campaigns || []).map((campaign: any) => campaign.id);
      const { data: sections, error: sError } = campaignIds.length > 0
        ? await supabase
            .from('sections')
            .select('*')
            .in('campaign_id', campaignIds)
        : { data: [], error: null as any };
      if (sError) throw sError;

      // 5. Fetch Media Assets
      const { data: assets, error: aError } = await supabase
        .from('media_assets')
        .select('*')
        .eq('workspace_id', workspaceId);
      if (aError) throw aError;

      // Combine Data
      const exportData = {
        exported_at: new Date().toISOString(),
        workspace: workspaceData,
        members: members,
        campaigns: campaigns,
        sections: sections,
        tasks: tasks,
        media_assets: assets,
      };

      // Create Blob and Download
      const safeName = workspaceName.replace(/[^a-z0-9]/gi, '_').toLowerCase();
      triggerJsonDownload(`workspace_export_${safeName}_${Date.now()}.json`, exportData);
      const { data: { user } } = await supabase.auth.getUser();
      void systemLogService.recordEvent({
        workspaceId,
        actorId: user?.id || null,
        action: 'exported_workspace_data',
        entityType: 'workspace',
        metadata: { scope: 'workspace_backup', mode: 'supabase', workspace_name: workspaceName },
      });

    } catch (err) {
      console.error('Export Error:', err);
      throw new Error('Failed to export workspace data. Please check your connection and permissions.');
    }
  },

  /**
   * Mengimpor data workspace dari file JSON backup dan melakukan upsert.
   */
  async importWorkspaceData(workspaceId: string, jsonData: string): Promise<void> {
    if (!workspaceId) throw new Error('Workspace ID is required for import');

    // [SECURITY] Enforce max import size: 10MB
    if (jsonData.length > 10 * 1024 * 1024) {
      throw new Error('Import file is too large. Maximum allowed size is 10MB.');
    }

    if (!isSupabaseConfigured || !supabase) {
      try {
        const parsedData = JSON.parse(jsonData);
        const state = useDemoStore.getState();
        const authState = useAuthStore.getState();
        const workspace = parsedData.workspace || state.currentWorkspace;
        const campaigns = Array.isArray(parsedData.campaigns) ? parsedData.campaigns : [];
        const sections = Array.isArray(parsedData.sections) ? parsedData.sections : [];
        const tasks = Array.isArray(parsedData.tasks) ? parsedData.tasks : [];

        useDemoStore.setState({
          currentWorkspace: {
            ...state.currentWorkspace,
            ...workspace,
            id: workspace.id || state.currentWorkspace.id,
          },
          projects: campaigns.map((campaign: any) => ({
            ...campaign,
            workspace_id: workspace.id || state.currentWorkspace.id,
          })),
          sections: sections.map((section: any) => ({
            ...section,
            project_id: section.project_id || section.campaign_id,
            workspace_id: workspace.id || state.currentWorkspace.id,
          })),
          tasks: tasks.map((task: any) => ({
            ...task,
            workspace_id: workspace.id || state.currentWorkspace.id,
          })),
        });
        void systemLogService.recordEvent({
          workspaceId,
          actorId: authState.profile?.id || null,
          action: 'imported_workspace_data',
          entityType: 'workspace',
          metadata: { scope: 'workspace_backup', mode: 'local_fallback', workspace_name: workspace.name || state.currentWorkspace.name },
        });
        return;
      } catch (err: any) {
        console.error('Import Error:', err);
        throw new Error(err.message || 'Failed to import workspace data. Please check your JSON file format.');
      }
    }

    try {
      const parsedData = JSON.parse(jsonData);
      
      const { campaigns = [], tasks = [], media_assets = [], sections = [] } = parsedData;

      // Ensure user is authenticated to get their profile id for fallback
      await supabase.auth.getUser();

      // 1. Restore Campaigns
      if (campaigns.length > 0) {
        const mappedCampaigns = campaigns.map((c: any) => {
          // [SECURITY] Strip 'id' to always INSERT new records instead of UPSERT-overwriting existing ones.
          // This prevents a crafted JSON from overwriting other workspaces' data via UUID collision.
          const { id: _id, ...rest } = c;
          return { ...rest, workspace_id: workspaceId };
        });
        const { error: cError } = await supabase.from('campaigns').insert(mappedCampaigns);
        if (cError) throw cError;
      }

      // 2. Restore Tasks
      if (tasks.length > 0) {
        const mappedTasks = tasks.map((t: any) => {
          const { id: _id, ...rest } = t;
          return { ...rest, workspace_id: workspaceId };
        });
        const { error: tError } = await supabase.from('content_tasks').insert(mappedTasks);
        if (tError) throw tError;
      }

      // 3. Restore Media Assets
      if (media_assets.length > 0) {
        const mappedAssets = media_assets.map((a: any) => {
          const { id: _id, ...rest } = a;
          return { ...rest, workspace_id: workspaceId };
        });
        const { error: aError } = await supabase.from('media_assets').insert(mappedAssets);
        if (aError) throw aError;
      }

      if (sections.length > 0) {
        const mappedSections = sections.map((section: any) => {
          const { id: _id, ...rest } = section;
          return {
            ...rest,
            campaign_id: section.campaign_id || section.project_id,
            workspace_id: workspaceId,
          };
        });
        const { error: sError } = await supabase.from('sections').insert(mappedSections);
        if (sError) throw sError;
      }

      const { data: { user } } = await supabase.auth.getUser();
      void systemLogService.recordEvent({
        workspaceId,
        actorId: user?.id || null,
        action: 'imported_workspace_data',
        entityType: 'workspace',
        metadata: { scope: 'workspace_backup', mode: 'supabase' },
      });

    } catch (err: any) {
      console.error('Import Error:', err);
      throw new Error(err.message || 'Failed to import workspace data. Please check your JSON file format.');
    }
  }
};
