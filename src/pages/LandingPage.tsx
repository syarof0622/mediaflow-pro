import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUp,
  BarChart3,
  Calendar as CalendarIcon,
  Check,
  ChevronDown,
  FileText,
  FolderKanban,
  Layers,
  Lock,
  Menu,
  MessageSquare,
  PenTool,
  Shield,
  Sparkles,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { DEFAULT_LANDING_PAGE_CONFIG, useAppStore } from '../store/appStore';
import { useAuthStore } from '../store/authStore';
import { isSupabaseConfigured } from '../lib/supabase';

interface FaqItem {
  question: string;
  answer: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    question: 'What is MediaFlow Pro built for?',
    answer:
      'MediaFlow Pro is a collaborative workspace for media desks, social teams, and PR units to coordinate editorial calendars, campaign tasks, frame reviews, and reports in one system.',
  },
  {
    question: 'How does the content approval pipeline work?',
    answer:
      'Every task moves through clear editorial stages: Draft, In Review, Needs Revision, Approved, Scheduled, and Published. Reviewers attach feedback, mention teammates, and approve assets directly inside the task drawer.',
  },
  {
    question: 'Where are uploaded media briefs and WebP thumbnails stored?',
    answer:
      'Workspace files are stored in isolated per-workspace folders with verified membership checks on upload and deletion, automatic 320px WebP thumbnails for fast board previews, and direct delivery through your configured CDN host.',
  },
  {
    question: 'Can we invite guest stakeholders without giving admin access?',
    answer:
      'Yes. Open Workspace Admin -> Invitations, choose the Viewer or Member role, and share an expiring invite token URL — or share read-only public campaign links (/share/c/:permalink).',
  },
  {
    question: 'How does the built-in drafting assistant handle API keys?',
    answer:
      'Each workspace connects its Gemini key in Settings -> Integrations. Keys stay protected on the server and all requests flow through a server-side proxy so credentials never appear in browser bundles.',
  },
];

type PreviewTab = 'calendar' | 'queue' | 'brief';

const CALENDAR_ITEMS = [
  {
    day: 'Mon 02',
    channel: 'YouTube',
    title: 'Annual Program Teaser Cut (16:9)',
    status: 'Published',
    tone: 'bg-[#DCFCE7] text-[#16A34A]',
  },
  {
    day: 'Tue 03',
    channel: 'Instagram',
    title: 'Policy Infographic Carousel (6 Slides)',
    status: 'In Review',
    tone: 'bg-[#FFEDD5] text-[#EA580C]',
  },
  {
    day: 'Thu 05',
    channel: 'Press Kit',
    title: 'Q4 Public Briefing Official Release',
    status: 'Approved',
    tone: 'bg-[#F4F1FE] text-[#7C6AF2]',
  },
  {
    day: 'Fri 06',
    channel: 'TikTok',
    title: 'Behind the Newsroom Vertical Reel',
    status: 'Needs Revision',
    tone: 'bg-[#FEE2E2] text-[#DC2626]',
  },
];

const APPROVAL_QUEUE = [
  {
    title: 'Instagram Carousel: Orientation Guide',
    owner: 'Design Desk',
    stage: 'In Review',
    notes: 'Slide 3 headline needs shorter copy',
    badgeClass: 'bg-[#FFEDD5] text-[#EA580C]',
  },
  {
    title: 'Official Press Statement Draft',
    owner: 'Editorial Lead',
    stage: 'Needs Revision',
    notes: 'Waiting on quote sign-off from comms lead',
    badgeClass: 'bg-[#FEE2E2] text-[#DC2626]',
  },
  {
    title: 'Event Recap Video (16:9 + 9:16)',
    owner: 'Video Team',
    stage: 'Approved',
    notes: '320px WebP thumbnail generated and ready',
    badgeClass: 'bg-[#DCFCE7] text-[#16A34A]',
  },
];

const BRIEF_ROWS = [
  { field: 'Campaign', value: 'Madrasah Awareness & Public Briefing Series' },
  { field: 'Channels', value: 'Instagram, YouTube, TikTok, Official Portal' },
  { field: 'Deliverables', value: '4 Reels, 2 Carousels, 1 Press Release' },
  { field: 'Approval Owner', value: 'Editorial Lead (Workspace Admin)' },
];

const SPECTRUM_COLORS = [
  '#6352CE',
  '#7362E3',
  '#7C6AF2',
  '#8776F4',
  '#9D8EF7',
  '#B1A4F9',
  '#C5BBFB',
  '#D9D1FD',
  '#EAE6FE',
  '#F4F1FE',
];

