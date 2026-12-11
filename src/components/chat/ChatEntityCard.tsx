import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  Calendar,
  CheckCircle,
  Clock,
  ExternalLink,
  Loader2,
  MapPin,
  Video,
} from 'lucide-react';
import { useAppStore } from '../../store/appStore';
import { chatContextService } from '../../services/chatContextService';
import { meetingService } from '../../services/meetingService';
import { showToast } from '../../lib/toast';
import { safeFormat } from './chatDateHelpers';

export interface EntityCardProps {
  entityType: string;
  entityId: string;
  activeWorkspace?: unknown;
  currentUserId: string | null;
  isOwn?: boolean;
}

export function EntityCard({
  entityType,
  entityId,
  currentUserId,
  isOwn = false,
}: EntityCardProps) {
  const cardBg = isOwn
    ? 'bg-[#F4F1FE] dark:bg-indigo-950/30 border-[#E5DEFC] dark:border-indigo-800/50'
    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800';
  const cardText = isOwn ? 'text-[#14151A] dark:text-indigo-100' : 'text-slate-900 dark:text-white';
  const dividerColor = isOwn
    ? 'border-[#EAE6FE] dark:border-indigo-900/50'
    : 'border-slate-100 dark:border-slate-800';
  const { setSelectedTask } = useAppStore();
  const [isLoading, setIsLoading] = useState(true);
  const [entity, setEntity] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [rsvpStatus, setRsvpStatus] = useState<string>('pending');
  const [participantCount, setParticipantCount] = useState(0);

  const loadEntity = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await chatContextService.getMessageLinkedEntity(entityType, entityId);
      if (!data) {
        setError('You do not have access to this item.');
        setEntity(null);
      } else {
        setEntity(data);
        if (entityType === 'meeting') {
          const meetingData = await meetingService.getMeeting(entityId);
          if (meetingData) {
            setEntity(meetingData);
            setParticipantCount(meetingData.participants?.length || 0);
            const selfPart = meetingData.participants?.find((p) => p.user_id === currentUserId);
            setRsvpStatus(selfPart?.response_status || 'pending');
          }
        }
      }
    } catch (err) {
      console.error(err);
      setError('You do not have access to this item.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadEntity();
  }, [entityType, entityId, currentUserId]);

  const handleRSVP = async (response: 'accepted' | 'tentative' | 'declined') => {
    try {
      await meetingService.updateParticipantResponse(entityId, response);
      showToast.success(`RSVP updated to ${response}`);
      void loadEntity();
    } catch (err) {
      console.error(err);
      showToast.error('Failed to update RSVP.');
    }
  };

  if (isLoading) {
    return (
      <div className="mt-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex items-center justify-center w-full max-w-[260px]">
        <Loader2 size={14} className="animate-spin text-[#7C6AF2] mr-2" />
        <span className="text-xs text-slate-500">Loading details...</span>
      </div>
    );
  }

  if (error || !entity) {
    return (
      <div className="mt-2 bg-rose-50 dark:bg-rose-950/20 border border-rose-150 dark:border-rose-900/40 rounded-xl p-3 flex items-center gap-2 text-rose-700 dark:text-rose-400 w-full max-w-[260px]">
        <AlertTriangle size={14} className="shrink-0" />
        <span className="text-xs font-medium">{error || 'Item is unavailable.'}</span>
      </div>
    );
  }

  const getStatusColor = (status: string) => {
    switch (status?.toLowerCase()) {
      case 'published':
      case 'approved':
      case 'completed':
        return 'bg-emerald-100 text-emerald-850 dark:bg-emerald-950/40 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/40';
      case 'planning':
      case 'idea':
        return 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-350 border border-slate-200 dark:border-slate-700';
      default:
        return 'bg-amber-100 text-amber-850 dark:bg-amber-950/40 dark:text-amber-400 border border-[#FED7AA] dark:border-amber-900/40';
    }
  };

  if (entityType === 'campaign') {
    return (
      <div className={`mt-2 border rounded-2xl p-4 shadow-sm text-left max-w-sm ${cardBg} ${cardText}`}>
        <div className="flex items-center gap-2 mb-2">
          <Briefcase size={16} className="text-[#7C6AF2] shrink-0" />
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Campaign</span>
        </div>
        <h4 className="font-bold text-sm truncate mb-1.5 text-slate-950 dark:text-white">{entity.name}</h4>
        <div className="flex flex-wrap gap-2 mb-3">
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${getStatusColor(entity.status)}`}>
            {entity.status}
          </span>
          {entity.health && (
            <span className="px-2 py-0.5 rounded-full text-[10px] bg-[#F4F1FE] text-[#7C6AF2] dark:bg-indigo-950/30 dark:text-[#7C6AF2] font-semibold border border-[#EAE6FE] dark:border-indigo-900/35">
              {entity.health}
            </span>
          )}
        </div>

        {entity.progress !== undefined && (
          <div className="mb-3">
            <div className="flex justify-between text-[10px] text-slate-400 mb-1 font-semibold">
              <span>Progress</span>
              <span>{Math.round(entity.progress)}%</span>
            </div>
            <div className="w-full bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden">
              <div className="bg-indigo-650 h-full rounded-full transition-all duration-350" style={{ width: `${entity.progress}%` }} />
            </div>
          </div>
        )}

        <div className={`flex justify-between items-center text-[10px] text-slate-400 font-medium pt-2 border-t ${dividerColor}`}>
          <span>Due: {safeFormat(entity.due_date, 'PP')}</span>
          <a
            href={`/projects/${entity.id}`}
            className="px-2.5 py-1 bg-[#F4F1FE] text-indigo-650 hover:bg-[#ECE8FD] dark:bg-indigo-950/40 dark:text-[#7C6AF2] dark:hover:bg-indigo-900/40 rounded-lg text-[10px] font-bold transition-all flex items-center gap-1 border border-[#EAE6FE] dark:border-indigo-900/20"
          >
            Open <ExternalLink size={10} />
          </a>
        </div>
      </div>
    );
  }

  if (entityType === 'media_program') {
    return (
      <div className={`mt-2 border rounded-2xl p-4 shadow-sm text-left max-w-sm ${cardBg} ${cardText}`}>
        <div className="flex items-center gap-2 mb-2">
          <Calendar size={16} className="text-violet-500 shrink-0" />
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Media Program</span>
        </div>
        <h4 className="font-bold text-sm truncate mb-1.5 text-slate-950 dark:text-white">{entity.name}</h4>
        <div className="flex gap-2 mb-3">
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${getStatusColor(entity.status)}`}>
            {entity.status}
          </span>
          {entity.health && (
            <span className="px-2 py-0.5 rounded-full text-[10px] bg-[#F4F1FE] text-[#7C6AF2] dark:bg-indigo-950/30 dark:text-[#7C6AF2] font-semibold border border-[#EAE6FE] dark:border-indigo-900/35">
              {entity.health}
            </span>
          )}
        </div>

        {entity.progress !== undefined && (
          <div className="mb-3">
            <div className="flex justify-between text-[10px] text-slate-400 mb-1 font-semibold">
              <span>Progress</span>
              <span>{Math.round(entity.progress)}%</span>
            </div>
            <div className="w-full bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden">
              <div className="bg-indigo-650 h-full rounded-full transition-all duration-350" style={{ width: `${entity.progress}%` }} />
            </div>
          </div>
        )}

        <div className={`flex justify-between items-center text-[10px] text-slate-400 font-medium pt-2 border-t ${dividerColor}`}>
          <span>Due: {safeFormat(entity.due_date, 'PP')}</span>
          <a
            href="/portfolios"
            className="px-2.5 py-1 bg-[#F4F1FE] text-indigo-650 hover:bg-[#ECE8FD] dark:bg-indigo-950/40 dark:text-[#7C6AF2] dark:hover:bg-indigo-900/40 rounded-lg text-[10px] font-bold transition-all flex items-center gap-1 border border-[#EAE6FE] dark:border-indigo-900/20"
          >
            Open <ExternalLink size={10} />
          </a>
        </div>
      </div>
    );
  }

  if (entityType === 'task') {
    return (
      <div className={`mt-2 border rounded-2xl p-4 shadow-sm text-left max-w-sm ${cardBg} ${cardText}`}>
        <div className="flex items-center gap-2 mb-2">
          <CheckCircle size={16} className="text-emerald-500 shrink-0" />
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Task / Assignment</span>
        </div>
        <h4 className="font-bold text-sm truncate mb-1.5 text-slate-950 dark:text-white">{entity.title}</h4>
        <div className="flex gap-2 mb-3">
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${getStatusColor(entity.status)}`}>
            {entity.status}
          </span>
          {entity.priority && (
            <span className="px-2 py-0.5 rounded-full text-[10px] bg-red-50 text-red-700 dark:bg-red-950/30 dark:text-red-400 font-semibold border border-red-100 dark:border-red-900/35">
              {entity.priority}
            </span>
          )}
        </div>

        <div className={`flex justify-between items-center text-[10px] text-slate-400 font-medium pt-2 border-t ${dividerColor}`}>
          <span>Due: {safeFormat(entity.due_date, 'PP')}</span>
          <button
            type="button"
            onClick={() => setSelectedTask(entity.id)}
            className="px-2.5 py-1 bg-[#F4F1FE] text-indigo-650 hover:bg-[#ECE8FD] dark:bg-indigo-950/40 dark:text-[#7C6AF2] dark:hover:bg-indigo-900/40 rounded-lg text-[10px] font-bold transition-all flex items-center gap-1 border border-[#EAE6FE] dark:border-indigo-900/20 cursor-pointer"
          >
            Open <ExternalLink size={10} />
          </button>
        </div>
      </div>
    );
  }

  if (entityType === 'meeting') {
    const isCancelled = entity.status === 'cancelled';
    return (
      <div className={`mt-2 border rounded-2xl p-4 shadow-sm text-left max-w-sm ${cardBg} ${cardText}`}>
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <Video size={16} className={`${isCancelled ? 'text-slate-400' : 'text-purple-500'} shrink-0`} />
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Meeting</span>
          </div>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
              isCancelled
                ? 'bg-red-50 text-red-700 border border-red-200 dark:bg-red-950/30 dark:text-red-400'
                : 'bg-purple-50 text-purple-700 border border-purple-100 dark:bg-purple-950/30 dark:text-purple-400'
            }`}
          >
            {entity.status}
          </span>
        </div>
        <h4 className={`font-bold text-sm truncate mb-2 text-slate-950 dark:text-white ${isCancelled ? 'line-through text-slate-500' : ''}`}>
          {entity.title}
        </h4>

        <div className="space-y-1.5 mb-4 text-xs font-medium text-slate-600 dark:text-slate-350">
          <div className="flex items-center gap-1.5">
            <Clock size={13} className="text-slate-400 shrink-0" />
            <span>{safeFormat(entity.start_time, 'PPp')}</span>
          </div>
          {entity.location && (
            <div className="flex items-center gap-1.5">
              <MapPin size={13} className="text-slate-400 shrink-0" />
              <span className="truncate">{entity.location}</span>
            </div>
          )}
          {entity.agenda && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/50 p-2 rounded-lg border border-slate-100 dark:border-slate-800 mt-2 italic">
              Agenda: {entity.agenda}
            </p>
          )}
        </div>

        {!isCancelled && (
          <div className={`space-y-3 pt-3 border-t ${dividerColor}`}>
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
              <span>Attending?</span>
              <span className="text-[10px] text-slate-400 font-semibold">
                {participantCount} guest{participantCount !== 1 ? 's' : ''}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={() => handleRSVP('accepted')}
                className={`py-1 text-[10px] font-bold rounded-lg border transition-all cursor-pointer ${
                  rsvpStatus === 'accepted'
                    ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                Accept
              </button>
              <button
                type="button"
                onClick={() => handleRSVP('tentative')}
                className={`py-1 text-[10px] font-bold rounded-lg border transition-all cursor-pointer ${
                  rsvpStatus === 'tentative'
                    ? 'bg-[#F59E0B] border-[#F59E0B] text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                Maybe
              </button>
              <button
                type="button"
                onClick={() => handleRSVP('declined')}
                className={`py-1 text-[10px] font-bold rounded-lg border transition-all cursor-pointer ${
                  rsvpStatus === 'declined'
                    ? 'bg-rose-600 border-rose-600 text-white shadow-sm'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                Decline
              </button>
            </div>
          </div>
        )}

        {entity.meeting_url && !isCancelled && (
          <div className="mt-3">
            <a
              href={entity.meeting_url}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-2 bg-[#18181B] hover:bg-[#27272A] text-white rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1 cursor-pointer"
            >
              Join <ExternalLink size={12} />
            </a>
          </div>
        )}
      </div>
    );
  }

  return null;
}
