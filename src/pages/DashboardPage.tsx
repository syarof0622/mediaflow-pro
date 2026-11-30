import { useDemoStore } from '../store/demoStore';
import React, { useState, useEffect, useMemo } from 'react';
import { useAppStore } from '../store/appStore';
import { useAuthStore } from '../store/authStore';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { taskService } from '../services/taskService';
import { campaignService } from '../services/campaignService';
import { activityService } from '../services/activityService';
import { profileService } from '../services/profileService';
import { Task, Project, UserProfile } from '../types';
import { mockUsers } from '../data/mockData';
import { CheckCircle2, Clock, AlertCircle, TrendingUp, Calendar, MoreHorizontal, FolderKanban, Sparkles, AlertTriangle, Users, Loader2, Activity as ActivityIcon, LayoutDashboard } from 'lucide-react';
import { format, isToday, isPast, parseISO, isThisWeek, getDay } from 'date-fns';
import { formatDate } from '../lib/utils';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { SkeletonBlock } from '../components/layout/LoadingSkeleton';
import { useNavigate } from 'react-router-dom';

const MOCK_ACTIVITIES = [
  {
    id: 'act1',
    created_at: new Date(Date.now() - 15 * 60 * 1000).toISOString(),
    action: 'changed status to Published',
    entity_id: 't1',
    profiles: { full_name: 'Social Media Specialist', avatar_url: 'https://i.pravatar.cc/150?u=u3' }
  },
  {
    id: 'act2',
    created_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
    action: 'changed approval status to Review Requested',
    entity_id: 't2',
    profiles: { full_name: 'Graphic Designer', avatar_url: 'https://i.pravatar.cc/150?u=u2' }
  },
  {
    id: 'act3',
    created_at: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
    action: 'added a comment',
    entity_id: 't1',
    profiles: { full_name: 'PR Officer', avatar_url: 'https://i.pravatar.cc/150?u=u4' }
  },
  {
    id: 'act4',
    created_at: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
    action: 'created task "Design Launch Announcement"',
    entity_id: 't3',
    profiles: { full_name: 'Content Strategist', avatar_url: 'https://i.pravatar.cc/150?u=u1' }
  }
];

