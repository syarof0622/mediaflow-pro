import { useDemoStore } from '../../store/demoStore';
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useAppStore } from '../../store/appStore';
import { useAuthStore } from '../../store/authStore';
import { taskService } from '../../services/taskService';
import { profileService } from '../../services/profileService';
import { campaignAccessService } from '../../services/campaignAccessService';
import { sectionService } from '../../services/sectionService';
import { Task, UserProfile, Project, CampaignMember, Section } from '../../types';
import { getTaskWorkflowCategory, isTaskFinished, resolveSectionColor } from '../../utils/sectionUtils';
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
  Search,
  Pencil,
  Download,
  Trash2,
  Film,
  FileSpreadsheet,
  BookOpen
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { FilePreviewModal } from '../ui/FilePreviewModal';
import { PdfThumbnail } from '../ui/PdfThumbnail';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { ProjectSubViewSkeleton } from '../layout/LoadingSkeleton';
import { showToast } from '../../lib/toast';

interface ProjectOverviewViewProps {
  projectId: string;
  filterText?: string;
  project?: Project;
}

const COLORS = ['#818CF8', '#34D399', '#FBBF24', '#F87171', '#60A5FA', '#A78BFA', '#F472B6', '#94A3B8'];

/** Renders an invisible div that fires onVisible when it enters the viewport */
function InfiniteScrollSentinel({ onVisible }: { onVisible: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) onVisible(); },
      { threshold: 0.1 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [onVisible]);
  return (
    <div ref={ref} className="flex items-center gap-2 text-slate-400 text-xs py-2">
      <Loader2 size={16} className="animate-spin text-[#7C6AF2]" />
      <span>Memuat lebih banyak...</span>
    </div>
  );
}

interface AssetFile {
  id?: string;
  file_name: string;
  file_url: string;
  thumbnail_url?: string | null;
  file_type?: string;
  file_size?: number;
  storage_path?: string;
  workspace_id?: string;
}

