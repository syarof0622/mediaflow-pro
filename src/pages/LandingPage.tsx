import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { 
  ArrowRight, 
  CheckCircle2, 
  BarChart3, 
  Zap, 
  Shield, 
  Calendar as CalendarIcon, 
  Image as ImageIcon, 
  MessageSquare, 
  Users, 
  PenTool, 
  FolderKanban,
  Edit3,
  Sparkles, 
  User,
  Menu,
  X,
  ChevronDown,
  ChevronUp,
  ArrowUp,
  Star,
  HelpCircle,
  Activity,
  Layers,
  Globe,
  Check
} from 'lucide-react';
import { DEFAULT_LANDING_PAGE_CONFIG, useAppStore } from '../store/appStore';

function SparklesIcon(props: any) { return <Sparkles {...props} />; }

interface FaqItem {
  question: string;
  answer: string;
  category: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    category: 'General',
    question: 'Apa itu MediaFlow Pro dan untuk siapa platform ini dirancang?',
    answer: 'MediaFlow Pro adalah platform manajemen alur kerja media & tim konten serba ada. Dirancang khusus untuk tim media sosial, humas lembaga/instansi, redaksi berita, dan produsen konten untuk mengelola ide, kalender editorial, persetujuan konten, hingga analitik hasil publikasi dalam satu ruang kerja.'
  },
  {
    category: 'Workflow',
    question: 'Bagaimana sistem persetujuan konten (Approval Workflow) bekerja?',
    answer: 'Setiap konten bergerak secara transparan melalui tahap persetujuan: Draft -> In Review -> Needs Revision -> Approved -> Scheduled -> Published. Peninjau dapat memberikan catatan revisi, tag anggota tim, dan menyetujui draf langsung tanpa harus berpindah aplikasi.'
  },
  {
    category: 'AI Assistant',
    question: 'Apakah MediaFlow Pro memiliki fitur AI kecerdasan buatan?',
    answer: 'Ya! MediaFlow Pro dilengkapi dengan AI Assistant cerdas yang dapat membantu menulis draf caption, membuat ide kampanye, mengubah gaya bahasa (misal: dari siaran pers resmi ke naskah TikTok santai), merangkum naskah, hingga merekomendasikan hashtag relevan.'
  },
  {
    category: 'Security',
    question: 'Seberapa aman data draf media dan berkas kami?',
    answer: 'Keamanan adalah prioritas utama. MediaFlow Pro dibangun di atas infrastruktur Supabase dengan Autentikasi ketat, enkripsi database, serta kontrol akses berbasis peran (Row-Level Security / RLS). Seluruh berkas media dan draf terlindungi secara khusus.'
  },
  {
    category: 'Integration',
    question: 'Apakah aplikasi dapat berjalan dalam mode demo tanpa Supabase live?',
    answer: 'Bisa! MediaFlow Pro mendukung Mode Demo secara out-of-the-box, memungkinkan tim Anda menguji seluruh fitur visual, simulasi alur kerja, dan manajemen tugas secara instan sebelum melakukan penyambungan ke database Supabase live.'
  },
  {
    category: 'Collaboration',
    question: 'Bagaimana cara tim berkolaborasi secara real-time?',
    answer: 'Platform ini mendukung sinking otomatis secara real-time. Perubahan status tugas, komentar baru, jadwal kalender, serta pengunggahan aset langsung terbarui di layar seluruh anggota tim tanpa perlu melakukan refresh halaman.'
  }
];

const TESTIMONIALS = [
  {
    name: 'Ahmad Fauzi',
    role: 'Head of Social Media',
    org: 'Kemenag Media Center',
    avatar: 'AF',
    color: 'bg-indigo-600',
    content: 'MediaFlow Pro mengubah cara tim kami mempublikasikan konten harian. Proses review naskah dan aset grafis jadi 3x lebih cepat tanpa ada revisi yang terlewat.',
    stars: 5
  },
  {
    name: 'Siti Rahmawati',
    role: 'Chief Editor & Content Strategist',
    org: 'Duta Media Network',
    avatar: 'SR',
    color: 'bg-emerald-600',
    content: 'Kalender editorial visual dan AI caption assistant sangat membantu tim saat kehabisan ide. Manajemen kampanye besar kini jauh lebih teratur.',
    stars: 5
  },
  {
    name: 'Budi Santoso',
    role: 'PR & Comms Lead',
    org: 'Madrasah Digital Indonesia',
    avatar: 'BS',
    color: 'bg-violet-600',
    content: 'Hak akses berbasis peran dan riwayat perubahan membuat dokumen publikasi aman. Sangat direkomendasikan untuk humas instansi.',
    stars: 5
  }
];

