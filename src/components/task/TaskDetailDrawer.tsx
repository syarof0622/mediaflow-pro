import { CustomSelect } from '../ui/CustomSelect';
import { useDemoStore } from '../../store/demoStore';
import React, { useEffect, useState, useRef } from 'react';
import { X, Calendar, User, Tag, AlignLeft, CheckSquare, Paperclip, MessageSquare, Clock, ArrowRight, MoreHorizontal, Maximize2, Minimize2, GitMerge, FileText, Share2, CheckCircle2, Plus, Download, Sparkles, Copy, Printer, Globe, GitBranch, ArrowUpCircle, ClipboardList, CornerUpRight, Megaphone, MonitorPlay, PenTool, Layout, ChevronDown, ChevronLeft, ChevronRight, Link as LinkIcon, Film, Video, Trash2, GripVertical, Youtube, Instagram, Twitter, Facebook, Folder, Loader2 } from 'lucide-react';
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors, DragEndEvent } from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import ReactQuill, { Quill } from 'react-quill-new';
import 'react-quill-new/dist/quill.snow.css';

// Register Divider (hr) blot for Quill
const BlockEmbed = Quill.import('blots/block/embed') as any;
class DividerBlot extends BlockEmbed { }
(DividerBlot as any).blotName = 'divider';
(DividerBlot as any).tagName = 'hr';
Quill.register(DividerBlot as any);
import { marked } from 'marked';
import { useAppStore } from '../../store/appStore';
import { useAuthStore } from '../../store/authStore';
import { format, parseISO } from 'date-fns';
import { taskService } from '../../services/taskService';
import { profileService } from '../../services/profileService';
import { notificationService } from '../../services/notificationService';
import { campaignService } from '../../services/campaignService';
import { sectionService } from '../../services/sectionService';
import { workspaceService } from '../../services/workspaceService';
import { aiAgentService, getSelectedAiModel, isDeepSeekModel } from '../../services/aiAgentService';
import { settingsService } from '../../services/settingsService';
import { storageService } from '../../services/storageService';
import { CustomDatePickerPopover } from '../ui/CustomDatePicker';
import DOMPurify from 'dompurify';
import { MergeTaskDialog, TaskDependenciesDialog, TaskTagsDialog } from './TaskMenuDialogs';
import { parseTags, serializeTags } from '../../lib/taskTags';
import { formatDueTime, isRecurrence, nextRecurringDate, recurrenceLabel } from '../../lib/taskRecurrence';
import { Task, UserProfile, Section } from '../../types';
import {
  resolveSectionColor,
  resolveSectionCategory,
  getTaskStatusForSection,
  isTaskFinished,
} from '../../utils/sectionUtils';
import { showToast } from '../../lib/toast';
import { TaskMediaLink, taskMediaService } from '../../services/taskMediaService';
import { MediaReviewModal } from './MediaReviewModal';
import { detectMediaPlatform, fetchUrlTitle } from '../../utils/mediaEmbed';
import { FilePreviewModal } from '../ui/FilePreviewModal';
import { SafeImage, SafeThumbnailImage } from '../ui/SafeImage';
import { PdfThumbnail } from '../ui/PdfThumbnail';

const ACTIVITY_PAGE_SIZE = 10;