function AssetContextMenu({
  x, y, file, onClose, onPreview, onDownload, onRename, onDelete
}: {
  x: number; y: number;
  file: AssetFile;
  onClose: () => void;
  onPreview: () => void;
  onDownload: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [onClose]);

  // Adjust position so menu doesn't overflow viewport
  const adjustedX = Math.min(x, window.innerWidth - 200);
  const adjustedY = Math.min(y, window.innerHeight - 180);

  return (
    <div
      ref={menuRef}
      style={{ position: 'fixed', top: adjustedY, left: adjustedX, zIndex: 9999 }}
      className="w-48 bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 py-1.5 overflow-hidden animate-in fade-in zoom-in-95 duration-100"
    >
      <button
        onClick={(e) => { e.stopPropagation(); onPreview(); onClose(); }}
        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-[#F4F1FE] dark:hover:bg-indigo-950/40 hover:text-[#7C6AF2] dark:hover:text-indigo-300 transition-colors"
      >
        <Maximize2 size={14} />
        <span>Pratinjau</span>
      </button>
      <button
        onClick={(e) => { e.stopPropagation(); onDownload(); onClose(); }}
        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-[#F4F1FE] dark:hover:bg-indigo-950/40 hover:text-[#7C6AF2] dark:hover:text-indigo-300 transition-colors"
      >
        <Download size={14} />
        <span>Download</span>
      </button>
      <button
        onClick={(e) => { e.stopPropagation(); onRename(); onClose(); }}
        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-[#FFEDD5] dark:hover:bg-amber-950/40 hover:text-amber-700 dark:hover:text-amber-300 transition-colors"
      >
        <Pencil size={14} />
        <span>Ubah Nama</span>
      </button>
      <div className="h-px bg-slate-100 dark:bg-slate-800 my-1" />
      <button
        onClick={(e) => { e.stopPropagation(); onDelete(); onClose(); }}
        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-sm text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
      >
        <Trash2 size={14} />
        <span>Hapus</span>
      </button>
    </div>
  );
}

function AssetThumbnailCard({
  file, onClick, onDelete, onRename
}: {
  file: AssetFile;
  onClick: () => void;
  onDelete?: (file: AssetFile) => void;
  onRename?: (file: AssetFile) => void;
}) {
  const ext = (file.file_type || file.file_name.split('.').pop() || 'file').toLowerCase();
  const isImage = file.file_url.includes('unsplash.com') || ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'ico'].includes(ext);
  const isPdf = ext === 'pdf' || file.file_name.toLowerCase().endsWith('.pdf');
  const isVideo = ['mp4', 'webm', 'mov', 'avi', 'mkv'].includes(ext);
  const isSpreadsheet = ['xls', 'xlsx', 'csv'].includes(ext);

  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number } | null>(null);

  const handleContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setCtxMenu({ x: e.clientX, y: e.clientY });
  }, []);

  const handleDownload = useCallback(() => {
    const a = document.createElement('a');
    a.href = file.file_url;
    a.download = file.file_name;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }, [file.file_url, file.file_name]);

  return (
    <>
      <div
        onClick={onClick}
        onContextMenu={handleContextMenu}
        className="group relative rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50/60 dark:bg-slate-900 aspect-square flex flex-col cursor-pointer transition-all duration-300 hover:-translate-y-1 hover:shadow-xl hover:border-indigo-400/60 dark:hover:border-[#7C6AF2]/50"
      >
        <div className="flex-1 relative overflow-hidden flex items-center justify-center">
          {isImage ? (
            <>
              <img
                src={file.thumbnail_url || file.file_url}
                alt={file.file_name}
                className="absolute inset-0 w-full h-full object-cover group-hover:scale-108 transition-transform duration-500 ease-out"
              />
              {file.thumbnail_url && (
                <span className="absolute bottom-2 left-2 px-1.5 py-0.5 text-[8px] font-bold bg-black/50 text-white/80 backdrop-blur-sm rounded z-10">THUMB</span>
              )}
              <span className="absolute top-2.5 right-2.5 px-2 py-0.5 text-[9px] font-black tracking-wider bg-slate-900/75 text-white backdrop-blur-md rounded-md shadow-xs z-10 uppercase">
                {ext || 'IMG'}
              </span>
            </>
          ) : isPdf ? (
            <PdfThumbnail
              fileUrl={file.file_url}
              thumbnailUrl={file.thumbnail_url}
              fileName={file.file_name}
              compact={false}
            />
          ) : isVideo ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-3 relative overflow-hidden bg-[#F4F1FE]/40 dark:bg-indigo-950/20">
              <span className="absolute top-2.5 right-2.5 px-2 py-0.5 text-[9px] font-black tracking-wider bg-[#7C6AF2] text-white rounded-md shadow-xs z-10 uppercase">{ext || 'MP4'}</span>
              <div className="w-14 h-14 bg-white dark:bg-slate-800 rounded-2xl shadow-md border border-slate-200 dark:border-slate-700 flex items-center justify-center text-[#7C6AF2] dark:text-[#7C6AF2] group-hover:scale-108 group-hover:-translate-y-1 transition-all duration-300">
                <VideoIcon size={24} />
              </div>
            </div>
          ) : isSpreadsheet ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-3 relative overflow-hidden bg-emerald-50/40 dark:bg-emerald-950/20">
              <span className="absolute top-2.5 right-2.5 px-2 py-0.5 text-[9px] font-black tracking-wider bg-emerald-600 text-white rounded-md shadow-xs z-10 uppercase">{ext || 'XLS'}</span>
              <div className="w-14 h-18 bg-white dark:bg-slate-800 rounded-xl shadow-md border border-slate-200 dark:border-slate-700 flex flex-col items-center justify-center p-2 relative group-hover:scale-108 group-hover:-translate-y-1 transition-all duration-300">
                <FileText size={24} className="text-emerald-600 dark:text-emerald-400 mb-1.5" />
                <div className="w-9 h-1 bg-slate-200 dark:bg-slate-700 rounded-full mb-1" />
                <div className="w-6 h-1 bg-slate-100 dark:bg-slate-700/60 rounded-full" />
              </div>
            </div>
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-3 relative overflow-hidden bg-slate-100/50 dark:bg-slate-800/40">
              <span className="absolute top-2.5 right-2.5 px-2 py-0.5 text-[9px] font-black tracking-wider bg-slate-700 text-white rounded-md shadow-xs z-10 uppercase">{ext || 'DOC'}</span>
              <div className="w-14 h-18 bg-white dark:bg-slate-800 rounded-xl shadow-md border border-slate-200 dark:border-slate-700 flex flex-col items-center justify-center p-2 relative group-hover:scale-108 group-hover:-translate-y-1 transition-all duration-300">
                <FileText size={24} className="text-[#7C6AF2] dark:text-[#7C6AF2] mb-1.5" />
                <div className="w-9 h-1 bg-slate-200 dark:bg-slate-700 rounded-full mb-1" />
                <div className="w-6 h-1 bg-slate-100 dark:bg-slate-700/60 rounded-full" />
              </div>
            </div>
          )}

          {/* Hover Action Overlay */}
          <div className="absolute inset-0 bg-slate-950/40 backdrop-blur-[2px] opacity-0 group-hover:opacity-100 transition-opacity duration-200 z-20 flex items-center justify-center">
            <div className="px-3 py-1.5 bg-white/95 dark:bg-slate-900/95 text-slate-900 dark:text-white text-xs font-bold rounded-xl shadow-lg flex items-center gap-1.5 transform scale-90 group-hover:scale-100 transition-transform">
              <Maximize2 size={13} className="text-[#7C6AF2] dark:text-[#7C6AF2]" />
              <span>Pratinjau</span>
            </div>
          </div>
        </div>

        {/* Footer Info */}
        <div className="bg-white dark:bg-slate-900 px-3 py-2.5 border-t border-slate-100 dark:border-slate-800/80 shrink-0 z-10">
          <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate" title={file.file_name}>
            {file.file_name}
          </p>
          <p className="text-[10px] text-slate-400 font-semibold tracking-tight mt-0.5 uppercase">
            {Math.round((file.file_size || 0) / 1024)} KB
          </p>
        </div>
      </div>

      {ctxMenu && (
        <AssetContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          file={file}
          onClose={() => setCtxMenu(null)}
          onPreview={() => { onClick(); }}
          onDownload={handleDownload}
          onRename={() => onRename?.(file)}
          onDelete={() => onDelete?.(file)}
        />
      )}
    </>
  );
}

