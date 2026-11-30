import React, { useState, useMemo } from 'react';
import { 
  BookOpen, 
  HelpCircle, 
  Send, 
  Search, 
  ChevronDown, 
  ChevronUp, 
  Loader2, 
  Sparkles, 
  CheckCircle2, 
  MessageSquare, 
  AlertTriangle, 
  Users, 
  Layers, 
  Settings, 
  LifeBuoy, 
  User, 
  Mail,
  Shield,
  Clock,
  ExternalLink
} from 'lucide-react';
import { getInitials } from '../lib/utils';
import { ticketService } from '../services/ticketService';
import { emailService } from '../services/emailService';
import { notificationService } from '../services/notificationService';
import { useAuthStore } from '../store/authStore';
import { useAppStore } from '../store/appStore';
import { showToast } from '../lib/toast';
import { supabase } from '../lib/supabase';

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
  const [openFaqId, setOpenFaqId] = useState<number | null>(null);
  
  // History State
  const [myTickets, setMyTickets] = useState<any[]>([]);
  const [isLoadingTickets, setIsLoadingTickets] = useState(false);

  // Chatbot State
  const [chatMessages, setChatMessages] = useState<Array<{ sender: 'user' | 'bot'; text: string; time: string }>>([
    { sender: 'bot', text: 'Hello! I am the MediaFlow Pro AI Support Assistant. Ask me anything about database errors, seeding data, or workspace features!', time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }
  ]);
  const [chatInput, setChatInput] = useState('');
  const [isBotTyping, setIsBotTyping] = useState(false);

  // Ticket Form State
  const [ticketForm, setTicketForm] = useState({
    name: '',
    email: '',
    category: 'Database / Supabase',
    subject: '',
    message: ''
  });
  const [isTicketSubmitting, setIsTicketSubmitting] = useState(false);
  const [submittedTicketId, setSubmittedTicketId] = useState<string | null>(null);

  const categories = [
    { name: 'Getting Started', label: 'Getting Started', icon: BookOpen, color: 'text-blue-500 bg-blue-50 dark:bg-blue-950/30' },
    { name: 'Boards & Columns', label: 'Kanban Board', icon: Layers, color: 'text-purple-500 bg-purple-50 dark:bg-purple-950/30' },
    { name: 'Team & Profiles', label: 'Team Members', icon: Users, color: 'text-emerald-500 bg-emerald-50 dark:bg-emerald-950/30' },
    { name: 'Supabase & SQL', label: 'Database & SQL', icon: Shield, color: 'text-rose-500 bg-rose-50 dark:bg-rose-950/30' },
    { name: 'AI Assistant', label: 'AI Copilot', icon: Sparkles, color: 'text-amber-500 bg-amber-50 dark:bg-amber-950/30' },
    { name: 'Workspace Settings', label: 'Settings', icon: Settings, color: 'text-slate-500 bg-slate-100 dark:bg-slate-800/50' },
  ];

  const faqs: FAQItem[] = [
    {
      id: 1,
      category: 'Supabase & SQL',
      question: 'Why does "invalid input syntax for type uuid: u1" appear when saving?',
      answer: 'This error occurs because the application previously used a mock ID ("u1") from test data that is not a valid UUID format. We have updated the code in TaskDetailDrawer and MyTasksPage to use the real UUID from your active Supabase account (useAuthStore().profile.id). Make sure you have registered and logged in with a real account.'
    },
    {
      id: 2,
      category: 'Boards & Columns',
      question: 'Why are Kanban columns like "Idea" or "Draft" duplicated?',
      answer: 'This happens due to a "race condition" during the initial parallel creation of default columns in the browser. We have optimized this process into a single bulk insert (createSections). To clean up any duplicate columns already in your database, run the SQL merger script from supabase/fix_duplicate_sections.sql in Supabase SQL Editor.'
    },
    {
      id: 3,
      category: 'Getting Started',
      question: 'Why do tasks appear in Board view but not in List view?',
      answer: 'Previously, the List view (ProjectListView) was reading from a local mock store (useAppStore) while Board read directly from Supabase. We have aligned ProjectListView to fetch data directly from taskService and sectionService in Supabase, so all tasks are synchronized in real-time.'
    },
    {
      id: 4,
      category: 'Supabase & SQL',
      question: 'How do I seed 20 team members and demo campaign data into the database?',
      answer: 'Copy and run the contents of the supabase/seed_20_users.sql file directly in the SQL Editor panel on your Supabase Dashboard. This script will safely insert 20 mock team members with various roles (Designer, Writer, Editor, etc.) into the profiles and auth.users tables.'
    },
    {
      id: 5,
      category: 'AI Assistant',
      question: 'How do I use the AI Assistant for social media captions?',
      answer: 'Click the Sparkles icon in the top-right corner of the app to open the AI Copilot panel. From there, you can enter your content draft and ask the AI to generate compelling caption recommendations, popular hashtags, or perform instant content sentiment analysis.'
    },
    {
      id: 6,
      category: 'Workspace Settings',
      question: 'How do I switch the Supabase database connection to my own project?',
      answer: 'Simply open the `.env` file at the project root directory and replace the values of VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY with the API credentials from your own Supabase project, which can be found in the Settings > API panel.'
    }
  ];

  // Filtering FAQs based on search and selected category
  const filteredFaqs = useMemo(() => {
    return faqs.filter(faq => {
      const matchesCategory = !selectedCategory || faq.category === selectedCategory;
      const matchesSearch = !searchQuery.trim() || 
        faq.question.toLowerCase().includes(searchQuery.toLowerCase()) || 
        faq.answer.toLowerCase().includes(searchQuery.toLowerCase());
      return matchesCategory && matchesSearch;
    });
  }, [searchQuery, selectedCategory]);

  // Handle chatbot query matching
  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;

    const userQuery = chatInput.trim();
    const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    
    // Add user message
    setChatMessages(prev => [...prev, { sender: 'user', text: userQuery, time: timestamp }]);
    setChatInput('');
    setIsBotTyping(true);

    // Simulate thinking delay
    setTimeout(() => {
      let botResponse = 'Sorry, I did not understand your question. Please try keywords like "uuid", "duplicate", "seeding", "timeline", or "ai".';
      
      const queryLower = userQuery.toLowerCase();
      if (queryLower.includes('uuid') || queryLower.includes('u1')) {
        botResponse = 'For the "invalid input syntax for type uuid: u1" error, this is caused by a mock ID used previously. The fix is to ensure the code in TaskDetailDrawer and MyTasksPage fetches the active profile from useAuthStore() which holds a valid UUID from Supabase auth.';
      } else if (queryLower.includes('duplicate') || queryLower.includes('column') || queryLower.includes('double') || queryLower.includes('duplikat') || queryLower.includes('kolom')) {
        botResponse = 'Duplicate columns occur due to a race condition during initial setup. Run the public.fix_duplicate_sections.sql script in your Supabase SQL Editor to move tasks to the oldest column and delete any empty duplicate columns.';
      } else if (queryLower.includes('seeding') || queryLower.includes('demo') || queryLower.includes('import')) {
        botResponse = 'To seed demo data (campaigns, tasks, and 20 profiles), copy the script from "supabase/seed_20_users.sql" and execute it directly in the Supabase Dashboard SQL Editor.';
      } else if (queryLower.includes('timeline') || queryLower.includes('gantt')) {
        botResponse = 'Timeline view (Gantt Chart) maps task duration based on start_date and due_date. You can drag task bars or use the Links Manager panel to add dependencies between tasks.';
      } else if (queryLower.includes('ai') || queryLower.includes('copilot') || queryLower.includes('caption')) {
        botResponse = 'The AI Copilot Assistant can be accessed via the Sparkles button in the top right. Enter your brief details to generate captions, hashtags, or a content summary automatically.';
      }

      setChatMessages(prev => [...prev, { 
        sender: 'bot', 
        text: botResponse, 
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) 
      }]);
      setIsBotTyping(false);
    }, 1000);
  };

  const { profile, workspace: activeWorkspace } = useAuthStore();

  React.useEffect(() => {
    if (activeTab === 'history' && profile?.id) {
      setIsLoadingTickets(true);
      ticketService.getMyTickets(profile.id)
        .then(setMyTickets)
        .catch(err => console.error("Failed to fetch tickets:", err))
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
        workspace_id: activeWorkspace?.id
      });
      
      setSubmittedTicketId(ticketNumber);
      
      // Send confirmation email to ticket submitter
      if (activeWorkspace?.id) {
        emailService.sendEmail({
          workspaceId: activeWorkspace.id,
          to: ticketForm.email,
          subject: `[Support] Ticket Received: ${ticketNumber} - ${ticketForm.subject}`,
          templateType: 'alert',
          templateData: {
            message: `Hello ${ticketForm.name},<br/><br/>Thank you for contacting MediaFlow Support. Your ticket with reference code <strong>${ticketNumber}</strong> has been successfully received.<br/><br/><strong>Category:</strong> ${ticketForm.category}<br/><strong>Subject:</strong> ${ticketForm.subject}<br/><br/>Our technical team will respond to your message within 24 hours.<br/><br/>Best regards,<br/>MediaFlow Support Team`
          }
        }).catch(err => console.error("Failed to send email:", err));

        // Send in-app notification to all Super Admins
        supabase.from('profiles').select('id').eq('is_super_admin', true).then(({ data: superAdmins }) => {
          if (superAdmins) {
            superAdmins.forEach(admin => {
              notificationService.createNotification({
                user_id: admin.id,
                workspace_id: activeWorkspace.id,
                title: 'New Support Ticket Submitted',
                body: `[${ticketNumber}] ${ticketForm.name} submitted a support ticket: ${ticketForm.subject}`,
                type: 'mention',
                link: '/admin/support'
              }).catch(err => console.error("Failed to send admin notification:", err));
            });
          }
        });
      }

      setTicketForm({
        name: '',
        email: '',
        category: 'Database / Supabase',
        subject: '',
        message: ''
      });
      showToast.success("Your ticket has been submitted successfully!");
    } catch (error: any) {
      console.error("Failed to submit ticket:", error);
      showToast.error(`Failed to submit ticket: ${error?.message || 'Please check your database connection'}`);
    } finally {
      setIsTicketSubmitting(false);
    }
  };

  return (
    <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-slate-50 dark:bg-slate-900/40 overflow-hidden relative">
      {/* Header */}
      <div className="page-command-bar flex-shrink-0 px-4 sm:px-6 py-4 sm:py-6 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 z-10 relative">
        <div className="page-command-title">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
            <div className="w-9 h-9 bg-indigo-600 rounded-xl flex items-center justify-center shadow-sm shadow-indigo-500/20">
              <LifeBuoy size={18} className="text-white" />
            </div>
            Help Center & Support
          </h1>
          <p className="text-slate-500 text-xs mt-1.5 ml-[46px]">
            Find guides, resolve database errors, or ask our support team.
          </p>
        </div>
        
        {activeTab === 'faq' && (
          <div className="page-command-actions flex items-center gap-2 flex-shrink-0 w-full sm:w-auto justify-between sm:justify-start">
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-3 top-2.5 text-slate-400" size={16} />
              <input 
                type="text" 
                placeholder="Search solutions or keywords..." 
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2 bg-slate-50 dark:bg-slate-900 text-sm text-slate-800 dark:text-white rounded-xl border border-slate-200 dark:border-slate-700 focus:ring-2 focus:ring-indigo-400 outline-none transition-all shadow-sm"
              />
            </div>
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto w-full p-4 sm:p-6 space-y-6 pb-24">

      {/* Main Container */}
      <div className="max-w-6xl mx-auto px-6 py-10">
        
        {/* Navigation Tabs */}
        <div className="flex border-b border-slate-200 dark:border-slate-800 mb-8 overflow-x-auto gap-4">
          <button type="button" 
            onClick={() => { setActiveTab('faq'); setSubmittedTicketId(null); }}
            className={`pb-4 px-2 font-bold text-sm sm:text-base border-b-2 transition-all flex items-center gap-2 ${activeTab === 'faq' ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400' : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}
          >
            <HelpCircle size={18} /> Documentation & FAQ
          </button>
          <button type="button" 
            onClick={() => { setActiveTab('chat'); setSubmittedTicketId(null); }}
            className={`pb-4 px-2 font-bold text-sm sm:text-base border-b-2 transition-all flex items-center gap-2 ${activeTab === 'chat' ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400' : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}
          >
            <Sparkles size={18} /> Ask AI Support
          </button>
          <button type="button" 
            onClick={() => { setActiveTab('ticket'); setSubmittedTicketId(null); }}
            className={`pb-4 px-2 font-bold text-sm sm:text-base border-b-2 transition-all flex items-center gap-2 ${activeTab === 'ticket' ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400' : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}
          >
            <MessageSquare size={18} /> Submit Support Ticket
          </button>
          <button type="button" 
            onClick={() => { setActiveTab('history'); setSubmittedTicketId(null); }}
            className={`pb-4 px-2 font-bold text-sm sm:text-base border-b-2 transition-all flex items-center gap-2 ${activeTab === 'history' ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400' : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}
          >
            <Clock size={18} /> Ticket History
          </button>
        </div>

        {/* TAB 1: FAQ & DOCUMENTATION */}
        {activeTab === 'faq' && (
          <div className="space-y-10">
            {/* Category Filter Cards */}
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
              {categories.map((cat) => {
                const IconComp = cat.icon;
                const isSelected = selectedCategory === cat.name;
                return (
                  <button type="button"
                    key={cat.name}
                    onClick={() => setSelectedCategory(isSelected ? null : cat.name)}
                    className={`flex flex-col items-center justify-center p-4 rounded-2xl border transition-all text-center cursor-pointer shadow-sm ${
                      isSelected 
                        ? 'bg-indigo-600 border-indigo-600 text-white dark:bg-indigo-600' 
                        : 'bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:scale-[1.02]'
                    }`}
                  >
                    <div className={`p-2.5 rounded-xl mb-3 ${isSelected ? 'bg-white/20 text-white' : cat.color}`}>
                      <IconComp size={20} />
                    </div>
                    <span className="text-xs font-bold tracking-wide">{cat.label}</span>
                  </button>
                );
              })}
            </div>

            {/* FAQs List */}
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-xl font-bold text-slate-800 dark:text-white flex items-center gap-2">
                  <HelpCircle className="text-indigo-500" size={20} />
                  Popular Questions
                </h2>
                {selectedCategory && (
                  <button type="button" 
                    onClick={() => setSelectedCategory(null)}
                    className="text-xs text-indigo-600 dark:text-indigo-400 font-semibold hover:underline"
                  >
                    Reset Filter
                  </button>
                )}
              </div>

              {filteredFaqs.length === 0 ? (
                <div className="p-8 text-center bg-white dark:bg-slate-800 border border-dashed border-slate-200 dark:border-slate-800 rounded-3xl text-slate-400">
                  <AlertTriangle className="mx-auto mb-2 text-slate-300" size={32} />
                  <p className="font-semibold text-sm">No FAQ solutions match your search.</p>
                  <button type="button" 
                    onClick={() => { setSearchQuery(''); setSelectedCategory(null); }} 
                    className="mt-4 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    Show All Questions
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-800/60 rounded-3xl overflow-hidden shadow-sm">
                  {filteredFaqs.map((faq) => {
                    const isOpen = openFaqId === faq.id;
                    return (
                      <div key={faq.id} className="transition-colors hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                        <button type="button"
                          onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                          className="w-full px-6 py-5 text-left flex items-center justify-between font-bold text-slate-800 dark:text-white gap-4 outline-none"
                        >
                          <span className="text-sm sm:text-base leading-relaxed">{faq.question}</span>
                          <div className="flex items-center gap-2 flex-shrink-0">
                            <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400 rounded-md hidden sm:inline">
                              {faq.category}
                            </span>
                            {isOpen ? <ChevronUp size={18} className="text-slate-400" /> : <ChevronDown size={18} className="text-slate-400" />}
                          </div>
                        </button>
                        
                        {isOpen && (
                          <div className="px-6 pb-6 text-sm text-slate-600 dark:text-slate-300 leading-relaxed border-t border-slate-50 dark:border-slate-800/40 pt-4 animate-in slide-in-from-top-2 duration-200">
                            {faq.answer}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: SIMULATED AI SUPPORT BOT */}
        {activeTab === 'chat' && (
          <div className="max-w-[95vw] sm:max-w-2xl mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-xl overflow-hidden flex flex-col h-[550px] relative">
            
            {/* Header */}
            <div className="bg-slate-900 text-white p-4 flex items-center gap-3 border-b border-slate-800">
              <div className="w-10 h-10 rounded-2xl bg-indigo-600 flex items-center justify-center text-white shadow-md">
                <Sparkles size={20} className="animate-pulse" />
              </div>
              <div>
                <h3 className="font-extrabold text-sm tracking-wide">AI SUPPORT AGENT</h3>
                <div className="flex items-center gap-1.5 text-xs text-emerald-400">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
                <span>Online & Active</span>
                </div>
              </div>
            </div>

            {/* Messages Screen */}
            <div className="flex-1 overflow-y-auto p-6 space-y-4 bg-slate-50/50 dark:bg-slate-900/10">
              {chatMessages.map((msg, idx) => (
                <div key={idx} className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'} animate-in fade-in duration-200`}>
                  <div className={`max-w-[80%] rounded-2xl p-4 shadow-sm text-sm leading-relaxed ${
                    msg.sender === 'user' 
                      ? 'bg-indigo-600 text-white rounded-br-none' 
                      : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-bl-none border border-slate-100 dark:border-slate-800/80'
                  }`}>
                    <p>{msg.text}</p>
                    <span className={`text-[10px] block mt-1.5 ${msg.sender === 'user' ? 'text-indigo-200' : 'text-slate-400'} text-right`}>
                      {msg.time}
                    </span>
                  </div>
                </div>
              ))}

              {isBotTyping && (
                <div className="flex justify-start">
                  <div className="bg-white dark:bg-slate-800 border border-slate-100 dark:border-slate-800 rounded-2xl rounded-bl-none p-4 shadow-sm text-sm text-slate-400 flex items-center gap-2">
                    <Loader2 size={16} className="animate-spin text-indigo-500" />
                    AI is composing a response...
                  </div>
                </div>
              )}
            </div>

            {/* Quick Keywords Chips */}
            <div className="p-3 bg-white dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 flex gap-2 overflow-x-auto">
              <button type="button" 
                onClick={() => { setChatInput('How do I fix the UUID u1 error?'); }}
                className="px-3 py-1.5 bg-slate-100 hover:bg-indigo-50 dark:bg-slate-800 dark:hover:bg-indigo-950 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 rounded-full cursor-pointer transition-colors whitespace-nowrap flex-shrink-0"
              >
                💡 Fix UUID 'u1'
              </button>
              <button type="button" 
                onClick={() => { setChatInput('Why are my Kanban columns duplicated?'); }}
                className="px-3 py-1.5 bg-slate-100 hover:bg-indigo-50 dark:bg-slate-800 dark:hover:bg-indigo-950 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 rounded-full cursor-pointer transition-colors whitespace-nowrap flex-shrink-0"
              >
                🛠️ Duplicate Columns
              </button>
              <button type="button" 
                onClick={() => { setChatInput('How do I seed demo data?'); }}
                className="px-3 py-1.5 bg-slate-100 hover:bg-indigo-50 dark:bg-slate-800 dark:hover:bg-indigo-950 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 rounded-full cursor-pointer transition-colors whitespace-nowrap flex-shrink-0"
              >
                📂 Seed Demo Data
              </button>
            </div>

            {/* Input Bar */}
            <form onSubmit={handleChatSubmit} className="p-4 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex gap-2">
              <input 
                type="text" 
                placeholder="Type your question here..." 
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                className="flex-1 px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-1 focus:ring-indigo-500 text-sm dark:text-white"
              />
              <button 
                type="submit"
                className="p-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-md cursor-pointer transition-colors"
              >
                <Send size={16} />
              </button>
            </form>
          </div>
        )}

        {/* TAB 3: CONTACT FORM / SUPPORT TICKET */}
        {activeTab === 'ticket' && (
          <div className="max-w-xl mx-auto">
            {submittedTicketId ? (
              <div className="bg-white dark:bg-slate-800 border border-emerald-100 dark:border-emerald-900/30 rounded-3xl p-8 text-center shadow-lg animate-in zoom-in-95 duration-300">
                <div className="w-16 h-16 bg-emerald-50 dark:bg-emerald-950 text-emerald-500 rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-inner">
                  <CheckCircle2 size={32} className="animate-bounce" />
                </div>
                <h3 className="text-2xl font-black text-slate-900 dark:text-white mb-2">Ticket Submitted Successfully!</h3>
                <p className="text-slate-500 dark:text-slate-400 text-sm leading-relaxed mb-6">
                  Your support ticket has been registered in our system queue. The technical support team will review your issue shortly.
                </p>
                <div className="bg-slate-50 dark:bg-slate-900 p-4 rounded-2xl border border-slate-100 dark:border-slate-800 inline-block mb-8">
                  <span className="text-xs font-semibold text-slate-400 block mb-1">TICKET REFERENCE CODE</span>
                  <span className="font-mono text-lg font-bold text-slate-700 dark:text-indigo-400 tracking-wider">{submittedTicketId}</span>
                </div>
                <button type="button" 
                  onClick={() => setSubmittedTicketId(null)}
                  className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold transition-colors shadow-lg cursor-pointer"
                >
                  Submit Another Ticket
                </button>
              </div>
            ) : (
              <div className="bg-white dark:bg-slate-800/80 border border-slate-200/60 dark:border-slate-800/60 rounded-3xl p-8 shadow-md">
                <div className="mb-6">
                  <h3 className="text-xl font-extrabold text-slate-900 dark:text-white">Submit a Support Ticket</h3>
                  <p className="text-slate-500 dark:text-slate-400 text-sm mt-1">We typically respond within 24 hours.</p>
                </div>

                <form onSubmit={handleTicketSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">Full Name</label>
                      <div className="relative">
                        <User className="absolute left-3.5 top-3 text-slate-400" size={16} />
                        <input 
                          type="text" 
                          required
                          value={ticketForm.name}
                          onChange={(e) => setTicketForm(prev => ({ ...prev, name: e.target.value }))}
                          placeholder="Your Name"
                          className="w-full pl-10 pr-3 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-1 focus:ring-indigo-500 text-sm dark:text-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">Email Address</label>
                      <div className="relative">
                        <Mail className="absolute left-3.5 top-3 text-slate-400" size={16} />
                        <input 
                          type="email" 
                          required
                          value={ticketForm.email}
                          onChange={(e) => setTicketForm(prev => ({ ...prev, email: e.target.value }))}
                          placeholder="name@company.com"
                          className="w-full pl-10 pr-3 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-1 focus:ring-indigo-500 text-sm dark:text-white"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">Issue Category</label>
                    <select
                      value={ticketForm.category}
                      onChange={(e) => setTicketForm(prev => ({ ...prev, category: e.target.value }))}
                      className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-1 focus:ring-indigo-500 text-sm dark:text-slate-700 dark:text-slate-300"
                    >
                      <option>Database / Supabase</option>
                      <option>Kanban Board & Columns</option>
                      <option>Timeline & Calendar</option>
                      <option>AI Assistant / Copilot</option>
                      <option>Other</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">Subject</label>
                    <input 
                      type="text" 
                      required
                      value={ticketForm.subject}
                      onChange={(e) => setTicketForm(prev => ({ ...prev, subject: e.target.value }))}
                      placeholder="Brief summary of the issue"
                      className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-1 focus:ring-indigo-500 text-sm dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">Problem Description</label>
                    <textarea 
                      required
                      rows={4}
                      value={ticketForm.message}
                      onChange={(e) => setTicketForm(prev => ({ ...prev, message: e.target.value }))}
                      placeholder="Describe in detail the error or what assistance you need..."
                      className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-1 focus:ring-indigo-500 text-sm dark:text-white"
                    />
                  </div>

                  <button 
                    type="submit"
                    disabled={isTicketSubmitting}
                    className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white rounded-xl font-bold transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer mt-6"
                  >
                    {isTicketSubmitting ? (
                      <>
                        <Loader2 className="animate-spin" size={16} />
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
          <div className="max-w-4xl mx-auto space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Clock className="text-indigo-500" size={24} /> Ticket History
                </h3>
                <p className="text-slate-500 dark:text-slate-400 text-sm mt-1">Track the status of support tickets you have submitted.</p>
              </div>
              <button type="button" 
                onClick={() => {
                  setIsLoadingTickets(true);
                  if (profile?.id) ticketService.getMyTickets(profile.id).then(setMyTickets).finally(() => setIsLoadingTickets(false));
                }}
                className="px-4 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors shadow-sm flex items-center gap-2"
              >
                {isLoadingTickets ? <Loader2 size={16} className="animate-spin" /> : <Clock size={16} />}
                Refresh
              </button>
            </div>

            {isLoadingTickets ? (
              <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-3xl p-12 flex flex-col items-center justify-center shadow-sm">
                <Loader2 className="animate-spin text-indigo-500 mb-4" size={32} />
                <p className="text-slate-500">Loading ticket history...</p>
              </div>
            ) : myTickets.length === 0 ? (
              <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-3xl p-12 text-center shadow-sm">
                <div className="w-16 h-16 bg-slate-100 dark:bg-slate-900 text-slate-400 rounded-full flex items-center justify-center mx-auto mb-4">
                  <MessageSquare size={24} />
                </div>
                <h4 className="font-bold text-slate-800 dark:text-slate-200 text-lg mb-2">No tickets yet</h4>
                <p className="text-slate-500 text-sm mb-6 max-w-sm mx-auto">You have not submitted any support tickets yet. If you encounter an issue, don't hesitate to contact us.</p>
                <button type="button" 
                  onClick={() => setActiveTab('ticket')}
                  className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold transition-colors shadow-sm"
                >
                  Submit a Ticket Now
                </button>
              </div>
            ) : (
              <div className="grid gap-4">
                {myTickets.map(ticket => {
                  let statusColor = "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300";
                  let statusLabel = "Unknown";
                  
                  switch (ticket.status) {
                    case 'open':
                      statusColor = "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 border border-amber-200 dark:border-amber-800/50";
                      statusLabel = "Waiting in Queue (Open)";
                      break;
                    case 'in_progress':
                      statusColor = "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 border border-blue-200 dark:border-blue-800/50";
                      statusLabel = "Being Handled (In Progress)";
                      break;
                    case 'resolved':
                      statusColor = "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/50";
                      statusLabel = "Successfully Resolved";
                      break;
                    case 'closed':
                      statusColor = "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-400 border border-slate-200 dark:border-slate-700";
                      statusLabel = "Closed";
                      break;
                  }

                  return (
                    <div key={ticket.id} className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden group">
                      {ticket.status === 'resolved' && <div className="absolute top-0 right-0 w-16 h-16 bg-emerald-500/10 rounded-bl-full pointer-events-none -mr-2 -mt-2"></div>}
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2 mb-2">
                            <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-slate-100 dark:bg-slate-700 text-slate-500">
                              {ticket.ticket_number}
                            </span>
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${statusColor}`}>
                              {statusLabel}
                            </span>
                          </div>
                          <h4 className="font-bold text-slate-900 dark:text-white text-base leading-tight">
                            {ticket.subject}
                          </h4>
                          <div className="flex items-center gap-3 text-xs text-slate-500 font-medium">
                            <span>{ticket.category}</span>
                            <span>•</span>
                            <span>{new Date(ticket.created_at).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                          </div>
                        </div>
                      </div>
                      <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-700/50">
                        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap line-clamp-3 group-hover:line-clamp-none transition-all">
                          {ticket.message}
                        </p>
                      </div>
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
