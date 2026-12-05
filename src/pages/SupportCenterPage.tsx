import { CustomSelect } from '../components/ui/CustomSelect';
import { PageSizeOption, PaginationBar, slicePaginated } from '../components/ui/PaginationBar';
import React, { useEffect, useState, useMemo } from 'react';
import { ticketService, SupportTicket } from '../services/ticketService';
import { Loader2, Search, CheckCircle2, AlertTriangle, MessageSquare, Mail, User, Clock, Shield, LifeBuoy, ChevronDown } from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { showToast } from '../lib/toast';
import { PageHeader, PAGE_HEADER_BADGE_CLASS } from '../components/layout/PageShell';
import { SkeletonBlock } from '../components/layout/LoadingSkeleton';

export function SupportCenterPage() {
  const { profile } = useAuthStore();
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [ticketsPage, setTicketsPage] = useState(1);
  const [ticketsPageSize, setTicketsPageSize] = useState<PageSizeOption>(15);

  useEffect(() => {
    fetchTickets();
  }, []);

  const fetchTickets = async () => {
    setLoading(true);
    try {
      const data = await ticketService.getAllTickets();
      setTickets(data);
    } catch (error) {
      console.error("Failed to fetch tickets:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateStatus = async (id: string, status: SupportTicket['status']) => {
    try {
      await ticketService.updateTicketStatus(id, status);
      setTickets(prev => prev.map(t => t.id === id ? { ...t, status } : t));
      if (selectedTicket?.id === id) {
        setSelectedTicket({ ...selectedTicket, status });
      }
    } catch (error) {
      console.error("Failed to update status:", error);
      showToast.error("Failed to update ticket status");
    }
  };

  const filteredTickets = useMemo(() => {
    return tickets.filter(t => {
      const matchSearch = t.ticket_number.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          t.subject.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          t.name.toLowerCase().includes(searchQuery.toLowerCase());
      const matchStatus = filterStatus === 'all' || t.status === filterStatus;
      return matchSearch && matchStatus;
    });
  }, [tickets, searchQuery, filterStatus]);

  useEffect(() => {
    setTicketsPage(1);
  }, [searchQuery, filterStatus]);

  if (!profile?.is_super_admin) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 bg-slate-50 dark:bg-slate-900">
        <Shield size={48} className="text-rose-500 mb-4" />
        <h2 className="text-[18px] font-bold text-[#14151A] dark:text-white">Akses Ditolak</h2>
        <p className="text-[13px] text-[#666D7C] dark:text-slate-400 mt-2">This page is for Super Admins only.</p>
      </div>
    );
  }

  return (
    <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-[#F8F9FB] sm:bg-white dark:bg-slate-950 overflow-hidden relative">
      {/* Crisp .pen Header */}
      <div className="page-command-bar flex-shrink-0 px-4 sm:px-7 pt-4 sm:pt-6 pb-3 z-10 relative">
        <PageHeader
          title="Support Center"
          badge={<span className={PAGE_HEADER_BADGE_CLASS}>{filteredTickets.length}</span>}
          subtitle="Track, prioritize, and resolve customer tickets and SLA queues."
          actionsClassName="page-command-actions flex flex-wrap items-center gap-2 flex-shrink-0 w-full sm:w-auto"
          actions={
            <>
              <div className="relative flex-1 min-w-[180px] md:w-64">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[#949BA8]" size={15} />
                <input 
                  type="text" 
                  placeholder="Search TKT-XXXXXX, name..." 
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full min-h-10 sm:min-h-9 pl-9 pr-3 py-1.5 bg-[#F4F5F7] dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 rounded-[10px] text-[13px] outline-none focus:border-[#7C6AF2] dark:text-white"
                />
              </div>
              <div className="relative">
                <CustomSelect
                  value={filterStatus}
                  onChange={e => setFilterStatus(e.target.value)}
                  className="no-chevron w-full appearance-none min-h-10 sm:min-h-9 pl-3 pr-8 py-1.5 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 rounded-[10px] text-[13px] text-[#14151A] dark:text-white outline-none focus:border-[#7C6AF2]"
                >
                  <option value="all">Semua Status</option>
                  <option value="open">Open</option>
                  <option value="in_progress">In Progress</option>
                  <option value="resolved">Resolved</option>
                </CustomSelect>
                <ChevronDown size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[#666D7C]" />
              </div>
            </>
          }
        />
      </div>
      {/* Main Content Split matching O3PpF */}
      <div className="flex-1 flex overflow-hidden border-t border-[#EAECEF] dark:border-slate-800">
        
        {/* Left List */}
        <div className={`${selectedTicket ? 'hidden md:flex' : 'flex'} w-full md:w-[340px] border-r border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 flex-col overflow-hidden`}>
          {loading ? (
            <div className="flex-1 divide-y divide-[#EAECEF] dark:divide-slate-800" role="status" aria-label="Loading support tickets...">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="p-4 space-y-2">
                  <div className="flex justify-between items-center">
                    <SkeletonBlock className="h-3.5 w-20 rounded" />
                    <SkeletonBlock className="h-4 w-16 rounded-full" />
                  </div>
                  <SkeletonBlock className="h-4 w-4/5 rounded" />
                  <SkeletonBlock className="h-3 w-36 rounded" />
                </div>
              ))}
            </div>
          ) : filteredTickets.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-[#666D7C]">
              <MessageSquare size={32} className="mb-3 text-[#949BA8]" />
              <p className="text-sm font-medium">No support tickets found.</p>
            </div>
          ) : (
            <div className="flex-1 flex flex-col overflow-hidden">
              <div className="flex-1 overflow-y-auto divide-y divide-[#EAECEF] dark:divide-slate-800">
                {slicePaginated(filteredTickets, ticketsPage, ticketsPageSize).map(ticket => (
                  <div 
                    key={ticket.id}
                    onClick={() => setSelectedTicket(ticket)}
                    className={`p-4 cursor-pointer transition-colors hover:bg-[#F8F9FB] dark:hover:bg-slate-800/50 ${selectedTicket?.id === ticket.id ? 'bg-[#F4F1FE]/70 dark:bg-indigo-900/20 border-l-2 border-l-[#7C6AF2]' : ''}`}
                  >
                    <div className="flex justify-between items-start mb-1.5">
                      <span className="text-xs font-mono font-bold text-[#7C6AF2]">{ticket.ticket_number}</span>
                      <StatusBadge status={ticket.status} />
                    </div>
                    <h4 className="text-[13.5px] font-bold text-[#14151A] dark:text-white line-clamp-1">{ticket.subject}</h4>
                    <p className="text-xs text-[#666D7C] mt-1 line-clamp-1">{ticket.name} • {ticket.category}</p>
                  </div>
                ))}
              </div>
              <div className="px-3 pb-2.5 border-t border-[#EAECEF] dark:border-slate-800">
                <PaginationBar
                  totalItems={filteredTickets.length}
                  currentPage={ticketsPage}
                  pageSize={ticketsPageSize}
                  onPageChange={setTicketsPage}
                  onPageSizeChange={setTicketsPageSize}
                  pageSizeOptions={[15, 30, 'all']}
                  itemLabel="tiket"
                />
              </div>
            </div>
          )}
        </div>

        {/* Right Detail Pane */}
        <div className={`${selectedTicket ? 'flex' : 'hidden md:flex'} flex-1 flex-col bg-[#F8F9FB] dark:bg-slate-950 min-w-0`}>
          {selectedTicket ? (
            <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              <button
                type="button"
                onClick={() => setSelectedTicket(null)}
                className="md:hidden mb-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 text-xs font-semibold text-[#14151A] dark:text-slate-200 cursor-pointer"
              >
                ← Back to tickets
              </button>
              <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-7 border border-[#EAECEF] dark:border-slate-800">
                <div className="flex flex-wrap justify-between items-start gap-3 mb-6 pb-5 border-b border-[#EAECEF] dark:border-slate-800">
                  <div>
                    <div className="flex items-center gap-2.5 mb-2">
                      <span className="text-xs font-mono font-bold bg-[#F4F5F7] dark:bg-slate-800 text-[#14151A] dark:text-slate-300 px-2.5 py-1 rounded-lg">{selectedTicket.ticket_number}</span>
                      <StatusBadge status={selectedTicket.status} />
                    </div>
                    <h2 className="text-[18px] sm:text-[19px] font-bold text-[#14151A] dark:text-white">{selectedTicket.subject}</h2>
                    <span className="text-xs text-[#666D7C] flex items-center gap-1 mt-1.5">
                      <Clock size={12} /> {new Date(selectedTicket.created_at).toLocaleString()}
                    </span>
                  </div>
                  
                  {/* Actions */}
                  <div className="flex items-center gap-2">
                    {selectedTicket.status !== 'resolved' && (
                      <button type="button" 
                        onClick={() => handleUpdateStatus(selectedTicket.id, 'resolved')}
                        className="px-3.5 py-2 bg-[#18181B] text-white hover:bg-[#27272A] rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <CheckCircle2 size={14} /> Mark Resolved
                      </button>
                    )}
                    {selectedTicket.status === 'open' && (
                      <button type="button" 
                        onClick={() => handleUpdateStatus(selectedTicket.id, 'in_progress')}
                        className="px-3.5 py-2 bg-[#F4F1FE] text-[#7C6AF2] hover:bg-[#ECE8FD] rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                      >
                        In Progress
                      </button>
                    )}
                  </div>
                </div>

                {/* User Info */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6 bg-[#F8F9FB] dark:bg-slate-800/50 p-4 rounded-xl border border-[#EAECEF] dark:border-slate-800">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-[#F4F1FE] flex items-center justify-center text-[#7C6AF2]">
                      <User size={16} />
                    </div>
                    <div>
                      <p className="text-[11px] text-[#949BA8] uppercase tracking-wider font-bold">Reporter</p>
                      <p className="text-sm font-semibold text-[#14151A] dark:text-white">{selectedTicket.name}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-[#DCFCE7] flex items-center justify-center text-[#16A34A]">
                      <Mail size={16} />
                    </div>
                    <div>
                      <p className="text-[11px] text-[#949BA8] uppercase tracking-wider font-bold">Email</p>
                      <p className="text-sm font-semibold text-[#14151A] dark:text-white">{selectedTicket.email}</p>
                    </div>
                  </div>
                </div>

                {/* Message Body */}
                <div>
                  <h4 className="text-[11px] font-bold text-[#949BA8] mb-2 uppercase tracking-wider">Message Details</h4>
                  <div className="bg-[#F8F9FB] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-xl p-4 text-sm text-[#14151A] dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                    {selectedTicket.message}
                  </div>
                </div>

              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-[#949BA8]">
              <MessageSquare size={40} className="mb-3 opacity-30" />
              <p className="text-sm">Select a ticket on the left to view its details.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  let color = 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300';
  let label = 'Open';
  
  if (status === 'in_progress') { color = 'bg-[#F4F1FE] dark:bg-indigo-950/50 text-[#7C6AF2] dark:text-indigo-300'; label = 'In Progress'; }
  if (status === 'resolved') { color = 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'; label = 'Resolved'; }
  if (status === 'closed') { color = 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400'; label = 'Closed'; }
  
  return (
    <span className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold tracking-wider ${color}`}>
      {label}
    </span>
  );
}

const LifeBuoyIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-[#7C6AF2]"><circle cx="12" cy="12" r="10"></circle><circle cx="12" cy="12" r="4"></circle><line x1="4.93" y1="4.93" x2="9.17" y2="9.17"></line><line x1="14.83" y1="14.83" x2="19.07" y2="19.07"></line><line x1="14.83" y1="9.17" x2="19.07" y2="4.93"></line><line x1="14.83" y1="9.17" x2="18.36" y2="5.64"></line><line x1="4.93" y1="19.07" x2="9.17" y2="14.83"></line></svg>;
