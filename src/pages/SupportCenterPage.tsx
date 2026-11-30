import React, { useEffect, useState, useMemo } from 'react';
import { ticketService, SupportTicket } from '../services/ticketService';
import { Loader2, Search, CheckCircle2, AlertTriangle, MessageSquare, Mail, User, Clock, Shield, LifeBuoy } from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { showToast } from '../lib/toast';

export function SupportCenterPage() {
  const { profile } = useAuthStore();
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);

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

  if (!profile?.is_super_admin) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 bg-slate-50 dark:bg-slate-900">
        <Shield size={48} className="text-rose-500 mb-4" />
        <h2 className="text-2xl font-bold text-slate-800 dark:text-white">Akses Ditolak</h2>
        <p className="text-slate-500 dark:text-slate-400 mt-2">This page is for Super Admins only.</p>
      </div>
    );
  }

  return (
    <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-slate-50 dark:bg-slate-900/40 overflow-hidden relative">
      {/* Header */}
      <div className="page-command-bar flex-shrink-0 px-4 sm:px-6 py-4 sm:py-6 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 z-10 relative">
        <div className="page-command-title">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
            <div className="w-9 h-9 bg-indigo-600 rounded-xl flex items-center justify-center shadow-sm shadow-indigo-500/20">
              <LifeBuoy size={18} className="text-white" />
            </div>
            Support Center
          </h1>
          <p className="text-slate-500 text-xs mt-1.5 ml-[46px]">
            Manage customer support tickets and system reports.
          </p>
        </div>
        <div className="page-command-actions flex items-center gap-2 flex-shrink-0 w-full sm:w-auto justify-between sm:justify-start">
            <div className="relative flex-1 md:w-64">
              <Search className="absolute left-3 top-2.5 text-slate-400" size={16} />
              <input 
                type="text" 
                placeholder="Search TKT-XXXXXX, name..." 
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2 bg-slate-100 dark:bg-slate-900 border-0 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 dark:text-white"
              />
            </div>
            <select
              value={filterStatus}
              onChange={e => setFilterStatus(e.target.value)}
              className="px-3 py-2 bg-slate-100 dark:bg-slate-900 border-0 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 dark:text-white"
            >
              <option value="all">Semua Status</option>
              <option value="open">Open</option>
              <option value="in_progress">In Progress</option>
              <option value="resolved">Resolved</option>
            </select>
        </div>
      </div>
      {/* Main Content Split */}
      <div className="flex-1 flex overflow-hidden">
        
        {/* Left List */}
        <div className="w-full md:w-1/3 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/50 flex flex-col overflow-hidden">
          {loading ? (
            <div className="flex-1 flex items-center justify-center">
              <Loader2 className="animate-spin text-indigo-500" size={24} />
            </div>
          ) : filteredTickets.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-500">
              <MessageSquare size={32} className="mb-3 text-slate-300" />
              <p className="text-sm font-medium">Tidak ada tiket ditemukan.</p>
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto">
              {filteredTickets.map(ticket => (
                <div 
                  key={ticket.id}
                  onClick={() => setSelectedTicket(ticket)}
                  className={`p-4 border-b border-slate-100 dark:border-slate-800 cursor-pointer transition-colors hover:bg-slate-50 dark:hover:bg-slate-700/50 ${selectedTicket?.id === ticket.id ? 'bg-indigo-50 dark:bg-indigo-900/20 border-l-4 border-l-indigo-500' : 'border-l-4 border-l-transparent'}`}
                >
                  <div className="flex justify-between items-start mb-1">
                    <span className="text-xs font-mono font-bold text-indigo-600 dark:text-indigo-400">{ticket.ticket_number}</span>
                    <StatusBadge status={ticket.status} />
                  </div>
                  <h4 className="text-sm font-bold text-slate-800 dark:text-white line-clamp-1">{ticket.subject}</h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-1">{ticket.name} • {ticket.category}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right Detail Pane */}
        <div className="hidden md:flex flex-1 flex-col bg-slate-50/50 dark:bg-slate-900">
          {selectedTicket ? (
            <div className="flex-1 overflow-y-auto p-8">
              <div className="bg-white dark:bg-slate-800 rounded-2xl p-8 shadow-sm border border-slate-200 dark:border-slate-700">
                <div className="flex justify-between items-start mb-6 pb-6 border-b border-slate-100 dark:border-slate-700">
                  <div>
                    <div className="flex items-center gap-3 mb-2">
                      <span className="text-sm font-mono font-bold bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 px-2 py-1 rounded">{selectedTicket.ticket_number}</span>
                      <StatusBadge status={selectedTicket.status} />
                    </div>
                    <h2 className="text-2xl font-bold text-slate-800 dark:text-white">{selectedTicket.subject}</h2>
                    <span className="text-xs text-slate-500 flex items-center gap-1 mt-2">
                      <Clock size={12} /> {new Date(selectedTicket.created_at).toLocaleString('id-ID')}
                    </span>
                  </div>
                  
                  {/* Actions */}
                  <div className="flex items-center gap-2">
                    {selectedTicket.status !== 'resolved' && (
                      <button type="button" 
                        onClick={() => handleUpdateStatus(selectedTicket.id, 'resolved')}
                        className="px-4 py-2 bg-emerald-50 text-emerald-600 hover:bg-emerald-100 rounded-lg text-sm font-bold flex items-center gap-2 transition-colors"
                      >
                        <CheckCircle2 size={16} /> Mark Resolved
                      </button>
                    )}
                    {selectedTicket.status === 'open' && (
                      <button type="button" 
                        onClick={() => handleUpdateStatus(selectedTicket.id, 'in_progress')}
                        className="px-4 py-2 bg-blue-50 text-blue-600 hover:bg-blue-100 rounded-lg text-sm font-bold transition-colors"
                      >
                        In Progress
                      </button>
                    )}
                  </div>
                </div>

                {/* User Info */}
                <div className="grid grid-cols-2 gap-4 mb-8 bg-slate-50 dark:bg-slate-900/50 p-4 rounded-xl border border-slate-100 dark:border-slate-700/50">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-indigo-100 dark:bg-indigo-900/50 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
                      <User size={18} />
                    </div>
                    <div>
                      <p className="text-xs text-slate-500 uppercase tracking-wider font-bold">Pelapor</p>
                      <p className="text-sm font-semibold text-slate-800 dark:text-white">{selectedTicket.name}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-emerald-100 dark:bg-emerald-900/50 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                      <Mail size={18} />
                    </div>
                    <div>
                      <p className="text-xs text-slate-500 uppercase tracking-wider font-bold">Email Konfirmasi</p>
                      <p className="text-sm font-semibold text-slate-800 dark:text-white">{selectedTicket.email}</p>
                    </div>
                  </div>
                </div>

                {/* Message Body */}
                <div>
                  <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200 mb-3 uppercase tracking-wider">Detail Pesan</h4>
                  <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-5 text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed shadow-sm">
                    {selectedTicket.message}
                  </div>
                </div>

              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-400">
              <MessageSquare size={48} className="mb-4 opacity-20" />
              <p>Select a ticket on the left to view its details.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  let color = 'bg-slate-100 text-slate-600';
  let label = 'Open';
  
  if (status === 'in_progress') { color = 'bg-blue-100 text-blue-700'; label = 'In Progress'; }
  if (status === 'resolved') { color = 'bg-emerald-100 text-emerald-700'; label = 'Resolved'; }
  if (status === 'closed') { color = 'bg-slate-200 text-slate-500'; label = 'Closed'; }
  
  return (
    <span className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold tracking-wider ${color}`}>
      {label}
    </span>
  );
}

const LifeBuoyIcon = () => <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-indigo-500"><circle cx="12" cy="12" r="10"></circle><circle cx="12" cy="12" r="4"></circle><line x1="4.93" y1="4.93" x2="9.17" y2="9.17"></line><line x1="14.83" y1="14.83" x2="19.07" y2="19.07"></line><line x1="14.83" y1="9.17" x2="19.07" y2="4.93"></line><line x1="14.83" y1="9.17" x2="18.36" y2="5.64"></line><line x1="4.93" y1="19.07" x2="9.17" y2="14.83"></line></svg>;
