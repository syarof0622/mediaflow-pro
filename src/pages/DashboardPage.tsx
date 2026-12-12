import { useDemoStore } from '../store/demoStore';
import React, { useState, useEffect, useMemo } from 'react';
import { useAppStore } from '../store/appStore';
import { useAuthStore } from '../store/authStore';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { taskService } from '../services/taskService';
import { campaignService } from '../services/campaignService';
import { activityService } from '../services/activityService';
import { profileService } from '../services/profileService';
import { goalService } from '../services/goalService';
import { Task, Project, UserProfile, PublicationGoal } from '../types';
import { mockUsers } from '../data/mockData';
import {
  CheckCircle2,
  Calendar,
  FolderKanban,
  Sparkles,
  AlertTriangle,
  Loader2,
  Eye,
  CheckSquare,
  Check,
  Flag,
  Layers,
  Radio,
  Users,
  Clock,
} from 'lucide-react';
import { format, isToday, isPast, parseISO, isThisWeek, getDay } from 'date-fns';
import { DashboardRouteSkeleton } from '../components/layout/PageSkeletons';
import { PageHeader } from '../components/layout/PageShell';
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
  const [goals, setGoals] = useState<PublicationGoal[]>([]);
  const [focusTab, setFocusTab] = useState<'mine' | 'team'>('mine');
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
      const [fetchedTasks, fetchedProjects, fetchedActivities, fetchedUsers, fetchedMyAssignedTasks, fetchedGoals] = await Promise.all([
        taskService.listTasks(ws.id),
        campaignService.listCampaigns(ws.id),
        activityService.listActivity(ws.id),
        profileService.getProfiles(),
        taskService.listMyAssignedTasks(),
        goalService.listGoals(ws.id).catch(() => [] as PublicationGoal[])
      ]);
      setTasks(fetchedTasks);
      setProjects(fetchedProjects);
      setActivities(fetchedActivities);
      setUsers(fetchedUsers || []);
      setMyAssignedTasks(fetchedMyAssignedTasks);
      setGoals(fetchedGoals || []);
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
          .from('profiles')
          .select('id, full_name, email, avatar_url, role, job_title, department, active_workspace_id')
          .eq('id', user.id)
          .maybeSingle();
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
          color: '#7C6AF2',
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

  const publishedTasksCount = useMemo(
    () => tasks.filter(t => t.status === 'Published' || t.status === 'Approved').length,
    [tasks]
  );
  const inReviewTasksCount = useMemo(
    () => tasks.filter(t => t.status === 'In Review' || t.approval_status === 'Review Requested').length,
    [tasks]
  );
  const onTrackCampaignsCount = useMemo(
    () => projects.filter(p => (p.health || 'On track') === 'On track').length,
    [projects]
  );

  const teamDueSoonTasks = useMemo(() => {
    const priRank: Record<string, number> = { Urgent: 0, High: 1, Medium: 2, Normal: 3, Low: 4 };
    return tasks
      .filter(isOpenTask)
      .sort((a, b) => {
        const da = a.due_date ? new Date(a.due_date).getTime() : Number.MAX_SAFE_INTEGER;
        const db = b.due_date ? new Date(b.due_date).getTime() : Number.MAX_SAFE_INTEGER;
        if (da !== db) return da - db;
        return (priRank[a.priority || 'Normal'] ?? 3) - (priRank[b.priority || 'Normal'] ?? 3);
      });
  }, [tasks]);

  const pipelineStages = useMemo(() => {
    const defs = [
      { key: 'Idea', label: 'Idea', color: '#94A3B8', pillCls: 'bg-[#F4F5F7] text-[#475569] dark:bg-slate-800 dark:text-slate-300' },
      { key: 'Draft', label: 'Draft', color: '#60A5FA', pillCls: 'bg-[#EFF6FF] text-[#2563EB] dark:bg-blue-950/50 dark:text-blue-300' },
      { key: 'In Design', label: 'In Design', color: '#A78BFA', pillCls: 'bg-[#F4F1FE] text-[#7C6AF2] dark:bg-indigo-950/50 dark:text-indigo-300' },
      { key: 'In Review', label: 'In Review', color: '#F59E0B', pillCls: 'bg-[#FFEDD5] text-[#EA580C] dark:bg-amber-950/50 dark:text-amber-300' },
      { key: 'Scheduled', label: 'Scheduled', color: '#14B8A6', pillCls: 'bg-[#CCFBF1] text-[#0F766E] dark:bg-teal-950/50 dark:text-teal-300' },
      { key: 'Published', label: 'Published', color: '#16A34A', pillCls: 'bg-[#DCFCE7] text-[#16A34A] dark:bg-emerald-950/50 dark:text-emerald-300' },
    ];
    const counts = new Map<string, number>();
    for (const t of tasks) {
      const st = t.status || 'Idea';
      counts.set(st, (counts.get(st) || 0) + 1);
    }
    const total = Math.max(tasks.length, 1);
    return defs.map(d => {
      const count = counts.get(d.key) || 0;
      return { ...d, count, pct: Math.round((count / total) * 100) };
    });
  }, [tasks]);

  const channelBreakdown = useMemo(() => {
    const map = new Map<string, { total: number; published: number }>();
    for (const t of tasks) {
      const ch = (t.channel || 'Other').trim() || 'Other';
      const curr = map.get(ch) || { total: 0, published: 0 };
      curr.total += 1;
      if (t.status === 'Published' || t.status === 'Approved') curr.published += 1;
      map.set(ch, curr);
    }
    const maxCount = Math.max(...Array.from(map.values()).map(v => v.total), 1);
    return Array.from(map.entries())
      .map(([channel, stats]) => ({
        channel,
        ...stats,
        barPct: Math.max(10, Math.round((stats.total / maxCount) * 100)),
        sharePct: tasks.length > 0 ? Math.round((stats.total / tasks.length) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);
  }, [tasks]);

  const teamWorkload = useMemo(() => {
    const userMap = new Map<string, UserProfile>();
    users.forEach(u => userMap.set(u.id, u));
    const loadMap = new Map<string, { open: number; done: number }>();
    for (const t of tasks) {
      if (!t.assignee_id) continue;
      const entry = loadMap.get(t.assignee_id) || { open: 0, done: 0 };
      if (isOpenTask(t)) entry.open += 1;
      else entry.done += 1;
      loadMap.set(t.assignee_id, entry);
    }
    return Array.from(loadMap.entries())
      .map(([uid, counts]) => {
        const u = userMap.get(uid);
        const total = counts.open + counts.done;
        return {
          id: uid,
          name: u?.full_name || u?.email?.split('@')[0] || 'Team Member',
          avatarUrl: u?.avatar_url,
          open: counts.open,
          done: counts.done,
          total,
        };
      })
      .sort((a, b) => b.open - a.open || b.total - a.total)
      .slice(0, 4);
  }, [tasks, users]);

  const campaignTaskStats = useMemo(() => {
    const map = new Map<string, { total: number; done: number }>();
    for (const t of tasks) {
      if (!t.project_id) continue;
      const curr = map.get(t.project_id) || { total: 0, done: 0 };
      curr.total += 1;
      if (!isOpenTask(t)) curr.done += 1;
      map.set(t.project_id, curr);
    }
    return map;
  }, [tasks]);

  const displayedFocusTasks = focusTab === 'mine' ? myOpenTasks : teamDueSoonTasks;

  // Show skeleton while auth is loading OR data is being fetched
  if (isLoading || (!authInitialized && !isDemo)) {
    return <DashboardRouteSkeleton />;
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
             className="px-5 py-2.5 bg-[#18181B] hover:bg-[#27272A] text-white rounded-xl font-semibold transition-all shadow-sm cursor-pointer"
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
      <div className="p-4 sm:p-8 w-full h-full min-h-[calc(100dvh-64px)] flex flex-col items-center justify-center">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 rounded-[16px] p-8 text-center border border-[#EAECEF] dark:border-slate-800">
           <div className="w-12 h-12 bg-[#FFEDD5] dark:bg-amber-900/40 text-amber-500 rounded-[12px] flex items-center justify-center mx-auto mb-5">
              <AlertTriangle size={24} />
           </div>
           <h2 className="text-[20px] font-bold text-[#14151A] dark:text-white mb-2">No Workspace Found</h2>
           <p className="text-[13px] text-[#666D7C] dark:text-slate-400 mb-6">We couldn't load your workspace. Please refresh the page, or sign out and sign in again.</p>
           <div className="space-y-3">
             <button type="button" 
               onClick={() => { window.location.reload(); }}
               className="w-full py-2.5 bg-[#18181B] hover:bg-[#27272A] text-white rounded-[10px] text-[13px] font-semibold transition-all cursor-pointer"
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
      <div className="p-4 sm:p-8 w-full space-y-4 sm:space-y-6 h-full min-h-[calc(100dvh-64px)] flex flex-col items-center justify-center">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 rounded-[16px] p-8 text-center border border-[#EAECEF] dark:border-slate-800 animate-in fade-in duration-300">
           <div className="w-12 h-12 bg-[#F4F1FE] dark:bg-indigo-900/40 text-[#7C6AF2] rounded-[12px] flex items-center justify-center mx-auto mb-5">
              <Sparkles size={24} />
           </div>
           <h2 className="text-[20px] font-bold text-[#14151A] dark:text-white mb-2">Welcome to Your Dashboard</h2>
           <p className="text-[13px] text-[#666D7C] dark:text-slate-400 mb-6">Your workspace is currently empty. Get started by seeding demo campaigns or creating your first campaign manually.</p>
           <div className="space-y-3">
             {!isDemo && (
               <button type="button" 
                 onClick={handleSeedDemoData}
                 disabled={isSeeding}
                 className="w-full py-2.5 bg-[#18181B] hover:bg-[#27272A] text-white rounded-[10px] text-[13px] font-semibold transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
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
    <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-[#F8F9FB] sm:bg-white dark:bg-slate-950 overflow-hidden relative">
      <div className="mobile-content-stream flex-1 overflow-y-auto w-full px-4 sm:px-7 pt-4 sm:pt-6 space-y-4 sm:space-y-5 pb-6 sm:pb-10 overflow-x-hidden">
        <PageHeader
          title="Dashboard"
          subtitle={`${greeting}, ${currentUser?.full_name?.split(' ')[0] || 'Member'} — you have ${activeProjectsCount} active campaigns, ${todayCount} deliverables due today, and ${inReviewTasksCount} in review.`}
          subtitleClassName="sm:truncate"
          actions={
            <div className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-[#F8F9FB] dark:bg-slate-800 text-[12px] font-medium text-[#14151A] dark:text-slate-200 shrink-0">
              <Calendar size={13} className="text-[#666D7C]" />
              <span>{format(new Date(), 'EEE, MMM d, yyyy')}</span>
            </div>
          }
        />

        {/* Row 1: 4 Equal KPI Summary Cards (.pen jEGv0 / dUaLM) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div
            onClick={() => navigate('/projects')}
            className="mobile-stat-card bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col justify-between min-h-[100px] sm:min-h-[108px] cursor-pointer hover:border-[#D5D9E2] transition-colors"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-medium text-[#666D7C] dark:text-slate-400">Active Campaigns</span>
              <FolderKanban size={15} className="text-[#949BA8] shrink-0" />
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 mt-3">
              <span className="text-[24px] sm:text-[26px] font-bold tracking-tight text-[#14151A] dark:text-white tabular-nums leading-none">{activeProjectsCount}</span>
              <span className="text-[11px] font-semibold text-[#16A34A] leading-tight">
                {activeProjectsCount > 0 && onTrackCampaignsCount === activeProjectsCount ? 'All on track' : `${onTrackCampaignsCount} on track`}
              </span>
            </div>
          </div>

          <div
            onClick={() => navigate('/my-tasks')}
            className="mobile-stat-card bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col justify-between min-h-[100px] sm:min-h-[108px] cursor-pointer hover:border-[#D5D9E2] transition-colors"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-medium text-[#666D7C] dark:text-slate-400">Tasks Due Today</span>
              <Calendar size={15} className="text-[#949BA8] shrink-0" />
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 mt-3">
              <span className="text-[24px] sm:text-[26px] font-bold tracking-tight text-[#14151A] dark:text-white tabular-nums leading-none">{todayCount}</span>
              <span className="text-[11px] font-semibold text-[#EA580C] leading-tight">
                {overdueTasksCount > 0 ? `${overdueTasksCount} urgent priority` : `${totalTasksCount} in pipeline`}
              </span>
            </div>
          </div>

          <div
            onClick={() => navigate('/inbox')}
            className="mobile-stat-card bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col justify-between min-h-[100px] sm:min-h-[108px] cursor-pointer hover:border-[#D5D9E2] transition-colors"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-medium text-[#666D7C] dark:text-slate-400">In Review Queue</span>
              <Eye size={15} className="text-[#949BA8] shrink-0" />
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 mt-3">
              <span className="text-[24px] sm:text-[26px] font-bold tracking-tight text-[#14151A] dark:text-white tabular-nums leading-none">{inReviewTasksCount}</span>
              <span className="text-[11px] font-semibold text-[#7C6AF2] leading-tight">
                {pendingApprovalCount} awaiting approval
              </span>
            </div>
          </div>

          <div
            onClick={() => navigate('/reports')}
            className="mobile-stat-card bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col justify-between min-h-[100px] sm:min-h-[108px] cursor-pointer hover:border-[#D5D9E2] transition-colors"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-medium text-[#666D7C] dark:text-slate-400">Published This Week</span>
              <CheckCircle2 size={15} className="text-[#949BA8] shrink-0" />
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 mt-3">
              <span className="text-[24px] sm:text-[26px] font-bold tracking-tight text-[#14151A] dark:text-white tabular-nums leading-none">{publishedThisWeekCount}</span>
              <span className="text-[11px] font-semibold text-[#16A34A] leading-tight">
                {publishedTasksCount} total live
              </span>
            </div>
          </div>
        </div>

        {/* Row 2: 8 + 4 Balanced Bento Workspace Overview */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left 8 Columns: Focus & Deadlines + Content Pipeline + Active Campaigns */}
          <div className="lg:col-span-8 space-y-4">
            {/* Focus & Upcoming Deadlines */}
            <div className="mobile-section-card bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2.5 mb-3.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-[14.5px] font-semibold text-[#14151A] dark:text-white flex items-center gap-2">
                    <CheckSquare size={15} className="text-[#666D7C]" />
                    <span>My Focus Tasks</span>
                  </h2>
                  <div className="inline-flex p-[2px] rounded-lg bg-[#F4F5F7] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setFocusTab('mine')}
                      className={`touch-hit px-2.5 py-1.5 sm:py-1 rounded-md transition-colors cursor-pointer ${
                        focusTab === 'mine'
                          ? 'bg-white dark:bg-slate-900 font-semibold text-[#14151A] dark:text-white shadow-2xs'
                          : 'font-medium text-[#666D7C] hover:text-[#14151A] dark:hover:text-slate-200'
                      }`}
                    >
                      Assigned to Me ({myOpenTasks.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setFocusTab('team')}
                      className={`touch-hit px-2.5 py-1.5 sm:py-1 rounded-md transition-colors cursor-pointer ${
                        focusTab === 'team'
                          ? 'bg-white dark:bg-slate-900 font-semibold text-[#14151A] dark:text-white shadow-2xs'
                          : 'font-medium text-[#666D7C] hover:text-[#14151A] dark:hover:text-slate-200'
                      }`}
                    >
                      Team Deadlines ({teamDueSoonTasks.length})
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/my-tasks')}
                  className="touch-hit text-[12px] font-semibold text-[#7C6AF2] hover:underline cursor-pointer"
                >
                  Open My Tasks →
                </button>
              </div>

              <div className="space-y-2">
                {displayedFocusTasks.slice(0, 5).map(task => {
                  const isOverdue = task.due_date && isPast(parseISO(task.due_date)) && !isToday(parseISO(task.due_date));
                  const isDueToday = task.due_date && isToday(parseISO(task.due_date));
                  const campaignName = projects.find(p => p.id === task.project_id)?.name || 'Campaign';
                  const priority = task.priority || 'Normal';
                  const priorityBadge =
                    priority === 'Urgent' || priority === 'High'
                      ? 'bg-[#FEE2E2] text-[#DC2626] dark:bg-rose-950/50 dark:text-rose-300'
                      : priority === 'Low'
                        ? 'bg-[#DCFCE7] text-[#16A34A] dark:bg-emerald-950/50 dark:text-emerald-300'
                        : 'bg-[#FFEDD5] text-[#EA580C] dark:bg-amber-950/50 dark:text-amber-300';

                  return (
                    <div
                      key={task.id}
                      onClick={() => setSelectedTask(task.id)}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 px-3.5 py-2.5 rounded-xl bg-[#FAFAFB] dark:bg-slate-800/40 border border-[#EAECEF] dark:border-slate-800 hover:border-[#D5D9E2] transition-colors cursor-pointer group"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); handleUpdateTask(task.id, { status: 'Published' }); }}
                          aria-label={`Mark ${task.title} complete`}
                          className="touch-hit relative w-5 h-5 sm:w-[18px] sm:h-[18px] rounded-[5px] border border-[#D5D9E2] dark:border-slate-600 bg-white dark:bg-slate-800 flex items-center justify-center text-transparent hover:border-[#7C6AF2] hover:text-[#7C6AF2] transition-colors shrink-0 after:content-[''] after:absolute after:-inset-2"
                        >
                          <Check size={11} strokeWidth={2.8} />
                        </button>
                        <div className="min-w-0 flex-1">
                          <p className="text-[13px] font-semibold text-[#14151A] dark:text-slate-100 truncate">
                            {task.title}
                          </p>
                          <p className="text-[11px] text-[#666D7C] dark:text-slate-400 truncate mt-0.5">
                            {campaignName}
                            {task.channel ? ` • ${task.channel}` : ''}
                            {task.content_type ? ` • ${task.content_type}` : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pl-8 sm:pl-0 shrink-0">
                        {task.approval_status === 'Needs Revision' && (
                          <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-md bg-[#FEE2E2] text-[#DC2626] dark:bg-rose-950/60 dark:text-rose-300">
                            Needs Revision
                          </span>
                        )}
                        <span className={`text-[10.5px] font-semibold px-2 py-0.5 rounded-md ${priorityBadge}`}>
                          {priority}
                        </span>
                        {task.due_date && (
                          <span className={`text-[11px] font-medium px-2 py-0.5 rounded-md border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 ${isOverdue ? 'text-[#DC2626]' : isDueToday ? 'text-[#14151A] dark:text-white' : 'text-[#666D7C] dark:text-slate-300'}`}>
                            {isDueToday ? 'Today' : isOverdue ? 'Overdue' : format(parseISO(task.due_date), 'MMM d')}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
                {displayedFocusTasks.length === 0 && (
                  <div className="py-6 text-center text-[#666D7C] text-[13px]">
                    {focusTab === 'mine'
                      ? 'All caught up — no open deliverables assigned to you right now.'
                      : 'All workspace deliverables are currently scheduled or published.'}
                  </div>
                )}
              </div>
            </div>

            {/* Content Pipeline Breakdown */}
            <div className="mobile-section-card bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[14.5px] font-semibold text-[#14151A] dark:text-white flex items-center gap-2">
                    <Layers size={15} className="text-[#666D7C]" />
                    <span>Pipeline Overview</span>
                  </h2>
                  <p className="text-[11.5px] text-[#666D7C] dark:text-slate-400 mt-0.5">
                    {openTasksCount} deliverables in progress across {totalTasksCount} total workspace items
                  </p>
                </div>
                {overdueRevisionsCount > 0 && (
                  <button
                    type="button"
                    onClick={() => navigate('/inbox')}
                    className="px-2.5 py-1 rounded-full bg-[#FEE2E2] text-[#DC2626] text-[11px] font-semibold cursor-pointer hover:opacity-90"
                  >
                    {overdueRevisionsCount} Needs Revision
                  </button>
                )}
              </div>

              <div className="w-full h-2.5 rounded-full bg-[#F4F5F7] dark:bg-slate-800 overflow-hidden flex gap-0.5">
                {pipelineStages.map(stage =>
                  stage.count > 0 ? (
                    <div
                      key={stage.key}
                      title={`${stage.label}: ${stage.count} (${stage.pct}%)`}
                      style={{ width: `${Math.max(stage.pct, 3)}%`, backgroundColor: stage.color }}
                      className="h-full transition-all duration-500 first:rounded-l-full last:rounded-r-full"
                    />
                  ) : null,
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
                {pipelineStages.map(stage => (
                  <div
                    key={stage.key}
                    onClick={() => navigate('/projects')}
                    className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-[#FAFAFB] dark:bg-slate-800/40 px-2.5 py-2 cursor-pointer hover:border-[#D5D9E2] transition-colors"
                  >
                    <div className="flex items-center gap-1.5 mb-1">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: stage.color }} />
                      <span className="text-[11px] font-medium text-[#666D7C] dark:text-slate-400 truncate">{stage.label}</span>
                    </div>
                    <div className="flex items-baseline justify-between">
                      <span className="text-[15px] font-bold text-[#14151A] dark:text-white tabular-nums">{stage.count}</span>
                      <span className="text-[10.5px] font-semibold text-[#949BA8] tabular-nums">{stage.pct}%</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Active Campaigns (Up to 6 cards) */}
            <div className="mobile-section-card bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3 mb-3.5">
                <h2 className="text-[14.5px] font-semibold text-[#14151A] dark:text-white flex items-center gap-2">
                  <FolderKanban size={15} className="text-[#666D7C]" />
                  <span>Active Campaigns</span>
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('/projects')}
                  className="touch-hit text-[12px] font-semibold text-[#7C6AF2] hover:underline cursor-pointer"
                >
                  View all {activeProjectsCount} →
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                {activeProjects.slice(0, 6).map((project) => {
                  const healthLabel = project.health || project.status || 'On track';
                  const healthClass =
                    healthLabel === 'On track'
                      ? 'bg-[#DCFCE7] text-[#16A34A] dark:bg-emerald-950/60'
                      : healthLabel === 'At risk'
                        ? 'bg-[#FFEDD5] text-[#EA580C] dark:bg-amber-950/60'
                        : healthLabel === 'Off track'
                          ? 'bg-[#FEE2E2] text-[#DC2626] dark:bg-rose-950/60'
                          : 'bg-[#F4F5F7] text-[#666D7C] dark:bg-slate-800';
                  const cStats = campaignTaskStats.get(project.id) || { total: 0, done: 0 };
                  const members = getCampaignMembers(project.id);
                  return (
                    <div
                      key={project.id}
                      onClick={() => navigate('/projects/' + project.id)}
                      className="p-3.5 rounded-xl bg-[#FAFAFB] dark:bg-slate-800/40 border border-[#EAECEF] dark:border-slate-800 hover:border-[#D5D9E2] transition-colors cursor-pointer flex flex-col justify-between min-h-[132px]"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className={`inline-block text-[10.5px] font-semibold px-2 py-0.5 rounded-md ${healthClass}`}>
                            {healthLabel}
                          </span>
                          {project.due_date && (
                            <span className="inline-flex items-center gap-1 text-[10.5px] text-[#949BA8] font-medium">
                              <Clock size={10} />
                              {format(parseISO(project.due_date), 'MMM d')}
                            </span>
                          )}
                        </div>
                        <h3 className="text-[13px] font-semibold text-[#14151A] dark:text-slate-100 mt-2 line-clamp-2 leading-snug">
                          {project.name}
                        </h3>
                      </div>
                      <div className="mt-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10.5px] text-[#666D7C] dark:text-slate-400">
                            {cStats.done}/{cStats.total} tasks
                          </span>
                          {members.length > 0 && (
                            <div className="flex -space-x-1.5">
                              {members.slice(0, 3).map((m) => (
                                <span
                                  key={m.id}
                                  title={m.full_name || m.email || ''}
                                  className="w-5 h-5 rounded-full bg-[#EEF2FF] text-[#4338CA] border border-white dark:border-slate-900 text-[9px] font-bold flex items-center justify-center uppercase overflow-hidden"
                                >
                                  {m.avatar_url ? (
                                    <img src={m.avatar_url} alt={m.full_name || ''} className="w-full h-full object-cover" />
                                  ) : (
                                    (m.full_name || 'U').slice(0, 2)
                                  )}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                        <div>
                          <div className="flex items-center justify-between text-[11px] text-[#666D7C] mb-1">
                            <span>Completion</span>
                            <span className="font-semibold text-[#14151A] dark:text-slate-200 tabular-nums">{project.progress ?? 0}%</span>
                          </div>
                          <div className="w-full bg-[#EAECEF] dark:bg-slate-700 rounded-full h-1.5 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-700"
                              style={{ width: `${project.progress ?? 0}%`, backgroundColor: 'var(--accent-violet, #7C6AF2)' }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right 4 Columns: Weekly Velocity + Channel Distribution + Team Workload + Publication Goals */}
          <div className="lg:col-span-4 space-y-4">
            {/* Weekly Delivery Velocity (Lightweight Pure SVG) */}
            <div className="mobile-section-card bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4 sm:p-5">
              <div className="flex items-start justify-between gap-2 mb-3">
                <div>
                  <h2 className="text-[14.5px] font-semibold text-[#14151A] dark:text-white">
                    Weekly Delivery Velocity
                  </h2>
                  <p className="text-[11.5px] text-[#666D7C] dark:text-slate-400 mt-0.5">
                    Published deliverables over 7 days
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-[#F4F1FE] text-[#7C6AF2] text-[10.5px] font-semibold shrink-0">
                  {publishedThisWeekCount} live
                </span>
              </div>
              <WeeklyVelocityChart data={chartData} todayIndex={todayChartIndex} />
            </div>

            {/* Channel Distribution */}
            <div className="mobile-section-card bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[14.5px] font-semibold text-[#14151A] dark:text-white flex items-center gap-2">
                  <Radio size={15} className="text-[#666D7C]" />
                  <span>Channel Distribution</span>
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('/reports')}
                  className="touch-hit text-[11.5px] font-semibold text-[#7C6AF2] hover:underline cursor-pointer"
                >
                  Reports →
                </button>
              </div>
              {channelBreakdown.length === 0 ? (
                <p className="text-xs text-[#949BA8] py-3">Belum ada distribusi channel pada task.</p>
              ) : (
                <div className="space-y-2.5">
                  {channelBreakdown.map((ch) => (
                    <div key={ch.channel} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#14151A] dark:text-slate-200 truncate">{ch.channel}</span>
                        <span className="text-[11px] text-[#666D7C] dark:text-slate-400 tabular-nums shrink-0">
                          {ch.total} tasks ({ch.sharePct}%)
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-[#F4F5F7] dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#7C6AF2]"
                          style={{ width: `${ch.barPct}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Team Workload Snapshot */}
            <div className="mobile-section-card bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[14.5px] font-semibold text-[#14151A] dark:text-white flex items-center gap-2">
                  <Users size={15} className="text-[#666D7C]" />
                  <span>Team Workload</span>
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('/workload')}
                  className="touch-hit text-[11.5px] font-semibold text-[#7C6AF2] hover:underline cursor-pointer"
                >
                  Capacity →
                </button>
              </div>
              {teamWorkload.length === 0 ? (
                <p className="text-xs text-[#949BA8] py-3">Belum ada task yang di-assign ke anggota tim.</p>
              ) : (
                <div className="space-y-2.5">
                  {teamWorkload.map((member) => {
                    const maxLoad = Math.max(teamWorkload[0]?.open || 1, 1);
                    const pct = member.open > 0 ? Math.max(12, Math.round((member.open / maxLoad) * 100)) : 6;
                    return (
                      <div key={member.id} className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-full bg-[#EEF2FF] text-[#4338CA] text-[10px] font-bold flex items-center justify-center shrink-0 overflow-hidden uppercase">
                          {member.avatarUrl ? (
                            <img src={member.avatarUrl} alt={member.name} className="w-full h-full object-cover" />
                          ) : (
                            member.name.slice(0, 2)
                          )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-[#14151A] dark:text-slate-200 truncate">{member.name}</span>
                            <span className="text-[11px] text-[#666D7C] dark:text-slate-400 tabular-nums shrink-0">
                              {member.open} open • {member.done} done
                            </span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-[#F4F5F7] dark:bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${member.open >= 6 ? 'bg-[#EA580C]' : 'bg-[#16A34A]'}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Publication Goals Progress */}
            <div className="mobile-section-card bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[14.5px] font-semibold text-[#14151A] dark:text-white flex items-center gap-2">
                  <Flag size={15} className="text-[#666D7C]" />
                  <span>Publication Goals</span>
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('/goals')}
                  className="touch-hit text-[11.5px] font-semibold text-[#7C6AF2] hover:underline cursor-pointer"
                >
                  All Goals →
                </button>
              </div>
              {goals.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#D5D9E2] dark:border-slate-700 bg-[#FAFAFB] dark:bg-slate-800/40 p-3 text-center space-y-1.5">
                  <p className="text-xs text-[#666D7C] dark:text-slate-400">Belum ada target publikasi aktif.</p>
                  <button
                    type="button"
                    onClick={() => navigate('/goals')}
                    className="touch-hit text-[11.5px] font-semibold text-[#7C6AF2] hover:underline cursor-pointer"
                  >
                    + Set Publication Goal
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {goals.slice(0, 3).map((g) => {
                    const pct = g.target_value > 0 ? Math.min(100, Math.round((g.current_value / g.target_value) * 100)) : 0;
                    const stCls =
                      g.status === 'Completed' || g.status === 'On Track'
                        ? 'bg-[#DCFCE7] text-[#16A34A]'
                        : g.status === 'At Risk'
                          ? 'bg-[#FFEDD5] text-[#EA580C]'
                          : 'bg-[#F4F5F7] text-[#666D7C]';
                    return (
                      <div
                        key={g.id}
                        onClick={() => navigate('/goals')}
                        className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-[#FAFAFB] dark:bg-slate-800/40 p-3 space-y-1.5 cursor-pointer hover:border-[#D5D9E2] transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#14151A] dark:text-slate-200 truncate">{g.title}</span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${stCls}`}>
                            {pct}%
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-[#666D7C] dark:text-slate-400 tabular-nums">
                          <span>{g.goal_type}</span>
                          <span>{g.current_value.toLocaleString()} / {g.target_value.toLocaleString()} {g.unit}</span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-[#EAECEF] dark:bg-slate-700 overflow-hidden">
                          <div className="h-full rounded-full bg-[#7C6AF2]" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function WeeklyVelocityChart({
  data,
  todayIndex,
}: {
  data: { name: string; completed: number }[];
  todayIndex: number;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const maxVal = Math.max(4, ...data.map(d => d.completed));
  const ticks = [0, Math.round(maxVal / 2), maxVal];
  const width = 300;
  const height = 164;
  const pad = { top: 14, right: 8, bottom: 24, left: 26 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const slotW = plotW / Math.max(data.length, 1);
  const barW = Math.min(22, Math.max(12, Math.floor(slotW * 0.56)));

  const hovered = hoveredIdx !== null ? data[hoveredIdx] : null;

  return (
    <div className="relative h-[164px] w-full select-none" onMouseLeave={() => setHoveredIdx(null)}>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-full overflow-visible" role="img" aria-label="Weekly Delivery Velocity">
        {ticks.map((t, idx) => {
          const y = pad.top + plotH - (t / maxVal) * plotH;
          return (
            <g key={idx}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={y}
                y2={y}
                className="stroke-[#EAECEF] dark:stroke-slate-800"
                strokeDasharray={idx === 0 ? undefined : '3 3'}
                strokeWidth={1}
              />
              <text x={pad.left - 6} y={y + 3.5} textAnchor="end" className="fill-[#949BA8] text-[10px]">
                {t}
              </text>
            </g>
          );
        })}

        {data.map((d, index) => {
          const cx = pad.left + slotW * index + slotW / 2;
          const barH = d.completed > 0 ? Math.max(4, (d.completed / maxVal) * plotH) : 0;
          const y = pad.top + plotH - barH;
          const isTodayBar = index === todayIndex;
          const isAdjacent = index === (todayIndex + 6) % 7 || index === (todayIndex + 1) % 7;
          const fill = isTodayBar ? '#7C6AF2' : isAdjacent ? '#A78BFA' : '#E5E7EB';
          const isHovered = hoveredIdx === index;

          return (
            <g key={d.name} onMouseEnter={() => setHoveredIdx(index)} className="cursor-pointer">
              <rect
                x={pad.left + slotW * index + 2}
                y={pad.top}
                width={Math.max(8, slotW - 4)}
                height={plotH}
                rx={6}
                fill={isHovered ? 'rgba(124, 106, 242, 0.06)' : 'transparent'}
              />
              {barH > 0 && (
                <rect
                  x={cx - barW / 2}
                  y={y}
                  width={barW}
                  height={barH}
                  rx={5}
                  fill={fill}
                  opacity={hoveredIdx !== null && !isHovered ? 0.55 : 1}
                />
              )}
              <text
                x={cx}
                y={height - 6}
                textAnchor="middle"
                className={`text-[10.5px] ${isTodayBar ? 'fill-[#7C6AF2] font-semibold' : 'fill-[#949BA8]'}`}
              >
                {d.name}
              </text>
            </g>
          );
        })}
      </svg>

      {hovered && hoveredIdx !== null && (
        <div
          className="pointer-events-none absolute top-0 z-20 rounded-lg bg-[#18181B] px-2.5 py-1 text-[11px] font-semibold text-white shadow-md whitespace-nowrap"
          style={{
            left: `${Math.min(82, Math.max(18, ((hoveredIdx + 0.5) / Math.max(1, data.length)) * 100))}%`,
            transform: 'translateX(-50%)',
          }}
        >
          {hovered.name}: {hovered.completed} published
        </div>
      )}
    </div>
  );
}