function TaskAttachmentItemCard({
  asset,
  onClick,
  onDelete
}: {
  asset: any;
  onClick: () => void;
  onDelete: (e: React.MouseEvent) => void;
}) {
  const ext = (asset.file_type || asset.file_name.split('.').pop() || 'file').toLowerCase();
  const isImage = Boolean(asset.file_type?.match(/png|jpg|jpeg|gif|webp|svg/i) || ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'].includes(ext));
  const isPdf = ext === 'pdf' || asset.file_name.toLowerCase().endsWith('.pdf');
  const isVideo = ['mp4', 'webm', 'mov', 'avi', 'mkv'].includes(ext);
  const isSpreadsheet = ['xls', 'xlsx', 'csv'].includes(ext);

  return (
    <button 
      type="button" 
      onClick={onClick} 
      className="flex flex-col gap-2 group shrink-0 w-32 relative text-left cursor-pointer"
    >
      <div className="w-32 h-24 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden flex items-center justify-center relative shadow-xs group-hover:shadow-md transition-all duration-200">
        {isImage ? (
          <>
            <SafeThumbnailImage 
              src={asset.thumbnail_url || asset.file_url} 
              alt={asset.file_name} 
              maxDimension={320} 
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" 
              fallbackText="Re-upload image" 
            />
            <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 text-[8px] font-black tracking-wider bg-slate-900/75 text-white backdrop-blur-md rounded-md z-10 uppercase">
              {ext || 'IMG'}
            </span>
          </>
        ) : isPdf ? (
          <PdfThumbnail
            fileUrl={asset.file_url}
            thumbnailUrl={asset.thumbnail_url}
            fileName={asset.file_name}
            compact
          />
        ) : isVideo ? (
          <div className="w-full h-full flex flex-col items-center justify-center p-2 relative overflow-hidden bg-[#F4F1FE] dark:bg-indigo-950/20">
            <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 text-[8px] font-black tracking-wider bg-[#7C6AF2] text-white rounded-md z-10 uppercase">
              {ext || 'MP4'}
            </span>
            <div className="w-10 h-10 bg-white dark:bg-slate-800 rounded-xl border border-[#EAECEF] dark:border-slate-700 flex items-center justify-center text-[#7C6AF2] group-hover:scale-105 transition-transform">
              <Video size={18} />
            </div>
          </div>
        ) : isSpreadsheet ? (
          <div className="w-full h-full flex flex-col items-center justify-center p-2 relative overflow-hidden bg-[#DCFCE7]/50 dark:bg-emerald-950/20">
            <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 text-[8px] font-black tracking-wider bg-[#16A34A] text-white rounded-md z-10 uppercase">
              {ext || 'XLS'}
            </span>
            <div className="w-10 h-13 bg-white dark:bg-slate-800 rounded-lg border border-[#EAECEF] dark:border-slate-700 flex flex-col items-center justify-center p-1.5 group-hover:scale-105 transition-transform">
              <FileText size={18} className="text-[#15803D] mb-1" />
              <div className="w-6 h-0.5 bg-[#EAECEF] dark:bg-slate-700 rounded-full mb-0.5" />
              <div className="w-4 h-0.5 bg-[#F4F5F7] dark:bg-slate-700/60 rounded-full" />
            </div>
          </div>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-2 relative overflow-hidden bg-[#F4F5F7] dark:bg-slate-800/40">
            <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 text-[8px] font-black tracking-wider bg-[#18181B] text-white rounded-md z-10 uppercase">
              {ext || 'DOC'}
            </span>
            <div className="w-10 h-13 bg-white dark:bg-slate-800 rounded-lg border border-[#EAECEF] dark:border-slate-700 flex flex-col items-center justify-center p-1.5 group-hover:scale-105 transition-transform">
              <FileText size={18} className="text-[#7C6AF2] mb-1" />
              <div className="w-6 h-0.5 bg-[#EAECEF] dark:bg-slate-700 rounded-full mb-0.5" />
              <div className="w-4 h-0.5 bg-[#F4F5F7] dark:bg-slate-700/60 rounded-full" />
            </div>
          </div>
        )}

        <div className="absolute inset-0 bg-slate-950/20 opacity-0 group-hover:opacity-100 transition-opacity duration-200" />
      </div>

      <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 truncate w-full" title={asset.file_name}>
        {asset.file_name}
      </div>

      <button 
        type="button" 
        onClick={onDelete}
        className="absolute top-1 right-1 p-1 bg-white/90 dark:bg-slate-800/90 shadow-xs border border-slate-200 dark:border-slate-700 rounded-md text-slate-400 hover:text-rose-500 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-all z-20 hover:scale-110"
        title="Delete attachment"
      >
        <Trash2 size={12} />
      </button>
    </button>
  );
}

function FilePreview({ file, onRemove }: { file: File, onRemove: () => void }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (file.type.startsWith('image/')) {
      const objUrl = URL.createObjectURL(file);
      setUrl(objUrl);
      return () => URL.revokeObjectURL(objUrl);
    }
  }, [file]);

  if (!file.type.startsWith('image/')) {
    return (
       <div className="flex items-center gap-1.5 px-2 py-1 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-md text-xs relative group">
         <FileText size={12} className="text-slate-400" />
         <span className="max-w-[120px] truncate text-slate-700 dark:text-slate-200">{file.name}</span>
         <button type="button" onClick={onRemove} className="text-slate-400 hover:text-rose-500 ml-1">
           <X size={12} />
         </button>
       </div>
    );
  }

  return (
    <div className="relative group shrink-0 mt-2">
      <div className="w-16 h-16 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800">
         {url && <img src={url} className="w-full h-full object-cover" />}
      </div>
      <button type="button" onClick={onRemove} className="absolute -top-2 -right-2 bg-white dark:bg-slate-800 rounded-full p-0.5 text-slate-400 hover:text-rose-500 shadow-sm border border-slate-200 dark:border-slate-700 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity">
        <X size={12} />
      </button>
    </div>
  );
}

function SortableSubtaskItem({ subtask, onToggle, users, editingTitleId, setEditingTitleId, editingTitleText, setEditingTitleText, onUpdate, onDelete, onSelect, subtaskToDelete }: any) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: subtask.id });
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 50 : isCalendarOpen ? 40 : 0,
    position: 'relative' as any,
  };

  return (
    <div 
      ref={setNodeRef} 
      style={style} 
      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-2.5 px-2 hover:bg-slate-50 dark:hover:bg-slate-800/50 group transition-colors border-b border-slate-100 dark:border-slate-800 last:border-b-0 bg-white dark:bg-slate-900"
    >
      <div className="flex items-center gap-3 flex-1 min-w-0">
        <div {...attributes} {...listeners} className="cursor-grab text-slate-300 hover:text-slate-500 active:cursor-grabbing">
          <GripVertical size={16} />
        </div>
        <div 
          onClick={() => onToggle(subtask)}
          className="relative flex items-center justify-center w-5 h-5 rounded-full border border-slate-300 hover:border-[#7C6AF2] cursor-pointer text-white bg-white dark:bg-slate-900 dark:border-slate-600 shrink-0"
        >
          {subtask.status === 'Published' && <CheckCircle2 size={20} className="absolute text-emerald-500" />}
        </div>
        
        {editingTitleId === subtask.id ? (
          <input
            type="text"
            value={editingTitleText}
            onChange={(e) => setEditingTitleText(e.target.value)}
            onBlur={() => {
              if (editingTitleText.trim() && editingTitleText !== subtask.title) {
                onUpdate(subtask, { title: editingTitleText.trim() });
              }
              setEditingTitleId(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                if (editingTitleText.trim() && editingTitleText !== subtask.title) onUpdate(subtask, { title: editingTitleText.trim() });
                setEditingTitleId(null);
              } else if (e.key === 'Escape') setEditingTitleId(null);
            }}
            className="px-1 py-0.5 text-[13px] bg-white rounded border border-[#7C6AF2] outline-none flex-1 focus:ring-0"
            autoFocus
          />
        ) : (
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <span 
              onClick={() => {
                setEditingTitleId(subtask.id);
                setEditingTitleText(subtask.title);
              }}
              className={`text-[13px] sm:text-sm text-slate-800 dark:text-slate-200 cursor-text px-1 py-0.5 rounded break-words ${subtask.status === 'Published' ? 'line-through text-slate-400' : ''}`}
            >
              {subtask.title}
            </span>
            <button type="button"
              onClick={() => onSelect(subtask.id)}
              className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity p-1 hover:bg-slate-200 dark:hover:bg-slate-700 rounded text-slate-400 hover:text-slate-600 shrink-0"
              title="Open Subtask Details"
            >
              <ArrowRight size={14} />
            </button>
          </div>
        )}
      </div>

      <div className={`flex items-center gap-2 sm:gap-3 shrink-0 transition-opacity pl-8 sm:pl-0 ${subtaskToDelete?.id === subtask.id ? 'opacity-100' : 'sm:opacity-100 lg:opacity-0 lg:group-hover:opacity-100'}`}>
        <div className="relative flex items-center gap-1.5 px-2 py-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md cursor-pointer border border-transparent hover:border-slate-200 dark:hover:border-slate-700 transition-colors">
            <div className="w-5 h-5 rounded-full border border-dashed border-slate-300 dark:border-slate-600 flex items-center justify-center shrink-0 overflow-hidden bg-slate-50 dark:bg-slate-800">
              {(() => {
                const assignee = users.find((u: any) => u.id === subtask.assignee_id);
                if (assignee?.avatar_url) return <img src={assignee.avatar_url} className="w-full h-full object-cover"/>;
                if (assignee) return <span className="text-[9px] font-bold text-slate-600 dark:text-slate-200">{assignee.full_name?.substring(0,2)?.toUpperCase()}</span>;
                return <User size={10} className="text-slate-400"/>;
              })()}
            </div>
            <span className="text-xs text-slate-500 truncate w-14 hidden sm:block">
              {users.find((u: any) => u.id === subtask.assignee_id)?.full_name?.split(' ')[0] || 'Assignee'}
            </span>
            <CustomSelect
              value={subtask.assignee_id || ''}
              onChange={(e) => onUpdate(subtask, { assignee_id: e.target.value })}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
            >
              <option value="">Unassigned</option>
              {users.map((u: any) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
            </CustomSelect>
        </div>
        <CustomDatePickerPopover
            value={subtask.due_date || null}
            onChange={(val) => onUpdate(subtask, { due_date: val })}
            align="right"
            onOpenChange={setIsCalendarOpen}
        >
          <div className="relative flex items-center gap-1.5 px-2 py-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md cursor-pointer border border-transparent hover:border-slate-200 dark:hover:border-slate-700 transition-colors text-xs text-slate-500">
              <Calendar size={12} className="text-slate-400"/>
              <span className="hidden sm:block pointer-events-none">{subtask.due_date ? format(parseISO(subtask.due_date), 'MMM d') : 'Date'}</span>
          </div>
        </CustomDatePickerPopover>
        <button type="button" onClick={(e: any) => { e.stopPropagation(); onDelete(subtask); }} className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/20 rounded-md transition-colors"><X size={14}/></button>
      </div>
    </div>
  );
}

function FieldRow({ label, children }: { label: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex items-start sm:items-center flex-col sm:flex-row gap-2 sm:gap-4 py-2 border-b border-transparent hover:border-slate-100 dark:hover:border-slate-800 transition-colors">
      <div className="w-32 text-[13px] sm:text-sm font-medium text-slate-500 shrink-0">
        {label}
      </div>
      <div className="flex-1 flex items-center flex-wrap gap-2 min-w-0">
        {children}
      </div>
    </div>
  );
}

interface TaskDetailDrawerProps {
  taskId: string | null;
}

export function TaskDetailDrawer({ taskId }: TaskDetailDrawerProps) {
  const { setSelectedTask } = useAppStore();
  const { projects } = useDemoStore();
  const { profile: currentUser } = useAuthStore();
  
  const [task, setTask] = useState<Task | null>(null);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [comments, setComments] = useState<any[]>([]);
  const [mediaAssets, setMediaAssets] = useState<any[]>([]);
  const [dependencies, setDependencies] = useState<any>({ blockedBy: [], blocking: [] });
  const [activityLogs, setActivityLogs] = useState<any[]>([]);
  const [activityPage, setActivityPage] = useState(1);
  const [activityTotalCount, setActivityTotalCount] = useState(0);
  const [hasMoreActivity, setHasMoreActivity] = useState(false);
  const [isLoadingMoreActivity, setIsLoadingMoreActivity] = useState(false);
  const [campaignTasks, setCampaignTasks] = useState<Task[]>([]);
  const [subtasks, setSubtasks] = useState<Task[]>([]);
  const [lineage, setLineage] = useState<Task[]>([]);
  const [campaignName, setCampaignName] = useState<string>('');
  const [campaignSections, setCampaignSections] = useState<Section[]>([]);
  
  // Media Links State
  const [mediaLinks, setMediaLinks] = useState<TaskMediaLink[]>([]);
  const [newMediaUrl, setNewMediaUrl] = useState('');
  const [isAddingMediaLink, setIsAddingMediaLink] = useState(false);
  const [selectedMediaLink, setSelectedMediaLink] = useState<TaskMediaLink | null>(null);
  
  // Attachment Preview State
  const [previewFile, setPreviewFile] = useState<any>(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  
  // Media Link Editing State
  const [editingMediaLinkId, setEditingMediaLinkId] = useState<string | null>(null);
  const [editingMediaLinkTitle, setEditingMediaLinkTitle] = useState('');
  
  // Upload progress state
  const [uploadProgress, setUploadProgress] = useState<{ fileName: string; percent: number } | null>(null);
  
  // Custom styles for ReactQuill to match the app
  useEffect(() => {
    const styleId = 'quill-custom-styles';
    if (!document.getElementById(styleId)) {
      const style = document.createElement('style');
      style.id = styleId;
      style.innerHTML = `
        .ql-container { font-family: inherit !important; font-size: 14px !important; }
        .ql-editor { font-family: inherit !important; line-height: 1.6 !important; padding: 12px 15px !important; }
        .ql-editor h1 { font-size: 1.5rem !important; font-weight: 700 !important; margin-bottom: 0.5rem !important; }
        .ql-editor h2 { font-size: 1.25rem !important; font-weight: 600 !important; margin-bottom: 0.5rem !important; }
        .ql-editor h3 { font-size: 1.125rem !important; font-weight: 600 !important; margin-bottom: 0.5rem !important; }
        .ql-editor p { margin-bottom: 0.5rem !important; }
        .ql-editor ul, .ql-editor ol { padding-left: 1.5rem !important; margin-bottom: 0.5rem !important; }
        .ql-editor li { margin-bottom: 0.25rem !important; }
        .ql-editor hr { display: block; border: 0; margin: 1.5rem 0; border-top: 2px solid #e2e8f0; }
        .quill-bottom-toolbar { display: flex !important; flex-direction: column !important; }
        .quill-bottom-toolbar .ql-container { order: 1; border-bottom: none !important; border-top: none !important; border-radius: 8px 8px 0 0; min-height: 120px; }
        .quill-bottom-toolbar .ql-toolbar { order: 2; border-top: 1px solid #e2e8f0 !important; border-bottom: none !important; border-left: none !important; border-right: none !important; border-radius: 0 0 8px 8px; background: #f8fafc; position: sticky; bottom: 0; z-index: 10; }
        .quill-bottom-toolbar .ql-picker-options { top: auto !important; bottom: 100% !important; margin-bottom: 2px !important; box-shadow: 0 -4px 6px -1px rgba(0, 0, 0, 0.1), 0 -2px 4px -1px rgba(0, 0, 0, 0.06) !important; }
        .dark .quill-bottom-toolbar .ql-toolbar { border-top-color: #334155 !important; background: #0f172a; }
        .react-quill-read-only .ql-toolbar { display: none !important; }
        .react-quill-read-only .ql-container { border: none !important; }
        .react-quill-read-only .ql-editor { padding: 0 !important; }
        .ql-toolbar button.ql-divider { width: 28px !important; }
        .ql-toolbar button.ql-divider::after { content: "—" !important; font-weight: bold; font-size: 16px; color: #475569; display: flex; align-items: center; justify-content: center; height: 100%; width: 100%; }
        .dark .ql-toolbar button.ql-divider::after { color: #cbd5e1 !important; }
        .dark .ql-editor hr { border-top: 2px solid #334155; }
        .dark .ql-toolbar { border-color: #334155 !important; }
        .dark .ql-container { border-color: #334155 !important; color: #f8fafc !important; }
        .dark .ql-stroke { stroke: #cbd5e1 !important; }
        .dark .ql-fill { fill: #cbd5e1 !important; }
        .dark .ql-picker-label { color: #cbd5e1 !important; }
        .dark .ql-picker-options { background-color: #1e293b !important; border-color: #334155 !important; }
      `;
      document.head.appendChild(style);
    }
  }, []);

  // Subtasks composer state
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [newSubtaskAssignee, setNewSubtaskAssignee] = useState('');
  const [newSubtaskDueDate, setNewSubtaskDueDate] = useState('');
  const [isCreatingSubtask, setIsCreatingSubtask] = useState(false);
  
  // Subtasks editing/delete state
  const [editingTitleId, setEditingTitleId] = useState<string | null>(null);
  const [editingTitleText, setEditingTitleText] = useState('');
  const [subtaskToDelete, setSubtaskToDelete] = useState<Task | null>(null);
  const [showCompleteConfirmation, setShowCompleteConfirmation] = useState(false);
  const [isEditingDescription, setIsEditingDescription] = useState(false);
  
  // AI State
  const [isAIPromptOpen, setIsAIPromptOpen] = useState(false);
  const [aiPromptText, setAiPromptText] = useState('');
  const [isAILoading, setIsAILoading] = useState(false);
  
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      setSubtasks((items) => {
        const oldIndex = items.findIndex((i) => i.id === active.id);
        const newIndex = items.findIndex((i) => i.id === over.id);
        return arrayMove(items, oldIndex, newIndex);
      });
    }
  };

  const aiAssistRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (aiAssistRef.current && !aiAssistRef.current.contains(event.target as Node)) {
        setIsAIPromptOpen(false);
      }
    }
    if (isAIPromptOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isAIPromptOpen]);

  useEffect(() => {
    const fetchUsers = async () => {
      if (!task) return;
      try {
        const members = await workspaceService.getWorkspaceMembers(task.workspace_id);
        const mappedUsers = members.map((m: any) => m.profiles).filter(Boolean);
        if (mappedUsers.length > 0) {
           setUsers(mappedUsers);
        } else {
           const u = await profileService.getProfiles();
           setUsers(u);
        }
      } catch (err) {
        console.error(err);
      }
    };
    fetchUsers();
  }, [task?.workspace_id]);

  const [reloadCounter, setReloadCounter] = useState(0);

  useEffect(() => {
    const handleTaskUpdated = (e: any) => {
      if (e.detail?.taskId === taskId) {
        setReloadCounter(prev => prev + 1);
      }
    };
    const handleSectionsUpdated = () => {
      if (task?.project_id) {
        sectionService.listSections(task.project_id).then((secs) => setCampaignSections(Array.isArray(secs) ? secs : [])).catch(() => {});
      }
    };
    document.addEventListener('task-updated', handleTaskUpdated);
    document.addEventListener('sections-updated', handleSectionsUpdated);
    return () => {
      document.removeEventListener('task-updated', handleTaskUpdated);
      document.removeEventListener('sections-updated', handleSectionsUpdated);
    };
  }, [taskId, task?.project_id]);

  useEffect(() => {
    if (!taskId) {
      setTask(null);
      setCampaignSections([]);
      setActivityLogs([]);
      setActivityPage(1);
      setActivityTotalCount(0);
      setHasMoreActivity(false);
      return;
    }
    const loadTaskData = async () => {
      setIsLoading(true);
      try {
        const foundTask = await taskService.getTaskById(taskId);
        setTask(foundTask);
        
        // Fetch all related data in parallel
        const [c, a, d, activityPageRes, ct, st, lin, ctx, ml, secs] = await Promise.all([
          taskService.getTaskComments(taskId),
          taskService.getTaskMediaAssets(taskId),
          taskService.getTaskDependencies(taskId),
          taskService.getTaskActivityLogsPage(taskId, 0, ACTIVITY_PAGE_SIZE),
          taskService.listTasksByCampaign(foundTask.project_id),
          taskService.getSubtasks(taskId),
          taskService.getTaskLineage(taskId),
          campaignService.getCampaignAccessContext(foundTask.project_id).catch(() => null),
          taskMediaService.getMediaLinksForTask(taskId),
          sectionService.listSections(foundTask.project_id).catch(() => [])
        ]);
        
        setComments(c);
        setMediaAssets(a);
        setDependencies(d);
        setActivityLogs(activityPageRes.data);
        setActivityPage(1);
        setActivityTotalCount(activityPageRes.total);
        setHasMoreActivity(activityPageRes.hasMore);
        setCampaignTasks(ct);
        setSubtasks(st);
        setLineage(lin);
        if (ctx?.campaign) setCampaignName(ctx.campaign.name);
        setMediaLinks(ml);
        setCampaignSections(Array.isArray(secs) ? secs : []);
        
      } catch (err) {
        console.error(err);
      } finally {
        setIsLoading(false);
      }
    };
    loadTaskData();
  }, [taskId, reloadCounter]);

  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (taskId) {
      setActivityFilter('Comments');
      setActivityPage(1);
      // Use double rAF to ensure the browser has painted the display block/initial state before animating
      requestAnimationFrame(() => {
        requestAnimationFrame(() => setIsOpen(true));
      });
    } else {
      setIsOpen(false);
    }
  }, [taskId]);

  // Local state for UI functionality
  const [commentText, setCommentText] = useState('');
  const [localComments, setLocalComments] = useState<any[]>([]);
  const [menuDialog, setMenuDialog] = useState<null | 'tags' | 'merge' | 'deps'>(null);
  const [workspaceCampaigns, setWorkspaceCampaigns] = useState<any[]>([]);
  const [activityFilter, setActivityFilter] = useState<'Comments' | 'All'>('Comments');
  const [isHistoryView, setIsHistoryView] = useState(false);
  const [isLiked, setIsLiked] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [localTitle, setLocalTitle] = useState('');
  const [localDescription, setLocalDescription] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const commentFileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const activityScrollRef = useRef<HTMLDivElement>(null);
  const [pendingCommentFiles, setPendingCommentFiles] = useState<File[]>([]);

  // Mention & Reply State
  const [showMentionMenu, setShowMentionMenu] = useState(false);
  const [mentionPopupUser, setMentionPopupUser] = useState<UserProfile | null>(null);
  const [mentionSearch, setMentionSearch] = useState('');
  const [replyContext, setReplyContext] = useState<{ id: string, userName: string } | null>(null);
  // Delete State (also used for More Menu)
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [moreMenuState, setMoreMenuState] = useState<'main' | 'projects' | 'convert'>('main');
  const moreMenuRef = useRef<HTMLDivElement>(null);

  // Close more menu on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(event.target as Node)) {
        setConfirmDelete(false);
        setTimeout(() => setMoreMenuState('main'), 200);
      }
    };
    if (confirmDelete) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [confirmDelete]);

  // Close on ESC
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // A dialog or popover on top (tags, merge, date picker…) takes the first Escape; the drawer stays open.
      if (document.querySelector('[role="dialog"][aria-modal="true"], [data-escape-layer]')) return;
      setSelectedTask(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setSelectedTask]);

  // Menu shortcuts shown in the "..." menu: Tab then S/T (subtask, tags), Shift+Tab then F/D (follow-up, merge),
  // Tab then Delete. Tab itself still moves focus; the chord only fires when the next key is pressed within
  // 1.5s and focus is not in a text field.
  const shortcutRef = useRef<{ mode: 'tab' | 'shift-tab'; at: number } | null>(null);
  const shortcutActionsRef = useRef<Record<string, () => void>>({});
  useEffect(() => {
    if (!taskId) return;
    const isTyping = (el: EventTarget | null) => {
      const node = el as HTMLElement | null;
      if (!node) return false;
      const tag = node.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || node.isContentEditable;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Tab') {
        shortcutRef.current = { mode: e.shiftKey ? 'shift-tab' : 'tab', at: Date.now() };
        return;
      }
      const armed = shortcutRef.current;
      if (!armed || Date.now() - armed.at > 1500 || isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const action = shortcutActionsRef.current[`${armed.mode}+${key}`];
      if (!action) return;
      e.preventDefault();
      shortcutRef.current = null;
      action();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [taskId]);

  useEffect(() => {
    if (task) {
      setLocalTitle(task.title || '');
      let desc = task.description || '';
      if (desc && !desc.trim().startsWith('<')) {
        try {
          const parsed = marked.parse(desc);
          if (parsed instanceof Promise) {
            parsed.then(res => setLocalDescription(res));
            return;
          } else {
            desc = parsed;
          }
        } catch (e) {}
      }
      setLocalDescription(desc);
    }
  }, [task]);

  const descriptionContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        isEditingDescription && 
        descriptionContainerRef.current && 
        !descriptionContainerRef.current.contains(event.target as Node)
      ) {
        // Auto-save logic
        const newDesc = descriptionRef.current?.trim() || '';
        handleUpdateTask({ description: newDesc });
        setLocalDescription(newDesc);
        setIsEditingDescription(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isEditingDescription]);

  // Intercept pasted or dropped image files inside ReactQuill and upload to cPanel/server storage
  // instead of letting Quill embed megabyte raw base64 data URIs into content_tasks.description.
  useEffect(() => {
    if (!isEditingDescription || !descriptionContainerRef.current) return;
    if (!task?.workspace_id || !storageService.isCpanelStorageConfigured()) return;

    const container = descriptionContainerRef.current;

    const uploadPastedImages = async (files: FileList | File[]) => {
      const imageFiles = Array.from(files).filter((f) => f.type.startsWith('image/'));
      if (imageFiles.length === 0) return;

      const editorEl = container.querySelector('.ql-editor') as HTMLElement | null;
      const quillInstance = (container.querySelector('.quill') as any)?.__quill;

      for (const imgFile of imageFiles) {
        try {
          const url = await storageService.uploadWorkspaceAsset(imgFile, task.workspace_id, `tasks/${task.id}/desc`);
          if (quillInstance) {
            const range = quillInstance.getSelection(true) || { index: quillInstance.getLength() };
            quillInstance.insertEmbed(range.index, 'image', url, Quill.sources.USER);
          } else if (editorEl) {
            const img = document.createElement('img');
            img.src = url;
            img.alt = imgFile.name;
            editorEl.appendChild(img);
            descriptionRef.current = editorEl.innerHTML;
          }
        } catch {
          showToast.error('Gagal mengunggah gambar tempelan ke server storage.');
        }
      }
    };

    const handlePaste = (e: ClipboardEvent) => {
      const files = e.clipboardData?.files;
      if (!files || files.length === 0) return;
      const hasImage = Array.from(files).some((f) => f.type.startsWith('image/'));
      if (!hasImage) return;
      e.preventDefault();
      e.stopPropagation();
      void uploadPastedImages(files);
    };

    const handleDrop = (e: DragEvent) => {
      const files = e.dataTransfer?.files;
      if (!files || files.length === 0) return;
      const hasImage = Array.from(files).some((f) => f.type.startsWith('image/'));
      if (!hasImage) return;
      e.preventDefault();
      e.stopPropagation();
      void uploadPastedImages(files);
    };

    container.addEventListener('paste', handlePaste, true);
    container.addEventListener('drop', handleDrop, true);
    return () => {
      container.removeEventListener('paste', handlePaste, true);
      container.removeEventListener('drop', handleDrop, true);
    };
  }, [isEditingDescription, task?.id, task?.workspace_id]);

  const descriptionRef = useRef(localDescription);
  useEffect(() => {
    descriptionRef.current = localDescription;
  }, [localDescription]);

  const fetchDependencies = async () => {
    if (!taskId) return;
    try {
      const d = await taskService.getTaskDependencies(taskId);
      setDependencies(d);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchSubtasks = async () => {
    if (!taskId) return;
    try {
      const st = await taskService.getSubtasks(taskId);
      setSubtasks(st);
    } catch (err) {
      console.error(err);
    }
  };

  const refreshActivityLogs = async () => {
    if (!taskId) return;
    const activityPageRes = await taskService.getTaskActivityLogsPage(taskId, 0, ACTIVITY_PAGE_SIZE);
    setActivityLogs(activityPageRes.data);
    setActivityPage(1);
    setActivityTotalCount(activityPageRes.total);
    setHasMoreActivity(activityPageRes.hasMore);
  };

  const goToActivityPage = async (nextPage: number) => {
    if (!taskId || isLoadingMoreActivity || nextPage < 1) return;
    const totalPages = Math.max(1, Math.ceil(activityTotalCount / ACTIVITY_PAGE_SIZE));
    if (nextPage > totalPages) return;
    setIsLoadingMoreActivity(true);
    try {
      const offset = (nextPage - 1) * ACTIVITY_PAGE_SIZE;
      const activityPageRes = await taskService.getTaskActivityLogsPage(taskId, offset, ACTIVITY_PAGE_SIZE);
      setActivityLogs(activityPageRes.data);
      setActivityPage(nextPage);
      setActivityTotalCount(activityPageRes.total);
      setHasMoreActivity(activityPageRes.hasMore);
    } catch (err) {
      console.error('Failed to load activity page:', err);
    } finally {
      setIsLoadingMoreActivity(false);
    }
  };

  const handleCreateSubtask = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!newSubtaskTitle.trim() || !task || !currentUser) return;
    setIsCreatingSubtask(true);
    try {
      const created = await taskService.createTask({
        workspace_id: task.workspace_id,
        project_id: task.project_id,
        parent_task_id: task.id,
        title: newSubtaskTitle.trim(),
        status: 'Idea',
        priority: 'Medium',
        assignee_id: newSubtaskAssignee || undefined,
        due_date: newSubtaskDueDate || undefined,
        creator_id: currentUser.id,
      });

      await taskService.createActivityLog(
        task.workspace_id,
        currentUser.id,
        task.id,
        `added subtask "${created.title}"`
      );

      if (created.assignee_id && created.assignee_id !== currentUser.id) {
        await notificationService.createNotification({
          workspace_id: task.workspace_id,
          user_id: created.assignee_id,
          type: 'subtask_assigned',
          title: 'You were assigned a subtask',
          body: `"${created.title}" in "${task.title}"`,
          entity_type: 'task',
          entity_id: task.id,
        });
      }

      setNewSubtaskTitle('');
      setNewSubtaskAssignee('');
      setNewSubtaskDueDate('');
      
      await Promise.all([
        fetchSubtasks(),
        refreshActivityLogs()
      ]);
      document.dispatchEvent(new CustomEvent('task-created', { detail: { projectId: task.project_id } }));
      showToast.success('Subtask added');
    } catch (err: any) {
      console.error(err);
      showToast.error(err.message || 'Failed to add subtask');
    } finally {
      setIsCreatingSubtask(false);
    }
  };

  const handleAddMediaLink = async (e: React.FormEvent) => {
    e.preventDefault();
    let rawUrl = newMediaUrl.trim();
    if (!rawUrl || !task || !currentUser) return;
    
    // Auto prefix protocol if missing (e.g. drive.google.com/...)
    if (!/^https?:\/\//i.test(rawUrl)) {
      rawUrl = `https://${rawUrl}`;
    }

    setIsAddingMediaLink(true);
    try {
      const platform = detectMediaPlatform(rawUrl);
      const title = await fetchUrlTitle(rawUrl);
      const added = await taskMediaService.addMediaLink({
        workspace_id: task.workspace_id,
        task_id: task.id,
        url: rawUrl,
        platform,
        title: title || rawUrl,
        added_by: currentUser.id
      });
      setMediaLinks(prev => [added, ...prev]);
      setNewMediaUrl('');
      showToast.success('Media link added');
      await taskService.createActivityLog(
        task.workspace_id,
        currentUser.id,
        task.id,
        `added a media link`
      );
    } catch (err: any) {
      console.error(err);
      showToast.error(err.message || 'Failed to add media link');
    } finally {
      setIsAddingMediaLink(false);
    }
  };

  const handleSaveMediaLinkTitle = async (link: TaskMediaLink) => {
    if (!editingMediaLinkId) return;
    try {
      const newTitle = editingMediaLinkTitle.trim() || link.url;
      const updatedLink = { ...link, title: newTitle };
      setMediaLinks(prev => prev.map(l => l.id === link.id ? updatedLink : l));
      setEditingMediaLinkId(null);
      await taskMediaService.updateMediaLink(link.id, { title: newTitle });
      showToast.success('Media link renamed');
    } catch (err: any) {
      console.error(err);
      showToast.error('Failed to rename media link');
    }
  };

  const handleDeleteMediaLink = async (id: string) => {
    if (!task || !currentUser) return;
    try {
      await taskMediaService.deleteMediaLink(id);
      setMediaLinks(prev => prev.filter(m => m.id !== id));
      showToast.success('Media link deleted');
    } catch (err) {
      console.error(err);
      showToast.error('Failed to delete media link');
    }
  };

  const handleDeleteMediaAsset = async (asset: any) => {
    if (!task || !currentUser) return;
    try {
      await taskService.deleteMediaAsset(asset.id, asset.storage_path, asset.file_url, asset.thumbnail_url);
      setMediaAssets(prev => prev.filter(a => a.id !== asset.id));
      showToast.success('Attachment deleted');
      await taskService.createActivityLog(
        task.workspace_id,
        currentUser.id,
        task.id,
        `deleted attachment "${asset.file_name}"`
      );
    } catch (err) {
      console.error(err);
      showToast.error('Failed to delete attachment');
    }
  };

  const handleToggleSubtask = async (subtask: Task) => {
    if (!task || !currentUser) return;
    const nextStatus = subtask.status === 'Published' ? 'Idea' : 'Published';
    try {
      await taskService.updateTask(subtask.id, { status: nextStatus, approval_status: nextStatus === 'Published' ? 'Published' : 'Draft' });

      const logAction = nextStatus === 'Published'
        ? `completed subtask "${subtask.title}"`
        : `reopened subtask "${subtask.title}"`;
      await taskService.createActivityLog(
        task.workspace_id,
        currentUser.id,
        task.id,
        logAction
      );

      await Promise.all([
        fetchSubtasks(),
        refreshActivityLogs()
      ]);
      document.dispatchEvent(new CustomEvent('task-created', { detail: { projectId: task.project_id } }));
    } catch (err: any) {
      console.error(err);
      showToast.error(err.message || 'Failed to update subtask status');
    }
  };

  const handleUpdateSubtask = async (subtask: Task, updates: Partial<Task>) => {
    if (!task || !currentUser) return;
    try {
      const updated = await taskService.updateTask(subtask.id, updates);

      if (updates.assignee_id && updates.assignee_id !== subtask.assignee_id && updates.assignee_id !== currentUser.id) {
        await notificationService.createNotification({
          workspace_id: task.workspace_id,
          user_id: updates.assignee_id,
          type: 'subtask_assigned',
          title: 'You were assigned a subtask',
          body: `"${updated.title}" in "${task.title}"`,
          entity_type: 'task',
          entity_id: task.id,
        });

        const assigneeUser = users.find(u => u.id === updates.assignee_id);
        await taskService.createActivityLog(
          task.workspace_id,
          currentUser.id,
          task.id,
          `assigned subtask "${updated.title}" to ${assigneeUser?.full_name || 'someone'}`
        );
      } else {
        await taskService.createActivityLog(
          task.workspace_id,
          currentUser.id,
          task.id,
          `updated subtask "${updated.title}"`
        );
      }

      await Promise.all([
        fetchSubtasks(),
        refreshActivityLogs()
      ]);
      document.dispatchEvent(new CustomEvent('task-created', { detail: { projectId: task.project_id } }));
    } catch (err: any) {
      console.error(err);
      showToast.error(err.message || 'Failed to update subtask');
    }
  };

  const handleDeleteSubtask = async (subtaskToDel: Task) => {
    if (!task || !currentUser) return;
    try {
      await taskService.deleteTask(subtaskToDel.id);

      await taskService.createActivityLog(
        task.workspace_id,
        currentUser.id,
        task.id,
        `deleted subtask "${subtaskToDel.title}"`
      );

      setSubtaskToDelete(null);
      await Promise.all([
        fetchSubtasks(),
        refreshActivityLogs()
      ]);
      document.dispatchEvent(new CustomEvent('task-created', { detail: { projectId: task.project_id } }));
      showToast.success('Subtask deleted');
    } catch (err: any) {
      console.error(err);
      showToast.error(err.message || 'Failed to delete subtask');
    }
  };

  const currentSection = campaignSections.find((s) => s.id === task?.section_id) || null;
  const isCompletedTask = Boolean(
    task && (currentSection ? resolveSectionCategory(currentSection) === 'finished' : isTaskFinished(task))
  );
  const finishedSection = campaignSections.find((s) => resolveSectionCategory(s) === 'finished') || null;
  const firstOpenSection = campaignSections.find((s) => resolveSectionCategory(s) !== 'finished') || campaignSections[0] || null;

  const handleMarkCompleteClick = () => {
    if (!task) return;
    const isCurrentlyPublished = isCompletedTask;
    
    if (!isCurrentlyPublished) {
      const isSubtaskComplete = (s: Task) => isTaskFinished(s);
      const hasIncompleteSubtasks = subtasks.some(s => !isSubtaskComplete(s));
      if (hasIncompleteSubtasks) {
        setShowCompleteConfirmation(true);
        return;
      }
    }

    const targetSection = isCurrentlyPublished ? firstOpenSection : finishedSection;
    handleUpdateTask({ 
      status: isCurrentlyPublished ? (targetSection ? getTaskStatusForSection(targetSection) : 'Idea') : 'Published',
      approval_status: isCurrentlyPublished ? 'Draft' : 'Published',
      ...(targetSection ? { section_id: targetSection.id } : {})
    });
  };

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setCommentText(val);
    
    // Simple @mention detection
    const lastWord = val.split(/\s+/).pop() || '';
    if (lastWord.startsWith('@')) {
      setShowMentionMenu(true);
      setMentionSearch(lastWord.substring(1));
    } else {
      setShowMentionMenu(false);
    }
  };

  const handleAttachment = () => {
    fileInputRef.current?.click();
  };

  const handleMention = () => {
    setCommentText(prev => prev + '@');
    setShowMentionMenu(true);
    setMentionSearch('');
    textareaRef.current?.focus();
  };

  if (!taskId) return null;
  
  const handleUpdateTask = async (updates: Partial<Task>) => {
    if (!task) return;
    const oldTask = { ...task };
    try {
      // Optimistic update
      setTask({ ...task, ...updates });
      
      const updated = await taskService.updateTask(task.id, updates);
      const repeated = updates.status === 'Published' && task.status !== 'Published' && isRecurrence(oldTask.recurrence);
      setTask({ ...task, ...updated, ...(repeated ? { recurrence: null } : {}) });
      if (repeated) {
        showToast.success(`Task berulang: task berikutnya dibuat untuk ${format(parseISO(nextRecurringDate(oldTask.due_date, oldTask.recurrence as any)), 'd MMM yyyy')}`);
      }
      document.dispatchEvent(new CustomEvent('task-created', { detail: { projectId: task.project_id } }));
      document.dispatchEvent(new CustomEvent('task-updated', { detail: { projectId: task.project_id, taskId: task.id } }));
      
      // Log activity
      const actionLabels: string[] = [];
      if (updates.section_id) {
        const targetSec = campaignSections.find((s) => s.id === updates.section_id);
        if (targetSec) actionLabels.push(`changed status to ${targetSec.name}`);
      } else if (updates.status) {
        actionLabels.push(`changed status to ${updates.status}`);
      }
      if (updates.approval_status) {
         actionLabels.push(`changed approval status to ${updates.approval_status}`);
         
         const notifyUserId = updates.approval_status === 'Review Requested' ? task.creator_id : task.assignee_id;
         if (notifyUserId) {
            try {
               await notificationService.createNotification({
                  workspace_id: task.workspace_id,
                  user_id: notifyUserId,
                  type: 'approval_update',
                  title: `Task ${updates.approval_status}`,
                  body: `Task "${task.title}" was marked as ${updates.approval_status}`,
                  entity_type: 'task',
                  entity_id: task.id
               });
            } catch (err) {
               console.error("Failed to create notification", err);
            }
         }
      }
      if (updates.assignee_id !== undefined) actionLabels.push(updates.assignee_id ? `assigned task` : `unassigned task`);
      if (updates.priority) actionLabels.push(`changed priority to ${updates.priority}`);
      if (updates.due_date !== undefined) actionLabels.push(updates.due_date ? `set due date` : `removed due date`);
      if (updates.title) actionLabels.push(`updated title`);
      if (updates.description !== undefined) actionLabels.push(`updated description`);

      if (actionLabels.length > 0 && currentUser?.id) {
         await taskService.createActivityLog(
            task.workspace_id,
            currentUser.id,
            task.id,
            actionLabels.join(', ')
         );
         await refreshActivityLogs();
      }
    } catch (err: any) {
         console.error('Failed to update task:', err);
         setTask(oldTask); // Revert
         document.dispatchEvent(new CustomEvent('task-created', { detail: { projectId: task.project_id } }));
         showToast.error(err.message || 'Failed to update task');
    }
   };

  const handleApproveTask = async () => {
    if (!task) return;
    const hasIncompleteDeps = dependencies.blockedBy && dependencies.blockedBy.some((d: any) => d.depends_on_task?.status !== 'Published' && d.depends_on_task?.status !== 'Approved');
    if (hasIncompleteDeps) {
      showToast.error('This task has incomplete dependencies. Resolve them before approving.');
      return;
    }
    await handleUpdateTask({ approval_status: 'Approved' });
  };

  const handlePublishTask = async () => {
    if (!task) return;
    if (task.status === 'Published' && task.approval_status !== 'Approved') {
      showToast.error('Cannot publish unapproved task');
      return;
    }
    await handleUpdateTask({ approval_status: 'Published', status: 'Published' });
  };

  const focusSubtaskInput = () => {
    setConfirmDelete(false);
    window.setTimeout(() => {
      const el = document.getElementById('new-subtask-input') as HTMLInputElement | null;
      if (!el) {
        showToast.info('Kolom subtask belum tersedia untuk task ini.');
        return;
      }
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.focus();
    }, 0);
  };

  // Campaigns for the "Move to another project" submenu (the demo store only holds sample projects).
  useEffect(() => {
    if (moreMenuState !== 'projects' || !task?.workspace_id || workspaceCampaigns.length > 0) return;
    let cancelled = false;
    campaignService
      .listCampaigns(task.workspace_id)
      .then((rows) => {
        if (!cancelled) setWorkspaceCampaigns(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [moreMenuState, task?.workspace_id, workspaceCampaigns.length]);

  const handleDeleteTask = async () => {
    if (!task) return;
    try {
      const parentId = task.parent_task_id;
      await taskService.deleteTask(task.id);
      document.dispatchEvent(new CustomEvent('task-created', { detail: { projectId: task.project_id } }));
      
      if (parentId) {
        setSelectedTask(parentId);
      } else {
        setSelectedTask(null);
      }
      
      setConfirmDelete(false);
    } catch (err) {
      console.error(err);
      showToast.error('Failed to delete task');
    }
  };

  const handleDuplicateTask = async (isFollowUp: boolean = false) => {
    if (!task || !currentUser) return;
    try {
      setIsLoading(true);
      const duplicate = await taskService.createTask({
        workspace_id: task.workspace_id,
        project_id: task.project_id,
        section_id: isFollowUp ? undefined : task.section_id || undefined,
        parent_task_id: task.parent_task_id || undefined,
        title: isFollowUp ? `[Follow Up] ${task.title}` : `${task.title} (Copy)`,
        description: isFollowUp ? `Follow up on task: ${task.title}\n\n` : task.description,
        status: isFollowUp ? 'Idea' : task.status,
        priority: task.priority,
        creator_id: currentUser.id,
        assignee_id: isFollowUp ? undefined : task.assignee_id,
        channel: task.channel,
        content_type: task.content_type,
        hashtags: task.hashtags ?? undefined,
        ...(isFollowUp ? {} : { due_date: task.due_date, start_date: task.start_date, due_time: task.due_time }),
      });
      // A plain copy brings the subtasks along (titles, status and due date); a follow-up starts clean.
      let copiedSubtasks = 0;
      if (!isFollowUp) {
        for (const st of subtasks) {
          await taskService.createTask({
            workspace_id: task.workspace_id,
            project_id: task.project_id,
            section_id: st.section_id || undefined,
            parent_task_id: duplicate.id,
            title: st.title,
            description: st.description,
            status: st.status,
            priority: st.priority,
            creator_id: currentUser.id,
            assignee_id: st.assignee_id,
            due_date: st.due_date,
          });
          copiedSubtasks += 1;
        }
      }
      document.dispatchEvent(new CustomEvent('task-created', { detail: { projectId: task.project_id } }));
      setSelectedTask(duplicate.id);
      setConfirmDelete(false);
      showToast.success(
        isFollowUp
          ? 'Follow-up task dibuat (status Idea, campaign yang sama)'
          : `Task diduplikasi${copiedSubtasks > 0 ? ` beserta ${copiedSubtasks} subtask` : ''}`,
      );
    } catch (err: any) {
      showToast.error(err.message || 'Failed to duplicate task');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSaveTags = async (tags: string[]) => {
    await handleUpdateTask({ hashtags: serializeTags(tags) });
    showToast.success(tags.length > 0 ? 'Tag disimpan' : 'Semua tag dihapus');
  };

  const handleMergeInto = async (source: Task) => {
    if (!task) return;
    try {
      const moved = await taskService.mergeTasks(task.id, source.id);
      const [fresh, st] = await Promise.all([taskService.getTaskById(task.id), taskService.getSubtasks(task.id)]);
      setTask(fresh);
      setSubtasks(st);
      setCampaignTasks((prev) => prev.filter((t) => t.id !== source.id));
      setReloadCounter((n) => n + 1);
      document.dispatchEvent(new CustomEvent('task-created', { detail: { projectId: task.project_id } }));
      showToast.success(`Digabung: ${moved.subtasks} subtask, ${moved.comments} komentar, ${moved.files} file, ${moved.links} tautan dipindah. "${source.title}" dihapus.`);
    } catch (err: any) {
      showToast.error(err?.message || 'Gagal menggabungkan task');
      throw err;
    }
  };

  const handleAddDependency = async (blocker: Task) => {
    if (!task) return;
    try {
      await taskService.createTaskDependency(task.id, blocker.id);
      await fetchDependencies();
      showToast.success(`Task ini sekarang menunggu "${blocker.title}"`);
    } catch (err: any) {
      showToast.error(err?.message || 'Gagal menambah dependency');
    }
  };

  const handleRemoveDependency = async (dependencyId: string) => {
    try {
      await taskService.deleteTaskDependency(dependencyId);
      await fetchDependencies();
      showToast.success('Dependency dihapus');
    } catch (err: any) {
      showToast.error(err?.message || 'Gagal menghapus dependency');
    }
  };

  // "Add to another project" really moves the task (a task lives in one campaign): its subtasks follow and it
  // lands in the first open column of the new campaign, because columns belong to a campaign.
  const handleMoveToProject = async (target: { id: string; name: string }) => {
    if (!task || target.id === task.project_id) return;
    try {
      const secs = await sectionService.listSections(target.id).catch(() => [] as Section[]);
      const first = secs.find((x) => resolveSectionCategory(x) !== 'finished') || secs[0] || null;
      const patch = { project_id: target.id, section_id: first?.id ?? null } as Partial<Task>;
      await handleUpdateTask(patch);
      await Promise.all(subtasks.map((st) => taskService.updateTask(st.id, patch, true)));
      setCampaignName(target.name);
      setCampaignSections(Array.isArray(secs) ? secs : []);
      setCampaignTasks(await taskService.listTasksByCampaign(target.id));
      setConfirmDelete(false);
      showToast.success(`Dipindahkan ke campaign "${target.name}"${first ? `, kolom "${first.name}"` : ''}`);
    } catch (err: any) {
      showToast.error(err?.message || 'Gagal memindahkan task');
    }
  };

  const handlePrintTask = () => {
    if (!task) return;
    const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
    const assignee = users.find((u) => u.id === task.assignee_id);
    const when = task.due_date ? `${format(parseISO(task.due_date), 'd MMM yyyy')}${formatDueTime(task.due_time) ? ' ' + formatDueTime(task.due_time) : ''}` : '-';
    const tags = parseTags(task.hashtags).map((t) => `#${t}`).join(' ');
    const desc = DOMPurify.sanitize(descriptionRef.current || task.description || '');
    const rows = [
      ['Campaign', campaignName || '-'],
      ['Status', task.status],
      ['Prioritas', task.priority],
      ['PIC', assignee?.full_name || assignee?.email || '-'],
      ['Due', when + (task.recurrence ? ` (${recurrenceLabel(task.recurrence)})` : '')],
      ['Tags', tags || '-'],
    ].map(([k, v]) => `<tr><th>${esc(String(k))}</th><td>${esc(String(v))}</td></tr>`).join('');
    const subs = subtasks.map((st) => `<li>${st.status === 'Published' || st.status === 'Approved' ? '&#9745;' : '&#9744;'} ${esc(st.title)}</li>`).join('');
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(task.title)}</title><style>
      body{font:14px/1.5 -apple-system,Segoe UI,Roboto,sans-serif;color:#14151A;margin:32px;max-width:760px}
      h1{font-size:22px;margin:0 0 12px} table{border-collapse:collapse;margin-bottom:16px}
      th{text-align:left;color:#667085;padding:2px 16px 2px 0;font-weight:600} td{padding:2px 0}
      h2{font-size:14px;margin:20px 0 6px;color:#667085;text-transform:uppercase;letter-spacing:.04em}
      img{max-width:100%} ul{padding-left:18px;list-style:none;margin:0}</style></head><body>
      <h1>${esc(task.title)}</h1><table>${rows}</table>
      <h2>Deskripsi</h2><div>${desc || '<em>Tidak ada deskripsi</em>'}</div>
      ${subs ? `<h2>Subtask</h2><ul>${subs}</ul>` : ''}
      <p style="margin-top:28px;color:#98A2B3;font-size:11px">Dicetak dari MediaFlow Pro - ${esc(format(new Date(), 'd MMM yyyy HH:mm'))}</p></body></html>`;
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    const w = window.open(url, '_blank');
    if (!w) {
      URL.revokeObjectURL(url);
      showToast.error('Pop-up diblokir browser. Izinkan pop-up untuk mencetak task.');
      return;
    }
    w.addEventListener('load', () => {
      w.focus();
      w.print();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    });
    setConfirmDelete(false);
  };

  shortcutActionsRef.current = {
    'tab+s': focusSubtaskInput,
    'tab+t': () => setMenuDialog('tags'),
    'tab+Delete': () => setConfirmDelete(true),
    'shift-tab+f': () => { void handleDuplicateTask(true); },
    'shift-tab+d': () => setMenuDialog('merge'),
  };

  const handleAIAction = async (actionType: 'custom' | 'summarize' | 'subtasks' | 'edits' | 'generate_image') => {
    try {
      setIsAILoading(true);
      const preferences = task?.workspace_id
        ? await settingsService.getUserPreferences(task.workspace_id)
        : {};
      const apiKey = preferences.gemini_api_key || '';
      const currentDesc = isEditingDescription ? descriptionRef.current : (task?.description || '');

      // ─── Build full task context ─────────────────────────────────
      const campaignCtx = campaignName ? `Campaign: ${campaignName}` : '';

      const lineageCtx = lineage.length > 0
        ? `Parent Task Chain:\n${lineage.map((l, i) => `  ${'  '.repeat(i)}→ [${l.title}] ${l.description ? `- ${l.description.replace(/<[^>]+>/g, '').slice(0, 200)}` : ''}`).join('\n')}`
        : '';

      const currentTaskCtx = [
        `Task Title: ${task?.title || ''}`,
        `Status: ${task?.status || ''}`,
        `Priority: ${task?.priority || ''}`,
        task?.due_date ? `Due Date: ${task.due_date}` : '',
        `Description:\n${currentDesc.replace(/<[^>]+>/g, '').trim() || '(no description)'}`,
      ].filter(Boolean).join('\n');

      const subtasksCtx = subtasks.length > 0
        ? `Subtasks (${subtasks.length}):\n${subtasks.map(s =>
            `  - [${s.status}] ${s.title}${s.description ? `: ${s.description.replace(/<[^>]+>/g, '').slice(0, 150)}` : ''}`
          ).join('\n')}`
        : '';

      const commentsCtx = comments.length > 0
        ? `Discussion / Comments:\n${comments.map(c => `  ${c.user_profile?.full_name || 'User'}: ${c.content}`).join('\n')}`
        : '';

      const fullContext = [campaignCtx, lineageCtx, currentTaskCtx, subtasksCtx, commentsCtx]
        .filter(Boolean)
        .join('\n\n');
      // ─────────────────────────────────────────────────────────────

      if (actionType === 'generate_image') {
         if (isDeepSeekModel(getSelectedAiModel(task?.workspace_id)) && (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.length < 10)) {
           throw new Error('Pembuatan gambar AI membutuhkan Gemini API Key di Settings > Integrations.');
         }
         let prompt = aiPromptText;
         if (!prompt.trim()) {
           prompt = `A creative conceptual image representing the following task: "${task?.title}"${campaignName ? ` from campaign "${campaignName}"` : ''}. High quality, professional digital art, 4k.`;
         }
         const rawImageSrc = await aiAgentService.generateImage(prompt, apiKey);
         let finalImageSrc = rawImageSrc;
         // Never write raw Base64 image blobs into Supabase DB rows; upload to cPanel or download locally.
         if (rawImageSrc.startsWith('data:image/')) {
           if (task?.workspace_id && storageService.isCpanelStorageConfigured()) {
             try {
               const blob = await (await fetch(rawImageSrc)).blob();
               const imgFile = new File([blob], `ai_desc_${Date.now()}.jpg`, { type: blob.type || 'image/jpeg' });
               finalImageSrc = await storageService.uploadWorkspaceAsset(imgFile, task.workspace_id, `tasks/${task.id}/desc`);
             } catch {
               finalImageSrc = '';
             }
           } else {
             finalImageSrc = '';
           }
         }
         if (!finalImageSrc) {
           const link = document.createElement('a');
           link.href = rawImageSrc;
           link.download = `ai-image-${Date.now()}.jpg`;
           document.body.appendChild(link);
           link.click();
           link.remove();
           showToast.info('Gambar AI diunduh lokal (cPanel Storage belum aktif untuk menyematkan gambar ke deskripsi).');
         } else {
           const imageHtml = `\n\n<img src="${finalImageSrc}" alt="AI Generated Image for: ${task?.title}" />\n\n`;
           descriptionRef.current = currentDesc + imageHtml;
           setLocalDescription(descriptionRef.current);
           setIsEditingDescription(true);
           showToast.success('Image generated and added to description');
         }
      } else if (actionType === 'subtasks') {
         const newSubtasks = await aiAgentService.generateSubtasksForTask(
           task?.title || '',
           fullContext,
           commentsCtx,
           apiKey
         );

         if (newSubtasks && newSubtasks.length > 0 && task && currentUser) {
            for (const st of newSubtasks) {
               await taskService.createTask({
                 workspace_id: task.workspace_id,
                 project_id: task.project_id,
                 section_id: task.section_id || undefined,
                 parent_task_id: task.id,
                 title: st,
                 status: 'Idea',
                 priority: 'Medium',
                 creator_id: currentUser.id,
               });
            }
            const updatedSubtasks = await taskService.getSubtasks(task.id);
            setSubtasks(updatedSubtasks);
            showToast.success(`Drafted ${newSubtasks.length} subtasks`);
         }
      } else {
         let prompt = aiPromptText;
         if (actionType === 'summarize') {
            prompt = `You are a project management assistant. Based on the full task context below, write a concise actionable summary. Focus on: main objectives, current progress, blockers, and next steps. Use Markdown bullet points.\n\n${fullContext}`;
         } else if (actionType === 'edits') {
            prompt = `You are a professional editor. Improve the description below: fix grammar, improve clarity, and use clean Markdown structure. Keep all original intent intact. Context for reference:\n${campaignCtx}\n${lineageCtx}\n${subtasksCtx}`;
         } else if (!prompt.trim()) {
            return;
         } else {
            // Custom prompt: prepend full context so AI has background
            prompt = `${prompt}\n\n--- Task Context ---\n${fullContext}`;
         }

         const newText = await aiAgentService.improveText(currentDesc, prompt, apiKey);
         const htmlText = await marked.parse(newText);
         // A summary is added under the original text; only "Recommend edits" / custom prompts rewrite it.
         const nextDescription = actionType === 'summarize'
           ? `${currentDesc}<hr/><h3>Ringkasan AI</h3>${htmlText}`
           : htmlText;
         descriptionRef.current = nextDescription;
         setLocalDescription(nextDescription);
         setIsEditingDescription(true);
         showToast.success(actionType === 'summarize' ? 'Ringkasan ditambahkan di bawah deskripsi. Simpan untuk menyimpannya.' : 'Description updated by AI. Simpan untuk menyimpannya.');
      }

      setAiPromptText('');
      setIsAIPromptOpen(false);
    } catch (err: any) {
      showToast.error(err.message || 'AI action failed');
    } finally {
      setIsAILoading(false);
    }
  };

  const handlePostComment = async () => {
    if ((!commentText.trim() && pendingCommentFiles.length === 0) || !task || !currentUser) return;
    
    setIsLoading(true);
    let text = commentText;

    try {
        if (pendingCommentFiles.length > 0) {
           const uploadedFiles = [];
           for (const file of pendingCommentFiles) {
               setUploadProgress({ fileName: file.name, percent: 0 });
               const newAsset = await taskService.uploadMediaAsset(
                  task.workspace_id,
                  task.project_id,
                  task.id,
                  file,
                  currentUser.id,
                  'comment_attachment',
                  (percent) => setUploadProgress({ fileName: file.name, percent })
               );
               uploadedFiles.push({ name: file.name, url: newAsset.file_url, type: file.type });
           }
           
           const links = uploadedFiles.map(f => {
              const isImage = f.type ? f.type.startsWith('image/') : f.name?.match(/\.(jpg|jpeg|png|gif|webp)$/i);
              return isImage ? `![${f.name}](${f.url})` : `[File: ${f.name}](${f.url})`;
           }).join('\n');
           
           text = text ? `${text}\n\n${links}` : links;
        }

        await taskService.createTaskComment({
            task_id: task.id,
            user_id: currentUser.id,
            content: text,
            parent_comment_id: replyContext?.id
        });
        
        setCommentText('');
        setPendingCommentFiles([]);
        setReplyContext(null);
        setShowMentionMenu(false);
        
        await taskService.createActivityLog(task.workspace_id, currentUser.id, task.id, "added a comment");
        
        const mentionedUsers = users.filter(u => u.full_name && text.includes(`@${u.full_name}`));
        for (const u of mentionedUsers) {
          if (u.id !== currentUser.id) {
            await notificationService.createNotification({
               workspace_id: task.workspace_id,
               user_id: u.id,
               type: 'mention',
               title: `${currentUser.full_name} mentioned you in a comment`,
               body: text.length > 50 ? text.substring(0, 50) + '...' : text,
               entity_type: 'task',
               entity_id: task.id
            });
          }
        }
        
        const [c] = await Promise.all([
          taskService.getTaskComments(task.id),
          refreshActivityLogs()
        ]);
        setComments(c);
    } catch (err: any) {
        console.error(err);
        showToast.error(err.message || 'Failed to post comment');
        setCommentText(text);
    } finally {
        setIsLoading(false);
        setUploadProgress(null);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0 && task && currentUser) {
      const files = Array.from(e.target.files) as File[];
      
      try {
         setIsLoading(true);
         for (const rawFile of files) {
            setUploadProgress({ fileName: rawFile.name, percent: 0 });
            // Upload original file; server creates the 320px WebP thumbnail_url separately
            const newAsset = await taskService.uploadMediaAsset(
               task.workspace_id,
               task.project_id,
               task.id,
               rawFile,
               currentUser.id,
               'task_attachment',
               (percent) => setUploadProgress({ fileName: rawFile.name, percent })
            );
            await taskService.createActivityLog(task.workspace_id, currentUser.id, task.id, `attached file: ${rawFile.name}`);
            setMediaAssets(prev => [newAsset, ...prev]);
         }
         
         await refreshActivityLogs();
         showToast.success('File uploaded successfully');
      } catch (err: any) {
         console.error(err);
         showToast.error(err.message || 'Failed to upload file');
      } finally {
         setIsLoading(false);
         setUploadProgress(null);
         if (fileInputRef.current) fileInputRef.current.value = '';
      }
    }
  };

  const handleCommentFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const files = Array.from(e.target.files);
      setPendingCommentFiles(prev => [...prev, ...files]);
      if (commentFileInputRef.current) commentFileInputRef.current.value = '';
    }
  };

  const selectMention = (userId: string, userName: string) => {
    setCommentText(prev => prev.replace(/@\w*$/, `@${userName} `));
    setShowMentionMenu(false);
    textareaRef.current?.focus();
  };

  const handleReply = (commentId: string, userName: string) => {
    setReplyContext({ id: commentId, userName });
    textareaRef.current?.focus();
  };

  const renderMessageContent = (content: string) => {
    if (!content) return null;

    const parts: React.ReactNode[] = [];
    let currentIndex = 0;

    // Build regex for mentions if we have users
    const mentionNames = users.map(u => u.full_name).filter(Boolean) as string[];
    const escapedNames = mentionNames.map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    
    // Regex matches Markdown Links OR Mentions
    const pattern = escapedNames.length > 0 
      ? new RegExp(`(!?\\[[^\\]]+\\]\\(https?:\\/\\/[^\\s)]+\\)|@(?:${escapedNames.join('|')})\\b)`, 'gi')
      : new RegExp(`(!?\\[[^\\]]+\\]\\(https?:\\/\\/[^\\s)]+\\))`, 'gi');

    let match;
    while ((match = pattern.exec(content)) !== null) {
      if (match.index > currentIndex) {
        // Add text before match, converting newlines to <br/>
        const textPart = content.slice(currentIndex, match.index);
        textPart.split('\n').forEach((line, i, arr) => {
          parts.push(line);
          if (i < arr.length - 1) parts.push(<br key={`br-${currentIndex}-${i}`} />);
        });
      }

      const matchText = match[0];
      if (matchText.startsWith('![')) {
        // Image Match
        const imgMatch = matchText.match(/!\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/);
        if (imgMatch) {
          parts.push(
            <div key={`img-${match.index}`} className="my-3 max-w-md rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
               <div className="p-2 flex justify-between items-center bg-white dark:bg-slate-800 border-b border-slate-100 dark:border-slate-700">
                 <span className="text-xs font-medium text-slate-500 truncate max-w-[200px]">{imgMatch[1]}</span>
                 <a href={`${imgMatch[2]}${imgMatch[2]?.includes('?') ? '&' : '?'}download=${encodeURIComponent(imgMatch[1] || 'download')}`} download={imgMatch[1]} className="p-1.5 text-slate-400 hover:text-[#7C6AF2] bg-slate-100 dark:bg-slate-700 rounded transition-colors" title="Download">
                   <Download size={14}/>
                 </a>
               </div>
               <img src={imgMatch[2]} alt={imgMatch[1]} className="w-full h-auto max-h-80 object-contain bg-slate-100 dark:bg-slate-900" />
            </div>
          );
        }
      } else if (matchText.startsWith('[')) {
        // Handle Markdown Link
        const linkMatch = matchText.match(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/);
        if (linkMatch) {
          parts.push(
            <a 
              key={`link-${match.index}`} 
              href={linkMatch[2]} 
              target="_blank" 
              rel="noopener noreferrer" 
              className="text-[#7C6AF2] dark:text-[#7C6AF2] hover:underline inline-flex items-center gap-1"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"></path><polyline points="13 2 13 9 20 9"></polyline></svg>
              {linkMatch[1]}
            </a>
          );
        } else {
          parts.push(matchText);
        }
      } else if (matchText.startsWith('@')) {
        // Handle Mention
        const name = matchText.substring(1);
        const user = users.find(u => u.full_name?.toLowerCase() === name.toLowerCase());
        if (user) {
          parts.push(
            <button type="button" 
              key={`mention-${match.index}`} 
              onClick={() => setMentionPopupUser(user)} 
              className="font-semibold text-[#7C6AF2] dark:text-[#7C6AF2] hover:text-[#7C6AF2] dark:hover:text-indigo-300 hover:underline transition-colors focus:outline-none"
            >
              {matchText}
            </button>
          );
        } else {
          parts.push(matchText);
        }
      }

      currentIndex = pattern.lastIndex;
    }

    if (currentIndex < content.length) {
      const textPart = content.slice(currentIndex);
      textPart.split('\n').forEach((line, i, arr) => {
        parts.push(line);
        if (i < arr.length - 1) parts.push(<br key={`br-end-${i}`} />);
      });
    }

    return <>{parts}</>;
  };

  const toggleHistoryView = () => setIsHistoryView(!isHistoryView);

  const filteredUsers = users.filter(u => u.full_name?.toLowerCase().includes(mentionSearch.toLowerCase()));


  return (
    <>
      <div 
        className={`fixed inset-0 bg-slate-900/30 backdrop-blur-sm z-[70] transition-opacity duration-300 ease-out ${isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
        onClick={() => setSelectedTask(null)}
      />
      <div className={`fixed z-[80] flex flex-col bg-white dark:bg-slate-900 shadow-2xl transition-all duration-300 ease-out border-[#EAECEF] dark:border-slate-800 bottom-0 left-0 right-0 w-full h-[calc(100dvh-0.5rem)] md:h-auto rounded-t-[24px] md:rounded-none md:max-h-none md:left-auto md:inset-y-0 md:right-0 md:border-l pb-[env(safe-area-inset-bottom)] md:pb-0 ${isExpanded ? 'md:w-full lg:w-full' : 'md:w-[700px] lg:w-[800px]'} ${isOpen ? 'translate-y-0 md:translate-y-0 md:translate-x-0' : 'translate-y-full md:translate-y-0 md:translate-x-full'}`}>
        
        {/* Mobile Drag Handle */}
        <div className="md:hidden flex justify-center w-full pt-3 pb-1 shrink-0 bg-white dark:bg-slate-900 rounded-t-[24px]">
          <div className="w-10 h-1 bg-[#D4D6DC] dark:bg-slate-700 rounded-full"></div>
        </div>

        {/* Top Header Controls */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3 border-b border-[#EAECEF] dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md sticky top-0 z-20 rounded-t-2xl md:rounded-none">
          <div className="flex items-center gap-2.5">
            <button type="button" 
              onClick={handleMarkCompleteClick}
              className={`min-h-9 px-3 py-1.5 border rounded-[10px] text-[13px] font-semibold transition-colors flex items-center gap-1.5 cursor-pointer ${
                isCompletedTask
                  ? 'bg-[#DCFCE7] text-[#15803D] border-[#BBF7D0]'
                  : 'bg-white dark:bg-slate-800 text-[#14151A] dark:text-slate-200 border-[#EAECEF] dark:border-slate-700 hover:bg-[#F4F5F7] dark:hover:bg-slate-700'
              }`}
            >
              <CheckCircle2 size={15} className={isCompletedTask ? 'text-[#15803D]' : 'text-[#667085]'} /> 
              {isCompletedTask ? 'Completed' : 'Mark Complete'}
            </button>
            <div className="hidden sm:flex items-center gap-2 text-[11px] font-semibold bg-[#F4F5F7] dark:bg-slate-800 text-[#666D7C] dark:text-slate-300 px-2.5 py-1 rounded-full">
               {currentSection && (
                 <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: resolveSectionColor(currentSection) }} />
               )}
               {currentSection?.name || task?.status}
            </div>
          </div>
          <div className="flex items-center gap-1 text-slate-400 relative">
            <button type="button" 
              onClick={() => setIsLiked(!isLiked)}
              className={`p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors ${isLiked ? 'text-rose-500 hover:text-rose-600' : 'hover:text-slate-700 dark:hover:text-slate-200'}`} 
              title="Like"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill={isLiked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2h0a3.13 3.13 0 0 1 3 3.88Z"/></svg>
            </button>
            <button type="button" 
              onClick={() => {
                navigator.clipboard.writeText(window.location.href);
                showToast.success('Link copied to clipboard');
              }}
              className="p-2 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors" 
              title="Copy Link"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
            </button>
            <button type="button" 
              onClick={() => setIsExpanded(!isExpanded)}
              className="p-2 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors hidden sm:block" 
              title={isExpanded ? 'Minimize' : 'Expand'}
            >
              {isExpanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            </button>
            <div className="relative" ref={moreMenuRef}>
              <button type="button" 
                onClick={() => { setConfirmDelete(!confirmDelete); setMoreMenuState('main'); }}
                className={`p-2 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg transition-colors ${confirmDelete ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}
                title="More actions"
              >
                <MoreHorizontal size={16} />
              </button>
              {confirmDelete && (
                <div className="absolute right-0 top-full mt-2 w-[min(18rem,calc(100vw-2rem))] bg-white dark:bg-slate-800 shadow-2xl rounded-xl border border-slate-200 dark:border-slate-700 py-2 z-50 text-sm animate-in fade-in slide-in-from-top-2 max-h-[70dvh] overflow-y-auto">
                  
                  <div className="px-1 mb-1 border-b border-slate-100 dark:border-slate-700 pb-1">
                     <div className="relative">
                       <button type="button" onClick={() => setMoreMenuState(moreMenuState === 'projects' ? 'main' : 'projects')} className={`w-full text-left px-3 py-1.5 rounded-md flex items-center justify-between group transition-colors ${moreMenuState === 'projects' ? 'bg-slate-100 dark:bg-slate-700/50 text-slate-900 dark:text-slate-100' : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/50'}`}>
                         <div className="flex items-center gap-2"><ClipboardList size={14} className="text-slate-400 group-hover:text-slate-600" /> Move to another project</div>
                         <ArrowRight size={14} className="text-slate-400" />
                       </button>
                       {moreMenuState === 'projects' && (
                         <div className="mt-1 sm:mt-0 sm:absolute sm:top-0 sm:right-[calc(100%+0.25rem)] w-full sm:w-64 bg-slate-50 dark:bg-slate-900 sm:bg-white sm:dark:bg-slate-800 sm:shadow-2xl rounded-xl border border-slate-200 dark:border-slate-700 py-2 z-50 animate-in fade-in">
                           <div className="px-3 py-1.5 text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Select Project</div>
                           <div className="max-h-[200px] overflow-y-auto px-1">
                             {workspaceCampaigns.length === 0 && (
                               <p className="px-3 py-2 text-xs text-slate-400">Memuat campaign…</p>
                             )}
                             {workspaceCampaigns.filter((p) => p.id !== task?.project_id).map(p => (
                               <button type="button" 
                                 key={p.id}
                                 onClick={() => handleMoveToProject(p)}
                                 className="w-full text-left px-3 py-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/50 rounded-md truncate"
                               >
                                 {p.name}
                               </button>
                             ))}
                           </div>
                         </div>
                       )}
                     </div>

                     <button type="button" onClick={focusSubtaskInput} className="w-full text-left px-3 py-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/50 rounded-md flex items-center justify-between group">
                       <div className="flex items-center gap-2"><GitBranch size={14} className="text-slate-400 group-hover:text-slate-600" /> Add subtask</div>
                       <div className="flex gap-1"><span className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-600 text-[10px] text-slate-400">Tab</span><span className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-600 text-[10px] text-slate-400">S</span></div>
                     </button>
                     <button type="button" onClick={() => { setConfirmDelete(false); setMenuDialog('deps'); }} className="w-full text-left px-3 py-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/50 rounded-md flex items-center justify-between group">
                       <div className="flex items-center gap-2"><GitMerge size={14} className="text-slate-400 group-hover:text-slate-600" /> Add dependencies</div>
                     </button>
                     <button type="button" onClick={() => { setConfirmDelete(false); setMenuDialog('tags'); }} className="w-full text-left px-3 py-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/50 rounded-md flex items-center justify-between group">
                       <div className="flex items-center gap-2"><Tag size={14} className="text-slate-400 group-hover:text-slate-600" /> Add tags</div>
                       <div className="flex gap-1"><span className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-600 text-[10px] text-slate-400">Tab</span><span className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-600 text-[10px] text-slate-400">T</span></div>
                     </button>
                     <button type="button" onClick={() => { setConfirmDelete(false); fileInputRef.current?.click(); }} className="w-full text-left px-3 py-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/50 rounded-md flex items-center justify-between group">
                       <div className="flex items-center gap-2"><Paperclip size={14} className="text-slate-400 group-hover:text-slate-600" /> Attach files</div>
                       <ArrowRight size={14} className="text-slate-400" />
                     </button>
                     <button type="button" onClick={() => handleDuplicateTask(true)} className="w-full text-left px-3 py-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/50 rounded-md flex items-center justify-between group">
                       <div className="flex items-center gap-2"><CheckCircle2 size={14} className="text-slate-400 group-hover:text-slate-600" /> Create follow-up task</div>
                       <div className="flex gap-1"><span className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-600 text-[10px] text-slate-400">⇧</span><span className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-600 text-[10px] text-slate-400">Tab</span><span className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-600 text-[10px] text-slate-400">F</span></div>
                     </button>
                     <button type="button" onClick={() => { setConfirmDelete(false); setMenuDialog('merge'); }} className="w-full text-left px-3 py-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/50 rounded-md flex items-center justify-between group">
                       <div className="flex items-center gap-2"><ArrowUpCircle size={14} className="text-slate-400 group-hover:text-slate-600" /> Merge duplicate tasks</div>
                       <div className="flex gap-1"><span className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-600 text-[10px] text-slate-400">⇧</span><span className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-600 text-[10px] text-slate-400">Tab</span><span className="px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-600 text-[10px] text-slate-400">D</span></div>
                     </button>
                  </div>
                  
                  <div className="px-1 py-1 border-b border-slate-100 dark:border-slate-700">
                     <button type="button" onClick={() => { setConfirmDelete(false); handleAIAction('summarize'); }} className="w-full text-left px-3 py-1.5 text-slate-700 dark:text-slate-200 hover:bg-[#F4F1FE] dark:hover:bg-indigo-900/20 rounded-md flex items-center gap-2 group transition-colors">
                       <Sparkles size={14} className="text-[#7C6AF2] group-hover:text-[#7C6AF2]" /> Summarize task
                     </button>
                     <button type="button" onClick={() => { setConfirmDelete(false); handleAIAction('subtasks'); }} className="w-full text-left px-3 py-1.5 text-slate-700 dark:text-slate-200 hover:bg-[#F4F1FE] dark:hover:bg-indigo-900/20 rounded-md flex items-center gap-2 group transition-colors">
                       <Sparkles size={14} className="text-[#7C6AF2] group-hover:text-[#7C6AF2]" /> Draft subtasks
                     </button>
                     <button type="button" onClick={() => { setConfirmDelete(false); handleAIAction('edits'); }} className="w-full text-left px-3 py-1.5 text-slate-700 dark:text-slate-200 hover:bg-[#F4F1FE] dark:hover:bg-indigo-900/20 rounded-md flex items-center gap-2 group transition-colors">
                       <Sparkles size={14} className="text-[#7C6AF2] group-hover:text-[#7C6AF2]" /> Recommend edits
                     </button>
                     <button type="button" onClick={() => { setConfirmDelete(false); handleAIAction('generate_image'); }} className="w-full text-left px-3 py-1.5 text-slate-700 dark:text-slate-200 hover:bg-[#F4F1FE] dark:hover:bg-indigo-900/20 rounded-md flex items-center gap-2 group transition-colors">
                       <MonitorPlay size={14} className="text-[#7C6AF2] group-hover:text-[#7C6AF2]" /> Generate image
                     </button>
                  </div>

                  <div className="px-1 py-1 border-b border-slate-100 dark:border-slate-700">
                     <div className="relative">
                       <button type="button" onClick={() => setMoreMenuState(moreMenuState === 'convert' ? 'main' : 'convert')} className={`w-full text-left px-3 py-1.5 rounded-md flex items-center justify-between group transition-colors ${moreMenuState === 'convert' ? 'bg-slate-100 dark:bg-slate-700/50 text-slate-900 dark:text-slate-100' : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/50'}`}>
                         <div className="flex items-center gap-2"><CornerUpRight size={14} className="text-slate-400 group-hover:text-slate-600" /> Convert to</div>
                         <ArrowRight size={14} className="text-slate-400" />
                       </button>
                       {moreMenuState === 'convert' && (
                         <div className="mt-1 sm:mt-0 sm:absolute sm:top-0 sm:right-[calc(100%+0.25rem)] w-full sm:w-56 bg-slate-50 dark:bg-slate-900 sm:bg-white sm:dark:bg-slate-800 sm:shadow-2xl rounded-xl border border-slate-200 dark:border-slate-700 py-2 z-50 animate-in fade-in">
                           <div className="px-3 py-1.5 text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Convert task to...</div>
                           <div className="px-1">
                             <button type="button" onClick={() => { handleUpdateTask({ content_type: 'Task' }); setConfirmDelete(false); showToast.success('Converted to Task'); }} className="w-full text-left px-3 py-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/50 rounded-md flex items-center gap-2"><CheckSquare size={14}/> Task</button>
                             <button type="button" onClick={() => { handleUpdateTask({ content_type: 'Campaign' }); setConfirmDelete(false); showToast.success('Converted to Campaign'); }} className="w-full text-left px-3 py-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/50 rounded-md flex items-center gap-2"><Megaphone size={14}/> Campaign</button>
                             <button type="button" onClick={() => { handleUpdateTask({ content_type: 'Media Program' }); setConfirmDelete(false); showToast.success('Converted to Media Program'); }} className="w-full text-left px-3 py-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/50 rounded-md flex items-center gap-2"><MonitorPlay size={14}/> Media Program</button>
                             <button type="button" onClick={() => { handleUpdateTask({ content_type: 'Creative Request' }); setConfirmDelete(false); showToast.success('Converted to Creative Request'); }} className="w-full text-left px-3 py-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/50 rounded-md flex items-center gap-2"><PenTool size={14}/> Creative Request</button>
                             <button type="button" onClick={() => { handleUpdateTask({ content_type: 'Content Template' }); setConfirmDelete(false); showToast.success('Converted to Content Template'); }} className="w-full text-left px-3 py-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/50 rounded-md flex items-center gap-2"><Layout size={14}/> Content Template</button>
                           </div>
                         </div>
                       )}
                     </div>
                     <button type="button" onClick={() => handleDuplicateTask(false)} className="w-full text-left px-3 py-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/50 rounded-md flex items-center gap-2 group">
                       <Copy size={14} className="text-slate-400 group-hover:text-slate-600" /> Duplicate task
                     </button>
                     <button type="button" onClick={handlePrintTask} className="w-full text-left px-3 py-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/50 rounded-md flex items-center gap-2 group">
                       <Printer size={14} className="text-slate-400 group-hover:text-slate-600" /> Print
                     </button>
                  </div>

                  <div className="px-1 pt-1">
                     <button type="button" onClick={handleDeleteTask} className="w-full text-left px-3 py-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/20 rounded-md flex items-center justify-between group">
                       <span className="font-medium">Delete task</span>
                       <div className="flex gap-1"><span className="px-1.5 py-0.5 rounded border border-rose-200 dark:border-rose-800 text-[10px] text-rose-400">Tab</span><span className="px-1.5 py-0.5 rounded border border-rose-200 dark:border-rose-800 text-[10px] text-rose-400">Del</span></div>
                     </button>
                  </div>

                </div>
              )}
            </div>
            <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-1"></div>
            <button type="button" 
              onClick={() => setSelectedTask(null)}
              className="p-2 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <ArrowRight size={18} className="hidden md:block"/>
              <ChevronDown size={18} className="md:hidden"/>
            </button>
          </div>
        </div>

        <div ref={activityScrollRef} className="flex-1 min-h-0 overflow-y-auto custom-scrollbar">
          <div className="p-4 sm:p-6 md:px-10 md:py-8">
            
            {/* Breadcrumbs */}
            {task && (
              <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-slate-500 font-medium">
                <span className="truncate max-w-[150px] sm:max-w-[200px]" title={campaignName || 'Campaign'}>{campaignName || 'Campaign'}</span>
                
                {lineage.map((parentTask, idx) => (
                  <React.Fragment key={parentTask.id}>
                    <span className="text-slate-300">/</span>
                    <button type="button" 
                      onClick={() => setSelectedTask(parentTask.id)}
                      className="hover:text-[#7C6AF2] dark:hover:text-[#7C6AF2] hover:underline truncate max-w-[150px] sm:max-w-[200px] text-left"
                      title={parentTask.title}
                    >
                      {parentTask.title}
                    </button>
                  </React.Fragment>
                ))}
              </div>
            )}

            {/* Title */}
            {task && (
            <div className="mb-6">
              <textarea 
                value={localTitle}
                onChange={(e) => setLocalTitle(e.target.value)}
                onBlur={() => {
                  if (localTitle.trim() !== task.title) handleUpdateTask({ title: localTitle.trim() })
                }}
                className={`w-full text-2xl sm:text-3xl font-bold bg-transparent border-none outline-none resize-none overflow-hidden placeholder-slate-300 dark:text-white leading-tight focus:ring-0 p-0 ${task.status === 'Published' ? 'text-slate-400 line-through' : 'text-slate-900'}`}
                rows={Math.max(1, Math.ceil(localTitle.length / 50))}
                placeholder="Task title..."
              />
            </div>
            )}

            {/* Metadata Fields */}
            {task && (
            <div className="flex flex-col mb-8 border-t border-b border-slate-100 dark:border-slate-800 py-2">
              <FieldRow label="Assignee">
                <div className="flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 p-1 -ml-1 rounded cursor-pointer group w-fit relative">
                  <div className="w-6 h-6 rounded-full border border-dashed border-slate-300 dark:border-slate-600 flex items-center justify-center text-slate-400 overflow-hidden bg-slate-50 dark:bg-slate-800">
                    {(() => {
                       const assignee = users.find(u => u.id === task.assignee_id);
                       if (assignee?.avatar_url) return <img src={assignee.avatar_url} className="w-full h-full object-cover"/>;
                       if (assignee) return <span className="text-[9px] font-bold text-slate-600 dark:text-slate-200">{assignee.full_name?.substring(0,2)?.toUpperCase()}</span>;
                       return <User size={12} />;
                    })()}
                  </div>
                  <CustomSelect
                    value={task.assignee_id || ''}
                    onChange={(e) => handleUpdateTask({ assignee_id: e.target.value })}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                  >
                    <option value="">Unassigned</option>
                    {users.map(u => (
                      <option key={u.id} value={u.id}>{u.full_name || u.email}</option>
                    ))}
                  </CustomSelect>
                </div>
              </FieldRow>
              
              <FieldRow label="Due Date">
                <CustomDatePickerPopover 
                   value={task.due_date || null}
                   onChange={(val) => handleUpdateTask(val ? { due_date: val } : { due_date: null, due_time: null })}
                   time={formatDueTime(task.due_time) || null}
                   onTimeChange={(t) => {
                     if (t && !task.due_date) {
                       handleUpdateTask({ due_date: format(new Date(), 'yyyy-MM-dd'), due_time: t });
                     } else {
                       handleUpdateTask({ due_time: t });
                     }
                   }}
                   recurrence={task.recurrence || null}
                   onRecurrenceChange={(rule) => {
                     handleUpdateTask({ recurrence: rule });
                     showToast.success(rule ? `Task berulang: ${recurrenceLabel(rule).toLowerCase()}. Task berikutnya dibuat saat ini selesai (Published).` : 'Pengulangan dimatikan');
                   }}
                >
                  <div className="flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 p-1 -ml-1 rounded cursor-pointer group w-fit relative">
                    <Calendar size={14} className="text-slate-400" />
                    <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                      {task.due_date ? format(parseISO(task.due_date), 'MMM d, yyyy') : 'No due date'}
                      {task.due_date && formatDueTime(task.due_time) ? ` · ${formatDueTime(task.due_time)}` : ''}
                    </span>
                    {isRecurrence(task.recurrence) && (
                      <span className="text-[11px] font-semibold text-[#7C6AF2] bg-[#F4F1FE] dark:bg-indigo-950/40 px-1.5 py-0.5 rounded-full">
                        {recurrenceLabel(task.recurrence)}
                      </span>
                    )}
                    {task.due_date && (
                      <button type="button" 
                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleUpdateTask({ due_date: null, due_time: null }); }}
                        className="text-slate-300 hover:text-slate-500 ml-1 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity z-10 relative"
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                </CustomDatePickerPopover>
              </FieldRow>

              <FieldRow label="Project">
                <div className="flex items-center gap-2">
                  <span className="flex items-center gap-1.5 px-2.5 py-1 bg-[#F4F5F7] dark:bg-slate-800 rounded-md text-[12.5px] font-medium text-[#14151A] dark:text-slate-300">
                    <span className="w-2 h-2 rounded-full bg-[#7C6AF2]"></span>
                    {campaignName || 'Loading...'}
                  </span>
                </div>
              </FieldRow>

              <FieldRow label="Tags">
                <div className="flex flex-wrap items-center gap-1.5">
                  {parseTags(task.hashtags).map((t) => (
                    <span key={t} className="px-2 py-0.5 rounded-full bg-[#F4F1FE] dark:bg-indigo-950/40 text-[#7C6AF2] text-xs font-semibold">#{t}</span>
                  ))}
                  <button type="button" onClick={() => setMenuDialog('tags')} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-dashed border-slate-300 dark:border-slate-600 text-xs text-slate-500 hover:text-[#7C6AF2] hover:border-[#7C6AF2]">
                    <Plus size={11} /> {parseTags(task.hashtags).length === 0 ? 'Tambah tag' : 'Ubah'}
                  </button>
                </div>
              </FieldRow>

              <FieldRow label="Dependencies">
                <button type="button" onClick={() => setMenuDialog('deps')} className="inline-flex items-center gap-1.5 text-sm text-slate-700 dark:text-slate-300 hover:text-[#7C6AF2]">
                  <GitMerge size={14} className="text-slate-400" />
                  {(dependencies.blockedBy?.length || 0) + (dependencies.blocking?.length || 0) === 0
                    ? 'Tambah dependency'
                    : `Menunggu ${dependencies.blockedBy?.length || 0} · Memblokir ${dependencies.blocking?.length || 0}`}
                </button>
              </FieldRow>

              <FieldRow label="Status">
                <div className="flex items-center gap-2 hover:bg-[#F8F9FB] dark:hover:bg-slate-800 p-1 -ml-1 rounded cursor-pointer w-fit">
                  {campaignSections.length > 0 ? (
                    <>
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0 ml-1"
                        style={{ backgroundColor: resolveSectionColor(currentSection) }}
                      />
                      <CustomSelect
                        value={task.section_id || ''}
                        onChange={(e) => {
                          const nextSec = campaignSections.find((s) => s.id === e.target.value);
                          if (!nextSec) return;
                          handleUpdateTask({
                            section_id: nextSec.id,
                            status: getTaskStatusForSection(nextSec),
                          });
                        }}
                        className="text-[13px] font-medium bg-transparent text-[#14151A] dark:text-slate-300 border-none outline-none cursor-pointer pr-4"
                      >
                        {!task.section_id && <option value="">Select status...</option>}
                        {campaignSections.map((sec) => (
                          <option key={sec.id} value={sec.id}>
                            {sec.name}
                          </option>
                        ))}
                      </CustomSelect>
                    </>
                  ) : (
                    <CustomSelect
                      value={task.status || 'Idea'}
                      onChange={(e) => handleUpdateTask({ status: e.target.value as any })}
                      className="text-[13px] font-medium bg-transparent text-[#14151A] dark:text-slate-300 border-none outline-none cursor-pointer pr-4"
                    >
                      <option value="Idea">Idea</option>
                      <option value="Draft">Draft</option>
                      <option value="In Design">In Design</option>
                      <option value="In Review">In Review</option>
                      <option value="Approved">Approved</option>
                      <option value="Scheduled">Scheduled</option>
                      <option value="Published">Complete</option>
                    </CustomSelect>
                  )}
                </div>
              </FieldRow>

              <FieldRow label="Priority">
                <CustomSelect
                  value={task.priority}
                  onChange={(e) => handleUpdateTask({ priority: e.target.value as any })}
                  className={`text-[11px] font-semibold px-2.5 py-1 rounded-md w-fit cursor-pointer outline-none ${
                    task.priority === 'High' || task.priority === 'Urgent' ? 'bg-[#FEE2E2] text-[#B91C1C]' : 
                    task.priority === 'Medium' ? 'bg-[#FFEDD5] text-[#C2410C]' : 
                    'bg-[#DCFCE7] text-[#15803D]'
                  }`}
                >
                  <option value="Low">Low</option>
                  <option value="Medium">Normal</option>
                  <option value="High">High</option>
                  <option value="Urgent">Urgent</option>
                </CustomSelect>
              </FieldRow>
            </div>
            )}

            {/* Description */}
            {task && (
            <div className="mb-10 w-full" style={{ maxWidth: '100%' }}>
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-semibold text-sm text-[#14151A] dark:text-slate-100">Description</h3>
                <div ref={aiAssistRef} className="flex items-center gap-2 relative">
                   <button type="button" 
                     onClick={() => { setIsAIPromptOpen(!isAIPromptOpen); setAiPromptText(''); }}
                     className="text-xs text-[#7C6AF2] hover:opacity-90 font-semibold flex items-center gap-1 transition-colors bg-[#F4F1FE] dark:bg-[#7C6AF2]/10 px-2.5 py-1 rounded-md"
                   >
                     <Sparkles size={12} /> AI Assist
                   </button>
                   {isAIPromptOpen && (
                     <div className="absolute right-0 top-full mt-2 w-72 bg-white dark:bg-slate-800 rounded-lg shadow-xl border border-slate-200 dark:border-slate-700 p-2 z-50 animate-in fade-in slide-in-from-top-2">
                        {isAILoading ? (
                         <div className="flex flex-col items-center justify-center p-4">
                             <span className="w-5 h-5 border-2 border-[#7C6AF2] border-t-transparent rounded-full animate-spin mb-2"></span>
                             <span className="text-xs text-[#666D7C]">AI is thinking...</span>
                           </div>
                        ) : (
                          <>
                            <div className="flex flex-col gap-1 mb-2">
                               <button type="button" onClick={() => handleAIAction('summarize')} className="text-left px-2 py-1.5 text-xs text-[#14151A] dark:text-slate-200 hover:bg-[#F4F5F7] dark:hover:bg-slate-700 rounded-md flex items-center gap-2 transition-colors">
                                 <FileText size={14} className="text-[#7C6AF2]" /> Summarize task
                               </button>
                               <button type="button" onClick={() => handleAIAction('subtasks')} className="text-left px-2 py-1.5 text-xs text-[#14151A] dark:text-slate-200 hover:bg-[#F4F5F7] dark:hover:bg-slate-700 rounded-md flex items-center gap-2 transition-colors">
                                 <CheckSquare size={14} className="text-[#7C6AF2]" /> Draft subtasks
                               </button>
                               <button type="button" onClick={() => handleAIAction('edits')} className="text-left px-2 py-1.5 text-xs text-[#14151A] dark:text-slate-200 hover:bg-[#F4F5F7] dark:hover:bg-slate-700 rounded-md flex items-center gap-2 transition-colors">
                                 <Sparkles size={14} className="text-[#7C6AF2]" /> Recommend edits
                               </button>
                               <button type="button" onClick={() => handleAIAction('generate_image')} className="text-left px-2 py-1.5 text-xs text-[#14151A] dark:text-slate-200 hover:bg-[#F4F5F7] dark:hover:bg-slate-700 rounded-md flex items-center gap-2 transition-colors">
                                 <MonitorPlay size={14} className="text-[#7C6AF2]" /> Generate image
                               </button>
                            </div>
                            <div className="border-t border-slate-200 dark:border-slate-700 pt-2">
                               <textarea
                                 value={aiPromptText}
                                 onChange={(e) => setAiPromptText(e.target.value)}
                                 placeholder="Or type custom instructions..."
                                 className="w-full text-xs p-2 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 outline-none focus:border-[#7C6AF2] resize-none h-16 mb-2 dark:text-slate-200"
                               />
                               <div className="flex justify-end gap-2">
                                  <button type="button" onClick={() => setIsAIPromptOpen(false)} className="text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-300">Cancel</button>
                                  <button type="button" 
                                    onClick={() => handleAIAction('custom')}
                                    disabled={!aiPromptText.trim()}
                                    className="text-xs bg-[#18181B] hover:bg-[#27272A] text-white px-3 py-1.5 rounded-md flex items-center gap-1 disabled:opacity-50"
                                  >
                                    Generate
                                  </button>
                               </div>
                            </div>
                          </>
                        )}
                     </div>
                   )}
                   {!isEditingDescription && (
                     <button type="button" 
                       onClick={() => setIsEditingDescription(true)}
                       className="text-xs text-slate-500 hover:text-[#7C6AF2] font-medium px-2 py-1"
                     >
                       Edit
                     </button>
                   )}
                </div>
              </div>

              {isEditingDescription ? (
                <div className="animate-in fade-in duration-200" ref={descriptionContainerRef}>
                  <div className="bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700 relative">
                    <ReactQuill 
                      theme="snow"
                      defaultValue={localDescription}
                      onChange={(val) => { descriptionRef.current = val; }}
                      modules={{
                        toolbar: {
                          container: [
                            [{ 'header': [1, 2, 3, false] }],
                            ['bold', 'italic', 'underline', 'strike'],
                            [{ 'list': 'ordered'}, { 'list': 'bullet' }],
                            ['link', 'image', 'divider', 'clean']
                          ],
                          handlers: {
                            image: function() {
                              // @ts-ignore
                              const quill = this.quill;
                              const input = document.createElement('input');
                              input.setAttribute('type', 'file');
                              input.setAttribute('accept', 'image/*');
                              input.click();
                              input.onchange = async () => {
                                const imgFile = input.files?.[0];
                                if (!imgFile) return;
                                const range = quill.getSelection(true) || { index: quill.getLength() };
                                if (task?.workspace_id && storageService.isCpanelStorageConfigured()) {
                                  try {
                                    const url = await storageService.uploadWorkspaceAsset(imgFile, task.workspace_id, `tasks/${task.id}/desc`);
                                    quill.insertEmbed(range.index, 'image', url, Quill.sources.USER);
                                    return;
                                  } catch {
                                    showToast.error('Gagal mengunggah gambar ke server storage.');
                                    return;
                                  }
                                }
                                const reader = new FileReader();
                                reader.onload = () => {
                                  if (typeof reader.result === 'string') {
                                    quill.insertEmbed(range.index, 'image', reader.result, Quill.sources.USER);
                                  }
                                };
                                reader.readAsDataURL(imgFile);
                              };
                            },
                            divider: function() {
                              // @ts-ignore
                              const quill = this.quill;
                              const range = quill.getSelection(true);
                              quill.insertText(range.index, '\n', Quill.sources.USER);
                              quill.insertEmbed(range.index + 1, 'divider', true, Quill.sources.USER);
                              quill.setSelection(range.index + 2, Quill.sources.SILENT);
                            }
                          }
                        }
                      }}
                      className="text-slate-800 dark:text-slate-200 quill-bottom-toolbar"
                    />
                  </div>
                  <div className="flex items-center justify-end gap-2 mt-3">
                    <button type="button" 
                      onClick={() => {
                        let desc = task.description || '';
                        if (desc && !desc.trim().startsWith('<')) {
                          try { desc = marked.parse(desc) as string; } catch (e) {}
                        }
                        setLocalDescription(desc);
                        setIsEditingDescription(false);
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 transition-colors"
                    >
                      Cancel
                    </button>
                    <button type="button" 
                      onClick={() => {
                        handleUpdateTask({ description: descriptionRef.current.trim() });
                        setLocalDescription(descriptionRef.current.trim());
                        setIsEditingDescription(false);
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-[#18181B] hover:bg-[#27272A] rounded-lg shadow-sm transition-colors"
                    >
                      Save
                    </button>
                  </div>
                </div>
              ) : (
                <div 
                  onClick={() => setIsEditingDescription(true)}
                  className="w-full p-4 rounded-xl border border-transparent hover:border-slate-200 dark:hover:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-text transition-colors group relative"
                >
                  {localDescription ? (
                    <div className="react-quill-read-only">
                      <ReactQuill 
                        theme="bubble"
                        value={localDescription}
                        readOnly={true}
                        className="text-slate-800 dark:text-slate-200"
                      />
                    </div>
                  ) : (
                    <span className="text-slate-400 text-sm">Add a more detailed description...</span>
                  )}
                </div>
              )}
            </div>
            )}
            
            {/* Subtasks Section */}
            {task && (
            <div className="mb-10 border-t border-slate-100 dark:border-slate-800 pt-6">
              <div className="flex items-center gap-2 mb-4 group cursor-pointer w-fit">
                <h3 className="font-semibold text-sm text-slate-900 dark:text-slate-100">Subtasks</h3>
                <button type="button" onClick={() => {}} className="text-slate-400 hover:text-slate-600"><Plus size={14} /></button>
              </div>

              <div className="space-y-1 mb-2">
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={handleDragEnd}
                >
                  <SortableContext
                    items={subtasks.map(s => s.id)}
                    strategy={verticalListSortingStrategy}
                  >
                    {subtasks.map(subtask => (
                      <SortableSubtaskItem
                        key={subtask.id}
                        subtask={subtask}
                        users={users}
                        onToggle={handleToggleSubtask}
                        editingTitleId={editingTitleId}
                        setEditingTitleId={setEditingTitleId}
                        editingTitleText={editingTitleText}
                        setEditingTitleText={setEditingTitleText}
                        onUpdate={handleUpdateSubtask}
                        onDelete={handleDeleteSubtask}
                        onSelect={setSelectedTask}
                        subtaskToDelete={subtaskToDelete}
                      />
                    ))}
                  </SortableContext>
                </DndContext>
              </div>

              <form onSubmit={handleCreateSubtask} className="flex gap-2 p-1 border-b border-transparent focus-within:border-slate-200 transition-colors mt-2">
                <input
                  id="new-subtask-input"
                  type="text"
                  value={newSubtaskTitle}
                  onChange={(e) => setNewSubtaskTitle(e.target.value)}
                  placeholder="Type to add subtask..."
                  className="flex-1 px-1 py-1.5 text-[13px] sm:text-sm bg-transparent border-none outline-none focus:ring-0 dark:text-white placeholder-slate-400"
                />
              </form>
            </div>
            )}
            
            {/* Media Links Section */}
            {task && (
              <div className="mb-6 border-t border-slate-100 dark:border-slate-800 pt-6">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold text-sm text-slate-900 dark:text-slate-100">Media Links</h3>
                  </div>
                </div>

                {mediaLinks.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
                    {mediaLinks.map(link => (
                      <div key={link.id} className="group relative bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden hover:shadow-md transition-all">
                        <div 
                          className="flex items-center p-3 pr-11 cursor-pointer"
                          onClick={() => setSelectedMediaLink(link)}
                        >
                          <div className="w-12 h-12 bg-slate-100 dark:bg-slate-900 rounded-lg flex items-center justify-center shrink-0 mr-3 text-[#7C6AF2]">
                            {link.platform === 'youtube' ? <Youtube size={20} /> :
                             link.platform === 'instagram' ? <Instagram size={20} /> :
                             link.platform === 'x_twitter' ? <Twitter size={20} /> :
                             link.platform === 'facebook' ? <Facebook size={20} /> :
                             link.platform === 'google_drive' ? (
                               link.title?.includes('Folder') ? <Folder size={20} /> :
                               (link.title?.includes('Document') || link.title?.includes('Spreadsheet') || link.title?.includes('Presentation') || link.title?.includes('File')) ? <FileText size={20} /> :
                               <Globe size={20} />
                             ) :
                             link.platform === 'generic' ? <Globe size={20} /> :
                             <Film size={20} />}
                          </div>
                          <div className="flex-1 min-w-0">
                            {editingMediaLinkId === link.id ? (
                              <input 
                                type="text"
                                autoFocus
                                value={editingMediaLinkTitle}
                                onChange={e => setEditingMediaLinkTitle(e.target.value)}
                                onBlur={() => handleSaveMediaLinkTitle(link)}
                                onKeyDown={e => {
                                  if (e.key === 'Enter') handleSaveMediaLinkTitle(link);
                                  if (e.key === 'Escape') setEditingMediaLinkId(null);
                                }}
                                className="w-full font-semibold text-sm text-slate-900 dark:text-white bg-transparent border-b border-[#7C6AF2] outline-none pb-0.5"
                                onClick={e => e.stopPropagation()}
                              />
                            ) : (
                              <div 
                                className="flex items-center gap-2 group/title" 
                                onClick={(e) => { 
                                  e.stopPropagation(); 
                                  setEditingMediaLinkId(link.id); 
                                  setEditingMediaLinkTitle(link.title || ''); 
                                }}
                              >
                                <h4 className="font-semibold text-sm text-slate-900 dark:text-white truncate">{link.title || link.url}</h4>
                                <PenTool size={12} className="text-slate-400 opacity-0 group-hover/title:opacity-100 transition-opacity cursor-pointer hover:text-[#7C6AF2] shrink-0" />
                              </div>
                            )}
                            <div className="flex items-center gap-3 mt-0.5">
                              <p className="text-xs text-slate-500 capitalize flex items-center gap-1">
                                {link.platform.replace('_', ' ')} <ArrowRight size={10} />
                              </p>
                            </div>
                          </div>
                        </div>
                        <button type="button" 
                          onClick={(e) => { e.stopPropagation(); handleDeleteMediaLink(link.id); }}
                          className="absolute top-2 right-2 p-1.5 bg-white dark:bg-slate-800 shadow-sm border border-slate-200 dark:border-slate-700 rounded-md text-slate-400 hover:text-rose-500 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <form onSubmit={handleAddMediaLink} className="flex gap-2">
                  <div className="relative flex-1 min-w-0">
                    <LinkIcon className="absolute left-3 top-2.5 text-slate-400" size={16} />
                    <input 
                      type="text" 
                      placeholder="Paste Google Drive, YouTube, Canva, or generic URL..." 
                      value={newMediaUrl}
                      onChange={(e) => setNewMediaUrl(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm outline-none focus:ring-2 focus:ring-[#7C6AF2] font-medium text-slate-900 dark:text-white"
                    />
                  </div>
                  <button 
                    type="submit" 
                    disabled={isAddingMediaLink || !newMediaUrl.trim()}
                    className="px-4 py-2 bg-[#18181B] hover:bg-[#27272A] text-white rounded-xl text-sm font-bold transition-all shadow-sm hover:shadow disabled:opacity-50 disabled:bg-slate-200 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 disabled:text-slate-400 disabled:shadow-none shrink-0 min-w-[64px] flex items-center justify-center"
                  >
                    {isAddingMediaLink ? <Loader2 size={16} className="animate-spin text-white" /> : 'Add'}
                  </button>
                </form>
              </div>
            )}
            
            {/* Attachments Section */}
            {task && (
            <div className="mb-6 border-t border-slate-100 dark:border-slate-800 pt-6">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2 group cursor-pointer w-fit" onClick={handleAttachment}>
                  <h3 className="font-semibold text-sm text-slate-900 dark:text-slate-100">Attachments</h3>
                  <button type="button" className="text-slate-400 hover:text-slate-600"><Plus size={14} /></button>
                </div>
              </div>
              <input type="file" multiple ref={fileInputRef} className="hidden" onChange={handleFileUpload} />

              {/* Upload Progress Bar */}
              {uploadProgress && (
                <div className="mb-4 p-3 bg-[#F4F1FE]/90 dark:bg-indigo-950/40 border border-[#E5DEFC] dark:border-indigo-800/60 rounded-xl flex flex-col gap-1.5 animate-in fade-in duration-200">
                  <div className="flex items-center justify-between text-xs font-bold text-[#14151A] dark:text-indigo-200">
                    <span className="truncate max-w-[240px]">Mengunggah: {uploadProgress.fileName}</span>
                    <span className="font-mono text-[#7C6AF2] dark:text-[#7C6AF2]">{uploadProgress.percent}%</span>
                  </div>
                  <div className="w-full h-2 bg-[#E5DEFC] dark:bg-indigo-900/60 rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-[#7C6AF2] dark:bg-[#7C6AF2] rounded-full transition-all duration-150 ease-out" 
                      style={{ width: `${uploadProgress.percent}%` }}
                    />
                  </div>
                </div>
              )}
              
              {mediaAssets.length > 0 && (
                  <div className="flex gap-4 overflow-x-auto pb-2 scrollbar-hide">
                    {mediaAssets.map(asset => (
                      <TaskAttachmentItemCard
                        key={asset.id}
                        asset={asset}
                        onClick={() => { setPreviewFile(asset); setIsPreviewOpen(true); }}
                        onDelete={(e) => { e.preventDefault(); e.stopPropagation(); handleDeleteMediaAsset(asset); }}
                      />
                    ))}
                 </div>
              )}
            </div>
            )}
          </div>

          {/* Activity / Comments Block */}
          <div className="bg-slate-50 dark:bg-slate-800/30 border-t border-slate-200 dark:border-slate-800 mt-auto">
            <div className="px-6 md:px-10 py-4 flex items-center gap-5 text-sm font-semibold border-b border-slate-100 dark:border-slate-800">
               <button type="button"
                 onClick={() => setActivityFilter('Comments')}
                 className={`cursor-pointer pb-4 -mb-4 transition-colors inline-flex items-center gap-1.5 ${activityFilter === 'Comments' ? 'text-slate-900 dark:text-white border-b-2 border-[#7C6AF2]' : 'text-slate-500 hover:text-slate-700'}`}
               >
                 <span>Comments</span>
                 {comments.length > 0 && (
                   <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded-full bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300 tabular-nums leading-none">
                     {comments.filter(c => !c.parent_comment_id).length}
                   </span>
                 )}
               </button>
               <button type="button"
                 onClick={() => setActivityFilter('All')}
                 className={`cursor-pointer pb-4 -mb-4 transition-colors inline-flex items-center gap-1.5 ${activityFilter === 'All' ? 'text-slate-900 dark:text-white border-b-2 border-[#7C6AF2]' : 'text-slate-500 hover:text-slate-700'}`}
               >
                 <span>All activity</span>
                 {activityTotalCount > 0 && (
                   <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded-full bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300 tabular-nums leading-none">
                     {activityTotalCount}
                   </span>
                 )}
               </button>
            </div>
            
            <div className="px-6 md:px-10 py-6 space-y-5">
               {/* Comments First */}
               {(activityFilter === 'Comments' || activityPage === 1) && (
                 comments.filter(c => !c.parent_comment_id).length > 0 ? (
                   <div className="space-y-4">
                     {activityFilter === 'All' && (
                       <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                         Comments ({comments.filter(c => !c.parent_comment_id).length})
                       </div>
                     )}
                     {comments.filter(c => !c.parent_comment_id).map(comment => (
                       <div key={comment.id}>
                         <div className="flex gap-3 text-[13px] sm:text-sm">
                           <div className="w-9 h-9 rounded-full bg-fuchsia-200 flex items-center justify-center text-fuchsia-700 shrink-0 overflow-hidden text-xs font-bold">
                             {comment.profiles?.avatar_url ? <img src={comment.profiles.avatar_url} className="w-full h-full object-cover" /> : comment.profiles?.full_name?.substring(0,2)?.toUpperCase() || 'U'}
                           </div>
                           <div className="flex-1 min-w-0 pt-0.5">
                             <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mb-1">
                               <span className="font-semibold text-slate-900 dark:text-slate-100">{comment.profiles?.full_name}</span>
                               <span className="text-slate-400">· {format(new Date(comment.created_at), "MMM d, yyyy")}</span>
                               <button type="button" onClick={() => handleReply(comment.id, comment.profiles?.full_name || '')} className="text-xs text-slate-400 hover:text-[#7C6AF2] transition-colors sm:ml-2 font-medium">Reply</button>
                             </div>
                             <div className="text-slate-700 dark:text-slate-300 mb-2 leading-relaxed whitespace-pre-wrap break-words">{renderMessageContent(comment.content)}</div>
                           </div>
                         </div>
                         
                         {/* Replies */}
                         {comments.filter(reply => reply.parent_comment_id === comment.id).map(reply => (
                           <div key={reply.id} className="flex gap-3 text-[13px] sm:text-sm mt-3 ml-8 sm:ml-12">
                             <div className="w-7 h-7 rounded-full bg-[#ECE8FD] flex items-center justify-center text-[#7C6AF2] shrink-0 overflow-hidden text-[10px] font-bold">
                               {reply.profiles?.avatar_url ? <img src={reply.profiles.avatar_url} className="w-full h-full object-cover" /> : reply.profiles?.full_name?.substring(0,2)?.toUpperCase() || 'U'}
                             </div>
                             <div className="flex-1 min-w-0">
                               <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mb-1">
                                 <span className="font-semibold text-slate-900 dark:text-slate-100">{reply.profiles?.full_name}</span>
                                 <span className="text-slate-400">· {format(new Date(reply.created_at), "MMM d, yyyy")}</span>
                               </div>
                               <div className="text-slate-700 dark:text-slate-300 mb-1 whitespace-pre-wrap break-words">{renderMessageContent(reply.content)}</div>
                             </div>
                           </div>
                         ))}
                       </div>
                     ))}
                   </div>
                 ) : activityFilter === 'Comments' ? (
                   <div className="py-4 text-center text-[13px] text-slate-400 dark:text-slate-500">
                     No comments yet. Write a comment below to start the discussion.
                   </div>
                 ) : null
               )}

               {/* Activity Logs Section (Paginated) */}
               {activityFilter === 'All' && (
                 <div className={comments.filter(c => !c.parent_comment_id).length > 0 && activityPage === 1 ? 'pt-4 border-t border-slate-200/70 dark:border-slate-700/60 space-y-4' : 'space-y-4'}>
                   <div className="flex items-center justify-between gap-2">
                     <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                       Activity Log ({activityTotalCount})
                     </span>
                     {activityTotalCount > 0 && (
                       <span className="text-[11px] text-slate-400 tabular-nums">
                         Page {activityPage} of {Math.max(1, Math.ceil(activityTotalCount / ACTIVITY_PAGE_SIZE))}
                       </span>
                     )}
                   </div>

                   {isLoadingMoreActivity ? (
                     <div className="flex items-center justify-center gap-2 py-4 text-xs text-slate-400">
                       <Clock size={14} className="animate-spin" /> Loading activity…
                     </div>
                   ) : activityLogs.length === 0 ? (
                     <div className="py-4 text-center text-[13px] text-slate-400 dark:text-slate-500">
                       No activity recorded yet.
                     </div>
                   ) : (
                     <div className="space-y-4">
                       {activityLogs.map(log => (
                         <div key={log.id} className="flex gap-3 text-[13px] sm:text-sm">
                           <div className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-700 flex items-center justify-center text-slate-500 shrink-0 overflow-hidden text-xs font-bold">
                             {log.profiles?.avatar_url ? <img src={log.profiles.avatar_url} className="w-full h-full object-cover" /> : log.profiles?.full_name?.substring(0,2)?.toUpperCase()}
                           </div>
                           <div className="flex-1 min-w-0 pt-1 break-words">
                             <span className="font-semibold text-slate-900 dark:text-slate-100">{log.profiles?.full_name || 'Someone'}</span>
                             <span className="text-slate-600 dark:text-slate-400 ml-1">{log.action}</span>
                             <span className="text-slate-400 ml-2">· {format(new Date(log.created_at), "MMM d, yyyy")}</span>
                           </div>
                         </div>
                       ))}
                     </div>
                   )}

                   {/* Activity Pagination Controls */}
                   {activityTotalCount > ACTIVITY_PAGE_SIZE && (() => {
                     const totalPages = Math.max(1, Math.ceil(activityTotalCount / ACTIVITY_PAGE_SIZE));
                     const startIdx = (activityPage - 1) * ACTIVITY_PAGE_SIZE + 1;
                     const endIdx = Math.min(activityTotalCount, activityPage * ACTIVITY_PAGE_SIZE);
                     const pagesToShow = Array.from({ length: totalPages }, (_, idx) => idx + 1).filter(
                       p => p === 1 || p === totalPages || Math.abs(p - activityPage) <= 1
                     );
                     return (
                       <div className="pt-3 border-t border-slate-200/70 dark:border-slate-700/60 flex flex-wrap items-center justify-between gap-2">
                         <span className="text-[11.5px] text-slate-500 dark:text-slate-400 tabular-nums">
                           Showing {startIdx}–{endIdx} of {activityTotalCount}
                         </span>
                         <div className="flex items-center gap-1">
                           <button
                             type="button"
                             onClick={() => void goToActivityPage(activityPage - 1)}
                             disabled={activityPage <= 1 || isLoadingMoreActivity}
                             className="h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer"
                           >
                             <ChevronLeft size={13} /> Prev
                           </button>
                           {pagesToShow.map((p, idx) => {
                             const prevPageNum = pagesToShow[idx - 1];
                             const showEllipsis = prevPageNum && p - prevPageNum > 1;
                             return (
                               <React.Fragment key={p}>
                                 {showEllipsis && <span className="px-1 text-xs text-slate-400">…</span>}
                                 <button
                                   type="button"
                                   onClick={() => void goToActivityPage(p)}
                                   disabled={isLoadingMoreActivity}
                                   className={`h-7 min-w-7 px-2 rounded-md text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                                     p === activityPage
                                       ? 'bg-[#7C6AF2] text-white'
                                       : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                                   }`}
                                 >
                                   {p}
                                 </button>
                               </React.Fragment>
                             );
                           })}
                           <button
                             type="button"
                             onClick={() => void goToActivityPage(activityPage + 1)}
                             disabled={activityPage >= totalPages || isLoadingMoreActivity}
                             className="h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer"
                           >
                             Next <ChevronRight size={13} />
                           </button>
                         </div>
                       </div>
                     );
                   })()}
                 </div>
               )}
               
            </div>
          </div>
        </div>

        {/* Sticky Comment Input Footer */}
        <div className="px-4 sm:px-6 md:px-10 py-3.5 sm:py-4 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 shrink-0 z-20 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)] dark:shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.2)]">
           <div className="flex gap-3 items-start">
             <div className="w-9 h-9 rounded-full bg-slate-200 flex items-center justify-center shrink-0 overflow-hidden mt-0.5">
                {currentUser?.avatar_url ? <img src={currentUser.avatar_url} className="w-full h-full object-cover" /> : <User size={18} className="text-slate-400"/>}
             </div>
             <div className="flex-1 min-w-0 border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 focus-within:border-[#7C6AF2] focus-within:ring-1 focus-within:ring-[#7C6AF2] transition-all relative">
                 {replyContext && (
                    <div className="flex items-center justify-between px-4 pt-3 pb-1 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 rounded-t-xl">
                      <span className="text-xs text-slate-500">Replying to <span className="font-semibold text-slate-700 dark:text-slate-300">{replyContext.userName}</span></span>
                      <button type="button" onClick={() => setReplyContext(null)} className="text-slate-400 hover:text-slate-600"><X size={12}/></button>
                    </div>
                 )}
                 {pendingCommentFiles.length > 0 && (
                    <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50 flex flex-wrap gap-3">
                      {pendingCommentFiles.map((file, idx) => (
                        <FilePreview 
                          key={idx} 
                          file={file} 
                          onRemove={() => setPendingCommentFiles(prev => prev.filter((_, i) => i !== idx))} 
                        />
                      ))}
                    </div>
                 )}
                 <textarea 
                   ref={textareaRef}
                   value={commentText}
                   onChange={handleTextareaChange}
                   onKeyDown={(e) => {
                     if (e.key === 'Enter' && !e.shiftKey) {
                       e.preventDefault();
                       handlePostComment();
                     }
                   }}
                   onPaste={(e) => {
                     if (e.clipboardData.files && e.clipboardData.files.length > 0) {
                       e.preventDefault();
                       const files = Array.from(e.clipboardData.files);
                       setPendingCommentFiles(prev => [...prev, ...files]);
                     }
                   }}
                   placeholder={replyContext ? `Type your reply...` : "Add a comment..."}
                   className="w-full text-sm bg-transparent border-none outline-none resize-none p-4 min-h-[60px] dark:text-white placeholder-slate-400"
                   rows={2}
                 />
                 
                 {showMentionMenu && (
                   <div className="absolute bottom-full left-0 mb-1 w-64 bg-white dark:bg-slate-800 shadow-xl rounded-xl border border-slate-200 dark:border-slate-700 z-[60]">
                     <div className="max-h-48 overflow-y-auto">
                       {filteredUsers.length > 0 ? (
                         filteredUsers.map(u => (
                           <button type="button"
                             key={u.id}
                             onClick={() => selectMention(u.id, u.full_name || '')}
                             className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50 dark:hover:bg-slate-700 flex items-center gap-2"
                           >
                             <div className="w-6 h-6 rounded-full bg-slate-200 dark:bg-slate-700 flex items-center justify-center text-xs overflow-hidden">
                               {u.avatar_url ? <img src={u.avatar_url} className="w-full h-full object-cover"/> : u.full_name?.substring(0,2)?.toUpperCase()}
                             </div>
                             <span className="truncate dark:text-slate-200">{u.full_name}</span>
                           </button>
                         ))
                       ) : (
                         <div className="px-3 py-2 text-sm text-slate-500">No users found</div>
                       )}
                     </div>
                   </div>
                 )}

                 <div className="flex items-center justify-between px-3 py-2 bg-slate-50/50 dark:bg-slate-800/50 border-t border-slate-100 dark:border-slate-800 rounded-b-xl">
                    <div className="flex gap-1">
                       <button type="button" onClick={() => commentFileInputRef.current?.click()} className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-200/50 dark:hover:bg-slate-700 rounded transition-colors" title="Attach file"><Paperclip size={14}/></button>
                       <button type="button" onClick={handleMention} className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-200/50 dark:hover:bg-slate-700 rounded transition-colors text-[14px] font-bold" title="Mention">@</button>
                       <input type="file" multiple ref={commentFileInputRef} className="hidden" onChange={handleCommentFileUpload} />
                    </div>
                    <button type="button" onClick={handlePostComment} disabled={!commentText.trim() && pendingCommentFiles.length === 0} className="px-3 py-1 bg-[#7C6AF2] text-white rounded-lg text-xs font-semibold disabled:opacity-50 transition-colors">Comment</button>
                 </div>
              </div>
           </div>
        </div>
      </div>
      
      {menuDialog === 'tags' && task && (
        <TaskTagsDialog tags={parseTags(task.hashtags)} onSave={handleSaveTags} onClose={() => setMenuDialog(null)} />
      )}
      {menuDialog === 'merge' && task && (
        <MergeTaskDialog
          current={task}
          candidates={campaignTasks.filter((t) => t.id !== task.id)}
          onMerge={handleMergeInto}
          onClose={() => setMenuDialog(null)}
        />
      )}
      {menuDialog === 'deps' && task && (
        <TaskDependenciesDialog
          currentId={task.id}
          blockedBy={dependencies.blockedBy || []}
          blocking={dependencies.blocking || []}
          candidates={campaignTasks.filter((t) => t.id !== task.id)}
          onAdd={handleAddDependency}
          onRemove={handleRemoveDependency}
          onClose={() => setMenuDialog(null)}
        />
      )}

      <FilePreviewModal
        isOpen={isPreviewOpen}
        onClose={() => { setIsPreviewOpen(false); setPreviewFile(null); }}
        file={previewFile}
      />

      {/* Complete Confirmation Modal */}
      {showCompleteConfirmation && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 w-full max-w-md shadow-2xl border border-slate-200 dark:border-slate-800">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2">Incomplete Subtasks</h3>
            <p className="text-slate-600 dark:text-slate-400 text-sm mb-6">
              There are incomplete subtasks remaining. Are you sure you want to mark this task as complete?
            </p>
            <div className="flex justify-end gap-3">
              <button type="button"
                onClick={() => setShowCompleteConfirmation(false)}
                className="px-4 py-2 text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button type="button"
                onClick={() => {
                  setShowCompleteConfirmation(false);
                  handleUpdateTask({
                    status: 'Published',
                    approval_status: 'Published',
                    ...(finishedSection ? { section_id: finishedSection.id } : {}),
                  });
                }}
                className="px-4 py-2 text-sm font-semibold text-white bg-[#18181B] hover:bg-[#27272A] rounded-lg transition-colors"
              >
                Mark as Complete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mention User Popup Modal */}
      {mentionPopupUser && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-[110] flex items-center justify-center p-4" onClick={() => setMentionPopupUser(null)}>
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-8 w-full max-w-sm shadow-2xl border border-slate-200 dark:border-slate-800 relative transform transition-all" onClick={e => e.stopPropagation()}>
            <button type="button" 
              onClick={() => setMentionPopupUser(null)}
              className="absolute top-5 right-5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 bg-slate-100 dark:bg-slate-800 p-2 rounded-full transition-colors"
            >
              <X size={16} />
            </button>
            <div className="flex flex-col items-center text-center mt-2">
              <div className="w-24 h-24 rounded-full bg-[#ECE8FD] dark:bg-slate-800 overflow-hidden mb-5 shadow-lg border-4 border-white dark:border-slate-700 flex items-center justify-center text-3xl font-bold text-[#7C6AF2] dark:text-[#7C6AF2]">
                {mentionPopupUser.avatar_url ? (
                  <img src={mentionPopupUser.avatar_url} className="w-full h-full object-cover" />
                ) : (
                  mentionPopupUser.full_name?.substring(0,2)?.toUpperCase()
                )}
              </div>
              <h3 className="text-2xl font-bold text-slate-900 dark:text-white mb-1 tracking-tight">
                {mentionPopupUser.full_name}
              </h3>
              <p className="text-slate-500 dark:text-slate-400 text-sm mb-6 font-medium">
                {mentionPopupUser.email}
              </p>
              <div className="px-4 py-1.5 bg-[#F4F1FE] dark:bg-indigo-900/30 border border-[#EAE6FE] dark:border-indigo-800/50 text-[#7C6AF2] dark:text-indigo-300 rounded-full text-xs font-bold uppercase tracking-wider">
                {mentionPopupUser.role || 'Member'}
              </div>
            </div>
          </div>
        </div>
      )}
      
      {/* Media Review Modal */}
      {selectedMediaLink && (
        <MediaReviewModal 
          mediaLink={selectedMediaLink} 
          onClose={() => setSelectedMediaLink(null)} 
        />
      )}
    </>
  );
}

function ActivityIcon(props: any) {
  return <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
}
