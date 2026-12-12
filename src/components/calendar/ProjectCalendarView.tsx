import { CustomSelect } from '../ui/CustomSelect';
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  format, 
  startOfMonth, 
  endOfMonth, 
  eachDayOfInterval, 
  startOfWeek, 
  endOfWeek, 
  isSameMonth, 
  isSameDay, 
  addMonths, 
  subMonths, 
  parseISO 
} from 'date-fns';
import { ChevronLeft, ChevronRight, Plus, Calendar as CalendarIcon, Loader2, Video } from 'lucide-react';
import { useAppStore } from '../../store/appStore';
import { useAuthStore } from '../../store/authStore';
import { taskService } from '../../services/taskService';
import { profileService } from '../../services/profileService';
import { meetingService, Meeting } from '../../services/meetingService';
import { Task, UserProfile } from '../../types';
import { ProjectSubViewSkeleton } from '../layout/LoadingSkeleton';
import { useIsPhone } from '../ui/MobileSheetLayer';

interface ProjectCalendarViewProps {
  projectId: string;
  filterText?: string;
}

const getChannelColor = (channel?: string) => {
  switch (channel) {
    case 'Instagram': return 'bg-pink-100 text-pink-700 dark:bg-pink-500/10 dark:text-pink-400 border-pink-200 dark:border-pink-500/20';
    case 'TikTok': return 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700';
    case 'YouTube': return 'bg-red-100 text-red-700 dark:bg-red-500/10 dark:text-red-400 border-red-200 dark:border-red-500/20';
    case 'Website': return 'bg-[#F4F1FE] text-[#7C6AF2] dark:bg-violet-500/10 dark:text-violet-400 border-[#E5DEFC] dark:border-violet-500/20';
    case 'Press Release': return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400 border-emerald-200 dark:border-emerald-500/20';
    case 'WhatsApp Channel': return 'bg-green-100 text-green-700 dark:bg-green-500/10 dark:text-green-400 border-green-200 dark:border-green-500/20';
    case 'Newsletter': return 'bg-orange-100 text-orange-700 dark:bg-orange-500/10 dark:text-orange-400 border-orange-200 dark:border-orange-500/20';
    default: return 'bg-[#ECE8FD] text-[#7C6AF2] dark:bg-[#7C6AF2]/10 dark:text-[#7C6AF2] border-[#E5DEFC] dark:border-[#7C6AF2]/20';
  }
};

