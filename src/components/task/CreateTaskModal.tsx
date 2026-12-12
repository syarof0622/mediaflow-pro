import { CustomSelect } from '../ui/CustomSelect';
import { useDemoStore } from '../../store/demoStore';
import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useAppStore } from '../../store/appStore';
import { useAuthStore } from '../../store/authStore';
import { X, Loader2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { sectionService } from '../../services/sectionService';
import { taskService } from '../../services/taskService';
import { profileService } from '../../services/profileService';
import { campaignService } from '../../services/campaignService';
import { isSupabaseConfigured } from '../../lib/supabase';
import { Section, UserProfile, Task, Project } from '../../types';
import { getTaskStatusForSection, getTaskWorkflowCategory, resolveSectionCategory } from '../../utils/sectionUtils';

interface CreateTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultProjectId?: string;
  defaultSectionId?: string;
  defaultDueDate?: string;
}

export function CreateTaskModal({
  isOpen,
  onClose,
  defaultProjectId,
  defaultSectionId,
  defaultDueDate,
}: CreateTaskModalProps) {
  const { projects: mockProjects, currentWorkspace: mockWorkspace } = useDemoStore();
  const { profile, workspace: authWorkspace } = useAuthStore();
  const user = profile;
  const activeWorkspace = (isSupabaseConfigured ? authWorkspace : mockWorkspace);
  const navigate = useNavigate();

  // Form fields
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [projectId, setProjectId] = useState(defaultProjectId || '');
  const [sectionId, setSectionId] = useState(defaultSectionId || '');
  const [status, setStatus] = useState<Task['status']>('Idea');
  const [priority, setPriority] = useState<Task['priority']>('Medium');
  const [assigneeId, setAssigneeId] = useState<string>('');
  const [dueDate, setDueDate] = useState<string>(defaultDueDate || '');
  const [channel, setChannel] = useState<string>('');
  const [contentType, setContentType] = useState<string>('');
  const [approvalStatus, setApprovalStatus] = useState<string>('Draft');

  // Data
  const [campaigns, setCampaigns] = useState<Project[]>([]);
  const [projectSections, setProjectSections] = useState<Section[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);

  // UI state
  const [isSaving, setIsSaving] = useState(false);
  const [loadingSections, setLoadingSections] = useState(false);

  // ── Load campaigns (Supabase or mock) ──────────────────────────────
  useEffect(() => {
    if (!isOpen) return;

    const loadCampaigns = async () => {
      try {
        let data: Project[] = [];
        if (isSupabaseConfigured && activeWorkspace?.id) {
          data = await campaignService.listCampaigns(activeWorkspace.id);
        } else {
          data = mockProjects;
        }
        setCampaigns(data);

        // Set initial projectId
        if (data.length > 0) {
          const defaultId = defaultProjectId && data.find(p => p.id === defaultProjectId)
            ? defaultProjectId
            : data[0].id;
          setProjectId(prev => prev || defaultId);
        }
      } catch (err) {
        console.error('Failed to load campaigns:', err);
        setCampaigns(mockProjects);
        if (mockProjects.length > 0) {
          setProjectId(prev => prev || defaultProjectId || mockProjects[0].id);
        }
      }
    };

    loadCampaigns();
  }, [isOpen, activeWorkspace?.id]);

  // ── Load users ─────────────────────────────────────────────────────
  useEffect(() => {
    if (!isOpen) return;
    if (defaultDueDate) setDueDate(defaultDueDate);

    const loadUsers = async () => {
      try {
        const data = await profileService.getProfiles();
        setUsers(data);
        if (data.length > 0 && !assigneeId && user) {
          setAssigneeId(user.id);
        }
      } catch (err) {
        console.error('Failed to load users:', err);
      }
    };
    loadUsers();
  }, [isOpen, user]);

  // ── Load sections when projectId changes ───────────────────────────
  useEffect(() => {
    if (!isOpen || !projectId) return;

    const loadSections = async () => {
      setLoadingSections(true);
      try {
        const data = await sectionService.listSections(projectId);
        setProjectSections(data);

        if (data.length > 0) {
          const validIds = data.map(s => s.id);
          if (defaultSectionId && validIds.includes(defaultSectionId)) {
            setSectionId(defaultSectionId);
            const sec = data.find(s => s.id === defaultSectionId);
            if (sec) setStatus(getTaskStatusForSection(sec));
          } else if (!sectionId || !validIds.includes(sectionId)) {
            setSectionId(data[0].id);
            setStatus(getTaskStatusForSection(data[0]));
          }
        }
      } catch (err) {
        console.error('Failed to load sections:', err);
      } finally {
        setLoadingSections(false);
      }
    };
    loadSections();
  }, [projectId, isOpen]);

  const isStatusName = (name: string) =>
    ['Idea', 'Draft', 'In Design', 'In Review', 'Needs Revision', 'Approved', 'Scheduled', 'Published'].includes(name);

  const selectedCampaign = campaigns.find(c => c.id === projectId) as any;
  const canCreateTask = selectedCampaign ? selectedCampaign.can_create_task !== false : true;

  // ── Save ───────────────────────────────────────────────────────────
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !projectId || !sectionId || !canCreateTask) return;

    setIsSaving(true);
    try {
      await taskService.createTask({
        title,
        description,
        project_id: projectId,
        section_id: sectionId,
        workspace_id: activeWorkspace?.id,
        status,
        priority,
        assignee_id: assigneeId || undefined,
        due_date: dueDate ? new Date(dueDate + 'T12:00:00Z').toISOString() : undefined,
        channel: channel || undefined,
        content_type: contentType || undefined,
        approval_status: approvalStatus || 'Draft',
        creator_id: user?.id,
      });

      document.dispatchEvent(new CustomEvent('task-created', { detail: { projectId } }));

      // Reset form
      setTitle('');
      setDescription('');
      setDueDate('');
      setChannel('');
      setContentType('');
      setApprovalStatus('Draft');
      onClose();
    } catch (err) {
      console.error('Failed to create task:', err);
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  const selectClass =
    'w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-[#7C6AF2] text-sm text-slate-800 dark:text-slate-100 truncate';

  return createPortal(
    <div className="fixed inset-0 bg-slate-950/55 backdrop-blur-sm z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-t-[28px] sm:rounded-2xl p-4 sm:p-6 w-full max-w-2xl shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[calc(100dvh-0.5rem)] sm:max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between mb-4 sm:mb-6 shrink-0">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">New Assignment</h2>
          <button type="button" onClick={onClose} className="w-11 h-11 flex items-center justify-center text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4 sm:space-y-5 overflow-y-auto overscroll-contain pr-1 sm:pb-[max(1rem,env(safe-area-inset-bottom))] flex-1">
          {/* Title */}
          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Task Title <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={e => setTitle(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-[#7C6AF2] text-sm"
              placeholder="e.g. Design hero graphic"
              required
            />
          </div>

          {/* Description */}
          <div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">Description</label>
            <textarea
              value={description}
              onChange={e => setDescription(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-[#7C6AF2] min-h-[80px] resize-y text-sm"
              placeholder="Provide more context..."
            />
          </div>

          {/* Campaign + Section */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Campaign <span className="text-rose-500">*</span>
              </label>
              {campaigns.length === 0 ? (
                <div className="flex items-center gap-2 px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-400">
                  <Loader2 size={14} className="animate-spin" /> Loading...
                </div>
              ) : (
                <CustomSelect
                  value={projectId}
                  onChange={e => {
                    if (e.target.value === 'CREATE_NEW') {
                      onClose();
                      navigate('/projects');
                      return;
                    }
                    setProjectId(e.target.value);
                    setSectionId('');
                    setProjectSections([]);
                  }}
                  className={selectClass}
                  required
                >
                  {campaigns.map(p => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                  <option value="CREATE_NEW" className="font-semibold text-[#7C6AF2]">+ Create new campaign...</option>
                </CustomSelect>
              )}
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Section <span className="text-rose-500">*</span>
              </label>
              {loadingSections ? (
                <div className="flex items-center gap-2 px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-400">
                  <Loader2 size={14} className="animate-spin" /> Loading...
                </div>
              ) : projectSections.length === 0 ? (
                <div className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-400">
                  No sections yet. Select a campaign first.
                </div>
              ) : (
                <CustomSelect
                  value={sectionId}
                  onChange={e => {
                    setSectionId(e.target.value);
                    const sec = projectSections.find(s => s.id === e.target.value);
                    if (sec) setStatus(getTaskStatusForSection(sec));
                  }}
                  className={selectClass}
                  required
                >
                  {projectSections.map(s => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </CustomSelect>
              )}
            </div>
          </div>

          {/* Status + Priority + Assignee */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">Status</label>
              {projectSections.length > 0 ? (
                <CustomSelect
                  value={sectionId}
                  onChange={e => {
                    const sec = projectSections.find(s => s.id === e.target.value);
                    if (!sec) return;
                    setSectionId(sec.id);
                    setStatus(getTaskStatusForSection(sec));
                  }}
                  className={selectClass}
                >
                  {projectSections.map(s => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </CustomSelect>
              ) : (
                <CustomSelect
                  value={status}
                  onChange={e => {
                    const nextStatus = e.target.value as Task['status'];
                    setStatus(nextStatus);
                    const targetCat = getTaskWorkflowCategory({ status: nextStatus });
                    const matchingSec = projectSections.find(s => resolveSectionCategory(s) === targetCat);
                    if (matchingSec) setSectionId(matchingSec.id);
                  }}
                  className={selectClass}
                >
                  <option value="Idea">Idea</option>
                  <option value="Draft">Draft</option>
                  <option value="In Design">In Design</option>
                  <option value="In Review">In Review</option>
                  <option value="Needs Revision">Needs Revision</option>
                  <option value="Approved">Approved</option>
                  <option value="Scheduled">Scheduled</option>
                  <option value="Published">Published</option>
                  <option value="Archived">Archived</option>
                </CustomSelect>
              )}
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">Priority</label>
              <CustomSelect value={priority} onChange={e => setPriority(e.target.value as any)} className={selectClass}>
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Urgent">Urgent</option>
              </CustomSelect>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">Assignee</label>
              <CustomSelect value={assigneeId} onChange={e => setAssigneeId(e.target.value)} className={selectClass}>
                <option value="">Unassigned</option>
                {users.map(u => (
                  <option key={u.id} value={u.id}>{u.full_name || u.email}</option>
                ))}
              </CustomSelect>
            </div>
          </div>

          {/* Due Date + Approval Status */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">Due Date</label>
              <input
                type="date"
                value={dueDate}
                onChange={e => setDueDate(e.target.value)}
                className={selectClass}
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">Approval Status</label>
              <CustomSelect value={approvalStatus} onChange={e => setApprovalStatus(e.target.value)} className={selectClass}>
                <option value="Draft">Draft</option>
                <option value="Review Requested">Review Requested</option>
                <option value="Needs Revision">Needs Revision</option>
                <option value="Approved">Approved</option>
                <option value="Scheduled">Scheduled</option>
                <option value="Published">Published</option>
              </CustomSelect>
            </div>
          </div>

          {/* Channel + Content Type */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">Channel</label>
              <CustomSelect value={channel} onChange={e => setChannel(e.target.value)} className={selectClass}>
                <option value="">Select Channel...</option>
                <option value="Instagram">Instagram</option>
                <option value="TikTok">TikTok</option>
                <option value="YouTube">YouTube</option>
                <option value="Website">Website</option>
                <option value="Press Release">Press Release</option>
                <option value="WhatsApp Channel">WhatsApp Channel</option>
                <option value="Newsletter">Newsletter</option>
              </CustomSelect>
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1">Content Type</label>
              <CustomSelect value={contentType} onChange={e => setContentType(e.target.value)} className={selectClass}>
                <option value="">Select Content Type...</option>
                <option value="Carousel">Carousel</option>
                <option value="Feed Post">Feed Post</option>
                <option value="Story">Story</option>
                <option value="Reel">Reel</option>
                <option value="Short Video">Short Video</option>
                <option value="Long Video">Long Video</option>
                <option value="Press Release">Press Release</option>
                <option value="Announcement">Announcement</option>
                <option value="Photo Documentation">Photo Documentation</option>
                <option value="Report">Report</option>
              </CustomSelect>
            </div>
          </div>

          {/* Actions */}
          <div className="sticky bottom-0 sm:static bg-white dark:bg-slate-900 pt-4 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:pb-1 flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 border-t border-slate-100 dark:border-slate-800 mt-2 shrink-0">
            <div>
              {!canCreateTask && (
                <span className="text-xs text-rose-500 font-medium px-2 block text-center sm:text-left">
                  You don't have permission to create tasks in this campaign.
                </span>
              )}
            </div>
            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-3">
              <button
                type="button"
                disabled={isSaving}
                onClick={onClose}
                className="w-full sm:w-auto px-5 py-2.5 text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving || !projectId || !sectionId || !title.trim() || !canCreateTask}
                className="w-full sm:w-auto min-h-11 sm:min-h-9 justify-center px-5 py-2 text-[13px] font-medium text-white bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] disabled:opacity-50 disabled:cursor-not-allowed rounded-[10px] flex items-center gap-2 transition-colors active:scale-[0.98] cursor-pointer"
              >
                {isSaving && <Loader2 size={16} className="animate-spin" />}
                Create Task
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
