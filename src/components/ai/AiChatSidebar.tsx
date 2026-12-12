import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Eraser,
  ListFilter,
  MessageSquare,
  MoreHorizontal,
  PanelLeftClose,
  Pencil,
  Pin,
  PinOff,
  Search,
  Sparkles,
  SquarePen,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { AiChatSession, MAX_CONTEXT_TOKENS } from '../../lib/aiChatRunner';

interface AiChatSidebarProps {
  isOpen: boolean;
  onHide: () => void;
  sessions: AiChatSession[];
  activeSessionId: string;
  activeSkillsCount: number;
  workspaceName: string;
  contextTokens: number;
  maxContextTokens?: number;
  isLoading: boolean;
  onNewChat: () => void;
  onOpenSkills: () => void;
  onSelectSession: (sessionId: string) => void;
  onTogglePinSession: (sessionId: string) => void;
  onRenameSession?: (sessionId: string, newTitle: string) => void;
  onDeleteSessions: (sessionIds: string[]) => void;
  onClearActiveThread: () => void;
  onClearAllHistory: () => void;
}

function fmtTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2).replace(/\.00$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(n);
}

export function AiChatSidebar({
  isOpen,
  onHide,
  sessions,
  activeSessionId,
  activeSkillsCount,
  workspaceName,
  contextTokens,
  maxContextTokens = MAX_CONTEXT_TOKENS,
  isLoading,
  onNewChat,
  onOpenSkills,
  onSelectSession,
  onTogglePinSession,
  onRenameSession,
  onDeleteSessions,
  onClearActiveThread,
  onClearAllHistory,
}: AiChatSidebarProps) {
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'pinned'>('all');
  const [manageMode, setManageMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [contextMenu, setContextMenu] = useState<{
    sessionId: string;
    x: number;
    y: number;
  } | null>(null);
  const [renamingSessionId, setRenamingSessionId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const listNavRef = useRef<HTMLElement>(null);

  const nonEmptySessions = useMemo(
    () => sessions.filter((s) => s.messages.some((m) => m.id !== 'welcome') || s.id === activeSessionId),
    [sessions, activeSessionId]
  );

  const visibleSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...nonEmptySessions]
      .filter((s) => {
        if (filterMode === 'pinned' && !s.pinned) return false;
        if (!q) return true;
        if (s.title.toLowerCase().includes(q)) return true;
        return s.messages.some((m) => m.id !== 'welcome' && m.text.toLowerCase().includes(q));
      })
      .sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
  }, [nonEmptySessions, searchQuery, filterMode]);

  useEffect(() => {
    if (!isOpen) {
      setContextMenu(null);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (contextMenu) {
          setContextMenu(null);
          return;
        }
        if (renamingSessionId) {
          setRenamingSessionId(null);
          return;
        }
        if (typeof window !== 'undefined' && window.innerWidth < 768) {
          onHide();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onHide, contextMenu, renamingSessionId]);

  useEffect(() => {
    if (!contextMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (contextMenuRef.current && !contextMenuRef.current.contains(e.target as Node)) {
        setContextMenu(null);
      }
    };
    const handleDismiss = () => setContextMenu(null);
    const navEl = listNavRef.current;
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('resize', handleDismiss);
    navEl?.addEventListener('scroll', handleDismiss);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('resize', handleDismiss);
      navEl?.removeEventListener('scroll', handleDismiss);
    };
  }, [contextMenu]);

  const openSessionContextMenu = (sessionId: string, clientX: number, clientY: number) => {
    const menuWidth = 204;
    const menuHeight = 210;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
    const x = Math.max(8, Math.min(clientX, vw - menuWidth - 8));
    const y = Math.max(8, Math.min(clientY, vh - menuHeight - 8));
    setContextMenu({ sessionId, x, y });
  };

  const commitRename = (sessionId: string) => {
    const nextTitle = renameDraft.replace(/\s+/g, ' ').trim();
    setRenamingSessionId(null);
    if (!nextTitle || !onRenameSession) return;
    onRenameSession(sessionId, nextTitle);
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleManage = () => {
    setManageMode((prev) => !prev);
    setSelectedIds([]);
    setConfirmClearAll(false);
  };

  const handleDeleteSelected = () => {
    if (selectedIds.length === 0) return;
    onDeleteSessions(selectedIds);
    setSelectedIds([]);
    if (selectedIds.length >= nonEmptySessions.length) {
      setManageMode(false);
    }
  };

  const handleSelectRow = (sid: string) => {
    onSelectSession(sid);
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      onHide();
    }
  };

  const sidebarContent = (
    <div className="w-[272px] h-full flex flex-col bg-[#F8F9FB] dark:bg-slate-950/90 border-r border-[#EAECEF] dark:border-slate-800 select-none">
      {/* Top Gemini-style header */}
      <div className="px-3.5 pt-3 pb-2 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-6 h-6 rounded-lg bg-[#F4F1FE] dark:bg-indigo-950/80 text-[#7C6AF2] flex items-center justify-center shrink-0">
            <Sparkles size={13} />
          </span>
          <span className="text-[14px] font-semibold text-[#14151A] dark:text-white truncate">
            Riwayat AI
          </span>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setShowSearch((prev) => {
                if (prev) setSearchQuery('');
                return !prev;
              });
            }}
            aria-label="Cari riwayat percakapan"
            aria-pressed={showSearch}
            title="Cari riwayat percakapan"
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              showSearch
                ? 'bg-[#EAECEF] dark:bg-slate-800 text-[#14151A] dark:text-white'
                : 'text-[#666D7C] dark:text-slate-400 hover:bg-[#EAECEF]/70 dark:hover:bg-slate-800 hover:text-[#14151A] dark:hover:text-white'
            }`}
          >
            <Search size={14} />
          </button>
          <button
            type="button"
            onClick={onHide}
            aria-label="Sembunyikan sidebar riwayat chat"
            title="Sembunyikan sidebar riwayat"
            className="p-1.5 rounded-lg text-[#666D7C] dark:text-slate-400 hover:bg-[#EAECEF]/70 dark:hover:bg-slate-800 hover:text-[#14151A] dark:hover:text-white transition-colors cursor-pointer"
          >
            <PanelLeftClose size={15} />
          </button>
        </div>
      </div>

      {/* Inline search */}
      {showSearch && (
        <div className="px-3 pb-2 shrink-0">
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 focus-within:border-[#7C6AF2]/60">
            <Search size={12} className="text-[#949BA8] shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari riwayat chat..."
              autoFocus
              className="w-full bg-transparent text-[12px] text-[#14151A] dark:text-white placeholder:text-[#949BA8] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Bersihkan pencarian"
                className="text-[#949BA8] hover:text-[#14151A] dark:hover:text-white cursor-pointer"
              >
                <X size={12} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Primary Gemini-like shortcuts */}
      <div className="px-2.5 pb-2 space-y-0.5 shrink-0">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            if (typeof window !== 'undefined' && window.innerWidth < 768) {
              onHide();
            }
          }}
          disabled={isLoading}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-full text-[13px] font-medium text-[#14151A] dark:text-slate-100 hover:bg-[#EAECEF]/80 dark:hover:bg-slate-800/80 transition-colors cursor-pointer disabled:opacity-50"
        >
          <SquarePen size={15} className="text-[#666D7C] dark:text-slate-300 shrink-0" />
          <span>Percakapan baru</span>
        </button>

        <button
          type="button"
          onClick={onOpenSkills}
          className="w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-full text-[12.5px] font-medium text-[#475467] dark:text-slate-300 hover:bg-[#EAECEF]/70 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2.5 min-w-0">
            <Wrench size={14} className="text-[#7C6AF2] shrink-0" />
            <span className="truncate">Skills AI</span>
          </span>
          <span className="text-[11px] font-semibold text-[#7C6AF2] dark:text-indigo-300 shrink-0">
            {activeSkillsCount} aktif
          </span>
        </button>
      </div>

      {/* Section header & inline manage/delete controls */}
      <div className="px-3.5 pt-2 pb-1.5 border-t border-[#EAECEF]/80 dark:border-slate-800/80 flex items-center justify-between gap-2 shrink-0">
        <span className="text-[11.5px] font-semibold text-[#666D7C] dark:text-slate-400">
          {filterMode === 'pinned' ? 'Disematkan' : 'Semua'} ({visibleSessions.length})
        </span>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setFilterMode((prev) => (prev === 'all' ? 'pinned' : 'all'))}
            aria-label={filterMode === 'pinned' ? 'Tampilkan semua riwayat' : 'Filter percakapan disematkan'}
            title={filterMode === 'pinned' ? 'Tampilkan semua' : 'Hanya yang disematkan'}
            className={`p-1 rounded-md transition-colors cursor-pointer ${
              filterMode === 'pinned'
                ? 'bg-[#EAECEF] dark:bg-slate-800 text-[#7C6AF2]'
                : 'text-[#666D7C] dark:text-slate-400 hover:bg-[#EAECEF]/70 dark:hover:bg-slate-800'
            }`}
          >
            <ListFilter size={13} />
          </button>
          <button
            type="button"
            onClick={handleToggleManage}
            aria-label={manageMode ? 'Selesai kelola riwayat' : 'Kelola atau hapus riwayat chat'}
            title="Pilih & hapus riwayat chat"
            className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
              manageMode
                ? 'bg-[#18181B] dark:bg-[#7C6AF2] text-white'
                : 'text-[#666D7C] dark:text-slate-400 hover:bg-[#EAECEF]/70 dark:hover:bg-slate-800 hover:text-[#14151A] dark:hover:text-white'
            }`}
          >
            {manageMode ? 'Selesai' : 'Hapus'}
          </button>
        </div>
      </div>

      {/* Inline batch delete toolbar (replaces separate popup completely) */}
      {manageMode && (
        <div className="mx-2.5 mb-2 p-2 rounded-xl bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 space-y-1.5 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (selectedIds.length === visibleSessions.length) {
                  setSelectedIds([]);
                } else {
                  setSelectedIds(visibleSessions.map((s) => s.id));
                }
              }}
              className="px-2 py-1 rounded-md border border-[#EAECEF] dark:border-slate-700 text-[10.5px] font-semibold text-[#14151A] dark:text-slate-200 hover:bg-[#F4F5F7] dark:hover:bg-slate-800 cursor-pointer"
            >
              {selectedIds.length === visibleSessions.length && visibleSessions.length > 0
                ? 'Batal Semua'
                : 'Pilih Semua'}
            </button>
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={handleDeleteSelected}
                className="px-2 py-1 rounded-md bg-[#DC2626] hover:bg-[#B91C1C] text-white text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 size={10} /> Hapus ({selectedIds.length})
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#EAECEF] dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                onClearActiveThread();
                setManageMode(false);
              }}
              className="px-2 py-1 rounded-md border border-[#EAECEF] dark:border-slate-700 text-[10.5px] font-medium text-[#666D7C] dark:text-slate-300 hover:text-[#14151A] dark:hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <Eraser size={10} /> Kosongkan Aktif
            </button>

            {!confirmClearAll ? (
              <button
                type="button"
                onClick={() => setConfirmClearAll(true)}
                className="px-2 py-1 rounded-md bg-[#FEE2E2]/80 hover:bg-[#FEE2E2] dark:bg-red-950/50 text-[#DC2626] text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 size={10} /> Hapus Semua Riwayat
              </button>
            ) : (
              <div className="w-full flex items-center justify-between gap-1 bg-[#FEE2E2] dark:bg-red-950/70 px-2 py-1 rounded-md">
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#991B1B] dark:text-red-200">
                  <AlertTriangle size={10} /> Hapus semua?
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      onClearAllHistory();
                      setSelectedIds([]);
                      setConfirmClearAll(false);
                      setManageMode(false);
                    }}
                    className="px-1.5 py-0.5 rounded bg-[#DC2626] text-white text-[10px] font-bold cursor-pointer"
                  >
                    Ya
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(false)}
                    className="px-1 py-0.5 text-[10px] font-semibold text-[#666D7C] dark:text-slate-300 cursor-pointer"
                  >
                    Batal
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Scrollable session history list */}
      <nav
        ref={listNavRef}
        aria-label="Daftar riwayat percakapan AI"
        className="flex-1 overflow-y-auto px-2 py-1 space-y-0.5 overscroll-contain scrollbar-thin"
      >
        {visibleSessions.length === 0 ? (
          <div className="px-3 py-6 text-center text-[11.5px] text-[#949BA8]">
            {searchQuery ? 'Tidak ada percakapan yang cocok.' : 'Belum ada riwayat percakapan.'}
          </div>
        ) : (
          visibleSessions.map((session) => {
            const isActive = session.id === activeSessionId;
            const isChecked = selectedIds.includes(session.id);
            const hasMessages = session.messages.some((m) => m.id !== 'welcome');
            const isRenaming = renamingSessionId === session.id;
            const isMenuOpenForRow = contextMenu?.sessionId === session.id;
            return (
              <div
                key={session.id}
                onContextMenu={(e) => {
                  if (manageMode || isRenaming) return;
                  e.preventDefault();
                  e.stopPropagation();
                  openSessionContextMenu(session.id, e.clientX, e.clientY);
                }}
                className={`group/item relative flex items-center gap-1.5 px-2.5 py-1.5 rounded-full transition-colors ${
                  isActive || isMenuOpenForRow
                    ? 'bg-[#EAECEF] dark:bg-slate-800 text-[#14151A] dark:text-white font-semibold'
                    : 'text-[#344054] dark:text-slate-300 hover:bg-[#EAECEF]/60 dark:hover:bg-slate-800/50'
                }`}
              >
                {manageMode && (
                  <button
                    type="button"
                    onClick={() => toggleSelect(session.id)}
                    aria-label={`Pilih sesi ${session.title}`}
                    className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 cursor-pointer ${
                      isChecked
                        ? 'bg-[#7C6AF2] border-[#7C6AF2] text-white'
                        : 'border-[#CBD5E1] dark:border-slate-600 bg-white dark:bg-slate-900'
                    }`}
                  >
                    {isChecked && <Check size={10} />}
                  </button>
                )}

                {isRenaming ? (
                  <input
                    type="text"
                    value={renameDraft}
                    autoFocus
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        commitRename(session.id);
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setRenamingSessionId(null);
                      }
                    }}
                    onBlur={() => commitRename(session.id)}
                    aria-label="Ubah judul percakapan"
                    className="flex-1 min-w-0 bg-white dark:bg-slate-900 border border-[#7C6AF2] rounded-lg px-2 py-0.5 text-[12px] font-medium text-[#14151A] dark:text-white focus:outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (manageMode) {
                        toggleSelect(session.id);
                      } else {
                        handleSelectRow(session.id);
                      }
                    }}
                    onKeyDown={(e) => {
                      if ((e.shiftKey && e.key === 'F10') || e.key === 'ContextMenu') {
                        e.preventDefault();
                        const rect = e.currentTarget.getBoundingClientRect();
                        openSessionContextMenu(session.id, rect.right - 24, rect.bottom + 4);
                      }
                    }}
                    title={`${session.title} (klik kanan untuk opsi)`}
                    className="flex-1 min-w-0 text-left py-0.5 text-[12.5px] leading-snug truncate cursor-pointer"
                  >
                    {session.title}
                  </button>
                )}

                {!manageMode && !isRenaming && (
                  <div className="flex items-center gap-0.5 shrink-0">
                    {session.pinned && (
                      <Pin
                        size={11}
                        className="text-[#7C6AF2] dark:text-indigo-400 fill-current shrink-0 mr-0.5"
                        aria-label="Disematkan"
                      />
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const rect = e.currentTarget.getBoundingClientRect();
                        openSessionContextMenu(session.id, rect.left, rect.bottom + 4);
                      }}
                      aria-label={`Opsi percakapan ${session.title}`}
                      title="Opsi percakapan (atau klik kanan)"
                      className={`p-1 rounded-full transition-opacity cursor-pointer text-[#666D7C] dark:text-slate-400 hover:text-[#14151A] dark:hover:text-white hover:bg-white/80 dark:hover:bg-slate-700 ${
                        isMenuOpenForRow
                          ? 'opacity-100'
                          : 'opacity-0 group-hover/item:opacity-100 focus:opacity-100'
                      }`}
                    >
                      <MoreHorizontal size={13} />
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </nav>

      {/* Bottom workspace & active model context footer */}
      <div className="px-3.5 py-2.5 border-t border-[#EAECEF]/80 dark:border-slate-800/80 text-[11px] text-[#666D7C] dark:text-slate-400 flex items-center justify-between gap-2 shrink-0">
        <span className="truncate font-medium text-[#14151A] dark:text-slate-200">{workspaceName}</span>
        <span className="shrink-0 tabular-nums">{fmtTokens(contextTokens)} / {fmtTokens(maxContextTokens)}</span>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile / narrow viewport overlay drawer */}
      {isOpen && (
        <div
          className="md:hidden fixed inset-0 z-[60] flex bg-slate-900/35 backdrop-blur-[1px]"
          onClick={onHide}
        >
          <div className="h-full shadow-2xl" onClick={(e) => e.stopPropagation()}>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Desktop expandable & hideable inline sidebar */}
      <aside
        aria-label="Sidebar riwayat chat AI"
        aria-hidden={!isOpen}
        inert={!isOpen}
        className={`hidden md:block shrink-0 h-full overflow-hidden transition-[width,opacity] duration-200 ease-out ${
          isOpen ? 'w-[272px] opacity-100' : 'w-0 opacity-0 pointer-events-none'
        }`}
      >
        {sidebarContent}
      </aside>

      {/* Right-click / Kebab Floating Context Menu */}
      {contextMenu && (() => {
        const target = sessions.find((s) => s.id === contextMenu.sessionId);
        if (!target) return null;
        const isActive = target.id === activeSessionId;
        const hasMessages = target.messages.some((m) => m.id !== 'welcome');
        const canDelete = hasMessages || nonEmptySessions.length > 1;
        return (
          <div
            ref={contextMenuRef}
            role="menu"
            aria-label={`Menu opsi untuk ${target.title}`}
            style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
            className="fixed z-[80] w-[204px] rounded-xl bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 shadow-[0_14px_38px_rgba(15,23,42,0.18)] dark:shadow-[0_14px_38px_rgba(0,0,0,0.55)] p-1.5 text-[12.5px] text-[#14151A] dark:text-slate-200"
          >
            {!isActive && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setContextMenu(null);
                  handleSelectRow(target.id);
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg hover:bg-[#F4F5F7] dark:hover:bg-slate-800 text-left cursor-pointer"
              >
                <MessageSquare size={13.5} className="text-[#666D7C] dark:text-slate-400 shrink-0" />
                <span>Buka percakapan</span>
              </button>
            )}
            {onRenameSession && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setContextMenu(null);
                  setRenameDraft(target.title);
                  setRenamingSessionId(target.id);
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg hover:bg-[#F4F5F7] dark:hover:bg-slate-800 text-left cursor-pointer"
              >
                <Pencil size={13.5} className="text-[#666D7C] dark:text-slate-400 shrink-0" />
                <span>Ganti nama</span>
              </button>
            )}
            {hasMessages && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setContextMenu(null);
                  onTogglePinSession(target.id);
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg hover:bg-[#F4F5F7] dark:hover:bg-slate-800 text-left cursor-pointer"
              >
                {target.pinned ? (
                  <>
                    <PinOff size={13.5} className="text-[#7C6AF2] shrink-0" />
                    <span>Lepas sematan</span>
                  </>
                ) : (
                  <>
                    <Pin size={13.5} className="text-[#7C6AF2] shrink-0" />
                    <span>Sematkan di atas</span>
                  </>
                )}
              </button>
            )}
            {isActive && hasMessages && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setContextMenu(null);
                  onClearActiveThread();
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg hover:bg-[#F4F5F7] dark:hover:bg-slate-800 text-left cursor-pointer"
              >
                <Eraser size={13.5} className="text-[#666D7C] dark:text-slate-400 shrink-0" />
                <span>Kosongkan isi chat</span>
              </button>
            )}
            {canDelete && (
              <>
                <div className="my-1 border-t border-[#EAECEF] dark:border-slate-800" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setContextMenu(null);
                    onDeleteSessions([target.id]);
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[#DC2626] hover:bg-[#FEE2E2]/70 dark:hover:bg-red-950/50 text-left font-medium cursor-pointer"
                >
                  <Trash2 size={13.5} className="shrink-0" />
                  <span>Hapus percakapan</span>
                </button>
              </>
            )}
          </div>
        );
      })()}
    </>
  );
}
