import React, { useState, useEffect, useMemo } from 'react';
import { useAppStore } from '../../store/appStore';
import { useAuthStore } from '../../store/authStore';
import { taskService } from '../../services/taskService';
import { profileService } from '../../services/profileService';
import { campaignAccessService } from '../../services/campaignAccessService';
import { Task, UserProfile, Project, CampaignMember } from '../../types';
import { format, parseISO, isPast, isToday } from 'date-fns';
import { 
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip, 
  ResponsiveContainer, 
  Legend,
  Cell
} from 'recharts';
import { 
  Calendar, 
  Clock, 
  CheckCircle2, 
  FileClock, 
  Users, 
  Sparkles, 
  Loader2, 
  AlertCircle, 
  FolderKanban,
  FileText,
  Image as ImageIcon,
  Video as VideoIcon,
  FileDown,
  ChevronRight,
  TrendingUp,
  Inbox,
  ShieldCheck,
  Maximize2,
  X,
  Search
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { FilePreviewModal } from '../ui/FilePreviewModal';

interface ProjectOverviewViewProps {
  projectId: string;
  filterText?: string;
  project?: Project;
}

const COLORS = ['#818CF8', '#34D399', '#FBBF24', '#F87171', '#60A5FA', '#A78BFA', '#F472B6', '#94A3B8'];

export function ProjectOverviewView({ projectId, filterText = '', project: propProject }: ProjectOverviewViewProps) {
  const { projects, setSelectedTask } = useAppStore();
  const { workspace: authWorkspace } = useAuthStore();
  
  const project = useMemo(() => propProject || projects.find(p => p.id === projectId) || projects[0], [propProject, projects, projectId]);

  const [tasks, setTasks] = useState<Task[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [mediaAssets, setMediaAssets] = useState<any[]>([]);
  const [campaignMembers, setCampaignMembers] = useState<CampaignMember[]>([]);
  const [unfinishedSubtasks, setUnfinishedSubtasks] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(true);

  // Modals state
  const [selectedFile, setSelectedFile] = useState<any>(null);
  const [isAssetsExpanded, setIsAssetsExpanded] = useState(false);
  const [searchAssets, setSearchAssets] = useState('');

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const [tasksData, usersData, assetsData, membersData] = await Promise.all([
        taskService.listTasksByCampaign(projectId),
        profileService.getProfiles(),
        taskService.getCampaignMediaAssets(projectId),
        campaignAccessService.listCampaignMembers(projectId)
      ]);
      setTasks(tasksData);
      setUsers(usersData);
      setMediaAssets(assetsData);
      setCampaignMembers(Array.isArray(membersData) ? membersData : []);
      
      // Fetch subtasks
      if (tasksData.length > 0 && isSupabaseConfigured && supabase) {
        const taskIds = tasksData.map(t => t.id);
        const { data: subs, error: subError } = await supabase
          .from('content_tasks')
          .select('id, status')
          .in('parent_task_id', taskIds);
          
        if (!subError && subs) {
          const unfinished = subs.filter((s: any) => s.status !== 'Published' && s.status !== 'Approved').length;
          setUnfinishedSubtasks(unfinished);
        }
      }
    } catch (err) {
      console.error('Failed to fetch project overview data:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    
    const handleCreated = (e: CustomEvent) => {
      if (e.detail?.projectId === projectId) fetchData();
    };
    document.addEventListener('task-created', handleCreated as EventListener);
    return () => {
      document.removeEventListener('task-created', handleCreated as EventListener);
    };
  }, [projectId]);

  // Calculations
  const stats = useMemo(() => {
    const total = tasks.length;
    const completed = tasks.filter(t => t.status === 'Published').length;
    const inReview = tasks.filter(t => t.status === 'In Review').length;
    const inProgress = tasks.filter(t => t.status === 'In Design' || t.status === 'Draft').length;
    const overdue = tasks.filter(t => t.due_date && isPast(parseISO(t.due_date)) && !isToday(parseISO(t.due_date)) && t.status !== 'Published').length;
    
    // Percentages
    const completionPercent = total > 0 ? Math.round((completed / total) * 100) : 0;

    return { total, completed, inReview, inProgress, overdue, completionPercent };
  }, [tasks]);

  // Chart Data
  const chartData = useMemo(() => {
    const counts: Record<string, number> = {};
    tasks.forEach(t => {
      counts[t.status] = (counts[t.status] || 0) + 1;
    });
    // Ensure all standard statuses are present for a better looking bar chart
    const allStatuses = ['Idea', 'Draft', 'In Design', 'In Review', 'Needs Revision', 'Approved', 'Scheduled', 'Published'];
    const data = allStatuses.map(status => ({
      name: status,
      value: counts[status] || 0
    }));
    return data;
  }, [tasks]);

  // Milestones/Upcoming Tasks
  const upcomingTasks = useMemo(() => {
    return tasks
      .filter(t => t.due_date && t.status !== 'Published')
      .sort((a,b) => parseISO(a.due_date!).getTime() - parseISO(b.due_date!).getTime())
      .slice(0, 5);
  }, [tasks]);

  // Campaign Assignees & Members
  const activeMembers = useMemo(() => {
    const memberIds = new Set<string>();
    if (project?.owner_id) memberIds.add(project.owner_id);
    tasks.forEach(t => t.assignee_id && memberIds.add(t.assignee_id));
    campaignMembers.forEach(m => m.user_id && memberIds.add(m.user_id));
    
    return users.filter(u => memberIds.has(u.id));
  }, [tasks, users, campaignMembers, project]);

  // Project Owner Details
  const projectOwner = useMemo(() => {
    return users.find(u => u.id === project?.owner_id) || users[0];
  }, [users, project]);

  if (isLoading) {
    return (
      <div className="flex-1 h-full flex flex-col items-center justify-center p-8 bg-slate-50 dark:bg-slate-900/50">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-600 mb-4" />
        <p className="text-slate-500 font-medium text-sm">Loading campaign overview...</p>
      </div>
    );
  }

  // Circular progress dimensions
  const radius = 60;
  const stroke = 12;
  const normalizedRadius = radius - stroke * 2;
  const circumference = normalizedRadius * 2 * Math.PI;
  const strokeDashoffset = circumference - (stats.completionPercent / 100) * circumference;

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-8 bg-slate-50/50 dark:bg-slate-900/10 space-y-6">
      
      {/* Top Banner section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Progress Circular Hero Card */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm flex items-center justify-between group hover:shadow-md transition-all">
          <div className="space-y-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-500 flex items-center gap-1">
              <TrendingUp size={12}/> Campaign Completion
            </span>
            <h3 className="text-2xl font-bold text-slate-800 dark:text-white">Task Progress</h3>
            <p className="text-sm text-slate-400">
              {stats.completed} of {stats.total} content pieces published.
            </p>
          </div>
          
          <div className="relative flex items-center justify-center">
            <svg height={radius * 2} width={radius * 2} className="transform -rotate-90">
              <circle
                stroke="var(--color-border-light)"
                fill="transparent"
                strokeWidth={stroke}
                r={normalizedRadius}
                cx={radius}
                cy={radius}
                className="text-slate-100 dark:text-slate-800"
              />
              <circle
                stroke="#6366f1"
                fill="transparent"
                strokeWidth={stroke}
                strokeDasharray={circumference + ' ' + circumference}
                style={{ strokeDashoffset }}
                strokeLinecap="round"
                r={normalizedRadius}
                cx={radius}
                cy={radius}
                className="transition-all duration-1000 ease-out"
              />
            </svg>
            <span className="absolute text-xl font-extrabold text-slate-800 dark:text-white">
              {stats.completionPercent}%
            </span>
          </div>
        </div>

        {/* Dynamic Stats Grid */}
        <div className="lg:col-span-2 grid grid-cols-2 sm:grid-cols-5 gap-4">
          <StatMiniCard title="Total Work" value={stats.total} icon={FolderKanban} color="indigo" />
          <StatMiniCard title="In Progress" value={stats.inProgress} icon={Clock} color="amber" />
          <StatMiniCard title="In Review" value={stats.inReview} icon={ShieldCheck} color="blue" />
          <StatMiniCard title="Overdue Tasks" value={stats.overdue} icon={AlertCircle} color="rose" />
          <StatMiniCard title="Unfinished Subtasks" value={unfinishedSubtasks} icon={Loader2} color="slate" />
        </div>
      </div>

      {/* Main Grid Content */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* Left Side Column: Details & Chart */}
        <div className="lg:col-span-7 space-y-6">
          
          {/* Campaign Details Info Card */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm">
             <h3 className="font-bold text-base text-slate-900 dark:text-white mb-4 flex items-center gap-2">
               <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-900/40 text-indigo-500 flex items-center justify-center"><Calendar size={18}/></div>
               About Campaign
             </h3>
             <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed mb-6">
               {project.description || 'No description available for this campaign. Click Edit to add details.'}
             </p>
             
             <div className="grid grid-cols-2 sm:grid-cols-3 gap-6 pt-4 border-t border-slate-100 dark:border-slate-800/80 text-xs">
                <div>
                  <span className="text-slate-400 block mb-1 uppercase tracking-wider font-semibold">Priority</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200 uppercase">{project.health || 'Medium'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block mb-1 uppercase tracking-wider font-semibold">Timeline</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    {project.due_date ? format(parseISO(project.due_date), 'MMM d, yyyy') : 'No target date'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block mb-1 uppercase tracking-wider font-semibold">Owner</span>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <div className="w-5 h-5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex items-center justify-center text-[8px] font-extrabold border border-white dark:border-slate-800 shadow-sm flex-shrink-0">
                      {projectOwner?.avatar_url ? (
                        <img src={projectOwner.avatar_url} alt="owner" className="w-full h-full object-cover" />
                      ) : (
                        <span>{projectOwner?.full_name?.substring(0,2)?.toUpperCase() || 'U'}</span>
                      )}
                    </div>
                    <span className="font-bold text-slate-800 dark:text-slate-200 truncate max-w-[80px]">
                      {projectOwner?.full_name || 'Unassigned'}
                    </span>
                  </div>
                </div>
             </div>
          </div>

          {/* Task Status Bar Chart */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm flex flex-col h-[300px]">
             <h3 className="font-bold text-base text-slate-900 dark:text-white mb-4 flex items-center gap-2">
               <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-900/40 text-emerald-500 flex items-center justify-center"><TrendingUp size={18}/></div>
               Workflow Status Distribution
             </h3>
             <div className="flex-1 w-full relative select-none">
               {chartData.length === 0 ? (
                 <div className="text-slate-400 text-xs italic flex items-center justify-center h-full">No task data to analyze.</div>
               ) : (
                 <ResponsiveContainer width="100%" height="100%">
                   <BarChart
                     data={chartData}
                     margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                   >
                     <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" className="text-slate-200 dark:text-slate-800" />
                     <XAxis 
                       dataKey="name" 
                       tick={{ fontSize: 10, fill: 'currentColor' }} 
                       className="text-slate-500 dark:text-slate-400"
                       axisLine={false}
                       tickLine={false}
                     />
                     <YAxis 
                       tick={{ fontSize: 10, fill: 'currentColor' }} 
                       className="text-slate-500 dark:text-slate-400"
                       axisLine={false}
                       tickLine={false}
                     />
                     <Tooltip 
                       cursor={{ fill: 'rgba(99, 102, 241, 0.05)' }} 
                       contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)', backgroundColor: 'var(--tw-bg-opacity, white)' }} 
                     />
                     <Bar 
                       dataKey="value" 
                       fill="#6366f1" 
                       radius={[6, 6, 0, 0]} 
                       animationDuration={1500}
                     >
                       {chartData.map((entry, index) => (
                         <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                       ))}
                     </Bar>
                   </BarChart>
                 </ResponsiveContainer>
               )}
             </div>
          </div>
        </div>

        {/* Right Side Column: Media Assets & Team */}
        <div className="lg:col-span-5 space-y-6">
          
          {/* Media Assets Preview Library */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm flex flex-col">
             <h3 className="font-bold text-base text-slate-900 dark:text-white mb-4 flex items-center justify-between">
               <span className="flex items-center gap-2">
                 <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-900/40 text-blue-500 flex items-center justify-center"><ImageIcon size={18}/></div>
                 Media Assets Gallery
               </span>
               <div className="flex items-center gap-2">
                 <span className="text-xs font-semibold text-slate-400 bg-slate-50 dark:bg-slate-800 px-2 py-0.5 rounded-full">{mediaAssets.length} files</span>
                 {mediaAssets.length > 3 && (
                   <button type="button" 
                     onClick={() => setIsAssetsExpanded(true)}
                     className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/30 dark:hover:bg-indigo-900/50 px-2.5 py-1 rounded-lg transition-colors flex items-center gap-1"
                   >
                     <Maximize2 size={12} /> Expand
                   </button>
                 )}
               </div>
             </h3>
             
             <div className="grid grid-cols-3 gap-3">
               {mediaAssets.length === 0 ? (
                 <div className="col-span-3 py-6 text-center text-slate-400 text-sm">No media assets found in this campaign.</div>
               ) : (
                 mediaAssets.slice(0, 3).map((file, i) => {
                   const isImage = file.file_url.includes('unsplash.com') || ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'].includes(file.file_type.toLowerCase());
                   return (
                     <div key={i} className="group relative rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-800 aspect-square flex flex-col cursor-pointer transition-shadow hover:shadow-md" onClick={() => setSelectedFile(file)}>
                       <div className="flex-1 flex items-center justify-center p-2 relative">
                         {isImage ? (
                           <img src={file.file_url} alt={file.file_name} className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                         ) : file.file_type.toLowerCase() === 'pdf' ? (
                           <div className="absolute inset-0 w-full h-full overflow-hidden">
                             <iframe src={`${file.file_url}#toolbar=0&navpanes=0&scrollbar=0`} className="w-full h-full pointer-events-none" />
                           </div>
                         ) : (
                           <FileText size={24} className="text-slate-400" />
                         )}
                         <div className="absolute inset-0 bg-slate-900/0 group-hover:bg-slate-900/10 transition-colors" />
                       </div>
                       <div className="bg-white dark:bg-slate-900 p-2 border-t border-slate-100 dark:border-slate-800 absolute bottom-0 left-0 right-0">
                         <p className="text-[10px] font-semibold text-slate-800 dark:text-slate-200 truncate" title={file.file_name}>{file.file_name}</p>
                         <p className="text-[9px] text-slate-400">{Math.round((file.file_size || 0)/1024)} KB</p>
                       </div>
                     </div>
                   );
                 })
               )}
             </div>
          </div>

          {/* Milestones / Upcoming Deadlines list */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm">
             <h3 className="font-bold text-base text-slate-900 dark:text-white mb-4 flex items-center gap-2">
               <div className="w-8 h-8 rounded-lg bg-rose-50 dark:bg-rose-900/40 text-rose-500 flex items-center justify-center"><FileClock size={18}/></div>
               Upcoming Deadlines
             </h3>
             <div className="space-y-3">
               {upcomingTasks.map(task => {
                 const isOverdue = task.due_date && isPast(parseISO(task.due_date)) && !isToday(parseISO(task.due_date));
                 return (
                   <div key={task.id} onClick={() => setSelectedTask(task.id)} className="flex items-center justify-between p-3 rounded-2xl hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition-colors border border-transparent hover:border-slate-100 dark:hover:border-slate-800">
                     <div className="min-w-0 pr-4">
                       <p className="text-sm font-semibold text-slate-800 dark:text-slate-200 truncate">{task.title}</p>
                       <span className="text-[10px] text-slate-400 font-medium block mt-0.5">{task.channel || task.status}</span>
                     </div>
                     <span className={`text-[10px] font-bold px-2 py-0.5 rounded flex items-center gap-1 ${
                       isOverdue 
                         ? 'bg-rose-50 text-rose-700 dark:bg-rose-900/30' 
                         : 'bg-slate-100 text-slate-600 dark:bg-slate-800'
                     }`}>
                       {task.due_date ? format(parseISO(task.due_date), 'MMM d') : '-'}
                     </span>
                   </div>
                 );
               })}
               {upcomingTasks.length === 0 && (
                 <div className="py-6 text-center text-slate-400 text-xs italic flex flex-col items-center gap-2">
                   <CheckCircle2 size={24} className="text-slate-300 stroke-1" />
                   <span>All milestones achieved!</span>
                 </div>
               )}
             </div>
          </div>

          {/* Campaign Active Team List */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm">
             <h3 className="font-bold text-base text-slate-900 dark:text-white mb-4 flex items-center gap-2">
               <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-900/40 text-amber-500 flex items-center justify-center"><Users size={18}/></div>
               Active Project Team
             </h3>
             <div className="flex flex-wrap gap-3">
               {activeMembers.map(member => (
                 <div key={member.id} className="flex items-center gap-2 px-3 py-1.5 border border-slate-100 dark:border-slate-800 rounded-2xl bg-slate-50/50 dark:bg-slate-800/30">
                   <div className="w-6 h-6 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex items-center justify-center text-[9px] font-extrabold border border-white dark:border-slate-800 shadow-sm flex-shrink-0">
                     {member.avatar_url ? (
                       <img src={member.avatar_url} alt={member.full_name} className="w-full h-full object-cover" />
                     ) : (
                       <span>{member.full_name?.substring(0, 2)?.toUpperCase() || 'U'}</span>
                     )}
                   </div>
                   <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">{member.full_name.split(' ')[0]}</span>
                 </div>
               ))}
               {activeMembers.length === 0 && (
                 <span className="text-slate-400 text-xs italic">No team members assigned to tasks yet.</span>
               )}
             </div>
          </div>

        </div>
      </div>

      {/* File Preview Modal */}
      <FilePreviewModal 
        isOpen={!!selectedFile} 
        onClose={() => setSelectedFile(null)} 
        file={selectedFile} 
      />

      {/* Expanded Assets Gallery Modal */}
      {isAssetsExpanded && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-900/80 backdrop-blur-sm" onClick={() => setIsAssetsExpanded(false)}>
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-5xl max-h-[85vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95" onClick={e => e.stopPropagation()}>
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 gap-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2 whitespace-nowrap">
                <ImageIcon size={20} className="text-indigo-500" />
                Media Assets Gallery ({mediaAssets.length})
              </h2>
              <div className="flex items-center gap-4 w-full sm:w-auto">
                <div className="relative flex-1 sm:w-64">
                  <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input 
                    type="text" 
                    placeholder="Search files by name..." 
                    value={searchAssets}
                    onChange={(e) => setSearchAssets(e.target.value)}
                    className="w-full pl-9 pr-4 py-2 bg-slate-50 dark:bg-slate-800 border-none rounded-xl text-sm focus:ring-2 focus:ring-indigo-500/20 transition-all dark:text-white outline-none placeholder:text-slate-400"
                  />
                </div>
                <button type="button" onClick={() => setIsAssetsExpanded(false)} className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-slate-800 rounded-xl transition-colors flex-shrink-0">
                  <X size={20} />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-6 bg-slate-50/50 dark:bg-slate-950/50">
              {mediaAssets.filter(f => f.file_name.toLowerCase().includes(searchAssets.toLowerCase())).length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-slate-400">
                  <Search size={32} className="mb-3 opacity-20" />
                  <p>No files match "{searchAssets}"</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                  {mediaAssets.filter(f => f.file_name.toLowerCase().includes(searchAssets.toLowerCase())).map((file, i) => {
                     const isImage = file.file_url.includes('unsplash.com') || ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'].includes(file.file_type.toLowerCase());
                     return (
                       <div key={i} className="group relative rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-800 aspect-square flex flex-col cursor-pointer transition-all hover:-translate-y-1 hover:shadow-lg hover:border-indigo-300 dark:hover:border-indigo-500/50" onClick={() => setSelectedFile(file)}>
                         <div className="flex-1 flex items-center justify-center p-2 relative bg-slate-100/50 dark:bg-slate-900/50">
                           {isImage ? (
                             <img src={file.file_url} alt={file.file_name} className="absolute inset-0 w-full h-full object-cover" />
                           ) : file.file_type.toLowerCase() === 'pdf' ? (
                             <div className="absolute inset-0 w-full h-full overflow-hidden">
                               <iframe src={`${file.file_url}#toolbar=0&navpanes=0&scrollbar=0`} className="w-full h-full pointer-events-none" />
                             </div>
                           ) : (
                             <FileText size={28} className="text-slate-400 group-hover:text-indigo-400 transition-colors" />
                           )}
                         <div className="absolute inset-0 bg-slate-900/0 group-hover:bg-slate-900/10 transition-colors flex items-center justify-center opacity-100 lg:opacity-0 lg:group-hover:opacity-100">
                           <Maximize2 size={24} className="text-white drop-shadow-md" />
                         </div>
                       </div>
                       <div className="bg-white dark:bg-slate-900 p-2.5 border-t border-slate-100 dark:border-slate-800 absolute bottom-0 left-0 right-0">
                         <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate" title={file.file_name}>{file.file_name}</p>
                         <p className="text-[10px] text-slate-400 uppercase">{file.file_type} • {Math.round((file.file_size || 0)/1024)} KB</p>
                       </div>
                     </div>
                   );
                 })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StatMiniCard({ title, value, icon: Icon, color }: { title: string, value: string | number, icon: any, color: 'indigo' | 'amber' | 'rose' | 'blue' | 'slate' }) {
  const styles = {
    indigo: 'bg-indigo-50/70 border-indigo-100/50 text-indigo-600 dark:bg-indigo-900/20 dark:border-indigo-800/30 dark:text-indigo-400',
    amber: 'bg-amber-50/70 border-amber-100/50 text-amber-600 dark:bg-amber-900/20 dark:border-amber-800/30 dark:text-amber-400',
    rose: 'bg-rose-50/70 border-rose-100/50 text-rose-600 dark:bg-rose-900/20 dark:border-rose-800/30 dark:text-rose-400',
    blue: 'bg-blue-50/70 border-blue-100/50 text-blue-600 dark:bg-blue-900/20 dark:border-blue-800/30 dark:text-blue-400',
    slate: 'bg-slate-50/70 border-slate-100/50 text-slate-600 dark:bg-slate-900/20 dark:border-slate-800/30 dark:text-slate-400'
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 shadow-sm flex flex-col justify-between group hover:shadow-md transition-all">
       <div className={`w-10 h-10 rounded-xl flex items-center justify-center border ${styles[color]} group-hover:scale-105 transition-transform shadow-sm`}>
         <Icon size={18} />
       </div>
       <div className="mt-4">
         <p className="text-2xl font-black text-slate-800 dark:text-white leading-none tracking-tight">{value}</p>
         <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mt-1.5">{title}</span>
       </div>
    </div>
  );
}
