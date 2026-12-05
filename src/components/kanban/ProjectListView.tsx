import React, { useMemo, useState, useEffect, useRef } from 'react';
import { useAppStore } from '../../store/appStore';
import { format, parseISO } from 'date-fns';
import { CheckCircle2, MessageSquare, MoreHorizontal, Loader2, ChevronDown, ChevronRight, Paperclip, LayoutGrid, GitBranch } from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { sectionService } from '../../services/sectionService';
import { taskService } from '../../services/taskService';
import { profileService } from '../../services/profileService';
import { campaignService } from '../../services/campaignService';
import { getInitials } from '../../lib/utils';
import { Task, Section, UserProfile } from '../../types';
import { ProjectSubViewSkeleton } from '../layout/LoadingSkeleton';
import {
  resolveSectionColor,
  resolveSectionCategory,
  getTaskStatusForSection,
  isTaskFinished,
} from '../../utils/sectionUtils';

// DnD imports
import { DndContext, DragOverlay, closestCorners, KeyboardSensor, MouseSensor, TouchSensor, useSensor, useSensors, DragStartEvent, DragEndEvent, DragOverEvent, useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy, useSortable, sortableKeyboardCoordinates, arrayMove } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

function SortableTaskRow({ task, index, isFinishedSection, subtaskCounts, users, handleToggleTaskStatus, setSelectedTask, isReadonly }: any) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    data: { type: 'Task', task }
  });
  const finished = Boolean(isFinishedSection || isTaskFinished(task));

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  };

  return (
    <tr 
      ref={setNodeRef}
      style={{ ...style, touchAction: 'manipulation' }}
      onClick={() => setSelectedTask(task.id)}
      className={`hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer group transition-colors block sm:table-row border-b border-slate-100 sm:border-none dark:border-slate-800 relative py-2 sm:py-0 select-none ${isDragging ? 'bg-white dark:bg-slate-800 shadow-xl z-50' : ''}`}
    >
      <td className="p-3 text-center text-slate-400 font-medium text-xs hidden sm:table-cell w-16">
        <div className="flex items-center justify-center gap-1">
          <div {...(!isReadonly ? attributes : {})} {...(!isReadonly ? listeners : {})} className={`opacity-100 lg:opacity-0 lg:group-hover:opacity-100 hover:text-slate-600 transition-opacity p-1 -ml-2 rounded ${!isReadonly ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'}`} onClick={e => e.stopPropagation()}>
            <LayoutGrid size={14} />
          </div>
          <span>{index + 1}</span>
        </div>
      </td>
      <td className="p-3 block sm:table-cell w-full">
        <div className="flex items-start sm:items-center gap-3">
          {/* Drag handle for mobile */}
          <div {...(!isReadonly ? attributes : {})} {...(!isReadonly ? listeners : {})} className={`sm:hidden text-slate-300 p-1 mt-0.5 ${!isReadonly ? 'active:text-[#7C6AF2] cursor-grab active:cursor-grabbing' : ''}`} onClick={e => e.stopPropagation()}>
            <LayoutGrid size={16} />
          </div>
          
          <button type="button" 
            onClick={(e) => !isReadonly && handleToggleTaskStatus(e, task)}
            disabled={isReadonly}
            className={`transition-colors flex-shrink-0 mt-0.5 sm:mt-0 ${finished ? 'text-emerald-500' : 'text-slate-300 hover:text-emerald-400'} ${isReadonly ? 'cursor-default opacity-50' : ''}`}
          >
            <CheckCircle2 size={18} />
          </button>
          
          <div className="flex flex-col sm:flex-row sm:items-center flex-1 min-w-0">
            <span className={`font-medium truncate block mb-1.5 sm:mb-0 ${finished ? 'text-slate-400 line-through' : 'text-slate-800 dark:text-slate-200'}`}>
              {task.title}
            </span>
            
            <div className="flex items-center gap-2.5 sm:ml-3 shrink-0 flex-wrap">
              {(task.comments_count || 0) > 0 && (
                <span className="flex items-center gap-1 text-slate-500 text-xs font-medium">
                  {task.comments_count} <MessageSquare size={14} className="opacity-70" />
                </span>
              )}
              {subtaskCounts[task.id] && subtaskCounts[task.id].total > 0 && (
                <span className="flex items-center gap-1 text-slate-500 text-xs font-medium" title="Subtasks">
                  {subtaskCounts[task.id].total} <GitBranch size={14} className="opacity-70 transform -scale-y-100" />
                </span>
              )}
              {(task.attachments_count || 0) > 0 && (
                <span className="flex items-center gap-1 text-slate-500 text-xs font-medium">
                  {task.attachments_count} <Paperclip size={14} className="opacity-70" />
                </span>
              )}
              
              {/* Mobile-only info items */}
              <div className="flex sm:hidden items-center gap-2 ml-auto">
                {task.due_date && (
                  <span className="text-[10px] text-slate-400 font-medium bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                    {format(parseISO(task.due_date), 'MMM d')}
                  </span>
                )}
                {(() => {
                  const assignee = users.find((u: any) => u.id === task.assignee_id);
                  if (assignee) {
                    if (assignee.avatar_url) {
                      return <img src={assignee.avatar_url} alt="User" className="w-5 h-5 rounded-full object-cover shadow-sm border border-[var(--color-border-light)] dark:border-[var(--color-border-dark)]" />;
                    }
                    return <div className="w-5 h-5 rounded-full bg-emerald-100 dark:bg-emerald-950 flex items-center justify-center text-[9px] font-bold text-emerald-700 dark:text-emerald-300">{getInitials(assignee.full_name || assignee.email || 'U')}</div>;
                  }
                  return null;
                })()}
              </div>
            </div>
          </div>
        </div>
      </td>
      <td className="p-3 hidden sm:table-cell border-l border-transparent group-hover:border-slate-100 dark:group-hover:border-slate-800">
        {(() => {
          const assignee = users.find((u: any) => u.id === task.assignee_id);
          if (assignee) {
            const initials = getInitials(assignee.full_name || assignee.email || 'U');
            if (assignee.avatar_url) {
              return (
                <img 
                  src={assignee.avatar_url} 
                  alt={assignee.full_name || 'User'} 
                  className="w-6 h-6 rounded-full object-cover shadow-sm border border-[var(--color-border-light)] dark:border-[var(--color-border-dark)]"
                />
              );
            }
            return (
              <div className="w-6 h-6 rounded-full bg-emerald-100 dark:bg-emerald-950 flex items-center justify-center text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                {initials}
              </div>
            );
          }
          return (
            <div className="w-6 h-6 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-[10px] font-bold text-slate-400">
              -
            </div>
          );
        })()}
      </td>
      <td className="p-3 hidden sm:table-cell text-slate-500 border-l border-transparent group-hover:border-slate-100 dark:group-hover:border-slate-800">
        {task.due_date ? format(parseISO(task.due_date), 'MMM d') : '-'}
      </td>
      <td className="p-3 hidden md:table-cell border-l border-transparent group-hover:border-slate-100 dark:group-hover:border-slate-800">
        <span className={`text-[11px] px-2 py-0.5 rounded-md font-semibold ${
          task.priority === 'High' || task.priority === 'Urgent' ? 'bg-[#FEE2E2] text-[#DC2626] dark:bg-rose-900/30 dark:text-rose-400' : 
          task.priority === 'Medium' ? 'bg-[#FFEDD5] text-[#EA580C] dark:bg-amber-900/30' : 
          'bg-[#DCFCE7] text-[#16A34A] dark:bg-emerald-900/30 dark:text-emerald-400'
        }`}>
          {task.priority === 'Medium' ? 'Normal' : (task.priority || 'Low')}
        </span>
      </td>
      <td className="p-3 hidden sm:table-cell border-l border-transparent group-hover:border-slate-100 dark:group-hover:border-slate-800 text-center w-12">
        <button type="button" className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 p-1 text-slate-400 hover:text-slate-600 transition-opacity">
          <MoreHorizontal size={16} />
        </button>
      </td>
    </tr>
  );
}

