import { refreshStorageUrl, parseSupabaseFile } from './storageFallback';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { cachedQuery, invalidateQueryCachePrefix } from '../lib/queryCache';
import { Task } from '../types';
import { mockTasks } from '../data/mockData';
import { notificationService } from './notificationService';
import { workflowAutomationService } from './workflowAutomationService';
import { campaignService } from './campaignService';

// Omit large HTML/Base64 `description`, `content_brief`, `caption`, `revision_notes` columns from multi-row list queries;
// `getTaskById` fetches full `select('*')` when opening a specific task drawer.
const TASK_LIST_COLUMNS =
  'id,workspace_id,campaign_id,parent_task_id,section_id,title,status,priority,approval_status,assignee_id,creator_id,reviewer_id,start_date,due_date,scheduled_at,published_at,position,content_type,channel,hashtags,archived,created_at,updated_at';

const TASK_STAGE_SUMMARY_COLUMNS = 'id,status,approval_status,assignee_id';
const MEDIA_ASSET_LIST_COLUMNS =
  'id,workspace_id,campaign_id,task_id,asset_type,file_name,file_url,thumbnail_url,storage_path,file_type,file_size,uploaded_by,created_at,updated_at';

export const taskService = {
  listTaskStageSummaries: async (workspaceId: string): Promise<Array<Pick<Task, 'id' | 'status' | 'approval_status' | 'assignee_id'>>> => {
    if (isSupabaseConfigured && supabase) {
      return cachedQuery(`tasks:summary:${workspaceId}`, async () => {
        const { data, error } = await supabase
          .from('content_tasks')
          .select(TASK_STAGE_SUMMARY_COLUMNS)
          .eq('workspace_id', workspaceId)
          .is('parent_task_id', null)
          .limit(500);

        if (error) throw error;
        return (data || []) as Array<Pick<Task, 'id' | 'status' | 'approval_status' | 'assignee_id'>>;
      }, 60_000);
    }
    return mockTasks
      .filter((t) => t.workspace_id === workspaceId)
      .map(({ id, status, approval_status, assignee_id }) => ({ id, status, approval_status, assignee_id }));
  },

  listTasks: async (workspaceId: string): Promise<Task[]> => {
    if (isSupabaseConfigured && supabase) {
      return cachedQuery(`tasks:ws:${workspaceId}`, async () => {
        const { data, error } = await supabase
          .from('content_tasks')
          .select(TASK_LIST_COLUMNS)
          .eq('workspace_id', workspaceId)
          .is('parent_task_id', null)
          .order('position', { ascending: true })
          .limit(500);

        if (error) throw error;
        return (data || []).map(t => ({...t, project_id: t.campaign_id}));
      }, 30_000);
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
      return cachedQuery('tasks:mine', async () => {
        // Try RPC first (migration 006 / 060), projecting lightweight columns via PostgREST
        const { data: rpcData, error: rpcError } = await supabase
          .rpc('get_my_assigned_tasks')
          .select(TASK_LIST_COLUMNS)
          .limit(200);

        if (!rpcError && rpcData) {
          return (rpcData as any[]).map(t => ({...t, project_id: t.campaign_id}));
        }

        // Fallback: query with OR filter
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return [];

        const { data, error } = await supabase
          .from('content_tasks')
          .select(TASK_LIST_COLUMNS)
          .or(`assignee_id.eq.${user.id},creator_id.eq.${user.id},reviewer_id.eq.${user.id}`)
          .order('created_at', { ascending: false })
          .limit(200);

        if (error) throw error;
        return (data || []).map(t => ({...t, project_id: t.campaign_id}));
      }, 30_000);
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
      return cachedQuery(`tasks:camp:${campaignId}`, async () => {
        const { data, error } = await supabase
          .from('content_tasks')
          .select(TASK_LIST_COLUMNS)
          .eq('campaign_id', campaignId)
          .is('parent_task_id', null)
          .order('position', { ascending: true })
          .limit(500);

        if (error) throw error;
        return (data || []).map(t => ({...t, project_id: t.campaign_id}));
      }, 30_000);
    }
    return mockTasks.filter(t => t.project_id === campaignId && !t.parent_task_id);
  },

  getSubtasks: async (taskId: string): Promise<Task[]> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('content_tasks')
        .select(TASK_LIST_COLUMNS)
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
      invalidateQueryCachePrefix('tasks:');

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
      invalidateQueryCachePrefix('tasks:');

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
        .select('storage_path, file_url, workspace_id')
        .eq('task_id', id);

      // 2. Delete files from storage using the API (Supabase prevents direct SQL deletion)
      if (assets && assets.length > 0) {
        const { storageService: storage } = await import('./storageService');
        const privateAssets = assets.filter(a => parseSupabaseFile(a.file_url)?.bucket === 'private-media');
        for (const asset of privateAssets) await storage.deleteFile(asset.file_url, asset.workspace_id);
        const cpanelAssets = assets.filter(a =>
          (a.storage_path && a.storage_path.startsWith('cpanel_upload_')) || storage.isCpanelFileUrl(a.file_url)
        );
        const supabasePaths = assets
          .filter(a => !cpanelAssets.includes(a) && !privateAssets.includes(a))
          .map(a => a.storage_path)
          .filter(Boolean) as string[];
        
        if (supabasePaths.length > 0) {
          await supabase.storage.from('media-assets').remove(supabasePaths);
        }
        
        if (cpanelAssets.length > 0 && storage.isCpanelDeleteConfigured()) {
          for (const asset of cpanelAssets) {
             if (asset.file_url && asset.workspace_id) await storage.deleteFromCpanel(asset.file_url, asset.workspace_id);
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
        throw new Error("Failed to delete task. Make sure you have permission (Creator/Assignee).");
      }
      invalidateQueryCachePrefix('tasks:');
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
      invalidateQueryCachePrefix('tasks:');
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

  /**
   * Batch fetches `blockedBy` dependencies across all task IDs in a campaign
   * using a single PostgREST `.in()` query instead of 2 * N per-task calls.
   */
  getDependenciesForTasks: async (taskIds: string[]): Promise<Array<{ id: string; task_id: string; depends_on_task_id: string }>> => {
    if (!isSupabaseConfigured || !supabase || taskIds.length === 0) return [];
    const results: Array<{ id: string; task_id: string; depends_on_task_id: string }> = [];
    const chunkSize = 150;
    for (let i = 0; i < taskIds.length; i += chunkSize) {
      const chunk = taskIds.slice(i, i + chunkSize);
      const { data, error } = await supabase
        .from('task_dependencies')
        .select('id, task_id, depends_on_task_id')
        .in('task_id', chunk);
      if (error) {
        console.error('Failed to batch fetch task dependencies:', error);
        continue;
      }
      if (Array.isArray(data)) {
        results.push(...data);
      }
    }
    return results;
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
      .select(MEDIA_ASSET_LIST_COLUMNS)
      .eq('task_id', taskId)
      .eq('asset_type', 'task_attachment')
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) throw error;
    return Promise.all((data || []).map(async asset => ({ ...asset, file_url: await refreshStorageUrl(asset.file_url), thumbnail_url: asset.thumbnail_url ? await refreshStorageUrl(asset.thumbnail_url) : asset.thumbnail_url })));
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
      .select(MEDIA_ASSET_LIST_COLUMNS)
      .eq('campaign_id', campaignId)
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) throw error;
    return Promise.all((data || []).map(async asset => ({ ...asset, file_url: await refreshStorageUrl(asset.file_url), thumbnail_url: asset.thumbnail_url ? await refreshStorageUrl(asset.thumbnail_url) : asset.thumbnail_url })));
  },

  uploadMediaAsset: async (workspaceId: string, campaignId: string | null, taskId: string | null, file: File, uploaderId: string, assetType: string = 'task_attachment', onProgress?: (percent: number) => void) => {
    if (!isSupabaseConfigured || !supabase) throw new Error('Supabase not configured');
    
    const fileExt = file.name.split('.').pop() || 'tmp';
    
    // Import storageService to check and use cPanel if available
    const { storageService: storage } = await import('./storageService');
    
    let resourcePath = 'assets';
    if (taskId) resourcePath = `tasks/${taskId}`;
    else if (campaignId) resourcePath = `campaigns/${campaignId}`;

    const { url: publicUrl, thumbnail_url: thumbnailUrl, storagePath } = await storage.uploadFile(file, workspaceId, resourcePath, onProgress);
    const filePath = storagePath || storage.getCpanelStoragePath(publicUrl) || `cpanel_upload_${Date.now()}`;

    let resolvedThumbnailUrl = thumbnailUrl !== publicUrl ? thumbnailUrl : null;
    if (!resolvedThumbnailUrl && fileExt.toLowerCase() === 'pdf') {
      try {
        const { renderPdfFileThumbnailFile } = await import('../utils/pdfThumbnail');
        const pdfThumbFile = await renderPdfFileThumbnailFile(file);
        if (pdfThumbFile) {
          const thumbUpload = await storage.uploadFile(pdfThumbFile, workspaceId, 'thumbnails');
          resolvedThumbnailUrl = thumbUpload.thumbnail_url || thumbUpload.url || null;
        }
      } catch (thumbErr) {
        console.warn('PDF thumbnail generation skipped:', thumbErr);
      }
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
        thumbnail_url: resolvedThumbnailUrl,
        storage_path: filePath,
        file_type: fileExt,
        mime_type: file.type,
        file_size: file.size,
        asset_type: assetType
      }])
      .select()
      .single();

    if (assetError) {
      await storage.deleteFile(publicUrl, workspaceId).catch(() => false);
      if (resolvedThumbnailUrl && resolvedThumbnailUrl !== publicUrl) {
        await storage.deleteFile(resolvedThumbnailUrl, workspaceId).catch(() => false);
      }
      throw assetError;
    }
    return assetData;
  },

  deleteMediaAsset: async (id: string, storagePath?: string, fileUrl?: string, thumbnailUrl?: string | null) => {
    if (!isSupabaseConfigured || !supabase) return;
    
    const { storageService: storage } = await import('./storageService');
    try {
      if (fileUrl && (parseSupabaseFile(fileUrl) || storage.isCpanelFileUrl(fileUrl))) {
        await storage.deleteFile(fileUrl).catch(e => console.warn('Storage delete warning:', e));
      } else if (storagePath) {
        await supabase.storage.from('media-assets').remove([storagePath]).catch(() => null);
        await supabase.storage.from('private-media').remove([storagePath]).catch(() => null);
      }
      if (thumbnailUrl && thumbnailUrl !== fileUrl && (parseSupabaseFile(thumbnailUrl) || storage.isCpanelFileUrl(thumbnailUrl))) {
        await storage.deleteFile(thumbnailUrl).catch(e => console.warn('Thumbnail delete warning:', e));
      }
    } catch (e) {
      console.warn('Non-fatal error cleaning storage file:', e);
    }

    const { error } = await supabase
      .from('media_assets')
      .delete()
      .eq('id', id);
      
    if (error) throw error;
  },

  updateMediaAssetName: async (id: string, newFileName: string) => {
    if (!isSupabaseConfigured || !supabase) return;
    const { error } = await supabase
      .from('media_assets')
      .update({ file_name: newFileName, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) throw error;
  },

  getTaskActivityLogs: async (taskId: string) => {
    if (!isSupabaseConfigured || !supabase) return [];
    const { data, error } = await supabase
      .from('activity_logs')
      .select('id, workspace_id, actor_id, entity_type, entity_id, action, metadata, created_at, profiles(full_name, avatar_url, email)')
      .eq('entity_id', taskId)
      .eq('entity_type', 'task')
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) throw error;
    return data || [];
  },

  getTaskActivityLogsPage: async (taskId: string, offset: number, limit: number) => {
    if (!isSupabaseConfigured || !supabase) return { data: [], hasMore: false, total: 0 };
    const { data, error, count } = await supabase
      .from('activity_logs')
      .select('id, workspace_id, actor_id, entity_type, entity_id, action, metadata, created_at, profiles(full_name, avatar_url, email)', { count: 'exact' })
      .eq('entity_id', taskId)
      .eq('entity_type', 'task')
      .order('created_at', { ascending: false })
      .range(offset, offset + limit);
    if (error) throw error;
    const logs = data || [];
    const total = typeof count === 'number' ? count : offset + logs.length;
    return { data: logs.slice(0, limit), hasMore: offset + limit < total || logs.length > limit, total };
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