export function LandingPage() {
  const { landingPageConfig } = useAppStore();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [showBackToTop, setShowBackToTop] = useState(false);

  const { template, heroTitle, heroSubtitle, menuLinks } = landingPageConfig || { 
    template: 'default', 
    heroTitle: '', 
    heroSubtitle: '', 
    menuLinks: [] 
  };

  const defaultTitle = 'From content ideas to published posts — manage your entire media workflow in one place.';
  const defaultSubtitle = 'Plan social media content, assign creative tasks, review designs, approve captions, track campaigns, and measure performance with an AI-powered media team workspace.';

  const displayTitle = heroTitle && heroTitle.trim().length > 0 ? heroTitle : defaultTitle;
  const displaySubtitle = heroSubtitle && heroSubtitle.trim().length > 0 ? heroSubtitle : defaultSubtitle;

  const normalizedMenuLinks = (menuLinks && menuLinks.length > 0)
    ? (() => {
        const filteredLinks = menuLinks
          .map(link => ({
            label: typeof link?.label === 'string' ? link.label.trim() : '',
            href: typeof link?.href === 'string' ? link.href.trim() : ''
          }))
          .filter(link => link.label.length > 0 && link.href.length > 0)
          .map(link =>
            link.href === '#pricing'
              ? { label: 'Security', href: '#security' }
              : link
          );
        return filteredLinks.length > 0 ? filteredLinks : DEFAULT_LANDING_PAGE_CONFIG.menuLinks;
      })()
    : DEFAULT_LANDING_PAGE_CONFIG.menuLinks;

  // Scroll listener for Back to Top button
  useEffect(() => {
    const handleScroll = () => {
      if (window.scrollY > 400) {
        setShowBackToTop(true);
      } else {
        setShowBackToTop(false);
      }
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const toggleFaq = (index: number) => {
    setOpenFaqIndex(openFaqIndex === index ? null : index);
  };

  return (
    <div className="h-full min-h-screen bg-slate-50 text-slate-900 flex flex-col font-sans selection:bg-indigo-500/30 overflow-y-auto overflow-x-hidden overscroll-y-contain relative scroll-smooth">
      
      {/* Background pattern */}
      <div className="absolute inset-0 z-0 bg-[radial-gradient(circle_at_center,rgba(99,102,241,0.05)_1px,transparent_1px)] bg-[size:24px_24px] pointer-events-none" />

      {/* 1. Premium Floating Navbar */}
      <div className="sticky top-2 sm:top-4 z-40 px-2.5 sm:px-6 max-w-7xl mx-auto w-full pointer-events-auto">
        <header className="bg-white/90 backdrop-blur-xl border border-slate-200/80 shadow-lg shadow-slate-200/40 rounded-xl sm:rounded-2xl px-3.5 sm:px-6 lg:px-8 h-15 sm:h-20 flex items-center justify-between transition-all">
          <Link to="/" className="flex items-center gap-2 sm:gap-2.5 text-indigo-950 font-bold text-lg sm:text-2xl tracking-tight hover:opacity-90 transition-opacity flex-shrink-0">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-lg shadow-indigo-600/25">
              <CheckCircle2 size={20} strokeWidth={2.5} className="sm:hidden" />
              <CheckCircle2 size={22} strokeWidth={2.5} className="hidden sm:block" />
            </div>
            <span className="text-slate-900 font-extrabold">MediaFlow Pro</span>
          </Link>

          {/* Desktop Navigation Links */}
          <div className="hidden lg:flex items-center gap-5 xl:gap-8 text-sm font-semibold text-slate-600">
            {normalizedMenuLinks.map((link, i) => (
              <a 
                key={i} 
                href={link.href} 
                className="hover:text-indigo-600 transition-colors py-1.5 px-2 rounded-lg hover:bg-slate-100/60 relative group text-xs xl:text-sm whitespace-nowrap"
              >
                {link.label}
                <span className="absolute bottom-0 left-2 right-2 h-0.5 bg-indigo-600 transform scale-x-0 transition-transform duration-200 group-hover:scale-x-100 rounded-full" />
              </a>
            ))}
          </div>

          {/* Desktop Header Actions */}
          <div className="hidden sm:flex items-center gap-2.5 sm:gap-4 flex-shrink-0">
            <Link to="/login" className="text-sm font-semibold text-slate-700 hover:text-indigo-600 px-3.5 py-2 rounded-xl hover:bg-slate-100/60 transition-colors">
              Log in
            </Link>
            <Link to="/dashboard" className="text-xs sm:text-sm font-semibold px-4 sm:px-5 py-2 sm:py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl transition-all shadow-md shadow-indigo-600/20 hover:shadow-lg hover:shadow-indigo-600/30 hover:-translate-y-0.5 whitespace-nowrap">
              Go to App
            </Link>
          </div>

          {/* Mobile Hamburger Button */}
          <div className="flex sm:hidden items-center gap-2">
            <Link to="/dashboard" className="text-xs font-semibold px-2.5 py-1.5 bg-indigo-600 text-white rounded-lg shadow-sm whitespace-nowrap">
              App
            </Link>
            <button 
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="p-1.5 rounded-xl text-slate-700 hover:bg-slate-100 transition-colors focus:outline-none"
              aria-label="Toggle Navigation Menu"
            >
              {isMobileMenuOpen ? <X size={22} /> : <Menu size={22} />}
            </button>
          </div>
        </header>
      </div>

      {/* Mobile Navigation Drawer Overlay */}
      {isMobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex flex-col bg-white/95 backdrop-blur-2xl pt-20 px-5 pb-6 border-b border-slate-200 animate-in fade-in slide-in-from-top-4 duration-200 shadow-2xl overflow-y-auto">
          <div className="flex flex-col gap-2 font-semibold text-slate-700 mb-6">
            {normalizedMenuLinks.map((link, i) => (
              <a 
                key={i} 
                href={link.href} 
                onClick={() => setIsMobileMenuOpen(false)}
                className="py-3 px-4 rounded-xl hover:bg-indigo-50 hover:text-indigo-600 transition-colors text-base flex items-center justify-between border border-slate-100 hover:border-indigo-100 active:scale-[0.99]"
              >
                <span>{link.label}</span>
                <ArrowRight size={16} className="text-slate-400" />
              </a>
            ))}
          </div>

          <div className="mt-auto flex flex-col gap-3 pt-4 border-t border-slate-100">
            <Link 
              to="/login" 
              onClick={() => setIsMobileMenuOpen(false)}
              className="w-full text-center py-3 rounded-xl font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors"
            >
              Log in
            </Link>
            <Link 
              to="/dashboard" 
              onClick={() => setIsMobileMenuOpen(false)}
              className="w-full text-center py-3.5 rounded-xl font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors shadow-lg shadow-indigo-600/30"
            >
              Go to App Workspace
            </Link>
          </div>
        </div>
      )}

      <main className="flex-1 relative z-10">
        
        {/* Hero Section */}
        {template === 'split' ? (
          <section className="pt-8 sm:pt-16 lg:pt-24 pb-12 sm:pb-20 px-4 sm:px-6 max-w-7xl mx-auto flex flex-col lg:flex-row items-center gap-8 lg:gap-12">
            <div className="flex-1 text-center lg:text-left">
              <div className="inline-flex items-center gap-2 px-3 sm:px-3.5 py-1 sm:py-1.5 rounded-full bg-indigo-50 border border-indigo-100 text-indigo-700 text-[11px] sm:text-xs font-bold uppercase tracking-wider mb-4 sm:mb-6">
                <SparklesIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-indigo-600 animate-pulse" />
                AI-Powered Workspace
              </div>
              <h1 className="text-3xl sm:text-5xl md:text-6xl font-extrabold tracking-tight leading-[1.15] mb-5 sm:mb-6 text-slate-900">
                {displayTitle}
              </h1>
              <p className="text-sm sm:text-lg text-slate-600 mb-8 sm:mb-10 leading-relaxed font-medium max-w-2xl mx-auto lg:mx-0">
                {displaySubtitle}
              </p>
              <div className="flex flex-col sm:flex-row items-center gap-3 sm:gap-4 w-full sm:w-auto justify-center lg:justify-start">
                <Link to="/dashboard" className="px-6 sm:px-8 py-3.5 sm:py-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold text-base sm:text-lg flex items-center gap-2 transition-all hover:-translate-y-1 hover:shadow-xl hover:shadow-indigo-600/30 w-full sm:w-auto justify-center">
                  Start Managing Content
                </Link>
                <a href="#workflow" className="px-6 sm:px-8 py-3.5 sm:py-4 bg-white hover:bg-slate-50 border border-slate-200 text-slate-900 rounded-xl font-semibold text-base sm:text-lg flex items-center gap-2 transition-all hover:-translate-y-1 w-full sm:w-auto justify-center shadow-sm">
                  View Media Workflow
                  <ArrowRight size={18} />
                </a>
              </div>
            </div>
            <div className="flex-1 w-full max-w-2xl hidden lg:block">
              {/* Abstract Illustration for Split layout */}
              <div className="relative w-full aspect-square bg-indigo-100 rounded-full flex items-center justify-center p-8 lg:p-12">
                 <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(99,102,241,0.1)_1px,transparent_1px)] bg-[size:20px_20px] rounded-full" />
                 <div className="w-full h-full bg-white rounded-2xl shadow-xl border border-slate-200 rotate-[-5deg] transform hover:rotate-0 transition-transform duration-500 overflow-hidden flex flex-col">
                    <div className="h-12 border-b border-slate-100 bg-slate-50 flex items-center px-4 gap-2">
                       <div className="w-3 h-3 rounded-full bg-rose-400" />
                       <div className="w-3 h-3 rounded-full bg-amber-400" />
                       <div className="w-3 h-3 rounded-full bg-emerald-400" />
                    </div>
                    <div className="p-6 flex-1 bg-slate-50/50 flex flex-col gap-4">
                       <div className="h-4 w-1/3 bg-slate-200 rounded" />
                       <div className="h-24 w-full bg-indigo-50 border border-indigo-100 rounded-xl" />
                       <div className="h-24 w-full bg-emerald-50 border border-emerald-100 rounded-xl" />
                       <div className="h-24 w-full bg-rose-50 border border-rose-100 rounded-xl" />
                    </div>
                 </div>
              </div>
            </div>
          </section>
        ) : template === 'minimalist' ? (
          <section className="pt-12 sm:pt-24 lg:pt-32 pb-12 sm:pb-20 px-4 flex flex-col items-center text-center">
            <h1 className="text-3xl sm:text-5xl md:text-7xl font-extrabold tracking-tight max-w-4xl leading-[1.15] mb-5 sm:mb-6 text-slate-900 font-serif">
              {displayTitle}
            </h1>
            <p className="text-base sm:text-xl text-slate-500 max-w-2xl mb-8 sm:mb-12 font-medium">
              {displaySubtitle}
            </p>
            <div className="flex items-center gap-4 w-full sm:w-auto justify-center">
              <Link to="/dashboard" className="px-8 py-3.5 bg-slate-900 hover:bg-slate-800 text-white rounded-full font-semibold text-base sm:text-lg transition-all w-full sm:w-auto justify-center shadow-lg">
                Get Started
              </Link>
            </div>
          </section>
        ) : (
          <section className="pt-8 sm:pt-16 lg:pt-24 pb-12 sm:pb-20 px-4 flex flex-col items-center text-center">
            <div className="inline-flex items-center gap-2 px-3 sm:px-3.5 py-1 sm:py-1.5 rounded-full bg-indigo-50 border border-indigo-100 text-indigo-700 text-[11px] sm:text-xs font-bold uppercase tracking-wider mb-5 sm:mb-8 shadow-sm">
              <SparklesIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-indigo-600 animate-pulse" />
              AI-Powered Workspace
            </div>
            
            <h1 className="text-3xl sm:text-5xl md:text-7xl font-extrabold tracking-tight max-w-5xl leading-[1.15] mb-5 sm:mb-6 text-slate-900">
              {displayTitle}
            </h1>
            
            <p className="text-sm sm:text-lg md:text-xl text-slate-600 max-w-3xl mb-8 sm:mb-10 leading-relaxed font-medium">
              {displaySubtitle}
            </p>
          
          <div className="flex flex-col sm:flex-row items-center gap-3 sm:gap-4 mb-8 sm:mb-12 w-full sm:w-auto">
            <Link to="/dashboard" className="px-6 sm:px-8 py-3.5 sm:py-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold text-base sm:text-lg flex items-center gap-2 transition-all hover:-translate-y-1 hover:shadow-xl hover:shadow-indigo-600/30 w-full sm:w-auto justify-center">
              Start Managing Content
            </Link>
            <a href="#workflow" className="px-6 sm:px-8 py-3.5 sm:py-4 bg-white hover:bg-slate-50 border border-slate-200 text-slate-900 rounded-xl font-semibold text-base sm:text-lg flex items-center gap-2 transition-all hover:-translate-y-1 w-full sm:w-auto justify-center shadow-sm">
              View Media Workflow
              <ArrowRight size={18} />
            </a>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-4 text-[11px] sm:text-xs font-semibold text-slate-500 max-w-4xl mx-auto px-2">
            <div className="flex items-center gap-1.5"><CalendarIcon size={14} className="text-emerald-500"/> Content Calendar</div>
            <div className="w-1.5 h-1.5 rounded-full bg-slate-300 hidden sm:block"/>
            <div className="flex items-center gap-1.5"><CheckCircle2 size={14} className="text-indigo-500"/> Approval Workflow</div>
            <div className="w-1.5 h-1.5 rounded-full bg-slate-300 hidden md:block"/>
            <div className="flex items-center gap-1.5"><Zap size={14} className="text-violet-500"/> AI Caption Assistant</div>
            <div className="w-1.5 h-1.5 rounded-full bg-slate-300 hidden lg:block"/>
            <div className="flex items-center gap-1.5"><BarChart3 size={14} className="text-rose-500"/> Campaign Analytics</div>
            <div className="w-1.5 h-1.5 rounded-full bg-slate-300 hidden lg:block"/>
            <div className="flex items-center gap-1.5"><Shield size={14} className="text-slate-500"/> Supabase Connected</div>
          </div>
        </section>

        )}

        {/* Hero Visual Mockup - Default Layout */}
        {template === 'default' && (
        <section id="calendar" className="scroll-mt-20 px-3 sm:px-6 pb-16 sm:pb-28 max-w-[1400px] mx-auto">
          <div className="rounded-[1.25rem] sm:rounded-[2.5rem] border border-slate-200/60 bg-white/50 backdrop-blur-3xl shadow-2xl p-2 sm:p-8 relative overflow-hidden group">
            <div className="absolute top-0 right-1/4 w-[300px] sm:w-[500px] h-[300px] sm:h-[500px] bg-emerald-400/20 rounded-full blur-[80px] sm:blur-[100px] -z-10 mix-blend-multiply opacity-50"></div>
            <div className="absolute bottom-0 left-1/4 w-[300px] sm:w-[500px] h-[300px] sm:h-[500px] bg-indigo-400/20 rounded-full blur-[80px] sm:blur-[100px] -z-10 mix-blend-multiply opacity-50"></div>
            
            {/* Mockup Topbar */}
            <div className="border border-slate-200 bg-white rounded-t-xl sm:rounded-t-2xl px-3 sm:px-6 py-3 sm:py-4 flex items-center justify-between border-b-0">
               <div className="flex items-center gap-2 sm:gap-4">
                 <div className="flex gap-1 sm:gap-1.5">
                   <div className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-slate-200" />
                   <div className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-slate-200" />
                   <div className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-slate-200" />
                 </div>
                 <div className="h-6 sm:h-8 w-36 sm:w-64 bg-slate-100 rounded-lg flex items-center px-2 sm:px-3">
                   <div className="w-20 sm:w-32 h-2 bg-slate-200 rounded-full" />
                 </div>
               </div>
               <div className="flex items-center gap-2 sm:gap-3">
                 <div className="flex -space-x-1.5 sm:-space-x-2">
                   <div className="w-6 h-6 sm:w-8 sm:h-8 rounded-full border-2 border-white bg-indigo-100 flex items-center justify-center text-[9px] sm:text-[10px] font-bold text-indigo-700">PR</div>
                   <div className="w-6 h-6 sm:w-8 sm:h-8 rounded-full border-2 border-white bg-emerald-100 flex items-center justify-center text-[9px] sm:text-[10px] font-bold text-emerald-700">GD</div>
                   <div className="w-6 h-6 sm:w-8 sm:h-8 rounded-full border-2 border-white bg-rose-100 flex items-center justify-center text-[9px] sm:text-[10px] font-bold text-rose-700">SM</div>
                 </div>
                 <div className="w-6 h-6 sm:w-8 sm:h-8 bg-indigo-600 text-white flex items-center justify-center rounded-lg shadow-sm">
                   <SparklesIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                 </div>
               </div>
            </div>
            
            {/* Mockup Content */}
            <div className="border border-slate-200 bg-slate-50/50 rounded-b-xl sm:rounded-b-2xl h-[420px] sm:h-[500px] md:h-[600px] p-3 sm:p-6 flex gap-6 overflow-hidden">
               {/* Sidebar */}
               <div className="w-48 xl:w-64 hidden lg:flex flex-col gap-4">
                 <div className="h-8 w-3/4 bg-slate-200 rounded-lg mb-4" />
                 <div className="space-y-3">
                   <div className="h-6 w-full bg-indigo-50 border border-indigo-100 rounded-md" />
                   <div className="h-6 w-5/6 bg-slate-200 rounded-md" />
                   <div className="h-6 w-full bg-slate-200 rounded-md" />
                   <div className="h-6 w-4/5 bg-slate-200 rounded-md" />
                 </div>
                 <div className="mt-8 space-y-3">
                   <div className="h-4 w-1/2 bg-slate-300 rounded mb-2" />
                   <div className="h-6 w-full bg-slate-200 rounded-md" />
                   <div className="h-6 w-5/6 bg-slate-200 rounded-md" />
                 </div>
               </div>
               
               {/* Main Canvas */}
               <div className="flex-1 flex flex-col gap-4 sm:gap-6 min-w-0">
                 {/* Calendar Headers */}
                 <div className="flex items-center justify-between gap-2">
                   <h3 className="text-base sm:text-lg font-bold text-slate-800 truncate">Editorial Calendar</h3>
                   <div className="flex gap-1.5 sm:gap-2 shrink-0">
                     <span className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-[11px] sm:text-xs font-semibold">Today</span>
                     <span className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-[11px] sm:text-xs font-semibold">Week</span>
                     <span className="px-2.5 py-1 bg-indigo-50 border border-indigo-100 text-indigo-700 rounded-lg text-[11px] sm:text-xs font-bold">Month</span>
                   </div>
                 </div>
                 
                 {/* Calendar Grid */}
                 <div className="flex-1 bg-white border border-slate-200 rounded-xl overflow-x-auto relative">
                    <div className="grid grid-cols-7 grid-rows-4 p-2 gap-1.5 sm:gap-2 min-w-[600px] sm:min-w-[700px] h-full">
                      {Array.from({length: 28}).map((_, i) => (
                        <div key={i} className="border border-slate-100 rounded-lg p-1.5 sm:p-2 flex flex-col gap-1 relative">
                          <span className="text-[9px] sm:text-[10px] font-bold text-slate-400 mb-0.5">{i + 1}</span>
                          {i === 3 && <div className="p-1 sm:p-1.5 bg-rose-50 border border-rose-100 rounded text-[8px] sm:text-[9px] font-bold text-rose-700 truncate line-clamp-1"><span className="text-rose-500 mr-1">●</span>YT: Launch Teaser</div>}
                          {i === 4 && <div className="p-1 sm:p-1.5 bg-indigo-50 border border-indigo-100 rounded text-[8px] sm:text-[9px] font-bold text-indigo-700 truncate"><span className="text-indigo-500 mr-1">●</span>IG: Event Recap</div>}
                          {i === 8 && <div className="p-1 sm:p-1.5 bg-slate-100 border border-slate-200 rounded text-[8px] sm:text-[9px] font-bold text-slate-600 truncate"><span className="text-slate-400 mr-1">●</span>PR: Policy News</div>}
                          {i === 14 && <div className="p-1 sm:p-1.5 bg-emerald-50 border border-emerald-100 rounded text-[8px] sm:text-[9px] font-bold text-emerald-700 truncate"><span className="text-emerald-500 mr-1">●</span>TK: Behind Scenes</div>}
                          {i === 15 && <div className="p-1 sm:p-1.5 bg-amber-50 border border-amber-100 rounded text-[8px] sm:text-[9px] font-bold text-amber-700 truncate"><span className="text-amber-500 mr-1">●</span>IG: Announcement</div>}
                        </div>
                      ))}
                    </div>
                    
                    {/* Hover AI Assistant Panel Mockup Overlay */}
                    <div className="hidden md:flex absolute right-4 bottom-4 w-72 bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex-col z-20">
                       <div className="bg-indigo-600 p-3 flex items-center justify-between">
                         <div className="flex items-center gap-2 text-white font-bold text-xs"><Zap size={14}/> AI Editor</div>
                       </div>
                       <div className="p-4 bg-slate-50 flex flex-col gap-3 h-48">
                         <div className="self-end bg-indigo-100 text-indigo-900 px-3 py-2 rounded-xl rounded-tr-sm text-[10px] font-medium max-w-[80%]">Write a caption for the event recap.</div>
                         <div className="self-start bg-white border border-slate-200 text-slate-700 px-3 py-2 rounded-xl rounded-tl-sm text-[10px] font-medium max-w-[90%] shadow-sm leading-relaxed">Here's a draft: "What an incredible week! 🚀 Swipe to see the highlights from..."</div>
                       </div>
                    </div>
                 </div>
               </div>
            </div>
          </div>
        </section>

        )}

        {/* 4. Workflow Section */}
        <section id="workflow" className="scroll-mt-20 py-12 sm:py-24 bg-white border-t border-slate-100">
          <div className="container mx-auto px-4 sm:px-6 max-w-6xl">
            <div className="text-center mb-8 sm:mb-16 max-w-2xl mx-auto">
              <h2 className="text-2xl sm:text-4xl md:text-5xl font-bold tracking-tight text-slate-900 mb-4 sm:mb-6">Built for every stage of your media workflow</h2>
              <p className="text-sm sm:text-lg text-slate-600">A connected system that takes your content from a rough idea to published with analytics.</p>
            </div>
            
            <div className="grid grid-flow-col auto-cols-[85%] sm:auto-cols-[70%] md:grid-flow-row md:auto-cols-auto md:grid-cols-5 gap-4 sm:gap-6 mt-8 sm:mt-12 pb-4 md:pb-0 overflow-x-auto snap-x snap-mandatory scrollbar-hide relative">
              {/* Connecting line */}
              <div className="hidden md:block absolute top-24 left-10 right-10 h-[2px] bg-slate-200 -z-10" />
              {[
                { title: "1. Plan", icon: CalendarIcon, items: ["Content calendar", "Campaign brief", "Editorial agenda", "Event coverage"] },
                { title: "2. Create", icon: PenTool, items: ["Design request", "Caption draft", "Video script", "Photo docs"] },
                { title: "3. Review", icon: MessageSquare, items: ["Internal feedback", "Revision notes", "Approval checklist", "Brand standards"] },
                { title: "4. Publish", icon: CheckCircle2, items: ["Channel checklist", "Schedule post", "Press release", "Final approval"] },
                { title: "5. Measure", icon: BarChart3, items: ["Engagement", "Campaign ROI", "Content archive", "Productivity"] }
              ].map((step, idx) => (
                <div key={idx} className={`snap-start bg-white rounded-2xl sm:rounded-[2rem] p-5 sm:p-6 lg:p-8 relative group hover:-translate-y-2 transition-all duration-300 border border-slate-200 shadow-lg sm:shadow-xl shadow-slate-200/40 hover:shadow-2xl hover:shadow-indigo-500/10 hover:border-indigo-200 z-10 ${idx % 2 === 1 ? 'md:translate-y-8' : ''}`}>
                  <div className="relative z-10">
                    <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl sm:rounded-2xl flex items-center justify-center mb-4 sm:mb-6 bg-slate-50 border border-slate-100 text-slate-600 group-hover:bg-indigo-600 group-hover:text-white group-hover:border-indigo-500 group-hover:shadow-lg group-hover:shadow-indigo-500/30 transition-all duration-300">
                       <step.icon size={24} strokeWidth={2.5} className="sm:hidden" />
                       <step.icon size={26} strokeWidth={2.5} className="hidden sm:block" />
                    </div>
                    <h3 className="text-lg sm:text-xl font-bold text-slate-900 mb-3 sm:mb-4 tracking-tight group-hover:text-indigo-950 transition-colors">{step.title}</h3>
                    <ul className="space-y-2.5 sm:space-y-3">
                      {step.items.map((item, i) => (
                        <li key={i} className="text-xs sm:text-[15px] font-semibold text-slate-600 flex items-center gap-2.5 sm:gap-3">
                          <div className="w-1.5 h-1.5 rounded-full bg-slate-300 group-hover:bg-indigo-500 transition-colors duration-300 flex-shrink-0" /> 
                          <span className="truncate">{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 5. Bento UI Feature Grid */}
        <section id="features" className="scroll-mt-20 py-16 sm:py-28 bg-slate-50 border-t border-slate-100 relative overflow-hidden">
                    <div className="container mx-auto px-4 sm:px-6 max-w-7xl relative z-10">
            <div className="text-center mb-10 sm:mb-20 max-w-3xl mx-auto">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-indigo-50 border border-indigo-100 text-indigo-600 text-xs sm:text-sm font-bold uppercase tracking-wider mb-4 sm:mb-6">
                <Sparkles size={16} /> Premium Toolkit
              </div>
              <h2 className="text-3xl sm:text-4xl md:text-5xl font-extrabold tracking-tight text-slate-900 mb-4 sm:mb-6">Everything a modern media team needs</h2>
              <p className="text-base sm:text-lg md:text-xl text-slate-600 font-medium">Stop switching tabs. Manage your entire editorial pipeline, from raw assets to published analytics, in one beautiful workspace.</p>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 lg:auto-rows-[240px]">
              
              {/* 1. Large Card: Campaign Board */}
              <div className="md:col-span-2 lg:col-span-2 min-h-[380px] lg:min-h-0 lg:row-span-2 bg-white rounded-2xl sm:rounded-[2rem] border border-slate-200 shadow-xl shadow-slate-200/50 p-6 sm:p-8 flex flex-col relative group overflow-hidden">
                <div className="absolute top-0 right-0 w-80 h-80 bg-indigo-500/10 rounded-full blur-3xl group-hover:bg-indigo-500/20 transition-colors duration-700" />
                <div className="relative z-10 mb-6 sm:mb-8">
                  <div className="w-12 h-12 sm:w-14 sm:h-14 bg-indigo-50 text-indigo-600 border border-indigo-100 rounded-xl sm:rounded-2xl flex items-center justify-center mb-4 sm:mb-5 shadow-sm group-hover:scale-110 transition-transform duration-500">
                    <FolderKanban size={26} strokeWidth={2} />
                  </div>
                  <h3 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mb-2 tracking-tight">Campaign Board</h3>
                  <p className="text-slate-500 font-medium text-sm sm:text-lg leading-relaxed max-w-md">Visualize your entire content pipeline. Track who's designing, writing, and reviewing in real time.</p>
                </div>
                <div className="flex-1 bg-slate-50/80 rounded-xl sm:rounded-2xl border border-slate-200/60 p-3 sm:p-5 overflow-hidden relative z-10 shadow-inner group-hover:-translate-y-1 sm:group-hover:-translate-y-2 transition-transform duration-700">
                  <div className="flex gap-3 sm:gap-4 h-full min-h-[140px]">
                    {/* Column 1 */}
                    <div className="w-1/2 sm:w-1/3 bg-white rounded-xl shadow-sm border border-slate-100 p-3 sm:p-4 space-y-3">
                      <div className="flex items-center gap-2 mb-3">
                        <div className="w-2 h-2 rounded-full bg-slate-300" />
                        <div className="h-2.5 w-12 sm:w-16 bg-slate-200 rounded-full" />
                      </div>
                      <div className="h-16 sm:h-20 bg-slate-50 rounded-lg border border-slate-100 p-2 sm:p-3 flex flex-col justify-between">
                        <div className="space-y-2">
                          <div className="h-2 w-3/4 bg-slate-300 rounded-full" />
                          <div className="h-2 w-1/2 bg-slate-200 rounded-full" />
                        </div>
                        <div className="flex justify-between items-center mt-2">
                          <div className="w-3.5 h-3.5 rounded-full bg-slate-200" />
                          <div className="h-1.5 w-6 bg-slate-200 rounded-full" />
                        </div>
                      </div>
                    </div>
                    {/* Column 2 */}
                    <div className="w-1/2 sm:w-1/3 bg-white rounded-xl shadow-sm border border-slate-100 p-3 sm:p-4 space-y-3">
                      <div className="flex items-center gap-2 mb-3">
                        <div className="w-2 h-2 rounded-full bg-amber-400" />
                        <div className="h-2.5 w-16 sm:w-20 bg-amber-100 rounded-full" />
                      </div>
                      <div className="h-20 sm:h-24 bg-amber-50/50 rounded-lg border border-amber-100 p-2 sm:p-3 flex flex-col justify-between ring-1 ring-amber-400/20">
                        <div className="space-y-2">
                          <div className="h-2 w-full bg-amber-400/60 rounded-full" />
                          <div className="h-2 w-4/5 bg-amber-300/60 rounded-full" />
                        </div>
                        <div className="flex -space-x-1 mt-2">
                          <div className="w-4 h-4 sm:w-5 sm:h-5 rounded-full border-2 border-white bg-indigo-200" />
                          <div className="w-4 h-4 sm:w-5 sm:h-5 rounded-full border-2 border-white bg-rose-200" />
                        </div>
                      </div>
                    </div>
                    {/* Column 3 - Hidden on small mobile */}
                    <div className="hidden sm:block w-1/3 bg-white rounded-xl shadow-sm border border-slate-100 p-4 space-y-3">
                      <div className="flex items-center gap-2 mb-4">
                        <div className="w-2 h-2 rounded-full bg-emerald-400" />
                        <div className="h-2.5 w-16 bg-emerald-100 rounded-full" />
                      </div>
                      <div className="h-16 bg-emerald-50/50 rounded-lg border border-emerald-100 p-3 flex flex-col justify-between">
                        <div className="h-2 w-2/3 bg-emerald-400/60 rounded-full" />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* 2. Tall Card: Content Calendar */}
              <div className="md:col-span-1 lg:col-span-1 min-h-[360px] lg:min-h-0 lg:row-span-2 bg-slate-900 rounded-2xl sm:rounded-[2rem] border border-slate-800 shadow-2xl shadow-indigo-900/40 p-6 sm:p-8 flex flex-col relative group overflow-hidden">
                <div className="absolute -bottom-32 -left-32 w-80 h-80 bg-indigo-500/30 rounded-full blur-[80px] group-hover:bg-indigo-400/40 transition-colors duration-700" />
                <div className="absolute top-0 right-0 p-8 opacity-10">
                  <CalendarIcon size={120} />
                </div>
                <div className="relative z-10 mb-6 sm:mb-8">
                  <div className="w-12 h-12 bg-white/10 text-white rounded-xl sm:rounded-2xl flex items-center justify-center mb-4 sm:mb-5 backdrop-blur-md border border-white/10 group-hover:bg-white/20 transition-colors duration-500">
                    <CalendarIcon size={24} strokeWidth={2} />
                  </div>
                  <h3 className="text-2xl font-bold text-white mb-2 tracking-tight">Content Calendar</h3>
                  <p className="text-slate-400 font-medium text-sm leading-relaxed">Schedule posts across all channels dynamically.</p>
                </div>
                <div className="flex-1 bg-white/5 border border-white/10 rounded-xl sm:rounded-2xl p-4 sm:p-5 overflow-hidden relative z-10 backdrop-blur-sm group-hover:-translate-y-1 sm:group-hover:-translate-y-2 transition-transform duration-700">
                  <div className="grid grid-cols-4 gap-2 mb-4 sm:mb-6">
                    {Array.from({length: 16}).map((_, i) => (
                      <div key={i} className={`aspect-square rounded-lg sm:rounded-xl ${i===5 || i===10 || i===14 ? 'bg-indigo-500 shadow-lg shadow-indigo-500/50' : 'bg-white/5'} flex items-center justify-center relative`}>
                        <div className={`w-1.5 h-1.5 rounded-full ${i===5||i===10||i===14 ? 'bg-white' : 'bg-transparent'}`} />
                        {i === 10 && <div className="absolute -top-1 -right-1 w-2 h-2 sm:w-2.5 sm:h-2.5 bg-rose-500 rounded-full animate-ping" />}
                      </div>
                    ))}
                  </div>
                  <div className="space-y-2.5 sm:space-y-3">
                    <div className="w-full bg-indigo-500/20 rounded-lg sm:rounded-xl border border-indigo-500/30 p-2.5 sm:p-3">
                      <div className="h-2 w-1/3 bg-indigo-300 rounded-full mb-1.5 sm:mb-2" />
                      <div className="h-1.5 w-1/2 bg-indigo-500/50 rounded-full" />
                    </div>
                  </div>
                </div>
              </div>

              {/* 3. Tall Card: AI Caption Assistant */}
              <div className="md:col-span-1 lg:col-span-1 min-h-[360px] lg:min-h-0 lg:row-span-2 bg-indigo-600 rounded-2xl sm:rounded-[2rem] border border-violet-500 shadow-2xl shadow-violet-600/30 p-6 sm:p-8 flex flex-col relative group overflow-hidden text-white">
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(255,255,255,0.16)_1px,transparent_1px)] bg-[size:18px_18px] opacity-30 mix-blend-overlay" />
                <div className="absolute -top-20 -right-20 w-64 h-64 bg-fuchsia-500/40 rounded-full blur-[60px] group-hover:bg-fuchsia-400/60 transition-colors duration-700" />
                
                <div className="relative z-10 mb-6 sm:mb-8">
                  <div className="w-12 h-12 bg-white/20 text-white rounded-xl sm:rounded-2xl flex items-center justify-center mb-4 sm:mb-5 backdrop-blur-md border border-white/20 group-hover:scale-110 transition-transform duration-500">
                    <Zap size={24} strokeWidth={2} className="text-amber-300" />
                  </div>
                  <h3 className="text-2xl font-bold mb-2 tracking-tight">AI Assistant</h3>
                  <p className="text-violet-200 font-medium text-sm leading-relaxed">Generate magic drafts, summaries, and hashtags instantly.</p>
                </div>
                
                <div className="flex-1 flex flex-col justify-end relative z-10">
                  <div className="bg-white/10 backdrop-blur-md p-3.5 sm:p-4 rounded-xl sm:rounded-2xl border border-white/20 mb-3 shadow-lg transform -translate-x-2 sm:-translate-x-4">
                    <div className="flex items-center gap-2 mb-2">
                      <div className="w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-indigo-400 flex items-center justify-center"><User size={10} /></div>
                      <div className="h-1.5 w-16 bg-white/50 rounded-full" />
                    </div>
                    <div className="space-y-1.5">
                      <div className="h-1.5 w-full bg-white/80 rounded-full" />
                      <div className="h-1.5 w-4/5 bg-white/80 rounded-full" />
                    </div>
                  </div>
                  
                  <div className="bg-white p-3.5 sm:p-4 rounded-xl sm:rounded-2xl border border-white/20 shadow-xl transform translate-x-2 sm:translate-x-4 relative group-hover:-translate-y-1 sm:group-hover:-translate-y-2 transition-transform duration-500">
                    <div className="flex items-center gap-2 mb-2">
                      <div className="w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-violet-600 flex items-center justify-center"><Zap size={10} className="text-white" /></div>
                      <div className="h-1.5 w-12 bg-slate-300 rounded-full" />
                    </div>
                    <div className="space-y-1.5 mb-3">
                      <div className="h-1.5 w-full bg-slate-700 rounded-full" />
                      <div className="h-1.5 w-2/3 bg-slate-700 rounded-full" />
                    </div>
                    <div className="flex gap-1">
                      <div className="px-2 py-0.5 rounded border border-indigo-100 bg-indigo-50 text-[8px] font-bold text-indigo-600">#Launch</div>
                      <div className="px-2 py-0.5 rounded border border-indigo-100 bg-indigo-50 text-[8px] font-bold text-indigo-600">#Tech</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* 4. Wide Card: Media Analytics */}
              <div id="analytics" className="scroll-mt-20 md:col-span-2 lg:col-span-2 min-h-[220px] lg:min-h-0 bg-white rounded-2xl sm:rounded-[2rem] border border-slate-200 shadow-xl shadow-slate-200/50 p-5 sm:p-6 flex flex-col sm:flex-row items-center gap-6 sm:gap-8 relative group overflow-hidden hover:-translate-y-1 transition-transform duration-500">
                <div className="sm:w-[45%] flex flex-col justify-center z-10 relative text-center sm:text-left">
                  <div className="flex items-center justify-center sm:justify-start gap-3 mb-2 sm:mb-3">
                    <div className="w-9 h-9 sm:w-10 sm:h-10 bg-rose-50 text-rose-500 rounded-xl flex items-center justify-center border border-rose-100 shrink-0">
                      <BarChart3 size={20} strokeWidth={2.5} />
                    </div>
                    <h3 className="text-xl font-bold text-slate-900 tracking-tight">Analytics</h3>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-500 font-medium">Track ROI, engagement, and team productivity in real-time dashboards.</p>
                </div>
                <div className="sm:w-[55%] flex items-end justify-between gap-2 h-24 sm:h-28 w-full z-10 relative px-2 sm:px-4">
                  {[40, 60, 45, 80, 65, 100].map((h, i) => (
                    <div key={i} className="w-full relative group-hover:scale-y-110 transition-transform duration-500 origin-bottom" style={{ height: `${h}%` }}>
                      <div className={`absolute inset-0 rounded-t-lg ${i === 5 ? 'bg-emerald-400' : 'bg-slate-100 border-x border-t border-slate-200'}`} />
                      {i === 5 && <div className="absolute -top-7 sm:-top-8 left-1/2 -translate-x-1/2 bg-slate-900 text-white text-[9px] sm:text-[10px] font-bold px-1.5 sm:px-2 py-0.5 sm:py-1 rounded shadow-lg">+24%</div>}
                    </div>
                  ))}
                </div>
              </div>

              {/* 5. Wide Card: Realtime Collab */}
              <div className="md:col-span-2 lg:col-span-2 min-h-[220px] lg:min-h-0 bg-slate-900 rounded-2xl sm:rounded-[2rem] border border-slate-800 shadow-xl shadow-slate-900/50 p-5 sm:p-6 flex flex-col sm:flex-row items-center justify-between gap-6 relative group overflow-hidden hover:-translate-y-1 transition-transform duration-500 text-white">
                 <div className="absolute inset-0 bg-emerald-500/5" />
                 <div className="z-10 relative w-full sm:w-3/5 text-center sm:text-left">
                  <div className="inline-flex items-center gap-1.5 mb-2.5 px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-[10px] font-bold uppercase tracking-wider">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" /> Live Sync
                  </div>
                  <h3 className="text-xl font-bold mb-1.5 tracking-tight">Realtime Collab</h3>
                  <p className="text-xs sm:text-sm text-slate-400 font-medium">Comment, mention, and approve dynamically without refreshing.</p>
                 </div>
                 <div className="z-10 relative w-full sm:w-2/5 flex justify-center sm:justify-end">
                   <div className="relative group-hover:rotate-12 transition-transform duration-500">
                     <div className="w-14 h-14 sm:w-16 sm:h-16 bg-white rounded-2xl flex items-center justify-center shadow-2xl relative z-20">
                       <MessageSquare size={24} className="text-indigo-600 sm:hidden" />
                       <MessageSquare size={28} className="text-indigo-600 hidden sm:block" />
                       <div className="absolute -top-2 -right-2 w-5 h-5 sm:w-6 sm:h-6 bg-rose-500 rounded-full border-2 border-white flex items-center justify-center text-[9px] sm:text-[10px] font-bold text-white shadow-lg animate-bounce">3</div>
                     </div>
                     <div className="absolute -bottom-2 sm:-bottom-3 -left-3 sm:-left-4 w-8 h-8 sm:w-10 sm:h-10 bg-emerald-400 rounded-full border-[3px] border-slate-900 flex items-center justify-center shadow-lg z-30">
                        <CheckCircle2 size={16} className="text-white sm:hidden" />
                        <CheckCircle2 size={18} className="text-white hidden sm:block" />
                     </div>
                   </div>
                 </div>
              </div>

            </div>
          </div>
        </section>
        
        {/* Deep Dive UI Sections */}
        <section id="campaigns" className="scroll-mt-20 py-12 sm:py-24 bg-white overflow-hidden border-t border-slate-100">
           <div className="container mx-auto px-4 sm:px-6 max-w-6xl">
              
              {/* Campaign Management Deep Dive */}
              <div className="flex flex-col lg:flex-row items-center gap-8 sm:gap-16 mb-16 sm:mb-32">
                 <div className="lg:w-1/2 space-y-4 sm:space-y-6 text-center lg:text-left">
                   <div className="inline-block px-3 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-bold uppercase tracking-wider border border-emerald-100">Campaigns</div>
                   <h2 className="text-2xl sm:text-4xl font-bold tracking-tight">Run campaigns without losing track.</h2>
                   <p className="text-base sm:text-lg text-slate-600 leading-relaxed">
                     Orchestrate major pushes—like the Madrasah App Launch or Student Achievement Week. Centralize every graphic, assigned caption, and deadline in a master space.
                   </p>
                 </div>
                 <div className="lg:w-1/2 relative w-full">
                   <div className="absolute inset-0 bg-emerald-400/10 blur-3xl rounded-full transform -translate-x-12" />
                   <div className="relative bg-white border border-slate-200 p-4 sm:p-6 rounded-2xl sm:rounded-3xl shadow-[0_20px_50px_-12px_rgba(0,0,0,0.1)]">
                      <div className="space-y-3 sm:space-y-4">
                        {[
                          {name: "Madrasah Campaign Launch", prog: 85, color: "bg-emerald-500", pColor: "bg-emerald-100"},
                          {name: "Education Policy Announcement", prog: 40, color: "bg-indigo-500", pColor: "bg-indigo-100"},
                          {name: "Student Achievement Updates", prog: 60, color: "bg-amber-500", pColor: "bg-amber-100"},
                        ].map((c, i) => (
                           <div key={i} className="border border-slate-100 p-3.5 sm:p-4 rounded-xl flex flex-col gap-2.5 sm:gap-3">
                              <div className="flex justify-between items-center text-xs sm:text-sm font-bold text-slate-900">
                                <span className="truncate pr-2">{c.name}</span>
                                <span className={c.color.replace('bg-', 'text-')}>{c.prog}%</span>
                              </div>
                              <div className={`w-full h-1.5 rounded-full ${c.pColor}`}>
                                <div className={`h-full rounded-full ${c.color}`} style={{ width: `${c.prog}%` }} />
                              </div>
                           </div>
                        ))}
                      </div>
                   </div>
                 </div>
              </div>

              {/* Approval Workflow Deep Dive */}
              <div className="flex flex-col lg:flex-row-reverse items-center gap-8 sm:gap-16 mb-16 sm:mb-32">
                 <div className="lg:w-1/2 space-y-4 sm:space-y-6 text-center lg:text-left">
                   <div className="inline-block px-3 py-1 rounded-lg bg-amber-50 text-amber-700 text-xs font-bold uppercase tracking-wider border border-amber-100">Workflow</div>
                   <h2 className="text-2xl sm:text-4xl font-bold tracking-tight">Approve captions, designs, and publications faster.</h2>
                   <p className="text-base sm:text-lg text-slate-600 leading-relaxed">
                     Protect your brand's voice. Move content seamlessly through pipelines: Draft, In Review, Needs Revision, Approved, Scheduled, and Published. 
                   </p>
                 </div>
                 <div className="lg:w-1/2 relative w-full">
                   <div className="absolute inset-0 bg-amber-400/10 blur-3xl rounded-full transform translate-x-12" />
                   <div className="relative bg-white border border-slate-200 p-4 sm:p-6 rounded-2xl sm:rounded-3xl shadow-[0_20px_50px_-12px_rgba(0,0,0,0.1)] space-y-3">
                      <div className="flex items-center gap-3 sm:gap-4 bg-slate-50 border border-slate-100 p-3 rounded-xl opacity-50">
                         <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-slate-200 flex items-center justify-center shrink-0"><PenTool size={14} className="text-slate-500"/></div>
                         <div className="flex-1 font-semibold text-xs sm:text-sm truncate">Update caption draft</div>
                         <div className="text-[10px] sm:text-xs font-bold text-slate-500 px-2 py-1 bg-white rounded border border-slate-200 shrink-0">Draft</div>
                      </div>
                      <div className="flex items-center gap-3 sm:gap-4 bg-white border border-indigo-100 shadow-sm p-3.5 sm:p-4 rounded-xl scale-[1.01] sm:scale-[1.02] -mx-1 sm:-mx-2 z-10 relative">
                         <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-amber-100 flex items-center justify-center shrink-0"><MessageSquare size={14} className="text-amber-600"/></div>
                         <div className="flex-1 font-bold text-xs sm:text-sm text-slate-900 truncate">Review Instagram Carousel</div>
                         <div className="text-[10px] sm:text-xs font-bold text-amber-700 px-2 py-1 bg-amber-50 rounded border border-amber-200 shrink-0">In Review</div>
                      </div>
                      <div className="flex items-center gap-3 sm:gap-4 bg-slate-50 border border-slate-100 p-3 rounded-xl opacity-50">
                         <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-emerald-100 flex items-center justify-center shrink-0"><CheckCircle2 size={14} className="text-emerald-600"/></div>
                         <div className="flex-1 font-semibold text-xs sm:text-sm truncate">Launch Announcement</div>
                         <div className="text-[10px] sm:text-xs font-bold text-emerald-700 px-2 py-1 bg-emerald-50 rounded border border-emerald-200 shrink-0">Published</div>
                      </div>
                   </div>
                 </div>
              </div>

              {/* AI Deep Dive */}
              <div className="flex flex-col lg:flex-row items-center gap-8 sm:gap-16">
                 <div className="lg:w-1/2 space-y-4 sm:space-y-6 text-center lg:text-left">
                   <div className="inline-block px-3 py-1 rounded-lg bg-violet-50 text-violet-700 text-xs font-bold uppercase tracking-wider border border-violet-100">Intelligence</div>
                   <h2 className="text-2xl sm:text-4xl font-bold tracking-tight">AI Assistant for busy media teams.</h2>
                   <p className="text-base sm:text-lg text-slate-600 leading-relaxed">
                     Ask your workspace helper to draft a press release, suggest Instagram hashtags, rewrite a formal CEO message into a friendly TikTok script, or detect overdue media tasks instantly.
                   </p>
                 </div>
                 <div className="lg:w-1/2 relative w-full max-w-sm sm:max-w-md mx-auto">
                   <div className="absolute inset-0 bg-violet-400/20 blur-3xl rounded-[3rem]" />
                   <div className="relative bg-[#0F172A] border border-slate-700 p-1 rounded-2xl sm:rounded-3xl shadow-[0_30px_60px_-15px_rgba(0,0,0,0.5)]">
                      <div className="bg-slate-900 rounded-[1.2rem] sm:rounded-[1.35rem] overflow-hidden flex flex-col h-[320px] sm:h-[350px]">
                         <div className="p-3.5 sm:p-4 border-b border-slate-800 flex items-center gap-3 bg-slate-900/50">
                           <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-slate-900 flex items-center justify-center text-white"><Sparkles size={16}/></div>
                           <span className="text-xs sm:text-sm font-bold text-white">Media Assistant</span>
                         </div>
                         <div className="p-3.5 sm:p-4 space-y-3 sm:space-y-4 flex-1">
                           <div className="bg-slate-800 text-slate-300 p-2.5 sm:p-3 rounded-2xl rounded-tr-sm text-xs sm:text-sm self-end ml-auto max-w-[85%] border border-slate-700">
                             Create a 3-post plan for Madrasah Maju Bermutu Mendunia.
                           </div>
                           <div className="bg-indigo-900/40 text-slate-200 p-2.5 sm:p-3 rounded-2xl rounded-tl-sm text-xs sm:text-sm self-start max-w-[90%] border border-indigo-500/30">
                             <strong className="block text-indigo-300 mb-1.5 sm:mb-2 text-xs sm:text-sm">Here is a 3-day content plan:</strong>
                             <ul className="space-y-1 pl-4 list-disc text-[11px] sm:text-xs opacity-90">
                                <li>Post 1: Hero Video (Mon)</li>
                                <li>Post 2: Teacher Quote (Wed)</li>
                                <li>Post 3: Program Overview (Fri)</li>
                             </ul>
                           </div>
                         </div>
                      </div>
                   </div>
                 </div>
              </div>

           </div>
        </section>

        {/* Social Proof & Metrics Section */}
        <section className="py-12 sm:py-24 bg-slate-900 text-white relative overflow-hidden">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(99,102,241,0.15)_1px,transparent_1px)] bg-[size:32px_32px] pointer-events-none opacity-40" />
          <div className="container mx-auto px-4 sm:px-6 max-w-6xl relative z-10">
            
            {/* Impact Numbers */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-8 mb-12 sm:mb-16 text-center border-b border-indigo-900/50 pb-12 sm:pb-16">
              {[
                { label: 'Content Accuracy', val: '99.4%', sub: 'Zero misaligned posts' },
                { label: 'Time Saved / Campaign', val: '65%', sub: 'Faster approval cycle' },
                { label: 'Realtime Sync', val: '< 50ms', sub: 'Instant workspace update' },
                { label: 'Posts Published', val: '10,000+', sub: 'Across top media channels' },
              ].map((stat, i) => (
                <div key={i} className="flex flex-col items-center p-2">
                  <span className="text-2xl sm:text-4xl md:text-5xl font-black text-white mb-1">
                    {stat.val}
                  </span>
                  <span className="text-xs sm:text-sm font-bold text-indigo-200">{stat.label}</span>
                  <span className="text-[10px] sm:text-xs text-slate-400 mt-1 font-medium hidden sm:block">{stat.sub}</span>
                </div>
              ))}
            </div>

            {/* Testimonials Title */}
            <div className="text-center max-w-2xl mx-auto mb-8 sm:mb-12">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-300 text-[11px] sm:text-xs font-bold uppercase tracking-wider mb-3 sm:mb-4">
                <Star size={14} className="text-amber-400 fill-amber-400" /> Trusted by Media Teams
              </div>
              <h2 className="text-2xl sm:text-3xl md:text-4xl font-extrabold tracking-tight">Loved by editors, comms leads, and creators</h2>
            </div>

            {/* Testimonial Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6">
              {TESTIMONIALS.map((t, i) => (
                <div key={i} className="bg-slate-800/80 border border-indigo-900/60 p-5 sm:p-6 rounded-2xl flex flex-col justify-between hover:border-indigo-500/50 transition-colors backdrop-blur-md">
                  <div>
                    <div className="flex gap-1 mb-3 sm:mb-4">
                      {Array.from({ length: t.stars }).map((_, s) => (
                        <Star key={s} size={15} className="text-amber-400 fill-amber-400" />
                      ))}
                    </div>
                    <p className="text-slate-300 text-xs sm:text-sm leading-relaxed mb-5 font-medium">"{t.content}"</p>
                  </div>
                  <div className="flex items-center gap-3 pt-3.5 border-t border-slate-700/50">
                    <div className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl ${t.color} text-white font-bold text-xs sm:text-sm flex items-center justify-center shadow-md shrink-0`}>
                      {t.avatar}
                    </div>
                    <div className="min-w-0">
                      <h4 className="font-bold text-white text-xs sm:text-sm truncate">{t.name}</h4>
                      <p className="text-[11px] sm:text-xs text-slate-400 font-medium truncate">{t.role} • {t.org}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>

          </div>
        </section>

        {/* 11. Security Section */}
        <section id="security" className="scroll-mt-20 py-12 sm:py-24 bg-slate-950 text-slate-50 border-y border-slate-900">
          <div className="container mx-auto px-4 sm:px-6 max-w-6xl text-center">
            <Shield size={40} className="mx-auto text-emerald-400 mb-4 sm:mb-6 sm:hidden" />
            <Shield size={48} className="mx-auto text-emerald-400 mb-6 hidden sm:block" />
            <h2 className="text-2xl sm:text-3xl md:text-5xl font-bold tracking-tight mb-4 sm:mb-6">Secure workspace for institutional media teams.</h2>
            <p className="text-sm sm:text-lg text-slate-400 max-w-3xl mx-auto mb-8 sm:mb-16 leading-relaxed">
               Built with Supabase authentication, secured databases, and row-level access control. Every campaign asset, press release draft, and performance report remains strictly protected.
            </p>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-4 lg:gap-6 text-left">
              {[
                "Secure Login", "Role-based Access", "Realtime Sync", "Protected Media", "Audit Logs", "Workspace ACLs", "Encrypted Data", "Fast Regional DB"
              ].map((item, i) => (
                 <div key={i} className="flex items-center gap-3 p-3.5 sm:p-4 rounded-xl bg-slate-900/80 border border-slate-800">
                    <CheckCircle2 size={18} className="text-emerald-400 flex-shrink-0" />
                    <span className="font-semibold text-xs sm:text-sm">{item}</span>
                 </div>
              ))}
            </div>
          </div>
        </section>

        {/* 12. Use Cases */}
        <section className="py-12 sm:py-24 bg-slate-50 relative overflow-hidden">
           <div className="container mx-auto px-4 sm:px-6 max-w-6xl relative z-10">
             <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight text-center mb-8 sm:mb-16 text-slate-900">Who uses MediaFlow Pro?</h2>
             <div className="grid grid-flow-col auto-cols-[85%] sm:auto-cols-[70%] md:grid-flow-row md:auto-cols-auto md:grid-cols-4 gap-4 pb-3 md:pb-0 overflow-x-auto snap-x snap-mandatory scrollbar-hide">
                 {[
                   {title: "Social Media Teams", desc: "Plan captions, coordinate graphic designs, and track publishing schedules."},
                   {title: "PR & Comms", desc: "Draft press releases, review public messaging, and manage media requests."},
                   {title: "Government Orgs", desc: "Ensure precise approval pipelines and secure documentation archives."},
                   {title: "Content Creators", desc: "Organize script drafts, video editing states, and sponsorship integrations."}
                 ].map((c, i) => (
                    <div key={i} className="snap-start p-5 sm:p-6 bg-white rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
                       <h3 className="font-bold text-slate-900 text-base sm:text-lg mb-2">{c.title}</h3>
                       <p className="text-xs sm:text-sm font-medium text-slate-500 leading-relaxed">{c.desc}</p>
                    </div>
                 ))}
             </div>
           </div>
        </section>

        {/* Interactive FAQ Accordion Section */}
        <section id="faq" className="scroll-mt-20 py-16 sm:py-28 bg-white border-t border-slate-100">
          <div className="container mx-auto px-4 sm:px-6 max-w-4xl">
            <div className="text-center mb-10 sm:mb-16">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-indigo-50 border border-indigo-100 text-indigo-700 text-xs font-bold uppercase tracking-wider mb-3 sm:mb-4">
                <HelpCircle size={14} className="text-indigo-600" /> FAQ
              </div>
              <h2 className="text-2xl sm:text-3xl md:text-5xl font-extrabold tracking-tight text-slate-900 mb-3 sm:mb-4">
                Pertanyaan yang Sering Diajukan
              </h2>
              <p className="text-sm sm:text-lg text-slate-600 font-medium">
                Temukan jawaban lengkap mengenai fitur, alur kerja, integrasi AI, dan keamanan MediaFlow Pro.
              </p>
            </div>

            <div className="space-y-3 sm:space-y-4">
              {FAQ_ITEMS.map((faq, index) => {
                const isOpen = openFaqIndex === index;
                return (
                  <div 
                    key={index} 
                    className={`rounded-xl sm:rounded-2xl border transition-all duration-200 overflow-hidden ${
                      isOpen 
                        ? 'border-indigo-300 bg-indigo-50/50 shadow-md' 
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <button
                      onClick={() => toggleFaq(index)}
                      className="w-full px-4 sm:px-6 py-4 sm:py-5 text-left flex items-center justify-between gap-3 sm:gap-4 font-bold text-slate-900 text-sm sm:text-lg focus:outline-none"
                    >
                      <span className="flex items-center gap-2.5 sm:gap-3">
                        <span className="w-2 h-2 rounded-full bg-indigo-600 flex-shrink-0" />
                        <span>{faq.question}</span>
                      </span>
                      <div className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center flex-shrink-0 transition-transform duration-200 ${isOpen ? 'bg-indigo-100 text-indigo-700 rotate-180' : 'bg-slate-100 text-slate-500'}`}>
                        <ChevronDown size={16} className="sm:hidden" />
                        <ChevronDown size={18} className="hidden sm:block" />
                      </div>
                    </button>
                    {isOpen && (
                      <div className="px-4 sm:px-6 pb-5 sm:pb-6 pt-1 text-slate-600 text-xs sm:text-base leading-relaxed border-t border-indigo-100/60 font-medium animate-in fade-in duration-150">
                        {faq.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 13. Final CTA */}
        <section className="py-16 sm:py-32 px-3 sm:px-4 text-center">
          <div className="max-w-4xl mx-auto bg-slate-900 p-6 sm:p-12 md:p-20 rounded-[1.75rem] sm:rounded-[3rem] shadow-2xl border border-indigo-800/50 relative overflow-hidden">
             

             <div className="relative z-10">
               <h2 className="text-2xl sm:text-4xl md:text-5xl font-extrabold tracking-tight text-white mb-4 sm:mb-6 leading-tight">
                 Ready to manage your media team like a professional newsroom?
               </h2>
               <p className="text-sm sm:text-xl text-indigo-200 max-w-2xl mx-auto mb-8 sm:mb-10 font-medium">
                 Bring your content calendar, creative tasks, approvals, media assets, and reports into one connected workspace.
               </p>
               <div className="flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4">
                 <Link to="/dashboard" className="px-6 sm:px-8 py-3.5 sm:py-4 bg-white text-indigo-900 rounded-xl font-bold text-base sm:text-lg flex items-center gap-2 transition-transform hover:-translate-y-1 hover:shadow-xl w-full sm:w-auto justify-center">
                   Go to App
                 </Link>
                 <Link to="/login" className="px-6 sm:px-8 py-3.5 sm:py-4 bg-indigo-800/50 hover:bg-indigo-700/50 text-white rounded-xl font-bold text-base sm:text-lg border border-indigo-400/30 transition-colors w-full sm:w-auto justify-center">
                   Start Your Media Workspace
                 </Link>
               </div>
             </div>
          </div>
        </section>

      </main>
      
      {/* Comprehensive Multi-Column SaaS Footer */}
      <footer className="bg-slate-900 text-slate-400 pt-12 sm:pt-16 pb-10 sm:pb-12 border-t border-slate-800 font-sans relative z-10">
         <div className="container mx-auto px-4 sm:px-6 max-w-7xl">
           <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-8 sm:gap-10 mb-10 sm:mb-12">
             
             {/* Brand Column */}
             <div className="sm:col-span-2 space-y-4">
               <Link to="/" className="flex items-center gap-2.5 text-white font-bold text-xl tracking-tight">
                 <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-lg shadow-indigo-500/20">
                   <CheckCircle2 size={18} strokeWidth={2.5} />
                 </div>
                 <span>MediaFlow Pro</span>
               </Link>
               <p className="text-xs sm:text-sm text-slate-400 leading-relaxed max-w-sm font-medium">
                 Platform kolaborasi dan alur kerja manajemen media terpadu. Didesain untuk efisiensi kalender editorial, persetujuan naskah, dan analitik performa konten.
               </p>
               <div className="pt-2 flex items-center gap-3">
                 <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold">
                   <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                   All Systems Operational
                 </div>
               </div>
             </div>

             {/* Product Links */}
             <div>
               <h4 className="font-bold text-white text-xs sm:text-sm tracking-wider uppercase mb-3 sm:mb-4">Product</h4>
               <ul className="space-y-2 sm:space-y-2.5 text-xs sm:text-sm font-medium">
                 <li><a href="#features" className="hover:text-indigo-400 transition-colors">Features</a></li>
                 <li><a href="#calendar" className="hover:text-indigo-400 transition-colors">Content Calendar</a></li>
                 <li><a href="#campaigns" className="hover:text-indigo-400 transition-colors">Campaigns</a></li>
                 <li><a href="#workflow" className="hover:text-indigo-400 transition-colors">Approval Workflow</a></li>
                 <li><a href="#analytics" className="hover:text-indigo-400 transition-colors">Analytics</a></li>
                 <li><a href="#security" className="hover:text-indigo-400 transition-colors">Security</a></li>
                 <li><a href="#faq" className="hover:text-indigo-400 transition-colors">FAQ</a></li>
               </ul>
             </div>

             {/* Resources & Support */}
             <div>
               <h4 className="font-bold text-white text-xs sm:text-sm tracking-wider uppercase mb-3 sm:mb-4">Resources</h4>
               <ul className="space-y-2 sm:space-y-2.5 text-xs sm:text-sm font-medium">
                 <li><Link to="/help" className="hover:text-indigo-400 transition-colors">Help Center</Link></li>
                 <li><Link to="/support" className="hover:text-indigo-400 transition-colors">Support Center</Link></li>
                 <li><Link to="/ai-assistant" className="hover:text-indigo-400 transition-colors">AI Assistant</Link></li>
                 <li><Link to="/activate-license" className="hover:text-indigo-400 transition-colors">License Activation</Link></li>
                 <li><Link to="/upgrade" className="hover:text-indigo-400 transition-colors">Upgrade Center</Link></li>
               </ul>
             </div>

             {/* Legal & Account */}
             <div>
               <h4 className="font-bold text-white text-xs sm:text-sm tracking-wider uppercase mb-3 sm:mb-4">Legal & Account</h4>
               <ul className="space-y-2 sm:space-y-2.5 text-xs sm:text-sm font-medium">
                 <li><Link to="/privacy" className="hover:text-indigo-400 transition-colors">Privacy Policy</Link></li>
                 <li><Link to="/terms" className="hover:text-indigo-400 transition-colors">Terms of Service</Link></li>
                 <li><Link to="/login" className="hover:text-indigo-400 transition-colors">Log In</Link></li>
                 <li><Link to="/dashboard" className="hover:text-indigo-400 transition-colors">Go to Workspace</Link></li>
               </ul>
             </div>

           </div>

           {/* Copyright Bottom Bar */}
           <div className="pt-6 sm:pt-8 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 sm:gap-4 text-center sm:text-left text-[11px] sm:text-xs font-medium text-slate-500">
             <p>© {new Date().getFullYear()} MediaFlow Pro. All rights reserved.</p>
             <p className="flex items-center gap-1">
               Engineered for high-performing media & comms teams.
             </p>
           </div>
         </div>
      </footer>

      {/* Floating Back to Top Button */}
      {showBackToTop && (
        <button
          onClick={scrollToTop}
          className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-50 p-2.5 sm:p-3.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-full shadow-2xl shadow-indigo-600/40 transition-all hover:scale-110 active:scale-95 border border-indigo-400/30"
          aria-label="Back to top"
        >
          <ArrowUp size={18} strokeWidth={2.5} className="sm:hidden" />
          <ArrowUp size={20} strokeWidth={2.5} className="hidden sm:block" />
        </button>
      )}

    </div>
  );
}

function FeatureCard({ icon: Icon, title, desc }: { icon: any; title: string; desc: string }) {
  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 hover:shadow-xl hover:border-indigo-100 transition-all group">
      <div className="w-10 h-10 sm:w-12 sm:h-12 bg-indigo-50 text-indigo-600 rounded-xl flex items-center justify-center mb-4 sm:mb-6 group-hover:bg-indigo-600 group-hover:text-white transition-colors">
         <Icon size={24} />
      </div>
      <h3 className="text-lg sm:text-xl font-bold text-slate-900 mb-2 sm:mb-3">{title}</h3>
      <p className="text-xs sm:text-base text-slate-600 leading-relaxed font-medium">{desc}</p>
    </div>
  );
}
