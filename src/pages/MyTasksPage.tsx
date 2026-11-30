import React, { useState, useEffect } from 'react';
import { useAppStore } from '../store/appStore';
import { useAuthStore } from '../store/authStore';
import { CheckCircle2, Clock, MoreHorizontal, GripVertical, ChevronLeft, ChevronRight, CheckSquare, Inbox, CalendarDays } from 'lucide-react';
import { TasksSkeleton } from '../components/layout/LoadingSkeleton';
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors, DragEndEvent } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Task } from '../types';
import { taskService } from '../services/taskService';

function TabButton({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button type="button"
      onClick={onClick}
      className={`flex items-center gap-2 py-4 border-b-2 text-sm font-semibold transition-colors whitespace-nowrap ${
        active 
          ? 'border-indigo-600 text-indigo-600 dark:border-indigo-500 dark:text-indigo-400' 
          : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
      }`}
    >
      {icon} {label}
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

  return (
    <div 
      ref={setNodeRef}
      style={style}
      className="mobile-record-card relative overflow-hidden flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-2xl sm:rounded-xl border border-slate-100 dark:border-slate-800 hover:border-indigo-100 dark:hover:border-indigo-900/50 hover:bg-slate-50/50 dark:hover:bg-slate-800/30 cursor-pointer group transition-all shadow-sm hover:shadow-md bg-white dark:bg-slate-900 gap-4 sm:gap-0"
      onClick={onClick}
    >
      <div className="absolute left-0 top-0 h-full w-1 bg-indigo-500/40 sm:hidden" />

      <div className="flex items-start sm:items-center gap-3 sm:gap-4 min-w-0">
        <div 
          className="mt-1 sm:mt-0 cursor-grab active:cursor-grabbing text-slate-300 hover:text-slate-500 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity shrink-0"
          style={{ touchAction: 'none' }}
          {...attributes} 
          {...listeners}
          onClick={(e) => e.stopPropagation()}
        >
          <GripVertical size={18} />
        </div>
        <button type="button" 
          onClick={(e) => { 
            e.stopPropagation(); 
            onCheck(task);
          }}
          className={`mt-0.5 sm:mt-0 transition-transform active:scale-90 shrink-0 ${task.status === 'Published' || task.status === 'Approved' ? 'text-emerald-500' : 'text-slate-300 hover:text-indigo-500'}`}
        >
          <CheckCircle2 size={24} className={task.status === 'Published' || task.status === 'Approved' ? "fill-emerald-50 text-emerald-500 dark:fill-emerald-900/20" : ""} />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <p className={`text-[15px] font-semibold leading-5 transition-colors break-words ${task.status === 'Published' || task.status === 'Approved' ? 'text-slate-400 line-through' : 'text-slate-900 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400'}`}>{task.title}</p>
            <div className={`sm:hidden shrink-0 px-2.5 py-1 rounded-full text-[10px] font-bold ${
              task.status === 'In Review' ? 'bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-400 border border-blue-200 dark:border-blue-500/20' :
              task.status === 'Published' || task.status === 'Approved' ? 'bg-emerald-50 text-emerald-600 border border-emerald-200 dark:border-emerald-500/20' :
              'bg-slate-50 text-slate-600 dark:bg-slate-800 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
            }`}>
              {task.status}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 mt-2">
            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
              task.priority === 'High' || task.priority === 'Urgent' ? 'bg-rose-100 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400' :
              task.priority === 'Medium' ? 'bg-amber-100 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400' :
              'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
            }`}>
              {task.priority || 'Normal'}
            </span>
            {task.channel && (
               <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-purple-100 text-purple-600 dark:bg-purple-500/10 dark:text-purple-400">
                 {task.channel}
               </span>
            )}
          </div>
        </div>
      </div>
      
      <div className="flex items-center justify-between sm:justify-end gap-3 sm:gap-6 ml-10 sm:ml-0">
        {task.due_date && (
          <div className={`flex items-center gap-1.5 text-xs font-medium ${new Date(task.due_date) < new Date() && task.status !== 'Published' && task.status !== 'Approved' ? 'text-rose-500' : 'text-slate-500 dark:text-slate-400'}`}>
            <Clock size={14} />
            <span>{new Date(task.due_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>
          </div>
        )}
        <div className={`hidden sm:inline-flex px-2.5 py-1 rounded-lg text-xs font-bold ${
          task.status === 'In Review' ? 'bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-400 border border-blue-200 dark:border-blue-500/20' :
          task.status === 'Published' || task.status === 'Approved' ? 'bg-emerald-50 text-emerald-600 border border-emerald-200 dark:border-emerald-500/20' :
          'bg-slate-50 text-slate-600 dark:bg-slate-800 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
        }`}>
          {task.status}
        </div>
        <button type="button" 
          disabled
          title="Options coming soon"
          className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-all cursor-not-allowed hidden sm:block"
        >
          <MoreHorizontal size={18} />
        </button>
      </div>
    </div>
  );
}

export function MyTasksPage() {
  const { setSelectedTask } = useAppStore();
  const { profile } = useAuthStore();
  const user = profile;

  const [activeTab, setActiveTab] = useState<'recently' | 'today' | 'upcoming'>('recently');
  const [tasks, setTasks] = useState<Task[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  const fetchTasks = async () => {
    if (!user?.id) {
      setIsLoading(false);
      return;
    }
    try {
      // Use listMyAssignedTasks — works cross-workspace, returns tasks
      // where current user is assignee, creator, or reviewer.
      const data = await taskService.listMyAssignedTasks();
      // Filter to only show tasks the user is assigned to (not created/reviewed by)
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
    <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-slate-50 dark:bg-slate-900/40 overflow-hidden relative">
      {/* Header */}
      <div className="page-command-title-only flex-shrink-0 px-4 sm:px-6 py-4 sm:py-6 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col gap-4 z-10 relative">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
            <div className="w-9 h-9 bg-indigo-600 rounded-xl flex items-center justify-center shadow-sm shadow-indigo-500/20">
              <CheckSquare size={18} className="text-white" />
            </div>
            My Assignments
          </h1>
          <p className="text-slate-500 dark:text-slate-400 text-xs mt-1.5 ml-[46px]">
            Manage and track all tasks assigned to you.
          </p>
        </div>
      </div>

      {/* Mobile hero */}
      <div className="sm:hidden px-4 pt-4">
        <div className="mobile-section-card p-4 space-y-4">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-indigo-600 dark:text-indigo-300">
            <CheckSquare size={13} />
            My Assignments
          </div>
          <div>
            <h2 className="text-[1.55rem] leading-8 font-semibold tracking-tight text-slate-950 dark:text-white">
              Your work queue, cleaned up.
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-500 dark:text-slate-400">
              Tasks assigned to you, grouped by what needs attention now.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-800/50 px-3 py-2.5">
              <p className="text-[10px] uppercase tracking-[0.16em] text-slate-400 dark:text-slate-500">Total</p>
              <p className="mt-1 text-lg font-semibold text-slate-950 dark:text-white">{tasks.length}</p>
            </div>
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-800/50 px-3 py-2.5">
              <p className="text-[10px] uppercase tracking-[0.16em] text-slate-400 dark:text-slate-500">Today</p>
              <p className="mt-1 text-lg font-semibold text-slate-950 dark:text-white">
                {tasks.filter(t => t.due_date && t.due_date.split('T')[0] === new Date().toISOString().split('T')[0]).length}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-800/50 px-3 py-2.5">
              <p className="text-[10px] uppercase tracking-[0.16em] text-slate-400 dark:text-slate-500">Upcoming</p>
              <p className="mt-1 text-lg font-semibold text-slate-950 dark:text-white">
                {tasks.filter(t => t.due_date && t.due_date.split('T')[0] > new Date().toISOString().split('T')[0]).length}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="mobile-segment-tabs px-4 sm:px-6 border-b border-slate-200 dark:border-slate-800 overflow-x-auto scrollbar-hide sticky top-0 z-20 backdrop-blur-sm">
        <div className="flex gap-6 min-w-max">
          <TabButton 
            active={activeTab === 'recently'} 
            onClick={() => { setActiveTab('recently'); setCurrentPage(1); }} 
            icon={<Inbox size={16} />} 
            label="Recently assigned" 
          />
          <TabButton 
            active={activeTab === 'today'} 
            onClick={() => { setActiveTab('today'); setCurrentPage(1); }} 
            icon={<Clock size={16} />} 
            label="Due today" 
          />
          <TabButton 
            active={activeTab === 'upcoming'} 
            onClick={() => { setActiveTab('upcoming'); setCurrentPage(1); }} 
            icon={<CalendarDays size={16} />} 
            label="Upcoming" 
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 pb-[calc(12rem+env(safe-area-inset-bottom))] sm:pb-6">
        <div className="space-y-3">
          {isLoading ? (
             <TasksSkeleton />
          ) : myTasks.length === 0 ? (
            <div className="mobile-section-card text-center py-10 px-6 text-slate-500 dark:text-slate-400">
              <CheckSquare className="mx-auto mb-3 text-slate-300 dark:text-slate-600" size={28} />
              <p className="font-medium text-slate-700 dark:text-slate-200">No tasks found for this filter.</p>
              <p className="mt-1 text-sm">Try another tab to see a different set of assignments.</p>
            </div>
          ) : (
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              <div className="space-y-3">
                <SortableContext items={paginatedTasks.map(t => t.id)} strategy={verticalListSortingStrategy}>
                  {paginatedTasks.map(task => (
                    <SortableTaskRow key={task.id} task={task} onClick={() => setSelectedTask(task.id)} onCheck={handleCheck} />
                  ))}
                </SortableContext>
              </div>
            </DndContext>
          )}

          {totalPages > 1 && (
            <div className="flex items-center justify-between mt-8 pt-4 border-t border-slate-100 dark:border-slate-800 pb-12">
              <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
                Showing {startIndex + 1} to {Math.min(startIndex + itemsPerPage, myTasks.length)} of {myTasks.length} tasks
              </span>
              <div className="flex items-center gap-2">
                <button type="button"
                  onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  className="p-1.5 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed text-slate-600 dark:text-slate-300 transition-colors"
                >
                  <ChevronLeft size={18} />
                </button>
                <div className="flex items-center gap-1 hidden sm:flex">
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map(page => {
                    // Show current page, first, last, and pages adjacent to current
                    if (page === 1 || page === totalPages || (page >= currentPage - 1 && page <= currentPage + 1)) {
                      return (
                        <button type="button"
                          key={page}
                          onClick={() => setCurrentPage(page)}
                          className={`w-8 h-8 flex items-center justify-center rounded-lg text-sm font-bold transition-colors ${
                            currentPage === page 
                              ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-500/30' 
                              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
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
