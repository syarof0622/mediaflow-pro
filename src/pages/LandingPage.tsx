import React from 'react';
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
} from 'lucide-react';
import { Sparkles, User } from 'lucide-react';
import { useAppStore } from '../store/appStore';

function SparklesIcon(props: any) { return <Sparkles {...props} />; }

export function LandingPage() {
  const { landingPageConfig } = useAppStore();
  const { template, heroTitle, heroSubtitle, menuLinks } = landingPageConfig || { template: 'default', heroTitle: '', heroSubtitle: '', menuLinks: [] };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col font-sans selection:bg-indigo-500/30 overflow-hidden relative">
      
      {/* Background pattern */}
      <div className="absolute inset-0 z-0 bg-[radial-gradient(circle_at_center,rgba(99,102,241,0.05)_1px,transparent_1px)] bg-[size:24px_24px] pointer-events-none" />

      {/* 1. Premium Navbar */}
      <header className="container mx-auto px-6 h-20 flex items-center justify-between relative z-10">
        <Link to="/" className="flex items-center gap-2 text-indigo-900 font-bold text-2xl tracking-tight hover:opacity-90 transition-opacity">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-lg shadow-indigo-600/20">
            <CheckCircle2 size={20} strokeWidth={2.5} />
          </div>
          MediaFlow Pro
        </Link>
        <div className="hidden lg:flex items-center gap-8 text-sm font-semibold text-slate-600">
          {menuLinks && menuLinks.length > 0 ? (
            menuLinks.map((link, i) => (
              <a key={i} href={link.href} className="hover:text-indigo-600 transition-colors">{link.label}</a>
            ))
          ) : (
            <>
              <a href="#features" className="hover:text-indigo-600 transition-colors">Features</a>
              <a href="#calendar" className="hover:text-indigo-600 transition-colors">Content Calendar</a>
              <a href="#campaigns" className="hover:text-indigo-600 transition-colors">Campaigns</a>
              <a href="#workflow" className="hover:text-indigo-600 transition-colors">Workflow</a>
              <a href="#analytics" className="hover:text-indigo-600 transition-colors">Analytics</a>
              <a href="#pricing" className="hover:text-indigo-600 transition-colors">Pricing</a>
            </>
          )}
        </div>
        <div className="flex items-center gap-4">
          <Link to="/login" className="text-sm font-semibold text-slate-600 hover:text-indigo-600 hidden sm:block">Log in</Link>
          <Link to="/dashboard" className="text-sm font-semibold px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl transition-all shadow-md shadow-indigo-600/20">
            Go to App
          </Link>
        </div>
      </header>

      <main className="flex-1 relative z-10">
        
        {/* Hero Section */}
        {template === 'split' ? (
          <section className="pt-20 lg:pt-32 pb-20 px-6 max-w-7xl mx-auto flex flex-col lg:flex-row items-center gap-12">
            <div className="flex-1 text-left">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-50 border border-indigo-100 text-indigo-700 text-xs font-bold uppercase tracking-wider mb-6">
                <SparklesIcon className="w-4 h-4" />
                AI-Powered Workspace
              </div>
              <h1 className="text-4xl sm:text-5xl md:text-6xl font-extrabold tracking-tight leading-[1.1] mb-6 text-slate-900">
                {heroTitle}
              </h1>
              <p className="text-base sm:text-lg text-slate-600 mb-10 leading-relaxed font-medium">
                {heroSubtitle}
              </p>
              <div className="flex flex-col sm:flex-row items-center gap-4">
                <Link to="/dashboard" className="px-8 py-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold text-lg flex items-center gap-2 transition-all hover:-translate-y-1 hover:shadow-xl hover:shadow-indigo-600/30 w-full sm:w-auto justify-center">
                  Start Managing Content
                </Link>
                <button type="button" className="px-8 py-4 bg-white hover:bg-slate-50 border border-slate-200 text-slate-900 rounded-xl font-semibold text-lg flex items-center gap-2 transition-all hover:-translate-y-1 w-full sm:w-auto justify-center shadow-sm">
                  View Media Workflow
                  <ArrowRight size={18} />
                </button>
              </div>
            </div>
            <div className="flex-1 w-full max-w-2xl hidden lg:block">
              {/* Abstract Illustration for Split layout */}
              <div className="relative w-full aspect-square bg-gradient-to-br from-indigo-100 to-violet-50 rounded-full flex items-center justify-center p-12">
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
          <section className="pt-32 lg:pt-40 pb-20 px-4 flex flex-col items-center text-center">
            <h1 className="text-4xl sm:text-5xl md:text-7xl font-extrabold tracking-tight max-w-4xl leading-[1.1] mb-6 text-slate-900 font-serif">
              {heroTitle}
            </h1>
            <p className="text-lg md:text-xl text-slate-500 max-w-2xl mb-12 font-medium">
              {heroSubtitle}
            </p>
            <div className="flex items-center gap-4">
              <Link to="/dashboard" className="px-8 py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-full font-semibold text-lg transition-all w-full sm:w-auto justify-center">
                Get Started
              </Link>
            </div>
          </section>
        ) : (
          <section className="pt-20 lg:pt-32 pb-20 px-4 flex flex-col items-center text-center">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-50 border border-indigo-100 text-indigo-700 text-xs font-bold uppercase tracking-wider mb-8">
              <SparklesIcon className="w-4 h-4" />
              AI-Powered Workspace
            </div>
            
            <h1 className="text-4xl sm:text-5xl md:text-7xl font-extrabold tracking-tight max-w-5xl leading-[1.1] mb-6 text-slate-900">
              {heroTitle}
            </h1>
            
            <p className="text-base sm:text-lg md:text-xl text-slate-600 max-w-3xl mb-10 leading-relaxed font-medium">
              {heroSubtitle}
            </p>
          
          <div className="flex flex-col sm:flex-row items-center gap-4 mb-12">
            <Link to="/dashboard" className="px-8 py-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold text-lg flex items-center gap-2 transition-all hover:-translate-y-1 hover:shadow-xl hover:shadow-indigo-600/30 w-full sm:w-auto justify-center">
              Start Managing Content
            </Link>
            <button type="button" className="px-8 py-4 bg-white hover:bg-slate-50 border border-slate-200 text-slate-900 rounded-xl font-semibold text-lg flex items-center gap-2 transition-all hover:-translate-y-1 w-full sm:w-auto justify-center shadow-sm">
              View Media Workflow
              <ArrowRight size={18} />
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-4 text-xs font-semibold text-slate-500 max-w-4xl mx-auto">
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

        {/* Hero Visual Mockup - Only show for default layout */}
        {template === 'default' && (
        <section className="px-4 pb-32 max-w-[1400px] mx-auto">
          <div className="rounded-[2.5rem] border border-slate-200/60 bg-white/50 backdrop-blur-3xl shadow-2xl p-4 sm:p-8 relative overflow-hidden group">
            <div className="absolute top-0 right-1/4 w-[500px] h-[500px] bg-emerald-400/20 rounded-full blur-[100px] -z-10 mix-blend-multiply opacity-50"></div>
            <div className="absolute bottom-0 left-1/4 w-[500px] h-[500px] bg-indigo-400/20 rounded-full blur-[100px] -z-10 mix-blend-multiply opacity-50"></div>
            
            {/* Mockup Topbar */}
            <div className="border border-slate-200 bg-white rounded-t-2xl px-6 py-4 flex items-center justify-between border-b-0">
               <div className="flex items-center gap-4">
                 <div className="flex gap-1.5">
                   <div className="w-3 h-3 rounded-full bg-slate-200" />
                   <div className="w-3 h-3 rounded-full bg-slate-200" />
                   <div className="w-3 h-3 rounded-full bg-slate-200" />
                 </div>
                 <div className="h-8 w-64 bg-slate-100 rounded-lg flex items-center px-3">
                   <div className="w-32 h-2 bg-slate-200 rounded-full" />
                 </div>
               </div>
               <div className="flex items-center gap-3">
                 <div className="flex -space-x-2">
                   <div className="w-8 h-8 rounded-full border-2 border-white bg-indigo-100 flex items-center justify-center text-[10px] font-bold text-indigo-700">PR</div>
                   <div className="w-8 h-8 rounded-full border-2 border-white bg-emerald-100 flex items-center justify-center text-[10px] font-bold text-emerald-700">GD</div>
                   <div className="w-8 h-8 rounded-full border-2 border-white bg-rose-100 flex items-center justify-center text-[10px] font-bold text-rose-700">SM</div>
                 </div>
                 <div className="w-8 h-8 bg-indigo-600 text-white flex items-center justify-center rounded-lg shadow-sm">
                   <SparklesIcon className="w-4 h-4" />
                 </div>
               </div>
            </div>
            
            {/* Mockup Content */}
            <div className="border border-slate-200 bg-slate-50/50 rounded-b-2xl h-[500px] md:h-[600px] p-6 flex gap-6 overflow-hidden">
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
               <div className="flex-1 flex flex-col gap-6">
                 {/* Calendar Headers */}
                 <div className="flex items-center justify-between">
                   <h3 className="text-lg font-bold text-slate-800">Editorial Calendar</h3>
                   <div className="flex gap-2">
                     <span className="px-3 py-1 bg-white border border-slate-200 rounded-lg text-xs font-semibold">Today</span>
                     <span className="px-3 py-1 bg-white border border-slate-200 rounded-lg text-xs font-semibold">Week</span>
                     <span className="px-3 py-1 bg-indigo-50 border border-indigo-100 text-indigo-700 rounded-lg text-xs font-bold">Month</span>
                   </div>
                 </div>
                 
                 {/* Calendar Grid */}
                 <div className="flex-1 bg-white border border-slate-200 rounded-xl overflow-x-auto relative scrollbar-hide">
                    <div className="grid grid-cols-7 grid-rows-4 p-2 gap-2 min-w-[700px] h-full">
                      {Array.from({length: 28}).map((_, i) => (
                        <div key={i} className="border border-slate-100 rounded-lg p-2 flex flex-col gap-1 relative">
                          <span className="text-[10px] font-bold text-slate-400 mb-1">{i + 1}</span>
                          {i === 3 && <div className="p-1.5 bg-rose-50 border border-rose-100 rounded text-[9px] font-bold text-rose-700 truncate line-clamp-1"><span className="text-rose-500 mr-1">●</span>YT: Launch Teaser</div>}
                          {i === 4 && <div className="p-1.5 bg-indigo-50 border border-indigo-100 rounded text-[9px] font-bold text-indigo-700 truncate"><span className="text-indigo-500 mr-1">●</span>IG: Event Recap</div>}
                          {i === 8 && <div className="p-1.5 bg-slate-100 border border-slate-200 rounded text-[9px] font-bold text-slate-600 truncate"><span className="text-slate-400 mr-1">●</span>PR: Policy News</div>}
                          {i === 14 && <div className="p-1.5 bg-emerald-50 border border-emerald-100 rounded text-[9px] font-bold text-emerald-700 truncate"><span className="text-emerald-500 mr-1">●</span>TK: Behind Scenes</div>}
                          {i === 15 && <div className="p-1.5 bg-amber-50 border border-amber-100 rounded text-[9px] font-bold text-amber-700 truncate"><span className="text-amber-500 mr-1">●</span>IG: Announcement</div>}
                        </div>
                      ))}
                    </div>
                    
                    {/* Hover AI Assistant Panel Mockup Overlay */}
                    <div className="hidden md:flex absolute right-4 bottom-4 w-72 bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex-col">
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
        <section id="workflow" className="py-24 bg-white border-t border-slate-100">
          <div className="container mx-auto px-6 max-w-6xl">
            <div className="text-center mb-16 max-w-2xl mx-auto">
              <h2 className="text-3xl md:text-5xl font-bold tracking-tight text-slate-900 mb-6">Built for every stage of your media workflow</h2>
              <p className="text-lg text-slate-600">A connected system that takes your content from a rough idea to published with analytics.</p>
            </div>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-6 sm:gap-4 lg:gap-6 mt-12 relative">
              {/* Connecting line */}
              <div className="hidden md:block absolute top-24 left-10 right-10 h-[2px] bg-gradient-to-r from-transparent via-slate-200 to-transparent -z-10" />
              {[
                { title: "1. Plan", icon: CalendarIcon, items: ["Content calendar", "Campaign brief", "Editorial agenda", "Event coverage"] },
                { title: "2. Create", icon: PenTool, items: ["Design request", "Caption draft", "Video script", "Photo docs"] },
                { title: "3. Review", icon: MessageSquare, items: ["Internal feedback", "Revision notes", "Approval checklist", "Brand standards"] },
                { title: "4. Publish", icon: CheckCircle2, items: ["Channel checklist", "Schedule post", "Press release", "Final approval"] },
                { title: "5. Measure", icon: BarChart3, items: ["Engagement", "Campaign ROI", "Content archive", "Productivity"] }
              ].map((step, idx) => (
                <div key={idx} className={`bg-white rounded-[2rem] p-6 lg:p-8 relative group hover:-translate-y-2 transition-all duration-300 border border-slate-200 shadow-xl shadow-slate-200/40 hover:shadow-2xl hover:shadow-indigo-500/10 hover:border-indigo-200 z-10 ${idx % 2 === 1 ? 'md:translate-y-8' : ''}`}>
                  <div className="relative z-10">
                    <div className="w-14 h-14 rounded-2xl flex items-center justify-center mb-6 bg-slate-50 border border-slate-100 text-slate-600 group-hover:bg-indigo-600 group-hover:text-white group-hover:border-indigo-500 group-hover:shadow-lg group-hover:shadow-indigo-500/30 transition-all duration-300">
                       <step.icon size={26} strokeWidth={2.5} />
                    </div>
                    <h3 className="text-xl font-bold text-slate-900 mb-4 tracking-tight group-hover:text-indigo-950 transition-colors">{step.title}</h3>
                    <ul className="space-y-3">
                      {step.items.map((item, i) => (
                        <li key={i} className="text-[15px] font-semibold text-slate-600 flex items-center gap-3">
                          <div className="w-1.5 h-1.5 rounded-full bg-slate-300 group-hover:bg-indigo-500 transition-colors duration-300" /> 
                          {item}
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
        <section id="features" className="py-32 bg-slate-50 border-t border-slate-100 relative overflow-hidden">
          <div className="absolute top-0 inset-x-0 h-64 bg-gradient-to-b from-white to-transparent" />
          <div className="container mx-auto px-6 max-w-7xl relative z-10">
            <div className="text-center mb-20 max-w-3xl mx-auto">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-indigo-50 border border-indigo-100 text-indigo-600 text-sm font-bold uppercase tracking-wider mb-6">
                <Sparkles size={16} /> Premium Toolkit
              </div>
              <h2 className="text-4xl md:text-5xl font-extrabold tracking-tight text-slate-900 mb-6">Everything a modern media team needs</h2>
              <p className="text-lg md:text-xl text-slate-600 font-medium">Stop switching tabs. Manage your entire editorial pipeline, from raw assets to published analytics, in one beautiful workspace.</p>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 auto-rows-[240px] grid-flow-dense">
              
              {/* 1. Large Card: Campaign Board (col-span-2 row-span-2) */}
              <div className="md:col-span-2 lg:col-span-2 row-span-2 bg-white rounded-[2rem] border border-slate-200 shadow-xl shadow-slate-200/50 p-8 flex flex-col relative group overflow-hidden">
                <div className="absolute top-0 right-0 w-80 h-80 bg-indigo-500/10 rounded-full blur-3xl group-hover:bg-indigo-500/20 transition-colors duration-700" />
                <div className="relative z-10 mb-8">
                  <div className="w-14 h-14 bg-indigo-50 text-indigo-600 border border-indigo-100 rounded-2xl flex items-center justify-center mb-5 shadow-sm group-hover:scale-110 transition-transform duration-500">
                    <FolderKanban size={28} strokeWidth={2} />
                  </div>
                  <h3 className="text-3xl font-extrabold text-slate-900 mb-2 tracking-tight">Campaign Board</h3>
                  <p className="text-slate-500 font-medium text-lg leading-relaxed max-w-md">Visualize your entire content pipeline. Track who's designing, writing, and reviewing in real time.</p>
                </div>
                <div className="flex-1 bg-slate-50/80 rounded-2xl border border-slate-200/60 p-5 overflow-hidden relative z-10 shadow-inner group-hover:-translate-y-2 transition-transform duration-700">
                  <div className="flex gap-4 h-full">
                    {/* Column 1 */}
                    <div className="w-1/3 bg-white rounded-xl shadow-sm border border-slate-100 p-4 space-y-3">
                      <div className="flex items-center gap-2 mb-4">
                        <div className="w-2 h-2 rounded-full bg-slate-300" />
                        <div className="h-2.5 w-16 bg-slate-200 rounded-full" />
                      </div>
                      <div className="h-20 bg-slate-50 rounded-lg border border-slate-100 p-3 flex flex-col justify-between">
                        <div className="space-y-2">
                          <div className="h-2 w-3/4 bg-slate-300 rounded-full" />
                          <div className="h-2 w-1/2 bg-slate-200 rounded-full" />
                        </div>
                        <div className="flex justify-between items-center mt-2">
                          <div className="w-4 h-4 rounded-full bg-slate-200" />
                          <div className="h-1.5 w-8 bg-slate-200 rounded-full" />
                        </div>
                      </div>
                      <div className="h-20 bg-slate-50 rounded-lg border border-slate-100 p-3 flex flex-col justify-between opacity-50">
                        <div className="space-y-2">
                          <div className="h-2 w-full bg-slate-300 rounded-full" />
                        </div>
                      </div>
                    </div>
                    {/* Column 2 */}
                    <div className="w-1/3 bg-white rounded-xl shadow-sm border border-slate-100 p-4 space-y-3">
                      <div className="flex items-center gap-2 mb-4">
                        <div className="w-2 h-2 rounded-full bg-amber-400" />
                        <div className="h-2.5 w-20 bg-amber-100 rounded-full" />
                      </div>
                      <div className="h-24 bg-amber-50/50 rounded-lg border border-amber-100 p-3 flex flex-col justify-between ring-1 ring-amber-400/20">
                        <div className="space-y-2">
                          <div className="h-2 w-full bg-amber-400/60 rounded-full" />
                          <div className="h-2 w-4/5 bg-amber-300/60 rounded-full" />
                        </div>
                        <div className="flex -space-x-1 mt-2">
                          <div className="w-5 h-5 rounded-full border-2 border-white bg-indigo-200" />
                          <div className="w-5 h-5 rounded-full border-2 border-white bg-rose-200" />
                        </div>
                      </div>
                    </div>
                    {/* Column 3 */}
                    <div className="w-1/3 bg-white rounded-xl shadow-sm border border-slate-100 p-4 space-y-3">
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

              {/* 2. Tall Card: Content Calendar (col-span-1 row-span-2) */}
              <div className="md:col-span-1 lg:col-span-1 row-span-2 bg-slate-900 rounded-[2rem] border border-slate-800 shadow-2xl shadow-indigo-900/40 p-8 flex flex-col relative group overflow-hidden">
                <div className="absolute -bottom-32 -left-32 w-80 h-80 bg-indigo-500/30 rounded-full blur-[80px] group-hover:bg-indigo-400/40 transition-colors duration-700" />
                <div className="absolute top-0 right-0 p-8 opacity-10">
                  <CalendarIcon size={120} />
                </div>
                <div className="relative z-10 mb-8">
                  <div className="w-12 h-12 bg-white/10 text-white rounded-2xl flex items-center justify-center mb-5 backdrop-blur-md border border-white/10 group-hover:bg-white/20 transition-colors duration-500">
                    <CalendarIcon size={24} strokeWidth={2} />
                  </div>
                  <h3 className="text-2xl font-bold text-white mb-2 tracking-tight">Content Calendar</h3>
                  <p className="text-slate-400 font-medium text-sm leading-relaxed">Schedule posts across all channels dynamically.</p>
                </div>
                <div className="flex-1 bg-white/5 border border-white/10 rounded-2xl p-5 overflow-hidden relative z-10 backdrop-blur-sm group-hover:-translate-y-2 transition-transform duration-700">
                  <div className="grid grid-cols-4 gap-2.5 mb-6">
                    {Array.from({length: 16}).map((_, i) => (
                      <div key={i} className={`aspect-square rounded-xl ${i===5 || i===10 || i===14 ? 'bg-indigo-500 shadow-lg shadow-indigo-500/50' : 'bg-white/5'} flex items-center justify-center relative`}>
                        <div className={`w-1.5 h-1.5 rounded-full ${i===5||i===10||i===14 ? 'bg-white' : 'bg-transparent'}`} />
                        {i === 10 && <div className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-rose-500 rounded-full animate-ping" />}
                      </div>
                    ))}
                  </div>
                  <div className="space-y-3">
                    <div className="w-full bg-indigo-500/20 rounded-xl border border-indigo-500/30 p-3">
                      <div className="h-2 w-1/3 bg-indigo-300 rounded-full mb-2" />
                      <div className="h-1.5 w-1/2 bg-indigo-500/50 rounded-full" />
                    </div>
                    <div className="w-full bg-emerald-500/20 rounded-xl border border-emerald-500/30 p-3">
                      <div className="h-2 w-1/4 bg-emerald-300 rounded-full mb-2" />
                      <div className="h-1.5 w-2/3 bg-emerald-500/50 rounded-full" />
                    </div>
                  </div>
                </div>
              </div>

              {/* 3. Tall Card: AI Caption Assistant (col-span-1 row-span-2) */}
              <div className="md:col-span-1 lg:col-span-1 row-span-2 bg-gradient-to-br from-violet-600 to-indigo-700 rounded-[2rem] border border-violet-500 shadow-2xl shadow-violet-600/30 p-8 flex flex-col relative group overflow-hidden text-white">
                <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/cubes.png')] opacity-10 mix-blend-overlay" />
                <div className="absolute -top-20 -right-20 w-64 h-64 bg-fuchsia-500/40 rounded-full blur-[60px] group-hover:bg-fuchsia-400/60 transition-colors duration-700" />
                
                <div className="relative z-10 mb-8">
                  <div className="w-12 h-12 bg-white/20 text-white rounded-2xl flex items-center justify-center mb-5 backdrop-blur-md border border-white/20 group-hover:scale-110 transition-transform duration-500">
                    <Zap size={24} strokeWidth={2} className="text-amber-300" />
                  </div>
                  <h3 className="text-2xl font-bold mb-2 tracking-tight">AI Assistant</h3>
                  <p className="text-violet-200 font-medium text-sm leading-relaxed">Generate magic drafts, summaries, and hashtags instantly.</p>
                </div>
                
                <div className="flex-1 flex flex-col justify-end relative z-10">
                  <div className="bg-white/10 backdrop-blur-md p-4 rounded-2xl border border-white/20 mb-3 shadow-lg transform -translate-x-4">
                    <div className="flex items-center gap-2 mb-2">
                      <div className="w-5 h-5 rounded-full bg-indigo-400 flex items-center justify-center"><User size={10} /></div>
                      <div className="h-1.5 w-16 bg-white/50 rounded-full" />
                    </div>
                    <div className="space-y-1.5">
                      <div className="h-1.5 w-full bg-white/80 rounded-full" />
                      <div className="h-1.5 w-4/5 bg-white/80 rounded-full" />
                    </div>
                  </div>
                  
                  <div className="bg-white p-4 rounded-2xl border border-white/20 shadow-xl transform translate-x-4 relative group-hover:-translate-y-2 transition-transform duration-500">
                    <div className="flex items-center gap-2 mb-2">
                      <div className="w-5 h-5 rounded-full bg-gradient-to-br from-violet-500 to-fuchsia-500 flex items-center justify-center"><Zap size={10} className="text-white" /></div>
                      <div className="h-1.5 w-12 bg-slate-300 rounded-full" />
                    </div>
                    <div className="space-y-1.5 mb-3">
                      <div className="h-1.5 w-full bg-slate-700 rounded-full" />
                      <div className="h-1.5 w-full bg-slate-700 rounded-full" />
                      <div className="h-1.5 w-2/3 bg-slate-700 rounded-full" />
                    </div>
                    <div className="flex gap-1">
                      <div className="px-2 py-0.5 rounded border border-indigo-100 bg-indigo-50 text-[8px] font-bold text-indigo-600">#Launch</div>
                      <div className="px-2 py-0.5 rounded border border-indigo-100 bg-indigo-50 text-[8px] font-bold text-indigo-600">#Tech</div>
                    </div>
                    <div className="absolute -bottom-3 -left-3 w-10 h-10 bg-amber-400 text-white rounded-full flex items-center justify-center shadow-lg border-2 border-white animate-bounce text-lg">✨</div>
                  </div>
                </div>
              </div>

              {/* 4. Wide Card: Media Analytics (col-span-2 row-span-1) */}
              <div className="md:col-span-2 lg:col-span-2 row-span-1 bg-white rounded-[2rem] border border-slate-200 shadow-xl shadow-slate-200/50 p-6 flex flex-col sm:flex-row items-center gap-8 relative group overflow-hidden hover:-translate-y-1 transition-transform duration-500">
                <div className="sm:w-[45%] flex flex-col justify-center z-10 relative">
                  <div className="flex items-center gap-3 mb-3">
                    <div className="w-10 h-10 bg-rose-50 text-rose-500 rounded-xl flex items-center justify-center border border-rose-100">
                      <BarChart3 size={20} strokeWidth={2.5} />
                    </div>
                    <h3 className="text-xl font-bold text-slate-900 tracking-tight">Analytics</h3>
                  </div>
                  <p className="text-sm text-slate-500 font-medium">Track ROI, engagement, and team productivity in real-time dashboards.</p>
                </div>
                <div className="sm:w-[55%] flex items-end justify-between gap-2 h-28 w-full z-10 relative px-4">
                  {[40, 60, 45, 80, 65, 100].map((h, i) => (
                    <div key={i} className="w-full relative group-hover:scale-y-110 transition-transform duration-500 origin-bottom" style={{ height: `${h}%` }}>
                      <div className={`absolute inset-0 rounded-t-lg ${i === 5 ? 'bg-gradient-to-t from-emerald-400 to-emerald-300 shadow-[0_0_15px_rgba(52,211,153,0.4)]' : 'bg-slate-100 border-x border-t border-slate-200'}`} />
                      {i === 5 && <div className="absolute -top-8 left-1/2 -translate-x-1/2 bg-slate-900 text-white text-[10px] font-bold px-2 py-1 rounded shadow-lg">+24%</div>}
                    </div>
                  ))}
                </div>
              </div>

              {/* 5. Wide Card: Realtime Collab (col-span-2 row-span-1) */}
              <div className="md:col-span-2 lg:col-span-2 row-span-1 bg-slate-900 rounded-[2rem] border border-slate-800 shadow-xl shadow-slate-900/50 p-6 flex items-center justify-between relative group overflow-hidden hover:-translate-y-1 transition-transform duration-500 text-white">
                 <div className="absolute inset-0 bg-gradient-to-r from-emerald-500/10 to-transparent opacity-50" />
                 <div className="z-10 relative w-3/5">
                  <div className="inline-flex items-center gap-1.5 mb-3 px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-[10px] font-bold uppercase tracking-wider">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" /> Live Sync
                  </div>
                  <h3 className="text-xl font-bold mb-1.5 tracking-tight">Realtime Collab</h3>
                  <p className="text-sm text-slate-400 font-medium">Comment, mention, and approve dynamically without refreshing.</p>
                 </div>
                 <div className="z-10 relative w-2/5 flex justify-end">
                   <div className="relative group-hover:rotate-12 transition-transform duration-500">
                     <div className="w-16 h-16 bg-white rounded-2xl flex items-center justify-center shadow-2xl relative z-20">
                       <MessageSquare size={28} className="text-indigo-600" />
                       <div className="absolute -top-2 -right-2 w-6 h-6 bg-rose-500 rounded-full border-2 border-white flex items-center justify-center text-[10px] font-bold text-white shadow-lg animate-bounce">3</div>
                     </div>
                     <div className="absolute -bottom-3 -left-4 w-10 h-10 bg-emerald-400 rounded-full border-[3px] border-slate-900 flex items-center justify-center shadow-lg z-30">
                        <CheckCircle2 size={18} className="text-white" />
                     </div>
                   </div>
                 </div>
              </div>

            </div>
          </div>
        </section>
        
        {/* Deep Dive UI Sections */}
        <section className="py-24 bg-white overflow-hidden border-t border-slate-100">
           <div className="container mx-auto px-6 max-w-6xl">
              
              {/* Campaign Management Deep Dive */}
              <div className="flex flex-col lg:flex-row items-center gap-16 mb-32">
                 <div className="lg:w-1/2 space-y-6">
                   <div className="inline-block px-3 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-bold uppercase tracking-wider border border-emerald-100">Campaigns</div>
                   <h2 className="text-3xl md:text-4xl font-bold tracking-tight">Run campaigns without losing track.</h2>
                   <p className="text-lg text-slate-600 leading-relaxed">
                     Orchestrate major pushes—like the Madrasah App Launch or Student Achievement Week. Centralize every graphic, assigned caption, and deadline in a master space.
                   </p>
                 </div>
                 <div className="lg:w-1/2 relative">
                   <div className="absolute inset-0 bg-emerald-400/10 blur-3xl rounded-full transform -translate-x-12" />
                   <div className="relative bg-white border border-slate-200 p-6 rounded-3xl shadow-[0_20px_50px_-12px_rgba(0,0,0,0.1)]">
                      <div className="space-y-4">
                        {[
                          {name: "Madrasah Campaign Launch", prog: 85, color: "bg-emerald-500", pColor: "bg-emerald-100"},
                          {name: "Education Policy Announcement", prog: 40, color: "bg-indigo-500", pColor: "bg-indigo-100"},
                          {name: "Student Achievement Updates", prog: 60, color: "bg-amber-500", pColor: "bg-amber-100"},
                        ].map((c, i) => (
                           <div key={i} className="border border-slate-100 p-4 rounded-xl flex flex-col gap-3">
                              <div className="flex justify-between items-center text-sm font-bold text-slate-900">
                                <span>{c.name}</span>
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
              <div className="flex flex-col lg:flex-row-reverse items-center gap-16 mb-32">
                 <div className="lg:w-1/2 space-y-6">
                   <div className="inline-block px-3 py-1 rounded-lg bg-amber-50 text-amber-700 text-xs font-bold uppercase tracking-wider border border-amber-100">Workflow</div>
                   <h2 className="text-3xl md:text-4xl font-bold tracking-tight">Approve captions, designs, and publications faster.</h2>
                   <p className="text-lg text-slate-600 leading-relaxed">
                     Protect your brand's voice. Move content seamlessly through pipelines: Draft, In Review, Needs Revision, Approved, Scheduled, and Published. 
                   </p>
                 </div>
                 <div className="lg:w-1/2 relative">
                   <div className="absolute inset-0 bg-amber-400/10 blur-3xl rounded-full transform translate-x-12" />
                   <div className="relative bg-white border border-slate-200 p-6 rounded-3xl shadow-[0_20px_50px_-12px_rgba(0,0,0,0.1)] space-y-3">
                      <div className="flex items-center gap-4 bg-slate-50 border border-slate-100 p-3 rounded-xl opacity-50">
                         <div className="w-8 h-8 rounded-full bg-slate-200 flex items-center justify-center"><PenTool size={14} className="text-slate-500"/></div>
                         <div className="flex-1 font-semibold text-sm">Update caption draft</div>
                         <div className="text-xs font-bold text-slate-500 px-2 py-1 bg-white rounded border border-slate-200">Draft</div>
                      </div>
                      <div className="flex items-center gap-4 bg-white border border-indigo-100 shadow-sm p-4 rounded-xl scale-[1.02] -mx-2 z-10 relative">
                         <div className="w-8 h-8 rounded-full bg-amber-100 flex items-center justify-center"><MessageSquare size={14} className="text-amber-600"/></div>
                         <div className="flex-1 font-bold text-sm text-slate-900">Review Instagram Carousel</div>
                         <div className="text-xs font-bold text-amber-700 px-2 py-1 bg-amber-50 rounded border border-amber-200">In Review</div>
                      </div>
                      <div className="flex items-center gap-4 bg-slate-50 border border-slate-100 p-3 rounded-xl opacity-50">
                         <div className="w-8 h-8 rounded-full bg-emerald-100 flex items-center justify-center"><CheckCircle2 size={14} className="text-emerald-600"/></div>
                         <div className="flex-1 font-semibold text-sm">Launch Announcement</div>
                         <div className="text-xs font-bold text-emerald-700 px-2 py-1 bg-emerald-50 rounded border border-emerald-200">Published</div>
                      </div>
                   </div>
                 </div>
              </div>

              {/* AI Deep Dive */}
              <div className="flex flex-col lg:flex-row items-center gap-16">
                 <div className="lg:w-1/2 space-y-6">
                   <div className="inline-block px-3 py-1 rounded-lg bg-violet-50 text-violet-700 text-xs font-bold uppercase tracking-wider border border-violet-100">Intelligence</div>
                   <h2 className="text-3xl md:text-4xl font-bold tracking-tight">AI Assistant for busy media teams.</h2>
                   <p className="text-lg text-slate-600 leading-relaxed">
                     Ask your workspace helper to draft a press release, suggest Instagram hashtags, rewrite a formal CEO message into a friendly TikTok script, or detect overdue media tasks instantly.
                   </p>
                 </div>
                 <div className="lg:w-1/2 relative w-full max-w-md mx-auto">
                   <div className="absolute inset-0 bg-violet-400/20 blur-3xl rounded-[3rem]" />
                   <div className="relative bg-[#0F172A] border border-slate-700 p-1 rounded-3xl shadow-[0_30px_60px_-15px_rgba(0,0,0,0.5)]">
                      <div className="bg-slate-900 rounded-[1.35rem] overflow-hidden flex flex-col h-[350px]">
                         <div className="p-4 border-b border-slate-800 flex items-center gap-3 bg-slate-900/50">
                           <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-500 to-indigo-500 flex items-center justify-center text-white"><Sparkles size={16}/></div>
                           <span className="text-sm font-bold text-white">Media Assistant</span>
                         </div>
                         <div className="p-4 space-y-4 flex-1">
                           <div className="bg-slate-800 text-slate-300 p-3 rounded-2xl rounded-tr-sm text-sm self-end ml-auto max-w-[85%] border border-slate-700">
                             Create a 3-post plan for Madrasah Maju Bermutu Mendunia.
                           </div>
                           <div className="bg-indigo-900/40 text-slate-200 p-3 rounded-2xl rounded-tl-sm text-sm self-start max-w-[90%] border border-indigo-500/30">
                             <strong className="block text-indigo-300 mb-2">Here is a 3-day content plan:</strong>
                             <ul className="space-y-1 pl-4 list-disc text-xs opacity-90">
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

        {/* 11. Security Section */}
        <section className="py-24 bg-slate-900 text-slate-50 border-y border-slate-800">
          <div className="container mx-auto px-6 max-w-6xl text-center">
            <Shield size={48} className="mx-auto text-emerald-400 mb-6" />
            <h2 className="text-3xl md:text-5xl font-bold tracking-tight mb-6">Secure workspace for institutional media teams.</h2>
            <p className="text-lg text-slate-400 max-w-3xl mx-auto mb-16 leading-relaxed">
               Built with Supabase authentication, secured databases, and row-level access control. Every campaign asset, press release draft, and performance report remains strictly protected.
            </p>
            
            <div className="grid grid-cols-2 md:grid-cols-4 gap-6 text-left">
              {[
                "Secure Login", "Role-based Access", "Realtime Sync", "Protected Media", "Audit Logs", "Workspace ACLs", "Encrypted Data", "Fast Regional DB"
              ].map((item, i) => (
                 <div key={i} className="flex items-center gap-3 p-4 rounded-xl bg-slate-800/50 border border-slate-700/50">
                    <CheckCircle2 size={18} className="text-emerald-400 flex-shrink-0" />
                    <span className="font-semibold text-sm">{item}</span>
                 </div>
              ))}
            </div>
          </div>
        </section>

        {/* 12. Use Cases */}
        <section className="py-24 bg-slate-50 relative overflow-hidden">
           <div className="container mx-auto px-6 max-w-6xl relative z-10">
             <h2 className="text-3xl md:text-4xl font-bold tracking-tight text-center mb-16 text-slate-900">Who uses MediaFlow Pro?</h2>
             <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                 {[
                   {title: "Social Media Teams", desc: "Plan captions, coordinate graphic designs, and track publishing schedules."},
                   {title: "PR & Comms", desc: "Draft press releases, review public messaging, and manage media requests."},
                   {title: "Government Orgs", desc: "Ensure precise approval pipelines and secure documentation archives."},
                   {title: "Content Creators", desc: "Organize script drafts, video editing states, and sponsorship integrations."}
                 ].map((c, i) => (
                    <div key={i} className="p-6 bg-white rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow">
                       <h3 className="font-bold text-slate-900 text-lg mb-2">{c.title}</h3>
                       <p className="text-sm font-medium text-slate-500">{c.desc}</p>
                    </div>
                 ))}
             </div>
           </div>
        </section>

        {/* 13. Final CTA */}
        <section className="py-32 px-4 text-center">
          <div className="max-w-4xl mx-auto bg-gradient-to-br from-indigo-900 via-slate-900 to-indigo-950 p-8 sm:p-12 md:p-20 rounded-[2rem] sm:rounded-[3rem] shadow-2xl border border-indigo-800/50 relative overflow-hidden">
             
             <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(99,102,241,0.2)_0%,transparent_70%)]" />

             <div className="relative z-10">
               <h2 className="text-3xl sm:text-4xl md:text-5xl font-extrabold tracking-tight text-white mb-6 leading-tight">
                 Ready to manage your media team like a professional newsroom?
               </h2>
               <p className="text-lg sm:text-xl text-indigo-200 max-w-2xl mx-auto mb-10 font-medium">
                 Bring your content calendar, creative tasks, approvals, media assets, and reports into one connected workspace.
               </p>
               <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
                 <Link to="/dashboard" className="px-8 py-4 bg-white text-indigo-900 rounded-xl font-bold text-lg flex items-center gap-2 transition-transform hover:-translate-y-1 hover:shadow-xl w-full sm:w-auto justify-center">
                   Go to App
                 </Link>
                 <Link to="/login" className="px-8 py-4 bg-indigo-800/50 hover:bg-indigo-700/50 text-white rounded-xl font-bold text-lg border border-indigo-400/30 transition-colors w-full sm:w-auto justify-center">
                   Start Your Media Workspace
                 </Link>
               </div>
             </div>
          </div>
        </section>

      </main>
      
      {/* Footer */}
      <footer className="bg-slate-50 py-10 border-t border-slate-200 text-center text-slate-500 font-medium text-sm">
         <p>© {new Date().getFullYear()} MediaFlow Pro.</p>
      </footer>
    </div>
  );
}

function FeatureCard({ icon: Icon, title, desc }: { icon: any; title: string; desc: string }) {
  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-8 hover:shadow-xl hover:border-indigo-100 transition-all group">
      <div className="w-12 h-12 bg-indigo-50 text-indigo-600 rounded-xl flex items-center justify-center mb-6 group-hover:bg-indigo-600 group-hover:text-white transition-colors">
         <Icon size={24} />
      </div>
      <h3 className="text-xl font-bold text-slate-900 mb-3">{title}</h3>
      <p className="text-slate-600 leading-relaxed font-medium">{desc}</p>
    </div>
  );
}

