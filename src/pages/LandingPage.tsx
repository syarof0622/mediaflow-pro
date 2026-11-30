import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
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
  X
} from 'lucide-react';
import { DEFAULT_LANDING_PAGE_CONFIG, useAppStore } from '../store/appStore';

interface FaqItem {
  question: string;
  answer: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    question: 'What is MediaFlow Pro built for?',
    answer:
      'MediaFlow Pro is a collaborative workspace for social media, PR, editorial, and institutional communications teams. It keeps campaign briefs, calendars, task revisions, media files, team chat, and publication reports in one place.'
  },
  {
    question: 'How does the content approval pipeline work?',
    answer:
      'Every task moves through clear editorial stages: Draft, In Review, Needs Revision, Approved, Scheduled, and Published. Reviewers attach feedback, mention teammates, and approve assets directly inside the task drawer.'
  },
  {
    question: 'How are uploaded images, videos, and documents stored?',
    answer:
      'Workspace files are stored in isolated per-workspace folders with verified membership checks on upload and deletion, automatic image thumbnails for fast board previews, and direct delivery through your configured storage domain.'
  },
  {
    question: 'How does the built-in drafting assistant handle API keys?',
    answer:
      'Each workspace member connects their own Gemini key in Settings > Integrations. Keys are stored server-side and all model requests pass through a server proxy, so credentials are never exposed in browser bundles.'
  },
  {
    question: 'Who can access campaigns and workspace settings?',
    answer:
      'Access is enforced at both the workspace and campaign level using PostgreSQL Row-Level Security. Owners, admins, editors, and viewers only see the workspaces, campaigns, and private channels they belong to.'
  }
];

type PreviewTab = 'calendar' | 'queue' | 'brief';

