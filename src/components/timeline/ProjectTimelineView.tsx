import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useAppStore } from '../../store/appStore';
import { useAuthStore } from '../../store/authStore';
import { taskService } from '../../services/taskService';
import { profileService } from '../../services/profileService';
import { Task, UserProfile } from '../../types';
import { 
  format, 
  parseISO, 
  isPast, 
  isToday, 
  addDays, 
  subDays,
  differenceInDays, 
  startOfDay,
  startOfMonth, 
  endOfMonth, 
  eachDayOfInterval, 
  isSameDay,
  isSameMonth,
  startOfWeek,
  endOfWeek
} from 'date-fns';
import { 
  Plus, 
  Trash2, 
  Link2, 
  X, 
  ChevronLeft, 
  ChevronRight, 
  Sparkles, 
  Clock, 
  ArrowRight,
  Loader2,
  Calendar,
  AlertTriangle,
  ChevronLast,
  ChevronFirst,
  Info
} from 'lucide-react';
import { showToast } from '../../lib/toast';
import { ConfirmDialog } from '../ui/ConfirmDialog';

interface ProjectTimelineViewProps {
  projectId: string;
  filterText?: string;
}

interface DependencyRelation {
  id: string;
  task_id: string;
  depends_on_task_id: string;
}

const getPriorityColor = (priority: string) => {
  switch (priority) {
    case 'Urgent': return 'from-rose-500 to-red-600 dark:from-rose-600 dark:to-red-700 text-white';
    case 'High': return 'from-amber-500 to-orange-600 dark:from-amber-600 dark:to-orange-700 text-white';
    case 'Medium': return 'from-indigo-500 to-blue-600 dark:from-indigo-600 dark:to-blue-700 text-white';
    default: return 'from-slate-400 to-slate-500 dark:from-slate-600 dark:to-slate-700 text-white';
  }
};

