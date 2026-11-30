import { useDemoStore } from '../../store/demoStore';
import React, { useState, useEffect, useRef } from 'react';
import { DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor, useDroppable, useSensor, useSensors, DragStartEvent, DragEndEvent, pointerWithin, rectIntersection, type CollisionDetection } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy, useSortable, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useAppStore } from '../../store/appStore';
import { useAuthStore } from '../../store/authStore';
import { Task, Section, UserProfile } from '../../types';
import { Plus, MoreHorizontal, Calendar, MessageSquare, Paperclip, AlertTriangle, Loader2, X, AlertCircle, Edit2, Trash2, CheckCircle2, LayoutGrid, GitBranch, ChevronRight } from 'lucide-react';
import { format, parseISO, isPast, isToday } from 'date-fns';
import { sectionService } from '../../services/sectionService';
import { taskService } from '../../services/taskService';
import { profileService } from '../../services/profileService';
import { getInitials } from '../../lib/utils';
import { showToast } from '../../lib/toast';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { subtaskService } from '../../services/subtaskService';

interface KanbanBoardProps {
  projectId: string;
  filterText?: string;
  onTaskUpdate?: (taskId: string, updates: Partial<Task>) => void;
  isReadonly?: boolean;
}

export function KanbanBoard({ projectId, filterText = '', onTaskUpdate, isReadonly = false }: KanbanBoardProps) {
  const { setSelectedTask } = useAppStore();
  const { currentWorkspace } = useDemoStore();
  const { workspace: authWorkspace } = useAuthStore();
  const workspace = (isSupabaseConfigured ? authWorkspace : currentWorkspace);
  
  const [localSections, setLocalSections] = useState<Section[]>([]);
  const [localTasks, setLocalTasks] = useState<Task[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [subtaskCounts, setSubtaskCounts] = useState<Record<string, { completed: number; total: number }>>({});
  const [isLoading, setIsLoading] = useState(true);

  // Modals state
  const [isSectionModalOpen, setSectionModalOpen] = useState(false);
  const [editingSection, setEditingSection] = useState<Section | null>(null);
  const [sectionName, setSectionName] = useState('');
  const [sectionPosition, setSectionPosition] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  
  const [sectionToDelete, setSectionToDelete] = useState<Section | null>(null);

  useEffect(() => {
    fetchBoardData();

    const handleTaskCreated = (e: any) => {
      if (e.detail?.projectId === projectId) {
        fetchBoardData();
      }
    };
    document.addEventListener('task-created', handleTaskCreated);
    return () => {
      document.removeEventListener('task-created', handleTaskCreated);
    };
  }, [projectId]);

  const fetchBoardData = async () => {
    setIsLoading(true);
    try {
      const [sectionsData, tasksData, usersData] = await Promise.all([
        sectionService.listSections(projectId),
        taskService.listTasksByCampaign(projectId),
        profileService.getProfiles()
      ]);
      
      let data = sectionsData;
      if (data.length === 0) {
        // Create default sections in bulk
        const defaultNames = ['Idea', 'Draft', 'In Design', 'In Review', 'Needs Revision', 'Approved', 'Scheduled', 'Published'];
        const payloads = defaultNames.map((name, i) => ({
          name,
          project_id: projectId,
          workspace_id: workspace?.id,
          position: i
        }));
        data = await sectionService.createSections(payloads);
      }
      
      // Fetch subtasks in bulk for task ids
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
      
      setLocalSections(data);
      setLocalTasks(tasksData);
      setUsers(usersData);
      setSubtaskCounts(countsMap);
    } catch (e) {
      console.error(e);
      showToast.error('Failed to load board data');
    } finally {
      setIsLoading(false);
    }
  };

  const fetchSections = async () => {
      let data = await sectionService.listSections(projectId);
      setLocalSections(data);
  }

  const projectTasks = localTasks.filter(t => {
    if (filterText) {
      const lowerReq = filterText.toLowerCase();
      return t.title.toLowerCase().includes(lowerReq) || (t.description || '').toLowerCase().includes(lowerReq);
    }
    return true;
  });

  const [activeTask, setActiveTask] = useState<Task | null>(null);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 10 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 300, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  // Only select a new drop target after the pointer actually enters it. Using
  // closestCorners made adjacent columns become active before the pointer
  // reached them, which made cards feel like they jumped between stages.
  const collisionDetectionStrategy = React.useCallback<CollisionDetection>((args) => {
    const pointerCollisions = pointerWithin(args);
    return pointerCollisions.length > 0 ? pointerCollisions : rectIntersection(args);
  }, []);

  const previousTasksRef = useRef<Task[]>([]);

  const handleSubtaskCreated = React.useCallback((parentTaskId: string) => {
    setSubtaskCounts(previous => {
      const current = previous[parentTaskId] || { completed: 0, total: 0 };
      return {
        ...previous,
        [parentTaskId]: { ...current, total: current.total + 1 }
      };
    });
  }, []);

  const handleDragStart = (event: DragStartEvent) => {
    const { active } = event;
    const task = projectTasks.find(t => t.id === active.id);
    if (task) setActiveTask(task);
    previousTasksRef.current = [...localTasks];
  };

  const openAddSection = () => {
    setEditingSection(null);
    setSectionName('');
    setSectionPosition(localSections.length);
    setSectionModalOpen(true);
  };

  const handleSaveSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sectionName.trim()) return;
    setIsSaving(true);
    try {
      if (editingSection) {
        await sectionService.updateSection(editingSection.id, { name: sectionName, position: sectionPosition });
        showToast.success('Section updated successfully');
      } else {
        await sectionService.createSection({
          name: sectionName,
          project_id: projectId,
          workspace_id: workspace?.id,
          position: sectionPosition
        });
        showToast.success('Section created successfully');
      }
      setSectionModalOpen(false);
      fetchSections();
    } catch (err) {
      console.error(err);
      showToast.error(`Failed to ${editingSection ? 'update' : 'create'} section`);
    } finally {
      setIsSaving(false);
    }
  };

  const confirmDeleteSection = async () => {
    if (!sectionToDelete) return;
    try {
      await sectionService.deleteSection(sectionToDelete.id);
      showToast.success('Section deleted successfully');
      setSectionToDelete(null);
      fetchSections();
    } catch (err) {
      console.error(err);
      showToast.error('Failed to delete section');
    }
  };

  const statusMap: Record<string, Task['status']> = {
    'Idea': 'Idea',
    'Draft': 'Draft',
    'In Design': 'In Design',
    'Review': 'In Review',
    'In Review': 'In Review',
    'Needs Revision': 'Needs Revision',
    'Approved': 'Approved',
    'Scheduled': 'Scheduled',
    'Published': 'Published',
    'Shooting': 'In Design'
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveTask(null);
    if (isReadonly || !over) return;

    const activeId = active.id as string;
    const overId = over.id as string;
    const activeIndex = localTasks.findIndex(t => t.id === activeId);
    if (activeIndex === -1) return;

    const draggedTask = localTasks[activeIndex];
    const overTask = localTasks.find(t => t.id === overId);
    const targetSection = overTask
      ? localSections.find(section => section.id === overTask.section_id)
      : localSections.find(section => section.id === overId);

    if (!targetSection) return;

    const finalTasks = localTasks.filter(task => task.id !== activeId);
    const movedTask: Task = {
      ...draggedTask,
      section_id: targetSection.id,
      status: statusMap[targetSection.name] || 'Draft'
    };

    if (overTask && overTask.id !== activeId) {
      const overIndex = finalTasks.findIndex(task => task.id === overTask.id);
      const draggedRect = active.rect.current.translated;
      const insertAfter = Boolean(
        draggedRect && draggedRect.top + draggedRect.height / 2 > over.rect.top + over.rect.height / 2
      );
      finalTasks.splice(Math.max(0, overIndex + (insertAfter ? 1 : 0)), 0, movedTask);
    } else if (overTask?.id === activeId) {
      // The card was released without moving to a different target.
      finalTasks.splice(activeIndex, 0, movedTask);
    } else {
      // Dropping on an empty part of a column appends the card to that stage.
      const lastTargetIndex = finalTasks.reduce(
        (lastIndex, task, index) => task.section_id === targetSection.id ? index : lastIndex,
        -1
      );
      finalTasks.splice(lastTargetIndex >= 0 ? lastTargetIndex + 1 : finalTasks.length, 0, movedTask);
    }

    // Now compute positions for all tasks
    const updates: { id: string, section_id: string, status: string, position: number }[] = [];
    
    // Create a new mapped array to ensure complete immutability if properties change
    let absolutelyFinalTasks = [...finalTasks];

    localSections.forEach(section => {
      const tasksInSection = absolutelyFinalTasks.filter(t => t.section_id === section.id);
      tasksInSection.forEach((task, index) => {
        const prevTask = previousTasksRef.current.find(t => t.id === task.id);
        if (!prevTask || prevTask.section_id !== task.section_id || prevTask.position !== index) {
           updates.push({ id: task.id, section_id: task.section_id as string, status: task.status as string, position: index });
           // Replace task in array with immutable update
           const originalIndex = absolutelyFinalTasks.findIndex(t => t.id === task.id);
           if (originalIndex !== -1) {
              absolutelyFinalTasks[originalIndex] = { ...task, position: index };
           }
        }
      });
    });

    if (updates.length > 0) {
      setLocalTasks(absolutelyFinalTasks);
      try {
        await taskService.updateTaskPositions(updates);
      } catch (e) {
        console.error("Rollback drag drop", e);
        showToast.error('Failed to save order');
        setLocalTasks(previousTasksRef.current);
      }
    } else {
      setLocalTasks(absolutelyFinalTasks);
    }
  };

  if (isLoading) {
    return (
      <div className="flex-1 h-full flex items-center justify-center p-6">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 min-w-0 h-full overflow-x-auto overflow-y-hidden scrollbar-thin scrollbar-thumb-slate-300 dark:scrollbar-thumb-slate-600 relative overscroll-x-contain">
      <DndContext 
        sensors={sensors} 
        collisionDetection={collisionDetectionStrategy}
        autoScroll={{ acceleration: 2, interval: 16, threshold: { x: 0.1, y: 0.15 } }}
        onDragStart={!isReadonly ? handleDragStart : undefined}
        onDragEnd={!isReadonly ? handleDragEnd : undefined}
        onDragCancel={() => setActiveTask(null)}
      >
        <div className="flex gap-6 h-full items-start w-max min-w-full px-4 sm:px-6 pt-4 sm:pt-6 pb-10">
          {localSections.length === 0 ? (
            <div className="flex flex-col items-center justify-center w-full max-w-sm mx-auto mt-20 text-center gap-4">
              <div className="w-16 h-16 bg-slate-100 dark:bg-slate-800 rounded-full flex items-center justify-center text-slate-400">
                <LayoutGrid size={32} />
              </div>
              <div>
                <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">Build your board</h3>
                <p className="text-slate-500 text-sm">Create sections to organize your campaign workflow.</p>
              </div>
              {!isReadonly && (
                <button type="button" 
                  onClick={openAddSection} 
                  className="mt-2 px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold shadow-sm transition-colors flex items-center gap-2"
                >
                  <Plus size={18} /> Add First Section
                </button>
              )}
            </div>
          ) : (
            <>
              {localSections.map(section => (
                <KanbanColumn 
                  key={section.id} 
                  section={section} 
                  tasks={projectTasks.filter(t => t.section_id === section.id)}
                  onTaskClick={setSelectedTask}
                  onEdit={() => {
                    setEditingSection(section);
                    setSectionName(section.name);
                    setSectionPosition(section.position);
                    setSectionModalOpen(true);
                  }}
                  onDelete={() => setSectionToDelete(section)}
                  users={users}
                  subtaskCounts={subtaskCounts}
                  onTaskUpdate={onTaskUpdate}
                  onSubtaskCreated={handleSubtaskCreated}
                  isReadonly={isReadonly}
                />
              ))}
              {!isReadonly && (
                <button type="button" onClick={openAddSection} className="flex-shrink-0 w-[85vw] sm:w-[300px] h-14 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30 flex items-center justify-center gap-2 text-slate-500 font-medium hover:text-slate-800 hover:border-slate-400 dark:hover:text-slate-200 dark:hover:border-slate-500 transition-all cursor-pointer">
                  <Plus size={20} />
                  Add Section
                </button>
              )}
            </>
          )}
        </div>

        <DragOverlay>
          {activeTask ? <TaskCard task={activeTask} isOverlay users={users} subtaskStats={subtaskCounts[activeTask.id]} /> : null}
        </DragOverlay>
      </DndContext>

      {/* Section Create/Edit Modal */}
      {isSectionModalOpen && (
         <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-[60] flex items-center justify-center p-4">
           <div className="bg-white dark:bg-slate-900 rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden border border-slate-200 dark:border-slate-800">
             <div className="flex items-center justify-between p-5 border-b border-slate-100 dark:border-slate-800">
               <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                 {editingSection ? 'Rename Section' : 'New Section'}
               </h2>
               <button type="button" 
                 disabled={isSaving}
                 onClick={() => setSectionModalOpen(false)} 
                 className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 rounded-lg transition-colors"
               >
                 <X size={18} />
               </button>
             </div>
             
             <form onSubmit={handleSaveSection} className="p-5">
                 <div className="mb-4">
                   <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">Section Name</label>
                   <input 
                     type="text"
                     value={sectionName}
                     onChange={e => setSectionName(e.target.value)}
                     placeholder="e.g. In Review"
                     className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:text-white"
                     required
                     autoFocus
                   />
                 </div>
                 
                 <div className="mb-6">
                   <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">Position</label>
                   <input 
                     type="number"
                     min="0"
                     value={sectionPosition}
                     onChange={e => setSectionPosition(parseInt(e.target.value) || 0)}
                     className="w-full px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:text-white"
                     required
                   />
                 </div>
               
               <div className="flex justify-end gap-3">
                 <button 
                   type="button" 
                   disabled={isSaving}
                   onClick={() => setSectionModalOpen(false)} 
                   className="px-4 py-2 font-semibold text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 rounded-lg transition-colors"
                 >
                   Cancel
                 </button>
                 <button 
                   type="submit" 
                   disabled={isSaving}
                   className="px-4 py-2 font-semibold text-sm text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors flex items-center gap-2"
                 >
                   {isSaving && <Loader2 size={14} className="animate-spin" />}
                   {editingSection ? 'Save Changes' : 'Create'}
                 </button>
               </div>
             </form>
           </div>
         </div>
      )}

      {/* Delete Confirmation */}
      {sectionToDelete && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-[60] flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl w-full max-w-sm shadow-2xl py-6 px-6 border border-slate-200 dark:border-slate-700 relative text-center">
            <div className="w-12 h-12 bg-rose-100 dark:bg-rose-900/30 text-rose-600 rounded-full flex items-center justify-center mb-4 mx-auto">
              <AlertCircle size={24} />
            </div>
            <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">Delete Section?</h3>
            <p className="text-slate-500 mb-6 text-sm leading-relaxed">
              Are you sure you want to delete <span className="font-semibold text-slate-700 dark:text-slate-300">"{sectionToDelete.name}"</span>? Any content will be permanently removed.
            </p>
            <div className="flex justify-center gap-3">
              <button 
                type="button" 
                onClick={() => setSectionToDelete(null)}
                className="px-4 py-2 font-semibold text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700 rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button 
                type="button" 
                onClick={confirmDeleteSection}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-sm text-white font-semibold rounded-xl transition-colors"
              >
                Delete Section
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const KanbanColumn = React.memo(function KanbanColumn({ section, tasks, onTaskClick, onEdit, onDelete, users, subtaskCounts, onTaskUpdate, onSubtaskCreated, isReadonly }: { key?: React.Key, section: Section, tasks: Task[], onTaskClick?: (id:string)=>void, onEdit: () => void, onDelete: () => void, users: UserProfile[], subtaskCounts: Record<string, { completed: number; total: number }>, onTaskUpdate?: (taskId: string, updates: Partial<Task>) => void, onSubtaskCreated?: (parentTaskId: string) => void, isReadonly?: boolean }) {
  const { setNodeRef } = useDroppable({
    id: section.id,
    data: { type: 'Column', section }
  });
  const [menuOpen, setMenuOpen] = useState(false);

  const handleAddTask = () => {
    document.dispatchEvent(new CustomEvent('open-create-task', { detail: { projectId: section.project_id, sectionId: section.id } }));
  };

  return (
    <div className="flex flex-col flex-shrink-0 w-[85vw] sm:w-[320px] bg-slate-100/50 dark:bg-slate-800/40 rounded-3xl max-h-full border border-slate-200/50 dark:border-slate-700/50 overflow-visible">
      <div className="p-4 flex items-center justify-between">
        <h3 className="font-bold text-sm tracking-wide flex items-center gap-2 text-slate-800 dark:text-slate-200 uppercase">
          {section.name}
          <span className="text-xs font-semibold text-slate-500 bg-slate-200/80 dark:bg-slate-700 px-2 py-0.5 rounded-full">{tasks.length}</span>
        </h3>
        {!isReadonly && (
          <div className="flex items-center gap-1 opacity-60 hover:opacity-100 transition-opacity">
            <button type="button" onClick={handleAddTask} className="p-1.5 text-slate-500 hover:text-slate-800 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors">
              <Plus size={16} />
            </button>
            
            <div className="relative">
              <button type="button" 
                onClick={() => setMenuOpen(!menuOpen)}
                onBlur={() => setTimeout(() => setMenuOpen(false), 200)}
                className="p-1.5 text-slate-500 hover:text-slate-800 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
              >
                <MoreHorizontal size={16} />
              </button>
              
              {menuOpen && (
                <div className="absolute right-0 top-full mt-1 w-40 bg-white dark:bg-slate-800 rounded-xl shadow-lg border border-slate-200 dark:border-slate-700 py-1 z-10 text-sm font-medium">
                  <button type="button" 
                    onClick={() => {
                      setMenuOpen(false);
                      onEdit();
                    }} 
                    className="w-full text-left px-3 py-2 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-2"
                  >
                    <Edit2 size={14} /> Rename
                  </button>
                  <button type="button" 
                    onClick={() => {
                      setMenuOpen(false);
                      onDelete();
                    }}
                    className="w-full text-left px-3 py-2 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/30 flex items-center gap-2"
                  >
                    <Trash2 size={14} /> Delete
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <div ref={setNodeRef} className="px-3 pb-4 flex-1 overflow-y-auto space-y-3 min-h-[150px] scrollbar-thin scrollbar-thumb-slate-300 dark:scrollbar-thumb-slate-600">
        <SortableContext items={tasks.map(t => t.id)} strategy={verticalListSortingStrategy}>
          {tasks.map(task => (
            <SortableTaskCard key={task.id} task={task} onClick={() => onTaskClick?.(task.id)} onSubtaskClick={(id) => onTaskClick?.(id)} users={users} subtaskStats={subtaskCounts[task.id]} onTaskUpdate={onTaskUpdate} onSubtaskCreated={onSubtaskCreated} isReadonly={isReadonly} />
          ))}
        </SortableContext>
        
        {!isReadonly && tasks.length === 0 && (
          <button type="button" onClick={handleAddTask} className="w-full py-4 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-2xl text-slate-400 hover:text-indigo-600 hover:border-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 transition-all flex items-center justify-center gap-2 font-medium text-sm">
             <Plus size={16} /> Add Task
          </button>
        )}
      </div>
    </div>
  );
});

const SortableTaskCard = React.memo(function SortableTaskCard({ task, onClick, onSubtaskClick, users, subtaskStats, onTaskUpdate, onSubtaskCreated, isReadonly }: { key?: React.Key, task: Task, onClick?: () => void, onSubtaskClick?: (id: string) => void, users: UserProfile[], subtaskStats?: { completed: number; total: number }, onTaskUpdate?: (taskId: string, updates: Partial<Task>) => void, onSubtaskCreated?: (parentTaskId: string) => void, isReadonly?: boolean }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    data: { type: 'Task', task }
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0 : 1,
  };

  return (
    <div ref={setNodeRef} style={{ ...style, touchAction: 'manipulation' }} {...(!isReadonly ? { ...attributes, ...listeners } : {})} className="select-none">
      <TaskCard task={task} onClick={onClick} onSubtaskClick={onSubtaskClick} isDragging={isDragging} users={users} subtaskStats={subtaskStats} onTaskUpdate={onTaskUpdate} onSubtaskCreated={onSubtaskCreated} />
    </div>
  );
});

const TaskCard = React.memo(function TaskCard({ task, onClick, onSubtaskClick, isDragging, isOverlay, users = [], subtaskStats, onTaskUpdate, onSubtaskCreated }: { task: Task, onClick?: () => void, onSubtaskClick?: (id: string) => void, isDragging?: boolean, isOverlay?: boolean, users?: UserProfile[], subtaskStats?: { completed: number; total: number }, onTaskUpdate?: (taskId: string, updates: Partial<Task>) => void, onSubtaskCreated?: (parentTaskId: string) => void }) {
  const isOverdue = task.due_date && isPast(parseISO(task.due_date)) && !isToday(parseISO(task.due_date));
  const currentUser = useAuthStore(state => state.profile);
  
  const [isExpanded, setIsExpanded] = useState(false);
  const [subtasks, setSubtasks] = useState<any[]>([]);
  const [isLoadingSubtasks, setIsLoadingSubtasks] = useState(false);
  const [isCreatingSubtask, setIsCreatingSubtask] = useState(false);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');

  const handleToggleExpand = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextState = !isExpanded;
    setIsExpanded(nextState);
    if (nextState && subtasks.length === 0) {
      setIsLoadingSubtasks(true);
      try {
        const data = await taskService.getSubtasks(task.id);
        setSubtasks(data);
      } catch (err) {
        console.error(err);
      } finally {
        setIsLoadingSubtasks(false);
      }
    }
  };

  const handleToggleSubtask = async (subtask: any, e: React.MouseEvent) => {
    e.stopPropagation();
    const isCompleted = subtask.status === 'Published' || subtask.status === 'Approved';
    const nextStatus = isCompleted ? 'Idea' : 'Published';
    try {
      if (onTaskUpdate) {
        onTaskUpdate(subtask.id, { status: nextStatus });
      }
      setSubtasks(prev => prev.map(s => s.id === subtask.id ? { ...s, status: nextStatus } : s));
      
      // Call API in background
      await taskService.updateTask(subtask.id, { status: nextStatus });
      
      document.dispatchEvent(new CustomEvent('task-created', { detail: { projectId: task.project_id } }));
    } catch (err) {
      console.error(err);
    }
  };

  const handleAddSubtask = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    e.stopPropagation();

    const title = newSubtaskTitle.trim();
    if (!title || isCreatingSubtask) return;
    if (!currentUser) {
      showToast.error('Your user profile is not ready. Please refresh and try again.');
      return;
    }

    setIsCreatingSubtask(true);
    try {
      const created = await taskService.createTask({
        workspace_id: task.workspace_id,
        project_id: task.project_id,
        parent_task_id: task.id,
        section_id: task.section_id,
        title,
        status: 'Idea',
        priority: 'Medium',
        approval_status: 'Draft',
        creator_id: currentUser.id,
        position: subtasks.length
      });
      setSubtasks(previous => [...previous, created]);
      setNewSubtaskTitle('');
      onSubtaskCreated?.(task.id);
      showToast.success('Subtask added');
    } catch (err) {
      console.error('Failed to add subtask:', err);
      showToast.error((err as { message?: string })?.message || 'Failed to add subtask');
    } finally {
      setIsCreatingSubtask(false);
    }
  };

  return (
    <div 
      onClick={onClick}
      className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-4 rounded-2xl shadow-sm hover:shadow-md hover:border-indigo-300 dark:hover:border-indigo-700/50 transition-all cursor-pointer group relative ${isOverlay ? 'scale-105 shadow-xl cursor-grabbing' : 'cursor-grab'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-1 mb-3">
         {task.priority === 'High' || task.priority === 'Urgent' ? (
           <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400 flex items-center gap-1">
             <AlertTriangle size={10} /> {task.priority}
           </span>
         ) : task.priority === 'Medium' ? (
           <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400">
             {task.priority}
           </span>
         ) : (
           <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500">
             {task.priority}
           </span>
         )}
                  <div className="w-6 h-6 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex items-center justify-center border border-white dark:border-slate-800 shadow-sm">
             {(() => {
               const assignee = users.find(u => u.id === task.assignee_id);
               if (assignee) {
                 const initials = getInitials(assignee.full_name || assignee.email || 'U');
                 if (assignee.avatar_url) {
                   return (
                     <img 
                       src={assignee.avatar_url} 
                       alt={assignee.full_name || 'User'} 
                       className="w-full h-full object-cover"
                     />
                   );
                 }
                 return (
                   <span className="text-[9px] font-bold text-slate-600 dark:text-slate-300">{initials}</span>
                 );
               }
               return (
                 <span className="text-[9px] font-bold text-slate-400">-</span>
               );
             })()}
          </div>
      </div>
      
      <p className={`text-sm font-semibold leading-snug mb-4 ${task.status === 'Published' ? 'text-slate-400 line-through' : 'text-slate-800 dark:text-slate-100'}`}>
        {task.title}
      </p>
      
      <div className="flex items-center justify-between text-xs text-slate-500 font-medium pt-2 border-t border-slate-100 dark:border-slate-800/60 mt-2">
        <div className="flex items-center gap-3">
          {task.due_date && (
            <div className={`flex items-center gap-1.5 ${isOverdue ? 'text-rose-600 bg-rose-50 px-1.5 py-0.5 rounded' : ''}`}>
              <Calendar size={14} className={isOverdue ? '' : 'text-slate-400'} />
              <span className="font-medium">{format(parseISO(task.due_date), 'MMM d')}</span>
            </div>
          )}
        </div>
        <div className="flex items-center gap-2.5">
          {(task.comments_count || 0) > 0 && (
             <div className="flex items-center gap-1 text-slate-500 font-medium">
               <span>{task.comments_count}</span>
               <MessageSquare size={14} className="opacity-70" />
             </div>
          )}
          {(task.attachments_count || 0) > 0 && (
             <div className="flex items-center gap-1 text-slate-500 font-medium">
               <span>{task.attachments_count}</span>
               <Paperclip size={14} className="opacity-70" />
             </div>
          )}
          {subtaskStats && subtaskStats.total > 0 && (
            <div 
              onClick={handleToggleExpand}
              className="flex items-center gap-1 hover:bg-slate-100 dark:hover:bg-slate-700 px-1.5 py-0.5 rounded transition-colors cursor-pointer text-slate-500 font-medium" 
              title="Subtasks"
            >
              <span>{subtaskStats.total}</span>
              <GitBranch size={14} className="opacity-70 transform -scale-y-100" />
              <div className="text-slate-400">
                 {isExpanded ? <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m18 15-6-6-6 6"/></svg> : <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6"/></svg>}
              </div>
            </div>
          )}
        </div>
      </div>

      {isExpanded && (
        <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800" onClick={e => e.stopPropagation()}>
          {isLoadingSubtasks ? (
            <div className="py-2 flex justify-center"><Loader2 size={14} className="animate-spin text-slate-400" /></div>
          ) : (
            <div className="space-y-1.5">
              {subtasks.map(subtask => (
                <div key={subtask.id} className="flex items-center gap-2 py-1 px-1 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded group/sub">
                  <div className="relative flex items-center justify-center shrink-0 w-4 h-4 cursor-pointer text-slate-300 dark:text-slate-600 border border-slate-300 dark:border-slate-600 hover:border-indigo-500 rounded-sm bg-white dark:bg-slate-900" onClick={(e) => handleToggleSubtask(subtask, e)}>
                    {(subtask.status === 'Published' || subtask.status === 'Approved') && <CheckCircle2 size={16} className="text-emerald-500 absolute scale-125" />}
                  </div>
                  <span 
                    onClick={(e) => {
                      e.stopPropagation();
                      onSubtaskClick?.(subtask.id);
                    }}
                    className={`text-xs flex-1 break-words cursor-pointer hover:underline ${(subtask.status === 'Published' || subtask.status === 'Approved') ? 'line-through text-slate-400' : 'text-slate-700 dark:text-slate-300'}`}
                  >
                    {subtask.title}
                  </span>
                </div>
              ))}
              <form
                onSubmit={handleAddSubtask}
                onClick={e => e.stopPropagation()}
                onPointerDown={e => e.stopPropagation()}
                onKeyDown={e => e.stopPropagation()}
                onKeyUp={e => e.stopPropagation()}
                className="flex items-center gap-2 py-1 px-1"
              >
                 <button
                   type="submit"
                   disabled={!newSubtaskTitle.trim() || isCreatingSubtask}
                   aria-label="Add subtask"
                   title="Add subtask"
                   className="text-slate-400 hover:text-indigo-600 disabled:opacity-50 disabled:hover:text-slate-400 shrink-0 transition-colors"
                 >
                   {isCreatingSubtask ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                 </button>
                 <input 
                   type="text"
                   placeholder="Add subtask..."
                   value={newSubtaskTitle}
                   onChange={e => setNewSubtaskTitle(e.target.value)}
                   disabled={isCreatingSubtask}
                   autoComplete="off"
                   className="text-xs bg-transparent border-none outline-none flex-1 text-slate-700 dark:text-slate-300 placeholder-slate-400 focus:ring-0"
                 />
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
});
