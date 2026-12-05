import { CustomSelect } from '../ui/CustomSelect';
import React, { useState, useEffect } from 'react';
import { teamService } from '../../services/teamService';
import { campaignAccessService } from '../../services/campaignAccessService';
import { inviteService } from '../../services/inviteService';
import { getCampaignPermalink } from '../../services/campaignService';
import { UserProfile, CampaignMember } from '../../types';
import { showToast } from '../../lib/toast';
import { getPublicAppOrigin } from '../../lib/runtimeConfig';
import { profileService } from '../../services/profileService';
import { X, Search, Loader2, Link, UserPlus, Mail } from 'lucide-react';
import { getInitials } from '../../lib/utils';

export function CampaignAddMemberModal({ 
  campaignId,
  campaignSlug,
  workspaceId,
  existingMembers,
  onClose,
  onAdded,
  onRemoved,
  isPublic,
  onTogglePublic
}: { 
  campaignId: string; 
  campaignSlug?: string;
  workspaceId: string;
  existingMembers: CampaignMember[];
  isPublic?: boolean;
  onTogglePublic?: (isPublic: boolean) => void;
  onClose: () => void;
  onAdded: (member: CampaignMember) => void;
  onRemoved?: (memberId: string) => void;
}) {
  const [allMembers, setAllMembers] = useState<UserProfile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [generatedLink, setGeneratedLink] = useState('');
  const [addedIds, setAddedIds] = useState<Set<string>>(new Set());
  const [activeTab, setActiveTab] = useState<'add' | 'current'>('add');
  const [selectedRole, setSelectedRole] = useState('contributor');
  const [remoteUser, setRemoteUser] = useState<UserProfile | null>(null);
  const [isSearchingRemote, setIsSearchingRemote] = useState(false);
  const [viewLinkCopied, setViewLinkCopied] = useState(false);
  const [isPublicState, setIsPublicState] = useState(!!isPublic);

  useEffect(() => {
    setIsPublicState(!!isPublic);
  }, [isPublic]);

  useEffect(() => {
    const loadMembers = async () => {
      try {
        const memData = await teamService.listWorkspaceMembers(workspaceId);
        setAllMembers(Array.isArray(memData) ? memData : []);
      } catch (err) {
        console.error('Failed to load workspace members:', err);
        // Don't show error toast here — just show empty state
      } finally {
        setIsLoading(false);
      }
    };
    loadMembers();
  }, [workspaceId]);

  useEffect(() => {
    let isMounted = true;
    const isEmail = search.includes('@') && search.includes('.');
    if (isEmail) {
      const isAlreadyLocal = allMembers.some(m => m.email?.toLowerCase() === search.toLowerCase().trim());
      if (!isAlreadyLocal) {
        setIsSearchingRemote(true);
        profileService.searchUserByEmail(search.trim()).then(user => {
          if (isMounted) {
            setRemoteUser(user);
            setIsSearchingRemote(false);
          }
        }).catch(() => {
          if (isMounted) {
            setIsSearchingRemote(false);
          }
        });
        return () => { isMounted = false; };
      }
    }
    setRemoteUser(null);
  }, [search, allMembers]);

  const handleAdd = async (userId: string) => {
    setIsSaving(true);
    try {
      const added = await campaignAccessService.addCampaignMember(campaignId, userId, selectedRole, workspaceId);
      setAddedIds(prev => new Set([...prev, userId]));
      onAdded(added);
      showToast.success('Member added successfully!');
    } catch (err: any) {
      console.error('Add member error:', err);
      // Show a more helpful error message
      const msg = err?.message || '';
      if (msg.includes('relation') && msg.includes('does not exist')) {
        showToast.error('Please run the team management migration (004) in Supabase first.');
      } else if (msg.includes('violates')) {
        showToast.error('Member is already added to this campaign.');
      } else {
        showToast.error('Failed to add member. Check if the database migration has been applied.');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemove = async (memberId: string) => {
    setIsSaving(true);
    try {
      await campaignAccessService.removeCampaignMember(memberId);
      const removedMember = existingMembers.find(m => m.id === memberId);
      if (removedMember) {
        setAddedIds(prev => {
          const next = new Set(prev);
          next.delete(removedMember.user_id);
          return next;
        });
      }
      if (onRemoved) {
        onRemoved(memberId);
      }
      showToast.success('Member removed successfully!');
    } catch (err) {
      console.error('Remove member error:', err);
      showToast.error('Failed to remove member.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleInviteLink = async () => {
    setIsSaving(true);
    try {
      const created = await inviteService.createInviteLink({
        workspace_id: workspaceId,
        campaign_id: campaignId,
        invite_type: 'campaign',
        role: selectedRole,
        require_login: true
      });
      const link = `${getPublicAppOrigin()}/invite/${created.token}`;
      setGeneratedLink(link);
      try { navigator.clipboard.writeText(link); } catch {}
      showToast.success('Invite link generated and copied!');
    } catch (err: any) {
      console.error('Invite link error:', err);
      const msg = err?.message || '';
      if (msg.includes('relation') && msg.includes('does not exist')) {
        showToast.error('Please run the team management migration (004) in Supabase first.');
      } else {
        showToast.error('Failed to generate invite link.');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleGenerateViewLink = async () => {
    setIsSaving(true);
    try {
      if (isPublicState) {
        const link = `${getPublicAppOrigin()}/share/c/${getCampaignPermalink({ id: campaignId, slug: campaignSlug })}`;
        try { navigator.clipboard.writeText(link); } catch {}
        setViewLinkCopied(true);
        setTimeout(() => setViewLinkCopied(false), 3000);
        showToast.success('Public view link copied to clipboard!');
        return;
      }
      const created = await inviteService.createInviteLink({
        workspace_id: workspaceId,
        campaign_id: campaignId,
        invite_type: 'campaign',
        role: 'viewer', // Hardcode viewer for read-only access
        require_login: true
      });
      const link = `${getPublicAppOrigin()}/invite/${created.token}`;
      try { navigator.clipboard.writeText(link); } catch {}
      setViewLinkCopied(true);
      setTimeout(() => setViewLinkCopied(false), 3000);
      showToast.success('View-only link copied to clipboard!');
    } catch (err: any) {
      console.error('View link error:', err);
      showToast.error('Failed to generate view-only link.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleTogglePublic = async () => {
    const newValue = !isPublicState;
    setIsSaving(true);
    try {
      const { campaignService } = await import('../../services/campaignService');
      await campaignService.updateCampaign(campaignId, { is_public: newValue });
      setIsPublicState(newValue);
      if (onTogglePublic) onTogglePublic(newValue);
      showToast.success(newValue ? 'Public link enabled!' : 'Public link disabled!');
    } catch (err: any) {
      console.error(err);
      showToast.error(err?.message ? `Failed to update public link settings: ${err.message}` : 'Failed to update public link settings.');
    } finally {
      setIsSaving(false);
    }
  };

  // Filter: exclude already-added members (from props + locally added)
  const existingUserIds = new Set([
    ...existingMembers.map(m => m.user_id),
    ...addedIds
  ]);
  const unaddedMembers = allMembers.filter(am => !existingUserIds.has(am.id));

  const searchLower = search.toLowerCase().trim();
  let filtered = searchLower
    ? unaddedMembers.filter(m =>
        (m.full_name || '').toLowerCase().includes(searchLower) ||
        (m.email || '').toLowerCase().includes(searchLower)
      )
    : unaddedMembers;

  if (remoteUser && !existingUserIds.has(remoteUser.id)) {
    filtered = [...filtered, remoteUser];
  }

  const isEmail = search.includes('@') && search.includes('.');
  const noResults = !isLoading && !isSearchingRemote && filtered.length === 0;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl w-full max-w-sm flex flex-col overflow-hidden animate-in" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 dark:border-slate-700">
          <div className="flex items-center gap-2">
            <UserPlus size={18} className="text-[#7C6AF2]" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Campaign Members</h2>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg text-slate-400 transition-colors">
            <X size={16} />
          </button>
        </div>

        {/* Tab Selection */}
        <div className="flex border-b border-slate-100 dark:border-slate-700 px-5 bg-slate-50/50 dark:bg-slate-900/10">
          <button
            type="button"
            onClick={() => setActiveTab('add')}
            className={`flex-1 py-2.5 text-xs font-bold border-b-2 text-center transition-colors ${
              activeTab === 'add'
                ? 'border-indigo-600 text-[#7C6AF2] dark:text-[#7C6AF2] dark:border-indigo-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
            }`}
          >
            Add Member
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('current')}
            className={`flex-1 py-2.5 text-xs font-bold border-b-2 text-center transition-colors ${
              activeTab === 'current'
                ? 'border-indigo-600 text-[#7C6AF2] dark:text-[#7C6AF2] dark:border-indigo-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-300'
            }`}
          >
            Current Members ({existingMembers.length})
          </button>
        </div>

        {activeTab === 'add' ? (
          <>
            {/* Search */}
            <div className="px-5 pt-4 pb-2 space-y-3">
              <div className="relative">
                <Search size={16} className="absolute left-3 top-2.5 text-slate-400" />
                <input 
                  autoFocus
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search by name or email..." 
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm outline-none focus:ring-2 focus:ring-[#7C6AF2] transition-shadow text-slate-800 dark:text-slate-200"
                />
              </div>
              <div className="flex items-center justify-between gap-2 text-sm text-slate-600 dark:text-slate-300">
                <span className="font-medium text-xs">Assign Role:</span>
                <CustomSelect 
                  value={selectedRole}
                  onChange={(e) => setSelectedRole(e.target.value)}
                  className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-xs outline-none focus:ring-2 focus:ring-[#7C6AF2]"
                >
                  <option value="editor">Editor (Can edit campaign)</option>
                  <option value="reviewer">Reviewer (Can review tasks)</option>
                  <option value="contributor">Contributor (Can create tasks)</option>
                  <option value="viewer">Viewer (Read-only)</option>
                </CustomSelect>
              </div>
            </div>

            {/* Members List */}
            <div className="px-5 pb-4 max-h-[280px] overflow-y-auto">
              {isLoading ? (
                <div className="py-10 flex justify-center">
                  <Loader2 className="w-5 h-5 animate-spin text-[#7C6AF2]" />
                </div>
              ) : filtered.length > 0 ? (
                <div className="space-y-1 mt-1">
                  {filtered.map(m => (
                    <div key={m.id} className="flex items-center justify-between p-2.5 hover:bg-slate-50 dark:hover:bg-slate-700/50 rounded-xl transition-colors group">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        {m.avatar_url ? (
                          <img src={m.avatar_url} className="w-8 h-8 rounded-full object-cover flex-shrink-0" />
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-[#ECE8FD] text-[#7C6AF2] flex items-center justify-center text-xs font-bold flex-shrink-0">
                            {getInitials(m.full_name || 'U')}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200 truncate">{m.full_name}</p>
                          {m.email && <p className="text-[11px] text-slate-400 truncate">{m.email}</p>}
                        </div>
                      </div>
                      <button 
                        type="button"
                        disabled={isSaving} 
                        onClick={() => handleAdd(m.id)} 
                        className="px-3 py-1.5 bg-[#F4F1FE] dark:bg-indigo-900/30 hover:bg-[#ECE8FD] dark:hover:bg-indigo-800/40 text-[#7C6AF2] font-bold text-xs rounded-lg transition-colors flex-shrink-0 disabled:opacity-50"
                      >
                        {isSaving ? '...' : 'Add'}
                      </button>
                    </div>
                  ))}
                </div>
              ) : noResults ? (
                <div className="text-center py-8">
                  <div className="w-12 h-12 bg-slate-100 dark:bg-slate-700 rounded-full flex items-center justify-center mx-auto mb-3">
                    <Search size={20} className="text-slate-400" />
                  </div>
                  {searchLower ? (
                    <>
                      <p className="text-sm font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        No members found for "{search}"
                      </p>
                      <p className="text-xs text-slate-400 mb-4">
                        {isEmail ? 'This email is not in your workspace yet.' : 'Try searching by email address.'}
                      </p>
                      {isEmail && !generatedLink && (
                        <button 
                          type="button"
                          onClick={handleInviteLink} 
                          disabled={isSaving} 
                          className="px-4 py-2.5 bg-[#18181B] hover:bg-[#27272A] text-white font-semibold text-xs rounded-xl transition-colors inline-flex items-center gap-2 disabled:opacity-50"
                        >
                          <Mail size={14} /> Invite via Link
                        </button>
                      )}
                      {generatedLink && (
                        <div className="bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400 p-3 rounded-xl border border-emerald-100 dark:border-emerald-800 text-xs">
                          <p className="font-bold mb-1">✓ Invite link copied!</p>
                          <p className="text-[10px] text-emerald-600 dark:text-emerald-500 break-all">{generatedLink}</p>
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <p className="text-sm font-semibold text-slate-600 dark:text-slate-300 mb-1">All members added</p>
                      <p className="text-xs text-slate-400">Every workspace member already has access.</p>
                    </>
                  )}
                </div>
              ) : null}
            </div>

            {/* Share View-Only Link Section */}
            <div className="px-5 py-4 border-t border-slate-100 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/10">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-full bg-emerald-100 dark:bg-emerald-900/30 flex items-center justify-center text-emerald-600 flex-shrink-0 mt-0.5">
                  <Link size={16} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-1">
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">Share Read-Only Link</p>
                    <button
                      type="button"
                      onClick={handleTogglePublic}
                      disabled={isSaving}
                      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors disabled:opacity-50 ${isPublicState ? 'bg-[#7C6AF2]' : 'bg-slate-300 dark:bg-slate-600'}`}
                    >
                      <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${isPublicState ? 'translate-x-5' : 'translate-x-1'}`} />
                    </button>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mb-3 leading-relaxed">
                    {isPublicState 
                      ? 'Public link enabled. Anyone with the link can view.' 
                      : 'Generate an invite link. Anyone who joins via this link will only have view access.'}
                  </p>
                  <button 
                    type="button"
                    onClick={handleGenerateViewLink}
                    disabled={isSaving}
                    className="w-full py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-all disabled:opacity-50"
                  >
                    <Link size={14} /> 
                    {viewLinkCopied ? 'Link Copied!' : 'Copy View Link'}
                  </button>
                  {viewLinkCopied && (
                    <p className="text-[10px] text-emerald-600 font-medium text-center mt-2">
                      The link has been copied to your clipboard.
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Footer hint */}
            {!isLoading && unaddedMembers.length > 0 && (
              <div className="px-5 pb-3 pt-1 border-t border-slate-50 dark:border-slate-700/50">
                <p className="text-[10px] text-slate-400 text-center">
                  {unaddedMembers.length} member{unaddedMembers.length !== 1 ? 's' : ''} available to add
                </p>
              </div>
            )}
          </>
        ) : (
          /* Current Members Tab */
          <div className="px-5 py-4 max-h-[340px] overflow-y-auto">
            {existingMembers.length === 0 ? (
              <p className="text-sm text-slate-400 text-center py-8">No individual members added.</p>
            ) : (
              <div className="space-y-1">
                {existingMembers.map(m => {
                  const isOwner = m.role === 'owner';
                  return (
                    <div key={m.id} className="flex items-center justify-between p-2 hover:bg-slate-50 dark:hover:bg-slate-700/50 rounded-xl transition-colors group">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        {m.profiles?.avatar_url ? (
                          <img src={m.profiles.avatar_url} className="w-8 h-8 rounded-full object-cover flex-shrink-0" />
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-[#ECE8FD] text-[#7C6AF2] flex items-center justify-center text-xs font-bold flex-shrink-0">
                            {getInitials(m.profiles?.full_name || 'U')}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200 truncate">{m.profiles?.full_name}</p>
                          <p className="text-[10px] text-slate-400 capitalize truncate">
                            {m.role} • via {m.source || 'manual'}
                          </p>
                        </div>
                      </div>
                      {isOwner ? (
                        <span className="text-xs font-bold text-slate-400 dark:text-slate-500 px-2.5 py-1">Owner</span>
                      ) : (
                        <button 
                          type="button"
                          disabled={isSaving} 
                          onClick={() => handleRemove(m.id)} 
                          className="px-2.5 py-1.5 text-rose-500 hover:text-rose-700 dark:hover:text-rose-400 font-bold text-xs rounded-lg transition-colors flex-shrink-0 disabled:opacity-50"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