export function ProjectTimelineView({ projectId, filterText = '' }: ProjectTimelineViewProps) {
  const { setSelectedTask } = useAppStore();
  const { workspace: authWorkspace } = useAuthStore();
  
  const [tasks, setTasks] = useState<Task[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [dependencies, setDependencies] = useState<DependencyRelation[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [zoomLevel, setZoomLevel] = useState<'day' | 'week'>('day');
  
  // Date range of the timeline (default to today - 5 days to today + 25 days)
  // Date range of the timeline (default to today - 5 days to today + 25 days)
  const [timelineStartDate, setTimelineStartDate] = useState(subDays(startOfDay(new Date()), 5));
  const [timelineEndDate, setTimelineEndDate] = useState(addDays(startOfDay(new Date()), 25));
  
  // Collapsible Task Sidebar
  const [isSidebarOpen, setSidebarOpen] = useState(true);
  
  // Dependency creation form
  const [isDepPanelOpen, setDepPanelOpen] = useState(false);
  const [blockingTaskId, setBlockingTaskId] = useState('');
  const [blockedTaskId, setBlockedTaskId] = useState('');
  const [isSavingDep, setIsSavingDep] = useState(false);
  const [hoveredDependency, setHoveredDependency] = useState<string | null>(null);

  // Confirm Dialog State
  const [confirmState, setConfirmState] = useState<{ isOpen: boolean; idToDelete: string | null; blockingTitle?: string; blockedTitle?: string }>({ isOpen: false, idToDelete: null });

  const rowHeight = 56;
  const colWidth = zoomLevel === 'day' ? 48 : 96;

  const fetchTimelineData = async () => {
    setIsLoading(true);
    try {
      const [tasksData, usersData] = await Promise.all([
        taskService.listTasksByCampaign(projectId),
        profileService.getProfiles()
      ]);

      setTasks(tasksData);
      setUsers(usersData);

      // Fetch dependencies
      const allDeps: DependencyRelation[] = [];
      const isDemo = !tasksData.some(t => t.id.length > 10); // Simple check for uuid vs short mock id
      
      if (isDemo) {
        // Hydrate mock dependencies for campaign p1 in demo mode
        if (projectId === 'p1') {
          allDeps.push(
            { id: 'dep1', task_id: 't2', depends_on_task_id: 't1' }, // t2 (design visual) depends on t1 (caption)
            { id: 'dep2', task_id: 't3', depends_on_task_id: 't2' }  // t3 (approve visual) depends on t2 (design visual)
          );
        }
      } else {
        // Fetch from Supabase
        await Promise.all(
          tasksData.map(async (task) => {
            const deps = await taskService.getTaskDependencies(task.id);
            if (deps && deps.blockedBy) {
              deps.blockedBy.forEach((d: any) => {
                allDeps.push({
                  id: d.id,
                  task_id: d.task_id,
                  depends_on_task_id: d.depends_on_task_id
                });
              });
            }
          })
        );
      }
      setDependencies(allDeps);
    } catch (err) {
      console.error('Failed to load timeline data:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchTimelineData();

    const handleCreated = (e: CustomEvent) => {
      if (e.detail?.projectId === projectId) fetchTimelineData();
    };
    document.addEventListener('task-created', handleCreated as EventListener);
    return () => {
      document.removeEventListener('task-created', handleCreated as EventListener);
    };
  }, [projectId]);

  // Handle updates to task dates directly via inputs
  const handleDateChange = async (task: Task, field: 'start_date' | 'due_date', value: string) => {
    const originalTasks = [...tasks];
    
    // Validate ordering
    let startVal = field === 'start_date' ? value : (task.start_date || value);
    let endVal = field === 'due_date' ? value : (task.due_date || value);
    
    if (startVal && endVal && startVal > endVal) {
      if (field === 'start_date') endVal = startVal;
      else startVal = endVal;
    }

    // Optimistic Update
    setTasks(prev => prev.map(t => t.id === task.id ? { ...t, start_date: startVal, due_date: endVal } : t));

    try {
      await taskService.updateTask(task.id, { 
        start_date: startVal, 
        due_date: endVal 
      });
      document.dispatchEvent(new CustomEvent('task-updated', { detail: { taskId: task.id } }));
      document.dispatchEvent(new CustomEvent('task-created', { detail: { projectId } }));
    } catch (err) {
      console.error('Failed to update task dates:', err);
      setTasks(originalTasks); // revert
    }
  };

  // Add dependency relation
  const handleAddDependency = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!blockingTaskId || !blockedTaskId || blockingTaskId === blockedTaskId) return;
    
    const duplicate = dependencies.some(
      d => d.task_id === blockedTaskId && d.depends_on_task_id === blockingTaskId
    );
    if (duplicate) {
      showToast.error('This dependency link already exists!');
      return;
    }

    setIsSavingDep(true);
    const isDemo = !blockingTaskId.includes('-'); // UUID check
    
    try {
      if (isDemo) {
        const newDep: DependencyRelation = {
          id: `dep-${Date.now()}`,
          task_id: blockedTaskId,
          depends_on_task_id: blockingTaskId
        };
        setDependencies(prev => [...prev, newDep]);
      } else {
        const data = await taskService.createTaskDependency(blockedTaskId, blockingTaskId);
        if (data) {
          setDependencies(prev => [...prev, {
            id: data.id,
            task_id: data.task_id,
            depends_on_task_id: data.depends_on_task_id
          }]);
        }
      }
      setBlockingTaskId('');
      setBlockedTaskId('');
      setDepPanelOpen(false);
    } catch (err) {
      console.error('Failed to create dependency:', err);
    } finally {
      setIsSavingDep(false);
    }
  };

  // Delete dependency relation
  const handleDeleteDependencyClick = (depId: string, blockingTitle: string, blockedTitle: string) => {
    setConfirmState({ isOpen: true, idToDelete: depId, blockingTitle, blockedTitle });
  };

  const confirmDeleteDependency = async () => {
    const depId = confirmState.idToDelete;
    if (!depId) return;
    const isDemo = !depId.includes('-');
    try {
      if (isDemo) {
        setDependencies(prev => prev.filter(d => d.id !== depId));
      } else {
        await taskService.deleteTaskDependency(depId);
        setDependencies(prev => prev.filter(d => d.id !== depId));
      }
      setHoveredDependency(null);
    } catch (err) {
      console.error('Failed to delete dependency:', err);
    } finally {
      setConfirmState({ isOpen: false, idToDelete: null });
    }
  };

  // Filter tasks based on text
  const filteredTasks = useMemo(() => {
    return tasks.filter(t => {
      if (!filterText.trim()) return true;
      const term = filterText.toLowerCase();
      return t.title.toLowerCase().includes(term) || (t.description || '').toLowerCase().includes(term);
    });
  }, [tasks, filterText]);

  // Dynamically calculate effective bounds to ensure all tasks fit
  const effectiveDateBounds = useMemo(() => {
    let minD = timelineStartDate;
    let maxD = timelineEndDate;

    if (filteredTasks.length > 0) {
      const allDates = filteredTasks.flatMap(t => {
        const defaultStart = t.due_date ? subDays(startOfDay(parseISO(t.due_date)), 3) : startOfDay(new Date());
        const parsedStart = t.start_date ? startOfDay(parseISO(t.start_date)) : defaultStart;
        const parsedEnd = t.due_date ? startOfDay(parseISO(t.due_date)) : addDays(parsedStart, 3);
        return [parsedStart, parsedEnd];
      });
      
      const tasksMin = new Date(Math.min(...allDates.map(d => d.getTime())));
      const tasksMax = new Date(Math.max(...allDates.map(d => d.getTime())));

      // Add padding
      if (tasksMin < minD) {
        minD = subDays(tasksMin, zoomLevel === 'day' ? 5 : 14);
      }
      if (tasksMax > maxD) {
        maxD = addDays(tasksMax, zoomLevel === 'day' ? 10 : 28);
      }
    }

    return { effectiveStart: minD, effectiveEnd: maxD };
  }, [timelineStartDate, timelineEndDate, filteredTasks, zoomLevel]);

  const { effectiveStart, effectiveEnd } = effectiveDateBounds;

  // Map tasks to their timeline positioning details
  const timelineTasks = useMemo(() => {
    return filteredTasks.map(task => {
      const defaultStart = task.due_date ? subDays(startOfDay(parseISO(task.due_date)), 3) : startOfDay(new Date());
      const defaultEnd = task.due_date ? startOfDay(parseISO(task.due_date)) : addDays(defaultStart, 3);
      
      const parsedStart = task.start_date ? startOfDay(parseISO(task.start_date)) : defaultStart;
      const parsedEnd = task.due_date ? startOfDay(parseISO(task.due_date)) : defaultEnd;
      
      const startDiff = differenceInDays(parsedStart, effectiveStart);
      const duration = differenceInDays(parsedEnd, parsedStart) + 1;
      
      const left = startDiff * colWidth;
      const width = Math.max(duration * colWidth, 24);

      return {
        task,
        parsedStart,
        parsedEnd,
        left,
        width,
        isMockedStart: !task.start_date,
        isMockedEnd: !task.due_date
      };
    });
  }, [filteredTasks, effectiveStart, colWidth]);

  // Generate grid columns based on Zoom Level
  const timeColumns = useMemo(() => {
    if (zoomLevel === 'day') {
      return eachDayOfInterval({ start: effectiveStart, end: effectiveEnd });
    } else {
      const days = eachDayOfInterval({ start: effectiveStart, end: effectiveEnd });
      const weeksMap: Record<string, Date> = {};
      days.forEach(day => {
        const ws = startOfWeek(day);
        if (ws >= effectiveStart && ws <= effectiveEnd) {
          weeksMap[ws.toISOString()] = ws;
        }
      });
      return Object.values(weeksMap).sort((a,b) => a.getTime() - b.getTime());
    }
  }, [effectiveStart, effectiveEnd, zoomLevel]);

  // Move timeline window forward/backward
  const scrollTimeline = (direction: 'prev' | 'next') => {
    const step = zoomLevel === 'day' ? 7 : 30;
    if (direction === 'prev') {
      setTimelineStartDate(prev => subDays(prev, step));
      setTimelineEndDate(prev => subDays(prev, step));
    } else {
      setTimelineStartDate(prev => addDays(prev, step));
      setTimelineEndDate(prev => addDays(prev, step));
    }
  };

  // Zoom controls
  const handleZoom = (level: 'day' | 'week') => {
    setZoomLevel(level);
    if (level === 'week') {
      setTimelineStartDate(subDays(new Date(), 14));
      setTimelineEndDate(addDays(new Date(), 70));
    } else {
      setTimelineStartDate(subDays(new Date(), 5));
      setTimelineEndDate(addDays(new Date(), 25));
    }
  };

  // SVG Dependency lines drawing coordinates
  const dependencyLines = useMemo(() => {
    const lines: { id: string, path: string, x1: number, y1: number, x2: number, y2: number, blockingTitle: string, blockedTitle: string }[] = [];
    
    dependencies.forEach(dep => {
      const idxBlocking = timelineTasks.findIndex(t => t.task.id === dep.depends_on_task_id);
      const idxBlocked = timelineTasks.findIndex(t => t.task.id === dep.task_id);
      
      if (idxBlocking !== -1 && idxBlocked !== -1) {
        const blocking = timelineTasks[idxBlocking];
        const blocked = timelineTasks[idxBlocked];

        const x1 = blocking.left + blocking.width;
        const y1 = idxBlocking * rowHeight + (rowHeight / 2);

        const x2 = blocked.left;
        const y2 = idxBlocked * rowHeight + (rowHeight / 2);

        const offset = Math.max(Math.abs(x2 - x1) * 0.4, 20);
        const cp1x = x1 + offset;
        const cp1y = y1;
        const cp2x = x2 - offset;
        const cp2y = y2;

        const path = `M ${x1} ${y1} C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${x2} ${y2}`;

        lines.push({
          id: dep.id,
          path,
          x1, y1, x2, y2,
          blockingTitle: blocking.task.title,
          blockedTitle: blocked.task.title
        });
      }
    });

    return lines;
  }, [dependencies, timelineTasks]);

  if (isLoading) {
    return (
      <div className="flex-1 h-full flex flex-col items-center justify-center p-8 bg-slate-50 dark:bg-slate-900/50">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-600 mb-4" />
        <p className="text-slate-500 font-medium text-sm">Loading timeline board...</p>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white dark:bg-slate-900 overflow-hidden relative">
      
      {/* Timeline Control Bar */}
      <div className="flex-shrink-0 px-6 py-4 border-b border-slate-100 dark:border-slate-800/80 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-4 z-20">
        
        {/* Navigation & Zoom */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl shadow-inner">
            <button type="button" 
              onClick={() => scrollTimeline('prev')}
              className="p-1.5 hover:bg-white dark:hover:bg-slate-700 rounded-lg text-slate-600 dark:text-slate-300 transition-all hover:scale-105 active:scale-95"
            >
              <ChevronLeft size={16} />
            </button>
            <button type="button" 
              onClick={() => {
                setTimelineStartDate(subDays(new Date(), 5));
                setTimelineEndDate(addDays(new Date(), 25));
              }}
              className="px-3 py-1.5 text-xs font-semibold hover:bg-white dark:hover:bg-slate-700 rounded-lg text-slate-600 dark:text-slate-300 transition-colors"
            >
              Today
            </button>
            <button type="button" 
              onClick={() => scrollTimeline('next')}
              className="p-1.5 hover:bg-white dark:hover:bg-slate-700 rounded-lg text-slate-600 dark:text-slate-300 transition-all hover:scale-105 active:scale-95"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl shadow-inner">
            <button type="button" 
              onClick={() => handleZoom('day')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${zoomLevel === 'day' ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-white shadow-sm' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}
            >
              Day view
            </button>
            <button type="button" 
              onClick={() => handleZoom('week')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${zoomLevel === 'week' ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-white shadow-sm' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}
            >
              Week view
            </button>
          </div>
        </div>

        {/* Action Controls & Legends */}
        <div className="flex items-center gap-3">
          <button type="button" 
            onClick={() => setDepPanelOpen(!isDepPanelOpen)}
            className={`px-4 py-2 border rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 hover:scale-105 active:scale-95 shadow-sm ${
              isDepPanelOpen 
                ? 'bg-indigo-50 border-indigo-200 text-indigo-600 dark:bg-indigo-950/20 dark:border-indigo-800/40 dark:text-indigo-400' 
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200'
            }`}
          >
            <Link2 size={14} /> Links Manager
          </button>
          
          <div className="hidden md:flex items-center gap-4 text-xs text-slate-400 font-medium">
             <div className="flex items-center gap-1.5">
               <span className="w-3 h-3 rounded bg-gradient-to-r from-rose-500 to-red-600 block shadow-sm" /> Urgent
             </div>
             <div className="flex items-center gap-1.5">
               <span className="w-3 h-3 rounded bg-gradient-to-r from-amber-500 to-orange-600 block shadow-sm" /> High
             </div>
             <div className="flex items-center gap-1.5">
               <span className="w-3 h-3 rounded bg-gradient-to-r from-indigo-500 to-blue-600 block shadow-sm" /> Medium
             </div>
          </div>
        </div>
      </div>

      {/* Dependency Links Overlay Modal / Panel */}
      {isDepPanelOpen && (
         <div className="flex-shrink-0 bg-slate-50 dark:bg-slate-800/30 border-b border-slate-200 dark:border-slate-800 p-5 z-20 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 relative animate-in slide-in-from-top duration-200">
           <form onSubmit={handleAddDependency} className="flex flex-wrap items-center gap-4 text-sm font-medium w-full md:w-auto">
             <span className="text-slate-700 dark:text-slate-300 font-semibold flex items-center gap-1.5"><Sparkles size={16} className="text-indigo-500"/> Link dependencies:</span>
             
             <select 
               value={blockingTaskId}
               onChange={e => setBlockingTaskId(e.target.value)}
               className="px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-1 focus:ring-indigo-500 text-xs text-slate-700 dark:text-slate-200 max-w-xs"
               required
             >
                <option value="">Select Blocking Task...</option>
                {tasks.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}
             </select>
             
             <ArrowRight size={16} className="text-slate-400" />
             
             <select 
               value={blockedTaskId}
               onChange={e => setBlockedTaskId(e.target.value)}
               className="px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-1 focus:ring-indigo-500 text-xs text-slate-700 dark:text-slate-200 max-w-xs"
               required
             >
                <option value="">Select Blocked Task...</option>
                {tasks.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}
             </select>

             <button 
               type="submit"
               disabled={isSavingDep || !blockingTaskId || !blockedTaskId}
               className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold shadow-md shadow-indigo-600/10 transition-all hover:scale-105 active:scale-95 disabled:opacity-50 disabled:scale-100 flex items-center gap-1"
             >
               {isSavingDep ? <Loader2 size={12} className="animate-spin" /> : <Plus size={14} />} Link Tasks
             </button>
           </form>

           {/* Active Link Connections */}
           <div className="flex flex-wrap items-center gap-3 text-xs w-full md:w-auto overflow-x-auto max-h-[80px]">
             {dependencies.length === 0 ? (
               <span className="text-slate-400 italic text-[11px] flex items-center gap-1"><Info size={12}/> No custom links established.</span>
             ) : (
               dependencies.map(dep => {
                 const blockName = tasks.find(t => t.id === dep.depends_on_task_id)?.title || 'Task';
                 const blockedName = tasks.find(t => t.id === dep.task_id)?.title || 'Task';
                 return (
                   <div 
                     key={dep.id} 
                     className="px-2.5 py-1 bg-indigo-50 dark:bg-indigo-950/20 text-indigo-700 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-900/30 rounded-lg flex items-center gap-1.5 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-100 dark:hover:bg-rose-950/20 dark:hover:text-rose-400 dark:hover:border-rose-900/30 transition-colors cursor-pointer group"
                     onClick={() => handleDeleteDependencyClick(dep.id, blockName, blockedName)}
                     title="Click to delete this link"
                   >
                     <span className="font-semibold max-w-[100px] truncate">{blockName}</span>
                     <ArrowRight size={10} className="opacity-60" />
                     <span className="font-semibold max-w-[100px] truncate">{blockedName}</span>
                     <X size={10} className="opacity-50 group-hover:opacity-100" />
                   </div>
                 );
               })
             )}
           </div>
         </div>
      )}

      {/* Main Grid & Side-list Wrapper */}
      <div className="flex-1 flex overflow-hidden relative">
        
        {/* Toggle Sidebar Buttons */}
        <button type="button" 
          onClick={() => setSidebarOpen(!isSidebarOpen)}
          className="absolute left-0 top-3 bg-slate-900/80 hover:bg-slate-900 text-white p-1.5 rounded-r-lg z-30 shadow-md border-r border-y border-slate-700 hover:scale-105 active:scale-95 transition-all"
        >
          {isSidebarOpen ? <ChevronFirst size={16} /> : <ChevronLast size={16} />}
        </button>

        {/* Left Panel: Tasks Sidebar List */}
        {isSidebarOpen && (
          <div className="w-[300px] border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex-shrink-0 flex flex-col min-h-0 select-none animate-in slide-in-from-left duration-200">
            {/* Sidebar list headers */}
            <div className="h-12 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30 px-6 flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
              <span>Task List</span>
              <span>Assignee</span>
            </div>
            
            {/* Sidebar list rows */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60 pb-10 scrollbar-none">
              {timelineTasks.map(({ task }) => (
                <div 
                  key={task.id} 
                  onClick={() => setSelectedTask(task.id)}
                  className="h-[56px] px-6 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer group transition-colors"
                >
                  <span className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate pr-4 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                    {task.title}
                  </span>
                  
                  {/* Assignee initials badge */}
                  <div className="w-6 h-6 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex items-center justify-center border border-slate-200 dark:border-slate-700 flex-shrink-0 shadow-sm">
                    <span className="text-[9px] font-bold text-slate-500 dark:text-slate-400">
                      {users.find(u => u.id === task.assignee_id)?.full_name?.substring(0, 2)?.toUpperCase() || 'U'}
                    </span>
                  </div>
                </div>
              ))}
              {timelineTasks.length === 0 && (
                <div className="p-6 text-center text-slate-400 text-xs italic">No tasks found.</div>
              )}
            </div>
          </div>
        )}

        {/* Right Panel: Horizontal Gantt Scroll Grid */}
        <div className="flex-1 overflow-auto bg-slate-50/50 dark:bg-slate-900/20 flex flex-col min-h-0 relative select-none scrollbar-thin scrollbar-thumb-slate-300 dark:scrollbar-thumb-slate-700">
          
          {/* Header Row (Months and Days/Weeks) */}
          <div className="h-12 flex flex-col sticky top-0 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800/80 z-20 flex-shrink-0 min-w-max select-none">
            
            {/* Subheader: Column date units */}
            <div className="flex h-full">
              {timeColumns.map((col, idx) => {
                const label = zoomLevel === 'day' ? format(col, 'd') : `W${idx+1}`;
                const isWeekend = zoomLevel === 'day' && (col.getDay() === 0 || col.getDay() === 6);
                const isCurrentDay = isSameDay(col, new Date());
                
                return (
                  <div 
                    key={col.toISOString()} 
                    style={{ width: colWidth }}
                    className={`flex flex-col items-center justify-center text-[10px] font-semibold flex-shrink-0 border-r border-slate-100 dark:border-slate-800/60 ${
                      isCurrentDay 
                        ? 'bg-indigo-50/80 text-indigo-600 dark:bg-indigo-950/20 dark:text-indigo-400 font-bold' 
                        : isWeekend 
                          ? 'bg-slate-50 text-slate-400 dark:bg-slate-900/30' 
                          : 'text-slate-500'
                    }`}
                  >
                    <span className="opacity-45 uppercase text-[8px] font-bold">
                      {zoomLevel === 'day' ? format(col, 'EEE') : format(col, 'MMM')}
                    </span>
                    <span>{label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Grid Content Area (SVG Lines + Task bars) */}
          <div className="flex-1 min-w-max relative pb-10">
            
            {/* SVG Canvas to render lines for blockers */}
            <svg 
              className="absolute inset-0 pointer-events-auto z-10" 
              style={{ 
                height: timelineTasks.length * rowHeight, 
                width: timeColumns.length * colWidth 
              }}
            >
              <defs>
                <marker 
                  id="arrow" 
                  viewBox="0 0 10 10" 
                  refX="6" 
                  refY="5" 
                  markerWidth="6" 
                  markerHeight="6" 
                  orient="auto-start-reverse"
                >
                  <path d="M 0 2 L 10 5 L 0 8 z" fill="#818CF8" />
                </marker>
              </defs>

              {dependencyLines.map(line => {
                const isHovered = hoveredDependency === line.id;
                return (
                  <g key={line.id}>
                    <path 
                      d={line.path}
                      stroke="transparent"
                      strokeWidth="12"
                      fill="none"
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredDependency(line.id)}
                      onMouseLeave={() => setHoveredDependency(null)}
                      onClick={() => {
                        handleDeleteDependencyClick(line.id, line.blockingTitle, line.blockedTitle);
                      }}
                    />
                    
                    <path 
                      d={line.path}
                      stroke={isHovered ? '#EF4444' : '#818CF8'}
                      strokeWidth={isHovered ? '3' : '2'}
                      strokeDasharray={isHovered ? 'none' : '4 2'}
                      fill="none"
                      markerEnd="url(#arrow)"
                      className="transition-all duration-150 pointer-events-none"
                    />
                  </g>
                );
              })}
            </svg>

            {/* Vertical grid lines drawn in background */}
            <div className="absolute inset-0 flex pointer-events-none z-0">
              {timeColumns.map((col) => {
                const isWeekend = zoomLevel === 'day' && (col.getDay() === 0 || col.getDay() === 6);
                return (
                  <div 
                    key={`line-${col.toISOString()}`} 
                    style={{ width: colWidth }}
                    className={`h-full border-r border-slate-100 dark:border-slate-800/40 flex-shrink-0 ${isWeekend ? 'bg-slate-50/50 dark:bg-slate-900/10' : ''}`}
                  />
                );
              })}
            </div>

            {/* Horizontal rows containing Gantt bar cards */}
            <div className="relative z-10 flex flex-col divide-y divide-slate-100 dark:divide-slate-800/40">
              {timelineTasks.map(({ task, left, width, parsedStart, parsedEnd, isMockedStart, isMockedEnd }) => {
                const barColor = getPriorityColor(task.priority);
                const hasBlockers = dependencies.some(d => d.task_id === task.id);
                
                return (
                  <div 
                    key={task.id} 
                    style={{ height: rowHeight }}
                    className="flex items-center relative min-w-max hover:bg-slate-100/30 dark:hover:bg-slate-800/10 transition-colors"
                  >
                    
                    {/* Task Gantt Bar */}
                    <div 
                      style={{ 
                        left: left, 
                        width: width
                      }}
                      className="absolute h-8 rounded-full shadow-sm hover:shadow-md hover:scale-[1.01] hover:brightness-105 active:scale-100 transition-all select-none flex items-center justify-between px-3 cursor-pointer group bg-gradient-to-r relative overflow-hidden"
                      onClick={() => setSelectedTask(task.id)}
                    >
                      <div className={`absolute inset-0 bg-gradient-to-r ${barColor} opacity-90`} />

                      <div className="relative z-10 flex items-center gap-1.5 min-w-0 pr-2">
                        {hasBlockers && <Clock size={12} className="text-white animate-pulse" />}
                        <span className="text-[11px] font-bold text-white truncate drop-shadow-sm select-none">
                          {task.title}
                        </span>
                      </div>
                      
                      <div className="relative z-10 flex items-center gap-1 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity bg-black/10 backdrop-blur-md rounded-md px-1 select-none pointer-events-auto flex-shrink-0">
                        <input 
                          type="date"
                          value={format(parsedStart, 'yyyy-MM-dd')}
                          onClick={e => e.stopPropagation()}
                          onChange={e => handleDateChange(task, 'start_date', e.target.value)}
                          className="w-[18px] h-[18px] bg-transparent border-none opacity-0 absolute cursor-pointer"
                        />
                        <Calendar size={10} className="text-white/80 shrink-0" />
                        <span className="text-[9px] font-semibold text-white/90 whitespace-nowrap flex-shrink-0">
                          {format(parsedStart, 'd')} - {format(parsedEnd, 'd')}
                        </span>
                        <input 
                          type="date"
                          value={format(parsedEnd, 'yyyy-MM-dd')}
                          onClick={e => e.stopPropagation()}
                          onChange={e => handleDateChange(task, 'due_date', e.target.value)}
                          className="w-[18px] h-[18px] bg-transparent border-none opacity-0 absolute right-1 cursor-pointer"
                        />
                      </div>
                      
                    </div>
                  </div>
                );
              })}
              {timelineTasks.length === 0 && (
                <div style={{ height: 100 }} className="flex items-center justify-center text-slate-400 text-xs italic">
                  No tasks to display in chart.
                </div>
              )}
            </div>

          </div>

        </div>

      </div>

      <ConfirmDialog
        open={confirmState.isOpen}
        title="Delete Dependency"
        description={`Are you sure you want to delete dependency link: "${confirmState.blockingTitle}" -> "${confirmState.blockedTitle}"?`}
        confirmLabel="Delete"
        onConfirm={confirmDeleteDependency}
        onCancel={() => setConfirmState({ isOpen: false, idToDelete: null })}
      />
    </div>
  );
}