export function LandingPage() {
  const { landingPageConfig } = useAppStore();
  const { session, profile } = useAuthStore();
  const isAuthenticated = isSupabaseConfigured ? Boolean(session || profile) : false;
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [activePreview, setActivePreview] = useState<PreviewTab>('calendar');
  const mobileMenuButtonRef = useRef<HTMLButtonElement | null>(null);

  const { template, heroTitle, heroSubtitle, menuLinks } = landingPageConfig || {
    template: 'default',
    heroTitle: '',
    heroSubtitle: '',
    menuLinks: [],
  };

  const defaultTitle =
    'From content brief to published post, run your entire media desk in one workspace.';
  const defaultSubtitle =
    'Plan editorial calendars, review reels frame-by-frame, automate approvals, and track delivery velocity without losing assets across scattered chat threads.';

  const sanitizeCopy = (text: string) => text.replace(/\s*—\s*/g, ', ');

  const displayTitle =
    heroTitle && heroTitle.trim().length > 0 ? sanitizeCopy(heroTitle) : defaultTitle;
  const displaySubtitle =
    heroSubtitle && heroSubtitle.trim().length > 0 ? sanitizeCopy(heroSubtitle) : defaultSubtitle;

  const normalizedMenuLinks =
    menuLinks && menuLinks.length > 0
      ? (() => {
          const filteredLinks = menuLinks
            .map((link) => ({
              label: typeof link?.label === 'string' ? link.label.trim() : '',
              href: typeof link?.href === 'string' ? link.href.trim() : '',
            }))
            .filter((link) => link.label.length > 0 && link.href.length > 0)
            .map((link) =>
              link.href === '#pricing' ? { label: 'Security', href: '#security' } : link
            );
          return filteredLinks.length > 0 ? filteredLinks : DEFAULT_LANDING_PAGE_CONFIG.menuLinks;
        })()
      : DEFAULT_LANDING_PAGE_CONFIG.menuLinks;

  useEffect(() => {
    const handleScroll = () => {
      setShowBackToTop(window.scrollY > 400);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsMobileMenuOpen(false);
        mobileMenuButtonRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMobileMenuOpen]);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const toggleFaq = (index: number) => {
    setOpenFaqIndex(openFaqIndex === index ? null : index);
  };

  const closeMobileMenu = () => {
    setIsMobileMenuOpen(false);
    mobileMenuButtonRef.current?.focus();
  };

  return (
    <div className="h-full min-h-dvh bg-white text-[#14151A] flex flex-col font-sans selection:bg-[#7C6AF2]/15 overflow-y-auto overflow-x-hidden overscroll-y-contain scroll-smooth pb-20 sm:pb-0">
      {/* Navbar matching Pendev KMwaF & IkuRg */}
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-slate-950/90 backdrop-blur-md border-b border-[#EAECEF] dark:border-slate-800">
        <nav
          aria-label="Primary navigation"
          className="max-w-[1440px] mx-auto px-5 sm:px-10 lg:px-20 h-[60px] sm:h-[72px] flex items-center justify-between gap-4"
        >
          <Link
            to="/"
            className="flex items-center gap-2.5 text-[#14151A] font-bold text-[15px] sm:text-base tracking-tight flex-shrink-0"
          >
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-[9px] bg-[#18181B] text-white flex items-center justify-center">
              <Zap size={15} strokeWidth={2.25} aria-hidden="true" />
            </span>
            <span className="font-display font-bold">MediaFlow Pro</span>
          </Link>

          {/* Desktop Navigation Links */}
          <div className="hidden lg:flex items-center gap-7 text-[13.5px] font-medium text-[#666D7C]">
            {normalizedMenuLinks.map((link, i) => (
              <a
                key={i}
                href={link.href}
                className="py-2 hover:text-[#14151A] transition-colors whitespace-nowrap"
              >
                {link.label}
              </a>
            ))}
          </div>

          {/* Desktop Header Actions */}
          <div className="hidden sm:flex items-center gap-3.5 flex-shrink-0">
            {!isAuthenticated && (
              <Link
                to="/login"
                className="text-[13.5px] font-semibold text-[#14151A] px-3 py-2 rounded-[10px] hover:bg-[#F4F5F7] transition-colors"
              >
                Sign In
              </Link>
            )}
            <Link
              to="/dashboard"
              className="text-[13.5px] font-semibold px-[18px] py-2.5 bg-[#18181B] hover:bg-[#27272A] text-white rounded-[10px] transition-colors whitespace-nowrap inline-flex items-center gap-1.5"
            >
              Open Workspace <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>

          {/* Mobile Menu Trigger matching IkuRg */}
          <div className="flex sm:hidden items-center gap-2">
            <Link
              to="/dashboard"
              className="text-[11.5px] font-semibold px-3 py-1.5 bg-[#18181B] text-white rounded-full inline-flex items-center"
            >
              Open App
            </Link>
            <button
              ref={mobileMenuButtonRef}
              type="button"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="w-[34px] h-[34px] rounded-[9px] text-[#14151A] bg-[#F4F5F7] hover:bg-[#EAECEF] transition-colors inline-flex items-center justify-center cursor-pointer"
              aria-label={isMobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={isMobileMenuOpen}
              aria-controls="mobile-nav-drawer"
            >
              {isMobileMenuOpen ? (
                <X size={16} aria-hidden="true" />
              ) : (
                <Menu size={16} aria-hidden="true" />
              )}
            </button>
          </div>
        </nav>
      </header>

      {/* Mobile Navigation Drawer */}
      {isMobileMenuOpen && (
        <div
          id="mobile-nav-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
          className="fixed inset-x-0 top-[60px] bottom-0 z-50 lg:hidden flex flex-col bg-[#F8F9FB] px-5 py-5 border-t border-[#EAECEF] overflow-y-auto"
        >
          <div className="flex flex-col gap-1 font-semibold text-[#14151A] mb-6 bg-white border border-[#EAECEF] rounded-2xl p-2">
            {normalizedMenuLinks.map((link, i) => (
              <a
                key={i}
                href={link.href}
                onClick={closeMobileMenu}
                className="py-3 px-3.5 rounded-xl hover:bg-[#F4F5F7] transition-colors text-[15px] flex items-center justify-between min-h-[44px]"
              >
                <span>{link.label}</span>
              </a>
            ))}
          </div>

          <div className="mt-auto flex flex-col gap-2.5 pt-4 border-t border-[#EAECEF]">
            {!isAuthenticated && (
              <Link
                to="/login"
                onClick={closeMobileMenu}
                className="w-full text-center py-3 rounded-[10px] font-semibold text-[#14151A] bg-white border border-[#EAECEF] hover:bg-[#F4F5F7] transition-colors min-h-[44px] flex items-center justify-center"
              >
                Sign In to Workspace
              </Link>
            )}
            <Link
              to="/dashboard"
              onClick={closeMobileMenu}
              className="w-full text-center py-3 rounded-[10px] font-semibold text-white bg-[#18181B] hover:bg-[#27272A] transition-colors min-h-[44px] flex items-center justify-center"
            >
              Open Workspace
            </Link>
          </div>
        </div>
      )}

      <main className="flex-1">
        {/* Hero Section matching KMwaF & IkuRg */}
        {template === 'split' ? (
          <section className="py-12 sm:py-16 lg:py-20 px-5 sm:px-10 lg:px-24 max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center bg-white">
            <div className="lg:col-span-6 text-left">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#F4F5F7] border border-[#EAECEF] mb-4">
                <span className="w-[7px] h-[7px] rounded-full bg-[#7C6AF2]" />
                <span className="text-[11px] font-bold tracking-wide text-[#666D7C] uppercase">
                  Editorial &amp; Campaign Operations • v2.0
                </span>
              </div>
              <h1 className="text-[30px] sm:text-[44px] font-bold tracking-[-0.025em] leading-[1.1] mb-4 text-[#14151A]">
                {displayTitle}
              </h1>
              <p className="text-[15px] sm:text-[17px] text-[#666D7C] mb-7 leading-relaxed max-w-xl">
                {displaySubtitle}
              </p>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <Link
                  to="/dashboard"
                  className="px-6 py-3 bg-[#18181B] hover:bg-[#27272A] text-white rounded-[10px] font-semibold text-[14.5px] transition-colors text-center inline-flex items-center justify-center gap-2"
                >
                  Open Workspace <ArrowRight size={15} aria-hidden="true" />
                </Link>
                <a
                  href="#workflow"
                  className="px-6 py-3 bg-white hover:bg-[#F4F5F7] border border-[#EAECEF] text-[#14151A] rounded-[10px] font-semibold text-[14.5px] transition-colors text-center inline-flex items-center justify-center"
                >
                  Inspect Approval Flow
                </a>
              </div>
            </div>
            <div className="lg:col-span-6">
              <WorkspacePreviewCard activePreview={activePreview} setActivePreview={setActivePreview} />
            </div>
          </section>
        ) : template === 'minimalist' ? (
          <section className="py-16 sm:py-24 px-5 sm:px-10 max-w-4xl mx-auto text-left sm:text-center bg-white">
            <h1 className="text-[32px] sm:text-[52px] font-bold tracking-[-0.025em] leading-[1.1] mb-5 text-[#14151A]">
              {displayTitle}
            </h1>
            <p className="text-[15px] sm:text-[18px] text-[#666D7C] max-w-2xl sm:mx-auto mb-8 leading-relaxed">
              {displaySubtitle}
            </p>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center sm:justify-center gap-3">
              <Link
                to="/dashboard"
                className="px-6 py-3 bg-[#18181B] hover:bg-[#27272A] text-white rounded-[10px] font-semibold text-[14.5px] transition-colors inline-flex items-center justify-center gap-2"
              >
                Open Workspace <ArrowRight size={15} aria-hidden="true" />
              </Link>
              {!isAuthenticated && (
                <Link
                  to="/login"
                  className="px-6 py-3 bg-white hover:bg-[#F4F5F7] border border-[#EAECEF] text-[#14151A] rounded-[10px] font-semibold text-[14.5px] transition-colors inline-flex items-center justify-center"
                >
                  Create Workspace Account
                </Link>
              )}
            </div>
          </section>
        ) : (
          <section className="pt-8 sm:pt-[68px] pb-10 sm:pb-[72px] px-5 sm:px-10 lg:px-24 max-w-[1440px] mx-auto space-y-8 sm:space-y-9 bg-white">
            {/* Hero Copy Block matching KMwaF */}
            <div className="max-w-[880px] sm:mx-auto sm:text-center flex flex-col items-start sm:items-center gap-4">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#F4F1FE] sm:bg-[#F4F5F7] border border-[#E5DEFC] sm:border-[#EAECEF]">
                <span className="w-[7px] h-[7px] rounded-full bg-[#7C6AF2]" />
                <span className="text-[10.5px] sm:text-[11.5px] font-bold tracking-wide text-[#7C6AF2] sm:text-[#666D7C] uppercase">
                  EDITORIAL &amp; CAMPAIGN OPERATIONS • v2.0
                </span>
              </div>

              <h1 className="text-[28px] sm:text-[48px] font-bold tracking-[-0.025em] leading-[1.12] text-[#14151A]">
                {displayTitle}
              </h1>

              <p className="text-[14px] sm:text-[17px] text-[#666D7C] max-w-[680px] leading-[1.55]">
                {displaySubtitle}
              </p>

              <div className="w-full sm:w-auto flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 sm:gap-3 pt-1.5">
                <Link
                  to="/dashboard"
                  className="px-6 py-3 sm:py-[13px] bg-[#18181B] hover:bg-[#27272A] text-white rounded-[12px] sm:rounded-[10px] font-semibold text-[14px] sm:text-[14.5px] transition-colors inline-flex items-center justify-center gap-2"
                >
                  Open Workspace <ArrowRight size={15} aria-hidden="true" />
                </Link>
                <a
                  href="#workflow"
                  className="px-6 py-3 sm:py-[13px] bg-white hover:bg-[#F4F5F7] border border-[#EAECEF] text-[#14151A] rounded-[12px] sm:rounded-[10px] font-semibold text-[14px] sm:text-[14.5px] transition-colors inline-flex items-center justify-center"
                >
                  Inspect Approval Flow
                </a>
              </div>

              {/* Operational Highlights matching KMwaF */}
              <div className="hidden sm:flex flex-wrap items-center justify-center gap-x-7 gap-y-2 pt-2.5">
                {[
                  '5 Production Stages',
                  '320px WebP CDN Previews',
                  'Postgres RLS Isolation',
                  'Gemini AI Proxy',
                ].map((item) => (
                  <div key={item} className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#666D7C]">
                    <Check size={14} className="text-[#7C6AF2]" aria-hidden="true" />
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Product Workspace Preview Window matching KMwaF */}
            <div id="calendar" className="scroll-mt-24">
              <WorkspacePreviewCard activePreview={activePreview} setActivePreview={setActivePreview} />
            </div>
          </section>
        )}

        {/* 5-Stage Workflow Ledger matching KMwaF */}
        <section
          id="workflow"
          className="scroll-mt-20 py-10 sm:py-20 px-5 sm:px-10 lg:px-24 bg-[#F8F9FB] border-y border-[#EAECEF]"
        >
          <div className="max-w-[1440px] mx-auto space-y-8 sm:space-y-10">
            <div className="max-w-[680px] space-y-2.5">
              <p className="text-[11px] sm:text-[12px] font-bold uppercase tracking-wider text-[#7C6AF2]">
                WORKFLOW STAGES
              </p>
              <h2 className="text-[22px] sm:text-[34px] font-bold tracking-tight text-[#14151A] leading-tight">
                Built for every stage from assignment to archive.
              </h2>
              <p className="text-[14px] sm:text-[15.5px] text-[#666D7C] leading-relaxed">
                Keep copywriters, designers, editors, and approvers working on the same timeline instead of chasing feedback across separate chats.
              </p>
            </div>

            {/* Desktop 5-Column Ledger */}
            <div className="hidden md:grid grid-cols-5 bg-white border border-[#EAECEF] rounded-[16px] divide-x divide-[#EAECEF] overflow-hidden">
              {[
                {
                  num: '01',
                  title: 'Plan',
                  icon: CalendarIcon,
                  items: ['Editorial calendar', 'Campaign briefs', 'Program goals'],
                },
                {
                  num: '02',
                  title: 'Produce',
                  icon: PenTool,
                  items: ['Creative requests', 'Caption & script drafts', 'Media uploads'],
                },
                {
                  num: '03',
                  title: 'Review',
                  icon: MessageSquare,
                  items: ['Inline comments', 'Revision tracking', 'Channel discussions'],
                },
                {
                  num: '04',
                  title: 'Approve',
                  icon: FileText,
                  items: ['Status sign-off', 'Schedule lock', 'Publish checklist'],
                },
                {
                  num: '05',
                  title: 'Report',
                  icon: BarChart3,
                  items: ['Campaign exports', 'Team capacity', 'Activity audit log'],
                },
              ].map((step) => (
                <div key={step.num} className="p-6 flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[12.5px] font-bold text-[#7C6AF2]">{step.num}</span>
                    <step.icon size={17} className="text-[#666D7C]" aria-hidden="true" />
                  </div>
                  <h3 className="text-[18px] font-bold text-[#14151A]">{step.title}</h3>
                  <ul className="space-y-2 text-[13.5px] text-[#666D7C]">
                    {step.items.map((item) => (
                      <li key={item}>• &nbsp;{item}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            {/* Mobile Vertical Workflow Stack matching IkuRg */}
            <div className="grid md:hidden grid-cols-1 gap-3">
              {[
                { num: '01', title: 'Plan', desc: 'Editorial calendars, campaign briefs & OKRs' },
                { num: '02', title: 'Produce', desc: 'Creative request intake, scripts & media CDN' },
                { num: '03', title: 'Review & Approve', desc: 'Frame comments, revision loop & publish lock' },
                { num: '04', title: 'Report', desc: 'SLA turnaround, team workload & exports' },
              ].map((stage) => (
                <div
                  key={stage.num}
                  className="bg-white border border-[#EAECEF] rounded-[12px] p-3.5 flex items-start gap-3"
                >
                  <span className="text-[13px] font-bold text-[#7C6AF2] shrink-0 pt-0.5">{stage.num}</span>
                  <div>
                    <h3 className="text-[14px] font-bold text-[#14151A]">{stage.title}</h3>
                    <p className="text-[12.5px] text-[#666D7C] mt-0.5">{stage.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Core Workspace Modules matching KMwaF */}
        <section id="features" className="scroll-mt-20 py-14 sm:py-[88px] px-5 sm:px-10 lg:px-24 bg-white">
          <div className="max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
            <div className="lg:col-span-5 space-y-4">
              <p className="text-[12px] font-bold uppercase tracking-wider text-[#7C6AF2]">
                CORE WORKSPACE MODULES
              </p>
              <h2 className="text-[26px] sm:text-[34px] font-bold tracking-tight text-[#14151A] leading-tight">
                Everything a media desk needs in daily operations.
              </h2>
              <p className="text-[14.5px] sm:text-[15.5px] text-[#666D7C] leading-relaxed">
                Every tool in MediaFlow Pro shares the same campaign, deliverable, and permission model so briefs, feedback, and final files stay connected.
              </p>
              <div className="pt-1">
                <Link
                  to="/dashboard"
                  className="inline-flex items-center gap-2 px-[22px] py-3 rounded-[10px] bg-[#18181B] hover:bg-[#27272A] text-white text-[14px] font-semibold transition-colors"
                >
                  Launch Workspace <ArrowRight size={14} aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className="lg:col-span-7 bg-white border border-[#EAECEF] rounded-[16px] divide-y divide-[#EAECEF] overflow-hidden">
              {[
                {
                  icon: FolderKanban,
                  title: 'Multi-View Campaigns',
                  desc: 'Switch smoothly between Kanban Board, Structured List, Editorial Calendar, and Dependency Timeline.',
                },
                {
                  icon: MessageSquare,
                  title: 'Team Chat & Creative Requests',
                  desc: 'Turn stakeholder brief forms directly into pipeline tasks and keep campaign discussions in context.',
                },
                {
                  icon: Sparkles,
                  title: 'Brainstorming & AI Blueprints',
                  desc: 'Map campaign pillars on an infinite canvas and generate structured production plans with Gemini.',
                },
                {
                  icon: Users,
                  title: 'Publication Goals & Capacity',
                  desc: 'Track content OKRs alongside team workload balance so editors and designers never bottleneck.',
                },
                {
                  icon: BarChart3,
                  title: 'Media Reports & WebP CDN',
                  desc: 'Measure SLA turnaround, on-time publishing rates, and deliver 320px WebP media thumbnails.',
                },
              ].map((mod) => (
                <div key={mod.title} className="px-5 sm:px-6 py-5 flex items-start gap-4">
                  <div className="w-10 h-10 rounded-[10px] bg-[#F4F5F7] text-[#14151A] flex items-center justify-center shrink-0">
                    <mod.icon size={18} aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="text-[15px] sm:text-[15.5px] font-bold text-[#14151A] mb-1">
                      {mod.title}
                    </h3>
                    <p className="text-[13px] sm:text-[13.5px] text-[#666D7C] leading-relaxed">
                      {mod.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Alternating Product Spotlights matching KMwaF */}
        <section
          id="campaigns"
          className="scroll-mt-20 py-14 sm:py-[88px] px-5 sm:px-10 lg:px-24 bg-[#F8F9FB] border-y border-[#EAECEF]"
        >
          <div className="max-w-[1440px] mx-auto space-y-14 sm:space-y-16">
            {/* Row A: Campaign Control */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14 items-center">
              <div className="lg:col-span-6 space-y-3.5">
                <p className="text-[12px] font-bold uppercase tracking-wider text-[#7C6AF2]">
                  CAMPAIGN CONTROL
                </p>
                <h2 className="text-[24px] sm:text-[32px] font-bold tracking-tight text-[#14151A] leading-tight">
                  Run multi-channel campaigns without losing track of deliverables.
                </h2>
                <p className="text-[14.5px] sm:text-[15.5px] text-[#666D7C] leading-relaxed">
                  Group tasks under structured campaigns with permalink URLs, custom sections, member permissions, and dedicated media asset libraries.
                </p>
              </div>
              <div className="lg:col-span-6">
                <div className="bg-white border border-[#EAECEF] rounded-[16px] p-4 sm:p-5 space-y-3">
                  {[
                    {
                      name: 'Annual Public Report Launch',
                      stage: '4 of 6 tasks approved • YouTube, Website',
                      badge: 'On Track',
                      badgeClass: 'bg-[#DCFCE7] text-[#16A34A]',
                    },
                    {
                      name: 'Policy Briefing Video Series',
                      stage: '2 items in revision • Instagram Reels',
                      badge: 'In Review',
                      badgeClass: 'bg-[#FFEDD5] text-[#EA580C]',
                    },
                    {
                      name: 'Regional Event Documentation',
                      stage: 'All assets archived • WebP CDN ready',
                      badge: 'Published',
                      badgeClass: 'bg-[#F4F1FE] text-[#7C6AF2]',
                    },
                  ].map((campaign) => (
                    <div
                      key={campaign.name}
                      className="bg-[#F8F9FB] border border-[#EAECEF] rounded-[12px] p-4 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-[13.5px] sm:text-[14px] text-[#14151A] truncate">
                          {campaign.name}
                        </p>
                        <p className="text-[12px] text-[#666D7C] mt-0.5">{campaign.stage}</p>
                      </div>
                      <span
                        className={`text-[11.5px] font-semibold px-3 py-1 rounded-full shrink-0 ${campaign.badgeClass}`}
                      >
                        {campaign.badge}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Row B: AI Assistant */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14 items-center">
              <div className="lg:col-span-6 lg:order-2 space-y-3.5">
                <p className="text-[12px] font-bold uppercase tracking-wider text-[#7C6AF2]">
                  DRAFTING ASSISTANCE
                </p>
                <h2 className="text-[24px] sm:text-[32px] font-bold tracking-tight text-[#14151A] leading-tight">
                  Draft captions, press notes, and campaign outlines faster.
                </h2>
                <p className="text-[14.5px] sm:text-[15.5px] text-[#666D7C] leading-relaxed">
                  Use your workspace Gemini integration through a built-in server proxy to turn rough bullet points into structured copy drafts, subtasks, and publication goals.
                </p>
              </div>
              <div className="lg:col-span-6 lg:order-1">
                <div className="bg-[#14151A] border border-[#262933] text-white rounded-[16px] p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-[#262933] pb-3">
                    <span className="text-[14px] font-bold text-white">AI Campaign Blueprint Builder</span>
                    <span className="text-[11.5px] font-semibold text-[#7C6AF2]">Server-Side Gemini Proxy</span>
                  </div>
                  <div className="bg-[#1F222B] border border-[#2D313D] rounded-[10px] p-3.5 text-[13px] text-[#E2E8F0]">
                    Turn our Q4 policy briefing notes into a 3-post publication plan for Monday, Wednesday, and Friday.
                  </div>
                  <div className="bg-[#0F1014] border border-[#262933] rounded-[10px] p-4 space-y-2 text-[12.5px] text-[#949BA8]">
                    <p className="font-bold text-white">Suggested Deliverables</p>
                    <p>1. Monday • Opening summary carousel + key infographic (Instagram)</p>
                    <p>2. Wednesday • Principal quote card + 45s teaser reel (TikTok / Shorts)</p>
                    <p>3. Friday • Recap press brief + downloadable PDF deck (Website)</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Security & Access Section matching KMwaF & IkuRg */}
        <section
          id="security"
          className="scroll-mt-20 py-10 sm:py-[88px] px-5 sm:px-10 lg:px-24 bg-[#14151A] text-white"
        >
          <div className="max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14 items-start">
            <div className="lg:col-span-5 space-y-4">
              <div className="w-[42px] h-[42px] rounded-[11px] bg-[#1F222B] border border-[#2D313D] flex items-center justify-center text-[#4ADE80]">
                <Shield size={20} aria-hidden="true" />
              </div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#4ADE80]">
                SECURITY &amp; ACCESS
              </p>
              <h2 className="text-[22px] sm:text-[34px] font-bold tracking-tight text-white leading-tight">
                Workspace isolation and role-based access by design.
              </h2>
              <p className="text-[14px] sm:text-[15.5px] text-[#949BA8] leading-relaxed">
                Built on Supabase Auth and PostgreSQL Row-Level Security with workspace-scoped storage checks and server-side API credential handling.
              </p>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[
                {
                  title: 'Row-Level Security',
                  detail:
                    'Workspace and campaign queries are strictly filtered at the PostgreSQL database policy layer.',
                },
                {
                  title: 'Role Permissions',
                  detail:
                    'Granular capability controls for Owners, Admins, Editors, Members, Viewers, and Guests.',
                },
                {
                  title: 'Server-Side AI Proxy',
                  detail:
                    'Workspace Gemini API keys remain encrypted in server storage and are never bundled into JS.',
                },
                {
                  title: 'Scoped WebP Storage',
                  detail:
                    'Asset uploads, 320px thumbnails, and deletions validate JWT and active workspace membership.',
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="p-5 sm:p-[22px] rounded-[14px] bg-[#1C1E26] border border-[#2A2D39] space-y-2"
                >
                  <div className="flex items-center gap-2">
                    <Lock size={15} className="text-[#4ADE80] shrink-0" aria-hidden="true" />
                    <h3 className="font-bold text-[14.5px] sm:text-[15px] text-white">{item.title}</h3>
                  </div>
                  <p className="text-[12.5px] sm:text-[13.5px] text-[#949BA8] leading-relaxed">
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Audience Fit Section matching KMwaF */}
        <section className="py-12 sm:py-20 px-5 sm:px-10 lg:px-24 bg-white">
          <div className="max-w-[1440px] mx-auto space-y-7">
            <h2 className="text-[22px] sm:text-[30px] font-bold tracking-tight text-[#14151A]">
              Teams that run on MediaFlow Pro
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                {
                  icon: Layers,
                  iconBox: 'bg-[#F4F1FE] text-[#7C6AF2]',
                  title: 'Social Media Teams',
                  desc: 'Coordinate captions, reels, carousels, and scheduled publish slots across channels.',
                },
                {
                  icon: MessageSquare,
                  iconBox: 'bg-[#FFEDD5] text-[#EA580C]',
                  title: 'PR & Communications',
                  desc: 'Draft official press releases, route stakeholder reviews, and archive signed copies.',
                },
                {
                  icon: Shield,
                  iconBox: 'bg-[#DCFCE7] text-[#16A34A]',
                  title: 'Institutional Media',
                  desc: 'Maintain clear approval chains, audit logs, and role-restricted campaign rooms.',
                },
                {
                  icon: PenTool,
                  iconBox: 'bg-[#F4F5F7] text-[#14151A]',
                  title: 'Editorial Desks',
                  desc: 'Track scripts, shoots, graphic edits, and campaign deliverables on one calendar.',
                },
              ].map((group) => (
                <div
                  key={group.title}
                  className="p-[22px] bg-white rounded-[16px] border border-[#EAECEF] space-y-3"
                >
                  <div className={`w-[38px] h-[38px] rounded-[10px] flex items-center justify-center ${group.iconBox}`}>
                    <group.icon size={17} aria-hidden="true" />
                  </div>
                  <h3 className="font-bold text-[#14151A] text-[15.5px]">{group.title}</h3>
                  <p className="text-[13.5px] text-[#666D7C] leading-relaxed">{group.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ Accordion Section matching KMwaF & IkuRg */}
        <section
          id="faq"
          className="scroll-mt-20 py-12 sm:py-20 px-5 sm:px-10 lg:px-24 bg-[#F8F9FB] border-y border-[#EAECEF]"
        >
          <div className="max-w-[880px] mx-auto space-y-7">
            <div className="space-y-2">
              <p className="text-[12px] font-bold uppercase tracking-wider text-[#7C6AF2]">FAQ</p>
              <h2 className="text-[22px] sm:text-[32px] font-bold tracking-tight text-[#14151A]">
                Frequently Asked Questions
              </h2>
              <p className="text-[14px] sm:text-[15px] text-[#666D7C]">
                Practical details about workflow stages, WebP media delivery, permissions, and integrations.
              </p>
            </div>

            <div className="bg-white border border-[#EAECEF] rounded-[16px] divide-y divide-[#EAECEF] overflow-hidden">
              {FAQ_ITEMS.map((faq, index) => {
                const isOpen = openFaqIndex === index;
                const panelId = `faq-panel-${index}`;
                return (
                  <div key={faq.question} className={isOpen ? 'bg-white' : 'bg-white'}>
                    <button
                      type="button"
                      onClick={() => toggleFaq(index)}
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      className="w-full px-5 sm:px-6 py-[18px] text-left flex items-center justify-between gap-4 font-semibold text-[#14151A] text-[14px] sm:text-[15.5px] cursor-pointer"
                    >
                      <span>{faq.question}</span>
                      <ChevronDown
                        size={17}
                        aria-hidden="true"
                        className={`shrink-0 transition-transform duration-200 ${
                          isOpen ? 'rotate-180 text-[#7C6AF2]' : 'text-[#949BA8]'
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div
                        id={panelId}
                        className="px-5 sm:px-6 pb-5 pr-10 text-[#666D7C] text-[13px] sm:text-[14px] leading-relaxed"
                      >
                        {faq.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Final Call to Action matching KMwaF */}
        <section className="py-12 sm:py-[76px] px-5 sm:px-10 lg:px-24 bg-white">
          <div className="max-w-[1440px] mx-auto bg-[#14151A] text-white p-7 sm:p-14 rounded-[20px] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-8">
            <div className="max-w-[640px] space-y-2.5">
              <h2 className="text-[24px] sm:text-[32px] font-bold tracking-tight text-white">
                Ready to organize your media workflow?
              </h2>
              <p className="text-[14px] sm:text-[15px] text-[#949BA8] leading-relaxed">
                Bring your editorial calendar, creative briefs, video frame reviews, and campaign reports into one calm workspace.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 shrink-0">
              <Link
                to="/dashboard"
                className="px-[22px] py-[13px] bg-white hover:bg-[#F4F5F7] text-[#14151A] rounded-[10px] font-semibold text-[14px] transition-colors text-center inline-flex items-center justify-center gap-1.5"
              >
                Open Workspace <ArrowRight size={14} aria-hidden="true" />
              </Link>
              {!isAuthenticated && (
                <Link
                  to="/login"
                  className="px-[22px] py-[13px] bg-[#7C6AF2] hover:bg-[#6A57E6] text-white rounded-[10px] font-semibold text-[14px] transition-colors text-center inline-flex items-center justify-center gap-1.5"
                >
                  Create Account <ArrowRight size={14} aria-hidden="true" />
                </Link>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Editorial 3-Column Footer matching KMwaF */}
      <footer className="bg-[#14151A] text-[#949BA8] pt-14 pb-10 px-5 sm:px-10 lg:px-24 border-t border-[#262933]">
        <div className="max-w-[1440px] mx-auto">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-10 border-b border-[#262933]">
            <div className="md:col-span-5 space-y-3">
              <Link to="/" className="inline-flex items-center gap-2.5 text-white font-bold text-base tracking-tight">
                <span className="w-7 h-7 rounded-[8px] bg-[#7C6AF2] text-white flex items-center justify-center">
                  <Layers size={15} strokeWidth={2.25} aria-hidden="true" />
                </span>
                <span className="font-display">MediaFlow Pro</span>
              </Link>
              <p className="text-[13.5px] text-[#949BA8] leading-relaxed max-w-[380px]">
                Collaborative media operations workspace for editorial calendars, campaign approvals, creative assets, and reporting.
              </p>
            </div>

            <div className="md:col-span-3">
              <h3 className="font-bold text-white text-[13.5px] mb-3">Sections</h3>
              <ul className="space-y-2.5 text-[13px]">
                <li>
                  <a href="#features" className="inline-block py-1.5 sm:py-0 hover:text-white transition-colors">
                    Workspace Modules
                  </a>
                </li>
                <li>
                  <a href="#workflow" className="inline-block py-1.5 sm:py-0 hover:text-white transition-colors">
                    Workflow Stages
                  </a>
                </li>
                <li>
                  <a href="#campaigns" className="inline-block py-1.5 sm:py-0 hover:text-white transition-colors">
                    Campaign Control
                  </a>
                </li>
                <li>
                  <a href="#security" className="inline-block py-1.5 sm:py-0 hover:text-white transition-colors">
                    Security &amp; Access
                  </a>
                </li>
                <li>
                  <a href="#faq" className="hover:text-white transition-colors">
                    FAQ
                  </a>
                </li>
              </ul>
            </div>

            <div className="md:col-span-4">
              <h3 className="font-bold text-white text-[13.5px] mb-3">Workspace &amp; Legal</h3>
              <ul className="grid grid-cols-2 gap-y-2.5 gap-x-4 text-[13px]">
                <li>
                  <Link to="/dashboard" className="hover:text-white transition-colors">
                    Open Workspace
                  </Link>
                </li>
                {!isAuthenticated && (
                  <li>
                    <Link to="/login" className="hover:text-white transition-colors">
                      Sign In
                    </Link>
                  </li>
                )}
                <li>
                  <Link to="/help" className="hover:text-white transition-colors">
                    Help Center
                  </Link>
                </li>
                <li>
                  <Link to="/help" className="hover:text-white transition-colors">
                    Support Center
                  </Link>
                </li>
                <li>
                  <Link to="/privacy-policy" className="hover:text-white transition-colors">
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link to="/term-of-service" className="hover:text-white transition-colors">
                    Terms of Service
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-[12px] text-[#949BA8]">
            <p>© {new Date().getFullYear()} MediaFlow Pro. All rights reserved.</p>
            <p>Built for editorial, social media, and communications teams.</p>
          </div>
        </div>
      </footer>

      {/* Mobile Sticky Bottom CTA Bar matching IkuRg */}
      <div className="sm:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#EAECEF] px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex items-center gap-2.5">
        {!isAuthenticated && (
          <Link
            to="/login"
            className="flex-1 h-[44px] rounded-[12px] border border-[#EAECEF] bg-white text-[#14151A] text-[13.5px] font-semibold flex items-center justify-center"
          >
            Sign In
          </Link>
        )}
        <Link
          to="/dashboard"
          className="flex-1 h-[44px] rounded-[12px] bg-[#18181B] text-white text-[13.5px] font-semibold flex items-center justify-center gap-1.5"
        >
          Open Workspace {isAuthenticated && <ArrowRight size={14} aria-hidden="true" />}
        </Link>
      </div>

      {showBackToTop && (
        <button
          type="button"
          onClick={scrollToTop}
          className="fixed bottom-20 right-4 sm:bottom-6 sm:right-6 z-40 p-3 bg-white hover:bg-[#F4F5F7] text-[#14151A] rounded-full shadow-md border border-[#EAECEF] transition-colors min-h-[44px] min-w-[44px] inline-flex items-center justify-center cursor-pointer"
          aria-label="Back to top"
        >
          <ArrowUp size={18} strokeWidth={2.25} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

function WorkspacePreviewCard({
  activePreview,
  setActivePreview,
}: {
  activePreview: PreviewTab;
  setActivePreview: React.Dispatch<React.SetStateAction<PreviewTab>>;
}) {
  return (
    <div className="bg-white border border-[#EAECEF] rounded-[18px] overflow-hidden">
      {/* Window Top Bar */}
      <div className="px-4 sm:px-6 py-3.5 border-b border-[#EAECEF] bg-[#F8F9FB] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <span className="text-[12.5px] sm:text-[13px] font-semibold text-[#666D7C]">
          Workspace View — Active Campaign Pipeline
        </span>

        <div
          role="tablist"
          aria-label="Workspace preview views"
          className="inline-flex flex-wrap gap-1 p-1 rounded-[10px] bg-[#F4F5F7] border border-[#EAECEF]"
        >
          {[
            { id: 'calendar' as const, label: 'Editorial Calendar' },
            { id: 'queue' as const, label: 'Approval Queue' },
            { id: 'brief' as const, label: 'Campaign Brief' },
          ].map((tab) => {
            const selected = activePreview === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActivePreview(tab.id)}
                className={`px-3.5 py-1.5 rounded-[7px] text-[12px] font-semibold transition-colors cursor-pointer ${
                  selected
                    ? 'bg-white text-[#14151A] border border-[#EAECEF]'
                    : 'text-[#666D7C] hover:text-[#14151A] border border-transparent'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Preview Body: Table + Side Velocity Bento matching KMwaF */}
      <div className="p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5 items-start">
        {/* Left Interactive Content Card */}
        <div className="bg-white border border-[#EAECEF] rounded-[14px] overflow-hidden">
          {activePreview === 'calendar' && (
            <>
              <div className="px-4 sm:px-[18px] py-3 bg-[#F8F9FB] border-b border-[#EAECEF] flex items-center justify-between">
                <span className="text-[12px] font-bold text-[#666D7C]">Scheduled Publication Slots</span>
                <span className="text-[11.5px] font-semibold text-[#949BA8]">Week 48 • Live Sync</span>
              </div>
              <div className="divide-y divide-[#EAECEF]">
                {CALENDAR_ITEMS.map((item) => (
                  <div
                    key={item.title}
                    className="px-4 sm:px-[18px] py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="text-[12px] font-semibold text-[#949BA8] w-12 shrink-0">
                        {item.day}
                      </span>
                      <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-[6px] bg-[#F4F5F7] text-[#14151A] shrink-0">
                        {item.channel}
                      </span>
                      <span className="text-[13.5px] font-semibold text-[#14151A] truncate">
                        {item.title}
                      </span>
                    </div>
                    <span className={`text-[11.5px] font-semibold px-2.5 py-1 rounded-full w-fit shrink-0 ${item.tone}`}>
                      {item.status}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}

          {activePreview === 'queue' && (
            <>
              <div className="px-4 sm:px-[18px] py-3 bg-[#F8F9FB] border-b border-[#EAECEF] flex items-center justify-between">
                <span className="text-[12px] font-bold text-[#666D7C]">Items Awaiting Editorial Action</span>
                <span className="text-[11.5px] font-semibold text-[#949BA8]">3 active</span>
              </div>
              <div className="p-4 space-y-2.5">
                {APPROVAL_QUEUE.map((row) => (
                  <div
                    key={row.title}
                    className="p-3.5 rounded-[11px] border border-[#EAECEF] bg-[#F8F9FB] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-semibold text-[#14151A] truncate">{row.title}</p>
                      <p className="text-[12px] text-[#666D7C] mt-0.5">
                        {row.owner}: {row.notes}
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 text-[11.5px] font-semibold px-2.5 py-1 rounded-full w-fit shrink-0 ${row.badgeClass}`}
                    >
                      <Check size={11} aria-hidden="true" />
                      {row.stage}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}

          {activePreview === 'brief' && (
            <>
              <div className="px-4 sm:px-[18px] py-3 bg-[#F8F9FB] border-b border-[#EAECEF] flex items-center justify-between">
                <span className="text-[12px] font-bold text-[#666D7C]">Campaign Overview Record</span>
                <span className="text-[11.5px] font-semibold text-[#949BA8]">Active Scope</span>
              </div>
              <dl className="divide-y divide-[#EAECEF]">
                {BRIEF_ROWS.map((entry) => (
                  <div
                    key={entry.field}
                    className="px-4 sm:px-[18px] py-3 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4"
                  >
                    <dt className="text-[11px] font-bold uppercase tracking-wider text-[#666D7C] sm:w-36 shrink-0">
                      {entry.field}
                    </dt>
                    <dd className="text-[13.5px] font-medium text-[#14151A]">{entry.value}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
        </div>

        {/* Right Side Bento Preview matching KMwaF */}
        <div className="space-y-3.5">
          {/* Deliverable Velocity Card */}
          <div className="bg-[#F8F9FB] border border-[#EAECEF] rounded-[14px] p-[18px] space-y-3.5">
            <h3 className="text-[13px] font-bold text-[#14151A]">Deliverable Velocity</h3>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <p className="text-[20px] font-bold text-[#14151A] leading-tight tabular-nums">18</p>
                <p className="text-[11px] font-medium text-[#666D7C]">Published</p>
              </div>
              <div>
                <p className="text-[20px] font-bold text-[#14151A] leading-tight tabular-nums">6</p>
                <p className="text-[11px] font-medium text-[#666D7C]">In Review</p>
              </div>
              <div>
                <p className="text-[20px] font-bold text-[#14151A] leading-tight tabular-nums">94%</p>
                <p className="text-[11px] font-medium text-[#666D7C]">On-time</p>
              </div>
            </div>
            <div className="grid grid-cols-10 gap-[3px]" aria-hidden="true">
              {SPECTRUM_COLORS.map((hex) => (
                <span key={hex} className="h-[22px] rounded-[4px]" style={{ backgroundColor: hex }} />
              ))}
            </div>
          </div>

          {/* Frame Review SLA Card */}
          <div className="bg-white border border-[#EAECEF] rounded-[14px] p-[18px] space-y-1.5">
            <p className="text-[12.5px] font-semibold text-[#666D7C]">Frame Review SLA</p>
            <p className="text-[17px] font-bold text-[#14151A]">1.8 hrs avg turnaround</p>
            <p className="text-[11.5px] font-semibold text-[#16A34A]">+28% faster than shared chat threads</p>
          </div>
        </div>
      </div>
    </div>
  );
}
