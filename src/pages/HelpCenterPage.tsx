import { CustomSelect } from '../components/ui/CustomSelect';
import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Search,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Loader2,
  Sparkles,
  CheckCircle2,
  MessageSquare,
  AlertTriangle,
  User,
  Mail,
  Clock,
  Send,
  HelpCircle,
  RotateCcw,
} from 'lucide-react';
import { ticketService } from '../services/ticketService';
import { emailService } from '../services/emailService';
import { notificationService } from '../services/notificationService';
import { settingsService } from '../services/settingsService';
import {
  AI_MODEL_CATALOG,
  callGeminiAPI,
  isDeepSeekModel,
  setSelectedAiModel,
} from '../services/aiAgentService';
import { useSelectedAiModel } from '../hooks/useSelectedAiModel';
import { AiMarkdownRenderer } from '../components/ai/AiMarkdownRenderer';
import { useAuthStore } from '../store/authStore';
import { showToast } from '../lib/toast';
import { supabase } from '../lib/supabase';
import { PageHeader } from '../components/layout/PageShell';
import { HelpCenterTicketsSkeleton } from '../components/layout/PageSkeletons';

interface FAQItem {
  id: number;
  question: string;
  answer: string;
  category: string;
}

export function HelpCenterPage() {
  const [activeTab, setActiveTab] = useState<'faq' | 'chat' | 'ticket' | 'history'>('faq');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [openFaqId, setOpenFaqId] = useState<number | null>(1);

  // History State
  const [myTickets, setMyTickets] = useState<any[]>([]);
  const [isLoadingTickets, setIsLoadingTickets] = useState(false);

  // Chatbot State
  const INITIAL_BOT_MESSAGE = {
    sender: 'bot' as const,
    text: 'Halo! Saya **MediaFlow Pro AI Support Assistant**. Tanyakan apa saja tentang error database, izin akses/role, storage cPanel, Social Monitoring, AI Assistant, atau cara pakai fitur workspace.',
    time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  };
  const [chatMessages, setChatMessages] = useState<Array<{ sender: 'user' | 'bot'; text: string; time: string }>>([
    INITIAL_BOT_MESSAGE,
  ]);
  const [chatInput, setChatInput] = useState('');
  const [isBotTyping, setIsBotTyping] = useState(false);
  const [storedGeminiKey, setStoredGeminiKey] = useState('');
  const chatEndRef = useRef<HTMLDivElement>(null);

  const { profile, workspace: activeWorkspace } = useAuthStore();
  const selectedModel = useSelectedAiModel(activeWorkspace?.id);
  const selectedModelLabel = AI_MODEL_CATALOG.find((m) => m.id === selectedModel)?.label || selectedModel;

  useEffect(() => {
    let cancelled = false;
    const loadAiCreds = async () => {
      if (!activeWorkspace?.id || activeWorkspace.id === 'w1') {
        setStoredGeminiKey('');
        return;
      }
      try {
        const prefs = await settingsService.getUserPreferences(activeWorkspace.id);
        if (!cancelled && prefs?.gemini_api_key) {
          setStoredGeminiKey(prefs.gemini_api_key);
        }
      } catch {
        // fallback cleanly to local FAQ if credentials unavailable
      }
    };
    void loadAiCreds();
    return () => {
      cancelled = true;
    };
  }, [activeWorkspace?.id]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages, isBotTyping]);

  // Ticket Form State
  const [ticketForm, setTicketForm] = useState({
    name: '',
    email: '',
    category: 'Database / Supabase',
    subject: '',
    message: '',
  });
  const [isTicketSubmitting, setIsTicketSubmitting] = useState(false);
  const [submittedTicketId, setSubmittedTicketId] = useState<string | null>(null);

  // Exact 4 Topic Cards from Pendev (JWEPo)
  const categories = [
    {
      name: 'Getting Started',
      label: 'Getting Started',
      description: 'Workspace setup & first campaign',
    },
    {
      name: 'Team & Permissions',
      label: 'Team & Permissions',
      description: 'Owner, Admin, Editor & Viewer roles',
    },
    {
      name: 'Media & Storage',
      label: 'Media & Storage',
      description: 'cPanel uploads & WebP previews',
    },
    {
      name: 'Automations & AI',
      label: 'Automations & AI',
      description: 'Trigger rules & AI prompt blueprints',
    },
  ];

  const faqs: FAQItem[] = [
    {
      id: 1,
      category: 'Team & Permissions',
      question: 'How do I invite external reviewers without giving admin access?',
      answer:
        'Open Workspace Admin -> Invitations, choose the Viewer or Member role, and share the expiring invite token URL.',
    },
    {
      id: 2,
      category: 'Getting Started',
      question: 'How does public campaign sharing (/share/c/:permalink) work?',
      answer:
        'From any Campaign page, click Share to copy the read-only permalink URL. External stakeholders can view deliverables, stage progress, and status summaries without signing into the workspace.',
    },
    {
      id: 3,
      category: 'Media & Storage',
      question: 'Where are uploaded video briefs and image thumbnails hosted?',
      answer:
        'Media attachments and creative proofs upload to your configured cPanel / external file storage host alongside WebP thumbnails so high-volume previews never exhaust database egress quotas.',
    },
    {
      id: 4,
      category: 'Getting Started',
      question: 'Can I switch between Kanban Board, List, Calendar, and Timeline views?',
      answer:
        'Yes. Use the segmented view bar at the top of any Campaign (List, Board, Overview, Calendar, Timeline) to switch layouts seamlessly while reading live synchronized task data.',
    },
    {
      id: 5,
      category: 'Media & Storage',
      question: 'Why does "invalid input syntax for type uuid: u1" appear when saving?',
      answer:
        'This occurs when a legacy mock ID ("u1") is passed instead of a valid Supabase UUID. TaskDetailDrawer and MyTasksPage read the active profile UUID directly from useAuthStore().profile.id.',
    },
    {
      id: 6,
      category: 'Getting Started',
      question: 'Why are Kanban columns like "Idea" or "Draft" duplicated?',
      answer:
        'This happens due to a race condition during initial parallel column creation. Bulk inserts via createSections prevent duplicates, and supabase/fix_duplicate_sections.sql merges any legacy duplicates cleanly.',
    },
    {
      id: 7,
      category: 'Automations & AI',
      question: 'How do I use the AI Content Assistant for campaign plans and social captions?',
      answer:
        'Open AI Content Assistant from the workspace sidebar, describe your rollout or upload PDF/TXT briefs, and preview editable campaigns, tasks, subtasks, and publication goals before inserting them.',
    },
    {
      id: 8,
      category: 'Media & Storage',
      question: 'How do I switch the Supabase database connection or seed demo data?',
      answer:
        'Update VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your root .env file to point to your project, and run supabase/seed_20_users.sql in the Supabase SQL Editor if you want sample profiles and campaigns.',
    },
  ];

  const filteredFaqs = useMemo(() => {
    return faqs.filter((faq) => {
      const matchesCategory = !selectedCategory || faq.category === selectedCategory;
      const matchesSearch =
        !searchQuery.trim() ||
        faq.question.toLowerCase().includes(searchQuery.toLowerCase()) ||
        faq.answer.toLowerCase().includes(searchQuery.toLowerCase());
      return matchesCategory && matchesSearch;
    });
  }, [searchQuery, selectedCategory]);

  const buildLocalTroubleshootingFallback = (userQuery: string, reason?: string): string => {
    const queryLower = userQuery.toLowerCase();
    let botResponse = '';

    if (/\buuid\b|\bu1\b/.test(queryLower)) {
      botResponse =
        'Untuk error **"invalid input syntax for type uuid: u1"**, pastikan Anda login dengan sesi Supabase Auth aktif sehingga `useAuthStore()` memakai UUID profil asli (bukan ID mock `"u1"`).';
    } else if (/\b(duplicate|duplikat|kolom|column|columns)\b/.test(queryLower)) {
      botResponse =
        'Kolom Kanban duplikat terjadi jika inisialisasi berjalan dua kali. Jalankan `supabase/fix_duplicate_sections.sql` di Supabase SQL Editor untuk menggabungkan task ke kolom paling awal.';
    } else if (/\b(seeding|seed|demo)\b/.test(queryLower)) {
      botResponse =
        'Untuk mengisi data demo (campaign, task, dan 20 profil contoh), jalankan `supabase/seed_20_users.sql` di Supabase SQL Editor.';
    } else if (/\b(invite|undang|viewer|role|izin|permission)\b/.test(queryLower)) {
      botResponse =
        'Buka **Workspace Admin → Invitations**, pilih role **Viewer** atau **Member**, lalu bagikan tautan invite bertoken yang memiliki masa berlaku.';
    } else if (/\b(timeline|gantt)\b/.test(queryLower)) {
      botResponse =
        'Tampilan **Timeline** memetakan durasi task berdasarkan `start_date` dan `due_date`. Anda bisa mengubah tanggal atau menambah dependensi dari drawer detail task.';
    } else if (/\b(campaign builder|copilot|ai assistant)\b/.test(queryLower)) {
      botResponse =
        'Buka **AI Assistant** dari sidebar untuk langsung berdiskusi dengan **Chat Assistant** bergaya Gemini, atau pindah ke tab **Campaign Builder** untuk menyusun rencana campaign dari brief.';
    } else {
      botResponse =
        'Saya siap membantu troubleshooting MediaFlow Pro (database Supabase, role/permissions, storage cPanel, Social Monitoring, Brainstorming, maupun AI Assistant). Jelaskan kendala atau pertanyaan Anda secara spesifik, atau buat **Support Ticket** jika perlu eskalasi tim teknis.';
    }

    if (reason) {
      return `${botResponse}\n\n---\n*Catatan: Jawaban di atas memakai panduan lokal FAQ karena AI server belum aktif (${reason}). Hubungkan Gemini API atau pilih model DeepSeek di **Settings → Integrations** untuk tanya jawab AI penuh.*`;
    }
    return botResponse;
  };

  const submitSupportQuestion = async (rawQuestion: string) => {
    const userQuery = rawQuestion.trim();
    if (!userQuery || isBotTyping) return;

    const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const nextHistory = [...chatMessages, { sender: 'user' as const, text: userQuery, time: timestamp }];
    setChatMessages(nextHistory);
    setChatInput('');
    setIsBotTyping(true);

    const usingDeepSeek = isDeepSeekModel(selectedModel);
    const canCallRemote =
      Boolean(activeWorkspace?.id && activeWorkspace.id !== 'w1') &&
      (usingDeepSeek || (storedGeminiKey && storedGeminiKey !== 'MY_GEMINI_API_KEY' && storedGeminiKey.length > 10));

    let botResponse = '';

    if (!canCallRemote) {
      botResponse = buildLocalTroubleshootingFallback(
        userQuery,
        'API key / model workspace belum dikonfigurasi'
      );
    } else {
      try {
        setSelectedAiModel(selectedModel);
        if (activeWorkspace?.id) setSelectedAiModel(selectedModel, activeWorkspace.id);

        const faqKnowledge = faqs
          .map((f) => `- [${f.category}] ${f.question} => ${f.answer}`)
          .join('\n');

        const systemInstruction = `You are the MediaFlow Pro AI Support Assistant in the Help Center.
Respond clearly, concisely, and directly in the EXACT language of the user (Indonesian if Indonesian, English if English).
You help users troubleshoot, understand how MediaFlow Pro works, and use workspace features accurately.

APP ARCHITECTURE & KEY FACTS:
- Powered by React + TypeScript + Supabase (PostgreSQL + RLS + Realtime) and PHP cPanel proxy endpoints (/api/ai-proxy.php, /api/ai-job.php, /api/upload.php, /api/social-sync.php, /api/meta-oauth.php, /api/web-collect.php).
- AI models supported: Google Gemini models and DeepSeek (deepseek-flash, deepseek-v4-pro) via server-side proxy configured in Settings -> Integrations (currently active model for this user: ${selectedModelLabel}).
- Features: Dashboard, My Tasks, Campaigns (List/Board/Overview/Calendar/Timeline + public /share/c/:permalink), Brainstorming Board (with Undo/Redo), Team Chat (DM & channels), Social Monitoring (IG/TikTok/YT/Facebook + Built-in Website Tracker), AI Assistant (Chat Assistant + Campaign Builder), Media Programs, Goals, Templates, Automations, Creative Requests, Workspace Admin, and Help Center.
- Verified FAQ Knowledge Base:
${faqKnowledge}

RULES:
- Be accurate and honest. Never invent nonexistent menus or fake technical claims.
- Use clean Markdown with concise bullets or numbered steps when explaining how-tos.`;

        const contents = nextHistory.slice(-8).map((m) => ({
          role: m.sender === 'user' ? 'user' : 'model',
          parts: [{ text: m.text }],
        }));

        const data = await callGeminiAPI(
          storedGeminiKey,
          {
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents,
            generationConfig: { temperature: 0.4, maxOutputTokens: 1024 },
          },
          undefined,
          activeWorkspace?.id
        );

        const generated = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        botResponse = generated || buildLocalTroubleshootingFallback(userQuery, 'respons AI kosong');
      } catch (err: any) {
        botResponse = buildLocalTroubleshootingFallback(
          userQuery,
          err?.message || 'gagal menghubungi proxy AI'
        );
      }
    }

    setChatMessages((prev) => [
      ...prev,
      {
        sender: 'bot',
        text: botResponse,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
    setIsBotTyping(false);
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitSupportQuestion(chatInput);
  };

  React.useEffect(() => {
    if (activeTab === 'history' && profile?.id) {
      setIsLoadingTickets(true);
      ticketService
        .getMyTickets(profile.id)
        .then(setMyTickets)
        .catch((err) => console.error('Failed to fetch tickets:', err))
        .finally(() => setIsLoadingTickets(false));
    }
  }, [activeTab, profile?.id]);

  const handleTicketSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketForm.name || !ticketForm.email || !ticketForm.message) return;

    setIsTicketSubmitting(true);
    try {
      const ticketNumber = await ticketService.createTicket({
        name: ticketForm.name,
        email: ticketForm.email,
        category: ticketForm.category,
        subject: ticketForm.subject,
        message: ticketForm.message,
        user_id: profile?.id,
        workspace_id: activeWorkspace?.id,
      });

      setSubmittedTicketId(ticketNumber);

      if (activeWorkspace?.id) {
        emailService
          .sendEmail({
            workspaceId: activeWorkspace.id,
            to: ticketForm.email,
            subject: `[Support] Ticket Received: ${ticketNumber} - ${ticketForm.subject}`,
            templateType: 'alert',
            templateData: {
              message: `Hello ${ticketForm.name},<br/><br/>Thank you for contacting MediaFlow Support. Your ticket with reference code <strong>${ticketNumber}</strong> has been successfully received.<br/><br/><strong>Category:</strong> ${ticketForm.category}<br/><strong>Subject:</strong> ${ticketForm.subject}<br/><br/>Our technical team will respond to your message within 24 hours.<br/><br/>Best regards,<br/>MediaFlow Support Team`,
            },
          })
          .catch((err) => console.error('Failed to send email:', err));

        supabase
          .from('profiles')
          .select('id')
          .eq('is_super_admin', true)
          .then(({ data: superAdmins }) => {
            if (superAdmins) {
              superAdmins.forEach((admin) => {
                notificationService
                  .createNotification({
                    user_id: admin.id,
                    workspace_id: activeWorkspace.id,
                    title: 'New Support Ticket Submitted',
                    body: `[${ticketNumber}] ${ticketForm.name} submitted a support ticket: ${ticketForm.subject}`,
                    type: 'mention',
                    link: '/admin/support',
                  })
                  .catch((err) => console.error('Failed to send admin notification:', err));
              });
            }
          });
      }

      setTicketForm({
        name: '',
        email: '',
        category: 'Database / Supabase',
        subject: '',
        message: '',
      });
      showToast.success('Your ticket has been submitted successfully!');
    } catch (error: any) {
      console.error('Failed to submit ticket:', error);
      showToast.error(`Failed to submit ticket: ${error?.message || 'Please check your database connection'}`);
    } finally {
      setIsTicketSubmitting(false);
    }
  };

  return (
    <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-[#F8F9FB] sm:bg-white dark:bg-slate-950 overflow-hidden relative">
      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto w-full px-4 sm:px-7 pt-4 sm:pt-6 pb-28 sm:pb-10 bg-[#F8F9FB] sm:bg-white dark:bg-slate-950">
        <div className="w-full space-y-4 sm:space-y-5">
          <PageHeader
            breakpoint="xl"
            title="Help Center"
            subtitle="Browse guides, troubleshoot storage or permission questions, or reach support."
            actionsClassName="flex flex-wrap items-center gap-3 flex-shrink-0"
            actions={
              <>
                {activeTab === 'faq' && (
                  <div className="hidden sm:block relative w-60">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[#949BA8]" size={14} />
                    <input
                      type="text"
                      placeholder="Search documentation..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full h-[34px] pl-8.5 pr-3 bg-[#F4F5F7] dark:bg-slate-900 text-[12.5px] text-[#14151A] dark:text-white placeholder-[#949BA8] rounded-[8px] border border-[#EAECEF] dark:border-slate-800 focus:border-[#7C6AF2] outline-none transition-colors"
                    />
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab(activeTab === 'ticket' ? 'faq' : 'ticket');
                    setSubmittedTicketId(null);
                  }}
                  className="h-[34px] px-3.5 bg-[#18181B] hover:bg-[#27272A] dark:bg-white dark:text-[#14151A] text-white rounded-[8px] text-[12.5px] font-semibold transition-colors cursor-pointer shrink-0"
                >
                  {activeTab === 'ticket' ? 'Back to FAQ' : 'Submit Support Ticket'}
                </button>
              </>
            }
          />

          <div className="flex items-center justify-between gap-3">
            {/* Segmented Mode Switcher */}
            <div className="overflow-x-auto scrollbar-hide">
              <div className="inline-flex gap-1 p-[3px] rounded-[9px] bg-[#F4F5F7] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 min-w-max">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('faq');
                    setSubmittedTicketId(null);
                  }}
                  className={`px-3 py-1.5 rounded-[7px] text-[12px] transition-colors cursor-pointer ${
                    activeTab === 'faq'
                      ? 'bg-white dark:bg-slate-900 text-[#14151A] dark:text-white font-semibold border border-[#EAECEF] dark:border-slate-700'
                      : 'text-[#666D7C] font-medium hover:text-[#14151A] border border-transparent'
                  }`}
                >
                  Documentation &amp; FAQ
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('chat');
                    setSubmittedTicketId(null);
                  }}
                  className={`px-3 py-1.5 rounded-[7px] text-[12px] transition-colors cursor-pointer ${
                    activeTab === 'chat'
                      ? 'bg-white dark:bg-slate-900 text-[#14151A] dark:text-white font-semibold border border-[#EAECEF] dark:border-slate-700'
                      : 'text-[#666D7C] font-medium hover:text-[#14151A] border border-transparent'
                  }`}
                >
                  Ask AI Support
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('ticket');
                    setSubmittedTicketId(null);
                  }}
                  className={`px-3 py-1.5 rounded-[7px] text-[12px] transition-colors cursor-pointer ${
                    activeTab === 'ticket'
                      ? 'bg-white dark:bg-slate-900 text-[#14151A] dark:text-white font-semibold border border-[#EAECEF] dark:border-slate-700'
                      : 'text-[#666D7C] font-medium hover:text-[#14151A] border border-transparent'
                  }`}
                >
                  Submit Support Ticket
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('history');
                    setSubmittedTicketId(null);
                  }}
                  className={`px-3 py-1.5 rounded-[7px] text-[12px] transition-colors cursor-pointer ${
                    activeTab === 'history'
                      ? 'bg-white dark:bg-slate-900 text-[#14151A] dark:text-white font-semibold border border-[#EAECEF] dark:border-slate-700'
                      : 'text-[#666D7C] font-medium hover:text-[#14151A] border border-transparent'
                  }`}
                >
                  Ticket History
                </button>
              </div>
            </div>
          </div>

          {/* Mobile Search Bar on FAQ Tab */}
          {activeTab === 'faq' && (
            <div className="sm:hidden relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[#949BA8]" size={15} />
              <input
                type="text"
                placeholder="Search guides, errors, or FAQs..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full min-h-10 pl-9 pr-4 py-2 bg-white dark:bg-slate-900 text-[13px] text-[#14151A] dark:text-white placeholder-[#949BA8] rounded-[10px] border border-[#EAECEF] dark:border-slate-800 focus:border-[#7C6AF2] outline-none"
              />
            </div>
          )}

          {/* TAB 1: FAQ & DOCUMENTATION (JWEPo) */}
          {activeTab === 'faq' && (
            <div className="space-y-[18px]">
              {/* 4-Column Help Categories Grid matching JWEPo */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {categories.map((cat) => {
                  const isSelected = selectedCategory === cat.name;
                  return (
                    <button
                      type="button"
                      key={cat.name}
                      onClick={() => setSelectedCategory(isSelected ? null : cat.name)}
                      className={`min-h-[104px] rounded-[12px] border p-4 flex flex-col justify-center gap-1.5 text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#18181B] border-[#18181B] text-white'
                          : 'bg-[#FAFAFB] dark:bg-slate-900 border-[#EAECEF] dark:border-slate-800 hover:border-[#D4D6DC] text-[#14151A] dark:text-white'
                      }`}
                    >
                      <span className="text-[14px] font-bold leading-snug">{cat.label}</span>
                      <span
                        className={`text-[12px] leading-snug ${
                          isSelected ? 'text-white/75' : 'text-[#666D7C] dark:text-slate-400'
                        }`}
                      >
                        {cat.description}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Filter indicator if active */}
              {selectedCategory && (
                <div className="flex items-center justify-between px-1">
                  <span className="text-[12.5px] font-medium text-[#666D7C]">
                    Showing topics in <strong className="text-[#14151A] dark:text-white">{selectedCategory}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedCategory(null)}
                    className="text-[12px] text-[#7C6AF2] font-semibold hover:underline cursor-pointer"
                  >
                    Show all topics
                  </button>
                </div>
              )}

              {/* Individual Bordered FAQ Accordions matching JWEPo */}
              {filteredFaqs.length === 0 ? (
                <div className="p-8 text-center bg-white dark:bg-slate-900 border border-dashed border-[#D4D6DC] dark:border-slate-800 rounded-[12px] text-[#666D7C]">
                  <AlertTriangle className="mx-auto mb-2 text-[#949BA8]" size={26} />
                  <p className="font-semibold text-[13.5px] text-[#14151A] dark:text-white">No FAQ solutions match your search.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedCategory(null);
                    }}
                    className="mt-2.5 text-xs font-semibold text-[#7C6AF2] hover:underline cursor-pointer"
                  >
                    Show All Questions
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredFaqs.map((faq) => {
                    const isOpen = openFaqId === faq.id;
                    return (
                      <div
                        key={faq.id}
                        className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[12px] overflow-hidden transition-colors hover:border-[#D5D9E2]"
                      >
                        <button
                          type="button"
                          onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                          className="w-full px-[18px] py-[16px] text-left flex items-center justify-between gap-4 outline-none cursor-pointer"
                        >
                          <span className="text-[13.5px] font-semibold text-[#14151A] dark:text-white leading-snug">
                            {faq.question}
                          </span>
                          <div className="flex items-center gap-2.5 shrink-0">
                            <span className="hidden md:inline px-2 py-0.5 rounded-full bg-[#F4F5F7] dark:bg-slate-800 text-[#666D7C] dark:text-slate-400 text-[11px] font-medium">
                              {faq.category}
                            </span>
                            {isOpen ? (
                              <ChevronUp size={15} className="text-[#949BA8]" />
                            ) : (
                              <ChevronDown size={15} className="text-[#949BA8]" />
                            )}
                          </div>
                        </button>

                        {isOpen && (
                          <div className="px-[18px] pb-[18px] text-[12.5px] text-[#666D7C] dark:text-slate-300 leading-relaxed">
                            {faq.answer}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Bottom Engineering Help Callout matching W0d3WT */}
              <div className="bg-[#FAFAFB] dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[12px] p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-[14px] font-bold text-[#14151A] dark:text-white">
                      Need direct engineering help?
                    </h3>
                    <span className="px-2 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-[10.5px] font-semibold">
                      Reply &lt; 2h
                    </span>
                  </div>
                  <p className="text-[12.5px] text-[#666D7C] mt-0.5">
                    Submit a workspace ticket or start an AI troubleshooting session anytime.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('ticket');
                    setSubmittedTicketId(null);
                  }}
                  className="w-full sm:w-auto h-[36px] px-4 bg-[#18181B] hover:bg-[#27272A] text-white rounded-[8px] text-[12.5px] font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer shrink-0"
                >
                  <Mail size={14} /> Submit Support Ticket
                </button>
              </div>
            </div>
          )}

          {/* TAB 2: AI SUPPORT ASSISTANT */}
          {activeTab === 'chat' && (
            <div className="w-full bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] overflow-hidden flex flex-col h-[min(540px,calc(100dvh-16rem))] min-h-[380px] sm:h-[540px]">
              <div className="px-5 py-3.5 border-b border-[#EAECEF] dark:border-slate-800 flex items-center justify-between bg-[#FAFAFB] dark:bg-slate-900">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-[10px] bg-[#EEF2FF] text-[#7C6AF2] flex items-center justify-center">
                    <Sparkles size={17} />
                  </div>
                  <div>
                    <h3 className="text-[13.5px] font-bold text-[#14151A] dark:text-white">AI Support Assistant</h3>
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#15803D]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A]" />
                      {selectedModelLabel}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setChatMessages([{ ...INITIAL_BOT_MESSAGE, time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }])}
                    disabled={isBotTyping}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#EAECEF] dark:border-slate-700 text-[11px] font-semibold text-[#666D7C] dark:text-slate-300 hover:bg-[#F4F5F7] dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                    title="Mulai ulang percakapan"
                  >
                    <RotateCcw size={12} />
                    Reset
                  </button>
                  <HelpCircle size={16} className="text-[#949BA8]" />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-3.5 bg-white dark:bg-slate-950">
                {chatMessages.map((msg, idx) => (
                  <div key={idx} className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[82%] rounded-[12px] px-4 py-3 text-[13px] leading-relaxed ${
                        msg.sender === 'user'
                          ? 'bg-[#18181B] text-white'
                          : 'bg-[#F8F9FB] dark:bg-slate-900 text-[#14151A] dark:text-slate-200 border border-[#EAECEF] dark:border-slate-800'
                      }`}
                    >
                      {msg.sender === 'user' ? (
                        <p className="whitespace-pre-wrap">{msg.text}</p>
                      ) : (
                        <AiMarkdownRenderer text={msg.text} />
                      )}
                      <span
                        className={`text-[10.5px] block mt-1.5 text-right ${
                          msg.sender === 'user' ? 'text-white/65' : 'text-[#949BA8]'
                        }`}
                      >
                        {msg.time}
                      </span>
                    </div>
                  </div>
                ))}

                {isBotTyping && (
                  <div className="flex justify-start">
                    <div className="bg-[#F8F9FB] dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[12px] px-4 py-3 text-[12.5px] text-[#666D7C] flex items-center gap-2">
                      <Loader2 size={14} className="animate-spin text-[#7C6AF2]" />
                      Menyusun jawaban dari {selectedModelLabel}...
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              <div className="px-4 py-2.5 bg-[#FAFAFB] dark:bg-slate-900 border-t border-[#EAECEF] dark:border-slate-800 flex gap-2 overflow-x-auto">
                {[
                  { label: "Fix UUID 'u1'", q: 'How do I fix the UUID u1 error?' },
                  { label: 'Duplicate Columns', q: 'Why are my Kanban columns duplicated?' },
                  { label: 'Invite External Viewer', q: 'How do I invite an external viewer role?' },
                  { label: 'Seed Demo Data', q: 'How do I seed demo data?' },
                ].map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    disabled={isBotTyping}
                    onClick={() => void submitSupportQuestion(chip.q)}
                    className="px-3 py-1 bg-white hover:bg-[#F4F5F7] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 text-[11.5px] font-medium text-[#14151A] dark:text-slate-300 rounded-full cursor-pointer transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>

              <form
                onSubmit={handleChatSubmit}
                className="p-3.5 bg-white dark:bg-slate-900 border-t border-[#EAECEF] dark:border-slate-800 flex gap-2"
              >
                <input
                  type="text"
                  disabled={isBotTyping}
                  placeholder="Tanyakan apa saja tentang error, fitur, atau troubleshooting..."
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  className="flex-1 min-w-0 px-3.5 py-2 bg-[#F8F9FB] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-[9px] outline-none focus:border-[#7C6AF2] text-[13px] text-[#14151A] dark:text-white disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={!chatInput.trim() || isBotTyping}
                  className="shrink-0 h-[38px] px-4 bg-[#18181B] hover:bg-[#27272A] text-white rounded-[9px] text-[12.5px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                >
                  <Send size={14} /> Send
                </button>
              </form>
            </div>
          )}

          {/* TAB 3: SUBMIT SUPPORT TICKET */}
          {activeTab === 'ticket' && (
            <div className="w-full">
              {submittedTicketId ? (
                <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-8 text-center">
                  <div className="w-12 h-12 bg-[#DCFCE7] text-[#15803D] rounded-[12px] flex items-center justify-center mx-auto mb-4">
                    <CheckCircle2 size={24} />
                  </div>
                  <h3 className="text-[18px] font-bold text-[#14151A] dark:text-white mb-1.5">
                    Ticket Submitted Successfully
                  </h3>
                  <p className="text-[#666D7C] text-[13px] leading-relaxed mb-5 max-w-md mx-auto">
                    Your support ticket has been registered in our queue. Our technical team will follow up via email.
                  </p>
                  <div className="bg-[#FAFAFB] dark:bg-slate-800 px-5 py-3 rounded-[10px] border border-[#EAECEF] dark:border-slate-700 inline-block mb-6">
                    <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[#949BA8] block mb-0.5">
                      Ticket Reference Code
                    </span>
                    <span className="font-mono text-[15px] font-bold text-[#14151A] dark:text-white">
                      {submittedTicketId}
                    </span>
                  </div>
                  <div>
                    <button
                      type="button"
                      onClick={() => setSubmittedTicketId(null)}
                      className="h-[38px] px-5 bg-[#18181B] hover:bg-[#27272A] text-white rounded-[8px] text-[12.5px] font-semibold transition-colors cursor-pointer"
                    >
                      Submit Another Ticket
                    </button>
                  </div>
                </div>
              ) : (
                <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-6">
                  <div className="mb-5">
                    <h3 className="text-[16px] font-bold text-[#14151A] dark:text-white">Submit a Support Ticket</h3>
                    <p className="text-[#666D7C] text-[12.5px] mt-0.5">
                      Describe the issue and our engineering support team will respond within 24 hours.
                    </p>
                  </div>

                  <form onSubmit={handleTicketSubmit} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#666D7C] uppercase tracking-wider mb-1.5">
                          Full Name
                        </label>
                        <div className="relative">
                          <User className="absolute left-3 top-1/2 -translate-y-1/2 text-[#949BA8]" size={15} />
                          <input
                            type="text"
                            required
                            value={ticketForm.name}
                            onChange={(e) => setTicketForm((prev) => ({ ...prev, name: e.target.value }))}
                            placeholder="Your Name"
                            className="w-full h-[38px] pl-9 pr-3 bg-[#F8F9FB] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-[9px] outline-none focus:border-[#7C6AF2] text-[13px] text-[#14151A] dark:text-white"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-[#666D7C] uppercase tracking-wider mb-1.5">
                          Email Address
                        </label>
                        <div className="relative">
                          <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-[#949BA8]" size={15} />
                          <input
                            type="email"
                            required
                            value={ticketForm.email}
                            onChange={(e) => setTicketForm((prev) => ({ ...prev, email: e.target.value }))}
                            placeholder="name@company.com"
                            className="w-full h-[38px] pl-9 pr-3 bg-[#F8F9FB] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-[9px] outline-none focus:border-[#7C6AF2] text-[13px] text-[#14151A] dark:text-white"
                          />
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-[#666D7C] uppercase tracking-wider mb-1.5">
                        Issue Category
                      </label>
                      <div className="relative">
                        <CustomSelect
                          value={ticketForm.category}
                          onChange={(e) => setTicketForm((prev) => ({ ...prev, category: e.target.value }))}
                          className="no-chevron w-full h-[38px] appearance-none pl-3.5 pr-9 bg-[#F8F9FB] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-[9px] outline-none focus:border-[#7C6AF2] text-[13px] text-[#14151A] dark:text-white cursor-pointer"
                        >
                          <option>Database / Supabase</option>
                          <option>Kanban Board &amp; Columns</option>
                          <option>Timeline &amp; Calendar</option>
                          <option>Media &amp; Storage</option>
                          <option>AI Assistant / Copilot</option>
                          <option>Other</option>
                        </CustomSelect>
                        <ChevronDown
                          size={14}
                          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#666D7C]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-[#666D7C] uppercase tracking-wider mb-1.5">
                        Subject
                      </label>
                      <input
                        type="text"
                        required
                        value={ticketForm.subject}
                        onChange={(e) => setTicketForm((prev) => ({ ...prev, subject: e.target.value }))}
                        placeholder="Brief summary of the issue"
                        className="w-full h-[38px] px-3.5 bg-[#F8F9FB] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-[9px] outline-none focus:border-[#7C6AF2] text-[13px] text-[#14151A] dark:text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-[#666D7C] uppercase tracking-wider mb-1.5">
                        Problem Description
                      </label>
                      <textarea
                        required
                        rows={4}
                        value={ticketForm.message}
                        onChange={(e) => setTicketForm((prev) => ({ ...prev, message: e.target.value }))}
                        placeholder="Describe the error or assistance needed..."
                        className="w-full px-3.5 py-2.5 bg-[#F8F9FB] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-[9px] outline-none focus:border-[#7C6AF2] text-[13px] text-[#14151A] dark:text-white resize-y"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={isTicketSubmitting}
                      className="w-full h-[40px] bg-[#18181B] hover:bg-[#27272A] disabled:opacity-50 text-white rounded-[9px] font-semibold text-[13px] transition-colors flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {isTicketSubmitting ? (
                        <>
                          <Loader2 className="animate-spin" size={15} />
                          Submitting Ticket...
                        </>
                      ) : (
                        'Submit Support Ticket'
                      )}
                    </button>
                  </form>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: TICKET HISTORY */}
          {activeTab === 'history' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-[16px] font-bold text-[#14151A] dark:text-white">Your Support Tickets</h3>
                  <p className="text-[#666D7C] text-[12.5px] mt-0.5">
                    Track the status of support requests submitted from your account.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsLoadingTickets(true);
                    if (profile?.id) {
                      ticketService
                        .getMyTickets(profile.id)
                        .then(setMyTickets)
                        .finally(() => setIsLoadingTickets(false));
                    } else {
                      setIsLoadingTickets(false);
                    }
                  }}
                  className="shrink-0 h-[34px] px-3.5 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[8px] text-[12.5px] font-semibold text-[#14151A] dark:text-slate-200 hover:bg-[#F8F9FB] transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  {isLoadingTickets ? <Loader2 size={14} className="animate-spin" /> : <Clock size={14} />}
                  Refresh
                </button>
              </div>

              {isLoadingTickets ? (
                <HelpCenterTicketsSkeleton />
              ) : myTickets.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-12 text-center">
                  <div className="w-12 h-12 bg-[#F4F5F7] dark:bg-slate-800 text-[#949BA8] rounded-[12px] flex items-center justify-center mx-auto mb-3">
                    <MessageSquare size={22} />
                  </div>
                  <h4 className="font-bold text-[#14151A] dark:text-white text-[15px] mb-1">No tickets yet</h4>
                  <p className="text-[#666D7C] text-[13px] mb-5 max-w-sm mx-auto">
                    You have not submitted any support tickets yet.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('ticket')}
                    className="h-[36px] px-4 bg-[#18181B] hover:bg-[#27272A] text-white rounded-[8px] text-[12.5px] font-semibold transition-colors cursor-pointer"
                  >
                    Submit Support Ticket
                  </button>
                </div>
              ) : (
                <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] divide-y divide-[#EAECEF] dark:divide-slate-800 overflow-hidden">
                  {myTickets.map((ticket) => {
                    let statusColor = 'bg-[#F4F5F7] text-[#666D7C]';
                    let statusLabel = 'Unknown';

                    switch (ticket.status) {
                      case 'open':
                        statusColor = 'bg-[#FEF3C7] text-[#B45309]';
                        statusLabel = 'Open';
                        break;
                      case 'in_progress':
                        statusColor = 'bg-[#EEF2FF] text-[#4338CA]';
                        statusLabel = 'In Progress';
                        break;
                      case 'resolved':
                        statusColor = 'bg-[#DCFCE7] text-[#15803D]';
                        statusLabel = 'Resolved';
                        break;
                      case 'closed':
                        statusColor = 'bg-[#F4F5F7] text-[#666D7C]';
                        statusLabel = 'Closed';
                        break;
                    }

                    return (
                      <div key={ticket.id} className="p-5 hover:bg-[#FAFAFB] dark:hover:bg-slate-800/40 transition-colors">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-2 py-0.5 rounded-[6px] text-[11px] font-mono font-semibold bg-[#F4F5F7] dark:bg-slate-800 text-[#14151A] dark:text-slate-200">
                              {ticket.ticket_number}
                            </span>
                            <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${statusColor}`}>
                              {statusLabel}
                            </span>
                          </div>
                          <span className="text-[11.5px] text-[#949BA8]">
                            {ticket.category} •{' '}
                            {new Date(ticket.created_at).toLocaleDateString('en-US', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </span>
                        </div>
                        <h4 className="font-semibold text-[#14151A] dark:text-white text-[14px]">{ticket.subject}</h4>
                        <p className="text-[12.5px] text-[#666D7C] dark:text-slate-300 mt-1.5 leading-relaxed whitespace-pre-wrap">
                          {ticket.message}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
