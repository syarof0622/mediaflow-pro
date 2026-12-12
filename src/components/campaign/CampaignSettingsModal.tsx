import { CustomSelect } from '../ui/CustomSelect';
import React, { useState, FormEvent, useEffect } from 'react';
import { Project } from '../../types';
import { X, Loader2, AlertCircle, Trash2 } from 'lucide-react';
import { campaignService } from '../../services/campaignService';
import { showToast } from '../../lib/toast';
import { useNavigate } from 'react-router-dom';

interface CampaignSettingsModalProps {
  project: Project;
  onClose: () => void;
  onUpdate: (updatedProject: Project) => void;
}

export function CampaignSettingsModal({ project, onClose, onUpdate }: CampaignSettingsModalProps) {
  const navigate = useNavigate();
  const [formData, setFormData] = useState<Partial<Project>>({
    name: project.name,
    description: project.description,
    status: project.status,
    health: project.health,
    privacy: project.privacy,
    color: project.color,
    start_date: project.start_date ? project.start_date.substring(0, 10) : '',
    due_date: project.due_date ? project.due_date.substring(0, 10) : '',
  });

  const [isSaving, setIsSaving] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const statusOptions = ['Planning', 'In Progress', 'In Review', 'Approved', 'Scheduled', 'Published', 'Archived'];
  const healthOptions = ['On track', 'At risk', 'Off track'];
  const privacyOptions = ['Workspace', 'Team only', 'Private'];

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!formData.name?.trim()) return;

    setIsSaving(true);
    try {
      const updated = await campaignService.updateCampaign(project.id, formData);
      showToast.success('Campaign settings updated');
      onUpdate({ ...project, ...formData } as Project);
      onClose();
    } catch (err: any) {
      console.error(err);
      if (err.message?.includes('row-level security') || err.code === '42501') {
        showToast.error('Permission denied. Only campaign owner or admins can edit settings.');
      } else {
        showToast.error('Failed to update campaign settings');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    try {
      await campaignService.deleteCampaign(project.id);
      showToast.success('Campaign deleted successfully');
      navigate('/projects');
    } catch (err: any) {
      console.error(err);
      if (err.message?.includes('row-level security') || err.code === '42501') {
        showToast.error('Permission denied to delete this campaign.');
      } else {
        showToast.error('Failed to delete campaign');
      }
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl w-full max-w-[95vw] sm:max-w-lg md:max-w-2xl shadow-2xl shrink-0 border border-slate-200 dark:border-slate-800 flex flex-col max-h-[90dvh]">
        
        <div className="flex items-center justify-between p-4 sm:p-6 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-xl font-bold dark:text-white">Campaign Settings</h2>
          <button type="button" disabled={isSaving} onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 p-1 rounded-lg">
            <X size={20} />
          </button>
        </div>

        {!showDeleteConfirm ? (
          <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-6 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="md:col-span-2">
                <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Campaign Name</label>
                <input
                  type="text"
                  value={formData.name || ''}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7C6AF2]"
                  placeholder="e.g. Q3 Summer Launch"
                  required
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Description</label>
                <textarea
                  value={formData.description || ''}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7C6AF2] min-h-[80px] resize-none"
                  placeholder="Campaign goals and details..."
                />
              </div>
              
              <div>
                <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Status</label>
                <CustomSelect 
                  value={formData.status || ''}
                  onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7C6AF2]"
                >
                  {statusOptions.map(o => <option key={o} value={o}>{o}</option>)}
                </CustomSelect>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Health</label>
                <CustomSelect 
                  value={formData.health || ''}
                  onChange={(e) => setFormData({ ...formData, health: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7C6AF2]"
                >
                    {healthOptions.map(o => <option key={o} value={o}>{o}</option>)}
                </CustomSelect>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Privacy</label>
                <CustomSelect 
                  value={formData.privacy || ''}
                  onChange={(e) => setFormData({ ...formData, privacy: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7C6AF2]"
                >
                    {privacyOptions.map(o => <option key={o} value={o}>{o}</option>)}
                </CustomSelect>
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Start Date</label>
                <input
                  type="date"
                  value={formData.start_date || ''}
                  onChange={(e) => setFormData({ ...formData, start_date: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7C6AF2]"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Due Date</label>
                <input
                  type="date"
                  value={formData.due_date || ''}
                  onChange={(e) => setFormData({ ...formData, due_date: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7C6AF2]"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">Color Theme</label>
                <div className="flex gap-2 flex-wrap">
                  {['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4', '#14b8a6', '#f43f5e', '#64748b'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setFormData({ ...formData, color: c })}
                      className={`w-8 h-8 rounded-full flex items-center justify-center border-2 transition-transform hover:scale-110 ${
                        formData.color === c ? 'border-slate-900 dark:border-white scale-110 shadow-sm' : 'border-transparent shadow-sm'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-8 pt-6 border-t border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-2 text-rose-600">Danger Zone</h3>
              <p className="text-xs text-slate-500 mb-4">Deleting this campaign will permanently remove all tasks, comments, and assets associated with it.</p>
              <button 
                type="button"
                onClick={() => setShowDeleteConfirm(true)}
                className="px-4 py-2 border border-rose-200 text-rose-600 hover:bg-rose-50 rounded-lg text-sm font-semibold transition-colors flex items-center gap-2"
              >
                <Trash2 size={16} /> Delete Campaign
              </button>
            </div>

            <div className="pt-6 mt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col-reverse sm:flex-row sm:justify-end gap-3 sticky bottom-0 bg-white dark:bg-slate-900 py-4">
              <button
                type="button"
                disabled={isSaving}
                onClick={onClose}
                className="px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-6 py-2 text-sm font-semibold text-white bg-[#18181B] hover:bg-[#27272A] rounded-lg transition-colors flex items-center gap-2"
              >
                {isSaving && <Loader2 size={16} className="animate-spin" />}
                Save Changes
              </button>
            </div>
          </form>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center min-h-[300px]">
            <div className="w-12 h-12 bg-rose-100 dark:bg-rose-900/30 text-rose-600 rounded-full flex items-center justify-center mb-4 mx-auto">
              <AlertCircle size={24} />
            </div>
            <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">Delete Campaign?</h3>
            <p className="text-slate-500 mb-8 text-sm leading-relaxed max-w-sm">
              Are you sure you want to delete <span className="font-semibold text-slate-700 dark:text-slate-300">"{project.name}"</span>? All tasks inside will be permanently deleted. This action cannot be undone.
            </p>
            <div className="flex flex-col-reverse sm:flex-row w-full sm:w-auto justify-center gap-3">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                className="w-full sm:w-auto px-4 py-2 font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700 rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDelete}
                className="w-full sm:w-auto justify-center px-6 py-2 bg-rose-600 hover:bg-rose-700 text-white font-semibold rounded-xl transition-colors flex items-center gap-2"
              >
                Yes, Delete It
              </button>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
