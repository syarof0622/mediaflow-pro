import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { generateSecureFileName } from '../lib/cryptoUtils';
import { Task } from '../types';
import { mockTasks } from '../data/mockData';
import { notificationService } from './notificationService';
import { workflowAutomationService } from './workflowAutomationService';
import { campaignService } from './campaignService';


export const taskService = {
  listTasks: async (workspaceId: string): Promise<Task[]> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('content_tasks')
        .select('*')
        .eq('workspace_id', workspaceId)
        .is('parent_task_id', null)
        .order('position', { ascending: true })
        .limit(500);
        
      if (error) throw error;
      return data.map(t => ({...t, project_id: t.campaign_id}));
    }
    return mockTasks.filter(t => t.workspace_id === workspaceId);
  },

  /**
   * Fetch ALL tasks assigned to / created by / reviewed by the current user,
   * across ALL workspaces they belong to.
   * Uses the get_my_assigned_tasks() RPC which bypasses workspace scope but
   * is still scoped to the authenticated user via SECURITY DEFINER.
   */
  listMyAssignedTasks: async (): Promise<Task[]> => {
    if (isSupabaseConfigured && supabase) {
      // Try RPC first (migration 006)
      const { data: rpcData, error: rpcError } = await supabase
        .rpc('get_my_assigned_tasks')
        .limit(200);

      if (!rpcError && rpcData) {
        return (rpcData as any[]).map(t => ({...t, project_id: t.campaign_id}));
      }

      // Fallback: query with OR filter
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return [];

      const { data, error } = await supabase
        .from('content_tasks')
        .select('*')
        .or(`assignee_id.eq.${user.id},creator_id.eq.${user.id},reviewer_id.eq.${user.id}`)
        .order('created_at', { ascending: false })
        .limit(200);

      if (error) throw error;
      return (data || []).map(t => ({...t, project_id: t.campaign_id}));
    }
    // Demo mode — filter mock tasks by current user id
    return mockTasks;
  },



  getTaskById: async (id: string): Promise<Task> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('content_tasks')
        .select('*')
        .eq('id', id)
        .single();
        
      if (error) throw error;
      return {...data, project_id: data.campaign_id};
    }
    const task = mockTasks.find(t => t.id === id);
    if (!task) throw new Error('Not found');
    return task;
  },
  
  listTasksByCampaign: async (campaignId: string): Promise<Task[]> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('content_tasks')
        .select('*')
        .eq('campaign_id', campaignId)
        .is('parent_task_id', null)
        .order('position', { ascending: true });
        
      if (error) throw error;
      return data.map(t => ({...t, project_id: t.campaign_id}));
    }
    return mockTasks.filter(t => t.project_id === campaignId && !t.parent_task_id);
  },
  
  getSubtasks: async (taskId: string): Promise<Task[]> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('content_tasks')
        .select('*')
        .eq('parent_task_id', taskId)
        .order('position', { ascending: true });
        
      if (error) throw error;
      return data.map(t => ({...t, project_id: t.campaign_id}));
    }
    return mockTasks.filter(t => t.parent_task_id === taskId);
  },
  
  getTaskLineage: async (taskId: string): Promise<Task[]> => {
    // Fetches ancestors recursively up to the root
    if (isSupabaseConfigured && supabase) {
      let currentId = taskId;
      const lineage: Task[] = [];
      let depth = 0;
      while (currentId && depth < 10) { // Limit depth to prevent infinite loops
        const { data, error } = await supabase
          .from('content_tasks')
          .select('*')
          .eq('id', currentId)
          .single();
          
        if (error || !data) break;
        lineage.unshift({...data, project_id: data.campaign_id});
        currentId = data.parent_task_id;
        depth++;
      }
      return lineage;
    }
    return [];
  },
  
  createTask: async (payload: Partial<Task>): Promise<Task> => {
    if (isSupabaseConfigured && supabase) {
      const dbPayload = { 
        ...payload, 
        campaign_id: payload.project_id || (payload as any).campaign_id 
      };
      delete dbPayload.project_id;
      
      const { data, error } = await supabase
        .from('content_tasks')
        .insert([dbPayload])
        .select()
        .single();
        
      if (error) throw error;

      // The DB trigger (006_task_assignment_notification) handles the notification.
      // As belt-and-suspenders, also send from client if assignee differs from creator.
      if (data.assignee_id && data.assignee_id !== data.creator_id) {
        const { data: { user } } = await supabase.auth.getUser();
        const { data: creatorProfile } = await supabase
          .from('profiles')
          .select('full_name')
          .eq('id', data.creator_id || user?.id || '')
          .maybeSingle();

        await notificationService.createNotification({
          workspace_id: data.workspace_id,
          user_id: data.assignee_id,
          type: 'task_assigned',
          title: 'You have been assigned a task',
          body: `${creatorProfile?.full_name || 'Someone'} assigned you: "${data.title}"`,
          entity_type: 'task',
          entity_id: data.id,
        });
      }
      
      campaignService.recalculateCampaignProgress(data.campaign_id).catch(console.warn);
      
      return {...data, project_id: data.campaign_id};
    }
    const newTask = { ...payload, id: `t${Date.now()}` } as Task;
    mockTasks.push(newTask);
    return newTask;
  },

  
  updateTask: async (id: string, updates: Partial<Task>, skipAutomation = false): Promise<Task> => {
    if (isSupabaseConfigured && supabase) {
      const dbUpdates = { ...updates };
      if (dbUpdates.project_id) {
        (dbUpdates as any).campaign_id = dbUpdates.project_id;
        delete dbUpdates.project_id;
      }
      
      // Fetch old task BEFORE update to detect changes
      const { data: oldTask } = await supabase
        .from('content_tasks')
        .select('assignee_id, creator_id, title, workspace_id, campaign_id, status, approval_status, priority')
        .eq('id', id)
        .maybeSingle();
      
      const { data, error } = await supabase
        .from('content_tasks')
        .update(dbUpdates)
        .eq('id', id)
        .select()
        .single();
        
      if (error) throw error;

      // Send notification if assignee changed to a different user
      if (updates.assignee_id && updates.assignee_id !== oldTask?.assignee_id) {
        const { data: { user } } = await supabase.auth.getUser();
        const { data: updaterProfile } = await supabase
          .from('profiles')
          .select('full_name')
          .eq('id', user?.id || '')
          .maybeSingle();

        await notificationService.createNotification({
          workspace_id: data.workspace_id,
          user_id: updates.assignee_id,
          type: 'task_assigned',
          title: 'You have been assigned a task',
          body: `${updaterProfile?.full_name || 'Someone'} assigned you: "${data.title}"`,
          entity_type: 'task',
          entity_id: data.id,
        });
      }

      // Fire automation events (non-blocking, silent fail)
      if (!skipAutomation && oldTask) {
        const { data: { user } } = await supabase.auth.getUser();
        const actorId = user?.id || '';
        const workspaceId = data.workspace_id;
        const campaignId = data.campaign_id;

        const fireEvent = (triggerType: string) => {
          workflowAutomationService.executeAutomationsForEvent({
            workspace_id: workspaceId,
            campaign_id: campaignId,
            task_id: id,
            actor_id: actorId,
            trigger_type: triggerType,
            old_values: {
              status: oldTask.status,
              approval_status: oldTask.approval_status,
              assignee_id: oldTask.assignee_id,
              priority: oldTask.priority,
            },
            new_values: {
              status: data.status,
              approval_status: data.approval_status,
              assignee_id: data.assignee_id,
              priority: data.priority,
            },
          }).catch(e => console.warn('Automation fire error:', e));
        };

        if (updates.status !== undefined && updates.status !== oldTask.status) {
          fireEvent('status_changed');
          campaignService.recalculateCampaignProgress(data.campaign_id).catch(console.warn);
        } else if (updates.approval_status !== undefined && updates.approval_status !== oldTask.approval_status) {
          fireEvent('approval_status_changed');
          campaignService.recalculateCampaignProgress(data.campaign_id).catch(console.warn);
        } else if (updates.assignee_id !== undefined && updates.assignee_id !== oldTask.assignee_id) {
          fireEvent('task_assigned');
        } else if ((updates as any).priority !== undefined && (updates as any).priority !== oldTask.priority) {
          fireEvent('priority_changed');
        }
      }
      
      return {...data, project_id: data.campaign_id};
    }
    const index = mockTasks.findIndex(t => t.id === id);
    if (index > -1) {
      mockTasks[index] = { ...mockTasks[index], ...updates };
      return mockTasks[index];
    }
    throw new Error('Not found');
  },

  
  deleteTask: async (id: string): Promise<void> => {
    if (isSupabaseConfigured && supabase) {
      // 1. Fetch assets associated with the task to delete their physical files
      const { data: assets } = await supabase
        .from('media_assets')
        .select('storage_path, file_url')
        .eq('task_id', id);

      // 2. Delete files from storage using the API (Supabase prevents direct SQL deletion)
      if (assets && assets.length > 0) {
        const { storageService: storage } = await import('./storageService');
        const paths = assets.map(a => a.storage_path).filter(Boolean) as string[];
        const supabasePaths = paths.filter(p => !p.startsWith('cpanel_upload_'));
        const cpanelPaths = paths.filter(p => p.startsWith('cpanel_upload_'));
        
        if (supabasePaths.length > 0) {
          await supabase.storage.from('media-assets').remove(supabasePaths);
        }
        
        if (cpanelPaths.length > 0 && storage.isCpanelDeleteConfigured()) {
          // Find the actual file URLs from the assets to pass to deleteFromCpanel
          const cpanelUrls = assets
            .filter(a => a.storage_path && a.storage_path.startsWith('cpanel_upload_'))
            .map(a => a.file_url)
            .filter(Boolean) as string[];
            
          for (const url of cpanelUrls) {
             await storage.deleteFromCpanel(url);
          }
        }
      }

      // 3. Delete the task (cascades will clean up db records like media_assets)
      const { data, error } = await supabase
        .from('content_tasks')
        .delete()
        .eq('id', id)
        .select();
        
      if (error) throw error;
      if (!data || data.length === 0) {
        throw new Error("Gagal menghapus task. Pastikan Anda memiliki izin (Creator/Assignee).");
      }
      campaignService.recalculateCampaignProgress(data[0].campaign_id).catch(console.warn);
      return;
    }
    const index = mockTasks.findIndex(t => t.id === id);
    if (index > -1) {
      mockTasks.splice(index, 1);
    }
  },
  
  updateTaskPositions: async (updates: { id: string, section_id?: string, status?: string, position?: number }[]): Promise<void> => {
    if (isSupabaseConfigured && supabase) {
      await Promise.all(updates.map(async (u) => {
        const { id, ...data } = u;
        const { error } = await supabase
          .from('content_tasks')
          .update(data)
          .eq('id', id);
        if (error) console.error("Failed to update task", u.id, error);
      }));
      return;
    }
    updates.forEach(u => {
      const index = mockTasks.findIndex(t => t.id === u.id);
      if (index > -1) {
        mockTasks[index] = { ...mockTasks[index], ...u, status: u.status as any };
      }
    });
  },

  getTaskComments: async (taskId: string) => {
    if (!isSupabaseConfigured || !supabase) return [];
    const { data, error } = await supabase
      .from('task_comments')
      .select('*, profiles(full_name, avatar_url, email)')
      .eq('task_id', taskId)
      .order('created_at', { ascending: true });
    if (error) throw error;
    return data || [];
  },

  createTaskComment: async (payload: { task_id: string, user_id: string, content: string, parent_comment_id?: string }) => {
    if (!isSupabaseConfigured || !supabase) return null;
    const { data, error } = await supabase
      .from('task_comments')
      .insert([payload])
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  getTaskDependencies: async (taskId: string) => {
    if (!isSupabaseConfigured || !supabase) return { blocking: [], blockedBy: [] };
    
    const { data: blockedByData, error: err1 } = await supabase
      .from('task_dependencies')
      .select('*, depends_on_task:content_tasks!task_dependencies_depends_on_task_id_fkey(id, title, status)')
      .eq('task_id', taskId);
      
    const { data: blockingData, error: err2 } = await supabase
      .from('task_dependencies')
      .select('*, task:content_tasks!task_dependencies_task_id_fkey(id, title, status)')
      .eq('depends_on_task_id', taskId);

    if (err1) console.error(err1);
    if (err2) console.error(err2);

    return {
      blockedBy: blockedByData || [],
      blocking: blockingData || []
    };
  },

  createTaskDependency: async (taskId: string, dependsOnTaskId: string) => {
    if (!isSupabaseConfigured || !supabase) return null;
    const { data, error } = await supabase
      .from('task_dependencies')
      .insert([{ task_id: taskId, depends_on_task_id: dependsOnTaskId }])
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  deleteTaskDependency: async (id: string) => {
    if (!isSupabaseConfigured || !supabase) return;
    const { error } = await supabase
      .from('task_dependencies')
      .delete()
      .eq('id', id);
    if (error) throw error;
  },

  getTaskMediaAssets: async (taskId: string) => {
    if (!isSupabaseConfigured || !supabase) return [];
    const { data, error } = await supabase
      .from('media_assets')
      .select('*')
      .eq('task_id', taskId)
      .eq('asset_type', 'task_attachment')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  },

  getCampaignMediaAssets: async (campaignId: string) => {
    if (!isSupabaseConfigured || !supabase) {
      return [
        {
          id: 'ma1',
          campaign_id: campaignId,
          file_name: 'Hero_Visual_Instagram.png',
          file_url: 'https://images.unsplash.com/photo-1611162617213-7d7a39e9b1d7?w=500&auto=format&fit=crop&q=60',
          file_type: 'png',
          file_size: 1420500,
          created_at: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString()
        },
        {
          id: 'ma2',
          campaign_id: campaignId,
          file_name: 'Concept_Teaser_Video.mp4',
          file_url: 'https://images.unsplash.com/photo-1611162616305-c69b3fa7fbe0?w=500&auto=format&fit=crop&q=60',
          file_type: 'mp4',
          file_size: 42805000,
          created_at: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString()
        },
        {
          id: 'ma3',
          campaign_id: campaignId,
          file_name: 'Press_Release_Final.pdf',
          file_url: 'https://images.unsplash.com/photo-1586281380349-632531db7ed4?w=500&auto=format&fit=crop&q=60',
          file_type: 'pdf',
          file_size: 512000,
          created_at: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString()
        }
      ];
    }
    const { data, error } = await supabase
      .from('media_assets')
      .select('*')
      .eq('campaign_id', campaignId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  },

  uploadMediaAsset: async (workspaceId: string, campaignId: string | null, taskId: string | null, file: File, uploaderId: string, assetType: string = 'task_attachment') => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    
    const fileExt = file.name.split('.').pop() || 'tmp';
    
    // Import storageService to check and use cPanel if available
    const { storageService: storage } = await import('./storageService');
    
    let publicUrl = '';
    let filePath = '';
    
    if (storage.isCpanelStorageConfigured()) {
      let folderPath = `workspaces/${workspaceId}`;
      if (taskId) {
        folderPath = `tasks/${taskId}`;
      } else if (campaignId) {
        folderPath = `campaigns/${campaignId}`;
      }
      
      publicUrl = await storage.uploadToCpanel(file, folderPath);
      // We still need a reference path for DB
      filePath = `cpanel_upload_${Date.now()}`;
    } else {
      const fileName = generateSecureFileName(Date.now().toString(), fileExt);
      
      let folderPath = `${workspaceId}`;
      if (campaignId) folderPath += `/campaigns/${campaignId}`;
      if (taskId) folderPath += `/tasks/${taskId}`;
      
      filePath = `${folderPath}/${fileName}`;

      const { error: uploadError } = await supabase.storage
        .from('media-assets')
        .upload(filePath, file);

      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage
        .from('media-assets')
        .getPublicUrl(filePath);
        
      publicUrl = urlData.publicUrl;
    }

    const { data: assetData, error: assetError } = await supabase
      .from('media_assets')
      .insert([{
        workspace_id: workspaceId,
        campaign_id: campaignId,
        task_id: taskId,
        uploaded_by: uploaderId,
        file_name: file.name,
        file_url: publicUrl,
        storage_path: filePath,
        file_type: fileExt,
        mime_type: file.type,
        file_size: file.size,
        asset_type: assetType
      }])
      .select()
      .single();

    if (assetError) throw assetError;
    return assetData;
  },

  deleteMediaAsset: async (id: string, storagePath?: string, fileUrl?: string) => {
    if (!isSupabaseConfigured || !supabase) return;
    
    if (storagePath && storagePath.startsWith('cpanel_upload_')) {
      const { storageService: storage } = await import('./storageService');
      if (storage.isCpanelDeleteConfigured() && fileUrl) {
         await storage.deleteFromCpanel(fileUrl);
      }
    } else if (storagePath) {
      await supabase.storage.from('media-assets').remove([storagePath]).catch(console.error);
    }
    
    const { error } = await supabase
      .from('media_assets')
      .delete()
      .eq('id', id);
      
    if (error) throw error;
  },

  getTaskActivityLogs: async (taskId: string) => {
    if (!isSupabaseConfigured || !supabase) return [];
    const { data, error } = await supabase
      .from('activity_logs')
      .select('*, profiles(full_name, avatar_url, email)')
      .eq('entity_id', taskId)
      .eq('entity_type', 'task')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  },

  createActivityLog: async (workspaceId: string, actorId: string, entityId: string, action: string, metadata: any = {}) => {
    if (!isSupabaseConfigured || !supabase) return null;
    const { error } = await supabase
      .from('activity_logs')
      .insert([{
        workspace_id: workspaceId,
        actor_id: actorId,
        entity_type: 'task',
        entity_id: entityId,
        action,
        metadata
      }]);
    if (error) throw error;
  }
};