export function ProjectCalendarView({ projectId, filterText = '' }: ProjectCalendarViewProps) {
  const navigate = useNavigate();
  const { setSelectedTask } = useAppStore();
  const { workspace: authWorkspace } = useAuthStore();
  
  const [tasks, setTasks] = useState<Task[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [currentDate, setCurrentDate] = useState(new Date());
  const isPhone = useIsPhone();
  // Phones show dots in each cell and list the tapped day's items in an agenda panel below the grid.
  const [agendaDay, setAgendaDay] = useState<Date | null>(new Date());
  
  // Filters
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [channelFilter, setChannelFilter] = useState<string>('All');

  useEffect(() => {
    const fetchTasks = async () => {
      setIsLoading(true);
      try {
        const [data, usersData, meetingsData] = await Promise.all([
           taskService.listTasksByCampaign(projectId),
           profileService.getProfiles(),
           meetingService.listMeetingsByContext('campaign', projectId)
        ]);
        setTasks(data);
        setUsers(usersData);
        setMeetings(meetingsData || []);
      } catch (err) {
        console.error(err);
      } finally {
        setIsLoading(false);
      }
    };
    fetchTasks();

    const handleCreated = (e: CustomEvent) => {
       if (e.detail.projectId === projectId) fetchTasks();
    };
    document.addEventListener('task-created', handleCreated as EventListener);
    return () => {
       document.removeEventListener('task-created', handleCreated as EventListener);
    }
  }, [projectId]);

  const monthStart = startOfMonth(currentDate);
  const monthEnd = endOfMonth(monthStart);
  const startDate = startOfWeek(monthStart);
  const endDate = endOfWeek(monthEnd);

  const dateFormat = "MMMM yyyy";
  const days = eachDayOfInterval({ start: startDate, end: endDate });

  const nextMonth = () => setCurrentDate(addMonths(currentDate, 1));
  const prevMonth = () => setCurrentDate(subMonths(currentDate, 1));
  const today = () => setCurrentDate(new Date());

  const handleEmptyDateClick = (date: Date) => {
    document.dispatchEvent(
      new CustomEvent('open-create-task', { 
        detail: { 
          projectId, 
          dueDate: format(date, "yyyy-MM-dd") 
        } 
      })
    );
  };

  const filteredTasks = tasks.filter(t => {
     let match = true;
     if (filterText) {
        const text = filterText.toLowerCase().trim();
        const titleMatch = t.title.toLowerCase().includes(text);
        const descMatch = (t.description || '').toLowerCase().includes(text);
        const channelMatch = (t.channel || '').toLowerCase().includes(text);
        if (!titleMatch && !descMatch && !channelMatch) match = false;
     }
     if (statusFilter !== 'All') {
        const normStatus = (t.status || '').toLowerCase().trim();
        const normFilter = statusFilter.toLowerCase().trim();
        if (normStatus !== normFilter) match = false;
     }
     if (channelFilter !== 'All') {
        const normChan = (t.channel || '').toLowerCase().trim();
        const normFilter = channelFilter.toLowerCase().trim();
        if (normChan !== normFilter) match = false;
     }
     return match;
  });

  const DEFAULT_CHANNELS = ['Instagram', 'TikTok', 'YouTube', 'Website', 'Press Release', 'WhatsApp Channel', 'Newsletter'];
  const channels = Array.from(new Set([...DEFAULT_CHANNELS, ...tasks.map(t => t.channel).filter(Boolean)])) as string[];

  const DEFAULT_STATUSES: string[] = ['Idea', 'Draft', 'In Design', 'In Review', 'Needs Revision', 'Approved', 'Scheduled', 'Published', 'Archived'];
  const statuses = Array.from(new Set([...DEFAULT_STATUSES, ...tasks.map(t => t.status).filter(Boolean)])) as string[];

  if (isLoading) {
    return <ProjectSubViewSkeleton mode="calendar" label="Loading calendar view..." />;
  }

  return (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 overflow-hidden">
      {/* Calendar Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4 px-3 sm:px-7 py-3.5 sm:py-4 border-b border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2.5 sm:gap-4">
          <h2 className="text-[17px] sm:text-[18px] font-bold text-[#14151A] dark:text-white min-w-0">
            {format(currentDate, dateFormat)}
          </h2>
          <div className="flex items-center gap-1 bg-[#F4F5F7] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 p-1 rounded-xl">
            <button type="button" onClick={prevMonth} className="p-1.5 hover:bg-white dark:hover:bg-slate-700 rounded-lg text-[#666D7C] dark:text-slate-300 transition-colors cursor-pointer">
              <ChevronLeft size={16} />
            </button>
            <button type="button" onClick={today} className="px-3 py-1 text-xs font-semibold hover:bg-white dark:hover:bg-slate-700 rounded-lg text-[#14151A] dark:text-slate-200 transition-colors cursor-pointer">
              Today
            </button>
            <button type="button" onClick={nextMonth} className="p-1.5 hover:bg-white dark:hover:bg-slate-700 rounded-lg text-[#666D7C] dark:text-slate-300 transition-colors cursor-pointer">
              <ChevronRight size={16} />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <CustomSelect 
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value)}
            className="min-h-9 px-3 py-1.5 text-[13px] bg-white dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-[10px] outline-none focus:border-[#7C6AF2] text-[#14151A] dark:text-slate-200 cursor-pointer font-medium"
          >
             <option value="All">All Channels</option>
             {channels.map(c => <option key={c} value={c}>{c}</option>)}
          </CustomSelect>
          <CustomSelect 
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="min-h-9 px-3 py-1.5 text-[13px] bg-white dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-[10px] outline-none focus:border-[#7C6AF2] text-[#14151A] dark:text-slate-200 cursor-pointer font-medium"
          >
             <option value="All">All Statuses</option>
             {statuses.map(s => <option key={s} value={s}>{s}</option>)}
          </CustomSelect>
        </div>
      </div>

      {/* Calendar Grid */}
      <div className="flex-1 flex flex-col overflow-hidden relative">
        {filteredTasks.filter(t => t.due_date).length === 0 && (
          <div className="absolute inset-0 z-10 flex items-center justify-center p-4 bg-white/60 dark:bg-slate-900/60 backdrop-blur-[1px] pointer-events-none">
             <div className="bg-white dark:bg-slate-800 p-5 sm:p-6 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 text-center w-full max-w-sm pointer-events-auto">
                <div className="w-12 h-12 bg-[#F4F1FE] dark:bg-[#7C6AF2]/10 text-[#7C6AF2] dark:text-[#7C6AF2] rounded-full flex items-center justify-center mx-auto mb-4">
                   <CalendarIcon size={24} />
                </div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-2">
                  {(statusFilter !== 'All' || channelFilter !== 'All') ? 'No Matching Content' : 'No Scheduled Content'}
                </h3>
                <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">
                  {(statusFilter !== 'All' || channelFilter !== 'All') 
                    ? `No content found matching status "${statusFilter !== 'All' ? statusFilter : channelFilter}".`
                    : 'There is no content scheduled for this campaign yet. Click any date on the calendar to schedule new content.'
                  }
                </p>
                {(statusFilter !== 'All' || channelFilter !== 'All') && (
                  <button 
                    type="button" 
                    onClick={() => { setStatusFilter('All'); setChannelFilter('All'); }}
                    className="px-4 py-2 text-xs font-bold text-[#7C6AF2] bg-[#F4F1FE] hover:bg-[#ECE8FD] dark:bg-indigo-900/40 dark:text-indigo-300 rounded-xl transition-colors cursor-pointer"
                  >
                    Reset Filters
                  </button>
                )}
             </div>
          </div>
        )}
        <div className="flex-1 min-h-0 overflow-x-auto overflow-y-auto">
          <div className="sm:min-w-[700px] flex flex-col sm:h-full">
            {/* Days of week header */}
        <div className="grid grid-cols-7 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 text-center text-xs font-semibold text-slate-500 dark:text-slate-400 py-2.5 sm:py-3">
          <div><span className="hidden sm:inline">Sun</span><span className="sm:hidden">S</span></div>
          <div><span className="hidden sm:inline">Mon</span><span className="sm:hidden">M</span></div>
          <div><span className="hidden sm:inline">Tue</span><span className="sm:hidden">T</span></div>
          <div><span className="hidden sm:inline">Wed</span><span className="sm:hidden">W</span></div>
          <div><span className="hidden sm:inline">Thu</span><span className="sm:hidden">T</span></div>
          <div><span className="hidden sm:inline">Fri</span><span className="sm:hidden">F</span></div>
          <div><span className="hidden sm:inline">Sat</span><span className="sm:hidden">S</span></div>
        </div>

        {/* Days grid */}
        <div className="flex-1 min-h-0 grid grid-cols-7 auto-rows-[minmax(52px,1fr)] sm:auto-rows-[minmax(92px,1fr)] sm:overflow-y-auto">
          {days.map((day, i) => {
            const isCurrentMonth = isSameMonth(day, monthStart);
            const isTodayDate = isSameDay(day, new Date());
            
            const dayTasks = filteredTasks.filter(t => t.due_date && isSameDay(parseISO(t.due_date), day));
            const dayMeetings = meetings.filter(m => m.start_time && isSameDay(parseISO(m.start_time), day));
            
            return (
              <div 
                key={day.toString()} 
                onClick={(e) => {
                  if (isPhone) {
                    setAgendaDay(day);
                    return;
                  }
                  if (e.target === e.currentTarget || (e.target as HTMLElement).classList.contains('day-empty-area')) {
                     handleEmptyDateClick(day);
                  }
                }}
                className={`flex flex-col overflow-hidden min-h-[52px] sm:min-h-[120px] p-1 sm:p-2 border-r border-b border-slate-100 dark:border-slate-800 transition-colors cursor-pointer group hover:bg-slate-50/80 dark:hover:bg-slate-800/30 ${
                  !isCurrentMonth ? 'bg-slate-50/50 dark:bg-slate-900/50' : 'bg-white dark:bg-slate-900'
                } ${isPhone && agendaDay && isSameDay(day, agendaDay) ? 'ring-2 ring-inset ring-[#7C6AF2]' : ''}`}
              >
                <div className="flex items-center justify-center sm:justify-between mb-0.5 sm:mb-2 flex-shrink-0">
                  <div className={`w-6 h-6 sm:w-7 sm:h-7 flex items-center justify-center rounded-full text-xs sm:text-sm ${
                    isTodayDate 
                      ? 'bg-[#18181B] dark:bg-[#7C6AF2] text-white font-bold' 
                      : !isCurrentMonth 
                        ? 'text-[#949BA8] dark:text-slate-500 cursor-pointer pointer-events-none'
                        : 'text-[#14151A] dark:text-slate-300 font-medium cursor-pointer pointer-events-none'
                  }`}>
                    {format(day, 'd')}
                  </div>
                  <button type="button" onClick={() => handleEmptyDateClick(day)} aria-label={`Tambah task ${format(day, 'd MMM')}`} className="day-empty-area hidden sm:flex w-5 h-5 sm:w-6 sm:h-6 rounded-md hover:bg-[#F4F1FE] text-[#7C6AF2] dark:hover:bg-slate-700 flex items-center justify-center opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity">
                     <Plus size={12} className="pointer-events-none" />
                  </button>
                </div>
                
                {(dayTasks.length > 0 || dayMeetings.length > 0) && (
                  <div className="sm:hidden flex flex-wrap justify-center gap-0.5 px-0.5" aria-label={`${dayTasks.length + dayMeetings.length} jadwal`}>
                    {dayMeetings.slice(0, 2).map((m) => <span key={m.id} className="w-1.5 h-1.5 rounded-full bg-purple-500" />)}
                    {dayTasks.slice(0, 4 - Math.min(dayMeetings.length, 2)).map((t) => (
                      <span
                        key={t.id}
                        className={`w-1.5 h-1.5 rounded-full ${
                          t.status === 'Approved' || t.status === 'Published' ? 'bg-emerald-500' : t.status === 'In Review' ? 'bg-[#F59E0B]' : 'bg-[#7C6AF2]'
                        }`}
                      />
                    ))}
                    {dayTasks.length + dayMeetings.length > 4 && <span className="text-[9px] leading-none text-[#666D7C] self-center">+</span>}
                  </div>
                )}

                <div className="hidden sm:block space-y-1 day-empty-area flex-1 overflow-y-auto min-h-0 scrollbar-thin scrollbar-thumb-slate-200 dark:scrollbar-thumb-slate-700 pr-0.5 pb-1">
                  {dayMeetings.map(meeting => (
                    <div 
                      key={meeting.id}
                      onClick={(e) => { 
                        e.stopPropagation(); 
                        navigate(`/chat?meeting=${meeting.id}`);
                      }}
                      className="px-1.5 py-1 rounded-md border text-[10px] sm:text-xs cursor-pointer truncate transition-transform hover:-translate-y-px hover:shadow-sm flex flex-col gap-0.5 sm:gap-1 bg-purple-50 text-purple-750 dark:bg-purple-950/20 dark:text-purple-400 border-purple-200 dark:border-purple-900/30 font-semibold"
                    >
                      <div className="flex items-center gap-1 sm:gap-1.5 truncate">
                        <Video size={10} className="shrink-0" />
                        <span className="truncate flex-1">{meeting.title}</span>
                      </div>
                      <div className="hidden sm:flex items-center justify-between text-[9px] pl-3.5 opacity-85">
                        <span>{format(parseISO(meeting.start_time), 'p')}</span>
                      </div>
                    </div>
                  ))}

                  {dayTasks.map(task => {
                    const assignee = users.find(u => u.id === task.assignee_id);
                    const initials = assignee?.full_name ? assignee.full_name.substring(0, 2).toUpperCase() : assignee?.email ? assignee.email.substring(0, 2).toUpperCase() : '';
                    return (
                    <div 
                      key={task.id}
                      onClick={(e) => { e.stopPropagation(); setSelectedTask(task.id); }}
                      className={`px-1.5 py-1 rounded-md border text-[10px] sm:text-xs cursor-pointer truncate transition-transform hover:-translate-y-px hover:shadow-sm flex flex-col gap-0.5 sm:gap-1 ${getChannelColor(task.channel)}`}
                    >
                      <div className="flex items-center gap-1 sm:gap-1.5 truncate">
                         {task.status === 'Approved' || task.status === 'Published' 
                            ? <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 flex-shrink-0" />
                            : task.status === 'In Review'
                            ? <div className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] flex-shrink-0" />
                            : <div className="w-1.5 h-1.5 rounded-full bg-current opacity-40 flex-shrink-0" />
                         }
                         <span className="font-semibold truncate flex-1">{task.title}</span>
                      </div>
                      <div className="hidden sm:flex items-center justify-between text-[9px] opacity-85 pl-3">
                         <span className="truncate">{task.channel || task.status}</span>
                         {initials && (
                            <div className="w-3.5 h-3.5 rounded-full bg-white/50 dark:bg-black/20 flex items-center justify-center text-[7px] font-bold border border-current ml-1 flex-shrink-0">
                               {initials}
                            </div>
                         )}
                      </div>
                    </div>
                  )})}
                </div>
              </div>
            );
          })}
        </div>
          </div>

          {/* Phone agenda: items of the tapped day */}
          {isPhone && (
            <div className="sm:hidden px-3 py-3 border-t border-[#EAECEF] dark:border-slate-800" data-testid="calendar-agenda">
              {agendaDay ? (() => {
                const agendaTasks = filteredTasks.filter((t) => t.due_date && isSameDay(parseISO(t.due_date), agendaDay));
                const agendaMeetings = meetings.filter((m) => m.start_time && isSameDay(parseISO(m.start_time), agendaDay));
                return (
                  <>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <h3 className="text-[13px] font-bold text-[#14151A] dark:text-white">{format(agendaDay, 'EEEE, d MMM yyyy')}</h3>
                      <button
                        type="button"
                        onClick={() => handleEmptyDateClick(agendaDay)}
                        className="touch-hit inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-[#18181B] text-white text-[12px] font-semibold cursor-pointer"
                      >
                        <Plus size={13} /> Task
                      </button>
                    </div>
                    {agendaTasks.length === 0 && agendaMeetings.length === 0 ? (
                      <p className="text-[12.5px] text-[#666D7C] dark:text-slate-400 py-2">Belum ada jadwal di tanggal ini.</p>
                    ) : (
                      <ul className="space-y-1.5">
                        {agendaMeetings.map((m) => (
                          <li key={m.id}>
                            <button
                              type="button"
                              onClick={() => navigate(`/chat?meeting=${m.id}`)}
                              className="w-full min-h-11 flex items-center gap-2 px-3 py-2 rounded-xl border border-purple-200 bg-purple-50 text-purple-700 dark:bg-purple-950/20 dark:text-purple-300 dark:border-purple-900/30 text-left cursor-pointer"
                            >
                              <Video size={14} className="shrink-0" />
                              <span className="flex-1 min-w-0 truncate text-[13px] font-semibold">{m.title}</span>
                              <span className="text-[11px] opacity-80">{format(parseISO(m.start_time), 'p')}</span>
                            </button>
                          </li>
                        ))}
                        {agendaTasks.map((task) => (
                          <li key={task.id}>
                            <button
                              type="button"
                              onClick={() => setSelectedTask(task.id)}
                              className={`w-full min-h-11 flex items-center gap-2 px-3 py-2 rounded-xl border text-left cursor-pointer ${getChannelColor(task.channel)}`}
                            >
                              <span className="flex-1 min-w-0 truncate text-[13px] font-semibold">{task.title}</span>
                              <span className="text-[11px] opacity-80 shrink-0">{task.channel || task.status}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                );
              })() : (
                <p className="text-[12.5px] text-[#666D7C] dark:text-slate-400">Ketuk tanggal untuk melihat jadwalnya.</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
