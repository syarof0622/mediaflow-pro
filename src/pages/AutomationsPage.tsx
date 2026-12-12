import { CustomSelect } from '../components/ui/CustomSelect';
import { isSupabaseConfigured } from '../lib/supabase';
import { useDemoStore } from '../store/demoStore';
import React, { useState, useEffect } from 'react';
import { useAuthStore } from '../store/authStore';
import { useAppStore } from '../store/appStore';
import { 
  Plus, Zap, Loader2, X, AlertCircle,
  ToggleLeft, ToggleRight, Play, Trash2, Edit2,
  Sparkles, CheckCircle2, RefreshCw, Clock, ShieldAlert
} from 'lucide-react';
import { workflowAutomationService, AutomationRun } from '../services/workflowAutomationService';
import { campaignService } from '../services/campaignService';
import { WorkflowAutomation, Project } from '../types';
import { showToast } from '../lib/toast';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { useNavigate } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import { PageHeader, PAGE_HEADER_BADGE_CLASS } from '../components/layout/PageShell';
import { AutomationsSkeleton } from '../components/layout/PageSkeletons';

const TRIGGER_OPTIONS = [
  { value: 'task_created', label: 'Task Created' },
  { value: 'status_changed', label: 'Status Changed' },
  { value: 'approval_status_changed', label: 'Approval Status Changed' },
  { value: 'task_assigned', label: 'Task Assigned' },
  { value: 'priority_changed', label: 'Priority Changed' },
  { value: 'due_date_approaching', label: 'Due Date Approaching (Scheduled, Coming Soon)' },
];

const ACTION_OPTIONS = [
  { value: 'create_notification', label: 'Create Notification' },
  { value: 'add_comment', label: 'Add Comment' },
  { value: 'change_status', label: 'Change Status' },
  { value: 'change_approval_status', label: 'Change Approval Status' },
];

const STATUS_OPTIONS = ['Idea', 'Script', 'Draft', 'In Review', 'Needs Revision', 'Approved', 'Scheduled', 'Published'];
const APPROVAL_STATUS_OPTIONS = ['Draft', 'In Review', 'Needs Revision', 'Approved', 'Scheduled', 'Published'];

interface FormState {
  name: string;
  description: string;
  campaignId: string;
  triggerType: string;
  conditionFromStatus: string;
  conditionToStatus: string;
  conditionToApprovalStatus: string;
  conditionToPriority: string;
  actionType: string;
  actionValue: string;
  actionStatus: string;
  actionApprovalStatus: string;
  enabled: boolean;
}

const defaultForm: FormState = {
  name: '',
  description: '',
  campaignId: '',
  triggerType: 'status_changed',
  conditionFromStatus: '',
  conditionToStatus: '',
  conditionToApprovalStatus: '',
  conditionToPriority: '',
  actionType: 'create_notification',
  actionValue: '',
  actionStatus: 'In Review',
  actionApprovalStatus: 'Approved',
  enabled: true,
};