export function DashboardPage() {
  const navigate = useNavigate();
  const mockAppStore = useDemoStore();
  const { toggleAIPanel, setSelectedTask } = useAppStore();
  const { updateTask: updateLocalTask } = mockAppStore;
  const { profile, workspace, session, loading: authLoading, initialized: authInitialized } = useAuthStore();
  const isDemo = !isSupabaseConfigured;

  const currentUser = isDemo ? mockAppStore.currentUser : profile;
  const currentWorkspace = isDemo ? mockAppStore.currentWorkspace : workspace;

  const [tasks, setTasks] = useState<Task[]>(isDemo ? mockAppStore.tasks : []);
  const [projects, setProjects] = useState<Project[]>(isDemo ? mockAppStore.projects : []);
  const [users, setUsers] = useState<UserProfile[]>(isDemo ? mockUsers : []);
  const [activities, setActivities] = useState<any[]>(isDemo ? MOCK_ACTIVITIES : []);
  const [myAssignedTasks, setMyAssignedTasks] = useState<Task[]>([]);
  // Start loading=true until auth is ready AND data has been fetched
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isSeeding, setIsSeeding] = useState(false);
  const [dataFetched, setDataFetched] = useState(false);

  const addDays = (d: Date, days: number) => {
    const date = new Date(d);
    date.setDate(date.getDate() + days);
    return date.toISOString();
  };

  const subDays = (d: Date, days: number) => {
    const date = new Date(d);
    date.setDate(date.getDate() - days);
    return date.toISOString();
  };

  // Declared FIRST so handleSeedDemoData can reference it
  const fetchDashboardData = async (workspaceOverride?: any) => {
    if (isDemo) {
      setIsLoading(false);
      setDataFetched(true);
      return;
    }
    const ws = workspaceOverride || currentWorkspace;
    if (!ws) {
      // Auth not ready yet — keep loading, don't show empty state
      return;
    }
    try {
      setIsLoading(true);
      const [fetchedTasks, fetchedProjects, fetchedActivities, fetchedUsers, fetchedMyAssignedTasks] = await Promise.all([
        taskService.listTasks(ws.id),
        campaignService.listCampaigns(ws.id),
        activityService.listActivity(ws.id),
        profileService.getProfiles(),
        taskService.listMyAssignedTasks()
      ]);
      setTasks(fetchedTasks);
      setProjects(fetchedProjects);
      setActivities(fetchedActivities);
      setUsers(fetchedUsers || []);
      setMyAssignedTasks(fetchedMyAssignedTasks);
      setError(null);
    } catch (err) {
      console.error('Failed to load dashboard data:', err);
      setError('Failed to load dashboard data. Please try again.');
    } finally {
      setIsLoading(false);
      setDataFetched(true);
    }
  };

  const handleSeedDemoData = async () => {
    if (isDemo || !supabase) return;
    try {
      setIsSeeding(true);
      setError(null);

      // Get authenticated user
      const user = session?.user || (await supabase.auth.getUser()).data.user;
      if (!user) throw new Error("No authenticated user found. Please log in.");

      // Use profile from authStore, or fetch it
      let activeProfile = profile;
      if (!activeProfile) {
        const { data: existingProf } = await supabase
          .from('profiles').select('*').eq('id', user.id).maybeSingle();
        if (existingProf) {
          activeProfile = existingProf;
        } else {
          const { data: newProf, error: profErr } = await supabase
            .from('profiles')
            .insert([{ id: user.id, email: user.email, full_name: user.email?.split('@')[0] || 'User', role: 'owner' }])
            .select().single();
          if (profErr) throw profErr;
          activeProfile = newProf;
        }
      }

      // Use workspace from authStore. If not loaded yet, wait for re-init and try again.
      let activeWorkspace = currentWorkspace;
      if (!activeWorkspace) {
        // Re-initialize to try loading workspace again
        await useAuthStore.getState().initialize();
        activeWorkspace = useAuthStore.getState().workspace;
      }

      if (!activeWorkspace) {
        throw new Error(
          "No workspace found. Please contact support or refresh the page and try again. " +
          "If this is your first login, the workspace will be created automatically on next reload."
        );
      }

      // Check if campaigns already exist — if so, skip seeding and just reload
      const { data: existingCampaigns } = await supabase
        .from('campaigns')
        .select('id')
        .eq('workspace_id', activeWorkspace.id);
      
      if (existingCampaigns && existingCampaigns.length > 0) {
        // Data already exists, just reload
        await fetchDashboardData(activeWorkspace);
        return;
      }

      // 1. Create default campaigns
      const campaignTemplates = [
        {
          name: 'Madrasah Awareness Campaign',
          description: 'Promoting excellence and global standards in education.',
          status: 'In Progress',
          health: 'On track',
          priority: 'High',
          privacy: 'Public workspace',
          color: '#4F46E5',
          icon: 'Megaphone',
          start_date: subDays(new Date(), 5).substring(0, 10),
          due_date: addDays(new Date(), 14).substring(0, 10),
          progress: 45
        },
        {
          name: 'Student Achievement Publication',
          description: 'Highlighting national and international award winners.',
          status: 'In Progress',
          health: 'At risk',
          priority: 'High',
          privacy: 'Team only',
          color: '#F59E0B',
          icon: 'Award',
          start_date: subDays(new Date(), 2).substring(0, 10),
          due_date: addDays(new Date(), 5).substring(0, 10),
          progress: 25
        },
        {
          name: 'Event Documentation Week',
          description: 'Media gathering, graduation coverage, and photos archive.',
          status: 'In Progress',
          health: 'On track',
          priority: 'Medium',
          privacy: 'Private',
          color: '#10B981',
          icon: 'Camera',
          start_date: subDays(new Date(), 1).substring(0, 10),
          due_date: addDays(new Date(), 2).substring(0, 10),
          progress: 80
        },
        {
          name: 'Policy Socialization Campaign',
          description: 'Announcements and Q&A explaining the new education standards.',
          status: 'Planning',
          health: 'Off track',
          priority: 'Urgent',
          privacy: 'Public workspace',
          color: '#EF4444',
          icon: 'FileText',
          start_date: subDays(new Date(), 10).substring(0, 10),
          due_date: subDays(new Date(), 1).substring(0, 10),
          progress: 10
        }
      ];

      const insertedCampaigns: any[] = [];
      for (const t of campaignTemplates) {
        const { data, error } = await supabase
          .from('campaigns')
          .insert([{
            ...t,
            workspace_id: activeWorkspace.id,
            owner_id: activeProfile.id
          }])
          .select()
          .single();
        if (error) throw error;
        insertedCampaigns.push(data);
      }

      // 2. Create sections for each campaign
      const sectionsList = ['Idea', 'Draft', 'In Design', 'In Review', 'Scheduled', 'Published'];
      const campaignSections: Record<string, any[]> = {};

      for (const campaign of insertedCampaigns) {
        campaignSections[campaign.id] = [];
        for (let i = 0; i < sectionsList.length; i++) {
          const { data, error } = await supabase
            .from('sections')
            .insert([{
              workspace_id: activeWorkspace.id,
              campaign_id: campaign.id,
              name: sectionsList[i],
              position: i
            }])
            .select()
            .single();
          if (error) throw error;
          campaignSections[campaign.id].push(data);
        }
      }

      // 3. Create content tasks
      const taskTemplates = [
        {
          campaignIdx: 0,
          sectionName: 'In Design',
          title: 'Shoot Interview with Principal',
          description: 'Schedule a 1-hour session to record the principal explaining future plans.',
          priority: 'High',
          channel: 'YouTube',
          content_type: 'Long Video',
          status: 'In Design',
          approval_status: 'Draft',
          due_days: 5
        },
        {
          campaignIdx: 0,
          sectionName: 'In Review',
          title: 'Instagram Carousel: Enrollment Info',
          description: 'Draft designs covering tuition, keys dates, and major courses.',
          priority: 'Medium',
          channel: 'Instagram',
          content_type: 'Carousel',
          status: 'In Review',
          approval_status: 'Review Requested',
          due_days: 2
        },
        {
          campaignIdx: 0,
          sectionName: 'Idea',
          title: 'Draft Press Release: International Accreditation',
          description: 'Prepare announcements for regional news portals.',
          priority: 'Medium',
          channel: 'Press Release',
          content_type: 'Press Release',
          status: 'Idea',
          approval_status: 'Draft',
          due_days: 10
        },
        {
          campaignIdx: 0,
          sectionName: 'Published',
          title: 'TikTok: A Day in the Life of a Student',
          description: 'Short dynamic tour of classrooms and laboratories.',
          priority: 'Low',
          channel: 'TikTok',
          content_type: 'Short Video',
          status: 'Published',
          approval_status: 'Published',
          due_days: -2
        },
        {
          campaignIdx: 1,
          sectionName: 'Draft',
          title: 'Highlight National Science Olympiad Winner',
          description: 'Write caption and get high-res photos from the ceremony.',
          priority: 'High',
          channel: 'Instagram',
          content_type: 'Feed Post',
          status: 'Draft',
          approval_status: 'Draft',
          due_days: 3
        },
        {
          campaignIdx: 1,
          sectionName: 'In Review',
          title: 'Post Winner Announcement Video',
          description: 'Edit short snippets from awards day and publish.',
          priority: 'High',
          channel: 'TikTok',
          content_type: 'Reel',
          status: 'In Review',
          approval_status: 'Needs Revision',
          due_days: -1
        },
        {
          campaignIdx: 2,
          sectionName: 'Published',
          title: 'Upload Graduation Day Photo Album',
          description: 'Upload full drive link to main community folders.',
          priority: 'Medium',
          channel: 'Website',
          content_type: 'Photo Documentation',
          status: 'Published',
          approval_status: 'Published',
          due_days: -2
        }
      ];

      const insertedTasks: any[] = [];
      for (const t of taskTemplates) {
        const campaign = insertedCampaigns[t.campaignIdx];
        const sections = campaignSections[campaign.id];
        const section = sections.find(s => s.name === t.sectionName) || sections[0];

        const { data, error } = await supabase
          .from('content_tasks')
          .insert([{
            workspace_id: activeWorkspace.id,
            campaign_id: campaign.id,
            section_id: section.id,
            title: t.title,
            description: t.description,
            status: t.status,
            priority: t.priority,
            channel: t.channel,
            content_type: t.content_type,
            approval_status: t.approval_status,
            assignee_id: activeProfile.id,
            creator_id: activeProfile.id,
            start_date: subDays(new Date(), 1).substring(0, 10),
            due_date: (t.due_days >= 0 ? addDays(new Date(), t.due_days) : subDays(new Date(), Math.abs(t.due_days))).substring(0, 10),
            position: insertedTasks.length
          }])
          .select()
          .single();
        if (error) throw error;
        insertedTasks.push(data);
      }

      // 4. Create Activity Logs
      const activityLogs = [
        {
          workspace_id: activeWorkspace.id,
          actor_id: activeProfile.id,
          entity_type: 'task',
          entity_id: insertedTasks[3].id,
          action: 'changed status to Published',
          created_at: subDays(new Date(), 2)
        },
        {
          workspace_id: activeWorkspace.id,
          actor_id: activeProfile.id,
          entity_type: 'task',
          entity_id: insertedTasks[1].id,
          action: 'changed approval status to Review Requested',
          created_at: subDays(new Date(), 1)
        },
        {
          workspace_id: activeWorkspace.id,
          actor_id: activeProfile.id,
          entity_type: 'task',
          entity_id: insertedTasks[5].id,
          action: 'changed approval status to Needs Revision',
          created_at: subDays(new Date(), 1)
        },
        {
          workspace_id: activeWorkspace.id,
          actor_id: activeProfile.id,
          entity_type: 'task',
          entity_id: insertedTasks[6].id,
          action: 'changed status to Published',
          created_at: subDays(new Date(), 2)
        }
      ];

      const { error: actErr } = await supabase.from('activity_logs').insert(activityLogs);
      if (actErr) throw actErr;

      // Re-initialize auth store to populate the new workspace throughout the app
      await useAuthStore.getState().initialize();

      // Reload dashboard with the active workspace
      await fetchDashboardData(activeWorkspace);
    } catch (err) {
      console.error(err);
      setError('Failed to seed demo data: ' + (err as any)?.message || String(err));
    } finally {
      setIsSeeding(false);
    }
  };

  useEffect(() => {
    if (isDemo) {
      setIsLoading(false);
      setDataFetched(true);
      return;
    }
    // Wait for auth to finish initializing
    if (!authInitialized) return;
    
    if (!currentWorkspace) {
      // Auth done but no workspace — show empty state
      setIsLoading(false);
      setDataFetched(true);
      return;
    }

    fetchDashboardData();

    // Subscribe to task changes in real time (only for this workspace)
    let channel: any = null;
    let fetchTimeout: any = null;
    
    if (supabase && currentWorkspace?.id) {
      channel = supabase
        .channel(`dashboard-tasks-${currentWorkspace.id}-${Math.random().toString(36).substring(7)}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'content_tasks',
            filter: `workspace_id=eq.${currentWorkspace.id}`
          },
          () => {
            // Debounce the fetch to avoid spamming the database
            if (fetchTimeout) clearTimeout(fetchTimeout);
            fetchTimeout = setTimeout(() => {
              fetchDashboardData();
            }, 2000);
          }
        )
        .subscribe();
    }

    const handleCreated = () => {
      fetchDashboardData();
    };
    document.addEventListener('task-created', handleCreated);
    return () => {
      if (channel) supabase.removeChannel(channel);
      document.removeEventListener('task-created', handleCreated);
    };
  }, [currentWorkspace?.id, isDemo, authInitialized]);

  const handleUpdateTask = async (taskId: string, updates: Partial<Task>) => {
     if (isDemo) {
        updateLocalTask(taskId, updates);
        setTasks(prev => prev.map(t => t.id === taskId ? { ...t, ...updates } : t));
     } else {
        // Optimistic UI
        setTasks(prev => prev.map(t => t.id === taskId ? { ...t, ...updates } : t));
        setMyAssignedTasks(prev => prev.map(t => t.id === taskId ? { ...t, ...updates } : t));
        try {
           await taskService.updateTask(taskId, updates);
        } catch (err) {
           console.error("Update failed", err);
           fetchDashboardData(); // Revert
        }
     }
  };

  // "Open" means still in progress: not yet scheduled or published. Every widget uses this one definition.
  const isOpenTask = (t: Task) => t.status !== 'Published' && t.status !== 'Scheduled';

  // get_my_assigned_tasks is cross-workspace by design, but the dashboard is workspace-scoped.
  const myTasks = useMemo(() => {
    if (!currentUser) return [];
    const source = isDemo ? tasks : myAssignedTasks;
    return source.filter(t =>
      t.assignee_id === currentUser.id &&
      (!currentWorkspace?.id || !t.workspace_id || t.workspace_id === currentWorkspace.id)
    );
  }, [tasks, myAssignedTasks, isDemo, currentUser, currentWorkspace?.id]);

  const myOpenTasks = useMemo(() => myTasks.filter(isOpenTask), [myTasks]);
  
  const totalTasksCount = tasks.length;
  
  const overdueTasksCount = useMemo(() => {
    return tasks.filter(t => 
      t.due_date && 
      isPast(parseISO(t.due_date)) && 
      !isToday(parseISO(t.due_date)) && 
      isOpenTask(t)
    ).length;
  }, [tasks]);

  const todayCount = useMemo(() => {
    return tasks.filter(t => 
      t.due_date && 
      isToday(parseISO(t.due_date)) && 
      isOpenTask(t)
    ).length;
  }, [tasks]);

  const pendingApprovalCount = useMemo(() => {
    return tasks.filter(t => 
      t.approval_status === 'Review Requested' || 
      t.status === 'In Review'
    ).length;
  }, [tasks]);

  const activeProjects = useMemo(() => {
    return projects.filter(p => 
      !p.archived &&
      p.status !== 'Archived' &&
      p.status !== 'Completed'
    );
  }, [projects]);
  const activeProjectsCount = activeProjects.length;

  const overdueRevisionsCount = useMemo(() => {
    return tasks.filter(t => t.approval_status === 'Needs Revision').length;
  }, [tasks]);

  const openTasksCount = useMemo(() => tasks.filter(isOpenTask).length, [tasks]);

  const getCampaignMembers = (campaignId: string) => {
    const assigneeIds = Array.from(
      new Set(
        tasks
          .filter(t => t.project_id === campaignId && t.assignee_id)
          .map(t => t.assignee_id)
      )
    );
    return users.filter(u => assigneeIds.includes(u.id));
  };

  const chartData = useMemo(() => {
    const days = [
      { name: 'Sun', completed: 0 },
      { name: 'Mon', completed: 0 },
      { name: 'Tue', completed: 0 },
      { name: 'Wed', completed: 0 },
      { name: 'Thu', completed: 0 },
      { name: 'Fri', completed: 0 },
      { name: 'Sat', completed: 0 }
    ];
    
    // Process activity logs for published transitions
    activities.forEach(activity => {
      if (activity.action && (
        activity.action.includes('status to Published') || 
        activity.action.includes('approval status to Published') || 
        activity.action.toLowerCase().includes('published')
      )) {
        try {
          const d = parseISO(activity.created_at);
          if (isThisWeek(d, { weekStartsOn: 1 })) {
            days[getDay(d)].completed += 1;
          }
        } catch (e) {
          console.error(e);
        }
      }
    });
    
    // Fallback using published tasks if activity logs are empty
    const activityCount = days.reduce((sum, d) => sum + d.completed, 0);
    if (activityCount === 0) {
      tasks.forEach(t => {
        if (t.status === 'Published' && t.due_date) {
          try {
            const d = parseISO(t.due_date);
            if (isThisWeek(d, { weekStartsOn: 1 })) {
              days[getDay(d)].completed += 1;
            }
          } catch (e) {
            console.error(e);
          }
        }
      });
    }
    
    if (isDemo) {
       return [
         { name: 'Mon', completed: 4 },
         { name: 'Tue', completed: 3 },
         { name: 'Wed', completed: 7 },
         { name: 'Thu', completed: 5 },
         { name: 'Fri', completed: 8 },
         { name: 'Sat', completed: 1 },
         { name: 'Sun', completed: 0 },
       ];
    }
    
    const shifted = [...days.slice(1), days[0]];
    return shifted;
  }, [activities, tasks, isDemo]);

  // The stat card and the chart describe the same thing, so they share one number.
  const publishedThisWeekCount = useMemo(
    () => chartData.reduce((sum, d) => sum + d.completed, 0),
    [chartData]
  );
  // chartData runs Monday to Sunday.
  const todayChartIndex = (new Date().getDay() + 6) % 7;
  const greeting = (() => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 18) return 'Good afternoon';
    return 'Good evening';
  })();

  // Show skeleton while auth is loading OR data is being fetched
  if (isLoading || (!authInitialized && !isDemo)) {
    return <DashboardSkeleton />;
  }

  if (error) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 h-full min-h-[500px]">
         <div className="text-rose-500 mb-4"><AlertTriangle size={40} /></div>
         <p className="text-slate-800 dark:text-white font-bold text-lg mb-2">Error Loading Dashboard</p>
         <p className="text-slate-500 mb-6 text-sm max-w-xs text-center">{error}</p>
         <div className="flex gap-3">
           <button type="button" 
             onClick={() => { setError(null); fetchDashboardData(); }}
             className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold transition-all shadow-sm cursor-pointer"
           >
             Try Again
           </button>
           {!isDemo && (
             <button type="button" 
               onClick={() => { setError(null); setDataFetched(false); setIsLoading(true); useAuthStore.getState().initialize().then(() => fetchDashboardData()); }}
               className="px-5 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 rounded-xl font-semibold transition-all shadow-sm cursor-pointer hover:bg-slate-50"
             >
               Reload Auth
             </button>
           )}
         </div>
      </div>
    );
  }

  // Only show empty state after data has been fetched AND workspace exists
  const isWorkspaceEmpty = dataFetched && tasks.length === 0 && projects.length === 0;
  const noWorkspaceFound = dataFetched && !currentWorkspace;

  // If no workspace found after auth loaded, show setup screen (don't try to seed)
  if (noWorkspaceFound) {
    return (
      <div className="p-4 sm:p-8 max-w-[1400px] mx-auto h-full min-h-[calc(100vh-64px)] flex flex-col items-center justify-center">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 rounded-3xl p-8 text-center shadow-sm border border-slate-200 dark:border-slate-800">
           <div className="w-16 h-16 bg-amber-50 dark:bg-amber-900/40 text-amber-500 rounded-2xl flex items-center justify-center mx-auto mb-6">
              <AlertTriangle size={32} />
           </div>
           <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-3">No Workspace Found</h2>
           <p className="text-slate-500 dark:text-slate-400 mb-8">We couldn't load your workspace. Please refresh the page, or sign out and sign in again.</p>
           <div className="space-y-3">
             <button type="button" 
               onClick={() => { window.location.reload(); }}
               className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold transition-all shadow-sm cursor-pointer"
             >
               Refresh Page
             </button>
           </div>
        </div>
      </div>
    );
  }

  if (isWorkspaceEmpty) {
    return (
      <div className="p-4 sm:p-8 max-w-[1400px] mx-auto space-y-6 h-full min-h-[calc(100vh-64px)] flex flex-col items-center justify-center">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 rounded-3xl p-8 text-center shadow-sm border border-slate-200 dark:border-slate-800 animate-in fade-in duration-300">
           <div className="w-16 h-16 bg-indigo-50 dark:bg-indigo-900/40 text-indigo-500 rounded-2xl flex items-center justify-center mx-auto mb-6 animate-bounce">
              <Sparkles size={32} />
           </div>
           <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-3">Welcome to your Dashboard</h2>
           <p className="text-slate-500 dark:text-slate-400 mb-8">Your workspace is currently empty. Get started by seeding demo campaigns or creating your first campaign manually.</p>
           <div className="space-y-3">
             {!isDemo && (
               <button type="button" 
                 onClick={handleSeedDemoData}
                 disabled={isSeeding}
                 className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
               >
                 {isSeeding ? (
                   <>
                     <Loader2 size={18} className="animate-spin" /> Seeding workspace...
                   </>
                 ) : (
                   <>
                     <Sparkles size={18} /> Seed Demo Campaigns
                   </>
                 )}
               </button>
             )}
             <button type="button" 
               onClick={() => navigate('/projects')}
               className="w-full py-3 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold transition-colors shadow-sm cursor-pointer"
             >
               Create a Campaign Manually
             </button>
           </div>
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
              <LayoutDashboard size={18} className="text-white" />
            </div>
            Media Dashboard
          </h1>
          <p className="text-slate-500 dark:text-slate-400 text-xs mt-1.5 ml-[46px]">
            Here is what's happening across your media team today.
          </p>
        </div>
      </div>

      <div className="mobile-content-stream flex-1 overflow-y-auto w-full px-4 sm:px-6 py-4 sm:py-6 space-y-4 sm:space-y-6 pb-24 sm:pb-10 overflow-x-hidden">

      {/* Top Section - Hero & Primary Stats */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
        
        {/* Hero Card */}
        <div className="mobile-editorial-brief lg:col-span-7 rounded-2xl sm:rounded-3xl bg-white sm:bg-slate-900 dark:bg-slate-950 p-5 sm:p-10 text-slate-950 sm:text-white shadow-sm sm:shadow-xl relative overflow-hidden group min-h-[220px] sm:min-h-[340px] flex flex-col justify-between border border-slate-200 sm:border-slate-800">
           {/* Background Effects */}
           
           <div className="relative z-10 flex flex-col h-full justify-between flex-1">
              <div>
                <div className="mobile-brief-label inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg sm:rounded-full sm:bg-slate-800/60 border sm:border-slate-700/50 text-[10px] sm:text-xs font-semibold backdrop-blur-md mb-4 sm:mb-6 sm:text-slate-300">
                  <Calendar size={14} className="text-indigo-400" />
                  {format(new Date(), 'EEEE, MMMM do')}
                </div>
                <h2 className="text-2xl sm:text-4xl font-semibold sm:font-extrabold mb-1.5 sm:mb-2 tracking-[-0.04em] text-slate-950 sm:text-white dark:text-white">
                  {greeting}, {currentUser?.full_name?.split(' ')[0] || 'Member'}
                </h2>
                <p className="text-slate-600 sm:text-slate-400 max-w-md text-sm sm:text-base leading-relaxed mb-5 sm:mb-6 line-clamp-2 sm:line-clamp-none dark:text-slate-400">
                  Your team is running <strong className="text-slate-950 sm:text-white font-semibold dark:text-white">{activeProjectsCount} active campaigns</strong> with <strong className="text-slate-950 sm:text-white font-semibold dark:text-white">{totalTasksCount} total tasks</strong>. Here's your briefing for today.
                </p>

                {/* Mini Stat Cards */}
                <div className="hidden sm:flex flex-wrap gap-3 mb-8">
                  <div className="bg-slate-800/50 border border-slate-700/50 rounded-2xl px-3 sm:px-4 py-2 sm:py-3 flex items-center gap-2 sm:gap-3 backdrop-blur-md shadow-sm">
                    <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-indigo-500/20 flex items-center justify-center text-indigo-400">
                      <Calendar size={16} className="sm:w-[18px] sm:h-[18px]" />
                    </div>
                    <div>
                      <p className="text-xs text-slate-400 font-medium uppercase tracking-wider mb-0.5">Due Today</p>
                      <p className="text-lg font-bold text-white leading-none">{todayCount} Tasks</p>
                    </div>
                  </div>

                  <div className="bg-slate-800/50 border border-slate-700/50 rounded-2xl px-3 sm:px-4 py-2 sm:py-3 flex items-center gap-2 sm:gap-3 backdrop-blur-md shadow-sm">
                    <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-rose-500/20 flex items-center justify-center text-rose-400">
                      <AlertCircle size={16} className="sm:w-[18px] sm:h-[18px]" />
                    </div>
                    <div>
                      <p className="text-xs text-slate-400 font-medium uppercase tracking-wider mb-0.5">Overdue</p>
                      <p className="text-lg font-bold text-white leading-none">{overdueTasksCount} Tasks</p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2.5 sm:gap-3 mt-auto">
                <button type="button" 
                  onClick={(e) => { e.stopPropagation(); navigate('/my-tasks'); }}
                  className="bg-slate-950 sm:bg-indigo-600 hover:bg-slate-800 sm:hover:bg-indigo-500 text-white px-3 sm:px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all shadow-sm flex items-center justify-center gap-1.5 sm:gap-2 active:scale-95 cursor-pointer z-20 relative"
                >
                  <Sparkles size={14} className="sm:w-[16px] sm:h-[16px] text-indigo-200"/> Plan my day
                </button>
                <button type="button" 
                  onClick={(e) => { e.stopPropagation(); navigate('/projects'); }} 
                  className="bg-white sm:bg-slate-800 hover:bg-slate-50 sm:hover:bg-slate-700 text-slate-900 sm:text-white border border-slate-300 sm:border-slate-700 px-3 sm:px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer z-20 relative shadow-sm dark:bg-slate-800 dark:text-white dark:border-slate-700"
                >
                  View Campaigns
                </button>
              </div>
           </div>
        </div>

        {/* Actionable 6 Stats Column */}
        <div className="lg:col-span-5 min-w-0 flex flex-col gap-3 sm:gap-6">
           <div className="grid grid-flow-col auto-cols-[72%] snap-x snap-mandatory overflow-x-auto sm:grid-flow-row sm:auto-cols-auto sm:grid-cols-2 sm:overflow-visible gap-3 sm:gap-4 flex-1 pb-1 sm:pb-0">
             <StatBox title="Content Due Today" value={todayCount} icon={Calendar} color="amber" />
             <StatBox title="Pending Approvals" value={pendingApprovalCount} icon={Clock} color="indigo" />
             <StatBox title="Active Campaigns" value={activeProjectsCount} icon={FolderKanban} color="blue" />
             <StatBox title="Published This Week" value={publishedThisWeekCount} icon={CheckCircle2} color="emerald" />
             <StatBox title="Needs Revision" value={overdueRevisionsCount} icon={AlertCircle} color="rose" />
             <StatBox title="Open Tasks" value={openTasksCount} icon={Users} color="purple" />
           </div>
        </div>
      </div>

      {/* Middle Section - Tasks & Insights */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
        
        {/* My Priorities */}
        <div className="mobile-section-card lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl sm:rounded-3xl shadow-sm flex flex-col overflow-hidden">
            <div className="p-4 sm:p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h2 className="font-semibold text-base sm:text-lg flex items-center gap-2 text-slate-900 dark:text-white">
                <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-900/40 text-indigo-600 flex items-center justify-center"><CheckCircle2 size={18}/></div>
                My Assignments
              </h2>
              <button type="button" onClick={(e) => { e.stopPropagation(); navigate('/my-tasks'); }} className="text-sm font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/30 dark:hover:bg-indigo-900/50 px-3 py-1.5 rounded-lg transition-colors cursor-pointer relative z-20 pointer-events-auto">View All</button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 h-[250px] sm:h-[400px]">
              <div className="space-y-1.5">
                {myOpenTasks.slice(0, 6).map(task => {
                  const isOverdue = task.due_date && isPast(parseISO(task.due_date)) && !isToday(parseISO(task.due_date));
                  const isDueToday = task.due_date && isToday(parseISO(task.due_date));
                  return (
                  <div key={task.id} onClick={() => setSelectedTask(task.id)} className="p-3 sm:p-4 rounded-2xl flex items-center gap-3 sm:gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors group cursor-pointer border border-transparent hover:border-slate-100 dark:hover:border-slate-700/50">
                    <button type="button" 
                      onClick={(e) => { e.stopPropagation(); handleUpdateTask(task.id, { status: 'Published' }); }}
                      className="flex-shrink-0 w-6 h-6 rounded-full border-2 border-slate-300 dark:border-slate-600 flex items-center justify-center text-transparent hover:border-emerald-500 hover:text-emerald-500 transition-colors group-hover:bg-white dark:group-hover:bg-slate-800"
                    >
                      <CheckCircle2 size={16} strokeWidth={3} />
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{task.title}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-[11px] font-medium text-slate-500">
                        <span className="flex items-center gap-1 max-w-[120px] truncate bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md">
                           <FolderKanban size={10} className="text-indigo-500"/>
                           {projects.find(p => p.id === task.project_id)?.name || 'Campaign'}
                        </span>
                        {task.due_date && (
                          <span className={`flex items-center gap-1 ${isOverdue ? 'text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-900/20 px-2 py-0.5 rounded-md' : isDueToday ? 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 px-2 py-0.5 rounded-md' : ''}`}>
                            <Clock size={12} />
                            {isOverdue ? 'Overdue' : format(parseISO(task.due_date), 'MMM d')}
                          </span>
                        )}
                        {task.priority === 'High' || task.priority === 'Urgent' ? (
                           <span className="text-rose-600 dark:text-rose-400 flex items-center gap-1"><AlertTriangle size={12}/> {task.priority}</span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                )})}
                {myOpenTasks.length === 0 && (
                  <div className="h-full flex flex-col items-center justify-center text-center p-8 text-slate-500">
                    <div className="w-16 h-16 bg-slate-100 dark:bg-slate-800 rounded-full flex items-center justify-center mb-4">
                      <CheckCircle2 size={32} className="text-slate-300" />
                    </div>
                    <p className="font-medium text-slate-900 dark:text-slate-100">You're all caught up!</p>
                    <p className="text-sm mt-1">Enjoy the rest of your day, or pick up a new content task.</p>
                  </div>
                )}
              </div>
            </div>
        </div>

        {/* Right Column - Productivity & Recent Activity */}
        <div className="lg:col-span-5 flex flex-col gap-4 sm:gap-6">
          
          {/* Productivity Chart */}
          <div className="mobile-section-card border border-slate-200 dark:border-slate-800 rounded-2xl sm:rounded-3xl p-4 sm:p-6 bg-white dark:bg-slate-900 shadow-sm flex flex-col h-[240px] sm:h-[260px]">
               <div className="flex items-center justify-between mb-4">
                  <h2 className="font-semibold text-base sm:text-lg flex items-center gap-2 text-slate-900 dark:text-white">
                    <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-900/40 text-emerald-600 flex items-center justify-center"><TrendingUp size={18}/></div>
                    Content Published
                  </h2>
                  <span className="text-xs font-semibold text-slate-400 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-full">This Week</span>
               </div>
               <div className="flex-1 min-h-[160px]">
                 <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 400, height: 160 }}>
                    <BarChart data={chartData} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#94A3B8" opacity={0.25} />
                      <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#94A3B8' }} dy={10} />
                      <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#94A3B8' }} />
                      <Tooltip cursor={{fill: '#94A3B8', opacity: 0.15}} contentStyle={{ borderRadius: '12px', border: 'none', backgroundColor: '#0F172A', color: '#F8FAFC', padding: '8px 12px' }} itemStyle={{ color: '#F8FAFC' }} labelStyle={{ color: '#94A3B8' }} />
                      <Bar dataKey="completed" radius={[6, 6, 0, 0]} maxBarSize={40}>
                        {chartData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={index === todayChartIndex ? '#4F46E5' : '#818CF8'} opacity={index === todayChartIndex ? 1 : 0.6} />
                        ))}
                      </Bar>
                    </BarChart>
                 </ResponsiveContainer>
               </div>
          </div>

          {/* Recent Activity */}
          <div className="mobile-section-card border border-slate-200 dark:border-slate-800 rounded-2xl sm:rounded-3xl p-4 sm:p-6 bg-white dark:bg-slate-900 shadow-sm flex flex-col h-[240px] sm:h-[260px]">
            <h2 className="font-semibold text-base sm:text-lg flex items-center gap-2 text-slate-900 dark:text-white mb-4">
              <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-900/40 text-indigo-600 flex items-center justify-center"><ActivityIcon size={18}/></div>
              Recent Activity
            </h2>
            <div className="flex-1 overflow-y-auto space-y-4 pr-1 scrollbar-thin">
              {activities.slice(0, 5).map(activity => (
                <div key={activity.id} className="flex gap-3 text-xs leading-normal items-start border-b border-slate-100 dark:border-slate-800/80 pb-2.5 last:border-0 last:pb-0">
                  <div className="w-8 h-8 rounded-full bg-indigo-100 dark:bg-indigo-950 overflow-hidden flex items-center justify-center text-[10px] font-bold text-indigo-600 dark:text-indigo-300 flex-shrink-0 border border-slate-100 dark:border-slate-800">
                    {activity.profiles?.avatar_url ? (
                      <img src={activity.profiles.avatar_url} alt="actor" className="w-full h-full object-cover" />
                    ) : (
                      <span>{activity.profiles?.full_name?.substring(0, 2)?.toUpperCase() || 'U'}</span>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-slate-700 dark:text-slate-300 font-medium">
                      <strong className="text-slate-900 dark:text-white font-semibold">{activity.profiles?.full_name || 'Someone'}</strong> {activity.action}
                    </p>
                    <span className="text-[10px] text-slate-400 block mt-0.5">{formatDate(activity.created_at)}</span>
                  </div>
                </div>
              ))}
              {activities.length === 0 && (
                <div className="h-full flex flex-col items-center justify-center text-center text-slate-400 italic text-xs py-8">
                  No recent activities recorded.
                </div>
              )}
            </div>
          </div>
          
        </div>
      </div>

      {/* Bottom Section - Active Campaigns */}
      <div className="mobile-section-card border border-slate-200 dark:border-slate-800 rounded-2xl sm:rounded-3xl bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
          <div className="p-4 sm:p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
            <h2 className="font-semibold text-base sm:text-lg flex items-center gap-2 text-slate-900 dark:text-white">
               <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-900/40 text-blue-600 flex items-center justify-center"><FolderKanban size={18}/></div>
               Active Campaigns
            </h2>
            <button type="button" onClick={(e) => { e.stopPropagation(); navigate('/projects'); }} className="text-xs sm:text-sm font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors bg-slate-50 dark:bg-slate-800 px-3 sm:px-4 py-2 rounded-lg cursor-pointer relative z-20 pointer-events-auto"><span className="sm:hidden">View all</span><span className="hidden sm:inline">View Campaigns</span></button>
          </div>
          <div className="p-4 sm:p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
            {activeProjects.slice(0, 4).map(project => (
              <div onClick={() => navigate('/projects/' + project.id)} key={project.id} className="group p-5 rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700/50 hover:shadow-lg transition-all cursor-pointer bg-white dark:bg-slate-900 flex flex-col justify-between h-48 relative overflow-hidden">
                <div className="absolute top-0 right-0 w-24 h-24 bg-slate-50 dark:bg-slate-800 rounded-bl-full -mr-4 -mt-4 opacity-50 transition-transform group-hover:scale-110"></div>
                <div>
                   <div className="flex items-start justify-between mb-4">
                     <div className="w-10 h-10 rounded-xl flex items-center justify-center shadow-sm" style={{ backgroundColor: `${project.color || '#6366f1'}15`, color: project.color || '#6366f1', border: `1px solid ${project.color || '#6366f1'}30` }}>
                       <FolderKanban size={20} />
                     </div>
                      <span className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full ${
                        (project.health || project.status) === 'On track' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30' : 
                        (project.health || project.status) === 'At risk' ? 'bg-amber-50 text-amber-700 dark:bg-amber-900/30' : 
                        (project.health || project.status) === 'Off track' ? 'bg-rose-50 text-rose-700 dark:bg-rose-900/30' :
                        'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}>
                        {project.health || project.status}
                      </span>
                   </div>
                   <h3 className="font-bold text-slate-900 dark:text-slate-100 truncate text-base mb-2 group-hover:text-indigo-600 transition-colors">{project.name}</h3>
                   
                   {/* Real Campaign Members (Task 4) */}
                   <div className="flex -space-x-1 mb-4 overflow-hidden">
                       {getCampaignMembers(project.id).slice(0, 3).map((member, mIdx) => (
                          <div 
                             key={member.id} 
                             className="w-5 h-5 rounded-full border border-white dark:border-slate-900 flex items-center justify-center text-[8px] font-bold text-white shadow-sm overflow-hidden flex-shrink-0"
                             style={{ zIndex: 30 - mIdx, backgroundColor: project.color || '#6366f1' }}
                             title={member.full_name}
                          >
                             {member.avatar_url ? (
                                <img src={member.avatar_url} alt={member.full_name} className="w-full h-full object-cover" />
                             ) : (
                                <span>{member.full_name?.substring(0,2)?.toUpperCase() || 'U'}</span>
                             )}
                          </div>
                       ))}
                       {getCampaignMembers(project.id).length > 3 && (
                          <div 
                             className="w-5 h-5 rounded-full border border-white dark:border-slate-900 bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-[7px] font-bold text-slate-600 dark:text-slate-300 z-0 flex-shrink-0 animate-in fade-in duration-300"
                             title={`${getCampaignMembers(project.id).length - 3} more members`}
                          >
                             +{getCampaignMembers(project.id).length - 3}
                          </div>
                       )}
                       {getCampaignMembers(project.id).length === 0 && (
                          <span className="text-[10px] text-slate-400 italic font-medium">Unassigned</span>
                       )}
                   </div>
                </div>
                <div>
                   <div className="flex items-center justify-between text-xs text-slate-500 mb-2 font-medium">
                      <span>Progress</span>
                      <span className={(project.progress ?? 0) > 80 ? 'text-emerald-600' : ''}>{project.progress ?? 0}%</span>
                   </div>
                   <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-1.5 overflow-hidden">
                     <div className="h-full rounded-full transition-all duration-1000 ease-out" style={{ width: `${project.progress ?? 0}%`, backgroundColor: project.color || '#6366f1' }} />
                   </div>
                </div>
              </div>
            ))}
          </div>
      </div>
      </div>
    </div>
  );
}

function StatBox({ title, value, icon: Icon, color }: { title: string, value: string | number, icon: any, color: 'indigo' | 'amber' | 'rose' | 'emerald' | 'blue' | 'purple' }) {
  const colorStyles = {
    indigo: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-900/20 dark:text-indigo-400 border-indigo-100 dark:border-indigo-800/30',
    amber: 'bg-amber-50 text-amber-600 dark:bg-amber-900/20 dark:text-amber-400 border-amber-100 dark:border-amber-800/30',
    rose: 'bg-rose-50 text-rose-600 dark:bg-rose-900/20 dark:text-rose-400 border-rose-100 dark:border-rose-800/30',
    emerald: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-900/20 dark:text-emerald-400 border-emerald-100 dark:border-emerald-800/30',
    blue: 'bg-blue-50 text-blue-600 dark:bg-blue-900/20 dark:text-blue-400 border-blue-100 dark:border-blue-800/30',
    purple: 'bg-purple-50 text-purple-600 dark:bg-purple-900/20 dark:text-purple-400 border-purple-100 dark:border-purple-800/30'
  };

  return (
    <div className="mobile-stat-card snap-start bg-white dark:bg-slate-900 rounded-2xl sm:rounded-3xl p-4 sm:p-5 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between group hover:shadow-md transition-all min-h-[132px] sm:min-h-0">
       <div className={`w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl flex items-center justify-center mb-2 sm:mb-4 border ${colorStyles[color]} group-hover:scale-110 transition-transform shadow-sm`}>
          <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
       </div>
       <div>
          <p className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white mb-0.5 tracking-tight">{value}</p>
          <p className="text-[10px] sm:text-xs font-semibold text-slate-500 uppercase tracking-wider line-clamp-1">{title}</p>
       </div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div
      className="h-full overflow-y-auto w-full px-4 sm:px-6 py-4 sm:py-6 space-y-4 sm:space-y-6 pb-10 overflow-x-hidden"
      role="status"
      aria-label="Loading dashboard..."
    >
      {/* Header */}
      <div className="hidden sm:flex items-center justify-between mb-2">
        <div className="space-y-2">
          <SkeletonBlock className="h-7 w-48 rounded-lg" />
          <SkeletonBlock className="h-4 w-72 rounded" />
        </div>
        <SkeletonBlock className="h-10 w-36 rounded-xl" />
      </div>

      {/* Top Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
        {/* Hero Overview Card */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl sm:rounded-3xl p-5 sm:p-7 h-[220px] sm:h-[340px] flex flex-col justify-between">
          <div className="space-y-3">
            <SkeletonBlock className="h-5 w-32 rounded-full" />
            <SkeletonBlock className="h-8 w-3/4 rounded-lg" />
            <SkeletonBlock className="h-4 w-2/3 rounded" />
          </div>
          <div className="flex flex-wrap gap-3 pt-4">
            <SkeletonBlock className="h-10 w-36 rounded-xl" />
            <SkeletonBlock className="h-10 w-32 rounded-xl" />
          </div>
        </div>

        {/* 6 Stats Card Grid */}
        <div className="lg:col-span-5 flex flex-col gap-4 sm:gap-6">
          <div className="grid grid-cols-2 gap-3 sm:gap-4 flex-1">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl sm:rounded-3xl p-4 sm:p-5 min-h-[120px] sm:min-h-0 sm:h-[105px] flex flex-col justify-between"
              >
                <div className="flex items-center justify-between">
                  <SkeletonBlock className="w-8 h-8 rounded-xl" />
                  <SkeletonBlock className="w-10 h-3 rounded" />
                </div>
                <div className="space-y-1.5">
                  <SkeletonBlock className="h-5 w-10 rounded" />
                  <SkeletonBlock className="h-3 w-20 rounded" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Middle Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl sm:rounded-3xl p-4 sm:p-6 h-[330px] sm:h-[440px] flex flex-col gap-4">
          <div className="flex justify-between items-center pb-2 border-b border-slate-100 dark:border-slate-800">
            <SkeletonBlock className="h-5 w-36 rounded" />
            <SkeletonBlock className="h-8 w-20 rounded-lg" />
          </div>
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-100 dark:border-slate-800/80"
              >
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <SkeletonBlock className="w-5 h-5 rounded-full shrink-0" />
                  <div className="space-y-1.5 flex-1">
                    <SkeletonBlock className="h-3.5 w-3/5 rounded" />
                    <SkeletonBlock className="h-2.5 w-1/3 rounded" />
                  </div>
                </div>
                <SkeletonBlock className="h-6 w-20 rounded-full shrink-0" />
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 flex flex-col gap-4 sm:gap-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl sm:rounded-3xl p-4 sm:p-6 h-[220px] sm:h-[240px] flex flex-col justify-between gap-4">
            <SkeletonBlock className="h-5 w-36 rounded" />
            <div className="flex-1 flex items-end justify-between gap-2.5 pt-2">
              {[40, 68, 52, 85, 64, 78, 46].map((h, i) => (
                <SkeletonBlock key={i} className="flex-1 rounded-t-lg" style={{ height: `${h}%` }} />
              ))}
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl sm:rounded-3xl p-4 sm:p-6 h-[180px] flex flex-col gap-4">
            <SkeletonBlock className="h-5 w-32 rounded" />
            <div className="space-y-3">
              {Array.from({ length: 2 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3">
                  <SkeletonBlock className="w-8 h-8 rounded-full shrink-0" />
                  <div className="flex-1 space-y-1.5">
                    <SkeletonBlock className="h-3.5 w-3/4 rounded" />
                    <SkeletonBlock className="h-2.5 w-20 rounded" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Campaigns */}
      <div className="border border-slate-200/80 dark:border-slate-800 rounded-2xl sm:rounded-3xl bg-white dark:bg-slate-900 p-4 sm:p-6 flex flex-col gap-4">
        <SkeletonBlock className="h-5 w-40 rounded" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 h-40 flex flex-col justify-between"
            >
              <div className="flex justify-between items-start">
                <SkeletonBlock className="w-9 h-9 rounded-xl" />
                <SkeletonBlock className="w-14 h-5 rounded-full" />
              </div>
              <div className="space-y-2">
                <SkeletonBlock className="h-4 w-3/4 rounded" />
                <SkeletonBlock className="h-2 w-full rounded-full" />
              </div>
            </div>
          ))}
        </div>
      </div>
      <span className="sr-only">Loading dashboard...</span>
    </div>
  );
}
