import React, { useState, useEffect } from 'react';
import { useAppStore } from '../store/appStore';
import { useAuthStore } from '../store/authStore';
import { useDemoStore } from '../store/demoStore';
import { isSupabaseConfigured } from '../lib/supabase';
import { CheckCircle2, Clock, MoreHorizontal, GripVertical, ChevronLeft, ChevronRight, CheckSquare, Inbox, CalendarDays } from 'lucide-react';
import { TasksSkeleton } from '../components/layout/LoadingSkeleton';
import { PageHeader } from '../components/layout/PageShell';
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors, DragEndEvent } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Task } from '../types';
import { taskService } from '../services/taskService';

function TabButton({ active, onClick, icon, label, shortLabel }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string; shortLabel?: string }) {
  return (
    <button type="button"
      onClick={onClick}
      className={`min-h-8 flex-1 sm:flex-none justify-center px-2 sm:px-3 py-1 rounded-lg flex items-center gap-1.5 text-[12.5px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
        active 
          ? 'bg-white dark:bg-slate-900 text-[#14151A] dark:text-white font-semibold shadow-xs border border-[#EAECEF] dark:border-slate-700' 
          : 'text-[#666D7C] hover:text-[#14151A] dark:text-slate-400 dark:hover:text-slate-200 border border-transparent'
      }`}
    >
      <span className={`hidden sm:inline-flex ${active ? 'text-[#7C6AF2]' : 'text-[#667085]'}`}>{icon}</span>
      {shortLabel ? (<><span className="sm:hidden">{shortLabel}</span><span className="hidden sm:inline">{label}</span></>) : label}
    </button>
  );
}

