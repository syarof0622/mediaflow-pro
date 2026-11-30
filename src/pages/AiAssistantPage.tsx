import React, { useState, useEffect, useRef } from 'react';
import { 
  Sparkles, Send, Loader2, Copy, Check, Plus,
  LayoutTemplate, History, Calendar, CheckSquare, MessageSquare, FileText, ChevronRight, Paperclip, X,
  ChevronDown, ChevronUp, Terminal, Timer, RefreshCw
} from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { isSupabaseConfigured } from '../lib/supabase';
import { aiAgentService, AIAgentRun } from '../services/aiAgentService';
import { settingsService } from '../services/settingsService';
import { showToast } from '../lib/toast';
import { useNavigate } from 'react-router-dom';
import { ChatAssistant } from '../components/ai/ChatAssistant';

export function AiAssistantPage() {
  const { profile, workspace } = useAuthStore();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<'chat' | 'builder' | 'history'>('builder');
  // This is only a server-managed configuration signal; the real key never
  // leaves the protected integration table.
  const [apiKey, setApiKey] = useState('');
  // Agent State
  const [prompt, setPrompt] = useState('');
  const [knowledgeFiles, setKnowledgeFiles] = useState<{name: string, mimeType: string, data: string}[]>([]);
  const [detailLevel, setDetailLevel] = useState<'short' | 'detailed'>('detailed');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const cancelledRef = useRef(false);
  const [generationProgress, setGenerationProgress] = useState<{ step: number, total: number, message: string } | null>(null);
  const [etaSeconds, setEtaSeconds] = useState<number | null>(null);
  const [generationLogs, setGenerationLogs] = useState<{time: Date, message: string}[]>([]);
  const [showLogs, setShowLogs] = useState(false);
  const [currentRun, setCurrentRun] = useState<AIAgentRun | null>(null);
  const [selections, setSelections] = useState<Record<string, boolean>>({});
  const [isExecuting, setIsExecuting] = useState(false);
  const [executionResult, setExecutionResult] = useState<any>(null);

  const addLog = (message: string) => {
    setGenerationLogs(prev => [...prev, { time: new Date(), message }]);
  };

  // Timer for ETA
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isGenerating) {
      interval = setInterval(() => {
        setEtaSeconds(prev => {
          if (prev === null) return null;
          if (prev <= 0) return 0;
          return prev - 1;
        });
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [isGenerating]);

  // History State
  const [historyRuns, setHistoryRuns] = useState<AIAgentRun[]>([]);
  const [historyCurrentPage, setHistoryCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 10;

  const activeUser = profile || { id: undefined, full_name: 'User', email: '', role: 'member' };
  const activeWorkspace = workspace;

  useEffect(() => {
    if (activeWorkspace?.id && activeWorkspace.id !== 'w1') {
      settingsService.getUserPreferences(activeWorkspace.id).then(prefs => {
        if (prefs.gemini_api_key) setApiKey(prefs.gemini_api_key);
      });
    }
    if (activeTab === 'history' && activeWorkspace?.id && activeWorkspace.id !== 'w1') {
      loadHistory();
    }
  }, [activeTab, activeWorkspace?.id]);

  const loadHistory = async () => {
    if (!activeWorkspace?.id || activeWorkspace.id === 'w1') return;
    try {
      const runs = await aiAgentService.listAgentRuns(activeWorkspace.id);
      setHistoryRuns(runs);
    } catch (err) {
      console.error(err);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;

    Array.from(files).forEach(file => {
      // Allow pdf and txt
      if (file.type !== 'application/pdf' && file.type !== 'text/plain') {
        showToast.error(`Unsupported format: ${file.name}. Use PDF or TXT.`);
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        showToast.error(`Ukuran file terlalu besar (Max 5MB): ${file.name}`);
        return;
      }

      const reader = new FileReader();
      reader.onload = (event) => {
        const base64Data = (event.target?.result as string).split(',')[1];
        setKnowledgeFiles(prev => [...prev, {
          name: file.name,
          mimeType: file.type,
          data: base64Data
        }]);
      };
      reader.readAsDataURL(file);
    });
    
    // Reset input
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const removeFile = (index: number) => {
    setKnowledgeFiles(prev => prev.filter((_, i) => i !== index));
  };

  const handleCancelGeneration = () => {
    cancelledRef.current = true;
    setIsGenerating(false);
    setGenerationProgress(null);
    setEtaSeconds(null);
    showToast.info('Pembuatan rencana dibatalkan.');
  };

  const handleGeneratePlan = async (overridePrompt?: string | any) => {
    const targetPrompt = typeof overridePrompt === 'string' ? overridePrompt : prompt;
    if (!targetPrompt.trim() || isGenerating) return;
    
    if (typeof overridePrompt === 'string' && targetPrompt !== prompt) {
       setPrompt(targetPrompt);
    }
    
    cancelledRef.current = false;
    try {
      setIsGenerating(true);
      setGenerationLogs([]);
      setShowLogs(false);
      setEtaSeconds(15);
      addLog('Initializing AI Campaign Builder...');
      setGenerationProgress({ step: 1, total: 100, message: 'Analyzing request and building campaign framework...' });
      setExecutionResult(null);
      setCurrentRun(null);

      // Always re-read the latest API key from settings before starting
      let freshApiKey = apiKey;
      if (activeWorkspace?.id) {
        try {
          const prefs = await settingsService.getUserPreferences(activeWorkspace.id);
          // Use DB API key ONLY if the user hasn't typed one locally yet
          if (prefs.gemini_api_key && !freshApiKey) {
            freshApiKey = prefs.gemini_api_key;
            setApiKey(freshApiKey);
          }
        } catch (e) {}
      }

      const context = {
        workspace_name: activeWorkspace.name,
        user: activeUser.full_name
      };

      // Create Run Draft
      let run = null;
      try {
        run = await aiAgentService.saveAgentRun({
          workspace_id: activeWorkspace.id,
          user_id: activeUser.id,
          prompt: targetPrompt,
          status: 'draft'
        });
      } catch (e) {
         // fallback logic inside aiAgentService handles local saving
      }

      // Call AI Stage 1 with automatic retry for Free Tier rate limits
      let plan: any;
      let planSuccess = false;
      let planRetries = 0;
      let lastPlanError: Error | null = null;
      
      while (!planSuccess && planRetries < 5) {
        if (cancelledRef.current) return;
        try {
          plan = await aiAgentService.generateCampaignPlan(targetPrompt, context, freshApiKey, knowledgeFiles);
          planSuccess = true;
          addLog('Successfully built campaign framework and publication goals.');
        } catch (e: any) {
          lastPlanError = e instanceof Error ? e : new Error(String(e));
          const errMsg = lastPlanError.message.toLowerCase();
          if (e.message.includes('429') || errMsg.includes('quota') || errMsg.includes('limit') || errMsg.includes('high demand') || errMsg.includes('overloaded')) {
            planRetries++;
            if (planRetries >= 5) break;
            const isOverload = errMsg.includes('high demand') || errMsg.includes('overloaded') || e.message.includes('503');
            const logMsg = isOverload ? 'Google Gemini server is busy (High Demand). Waiting 30 seconds...' : `API request limit reached. Waiting 30 seconds... (Detail: ${e.message})`;
            addLog(logMsg);
            setGenerationProgress({ step: 1, total: 100, message: isOverload ? `AI server busy. Waiting 30 seconds... (${e.message})` : `API limit reached. Waiting 30 seconds... (${e.message})` });
            setEtaSeconds(prev => (prev || 0) + 30);
            await new Promise(resolve => setTimeout(resolve, 30000));
            addLog('Resuming campaign analysis...');
            setGenerationProgress({ step: 1, total: 100, message: 'Resuming campaign analysis...' });
          } else {
            throw e;
          }
        }
      }

      if (!planSuccess || !plan) {
        throw new Error(lastPlanError?.message || 'AI could not build the campaign plan after multiple attempts.');
      }
      
      if (!plan.campaign) {
        plan.campaign = {
          title: 'AI Generated Campaign',
          description: 'Campaign generated by AI Assistant',
          objective: 'Social Media'
        };
      }
      
      plan.tasks = []; // Initialize tasks array

      // Batching logic (Stage 2)
      const batches = plan.batch_plan?.batches || [];
      const totalBatches = batches.length;

      if (totalBatches > 0) {
         setEtaSeconds(totalBatches * 30);
         for (let i = 0; i < totalBatches; i++) {
           const batch = batches[i];
           setGenerationProgress({ 
             step: i + 1, 
             total: totalBatches, 
             message: `Producing content for Batch ${i + 1} of ${totalBatches}...` 
           });
           setEtaSeconds(prev => Math.max(prev || 0, (totalBatches - i) * 30));
           addLog(`Preparing instructions for content generation Batch ${i + 1} of ${totalBatches}...`);
           
           let batchSuccess = false;
           let batchRetries = 0;
           
           while (!batchSuccess && batchRetries < 5) {
             if (cancelledRef.current) return;
             try {
               // Extract previous titles to maintain context and avoid repetition
               const previousTitles = plan.tasks.map((t: any) => t.title).join('\n- ');

               // Pass the original prompt as language context so AI writes in the same language
               const batchTasks = await aiAgentService.generateTaskBatch(plan.campaign, batch.description, targetPrompt, freshApiKey, previousTitles, knowledgeFiles, detailLevel);
               if (Array.isArray(batchTasks)) {
                 plan.tasks.push(...batchTasks);
                 addLog(`Successfully produced ${batchTasks.length} task content items for Batch ${i + 1}.`);
               }
               batchSuccess = true;
               
               // SMART DELAY: Add a 4-second delay between batches to respect the Gemini 15 RPM free tier limit
               if (i < totalBatches - 1) {
                 addLog(`Pausing 4 seconds to prevent API rate limit (Free Tier RPM Limit)...`);
                 await new Promise(resolve => setTimeout(resolve, 4000));
               }
               
             } catch (batchErr: any) {
               const errMsg = batchErr.message.toLowerCase();
               if (batchErr.message.includes('429') || errMsg.includes('quota') || errMsg.includes('limit') || errMsg.includes('high demand') || errMsg.includes('overloaded')) {
                 batchRetries++;
                 const isOverload = errMsg.includes('high demand') || errMsg.includes('overloaded') || batchErr.message.includes('503');
                 const logMsg = isOverload ? `Google Gemini server is busy (High Demand) on Batch ${i + 1}. Waiting 30 seconds...` : `API request limit reached on Batch ${i + 1}. Waiting 30 seconds... (Detail: ${batchErr.message})`;
                 addLog(logMsg);
                 setGenerationProgress({ 
                   step: i + 1, 
                   total: totalBatches, 
                   message: isOverload ? 'AI server busy. Waiting 30 seconds...' : 'API limit reached. Waiting 30 seconds...'
                 });
                 setEtaSeconds(prev => (prev || 0) + 30);
                 await new Promise(resolve => setTimeout(resolve, 30000));
                 addLog(`Resuming Batch ${i + 1}...`);
                 setGenerationProgress({ 
                   step: i + 1, 
                   total: totalBatches, 
                   message: `Resuming Batch ${i + 1} of ${totalBatches}...` 
                 });
               } else {
                 console.error(`Batch ${i+1} failed:`, batchErr);
                 showToast.error(`Batch ${i+1} failed: ${batchErr.message || 'Unknown error'}. Previous tasks are still saved.`);
                 break;
               }
             }
           }
         }
      } else {
         // If AI didn't create batches (maybe a very simple prompt), we still need to try to get tasks.
         setGenerationProgress({ step: 1, total: 1, message: 'Producing task content...' });
         setEtaSeconds(10);
         addLog('Preparing instructions for content generation...');
         try {
             const batchTasks = await aiAgentService.generateTaskBatch(plan.campaign, "Generate all required tasks for this campaign.", prompt, freshApiKey, '', knowledgeFiles, detailLevel);
             if (Array.isArray(batchTasks)) {
               plan.tasks.push(...batchTasks);
               addLog(`Successfully produced ${batchTasks.length} task content items.`);
             }
         } catch (e: any) {
             console.error('Fallback task generation failed:', e);
             showToast.error(`Failed to generate tasks: ${e.message}`);
         }
      }

      setGenerationProgress({ step: totalBatches || 1, total: totalBatches || 1, message: 'Consolidating and saving results...' });
      setEtaSeconds(2);
      addLog('AI process complete! Saving campaign structure draft...');

      // Save Generated Plan
      const updatedRun = run ? await aiAgentService.updateAgentRun(run.id, {
        generated_plan: plan,
        status: 'previewed'
      }) : { id: 'temp', prompt, generated_plan: plan, status: 'previewed' as any };

      setCurrentRun(updatedRun as AIAgentRun);
      
      // Auto-select all by default
      const newSelections: Record<string, boolean> = {
        campaign: true,
        goals: true,
        meetings: true,
        chat: true
      };
      if (plan.tasks) {
        plan.tasks.forEach((_: any, i: number) => {
          newSelections[`task_${i}`] = true;
        });
      }
      setSelections(newSelections);

    } catch (err: any) {
      console.error(err);
      showToast.error(err.message || 'Failed to generate campaign plan');
    } finally {
      setIsGenerating(false);
      setGenerationProgress(null);
      setEtaSeconds(null);
    }
  };

  const handleExecutePlan = async () => {
    if (!currentRun || isExecuting || !activeWorkspace?.id) return;
    try {
      setIsExecuting(true);
      const result = await aiAgentService.executeCampaignPlan(
        currentRun.id,
        activeWorkspace.id,
        activeUser.id as string,
        currentRun.generated_plan,
        selections
      );
      setExecutionResult(result);
      showToast.success('Campaign created successfully!');
    } catch (err: any) {
      console.error(err);
      showToast.error(err.message || 'Failed to execute plan');
    } finally {
      setIsExecuting(false);
    }
  };

  const toggleSelection = (key: string) => {
    setSelections(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const renderBuilderTab = () => {
    if (executionResult) {
      return (
        <div className="max-w-3xl mx-auto space-y-6 animate-in fade-in slide-in-from-bottom-4">
          <div className="bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 rounded-2xl p-8 text-center space-y-4">
            <div className="w-16 h-16 bg-emerald-100 dark:bg-emerald-800 rounded-full flex items-center justify-center mx-auto mb-2 text-emerald-600 dark:text-emerald-400">
              <Check size={32} />
            </div>
            <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Execution Complete!</h2>
            <p className="text-slate-600 dark:text-slate-400">
              The AI has finished building your campaign with all tasks and dependencies.
            </p>
            <div className="flex justify-center gap-6 py-6 border-y border-emerald-200/50 dark:border-emerald-800/50">
               <div>
                 <div className="text-3xl font-black text-slate-900 dark:text-white">{executionResult.tasks?.length || 0}</div>
                 <div className="text-sm font-medium text-slate-500 uppercase">Tasks</div>
               </div>
               <div>
                 <div className="text-3xl font-black text-slate-900 dark:text-white">{executionResult.subtasks || 0}</div>
                 <div className="text-sm font-medium text-slate-500 uppercase">Subtasks</div>
               </div>
               <div>
                 <div className="text-3xl font-black text-slate-900 dark:text-white">{executionResult.goals || 0}</div>
                 <div className="text-sm font-medium text-slate-500 uppercase">Goals</div>
               </div>
            </div>
             <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 sm:gap-4 pt-4">
               <button type="button" onClick={() => { setExecutionResult(null); setCurrentRun(null); setPrompt(''); }} className="px-6 py-2.5 rounded-xl font-semibold text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-700 transition-colors w-full sm:w-auto">Create New</button>
               {executionResult.campaign?.id && (
                 <button type="button" onClick={() => navigate(`/projects/${executionResult.campaign.id}`)} className="px-6 py-2.5 rounded-xl font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors shadow-lg shadow-indigo-500/20 w-full sm:w-auto">Open Campaign</button>
               )}
             </div>
          </div>
        </div>
      );
    }

    if (currentRun && currentRun.generated_plan) {
      const plan = currentRun.generated_plan;
      return (
        <div className="max-w-4xl mx-auto space-y-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">AI Plan Preview</h2>
            <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
              <button type="button" 
                onClick={() => handleGeneratePlan(currentRun?.prompt)}
                disabled={isExecuting || isGenerating}
                className="w-full sm:w-auto px-6 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold rounded-xl transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <RefreshCw size={18} />
                Regenerate
              </button>
              <button type="button" 
                onClick={handleExecutePlan}
                disabled={isExecuting}
                className="w-full sm:w-auto px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl shadow-lg shadow-indigo-500/20 transition-colors flex items-center justify-center gap-2 disabled:opacity-50 sticky bottom-4 z-20 sm:static"
              >
                {isExecuting ? <Loader2 size={18} className="animate-spin" /> : <Sparkles size={18} />}
                {isExecuting ? 'Executing...' : 'Confirm & Execute'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="md:col-span-2 space-y-6">
              
              {/* Campaign Summary */}
              {plan.campaign && (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm">
                  <div className="flex items-center gap-3 mb-4">
                    <input type="checkbox" checked={selections['campaign']} disabled className="w-5 h-5 rounded text-indigo-600 focus:ring-indigo-500 bg-slate-100 border-slate-300 opacity-50 cursor-not-allowed" title="Campaign creation is mandatory" />
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white">Campaign Details</h3>
                  </div>
                  <div className="pl-8 space-y-4">
                    <div>
                      <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1 block">Campaign Title</label>
                      <input type="text" value={plan.campaign.title || ''} onChange={(e) => {
                        const newPlan = {...plan}; newPlan.campaign.title = e.target.value;
                        setCurrentRun({...currentRun, generated_plan: newPlan});
                      }} className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm font-medium focus:ring-2 focus:ring-indigo-500 focus:outline-none" />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1 block">Description</label>
                      <textarea value={plan.campaign.description || ''} readOnly className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm focus:outline-none resize-none h-20" />
                    </div>
                  </div>
                </div>
              )}

              {/* Tasks */}
              {plan.tasks && plan.tasks.length > 0 && (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm">
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
                    <CheckSquare size={20} className="text-indigo-500" />
                    Tasks & Subtasks ({plan.tasks.length})
                  </h3>
                  <div className="space-y-4">
                    {plan.tasks.map((task: any, i: number) => (
                      <div key={i} className="border border-slate-100 dark:border-slate-800 rounded-xl p-4 bg-slate-50/50 dark:bg-slate-800/30">
                        <div className="flex items-start gap-3">
                          <input type="checkbox" checked={!!selections[`task_${i}`]} onChange={() => toggleSelection(`task_${i}`)} className="w-5 h-5 rounded text-indigo-600 focus:ring-indigo-500 bg-white border-slate-300 mt-0.5" />
                          <div className="flex-1 min-w-0">
                            <input type="text" value={task.title} onChange={(e) => {
                              const newPlan = {...plan}; newPlan.tasks[i].title = e.target.value;
                              setCurrentRun({...currentRun, generated_plan: newPlan});
                            }} className="w-full bg-transparent border-none font-bold text-slate-900 dark:text-white p-0 focus:ring-0 mb-1" />
                            <p className="text-xs text-slate-500 line-clamp-2">{task.description}</p>
                            
                            {task.subtasks && task.subtasks.length > 0 && (
                              <div className="mt-3 pl-3 border-l-2 border-indigo-100 dark:border-indigo-900/50 space-y-1.5">
                                {task.subtasks.map((sub: any, j: number) => (
                                  <div key={j} className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-2">
                                    <div className="w-1 h-1 rounded-full bg-indigo-400" />
                                    {sub.title}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                          <div className="flex-shrink-0 text-right">
                             <div className="text-[10px] font-bold px-2 py-1 bg-slate-100 dark:bg-slate-800 text-slate-500 rounded uppercase">{task.priority}</div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

            </div>

            <div className="space-y-6">
              {/* Publication Goals */}
              {plan.publication_goals && plan.publication_goals.length > 0 && (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
                   <div className="flex items-center gap-3 mb-4">
                    <input type="checkbox" checked={selections['goals']} onChange={() => toggleSelection('goals')} className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 bg-slate-100 border-slate-300" />
                    <h3 className="font-bold text-slate-900 dark:text-white">Publication Goals</h3>
                  </div>
                  <div className="space-y-3">
                    {plan.publication_goals.map((g: any, i: number) => (
                      <div key={i} className="text-sm border-b border-slate-100 dark:border-slate-800 pb-2 last:border-0">
                        <div className="font-semibold">{g.title}</div>
                        <div className="text-xs text-slate-500 mt-0.5">Target: {g.target_value} {g.metric}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="max-w-3xl mx-auto animate-in fade-in">
        <div className="text-center mb-10 space-y-4">
          <div className="inline-flex items-center justify-center p-4 bg-indigo-50 dark:bg-indigo-900/20 rounded-full mb-2">
            <Sparkles size={32} className="text-indigo-600 dark:text-indigo-400" />
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">Super Power AI Campaign Builder</h2>
          <p className="text-slate-500 text-lg max-w-xl mx-auto">
            Describe the campaign you want to create, and let the AI design the entire task structure, goals, and schedule for you.
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-2 shadow-sm">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            disabled={isGenerating}
            placeholder="Example: Create a 2-week content campaign for a product launch on Instagram and Website with 10 design and publishing tasks..."
            className="w-full min-h-[160px] p-4 bg-transparent border-none text-slate-900 dark:text-white placeholder-slate-400 focus:ring-0 resize-none text-lg"
          />
          
          <div className="px-4 pb-3">
             <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-slate-500 font-medium mr-1 text-xs uppercase tracking-wider">Output Detail Level:</span>
                <button type="button"
                  onClick={() => setDetailLevel('short')}
                  disabled={isGenerating}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors border ${detailLevel === 'short' ? 'bg-indigo-100 text-indigo-700 border-indigo-200 dark:bg-indigo-900/50 dark:text-indigo-300 dark:border-indigo-800 shadow-sm' : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700 dark:hover:bg-slate-700'} disabled:opacity-50`}
                >⚡ Brief (Fast)</button>
                <button type="button"
                  onClick={() => setDetailLevel('detailed')}
                  disabled={isGenerating}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors border ${detailLevel === 'detailed' ? 'bg-indigo-100 text-indigo-700 border-indigo-200 dark:bg-indigo-900/50 dark:text-indigo-300 dark:border-indigo-800 shadow-sm' : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700 dark:hover:bg-slate-700'} disabled:opacity-50`}
                >📝 Very Detailed (Slow)</button>
             </div>
          </div>
          
          {/* Knowledge Files Display */}
          {knowledgeFiles.length > 0 && (
            <div className="px-4 pb-4 flex flex-wrap gap-2">
              {knowledgeFiles.map((f, i) => (
                <div key={i} className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 rounded-lg text-xs font-medium border border-indigo-100 dark:border-indigo-800/50">
                  <Paperclip size={12} />
                  <span className="truncate max-w-[150px]">{f.name}</span>
                  <button type="button" onClick={() => removeFile(i)} className="p-0.5 hover:bg-indigo-200 dark:hover:bg-indigo-800 rounded-full transition-colors ml-1" title="Remove file">
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
          
          {generationProgress ? (
            <div className="relative overflow-hidden p-5 bg-white dark:bg-slate-900 border border-indigo-100 dark:border-indigo-500/20 rounded-2xl shadow-sm">
              {/* Subtle animated background tint */}
              <div className="absolute inset-0 bg-indigo-50/50 dark:bg-indigo-900/10 animate-pulse"></div>
              
              <div className="relative flex flex-col gap-4">
                <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="p-2 bg-indigo-50 dark:bg-indigo-500/10 rounded-xl shrink-0">
                      <Sparkles size={18} className="text-indigo-600 dark:text-indigo-400 animate-pulse" />
                    </div>
                    <span className="text-sm font-bold text-indigo-600 dark:text-indigo-400 truncate">
                      {generationProgress.message}
                    </span>
                  </div>
                  <button type="button"
                    onClick={handleCancelGeneration}
                    className="px-4 py-1.5 text-xs font-semibold text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:text-red-400 dark:hover:bg-red-900/20 rounded-xl transition-all shrink-0 border border-transparent hover:border-red-100 dark:hover:border-red-900/30"
                  >Cancel</button>
                </div>
                
                <div className="relative w-full bg-slate-100 dark:bg-slate-800 rounded-full h-2.5 overflow-hidden shadow-inner">
                  <div 
                    className="absolute top-0 left-0 h-full bg-indigo-600 transition-all duration-700 ease-out" 
                    style={{ 
                      width: `${Math.max((generationProgress.step / generationProgress.total) * 100, 5)}%`
                    }}
                  ></div>
                </div>
                
                {generationProgress.total > 1 && generationProgress.total < 100 && (
                  <div className="flex justify-between items-center text-[11px] font-medium mt-[-4px]">
                    <button type="button" 
                      onClick={() => setShowLogs(!showLogs)}
                      className="flex items-center gap-1.5 text-indigo-500 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300 transition-colors"
                    >
                      <Terminal size={12} />
                      {showLogs ? 'Hide Logs' : 'View AI Activity'}
                      {showLogs ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                    </button>
                    <div className="flex items-center gap-3 ml-auto">
                      {etaSeconds !== null && (
                        <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-md text-[10px] shadow-inner font-mono">
                          <Timer size={10} className={etaSeconds > 0 ? "animate-pulse text-indigo-500" : ""} />
                          {etaSeconds > 60 ? `~${Math.floor(etaSeconds/60)}m ${etaSeconds%60}s` : `~${etaSeconds}s`}
                        </span>
                      )}
                      <span className="text-indigo-600 dark:text-indigo-400 px-2.5 py-1 bg-indigo-50 dark:bg-indigo-500/10 rounded-full">
                        Batch {generationProgress.step} / {generationProgress.total}
                      </span>
                    </div>
                  </div>
                )}
                
                {/* Expandable Timeline Viewer */}
                {showLogs && (
                  <div className="mt-3 bg-white/50 dark:bg-slate-950/30 rounded-xl border border-indigo-100 dark:border-indigo-900/30 shadow-inner p-4">
                    <div className="flex items-center gap-2 mb-4">
                      <div className="w-2 h-2 rounded-full bg-indigo-500 animate-pulse"></div>
                      <h4 className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider">Live AI Processing Status</h4>
                    </div>
                    
                    <div className="max-h-[280px] overflow-y-auto px-2 py-1 -mx-2">
                      {/* Stage 1 Node */}
                      <div className="flex gap-3">
                        <div className="flex flex-col items-center">
                           <div className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${generationProgress.total === 100 ? 'bg-indigo-100 text-indigo-600 dark:bg-indigo-900/50 dark:text-indigo-400 shadow-[0_0_10px_rgba(99,102,241,0.3)]' : 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/50 dark:text-emerald-400'}`}>
                              {generationProgress.total === 100 ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} strokeWidth={3} />}
                           </div>
                           <div className={`w-0.5 h-full my-1 ${generationProgress.total === 100 ? 'bg-slate-200 dark:bg-slate-800' : 'bg-emerald-200 dark:bg-emerald-900/50'}`}></div>
                        </div>
                        <div className="pb-6">
                           <div className={`text-xs font-bold ${generationProgress.total === 100 ? 'text-indigo-700 dark:text-indigo-300' : 'text-slate-700 dark:text-slate-300'}`}>
                              Phase 1: Designing Strategy & Campaign Structure
                           </div>
                           {generationProgress.total === 100 && (
                             <div className="mt-2 p-2.5 bg-white dark:bg-slate-900 rounded-lg border border-indigo-100 dark:border-indigo-800 text-[11px] text-indigo-700 dark:text-indigo-300 font-medium">
                               {generationLogs[generationLogs.length - 1]?.message || generationProgress.message}
                             </div>
                           )}
                        </div>
                      </div>

                      {/* Stage 2 Nodes (Batches) */}
                      {generationProgress.total !== 100 && Array.from({length: generationProgress.total}).map((_, idx) => {
                          const batchNum = idx + 1;
                          const isDone = batchNum < generationProgress.step;
                          const isCurrent = batchNum === generationProgress.step;
                          
                          return (
                            <div key={batchNum} className="flex gap-3">
                              <div className="flex flex-col items-center">
                                 <div className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                                   isDone ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/50 dark:text-emerald-400' : 
                                   isCurrent ? 'bg-indigo-100 text-indigo-600 dark:bg-indigo-900/50 dark:text-indigo-400 ring-2 ring-indigo-200 dark:ring-indigo-800 shadow-[0_0_10px_rgba(99,102,241,0.3)]' : 
                                   'bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500'
                                 }`}>
                                    {isDone ? <Check size={12} strokeWidth={3} /> : isCurrent ? <Loader2 size={12} className="animate-spin" /> : <span className="text-[10px] font-bold">{batchNum}</span>}
                                 </div>
                                 {batchNum !== generationProgress.total && <div className={`w-0.5 h-full my-1 ${isDone ? 'bg-emerald-200 dark:bg-emerald-900/50' : 'bg-slate-200 dark:bg-slate-800'}`}></div>}
                              </div>
                              <div className="pb-6 flex-1">
                                 <div className={`text-xs font-bold ${
                                   isDone ? 'text-emerald-700 dark:text-emerald-400' : 
                                   isCurrent ? 'text-indigo-700 dark:text-indigo-300' : 
                                   'text-slate-500 dark:text-slate-500'
                                 }`}>
                                   Phase 2: Content Execution - Batch {batchNum}
                                 </div>
                                 {isCurrent && (
                                   <div className="mt-2 p-2.5 bg-white dark:bg-slate-900 rounded-lg border border-indigo-100 dark:border-indigo-800 text-[11px] text-indigo-700 dark:text-indigo-300 font-medium flex items-center gap-2">
                                     {generationLogs[generationLogs.length - 1]?.message || generationProgress.message}
                                   </div>
                                 )}
                              </div>
                            </div>
                          )
                      })}
                      
                      {/* Auto-scroll anchor */}
                      <div ref={el => el?.scrollIntoView({ behavior: 'smooth', block: 'end' })} />
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-2xl">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <div className="text-xs text-slate-500 font-medium px-2">
                  Press Generate to create your campaign plan.
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <input type="file" ref={fileInputRef} onChange={handleFileUpload} className="hidden" multiple accept=".pdf,.txt" />
                  <button type="button" 
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isGenerating}
                    className="p-2.5 text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                    title="Attach Document (PDF/TXT)"
                  >
                    <Paperclip size={18} />
                  </button>
                  <button type="button" 
                    onClick={handleGeneratePlan}
                    disabled={!prompt.trim() || isGenerating}
                    className="flex-1 sm:flex-none px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl shadow-md shadow-indigo-500/20 transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Sparkles size={18} />
                    <span className="inline">Generate Plan</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {[
            "Create a 2-week content campaign for a product launch on Instagram, YouTube, and Website with 10 design and publishing tasks.",
            "Create a 1-week content campaign to announce a new program launch, including carousels, press release, and short video."
          ].map((example, i) => (
            <button type="button" 
              key={i}
              onClick={() => setPrompt(example)}
              className="text-left p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors group"
            >
              <div className="text-xs font-bold text-indigo-600 dark:text-indigo-400 mb-1 uppercase tracking-wider">Example Prompt</div>
              <div className="text-sm text-slate-600 dark:text-slate-300 group-hover:text-slate-900 dark:group-hover:text-white transition-colors">"{example}"</div>
            </button>
          ))}
        </div>
      </div>
    );
  };

  const renderHistoryTab = () => {
    const totalPages = Math.ceil(historyRuns.length / ITEMS_PER_PAGE);
    const paginatedRuns = historyRuns.slice((historyCurrentPage - 1) * ITEMS_PER_PAGE, historyCurrentPage * ITEMS_PER_PAGE);

    return (
      <div className="max-w-4xl mx-auto space-y-6 pb-12">
        <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-6">AI Generation History</h2>
        {historyRuns.length === 0 ? (
          <div className="text-center py-12 text-slate-500">No AI generation history yet.</div>
        ) : (
          <>
            <div className="space-y-4">
              {paginatedRuns.map(run => (
                <div key={run.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex items-center justify-between">
                  <div>
                    <div className="text-xs text-slate-400 mb-1">{new Date(run.created_at || '').toLocaleString()}</div>
                    <div className="text-sm font-medium text-slate-900 dark:text-white line-clamp-1">{run.prompt}</div>
                    <div className="text-xs mt-2 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 inline-block">Status: {run.status}</div>
                  </div>
                  <div className="flex-shrink-0 ml-4 flex flex-col gap-2 items-end">
                    {run.status === 'draft' || run.status === 'previewed' ? (
                      <button type="button" onClick={() => { setCurrentRun(run); setPrompt(run.prompt || ''); setActiveTab('builder'); }} className="text-sm font-semibold text-indigo-600 hover:text-indigo-700">Resume</button>
                    ) : null}
                    <button type="button" 
                      onClick={() => { 
                        setCurrentRun(null); 
                        setPrompt(run.prompt || ''); 
                        setActiveTab('builder'); 
                      }} 
                      className="text-sm font-semibold text-slate-500 hover:text-slate-700 flex items-center gap-1"
                    >
                      <RefreshCw size={12} />
                      Regenerate
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between mt-8">
                <button type="button" 
                  onClick={() => setHistoryCurrentPage(p => Math.max(1, p - 1))}
                  disabled={historyCurrentPage === 1}
                  className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-750 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  Previous
                </button>
                <div className="text-sm text-slate-500 dark:text-slate-400 font-medium">
                  Page {historyCurrentPage} of {totalPages}
                </div>
                <button type="button" 
                  onClick={() => setHistoryCurrentPage(p => Math.min(totalPages, p + 1))}
                  disabled={historyCurrentPage === totalPages}
                  className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-750 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  return (
    <div className="mobile-page-canvas flex-1 min-h-0 h-full bg-slate-50 dark:bg-slate-900/40 flex flex-col overflow-hidden relative">
      <div className="page-command-bar flex-shrink-0 px-4 sm:px-6 py-4 sm:py-6 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 z-10 relative">
        <div className="page-command-title">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
            <div className="w-9 h-9 bg-indigo-600 rounded-xl flex items-center justify-center shadow-sm shadow-indigo-500/20">
              <Sparkles size={18} className="text-white" />
            </div>
            AI Content Assistant
          </h1>
          <p className="text-slate-500 dark:text-slate-400 text-xs mt-1.5 ml-[46px]">
            Your intelligent assistant for generating and organizing campaign content.
          </p>
        </div>
        
        <div className="page-command-actions flex bg-slate-100 dark:bg-slate-800 p-1 rounded-lg w-full sm:w-auto overflow-x-auto hide-scrollbar">
          <button type="button" onClick={() => setActiveTab('chat')} className={`whitespace-nowrap flex-1 sm:flex-none px-4 py-1.5 text-sm font-semibold rounded-md transition-all ${activeTab === 'chat' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}>
            Chat Assistant
          </button>
          <button type="button" onClick={() => setActiveTab('builder')} className={`whitespace-nowrap flex-1 sm:flex-none px-4 py-1.5 text-sm font-semibold rounded-md transition-all ${activeTab === 'builder' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}>
            Campaign Builder
          </button>
          <button type="button" onClick={() => setActiveTab('history')} className={`whitespace-nowrap flex-1 sm:flex-none px-4 py-1.5 text-sm font-semibold rounded-md transition-all ${activeTab === 'history' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'}`}>
            Recent Runs
          </button>
        </div>
      </div>

      <div className={`flex-1 overflow-y-auto ${activeTab === 'chat' ? '' : 'p-4 sm:p-6 md:p-10'}`}>
        {activeTab === 'chat' && <ChatAssistant />}
        {activeTab === 'builder' && renderBuilderTab()}
        {activeTab === 'history' && renderHistoryTab()}
      </div>
    </div>
  );
}