export function AutomationsPage() {
  const { workspace: authWorkspace, profile, workspaceRole } = useAuthStore();
  const { currentWorkspace } = useDemoStore();
  const activeWorkspace = (isSupabaseConfigured ? authWorkspace : currentWorkspace);

  const [automations, setAutomations] = useState<WorkflowAutomation[]>([]);
  const [runs, setRuns] = useState<AutomationRun[]>([]);
  const [campaigns, setCampaigns] = useState<Project[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Form Modal
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingAutomation, setEditingAutomation] = useState<WorkflowAutomation | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [form, setForm] = useState<FormState>(defaultForm);

  // Delete confirm modal
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Test Modal
  const [isTestModalOpen, setIsTestModalOpen] = useState(false);
  const [testAutomation, setTestAutomation] = useState<WorkflowAutomation | null>(null);
  const [testLogs, setTestLogs] = useState<string[]>([]);
  const [isTesting, setIsTesting] = useState(false);

  // Pagination for runs
  const [runsPage, setRunsPage] = useState(1);
  const runsPerPage = 10;
  const paginatedRuns = runs.slice((runsPage - 1) * runsPerPage, runsPage * runsPerPage);
  const totalRunsPages = Math.ceil(runs.length / runsPerPage);

  // Permission check — only owner/admin/editor can manage
  const canManage = workspaceRole === 'owner' || workspaceRole === 'admin' || workspaceRole === 'editor';

  const loadData = async () => {
    if (!activeWorkspace?.id) return;
    setIsLoading(true);
    setError(null);
    try {
      const [autosData, campsData, runsData] = await Promise.all([
        workflowAutomationService.listAutomations(activeWorkspace.id),
        campaignService.listCampaigns(activeWorkspace.id),
        workflowAutomationService.listAutomationRuns(activeWorkspace.id),
      ]);
      setAutomations(autosData || []);
      setCampaigns(campsData || []);
      setRuns(runsData || []);
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Failed to load automations.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [activeWorkspace?.id]);

  const handleOpenCreate = () => {
    setEditingAutomation(null);
    setForm(defaultForm);
    setIsFormOpen(true);
  };

  const handleOpenEdit = (auto: WorkflowAutomation) => {
    setEditingAutomation(auto);
    const action = auto.actions || {};
    const conditions = auto.conditions || {};
    setForm({
      name: auto.name,
      description: (auto as any).description || '',
      campaignId: auto.campaign_id || '',
      triggerType: auto.trigger_type,
      conditionFromStatus: conditions.from_status || '',
      conditionToStatus: conditions.to_status || '',
      conditionToApprovalStatus: conditions.to_approval_status || '',
      conditionToPriority: conditions.to_priority || '',
      actionType: action.type || 'create_notification',
      actionValue: action.value || action.body || action.content || '',
      actionStatus: action.status || 'In Review',
      actionApprovalStatus: action.approval_status || 'Approved',
      enabled: auto.enabled,
    });
    setIsFormOpen(true);
  };

  const buildPayload = () => {
    const conditions: Record<string, any> = {};
    if (form.conditionFromStatus) conditions.from_status = form.conditionFromStatus;
    if (form.conditionToStatus) conditions.to_status = form.conditionToStatus;
    if (form.conditionToApprovalStatus) conditions.to_approval_status = form.conditionToApprovalStatus;
    if (form.conditionToPriority) conditions.to_priority = form.conditionToPriority;

    const action: Record<string, any> = { type: form.actionType };
    if (form.actionType === 'create_notification') {
      action.title = `Automation: ${form.name}`;
      action.body = form.actionValue || 'An automation rule triggered.';
      action.target = 'assignee';
    } else if (form.actionType === 'add_comment') {
      action.content = form.actionValue || 'Automated note.';
    } else if (form.actionType === 'change_status') {
      action.status = form.actionStatus;
    } else if (form.actionType === 'change_approval_status') {
      action.approval_status = form.actionApprovalStatus;
    }

    return {
      workspace_id: activeWorkspace!.id,
      campaign_id: form.campaignId || null,
      name: form.name,
      description: form.description,
      trigger_type: form.triggerType,
      conditions,
      actions: action,
      enabled: form.enabled,
      created_by: profile?.id,
    };
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !activeWorkspace?.id) return;
    setIsSaving(true);
    try {
      const payload = buildPayload();
      if (editingAutomation) {
        await workflowAutomationService.updateAutomation(editingAutomation.id, payload as any);
        showToast.success('Automation updated.');
      } else {
        await workflowAutomationService.createAutomation(payload as any);
        showToast.success('Automation created.');
      }
      setIsFormOpen(false);
      loadData();
    } catch (err: any) {
      console.error(err);
      showToast.error('Failed to save automation.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingId) return;
    try {
      await workflowAutomationService.deleteAutomation(deletingId);
      showToast.success('Automation deleted successfully');
      setDeletingId(null);
      loadData();
    } catch (err: any) {
      console.error(err);
      showToast.error('Failed to delete automation.');
    }
  };

  const [isClearLogsConfirmOpen, setIsClearLogsConfirmOpen] = useState(false);

  const handleClearLogs = async () => {
    setIsClearLogsConfirmOpen(false);
    if (!activeWorkspace?.id) return;

    try {
      await workflowAutomationService.clearAutomationRuns(activeWorkspace.id);
      setRuns([]);
      setRunsPage(1);
      showToast.success('Execution history cleared successfully');
    } catch (err: any) {
      console.error(err);
      showToast.error(err.message || 'Failed to clear history');
    }
  };

  const handleToggle = async (auto: WorkflowAutomation) => {
    try {
      await workflowAutomationService.toggleAutomation(auto.id, !auto.enabled);
      showToast.success(`Automation ${!auto.enabled ? 'enabled' : 'disabled'}.`);
      loadData();
    } catch (err) {
      showToast.error('Failed to toggle automation.');
    }
  };

  const handleOpenTest = (auto: WorkflowAutomation) => {
    setTestAutomation(auto);
    setTestLogs([
      `[Init] Loading automation: "${auto.name}"`,
      `[Trigger] Type: "${auto.trigger_type}"`,
    ]);
    setIsTestModalOpen(true);
  };

  const handleExecuteTest = async () => {
    if (!testAutomation || !activeWorkspace?.id || !profile?.id) return;
    setIsTesting(true);
    try {
      const logs = await workflowAutomationService.runAutomationTest(
        testAutomation.id,
        activeWorkspace.id,
        profile.id
      );
      setTestLogs(logs);
      showToast.success('Test run complete. Check Automation Runs below.');
      loadData();
    } catch (err: any) {
      setTestLogs(prev => [...prev, `[Error] ${err.message}`]);
      showToast.error('Test run failed.');
    } finally {
      setIsTesting(false);
    }
  };

  const getCampaignName = (id?: string | null) => {
    if (!id) return 'All Campaigns';
    return campaigns.find(c => c.id === id)?.name || 'Unknown Campaign';
  };

  const getTriggerLabel = (val: string) => 
    TRIGGER_OPTIONS.find(t => t.value === val)?.label || val;

  const getActionLabel = (action: any) => {
    if (!action?.type) return 'Unknown Action';
    return ACTION_OPTIONS.find(a => a.value === action.type)?.label || action.type;
  };

  // Stats
  const activeCount = automations.filter(a => a.enabled).length;
  const disabledCount = automations.length - activeCount;
  const runsThisWeek = runs.filter(r => {
    if (!r.created_at) return false;
    const d = new Date(r.created_at);
    const weekAgo = new Date();
    weekAgo.setDate(weekAgo.getDate() - 7);
    return d > weekAgo;
  }).length;
  const failedRuns = runs.filter(r => r.status === 'failed').length;

  if (isLoading) {
    return <AutomationsSkeleton />;
  }

  if (!canManage) {
    return (
      <div className="p-8 max-w-[600px] mx-auto flex flex-col items-center justify-center min-h-[500px]">
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-8 text-center shadow-sm">
          <ShieldAlert className="w-12 h-12 text-rose-500 mx-auto mb-4" />
          <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-2">Access Denied</h2>
          <p className="text-slate-500">Only workspace owners, admins, and editors can manage workflow automations.</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-6 text-center min-h-[400px]">
        <AlertCircle className="w-12 h-12 text-rose-500 mb-4" />
        <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2">Error</h3>
        <p className="text-slate-500 max-w-sm mb-6">{error}</p>
        <button type="button" onClick={loadData} className="px-5 py-2.5 bg-[#18181B] hover:bg-[#27272A] text-white rounded-xl font-semibold">
          Try Again
        </button>
      </div>
    );
  }

  return (
    <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-[#F8F9FB] sm:bg-white dark:bg-slate-950 overflow-hidden relative">
      {/* Header */}
      <div className="page-command-bar flex-shrink-0 px-4 sm:px-7 pt-4 sm:pt-6 pb-3 z-10 relative">
        <PageHeader
          title="Automations"
          badge={<span className={PAGE_HEADER_BADGE_CLASS}>{automations.length}</span>}
          subtitle="Trigger automatic alerts, status updates, and handoffs across campaigns."
          actionsClassName="page-command-actions flex items-center gap-2 flex-shrink-0 w-full sm:w-auto"
          actions={
            <>
              <button type="button" 
                onClick={loadData}
                className="min-h-11 sm:min-h-9 min-w-11 sm:min-w-9 flex items-center justify-center bg-white dark:bg-slate-800 text-[#666D7C] hover:text-[#14151A] border border-[#EAECEF] dark:border-slate-700 rounded-[10px] transition-colors cursor-pointer"
                aria-label="Refresh"
              >
                <RefreshCw size={16} />
              </button>
              <button type="button"
                onClick={handleOpenCreate}
                className="flex-1 sm:flex-none min-h-11 sm:min-h-9 justify-center px-4 py-2 bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] text-white rounded-[10px] text-[13px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus size={15} /> New Automation
              </button>
            </>
          }
        />
      </div>

      <div className="flex-1 overflow-y-auto w-full px-4 sm:px-7 pt-2 sm:pt-3 space-y-5 pb-28 sm:pb-10 bg-[#F8F9FB] sm:bg-white dark:bg-slate-950">

      {/* Hairline Summary Cards matching O19jUc */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[
          { label: 'Total Rules', value: automations.length, color: 'text-[#14151A] dark:text-white' },
          { label: 'Active', value: activeCount, color: 'text-[#16A34A]' },
          { label: 'Disabled', value: disabledCount, color: 'text-[#666D7C]' },
          { label: 'Runs This Week', value: runsThisWeek, color: 'text-[#7C6AF2]' },
          { label: 'Failed Runs', value: failedRuns, color: failedRuns > 0 ? 'text-[#DC2626]' : 'text-[#16A34A]' },
        ].map(card => (
          <div key={card.label} className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-[#EAECEF] dark:border-slate-800">
            <p className={`text-2xl font-bold tabular-nums ${card.color}`}>{card.value}</p>
            <p className="text-[11.5px] font-medium text-[#666D7C] mt-1">{card.label}</p>
          </div>
        ))}
      </div>

      {/* Automation List */}
      {automations.length === 0 ? (
        <div className="border border-dashed border-[#D4D6DC] dark:border-slate-800 bg-white dark:bg-slate-900 rounded-2xl p-12 text-center">
          <div className="w-14 h-14 bg-[#F4F1FE] dark:bg-indigo-900/20 text-[#7C6AF2] rounded-2xl flex items-center justify-center mx-auto mb-4">
            <Zap size={28} />
          </div>
          <h3 className="text-base font-bold text-[#14151A] dark:text-white mb-1.5">No Workflow Automations Yet</h3>
          <p className="text-[#666D7C] text-[13px] mb-6 max-w-md mx-auto">Create a rule to automate repetitive media work such as notifications when a task is approved, or status changes when assigned.</p>
          <button type="button"
            onClick={handleOpenCreate}
            className="px-5 py-2.5 bg-[#18181B] hover:bg-[#27272A] text-white rounded-xl font-semibold text-xs transition-colors w-full sm:w-auto cursor-pointer"
          >
            Create First Automation
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {automations.map(auto => {
            const action = auto.actions || {};
            const conditions = auto.conditions || {};
            return (
              <div
                key={auto.id}
                className={`bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl p-5 transition-colors flex flex-col group ${
                  auto.enabled ? '' : 'opacity-70'
                }`}
              >
                {/* Card Header */}
                <div className="flex items-start justify-between gap-3 mb-3.5">
                  <div className="flex-1 min-w-0">
                    <h3 className="font-bold text-[15px] text-[#14151A] dark:text-white truncate">{auto.name}</h3>
                    {(auto as any).description && (
                      <p className="text-[12.5px] text-[#666D7C] line-clamp-1 mt-0.5">{(auto as any).description}</p>
                    )}
                  </div>
                  <button type="button"
                    onClick={() => handleToggle(auto)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${
                      auto.enabled ? 'bg-[#18181B]' : 'bg-[#D5D9E2] dark:bg-slate-700'
                    }`}
                    title={auto.enabled ? 'Disable rule' : 'Enable rule'}
                  >
                    <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white transition duration-200 ${
                      auto.enabled ? 'translate-x-5' : 'translate-x-0'
                    }`} />
                  </button>
                </div>

                {/* WHEN / THEN Pill Strips matching O19jUc */}
                <div className="space-y-2 mb-4 flex-1">
                  <div className="bg-[#F4F5F7] dark:bg-slate-800/80 rounded-xl px-3.5 py-2.5 text-xs flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-[#14151A] dark:text-white uppercase tracking-wider text-[10px]">WHEN</span>
                    <span className="text-[#14151A] dark:text-slate-200 font-medium">{getTriggerLabel(auto.trigger_type)}</span>
                    {Object.keys(conditions).length > 0 && (
                      <span className="text-[#666D7C]">
                        ({conditions.to_status || conditions.to_approval_status || conditions.to_priority})
                      </span>
                    )}
                  </div>
                  <div className="bg-[#F4F1FE] dark:bg-indigo-950/30 rounded-xl px-3.5 py-2.5 text-xs flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-[#7C6AF2] uppercase tracking-wider text-[10px]">THEN</span>
                    <span className="text-[#7C6AF2] font-semibold">{getActionLabel(action)}</span>
                  </div>
                </div>

                {/* Meta + Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#EAECEF] dark:border-slate-800">
                  <div className="text-[11.5px] text-[#666D7C] flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0 flex-1">
                    <span className="font-medium text-[#14151A] dark:text-slate-300 truncate">{getCampaignName(auto.campaign_id)}</span>
                    <span>•</span>
                    <span className="flex items-center gap-1 text-[#949BA8] shrink-0">
                      <Clock size={11} />
                      {(auto as any).last_run_at ? format(parseISO((auto as any).last_run_at), 'MMM d, HH:mm') : 'Never run'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button type="button"
                      onClick={() => handleOpenTest(auto)}
                      className="p-1.5 hover:bg-[#DCFCE7] text-[#666D7C] hover:text-[#16A34A] rounded-lg transition-colors cursor-pointer"
                      title="Run Test"
                    >
                      <Play size={14} />
                    </button>
                    <button type="button"
                      onClick={() => handleOpenEdit(auto)}
                      className="p-1.5 hover:bg-[#F4F5F7] text-[#666D7C] hover:text-[#14151A] rounded-lg transition-colors cursor-pointer"
                      title="Edit"
                    >
                      <Edit2 size={14} />
                    </button>
                    <button type="button"
                      onClick={() => setDeletingId(auto.id)}
                      className="p-1.5 hover:bg-[#FEE2E2] text-[#666D7C] hover:text-[#DC2626] rounded-lg transition-colors cursor-pointer"
                      title="Delete"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Recent Runs */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Recent Automation Runs</h2>
          {runs.length > 0 && canManage && (
            <button type="button" 
              onClick={() => setIsClearLogsConfirmOpen(true)}
              className="text-xs font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 dark:bg-rose-900/20 dark:hover:bg-rose-900/40 px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5"
            >
              <Trash2 size={14} />
              Clear All Logs
            </button>
          )}
        </div>

        {runs.length === 0 ? (
          <div className="border border-dashed border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center text-slate-500 text-sm">
            No automation runs yet. Runs will appear here after automations execute.
          </div>
        ) : (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800">
                  <tr className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4 text-left">Automation</th>
                    <th className="py-3 px-4 text-left">Status</th>
                    <th className="py-3 px-4 text-left">Message</th>
                    <th className="py-3 px-4 text-left">Trigger</th>
                    <th className="py-3 px-4 text-left">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {paginatedRuns.map(run => (
                    <tr key={run.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors">
                      <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                        {(run as any).workflow_automations?.name || '—'}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`text-[10px] font-bold uppercase px-2 py-1 rounded-full ${
                          run.status === 'success' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30' :
                          run.status === 'failed' ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/30' :
                          'bg-slate-100 text-slate-500 dark:bg-slate-800'
                        }`}>
                          {run.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-500 text-xs max-w-xs truncate">
                        {run.message || '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-500 text-xs">
                        {run.trigger_type || '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-500 text-xs whitespace-nowrap">
                        {run.created_at ? format(parseISO(run.created_at), 'MMM d, HH:mm') : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            
            {/* Pagination Controls */}
            {totalRunsPages > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30">
                <span className="text-xs text-slate-500">
                  Showing {(runsPage - 1) * runsPerPage + 1} to {Math.min(runsPage * runsPerPage, runs.length)} of {runs.length} runs
                </span>
                <div className="flex gap-2">
                  <button type="button" 
                    onClick={() => setRunsPage(p => Math.max(1, p - 1))}
                    disabled={runsPage === 1}
                    className="px-3 py-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 rounded text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Prev
                  </button>
                  <button type="button" 
                    onClick={() => setRunsPage(p => Math.min(totalRunsPages, p + 1))}
                    disabled={runsPage === totalRunsPages}
                    className="px-3 py-1 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 rounded text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ─── Create/Edit Automation Modal ─── */}
      {isFormOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-[95vw] sm:max-w-xl w-full shadow-xl border border-slate-200 dark:border-slate-800 overflow-y-auto max-h-[90dvh]">
            <div className="p-6">
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-[16px] font-bold text-[#14151A] dark:text-white">
                  {editingAutomation ? 'Edit Automation' : 'New Automation'}
                </h3>
                <button type="button" onClick={() => setIsFormOpen(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handleSave} className="space-y-5">
                {/* Name */}
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1.5">Name *</label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={e => setForm({...form, name: e.target.value})}
                    required
                    placeholder="e.g. Notify assignee when approved"
                    className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-[#7C6AF2] outline-none"
                  />
                </div>

                {/* Description */}
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1.5">Description</label>
                  <input
                    type="text"
                    value={form.description}
                    onChange={e => setForm({...form, description: e.target.value})}
                    placeholder="Short description of what this rule does"
                    className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-[#7C6AF2] outline-none"
                  />
                </div>

                {/* Campaign Scope */}
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-1.5">Campaign Scope (Optional)</label>
                  <CustomSelect
                    value={form.campaignId}
                    onChange={e => setForm({...form, campaignId: e.target.value})}
                    className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-[#7C6AF2] outline-none"
                  >
                    <option value="">All Campaigns (Workspace-wide)</option>
                    {campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </CustomSelect>
                </div>

                {/* Trigger */}
                <div className="border-t border-slate-100 dark:border-slate-800 pt-5">
                  <div className="flex items-center gap-2 mb-3">
                    <Sparkles size={14} className="text-[#7C6AF2]" />
                    <h4 className="text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider">When (Trigger)</h4>
                  </div>
                  <CustomSelect
                    value={form.triggerType}
                    onChange={e => setForm({...form, triggerType: e.target.value})}
                    className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-[#7C6AF2] outline-none"
                  >
                    {TRIGGER_OPTIONS.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                  </CustomSelect>
                </div>

                {/* Conditions */}
                <div>
                  <h4 className="text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-3">If (Conditions, optional)</h4>
                  {(form.triggerType === 'status_changed') && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-slate-500 mb-1">From Status</label>
                        <CustomSelect value={form.conditionFromStatus} onChange={e => setForm({...form, conditionFromStatus: e.target.value})} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none">
                          <option value="">Any</option>
                          {STATUS_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
                        </CustomSelect>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-500 mb-1">To Status</label>
                        <CustomSelect value={form.conditionToStatus} onChange={e => setForm({...form, conditionToStatus: e.target.value})} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none">
                          <option value="">Any</option>
                          {STATUS_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
                        </CustomSelect>
                      </div>
                    </div>
                  )}
                  {form.triggerType === 'approval_status_changed' && (
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">To Approval Status</label>
                      <CustomSelect value={form.conditionToApprovalStatus} onChange={e => setForm({...form, conditionToApprovalStatus: e.target.value})} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none">
                        <option value="">Any</option>
                        {APPROVAL_STATUS_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
                      </CustomSelect>
                    </div>
                  )}
                  {form.triggerType === 'priority_changed' && (
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">To Priority</label>
                      <CustomSelect value={form.conditionToPriority} onChange={e => setForm({...form, conditionToPriority: e.target.value})} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none">
                        <option value="">Any</option>
                        {['Low', 'Medium', 'High', 'Urgent'].map(p => <option key={p} value={p}>{p}</option>)}
                      </CustomSelect>
                    </div>
                  )}
                  {!['status_changed', 'approval_status_changed', 'priority_changed'].includes(form.triggerType) && (
                    <p className="text-xs text-slate-400 italic">No conditions needed for this trigger.</p>
                  )}
                </div>

                {/* Action */}
                <div className="border-t border-slate-100 dark:border-slate-800 pt-5">
                  <h4 className="text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-3">Then (Action)</h4>
                  <CustomSelect
                    value={form.actionType}
                    onChange={e => setForm({...form, actionType: e.target.value})}
                    className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-[#7C6AF2] outline-none mb-3"
                  >
                    {ACTION_OPTIONS.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}
                  </CustomSelect>

                  {(form.actionType === 'create_notification' || form.actionType === 'add_comment') && (
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">{form.actionType === 'create_notification' ? 'Notification Message' : 'Comment Content'}</label>
                      <input
                        type="text"
                        value={form.actionValue}
                        onChange={e => setForm({...form, actionValue: e.target.value})}
                        required
                        placeholder={form.actionType === 'create_notification' ? 'Your task was approved!' : 'Automation note: please review.'}
                        className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none"
                      />
                    </div>
                  )}
                  {form.actionType === 'change_status' && (
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">Set Status To</label>
                      <CustomSelect value={form.actionStatus} onChange={e => setForm({...form, actionStatus: e.target.value})} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none">
                        {STATUS_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
                      </CustomSelect>
                    </div>
                  )}
                  {form.actionType === 'change_approval_status' && (
                    <div>
                      <label className="block text-xs text-slate-500 mb-1">Set Approval Status To</label>
                      <CustomSelect value={form.actionApprovalStatus} onChange={e => setForm({...form, actionApprovalStatus: e.target.value})} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white outline-none">
                        {APPROVAL_STATUS_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
                      </CustomSelect>
                    </div>
                  )}
                </div>

                {/* Enabled Toggle */}
                <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800">
                  <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">Enable immediately</span>
                  <button type="button" onClick={() => setForm({...form, enabled: !form.enabled})}>
                    {form.enabled
                      ? <ToggleRight size={28} className="text-[#7C6AF2]" />
                      : <ToggleLeft size={28} className="text-slate-400" />
                    }
                  </button>
                </div>

                <div className="sticky bottom-0 -mx-6 -mb-6 px-6 pt-3 pb-4 bg-white dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="submit"
                  disabled={isSaving}
                  className="w-full py-3 bg-[#18181B] hover:bg-[#27272A] text-white rounded-xl font-bold transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {isSaving ? <Loader2 size={16} className="animate-spin" /> : null}
                  {editingAutomation ? 'Update Automation' : 'Create Automation'}
                </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ─── Delete Confirm Modal ─── */}
      {deletingId && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-[95vw] sm:max-w-sm w-full p-6 shadow-xl border border-slate-200 dark:border-slate-800 text-center">
            <div className="w-12 h-12 bg-rose-50 dark:bg-rose-900/20 text-rose-500 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <Trash2 size={24} />
            </div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2">Delete Automation?</h3>
            <p className="text-slate-500 text-sm mb-6">This cannot be undone. The automation rule and its run history will be permanently removed.</p>
            <div className="flex gap-3">
              <button type="button" onClick={() => setDeletingId(null)} className="flex-1 py-2.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-xl text-sm font-semibold">
                Cancel
              </button>
              <button type="button" onClick={handleDelete} className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-sm font-semibold">
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Test Modal ─── */}
      {isTestModalOpen && testAutomation && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-[95vw] sm:max-w-md w-full shadow-xl border border-slate-200 dark:border-slate-800 flex flex-col max-h-[85dvh]">
            <div className="p-6 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Play className="text-[#7C6AF2]" size={18} /> Run Test
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">"{testAutomation.name}": simulation only, no data modified</p>
              </div>
              <button type="button" onClick={() => { setIsTestModalOpen(false); setTestAutomation(null); }} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
                <X size={20} />
              </button>
            </div>
            
            <div className="flex-1 overflow-y-auto p-4">
              <div className="bg-slate-950 rounded-2xl p-4 font-mono text-[11px] space-y-1.5 min-h-[200px]">
                {testLogs.map((log, i) => (
                  <div key={`log-${i}-${log.slice(0, 20)}`} className={
                    log.startsWith('[Error]') ? 'text-rose-400' :
                    log.startsWith('[Action]') ? 'text-[#7C6AF2]' :
                    log.startsWith('[Guard]') ? 'text-amber-400' :
                    log.includes('complete') || log.includes('success') ? 'text-emerald-400' :
                    'text-slate-400'
                  }>{log}</div>
                ))}
                {isTesting && <div className="text-[#7C6AF2] animate-pulse">Running...</div>}
              </div>
            </div>

            <div className="p-4 border-t border-slate-100 dark:border-slate-800">
              <button type="button"
                onClick={handleExecuteTest}
                disabled={isTesting}
                className="w-full py-2.5 bg-[#18181B] hover:bg-[#27272A] text-white rounded-xl text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {isTesting ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                {isTesting ? 'Running...' : 'Run Simulation'}
              </button>
            </div>
          </div>
        </div>
      )}
      </div>

      <ConfirmDialog
        open={isClearLogsConfirmOpen}
        title="Clear Execution History"
        description="Delete all execution history (logs)? This action cannot be undone."
        confirmLabel="Delete"
        onConfirm={handleClearLogs}
        onCancel={() => setIsClearLogsConfirmOpen(false)}
      />
    </div>
  );
}
