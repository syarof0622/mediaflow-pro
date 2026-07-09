import { supabase } from '../lib/supabase';

export const exportService = {
  /**
   * Mengumpulkan semua data terkait workspace dan menghasilkan file JSON untuk diunduh.
   */
  async exportWorkspaceData(workspaceId: string, workspaceName: string): Promise<void> {
    if (!workspaceId) throw new Error('Workspace ID is required for export');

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
        tasks: tasks,
        media_assets: assets,
      };

      // Create Blob and Download
      const jsonString = JSON.stringify(exportData, null, 2);
      const blob = new Blob([jsonString], { type: 'application/json' });
      
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      
      const safeName = workspaceName.replace(/[^a-z0-9]/gi, '_').toLowerCase();
      link.download = `workspace_export_${safeName}_${new Date().getTime()}.json`;
      
      document.body.appendChild(link);
      link.click();
      
      // Cleanup
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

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

    try {
      const parsedData = JSON.parse(jsonData);
      
      const { campaigns = [], tasks = [], media_assets = [] } = parsedData;

      // Ensure user is authenticated to get their profile id for fallback
      const { data: { user } } = await supabase.auth.getUser();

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

    } catch (err: any) {
      console.error('Import Error:', err);
      throw new Error(err.message || 'Failed to import workspace data. Please check your JSON file format.');
    }
  }
};