function SectionDroppable({ section, sectionTasks, filterText, collapsedSections, toggleSection, subtaskCounts, users, handleToggleTaskStatus, setSelectedTask, isReadonly }: any) {
  const { setNodeRef } = useDroppable({
    id: section.id,
    data: { type: 'Section', section }
  });

  const itemIds = useMemo(() => sectionTasks.map((t:any) => t.id), [sectionTasks]);
  const isCollapsed = collapsedSections[section.id];
  const isFinishedSection = resolveSectionCategory(section) === 'finished';
  const dotColor = resolveSectionColor(section);
  if (filterText.trim() && sectionTasks.length === 0) return null;

  return (
    <div className="space-y-1">
      <div 
        className="flex items-center gap-2 pb-2 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 p-2 rounded -ml-2"
        onClick={() => toggleSection(section.id)}
      >
        {isCollapsed ? <ChevronRight size={18} className="text-slate-500" /> : <ChevronDown size={18} className="text-slate-700 dark:text-slate-300" />}
        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: dotColor }} />
        <h3 className="font-semibold text-lg text-slate-800 dark:text-slate-200">{section.name}</h3>
        <span className="text-xs font-medium text-slate-400 tabular-nums">{sectionTasks.length}</span>
      </div>
      
      {!isCollapsed && (
        <div ref={setNodeRef} className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl overflow-x-auto">
          <table className="w-full text-left text-sm sm:table-fixed min-w-0 sm:min-w-[600px] block sm:table">
            <thead className="hidden sm:table-header-group">
              <tr className="border-b border-[#EAECEF] dark:border-slate-800 text-[#666D7C] dark:text-slate-400 bg-[#F8F9FB] dark:bg-slate-900/50 text-[11px] uppercase tracking-wider">
                <th className="font-semibold p-3 w-16 text-center">#</th>
                <th className="font-semibold p-3">Deliverable</th>
                <th className="font-semibold p-3 w-40 hidden sm:table-cell border-l border-[#EAECEF] dark:border-slate-800">Assignee</th>
                <th className="font-semibold p-3 w-32 border-l border-[#EAECEF] dark:border-slate-800">Due Date</th>
                <th className="font-semibold p-3 w-32 hidden md:table-cell border-l border-[#EAECEF] dark:border-slate-800">Priority</th>
                <th className="font-semibold p-3 w-12 border-l border-[#EAECEF] dark:border-slate-800 text-center">+</th>
              </tr>
            </thead>
            <SortableContext items={itemIds} strategy={verticalListSortingStrategy}>
              <tbody className="divide-y divide-[#EAECEF] dark:divide-slate-800/50 bg-white dark:bg-slate-900 min-h-[40px] block sm:table-row-group">
                {sectionTasks.map((task: any, index: number) => (
                  <SortableTaskRow 
                    key={task.id} 
                    task={task} 
                    index={index}
                    isFinishedSection={isFinishedSection}
                    subtaskCounts={subtaskCounts}
                    users={users}
                    handleToggleTaskStatus={handleToggleTaskStatus}
                    setSelectedTask={setSelectedTask}
                    isReadonly={isReadonly}
                  />
                ))}
                {!filterText && !isReadonly && (
                  <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer group transition-colors block sm:table-row">
                    <td className="p-3 hidden sm:table-cell"></td>
                    <td className="p-3 block sm:table-cell" colSpan={5}>
                        <button type="button" 
                          onClick={() => document.dispatchEvent(new CustomEvent('open-create-task', { detail: { projectId: section.project_id, sectionId: section.id } }))}
                          className="text-sm text-slate-400 hover:text-[#7C6AF2] w-full text-left px-3 sm:px-0 py-1.5 rounded transition-colors flex items-center gap-2"
                        >
                          <span className="text-xl sm:hidden">+</span> Add task...
                        </button>
                    </td>
                  </tr>
                )}
              </tbody>
            </SortableContext>
          </table>
        </div>
      )}
    </div>
  );
}