function StatMiniCard({ title, value, icon: Icon, color }: { title: string, value: string | number, icon: any, color: 'indigo' | 'amber' | 'rose' | 'blue' | 'slate' }) {
  const iconStyles = {
    indigo: 'bg-[#EEF2FF] text-[#6366F1] dark:bg-indigo-950/60 dark:text-[#7C6AF2]',
    amber: 'bg-[#FEF3C7] text-[#D97706] dark:bg-amber-950/60 dark:text-amber-400',
    blue: 'bg-[#E0F2FE] text-[#0284C7] dark:bg-sky-950/60 dark:text-sky-400',
    rose: 'bg-[#FFE4E6] text-[#E11D48] dark:bg-rose-950/60 dark:text-rose-400',
    slate: 'bg-[#F3E8FF] text-[#9333EA] dark:bg-purple-950/60 dark:text-purple-400'
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[16px] p-4 flex flex-col justify-between gap-3.5 transition-colors hover:border-[#D5D9E2]">
      <div className={`w-8 h-8 rounded-[8px] flex items-center justify-center ${iconStyles[color]}`}>
        <Icon size={16} />
      </div>
      <div>
        <p className="text-[21px] font-bold text-[#14151A] dark:text-white leading-tight tabular-nums">{value}</p>
        <span className="text-[9.5px] font-semibold text-[#666D7C] dark:text-slate-400 uppercase tracking-wider block mt-0.5">{title}</span>
      </div>
    </div>
  );
}

export function ProjectOverviewView({ projectId, filterText = '', project: propProject }: ProjectOverviewViewProps) {
  const { setSelectedTask } = useAppStore();
  const { projects } = useDemoStore();
  const { workspace: authWorkspace } = useAuthStore();

  const project = useMemo(() => propProject || projects.find(p => p.id === projectId) || projects[0], [propProject, projects, projectId]);

  const [tasks, setTasks] = useState<Task[]>([]);
  const [sections, setSections] = useState<Section[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [mediaAssets, setMediaAssets] = useState<any[]>([]);
  const [campaignMembers, setCampaignMembers] = useState<CampaignMember[]>([]);
  const [unfinishedSubtasks, setUnfinishedSubtasks] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(true);

  // Modals state
  const [selectedFile, setSelectedFile] = useState<any>(null);
  const [isAssetsExpanded, setIsAssetsExpanded] = useState(false);
  const [searchAssets, setSearchAssets] = useState('');
  const [filterExt, setFilterExt] = useState<string>('all');
  const [galleryPage, setGalleryPage] = useState(1);
  const GALLERY_PAGE_SIZE = 10;
  const galleryScrollRef = useRef<HTMLDivElement>(null);
  const gallerySentinelRef = useRef<HTMLDivElement>(null);

  // Gallery context menu state
  const [renameDialogAsset, setRenameDialogAsset] = useState<AssetFile | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renameLoading, setRenameLoading] = useState(false);
  const renameInputRef = useRef<HTMLInputElement>(null);

  const [assetPendingDelete, setAssetPendingDelete] = useState<AssetFile | null>(null);

  const handleAssetDelete = useCallback((file: AssetFile) => {
    if (!file.id) return;
    setAssetPendingDelete(file);
  }, []);

  const confirmAssetDelete = useCallback(async () => {
    const file = assetPendingDelete;
    setAssetPendingDelete(null);
    if (!file?.id) return;
    try {
      await taskService.deleteMediaAsset(file.id, file.storage_path, file.file_url);
      setMediaAssets(prev => prev.filter((a: any) => a.id !== file.id));
    } catch (err) {
      console.error('Failed to delete asset:', err);
      showToast.error('Failed to delete file. Please try again.');
    }
  }, [assetPendingDelete]);

  const handleAssetRename = useCallback((file: AssetFile) => {
    setRenameDialogAsset(file);
    setRenameValue(file.file_name);
    setTimeout(() => renameInputRef.current?.focus(), 50);
  }, []);

  const submitRename = useCallback(async () => {
    if (!renameDialogAsset?.id || !renameValue.trim()) return;
    setRenameLoading(true);
    try {
      await taskService.updateMediaAssetName(renameDialogAsset.id, renameValue.trim());
      setMediaAssets(prev => prev.map((a: any) =>
        a.id === renameDialogAsset.id ? { ...a, file_name: renameValue.trim() } : a
      ));
      setRenameDialogAsset(null);
    } catch (err) {
      console.error('Failed to rename asset:', err);
      showToast.error('Failed to rename file. Please try again.');
    } finally {
      setRenameLoading(false);
    }
  }, [renameDialogAsset, renameValue]);

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const [tasksData, usersData, assetsData, membersData, sectionsData] = await Promise.all([
        taskService.listTasksByCampaign(projectId),
        profileService.getProfiles(),
        taskService.getCampaignMediaAssets(projectId),
        campaignAccessService.listCampaignMembers(projectId),
        sectionService.listSections(projectId).catch(() => [])
      ]);
      setTasks(tasksData);
      setUsers(usersData);
      setMediaAssets(assetsData);
      setCampaignMembers(Array.isArray(membersData) ? membersData : []);
      setSections(Array.isArray(sectionsData) ? sectionsData : []);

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
      if (!e.detail?.projectId || e.detail.projectId === projectId) fetchData();
    };
    document.addEventListener('task-created', handleCreated as EventListener);
    document.addEventListener('task-updated', handleCreated as EventListener);
    document.addEventListener('sections-updated', handleCreated as EventListener);
    return () => {
      document.removeEventListener('task-created', handleCreated as EventListener);
      document.removeEventListener('task-updated', handleCreated as EventListener);
      document.removeEventListener('sections-updated', handleCreated as EventListener);
    };
  }, [projectId]);

  // Calculations
  const stats = useMemo(() => {
    const sectionsMap = new Map(sections.map((s) => [s.id, s]));
    const total = tasks.length;
    const completed = tasks.filter(t => isTaskFinished(t, sectionsMap)).length;
    const inReview = tasks.filter(t => getTaskWorkflowCategory(t, sectionsMap) === 'in_review').length;
    const inProgress = tasks.filter(t => {
      const cat = getTaskWorkflowCategory(t, sectionsMap);
      return cat === 'in_progress' || cat === 'backlog';
    }).length;
    const overdue = tasks.filter(t => t.due_date && isPast(parseISO(t.due_date)) && !isToday(parseISO(t.due_date)) && !isTaskFinished(t, sectionsMap)).length;

    // Percentages
    const completionPercent = total > 0 ? Math.round((completed / total) * 100) : 0;

    return { total, completed, inReview, inProgress, overdue, completionPercent };
  }, [tasks, sections]);

  // Chart Data
  const chartData = useMemo(() => {
    if (sections.length > 0) {
      return sections.map((sec) => ({
        name: sec.name,
        value: tasks.filter((t) => t.section_id === sec.id).length,
        color: resolveSectionColor(sec),
      }));
    }
    const counts: Record<string, number> = {};
    tasks.forEach(t => {
      counts[t.status] = (counts[t.status] || 0) + 1;
    });
    const allStatuses = ['Idea', 'Draft', 'In Design', 'In Review', 'Needs Revision', 'Approved', 'Scheduled', 'Published'];
    return allStatuses.map((s, idx) => ({
      name: s,
      value: counts[s] || 0,
      color: COLORS[idx % COLORS.length],
    }));
  }, [tasks, sections]);

  // Milestones/Upcoming Tasks
  const upcomingTasks = useMemo(() => {
    const sectionsMap = new Map(sections.map((s) => [s.id, s]));
    return tasks
      .filter(t => t.due_date && !isTaskFinished(t, sectionsMap))
      .sort((a, b) => parseISO(a.due_date!).getTime() - parseISO(b.due_date!).getTime())
      .slice(0, 5);
  }, [tasks, sections]);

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
    return <ProjectSubViewSkeleton mode="overview" label="Loading campaign overview..." />;
  }

  // Circular progress dimensions matching iwuoA
  const radius = 50;
  const stroke = 9;
  const normalizedRadius = radius - stroke;
  const circumference = normalizedRadius * 2 * Math.PI;
  const strokeDashoffset = circumference - (stats.completionPercent / 100) * circumference;

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-0.5 sm:px-3 py-3 sm:py-5 bg-[#F8F9FB] sm:bg-white dark:bg-slate-950 space-y-4">

      {/* Top KPI Summary Strip matching iwuoA */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-[1.85fr_1fr_1fr_1fr_1fr_1fr] gap-3">
        {/* Progress Circular Hero Card */}
        <div className="col-span-2 sm:col-span-3 xl:col-span-1 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[16px] px-5 py-[18px] flex items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <span className="text-[9.5px] font-bold uppercase tracking-wider text-[#7C6AF2] flex items-center gap-1">
              <TrendingUp size={11} /> Campaign Completion
            </span>
            <h3 className="text-[18px] font-bold text-[#14151A] dark:text-white leading-snug">Task Progress</h3>
            <p className="text-[11.5px] text-[#666D7C] dark:text-slate-400">
              {stats.completed} of {stats.total} content pieces published.
            </p>
          </div>

          <div className="relative flex items-center justify-center shrink-0">
            <svg height={radius * 2} width={radius * 2} className="transform -rotate-90">
              <circle
                stroke="#EAECEF"
                fill="transparent"
                strokeWidth={stroke}
                r={normalizedRadius}
                cx={radius}
                cy={radius}
              />
              <circle
                stroke="#6366F1"
                fill="transparent"
                strokeWidth={stroke}
                strokeDasharray={circumference + ' ' + circumference}
                style={{ strokeDashoffset }}
                strokeLinecap="round"
                r={normalizedRadius}
                cx={radius}
                cy={radius}
                className="transition-all duration-700 ease-out"
              />
            </svg>
            <span className="absolute text-[15px] font-bold text-[#14151A] dark:text-white tabular-nums">
              {stats.completionPercent}%
            </span>
          </div>
        </div>

        <StatMiniCard title="Total Work" value={stats.total} icon={FolderKanban} color="indigo" />
        <StatMiniCard title="In Progress" value={stats.inProgress} icon={Clock} color="amber" />
        <StatMiniCard title="In Review" value={stats.inReview} icon={ShieldCheck} color="blue" />
        <StatMiniCard title="Overdue Tasks" value={stats.overdue} icon={AlertCircle} color="rose" />
        <StatMiniCard title="Unfinished Subtasks" value={unfinishedSubtasks} icon={Loader2} color="slate" />
      </div>

      {/* Main Bento Grid Content matching iwuoA */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">

        {/* Left Side Column: Details & Chart */}
        <div className="lg:col-span-7 space-y-4">

          {/* About Campaign Card */}
          <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[16px] p-5 space-y-3.5">
            <h3 className="font-bold text-[15px] text-[#14151A] dark:text-white flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-[8px] bg-[#EEF2FF] text-[#6366F1] flex items-center justify-center">
                <Calendar size={16} />
              </div>
              About Campaign
            </h3>
            <p className="text-[13px] text-[#475569] dark:text-slate-300 leading-relaxed">
              {project.description || 'No description available for this campaign. Click Edit to add details.'}
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-5 pt-3.5 border-t border-[#EAECEF] dark:border-slate-800 text-xs">
              <div>
                <span className="text-[#949BA8] text-[10px] block mb-1 uppercase tracking-wider font-semibold">Priority</span>
                <span className="font-bold text-[#14151A] dark:text-slate-200 uppercase text-[12px]">{project.health || 'Medium'}</span>
              </div>
              <div>
                <span className="text-[#949BA8] text-[10px] block mb-1 uppercase tracking-wider font-semibold">Timeline</span>
                <span className="font-bold text-[#14151A] dark:text-slate-200 text-[12px]">
                  {project.due_date ? format(parseISO(project.due_date), 'MMM d, yyyy') : 'No target date'}
                </span>
              </div>
              <div>
                <span className="text-[#949BA8] text-[10px] block mb-1 uppercase tracking-wider font-semibold">Owner</span>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <div className="w-5 h-5 rounded-full bg-[#F4F5F7] dark:bg-slate-800 overflow-hidden flex items-center justify-center text-[8px] font-bold border border-[#EAECEF] dark:border-slate-700 shrink-0">
                    {projectOwner?.avatar_url ? (
                      <img src={projectOwner.avatar_url} alt="owner" className="w-full h-full object-cover" />
                    ) : (
                      <span>{projectOwner?.full_name?.substring(0, 2)?.toUpperCase() || 'U'}</span>
                    )}
                  </div>
                  <span className="font-bold text-[#14151A] dark:text-slate-200 truncate max-w-[120px] text-[12px]">
                    {projectOwner?.full_name || 'Unassigned'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Workflow Status Distribution Card */}
          <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[16px] p-5 flex flex-col h-[310px]">
            <h3 className="font-bold text-[15px] text-[#14151A] dark:text-white mb-4 flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-[8px] bg-[#DCFCE7] text-[#16A34A] flex items-center justify-center">
                <TrendingUp size={16} />
              </div>
              Workflow Status Distribution
            </h3>
            <div className="flex-1 w-full relative select-none">
              {chartData.length === 0 ? (
                <div className="text-[#949BA8] text-xs italic flex items-center justify-center h-full">No task data to analyze.</div>
              ) : (
                <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 400, height: 220 }}>
                  <BarChart
                    data={chartData}
                    margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EAECEF" />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 10, fill: '#666D7C' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 10, fill: '#666D7C' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(124, 106, 242, 0.06)' }}
                      content={({ active, payload, label }) => {
                        if (!active || !payload?.length) return null;
                        const count = Number(payload[0]?.value ?? 0);
                        const matched = chartData.find((d) => d.name === label);
                        const dotColor = matched?.color || '#7C6AF2';
                        return (
                          <div className="rounded-[10px] border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 shadow-[0_6px_18px_rgba(15,23,42,0.08)]">
                            <p className="text-[11.5px] font-semibold text-[#14151A] dark:text-white leading-tight">
                              {label}
                            </p>
                            <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[#666D7C] dark:text-slate-300">
                              <span
                                className="h-2 w-2 rounded-full shrink-0"
                                style={{ backgroundColor: dotColor }}
                              />
                              <span className="font-semibold text-[#14151A] dark:text-white tabular-nums">
                                {count}
                              </span>
                              <span>{count === 1 ? 'task' : 'tasks'}</span>
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Bar
                      dataKey="value"
                      fill="#7C6AF2"
                      radius={[6, 6, 0, 0]}
                      animationDuration={900}
                    >
                      {chartData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color || COLORS[index % COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </div>

        {/* Right Side Column: Media Assets & Team */}
        <div className="lg:col-span-5 space-y-4">

          {/* Media Assets Preview Library */}
          <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[16px] p-[18px] flex flex-col">
            <h3 className="font-bold text-[15px] text-[#14151A] dark:text-white mb-3.5 flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-[8px] bg-[#EEF2FF] text-[#6366F1] flex items-center justify-center shrink-0">
                  <ImageIcon size={16} />
                </div>
                <span className="truncate">Media Assets Gallery</span>
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[11px] font-semibold text-[#666D7C] bg-[#F4F5F7] dark:bg-slate-800 px-2 py-0.5 rounded-full tabular-nums">{mediaAssets.length} files</span>
                {mediaAssets.length > 3 && (
                  <button
                    type="button"
                    onClick={() => setIsAssetsExpanded(true)}
                    className="text-[11.5px] font-semibold text-[#7C6AF2] bg-[#F4F1FE] hover:bg-[#ECE8FD] dark:bg-indigo-900/30 px-2.5 py-1 rounded-[7px] transition-colors flex items-center gap-1 cursor-pointer"
                  >
                    <Maximize2 size={11} /> Expand
                  </button>
                )}
              </div>
            </h3>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {mediaAssets.length === 0 ? (
                <div className="col-span-2 sm:col-span-3 py-6 text-center text-[#949BA8] text-xs">No media assets found in this campaign.</div>
              ) : (
                mediaAssets.slice(0, 3).map((file, i) => (
                  <AssetThumbnailCard key={i} file={file} onClick={() => setSelectedFile(file)} />
                ))
              )}
            </div>
          </div>

          {/* Milestones / Upcoming Deadlines list */}
          <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[16px] p-[18px]">
            <h3 className="font-bold text-[15px] text-[#14151A] dark:text-white mb-3 flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-[8px] bg-[#FFE4E6] text-[#E11D48] flex items-center justify-center">
                <FileClock size={16} />
              </div>
              Upcoming Deadlines
            </h3>
            <div className="space-y-1.5">
              {upcomingTasks.map(task => {
                const isOverdue = task.due_date && isPast(parseISO(task.due_date)) && !isToday(parseISO(task.due_date));
                return (
                  <div
                    key={task.id}
                    onClick={() => setSelectedTask(task.id)}
                    className="flex items-center justify-between p-2.5 rounded-[10px] hover:bg-[#F8F9FB] dark:hover:bg-slate-800/40 cursor-pointer transition-colors border border-transparent hover:border-[#EAECEF]"
                  >
                    <div className="min-w-0 pr-3">
                      <p className="text-[13px] font-semibold text-[#14151A] dark:text-slate-200 truncate">{task.title}</p>
                      <span className="text-[10.5px] text-[#949BA8] font-medium block mt-0.5">{task.channel || task.status}</span>
                    </div>
                    <span className={`text-[10.5px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${isOverdue
                        ? 'bg-[#FEE2E2] text-[#DC2626]'
                        : 'bg-[#F4F5F7] text-[#666D7C] dark:bg-slate-800'
                      }`}>
                      {task.due_date ? format(parseISO(task.due_date), 'MMM d') : '-'}
                    </span>
                  </div>
                );
              })}
              {upcomingTasks.length === 0 && (
                <div className="py-6 text-center text-[#949BA8] text-xs italic flex flex-col items-center gap-1.5">
                  <CheckCircle2 size={20} className="text-[#D5D9E2]" />
                  <span>All milestones achieved!</span>
                </div>
              )}
            </div>
          </div>

          {/* Campaign Active Team List */}
          <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[16px] p-[18px]">
            <h3 className="font-bold text-[15px] text-[#14151A] dark:text-white mb-3 flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-[8px] bg-[#FEF3C7] text-[#D97706] flex items-center justify-center">
                <Users size={16} />
              </div>
              Active Project Team
            </h3>
            <div className="flex flex-wrap gap-2">
              {activeMembers.map(member => (
                <div key={member.id} className="flex items-center gap-2 px-2.5 py-1 border border-[#EAECEF] dark:border-slate-800 rounded-full bg-[#F8F9FB] dark:bg-slate-800/30">
                  <div className="w-5 h-5 rounded-full bg-[#EEF2FF] text-[#6366F1] overflow-hidden flex items-center justify-center text-[8px] font-bold shrink-0">
                    {member.avatar_url ? (
                      <img src={member.avatar_url} alt={member.full_name} className="w-full h-full object-cover" />
                    ) : (
                      <span>{member.full_name?.substring(0, 2)?.toUpperCase() || 'U'}</span>
                    )}
                  </div>
                  <span className="text-[11.5px] font-semibold text-[#14151A] dark:text-slate-300">{member.full_name.split(' ')[0]}</span>
                </div>
              ))}
              {activeMembers.length === 0 && (
                <span className="text-[#949BA8] text-xs italic">No team members assigned to tasks yet.</span>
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

      <ConfirmDialog
        open={!!assetPendingDelete}
        title="Delete File"
        description={`Delete "${assetPendingDelete?.file_name ?? ''}"? This action cannot be undone.`}
        confirmLabel="Delete"
        onConfirm={confirmAssetDelete}
        onCancel={() => setAssetPendingDelete(null)}
      />

      {/* Expanded Assets Gallery Modal */}
      {isAssetsExpanded && (() => {
        // Compute unique extensions from all assets
        const allExts = Array.from(new Set(
          mediaAssets.map((f: any) => {
            const ext = (f.file_type || f.file_name?.split('.').pop() || 'file').toLowerCase();
            const IMAGE_EXTS = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'ico'];
            if (IMAGE_EXTS.includes(ext)) return 'image';
            if (ext === 'pdf') return 'pdf';
            if (['mp4', 'webm', 'mov', 'avi', 'mkv'].includes(ext)) return 'video';
            if (['xls', 'xlsx', 'csv'].includes(ext)) return 'spreadsheet';
            if (['doc', 'docx', 'ppt', 'pptx', 'txt', 'md'].includes(ext)) return 'document';
            return ext;
          })
        )).sort();

        type ExtKey = 'image' | 'pdf' | 'video' | 'spreadsheet' | 'document';
        const EXT_META: Record<ExtKey, { label: string; icon: React.ReactNode }> = {
          image:       { label: 'Image',       icon: <ImageIcon size={13} /> },
          pdf:         { label: 'PDF',         icon: <FileText size={13} /> },
          video:       { label: 'Video',       icon: <Film size={13} /> },
          spreadsheet: { label: 'Spreadsheet', icon: <FileSpreadsheet size={13} /> },
          document:    { label: 'Dokumen',     icon: <BookOpen size={13} /> },
        };
        const getExtMeta = (ext: string) => EXT_META[ext as ExtKey] ?? { label: ext.toUpperCase(), icon: <FileText size={13} /> };

        const filteredAssets = mediaAssets.filter((f: any) => {
          const matchSearch = f.file_name.toLowerCase().includes(searchAssets.toLowerCase());
          if (!matchSearch) return false;
          if (filterExt === 'all') return true;
          const ext = (f.file_type || f.file_name?.split('.').pop() || 'file').toLowerCase();
          const IMAGE_EXTS = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'ico'];
          if (filterExt === 'image') return IMAGE_EXTS.includes(ext);
          if (filterExt === 'pdf') return ext === 'pdf';
          if (filterExt === 'video') return ['mp4', 'webm', 'mov', 'avi', 'mkv'].includes(ext);
          if (filterExt === 'spreadsheet') return ['xls', 'xlsx', 'csv'].includes(ext);
          if (filterExt === 'document') return ['doc', 'docx', 'ppt', 'pptx', 'txt', 'md'].includes(ext);
          return ext === filterExt;
        });

        const visibleAssets = filteredAssets.slice(0, galleryPage * GALLERY_PAGE_SIZE);
        const hasMore = visibleAssets.length < filteredAssets.length;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-900/50 backdrop-blur-sm" onClick={() => setIsAssetsExpanded(false)}>
            <div className="bg-white dark:bg-slate-900 rounded-[16px] border border-[#EAECEF] dark:border-slate-800 shadow-[0_12px_36px_rgba(20,21,26,0.12)] w-full max-w-5xl max-h-[88dvh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95" onClick={e => e.stopPropagation()}>

              {/* Header */}
              <div className="flex flex-col gap-3 px-6 pt-4 pb-3 border-b border-[#EAECEF] dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <h2 className="text-[16px] font-bold text-[#14151A] dark:text-white flex items-center gap-2">
                    <ImageIcon size={18} className="text-[#7C6AF2]" />
                    Media Assets Gallery
                    <span className="text-[12.5px] font-normal text-[#949BA8]">({filteredAssets.length}/{mediaAssets.length})</span>
                  </h2>
                  <button type="button" onClick={() => setIsAssetsExpanded(false)} className="p-2 text-[#666D7C] hover:text-[#14151A] hover:bg-[#F4F5F7] dark:hover:bg-slate-800 rounded-[10px] transition-colors cursor-pointer">
                    <X size={18} />
                  </button>
                </div>

                {/* Search + Extension Filters */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
                  <div className="relative w-full sm:w-64 flex-shrink-0">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#949BA8]" />
                    <input
                      type="text"
                      placeholder="Search file name..."
                      value={searchAssets}
                      onChange={(e) => { setSearchAssets(e.target.value); setGalleryPage(1); }}
                      className="w-full pl-9 pr-4 py-2 bg-[#F8F9FB] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-[10px] text-[13px] focus:border-[#7C6AF2] transition-all text-[#14151A] dark:text-white outline-none placeholder:text-[#949BA8]"
                    />
                  </div>

                  {/* Extension filter chips */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      onClick={() => { setFilterExt('all'); setGalleryPage(1); }}
                      className={`px-3 py-1.5 rounded-[8px] text-[12px] font-semibold transition-all cursor-pointer ${
                        filterExt === 'all'
                          ? 'bg-[#18181B] text-white'
                          : 'bg-[#F4F5F7] dark:bg-slate-800 text-[#666D7C] dark:text-slate-300 hover:bg-[#EAECEF] dark:hover:bg-slate-700'
                      }`}
                    >
                      Semua
                    </button>
                    {allExts.map(ext => {
                        const meta = getExtMeta(ext);
                        const isActive = filterExt === ext;
                        return (
                          <button
                            key={ext}
                            onClick={() => { setFilterExt(ext); setGalleryPage(1); }}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-[12px] font-semibold transition-all whitespace-nowrap cursor-pointer ${
                              isActive
                                ? 'bg-[#18181B] text-white'
                                : 'bg-[#F4F5F7] dark:bg-slate-800 text-[#666D7C] dark:text-slate-300 hover:bg-[#EAECEF] dark:hover:bg-slate-700'
                            }`}
                          >
                            {meta.icon}
                            {meta.label}
                          </button>
                        );
                      })}
                  </div>
                </div>
              </div>

              {/* Scrollable Gallery Body */}
              <div ref={galleryScrollRef} className="flex-1 overflow-y-auto p-6 bg-slate-50/50 dark:bg-slate-950/50">
                {filteredAssets.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-48 text-slate-400">
                    <Search size={32} className="mb-3 opacity-20" />
                    <p className="text-sm">
                      {searchAssets ? `Tidak ada file cocok "${searchAssets}"` : 'Tidak ada file pada kategori ini'}
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                      {visibleAssets.map((file: any, i: number) => (
                        <AssetThumbnailCard
                          key={file.id || i}
                          file={file}
                          onClick={() => setSelectedFile(file)}
                          onDelete={handleAssetDelete}
                          onRename={handleAssetRename}
                        />
                      ))}
                    </div>

                    {/* Infinite scroll sentinel */}
                    {hasMore ? (
                      <div
                        ref={gallerySentinelRef}
                        className="flex items-center justify-center pt-6 pb-2"
                      >
                        <InfiniteScrollSentinel onVisible={() => setGalleryPage(p => p + 1)} />
                      </div>
                    ) : (
                      filteredAssets.length > GALLERY_PAGE_SIZE && (
                        <p className="text-center text-xs text-slate-400 pt-6">Semua {filteredAssets.length} file telah ditampilkan</p>
                      )
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Rename Dialog Modal */}
      {renameDialogAsset && (
        <div className="fixed inset-0 z-[9998] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" onClick={() => setRenameDialogAsset(null)}>
          <div
            className="bg-white dark:bg-slate-900 rounded-[16px] shadow-[0_12px_36px_rgba(20,21,26,0.12)] border border-[#EAECEF] dark:border-slate-800 w-full max-w-sm p-6 animate-in fade-in zoom-in-95"
            onClick={e => e.stopPropagation()}
          >
            <h3 className="text-[15px] font-bold text-[#14151A] dark:text-white mb-1 flex items-center gap-2">
              <Pencil size={15} className="text-[#7C6AF2]" />
              Ubah Nama File
            </h3>
            <p className="text-[12px] text-[#949BA8] mb-4 truncate">{renameDialogAsset.file_name}</p>
            <input
              ref={renameInputRef}
              type="text"
              value={renameValue}
              onChange={e => setRenameValue(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') submitRename(); if (e.key === 'Escape') setRenameDialogAsset(null); }}
              className="w-full px-3.5 py-2.5 rounded-[10px] border border-[#EAECEF] dark:border-slate-700 bg-[#F8F9FB] dark:bg-slate-800 text-[13px] text-[#14151A] dark:text-white focus:outline-none focus:border-[#7C6AF2] transition-all mb-4"
              placeholder="Nama file baru..."
            />
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setRenameDialogAsset(null)}
                className="px-4 py-2 rounded-[10px] text-[13px] font-semibold text-[#666D7C] dark:text-slate-300 hover:bg-[#F4F5F7] dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={submitRename}
                disabled={renameLoading || !renameValue.trim()}
                className="px-4 py-2 rounded-[10px] text-[13px] font-semibold bg-[#18181B] hover:bg-[#27272A] text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer"
              >
                {renameLoading ? <Loader2 size={14} className="animate-spin" /> : null}
                Simpan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