function SortableTaskRow({ task, onClick, onCheck }: { key?: React.Key, task: Task, onClick: () => void, onCheck: (task: Task) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const isCompleted = task.status === 'Published' || task.status === 'Approved';
  const priorityLabel = task.priority === 'Medium' ? 'Normal' : (task.priority || 'Normal');
  const priorityClass =
    task.priority === 'High' || task.priority === 'Urgent'
      ? 'bg-[#FEE2E2] text-[#B91C1C] dark:bg-rose-950/50 dark:text-rose-300'
      : task.priority === 'Low'
        ? 'bg-[#DCFCE7] text-[#15803D] dark:bg-emerald-950/50 dark:text-emerald-300'
        : 'bg-[#FFEDD5] text-[#C2410C] dark:bg-amber-950/50 dark:text-amber-300';

  const stageClass =
    isCompleted
      ? 'bg-[#DCFCE7] text-[#15803D] dark:bg-emerald-950/50 dark:text-emerald-300'
      : task.status === 'In Review'
        ? 'bg-[#F4F1FE] text-[#7C6AF2] dark:bg-violet-950/50 dark:text-violet-300'
        : 'bg-[#F4F5F7] text-[#666D7C] dark:bg-slate-800 dark:text-slate-300';

  const dueDate = task.due_date ? new Date(task.due_date) : null;
  const overdue = !!dueDate && dueDate < new Date() && !isCompleted;
  const dueLabel = dueDate ? dueDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '';
  const dueClass = overdue ? 'text-[#B91C1C] dark:text-rose-300' : 'text-[#666D7C] dark:text-slate-400';

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="relative overflow-hidden flex items-start sm:items-center gap-2.5 sm:gap-3 px-3.5 sm:px-4 py-3 sm:py-3.5 cursor-pointer group transition-colors bg-white dark:bg-slate-900 hover:bg-[#FAFAFB] dark:hover:bg-slate-800/40"
      onClick={onClick}
    >
      <div
        className="hidden sm:block cursor-grab active:cursor-grabbing text-[#667085] hover:text-[#14151A] opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity shrink-0"
        style={{ touchAction: 'none' }}
        {...attributes}
        {...listeners}
        onClick={(e) => e.stopPropagation()}
      >
        <GripVertical size={15} />
      </div>
      <button type="button"
        onClick={(e) => {
          e.stopPropagation();
          onCheck(task);
        }}
        aria-label={`Mark ${task.title} complete`}
        className={`touch-hit min-w-6 min-h-6 sm:min-w-0 sm:min-h-0 -mt-0.5 sm:mt-0 flex items-center justify-center transition-transform active:scale-90 shrink-0 ${isCompleted ? 'text-[#15803D]' : 'text-[#D5D9E2] hover:text-[#7C6AF2]'}`}
      >
        <CheckCircle2 size={20} className={isCompleted ? "fill-[#DCFCE7] text-[#15803D] dark:fill-emerald-900/20" : ""} />
      </button>

      <div className="min-w-0 flex-1">
        <p className={`text-[13.5px] font-semibold leading-5 transition-colors break-words line-clamp-2 sm:line-clamp-none ${isCompleted ? 'text-[#667085] line-through' : 'text-[#14151A] dark:text-slate-100 group-hover:text-[#7C6AF2]'}`}>
          {task.title}
        </p>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1.5 sm:mt-1">
          <span className={`sm:hidden px-1.5 py-0.5 rounded-md text-[10.5px] font-semibold ${priorityClass}`}>{priorityLabel}</span>
          <span className={`sm:hidden px-1.5 py-0.5 rounded-md text-[10.5px] font-semibold ${stageClass}`}>{task.status}</span>
          <span className="text-[11px] font-medium text-[#667085]">
            MF-{task.id.slice(0, 3).toUpperCase()}
          </span>
          {task.channel && (
            <span className="px-2 py-0.5 rounded-md text-[10.5px] font-medium bg-[#F4F5F7] dark:bg-slate-800 text-[#666D7C] dark:text-slate-300">
              {task.channel}
            </span>
          )}
          {dueDate && (
            <span className={`sm:hidden ml-auto inline-flex items-center gap-1 text-[11px] font-medium ${dueClass}`}>
              <Clock size={11} className="shrink-0" />
              {dueLabel}
            </span>
          )}
        </div>
      </div>

      <div className="hidden sm:flex items-center justify-end gap-3 shrink-0">
        <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${priorityClass}`}>
          {priorityLabel}
        </span>
        <span className={`inline-flex px-2.5 py-0.5 rounded-md text-[11px] font-semibold ${stageClass}`}>
          {task.status}
        </span>
        {dueDate && (
          <div className={`flex items-center gap-1 text-[11.5px] font-medium min-w-[66px] justify-end ${dueClass}`}>
            <Clock size={12} className="shrink-0" />
            <span>{dueLabel}</span>
          </div>
        )}
        <button type="button"
          disabled
          title="Options coming soon"
          className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 p-1 text-[#667085] hover:text-[#14151A] hover:bg-[#F4F5F7] rounded-md transition-all cursor-not-allowed"
        >
          <MoreHorizontal size={16} />
        </button>
      </div>
    </div>
  );
}

export function MyTasksPage() {
  const { setSelectedTask } = useAppStore();
  const { profile } = useAuthStore();
  const { tasks: mockTasks, currentUser } = useDemoStore();
  const user = (isSupabaseConfigured ? profile : currentUser);

  const [activeTab, setActiveTab] = useState<'recently' | 'today' | 'upcoming'>('recently');
  const [tasks, setTasks] = useState<Task[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  const fetchTasks = async () => {
    if (!isSupabaseConfigured) {
      const assigned = user?.id ? mockTasks.filter(t => t.assignee_id === user.id) : mockTasks;
      setTasks(assigned.length > 0 ? assigned : mockTasks.slice(0, 6));
      setIsLoading(false);
      return;
    }
    if (!user?.id) {
      setIsLoading(false);
      return;
    }
    try {
      const data = await taskService.listMyAssignedTasks();
      const myAssignedTasks = data.filter(t => t.assignee_id === user.id);
      setTasks(myAssignedTasks);
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    setIsLoading(true);
    fetchTasks();
    
    // Listen for task updates across components
    document.addEventListener('task-created', fetchTasks);
    document.addEventListener('task-assigned', fetchTasks);
    return () => {
      document.removeEventListener('task-created', fetchTasks);
      document.removeEventListener('task-assigned', fetchTasks);
    };
  }, [user?.id]);


  const handleCheck = async (task: Task) => {
    const newStatus = task.status === 'Published' ? 'Idea' : 'Published';
    try {
      // Optimistic update
      setTasks(prev => prev.map(t => t.id === task.id ? { ...t, status: newStatus as any } : t));
      await taskService.updateTask(task.id, { status: newStatus as any });
      // We don't necessarily need to reload from remote since we updated optimistically, 
      // but dispatching an event lets others know.
      document.dispatchEvent(new CustomEvent('task-created', { detail: { projectId: task.project_id } }));
    } catch (err) {
      console.error(err);
      fetchTasks(); // Revert on error
    }
  };

  let myTasks = tasks;
  const todayStr = new Date().toISOString().split('T')[0];

  if (activeTab === 'recently') {
    myTasks = tasks; 
  } else if (activeTab === 'today') {
    myTasks = tasks.filter(t => t.due_date && t.due_date.split('T')[0] === todayStr);
  } else if (activeTab === 'upcoming') {
    myTasks = tasks.filter(t => t.due_date && t.due_date.split('T')[0] > todayStr);
  }

  // Pagination logic
  const totalPages = Math.ceil(myTasks.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const paginatedTasks = myTasks.slice(startIndex, startIndex + itemsPerPage);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    
    if (active.id !== over?.id) {
       const activeIndex = tasks.findIndex(t => t.id === active.id);
       const overIndex = tasks.findIndex(t => t.id === over?.id);
       
       if (activeIndex !== -1 && overIndex !== -1) {
         const newTasks = [...tasks];
         const [removed] = newTasks.splice(activeIndex, 1);
         newTasks.splice(overIndex, 0, removed);
         
         const updatedTasks = newTasks.map((t, idx) => ({ ...t, position: idx }));
         setTasks(updatedTasks);

         const updates = updatedTasks.map((t, idx) => ({
           id: t.id,
           position: idx
         }));

         try {
           await taskService.updateTaskPositions(updates);
         } catch (err) {
           console.error("Failed to persist task positions:", err);
         }
       }
    }
  };

  return (
    <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-[#F8F9FB] sm:bg-white dark:bg-slate-950 overflow-hidden relative">
      <div className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-7 pt-4 sm:pt-6 pb-6 sm:pb-10 space-y-4 sm:space-y-5">
        <PageHeader
          title="My Tasks"
          subtitle="Prioritized content deliverables, approvals, and release schedules assigned to you."
          actions={
            <div className="hidden sm:flex items-center gap-2">
              <div className="px-3 py-1.5 rounded-lg bg-[#F8F9FB] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 text-xs font-medium text-[#666D7C]">
                Today <strong className="text-[#14151A] dark:text-white ml-1 tabular-nums">{tasks.filter(t => t.due_date && t.due_date.split('T')[0] === new Date().toISOString().split('T')[0]).length}</strong>
              </div>
              <div className="px-3 py-1.5 rounded-lg bg-[#F8F9FB] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 text-xs font-medium text-[#666D7C]">
                Upcoming <strong className="text-[#14151A] dark:text-white ml-1 tabular-nums">{tasks.filter(t => t.due_date && t.due_date.split('T')[0] > new Date().toISOString().split('T')[0]).length}</strong>
              </div>
            </div>
          }
        />

        {/* Mobile summary strip: one compact card, three columns */}
        {(() => {
          const day = new Date().toISOString().split('T')[0];
          const stats = [
            { label: 'Total', value: tasks.length, cls: 'text-[#14151A] dark:text-white' },
            { label: 'Today', value: tasks.filter(t => t.due_date && t.due_date.split('T')[0] === day).length, cls: 'text-[#C2410C] dark:text-orange-300' },
            { label: 'Upcoming', value: tasks.filter(t => t.due_date && t.due_date.split('T')[0] > day).length, cls: 'text-[#7C6AF2]' },
          ];
          return (
            <div className="sm:hidden grid grid-cols-3 divide-x divide-[#EAECEF] dark:divide-slate-800 rounded-2xl border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 py-2.5">
              {stats.map(st => (
                <div key={st.label} className="px-3 text-center">
                  <div className={`text-xl font-bold leading-6 tabular-nums ${st.cls}`}>{st.value}</div>
                  <div className="text-[11px] font-medium text-[#667085] dark:text-slate-400">{st.label}</div>
                </div>
              ))}
            </div>
          );
        })()}

        {/* Segmented Tabs (.pen bwqN9 style) */}
        <div className="sm:overflow-x-auto scrollbar-hide">
          <div className="flex sm:inline-flex gap-1 p-1 rounded-xl bg-[#F4F5F7] dark:bg-slate-800 sm:min-w-max">
            <TabButton 
              active={activeTab === 'recently'} 
              onClick={() => { setActiveTab('recently'); setCurrentPage(1); }} 
              icon={<Inbox size={14} />} 
              label="Recently assigned"
              shortLabel="Recent"
            />
            <TabButton 
              active={activeTab === 'today'} 
              onClick={() => { setActiveTab('today'); setCurrentPage(1); }} 
              icon={<Clock size={14} />} 
              label="Due today"
              shortLabel="Today"
            />
            <TabButton 
              active={activeTab === 'upcoming'} 
              onClick={() => { setActiveTab('upcoming'); setCurrentPage(1); }} 
              icon={<CalendarDays size={14} />} 
              label="Upcoming" 
            />
          </div>
        </div>

        <div className="space-y-3">
          {isLoading ? (
             <TasksSkeleton />
          ) : myTasks.length === 0 ? (
            <div className="mobile-section-card text-center py-10 px-6 text-slate-500 dark:text-slate-400 border border-[#EAECEF] dark:border-slate-800 rounded-2xl bg-white dark:bg-slate-900">
              <CheckSquare className="mx-auto mb-3 text-slate-300 dark:text-slate-600" size={28} />
              <p className="font-medium text-slate-700 dark:text-slate-200">No tasks found for this filter.</p>
              <p className="mt-1 text-sm">Try another tab to see a different set of assignments.</p>
            </div>
          ) : (
            <div className="border border-[#EAECEF] dark:border-slate-800 rounded-2xl bg-white dark:bg-slate-900 overflow-hidden">
              <div className="hidden sm:flex items-center justify-between px-4 py-2.5 bg-[#FAFAFB] dark:bg-slate-800/40 border-b border-[#EAECEF] dark:border-slate-800 text-[10.5px] font-semibold uppercase tracking-wider text-[#667085]">
                <span>Task / Deliverable</span>
                <span>Priority · Stage · Due Date</span>
              </div>
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                <div className="divide-y divide-[#EAECEF] dark:divide-slate-800">
                  <SortableContext items={paginatedTasks.map(t => t.id)} strategy={verticalListSortingStrategy}>
                    {paginatedTasks.map(task => (
                      <SortableTaskRow key={task.id} task={task} onClick={() => setSelectedTask(task.id)} onCheck={handleCheck} />
                    ))}
                  </SortableContext>
                </div>
              </DndContext>
            </div>
          )}

          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3 mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 pb-4 sm:pb-12">
              <span className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400">
                Showing {startIndex + 1} to {Math.min(startIndex + itemsPerPage, myTasks.length)} of {myTasks.length} tasks
              </span>
              <div className="flex items-center gap-2 ml-auto">
                <button type="button"
                  onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  className="p-1.5 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed text-slate-600 dark:text-slate-300 transition-colors"
                >
                  <ChevronLeft size={18} />
                </button>
                <div className="hidden sm:flex items-center gap-1">
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map(page => {
                    // Show current page, first, last, and pages adjacent to current
                    if (page === 1 || page === totalPages || (page >= currentPage - 1 && page <= currentPage + 1)) {
                      return (
                        <button type="button"
                          key={page}
                          onClick={() => setCurrentPage(page)}
                          className={`w-8 h-8 flex items-center justify-center rounded-lg text-sm font-bold transition-colors ${
                            currentPage === page 
                              ? 'bg-[#18181B] dark:bg-[#7C6AF2] text-white' 
                              : 'text-[#666D7C] dark:text-slate-400 hover:bg-[#F4F5F7] dark:hover:bg-slate-800'
                          }`}
                        >
                          {page}
                        </button>
                      );
                    }
                    if (page === currentPage - 2 || page === currentPage + 2) {
                      return <span key={page} className="text-slate-400">...</span>;
                    }
                    return null;
                  })}
                </div>
                <button type="button"
                  onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                  className="p-1.5 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed text-slate-600 dark:text-slate-300 transition-colors"
                >
                  <ChevronRight size={18} />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