export function ProjectListView({ projectId, filterText = '', onTaskUpdate, isReadonly }: { projectId: string, filterText?: string, onTaskUpdate?: (taskId: string, updates: Partial<Task>) => void, isReadonly?: boolean }) {
  const { setSelectedTask } = useAppStore();
  const [localSections, setLocalSections] = useState<Section[]>([]);
  const [localTasks, setLocalTasks] = useState<Task[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [subtaskCounts, setSubtaskCounts] = useState<Record<string, { completed: number; total: number }>>({});
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const [isLoading, setIsLoading] = useState(true);
  const previousTasksRef = useRef<Task[]>([]);

  const toggleSection = (id: string) => {
    setCollapsedSections(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const fetchBoardData = async () => {
    setIsLoading(true);
    try {
      const [sectionsData, tasksData, usersData] = await Promise.all([
        sectionService.listSections(projectId),
        taskService.listTasksByCampaign(projectId),
        profileService.getProfiles()
      ]);
      
      const taskIds = tasksData.map(t => t.id);
      const countsMap: Record<string, { completed: number; total: number }> = {};
      
      if (taskIds.length > 0 && isSupabaseConfigured && supabase) {
        const { data: subs, error: subError } = await supabase
          .from('content_tasks')
          .select('parent_task_id, status')
          .in('parent_task_id', taskIds);
          
        if (!subError && subs) {
          subs.forEach((sub: any) => {
            if (!countsMap[sub.parent_task_id]) {
              countsMap[sub.parent_task_id] = { completed: 0, total: 0 };
            }
            countsMap[sub.parent_task_id].total += 1;
            if (sub.status === 'Published' || sub.status === 'Approved') {
              countsMap[sub.parent_task_id].completed += 1;
            }
          });
        }

        const { data: comments, error: commentError } = await supabase
          .from('task_comments')
          .select('task_id')
          .in('task_id', taskIds);

        if (!commentError && comments) {
          const commentsCount: Record<string, number> = {};
          comments.forEach((c: any) => {
            commentsCount[c.task_id] = (commentsCount[c.task_id] || 0) + 1;
          });
          tasksData.forEach(t => {
            t.comments_count = commentsCount[t.id] || 0;
          });
        }
      }
      
      setLocalSections(sectionsData);
      setLocalTasks(tasksData);
      previousTasksRef.current = tasksData;
      setUsers(usersData);
      setSubtaskCounts(countsMap);
    } catch (e) {
      console.error('Failed to load list data', e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchBoardData();

    const handleTaskCreated = (e: any) => {
      if (e.detail?.projectId === projectId) {
        fetchBoardData();
      }
    };
    document.addEventListener('task-created', handleTaskCreated);
    document.addEventListener('sections-updated', handleTaskCreated);
    return () => {
      document.removeEventListener('task-created', handleTaskCreated);
      document.removeEventListener('sections-updated', handleTaskCreated);
    };
  }, [projectId]);

  const handleToggleTaskStatus = async (e: React.MouseEvent, task: Task) => {
    e.stopPropagation();
    const newStatus = task.status === 'Published' ? 'Idea' : 'Published';
    try {
      // Optimistic update
      setLocalTasks(prev => prev.map(t => t.id === task.id ? { ...t, status: newStatus } : t));
      if (onTaskUpdate) {
        onTaskUpdate(task.id, { status: newStatus });
      }
      
      // Background DB update
      await taskService.updateTask(task.id, { status: newStatus });
      document.dispatchEvent(new CustomEvent('task-updated', { detail: { projectId } }));
    } catch (err) {
      console.error(err);
      fetchBoardData(); // Revert on error
    }
  };

  const projectSections = useMemo(() => localSections.sort((a,b) => a.position - b.position), [localSections]);

  const projectTasks = useMemo(() => {
    let filtered = localTasks;
    if (filterText.trim()) {
      const lower = filterText.toLowerCase();
      filtered = filtered.filter(t => t.title.toLowerCase().includes(lower) || (t.description || '').toLowerCase().includes(lower));
    }
    return filtered;
  }, [localTasks, filterText]);

  // Drag handlers
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const [activeTask, setActiveTask] = useState<Task | null>(null);

  const handleDragStart = (event: DragStartEvent) => {
    if (event.active.data.current?.type === 'Task') {
      setActiveTask(event.active.data.current.task);
    }
  };

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event;
    if (!over) return;
    
    const activeId = active.id as string;
    const overId = over.id as string;
    if (activeId === overId) return;

    const isActiveTask = active.data.current?.type === 'Task';
    const isOverTask = over.data.current?.type === 'Task';
    const isOverSection = over.data.current?.type === 'Section';

    if (!isActiveTask) return;

    if (isOverTask) {
      const aTask = localTasks.find(t => t.id === activeId);
      const oTask = localTasks.find(t => t.id === overId);
      if (!aTask || !oTask) return;

      if (aTask.section_id !== oTask.section_id) {
         const targetSection = localSections.find(s => s.id === oTask.section_id);
         if (!targetSection) return;

         const activeIndex = localTasks.findIndex(t => t.id === activeId);
         const overIndex = localTasks.findIndex(t => t.id === overId);
         
         const newTasks = [...localTasks];
         const removed = { ...newTasks[activeIndex], section_id: targetSection.id, status: getTaskStatusForSection(targetSection) };
         newTasks.splice(activeIndex, 1);
         
         const isBelowOverItem = over && active.rect.current.translated && active.rect.current.translated.top > over.rect.top + over.rect.height;
         const modifier = isBelowOverItem ? 1 : 0;
         const newIndex = overIndex >= 0 ? overIndex + modifier : newTasks.length;
         const adjustedIndex = (activeIndex < overIndex) ? newIndex - 1 : newIndex;
         
         newTasks.splice(adjustedIndex, 0, removed as any);
         setLocalTasks(newTasks);
      }
    } else if (isOverSection) {
      const aTask = localTasks.find(t => t.id === activeId);
      if (!aTask) return;
      if (aTask.section_id !== overId) {
         const targetSection = localSections.find(s => s.id === overId);
         if (!targetSection) return;
         
         const activeIndex = localTasks.findIndex(t => t.id === activeId);
         const newTasks = [...localTasks];
         const removed = { ...newTasks[activeIndex], section_id: targetSection.id, status: getTaskStatusForSection(targetSection) };
         newTasks.splice(activeIndex, 1);
         newTasks.push(removed as any);
         setLocalTasks(newTasks);
      }
    }
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveTask(null);
    if (!over) return;

    const activeId = active.id as string;
    const overId = over.id as string;

    const activeIndex = localTasks.findIndex(t => t.id === activeId);
    let overIndex = localTasks.findIndex(t => t.id === overId);
    
    let finalTasks = [...localTasks];

    if (activeId !== overId && overIndex !== -1) {
      finalTasks = arrayMove(finalTasks, activeIndex, overIndex);
      setLocalTasks(finalTasks);
    }

    const updates: { id: string, section_id: string, status: string, position: number }[] = [];
    let absolutelyFinalTasks = [...finalTasks];

    localSections.forEach(section => {
      const tasksInSection = absolutelyFinalTasks.filter(t => t.section_id === section.id);
      tasksInSection.forEach((task, index) => {
        const prevTask = previousTasksRef.current.find(t => t.id === task.id);
        if (!prevTask || prevTask.section_id !== task.section_id || prevTask.position !== index) {
           updates.push({ id: task.id, section_id: task.section_id as string, status: task.status as string, position: index });
           const originalIndex = absolutelyFinalTasks.findIndex(t => t.id === task.id);
           if (originalIndex !== -1) {
              absolutelyFinalTasks[originalIndex] = { ...task, position: index };
           }
        }
      });
    });

    if (updates.length > 0) {
      previousTasksRef.current = absolutelyFinalTasks;
      try {
        await taskService.updateTaskPositions(updates.map(u => ({ id: u.id, section_id: u.section_id, position: u.position })));
        
        const tasksWithNewStatus = updates.filter(u => {
          const prev = previousTasksRef.current.find(p => p.id === u.id);
          return prev && prev.status !== u.status;
        });
        
        if (tasksWithNewStatus.length > 0) {
          await Promise.all(tasksWithNewStatus.map(u => taskService.updateTask(u.id, { status: u.status as any })));
        }
        await campaignService.recalculateCampaignProgress(projectId);
        document.dispatchEvent(new CustomEvent('task-updated', { detail: { projectId } }));
      } catch (e) {
        console.error('Failed to update task positions', e);
        fetchBoardData(); // Revert on failure
      }
    }
  };

  const tasksBySection = useMemo(() => {
    const map: Record<string, Task[]> = {};
    projectSections.forEach(s => map[s.id] = []);
    projectTasks.forEach(t => {
      if (t.section_id) {
        if (!map[t.section_id]) map[t.section_id] = [];
        map[t.section_id].push(t);
      }
    });
    return map;
  }, [projectTasks, projectSections]);

  if (isLoading) {
    return <ProjectSubViewSkeleton mode="list" label="Loading campaign tasks..." />;
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={!isReadonly ? handleDragStart : undefined}
      onDragOver={!isReadonly ? handleDragOver : undefined}
      onDragEnd={!isReadonly ? handleDragEnd : undefined}
    >
      <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6">
        <div className="w-full space-y-8">
          {projectSections.map(section => (
            <SectionDroppable 
              key={section.id}
              section={section}
              sectionTasks={tasksBySection[section.id] || []}
              filterText={filterText}
              collapsedSections={collapsedSections}
              toggleSection={toggleSection}
              subtaskCounts={subtaskCounts}
              users={users}
              handleToggleTaskStatus={handleToggleTaskStatus}
              setSelectedTask={setSelectedTask}
              isReadonly={isReadonly}
            />
          ))}
        </div>
      </div>
      <DragOverlay>
        {activeTask ? (
           <table className="w-full text-left text-sm table-fixed bg-white dark:bg-slate-900 border border-[#7C6AF2] rounded-lg shadow-2xl opacity-90 overflow-hidden block">
             <tbody className="block w-[800px] max-w-[90vw]">
               <SortableTaskRow 
                 task={activeTask}
                 index={0}
                 subtaskCounts={subtaskCounts}
                 users={users}
                 handleToggleTaskStatus={handleToggleTaskStatus}
                 setSelectedTask={setSelectedTask}
               />
             </tbody>
           </table>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