const CALENDAR_ITEMS = [
  { day: 'Mon 02', channel: 'YouTube', title: 'Annual Program Teaser Cut', status: 'Scheduled', tone: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  { day: 'Tue 03', channel: 'Instagram', title: 'Policy Infographic Carousel (6 slides)', status: 'In Review', tone: 'bg-amber-50 text-amber-800 border-amber-200' },
  { day: 'Thu 05', channel: 'Press', title: 'Q4 Public Briefing Release', status: 'Approved', tone: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  { day: 'Fri 06', channel: 'TikTok', title: 'Behind the Newsroom Reel', status: 'Draft', tone: 'bg-slate-100 text-slate-700 border-slate-200' }
];

const APPROVAL_QUEUE = [
  { title: 'Instagram Carousel: Orientation Guide', owner: 'Design Desk', stage: 'In Review', notes: 'Slide 3 headline needs shorter copy' },
  { title: 'Official Press Statement Draft', owner: 'Editorial Lead', stage: 'Needs Revision', notes: 'Waiting on quote sign-off from comms lead' },
  { title: 'Event Recap Video (16:9 + 9:16)', owner: 'Video Team', stage: 'Approved', notes: 'Thumbnail generated and ready to schedule' }
];

const BRIEF_ROWS = [
  { field: 'Campaign', value: 'Public Service Announcement Series' },
  { field: 'Channels', value: 'Instagram, YouTube, Official Portal' },
  { field: 'Deliverables', value: '4 Reels, 2 Carousels, 1 Press Release' },
  { field: 'Approval Owner', value: 'Editorial Lead (Workspace Admin)' }
];

export function LandingPage() {
  const { landingPageConfig } = useAppStore();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [activePreview, setActivePreview] = useState<PreviewTab>('calendar');
  const mobileMenuButtonRef = useRef<HTMLButtonElement | null>(null);

  const { template, heroTitle, heroSubtitle, menuLinks } = landingPageConfig || {
    template: 'default',
    heroTitle: '',
    heroSubtitle: '',
    menuLinks: []
  };

  const defaultTitle =
    'From content brief to published post, run your entire media desk in one workspace.';
  const defaultSubtitle =
    'Plan editorial calendars, assign design and copy tasks, track revisions, approve publications, and export campaign reports without losing files across chat threads.';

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
              href: typeof link?.href === 'string' ? link.href.trim() : ''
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
    <div className="h-full min-h-screen bg-[#FAF9F6] text-slate-900 flex flex-col font-sans selection:bg-indigo-600/15 overflow-y-auto overflow-x-hidden overscroll-y-contain scroll-smooth">
      {/* Header Navigation */}
      <header className="sticky top-0 z-40 bg-[#FAF9F6]/95 border-b border-slate-200/90">
        <nav
          aria-label="Primary navigation"
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-18 flex items-center justify-between gap-4"
        >
          <Link
            to="/"
            className="flex items-center gap-2.5 text-slate-900 font-bold text-lg sm:text-xl tracking-tight flex-shrink-0 min-h-[44px]"
          >
            <span className="w-8 h-8 rounded-lg bg-indigo-700 text-white flex items-center justify-center">
              <Layers size={18} strokeWidth={2.25} aria-hidden="true" />
            </span>
            <span className="font-display font-bold">MediaFlow Pro</span>
          </Link>

          {/* Desktop Navigation Links */}
          <div className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-700">
            {normalizedMenuLinks.map((link, i) => (
              <a
                key={i}
                href={link.href}
                className="py-2 px-1.5 hover:text-indigo-700 transition-colors whitespace-nowrap"
              >
                {link.label}
              </a>
            ))}
          </div>

          {/* Desktop Header Actions */}
          <div className="hidden sm:flex items-center gap-3 flex-shrink-0">
            <Link
              to="/login"
              className="text-sm font-semibold text-slate-700 hover:text-slate-950 px-3.5 py-2.5 rounded-lg hover:bg-slate-200/60 transition-colors min-h-[44px] inline-flex items-center"
            >
              Sign In
            </Link>
            <Link
              to="/dashboard"
              className="text-sm font-semibold px-4 py-2.5 bg-indigo-700 hover:bg-indigo-800 text-white rounded-lg transition-colors whitespace-nowrap min-h-[44px] inline-flex items-center"
            >
              Open Workspace
            </Link>
          </div>

          {/* Mobile Menu Trigger */}
          <div className="flex sm:hidden items-center gap-2">
            <Link
              to="/dashboard"
              className="text-xs font-semibold px-3 py-2 bg-indigo-700 text-white rounded-lg min-h-[44px] inline-flex items-center"
            >
              Open App
            </Link>
            <button
              ref={mobileMenuButtonRef}
              type="button"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="p-2.5 rounded-lg text-slate-800 hover:bg-slate-200/60 transition-colors min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
              aria-label={isMobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={isMobileMenuOpen}
              aria-controls="mobile-nav-drawer"
            >
              {isMobileMenuOpen ? (
                <X size={22} aria-hidden="true" />
              ) : (
                <Menu size={22} aria-hidden="true" />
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
          className="fixed inset-x-0 top-16 bottom-0 z-50 lg:hidden flex flex-col bg-[#FAF9F6] px-4 py-6 border-t border-slate-200 overflow-y-auto"
        >
          <div className="flex flex-col gap-1.5 font-semibold text-slate-800 mb-6">
            {normalizedMenuLinks.map((link, i) => (
              <a
                key={i}
                href={link.href}
                onClick={closeMobileMenu}
                className="py-3 px-4 rounded-lg hover:bg-slate-200/60 transition-colors text-base flex items-center justify-between min-h-[44px]"
              >
                <span>{link.label}</span>
              </a>
            ))}
          </div>

          <div className="mt-auto flex flex-col gap-3 pt-4 border-t border-slate-200">
            <Link
              to="/login"
              onClick={closeMobileMenu}
              className="w-full text-center py-3 rounded-lg font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 transition-colors min-h-[44px]"
            >
              Sign In to Workspace
            </Link>
            <Link
              to="/dashboard"
              onClick={closeMobileMenu}
              className="w-full text-center py-3 rounded-lg font-semibold text-white bg-indigo-700 hover:bg-indigo-800 transition-colors min-h-[44px]"
            >
              Open Workspace
            </Link>
          </div>
        </div>
      )}

      <main className="flex-1">
        {/* Hero Section */}
        {template === 'split' ? (
          <section className="pt-12 sm:pt-16 lg:pt-20 pb-14 sm:pb-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-6 text-left">
              <p className="font-data text-xs font-semibold tracking-wider uppercase text-indigo-700 mb-3">
                Editorial &amp; Campaign Operations
              </p>
              <h1 className="text-3xl sm:text-5xl font-bold tracking-tight leading-[1.12] mb-5 text-slate-950">
                {displayTitle}
              </h1>
              <p className="text-base sm:text-lg text-slate-700 mb-8 leading-relaxed max-w-xl">
                {displaySubtitle}
              </p>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <Link
                  to="/dashboard"
                  className="px-6 py-3.5 bg-indigo-700 hover:bg-indigo-800 text-white rounded-lg font-semibold text-base transition-colors text-center min-h-[44px] inline-flex items-center justify-center"
                >
                  Open Workspace
                </Link>
                <a
                  href="#workflow"
                  className="px-6 py-3.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-900 rounded-lg font-semibold text-base transition-colors text-center min-h-[44px] inline-flex items-center justify-center"
                >
                  Inspect Approval Flow
                </a>
              </div>
            </div>
            <div className="lg:col-span-6">
              <WorkspacePreviewCard
                activePreview={activePreview}
                setActivePreview={setActivePreview}
              />
            </div>
          </section>
        ) : template === 'minimalist' ? (
          <section className="pt-16 sm:pt-24 pb-16 sm:pb-24 px-4 sm:px-6 max-w-4xl mx-auto text-left sm:text-center">
            <h1 className="text-4xl sm:text-6xl font-bold tracking-tight leading-[1.1] mb-6 text-slate-950">
              {displayTitle}
            </h1>
            <p className="text-base sm:text-xl text-slate-700 max-w-2xl sm:mx-auto mb-9 leading-relaxed">
              {displaySubtitle}
            </p>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center sm:justify-center gap-3">
              <Link
                to="/dashboard"
                className="px-7 py-3.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-semibold text-base transition-colors min-h-[44px] inline-flex items-center justify-center"
              >
                Open Workspace
              </Link>
              <Link
                to="/login"
                className="px-7 py-3.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-900 rounded-lg font-semibold text-base transition-colors min-h-[44px] inline-flex items-center justify-center"
              >
                Create Workspace Account
              </Link>
            </div>
          </section>
        ) : (
          <section className="pt-10 sm:pt-16 lg:pt-20 pb-10 sm:pb-14 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-end">
              <div className="lg:col-span-8">
                <p className="font-data text-xs font-semibold tracking-wider uppercase text-indigo-700 mb-3">
                  MediaFlow Pro Workspace
                </p>
                <h1 className="text-3xl sm:text-5xl lg:text-[3.5rem] font-bold tracking-tight leading-[1.08] text-slate-950">
                  {displayTitle}
                </h1>
              </div>
              <div className="lg:col-span-4 lg:pb-1">
                <p className="text-base text-slate-700 leading-relaxed mb-6">
                  {displaySubtitle}
                </p>
                <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row gap-3">
                  <Link
                    to="/dashboard"
                    className="px-6 py-3.5 bg-indigo-700 hover:bg-indigo-800 text-white rounded-lg font-semibold text-sm sm:text-base transition-colors text-center min-h-[44px] inline-flex items-center justify-center"
                  >
                    Open Workspace
                  </Link>
                  <a
                    href="#workflow"
                    className="px-6 py-3.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-900 rounded-lg font-semibold text-sm sm:text-base transition-colors text-center min-h-[44px] inline-flex items-center justify-center"
                  >
                    Inspect Workflow
                  </a>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Interactive Product Preview (Default layout) */}
        {template === 'default' && (
          <section
            id="calendar"
            className="scroll-mt-20 px-4 sm:px-6 lg:px-8 pb-16 sm:pb-24 max-w-7xl mx-auto"
          >
            <WorkspacePreviewCard
              activePreview={activePreview}
              setActivePreview={setActivePreview}
            />
          </section>
        )}

        {/* Editorial 5-Stage Workflow Ledger */}
        <section
          id="workflow"
          className="scroll-mt-20 py-14 sm:py-24 bg-white border-y border-slate-200"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl mb-10 sm:mb-14">
              <p className="font-data text-xs font-semibold uppercase tracking-wider text-slate-600 mb-2">
                Workflow Stages
              </p>
              <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-slate-950 mb-4">
                Built for every stage from assignment to archive.
              </h2>
              <p className="text-base text-slate-700 leading-relaxed">
                Keep copywriters, designers, editors, and approvers working on the same timeline rather than chasing feedback across separate chats.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-5 border border-slate-200 rounded-xl divide-y md:divide-y-0 md:divide-x divide-slate-200 bg-[#FAF9F6]">
              {[
                {
                  num: '01',
                  title: 'Plan',
                  icon: CalendarIcon,
                  items: ['Editorial calendar', 'Campaign briefs', 'Program goals']
                },
                {
                  num: '02',
                  title: 'Produce',
                  icon: PenTool,
                  items: ['Creative requests', 'Caption & script drafts', 'Media uploads']
                },
                {
                  num: '03',
                  title: 'Review',
                  icon: MessageSquare,
                  items: ['Inline comments', 'Revision tracking', 'Channel discussions']
                },
                {
                  num: '04',
                  title: 'Approve',
                  icon: FileText,
                  items: ['Status sign-off', 'Schedule lock', 'Publish checklist']
                },
                {
                  num: '05',
                  title: 'Report',
                  icon: BarChart3,
                  items: ['Campaign exports', 'Team capacity', 'Activity audit log']
                }
              ].map((step) => (
                <div key={step.num} className="p-6 flex flex-col justify-between gap-5">
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <span className="font-data text-xs font-semibold text-indigo-700">
                        {step.num}
                      </span>
                      <step.icon size={18} className="text-slate-600" aria-hidden="true" />
                    </div>
                    <h3 className="text-lg font-bold text-slate-950 mb-3">{step.title}</h3>
                    <ul className="space-y-2 text-sm text-slate-700">
                      {step.items.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Core Capabilities — Asymmetric Editorial Layout */}
        <section id="features" className="scroll-mt-20 py-14 sm:py-24 bg-[#FAF9F6]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
              <div className="lg:col-span-5">
                <p className="font-data text-xs font-semibold uppercase tracking-wider text-slate-600 mb-2">
                  Core Workspace Modules
                </p>
                <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-slate-950 mb-4">
                  Everything a media team needs in daily operations.
                </h2>
                <p className="text-base text-slate-700 leading-relaxed mb-6">
                  Every tool in MediaFlow Pro connects to the same campaign, task, and permission model so files and decisions stay attached to the work.
                </p>
                <Link
                  to="/dashboard"
                  className="inline-flex items-center px-5 py-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition-colors min-h-[44px]"
                >
                  Launch Workspace
                </Link>
              </div>

              <div className="lg:col-span-7 divide-y divide-slate-200 border-y border-slate-200 bg-white rounded-xl border-x px-6">
                <div className="py-6 flex flex-col sm:flex-row sm:items-start gap-4">
                  <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-800 flex items-center justify-center shrink-0">
                    <FolderKanban size={20} aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-slate-950 mb-1">
                      Kanban, List, Timeline, and Calendar Views
                    </h3>
                    <p className="text-sm sm:text-base text-slate-700 leading-relaxed">
                      Switch between board stages, task lists, timelines, and monthly editorial calendars inside each campaign without duplicating tasks.
                    </p>
                  </div>
                </div>

                <div className="py-6 flex flex-col sm:flex-row sm:items-start gap-4">
                  <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-800 flex items-center justify-center shrink-0">
                    <MessageSquare size={20} aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-slate-950 mb-1">
                      Contextual Team Chat and Brainstorming Boards
                    </h3>
                    <p className="text-sm sm:text-base text-slate-700 leading-relaxed">
                      Discuss tasks in scoped channels, share attachments, host meeting rooms, and map visual campaign ideas on collaborative boards.
                    </p>
                  </div>
                </div>

                <div id="analytics" className="scroll-mt-20 py-6 flex flex-col sm:flex-row sm:items-start gap-4">
                  <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-800 flex items-center justify-center shrink-0">
                    <BarChart3 size={20} aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-slate-950 mb-1">
                      Campaign Reports, Team Capacity, and Export History
                    </h3>
                    <p className="text-sm sm:text-base text-slate-700 leading-relaxed">
                      Track overdue deliverables, check individual workload balance, and export structured campaign reports to PDF or shareable archives.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Campaign & Drafting Deep Dive */}
        <section id="campaigns" className="scroll-mt-20 py-14 sm:py-24 bg-white border-t border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-16 sm:space-y-24">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
              <div className="lg:col-span-6 space-y-4">
                <p className="font-data text-xs font-semibold uppercase tracking-wider text-indigo-700">
                  Campaign Control
                </p>
                <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-slate-950">
                  Run multi-channel campaigns without losing track of deliverables.
                </h2>
                <p className="text-base text-slate-700 leading-relaxed">
                  Group tasks under structured campaigns with permalink URLs, custom sections, member permissions, and dedicated media asset libraries.
                </p>
              </div>
              <div className="lg:col-span-6">
                <div className="border border-slate-200 rounded-xl bg-[#FAF9F6] p-5 sm:p-6 space-y-3">
                  {[
                    { name: 'Annual Public Report Launch', stage: '4 of 6 tasks approved', badge: 'On Track' },
                    { name: 'Policy Briefing Video Series', stage: '2 items in revision', badge: 'In Review' },
                    { name: 'Regional Event Documentation', stage: 'All assets archived', badge: 'Published' }
                  ].map((campaign) => (
                    <div
                      key={campaign.name}
                      className="bg-white border border-slate-200 rounded-lg p-4 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-sm sm:text-base text-slate-950 truncate">
                          {campaign.name}
                        </p>
                        <p className="text-xs sm:text-sm text-slate-600">{campaign.stage}</p>
                      </div>
                      <span className="font-data text-xs font-medium px-2.5 py-1 rounded bg-slate-100 text-slate-800 border border-slate-200 shrink-0">
                        {campaign.badge}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
              <div className="lg:col-span-6 lg:order-2 space-y-4">
                <p className="font-data text-xs font-semibold uppercase tracking-wider text-indigo-700">
                  Drafting Assistance
                </p>
                <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-slate-950">
                  Draft captions, press notes, and campaign outlines faster.
                </h2>
                <p className="text-base text-slate-700 leading-relaxed">
                  Use your connected Gemini workspace key through the built-in server proxy to turn rough bullet points into structured copy drafts, channel adaptations, and task checklists.
                </p>
              </div>
              <div className="lg:col-span-6 lg:order-1">
                <div className="border border-slate-200 rounded-xl bg-slate-900 text-slate-100 p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                    <span className="text-sm font-semibold">Media Assistant</span>
                    <span className="font-data text-xs text-slate-400">Workspace Proxy</span>
                  </div>
                  <div className="space-y-3 text-sm">
                    <div className="bg-slate-800 border border-slate-700 rounded-lg p-3 text-slate-200">
                      Turn our briefing notes into a 3-post publication plan for Monday, Wednesday, and Friday.
                    </div>
                    <div className="bg-slate-950 border border-slate-800 rounded-lg p-3.5 text-slate-300 space-y-1.5">
                      <p className="font-semibold text-white">Suggested Schedule</p>
                      <p>1. Monday: Opening summary post + key infographic</p>
                      <p>2. Wednesday: Leadership quote card + short clip</p>
                      <p>3. Friday: Recap thread + downloadable brief link</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Security & Access Section */}
        <section
          id="security"
          className="scroll-mt-20 py-14 sm:py-24 bg-slate-950 text-slate-100 border-y border-slate-900"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-5 space-y-4">
              <div className="w-10 h-10 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center text-emerald-400">
                <Shield size={20} aria-hidden="true" />
              </div>
              <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-white">
                Workspace isolation and role-based access by design.
              </h2>
              <p className="text-base text-slate-300 leading-relaxed">
                Built on Supabase Auth and PostgreSQL Row-Level Security with workspace-scoped storage checks and server-side API credential handling.
              </p>
            </div>
            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {[
                {
                  title: 'Row-Level Security',
                  detail: 'Workspace and campaign queries are filtered at the database policy layer.'
                },
                {
                  title: 'Role Permissions',
                  detail: 'Separate capabilities for owners, admins, editors, and read-only viewers.'
                },
                {
                  title: 'Server-Side AI Proxy',
                  detail: 'Integration API keys stay in server storage and are never bundled into JS.'
                },
                {
                  title: 'Scoped Media Storage',
                  detail: 'File uploads and deletions verify active workspace membership and JWT.'
                }
              ].map((item) => (
                <div
                  key={item.title}
                  className="p-4 sm:p-5 rounded-xl bg-slate-900 border border-slate-800"
                >
                  <div className="flex items-center gap-2 mb-1.5">
                    <Lock size={15} className="text-emerald-400 shrink-0" aria-hidden="true" />
                    <h3 className="font-semibold text-sm sm:text-base text-white">{item.title}</h3>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">{item.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Audience Fit */}
        <section className="py-14 sm:py-20 bg-[#FAF9F6]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 mb-8">
              Teams that run on MediaFlow Pro
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                {
                  title: 'Social Media Teams',
                  desc: 'Coordinate captions, visuals, and scheduled publish dates across channels.'
                },
                {
                  title: 'PR and Communications',
                  desc: 'Draft press releases, route stakeholder reviews, and archive final copies.'
                },
                {
                  title: 'Institutional Media Units',
                  desc: 'Maintain clear approval chains and role-restricted campaign spaces.'
                },
                {
                  title: 'Editorial Desks',
                  desc: 'Track scripts, video edits, design revisions, and campaign deliverables.'
                }
              ].map((group) => (
                <div
                  key={group.title}
                  className="p-5 bg-white rounded-xl border border-slate-200"
                >
                  <h3 className="font-bold text-slate-950 text-base mb-2">{group.title}</h3>
                  <p className="text-sm text-slate-700 leading-relaxed">{group.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ Accordion */}
        <section id="faq" className="scroll-mt-20 py-14 sm:py-24 bg-white border-t border-slate-200">
          <div className="max-w-4xl mx-auto px-4 sm:px-6">
            <div className="mb-10">
              <p className="font-data text-xs font-semibold uppercase tracking-wider text-slate-600 mb-2">
                FAQ
              </p>
              <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-slate-950 mb-3">
                Frequently Asked Questions
              </h2>
              <p className="text-base text-slate-700">
                Practical details about workflow stages, storage, permissions, and integrations.
              </p>
            </div>

            <div className="divide-y divide-slate-200 border-y border-slate-200">
              {FAQ_ITEMS.map((faq, index) => {
                const isOpen = openFaqIndex === index;
                const panelId = `faq-panel-${index}`;
                return (
                  <div key={faq.question} className="py-1">
                    <button
                      type="button"
                      onClick={() => toggleFaq(index)}
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      className="w-full py-4 sm:py-5 text-left flex items-center justify-between gap-4 font-semibold text-slate-950 text-base sm:text-lg min-h-[44px]"
                    >
                      <span>{faq.question}</span>
                      <ChevronDown
                        size={18}
                        aria-hidden="true"
                        className={`shrink-0 text-slate-600 transition-transform duration-200 ${
                          isOpen ? 'rotate-180 text-indigo-700' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div
                        id={panelId}
                        className="pb-5 pr-8 text-slate-700 text-sm sm:text-base leading-relaxed"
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

        {/* Final Call to Action */}
        <section className="py-14 sm:py-24 px-4 sm:px-6 bg-[#FAF9F6] border-t border-slate-200">
          <div className="max-w-5xl mx-auto bg-slate-950 text-white p-8 sm:p-14 rounded-2xl border border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-8">
            <div className="max-w-xl">
              <h2 className="text-2xl sm:text-4xl font-bold tracking-tight mb-3">
                Ready to organize your media workflow?
              </h2>
              <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
                Bring your content calendar, creative tasks, asset reviews, and campaign reports into one connected workspace.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 shrink-0">
              <Link
                to="/dashboard"
                className="px-6 py-3.5 bg-white hover:bg-slate-100 text-slate-950 rounded-lg font-semibold text-sm sm:text-base transition-colors text-center min-h-[44px] inline-flex items-center justify-center"
              >
                Open Workspace
              </Link>
              <Link
                to="/login"
                className="px-6 py-3.5 bg-indigo-700 hover:bg-indigo-600 text-white rounded-lg font-semibold text-sm sm:text-base transition-colors text-center min-h-[44px] inline-flex items-center justify-center"
              >
                Create Workspace Account
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Editorial 3-Column Footer */}
      <footer className="bg-slate-950 text-slate-300 pt-12 pb-10 border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 pb-10 border-b border-slate-800">
            <div className="md:col-span-5 space-y-3">
              <Link
                to="/"
                className="inline-flex items-center gap-2.5 text-white font-bold text-lg tracking-tight"
              >
                <span className="w-8 h-8 rounded-lg bg-indigo-700 text-white flex items-center justify-center">
                  <Layers size={18} strokeWidth={2.25} aria-hidden="true" />
                </span>
                <span className="font-display">MediaFlow Pro</span>
              </Link>
              <p className="text-sm text-slate-400 leading-relaxed max-w-sm">
                Collaborative media operations workspace for editorial calendars, campaign approvals, creative assets, and reporting.
              </p>
            </div>

            <div className="md:col-span-3">
              <h3 className="font-semibold text-white text-sm mb-3">Sections</h3>
              <ul className="space-y-2 text-sm text-slate-400">
                <li>
                  <a href="#features" className="hover:text-white transition-colors">
                    Workspace Modules
                  </a>
                </li>
                <li>
                  <a href="#workflow" className="hover:text-white transition-colors">
                    Workflow Stages
                  </a>
                </li>
                <li>
                  <a href="#campaigns" className="hover:text-white transition-colors">
                    Campaign Control
                  </a>
                </li>
                <li>
                  <a href="#security" className="hover:text-white transition-colors">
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
              <h3 className="font-semibold text-white text-sm mb-3">Workspace &amp; Legal</h3>
              <ul className="grid grid-cols-2 gap-2 text-sm text-slate-400">
                <li>
                  <Link to="/dashboard" className="hover:text-white transition-colors">
                    Open Workspace
                  </Link>
                </li>
                <li>
                  <Link to="/login" className="hover:text-white transition-colors">
                    Sign In
                  </Link>
                </li>
                <li>
                  <Link to="/help" className="hover:text-white transition-colors">
                    Help Center
                  </Link>
                </li>
                <li>
                  <Link to="/support" className="hover:text-white transition-colors">
                    Support Center
                  </Link>
                </li>
                <li>
                  <Link to="/privacy" className="hover:text-white transition-colors">
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link to="/terms" className="hover:text-white transition-colors">
                    Terms of Service
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-slate-400">
            <p>© {new Date().getFullYear()} MediaFlow Pro. All rights reserved.</p>
            <p>Built for editorial, social media, and communications teams.</p>
          </div>
        </div>
      </footer>

      {showBackToTop && (
        <button
          type="button"
          onClick={scrollToTop}
          className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 p-3 bg-slate-900 hover:bg-slate-800 text-white rounded-lg shadow-lg border border-slate-700 transition-colors min-h-[44px] min-w-[44px] inline-flex items-center justify-center"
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
  setActivePreview
}: {
  activePreview: PreviewTab;
  setActivePreview: React.Dispatch<React.SetStateAction<PreviewTab>>;
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-lg shadow-slate-200/60 overflow-hidden">
      <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="font-data text-xs font-semibold text-slate-700">
            Workspace View
          </span>
        </div>

        <div role="tablist" aria-label="Workspace preview views" className="flex flex-wrap gap-1.5">
          {[
            { id: 'calendar' as const, label: 'Editorial Calendar' },
            { id: 'queue' as const, label: 'Approval Queue' },
            { id: 'brief' as const, label: 'Campaign Brief' }
          ].map((tab) => {
            const selected = activePreview === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActivePreview(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors min-h-[36px] ${
                  selected
                    ? 'bg-indigo-700 text-white'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="p-4 sm:p-6">
        {activePreview === 'calendar' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-600 pb-2 border-b border-slate-100">
              <span>Scheduled Publication Slots</span>
              <span className="font-data">Week 01</span>
            </div>
            <div className="divide-y divide-slate-100">
              {CALENDAR_ITEMS.map((item) => (
                <div
                  key={item.title}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-data text-xs font-medium text-slate-600 w-16 shrink-0">
                      {item.day}
                    </span>
                    <span className="text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700 shrink-0">
                      {item.channel}
                    </span>
                    <span className="text-sm font-semibold text-slate-900 truncate">
                      {item.title}
                    </span>
                  </div>
                  <span
                    className={`text-xs font-semibold px-2.5 py-1 rounded border w-fit shrink-0 ${item.tone}`}
                  >
                    {item.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {activePreview === 'queue' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-600 pb-2 border-b border-slate-100">
              <span>Items Awaiting Editorial Action</span>
              <span className="font-data">3 active</span>
            </div>
            <div className="space-y-2.5">
              {APPROVAL_QUEUE.map((row) => (
                <div
                  key={row.title}
                  className="p-3.5 rounded-lg border border-slate-200 bg-[#FAF9F6] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-950 truncate">{row.title}</p>
                    <p className="text-xs text-slate-600">
                      {row.owner}: {row.notes}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded bg-white border border-slate-200 text-slate-800 w-fit shrink-0">
                    <Check size={12} className="text-indigo-700" aria-hidden="true" />
                    {row.stage}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {activePreview === 'brief' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-600 pb-2 border-b border-slate-100">
              <span>Campaign Overview Record</span>
              <span className="font-data">Active Scope</span>
            </div>
            <dl className="divide-y divide-slate-100">
              {BRIEF_ROWS.map((entry) => (
                <div
                  key={entry.field}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4"
                >
                  <dt className="text-xs font-semibold uppercase tracking-wider text-slate-600 sm:w-40 shrink-0">
                    {entry.field}
                  </dt>
                  <dd className="text-sm font-medium text-slate-900">{entry.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </div>
    </div>
  );
}
