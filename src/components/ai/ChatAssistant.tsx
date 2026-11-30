import { useDemoStore } from '../../store/demoStore';
import React, { useState, useEffect, useRef } from 'react';
import { 
  X, Sparkles, Send, Loader2, Calendar, ClipboardList, FileText, 
  CheckSquare, MessageSquare, Copy, Check, Settings, Eye, EyeOff, Plus, FolderKanban
} from 'lucide-react';
import { useAppStore } from '../../store/appStore';
import { useAuthStore } from '../../store/authStore';
import { useParams } from 'react-router-dom';
import { taskService } from '../../services/taskService';
import { campaignService } from '../../services/campaignService';
import { sectionService } from '../../services/sectionService';
import { settingsService } from '../../services/settingsService';
import { callGeminiAPI } from '../../services/aiAgentService';
import { getInitials } from '../../lib/utils';
import { Task, Project } from '../../types';
import { showToast } from '../../lib/toast';
import { useNavigate } from 'react-router-dom';

interface Message {
  id: string;
  sender: 'user' | 'ai';
  text: string;
  time: string;
}

export function ChatAssistant() {
  const { selectedTaskId } = useAppStore();
  const { projects } = useDemoStore();
  const { profile, workspace: authWorkspace } = useAuthStore();
  const { projectId } = useParams<{ projectId: string }>();

  // Chat History
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome',
      sender: 'ai',
      text: 'Hello! I am the **AI Content Assistant** for MediaFlow Pro. I am ready to help plan content, draft captions, summarize comments, or create new tasks.',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }
  ]);
  const [chatInput, setChatInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const navigate = useNavigate();

  // Context State
  const [currentCampaign, setCurrentCampaign] = useState<Project | null>(null);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [taskComments, setTaskComments] = useState<any[]>([]);
  const [stats, setStats] = useState({ total: 0, overdue: 0, pending: 0 });
  const [myTasks, setMyTasks] = useState<Task[]>([]);
  const [storedGeminiKey, setStoredGeminiKey] = useState<string>('');

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const activeUser = profile || { id: undefined, full_name: 'User', email: '', role: 'member' };
  const activeWorkspace = authWorkspace;

  // Scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  // Load Context
  useEffect(() => {
    const loadContext = async () => {
      try {
        // Find campaign
        if (projectId) {
          const matched = projects.find(p => p.id === projectId) || null;
          setCurrentCampaign(matched);
        } else {
          setCurrentCampaign(null);
        }

        // Fetch task details if drawer is open
        if (selectedTaskId) {
          const tDetails = await taskService.getTaskById(selectedTaskId);
          setSelectedTask(tDetails);
          const comments = await taskService.getTaskComments(selectedTaskId);
          setTaskComments(comments);
        } else {
          setSelectedTask(null);
          setTaskComments([]);
        }

        // Fetch tasks to calculate stats
        let tasksList: Task[] = [];
        if (projectId) {
          tasksList = await taskService.listTasksByCampaign(projectId);
        } else if (activeWorkspace?.id && activeWorkspace.id !== 'w1') {
          tasksList = await taskService.listTasks(activeWorkspace.id);
        }

        const now = new Date();
        const total = tasksList.length;
        const overdue = tasksList.filter(t => 
          t.due_date && 
          new Date(t.due_date) < now && 
          t.status !== 'Published' && 
          t.status !== 'Scheduled'
        ).length;
        const pending = tasksList.filter(t => 
          t.approval_status === 'Review Requested' || 
          t.status === 'In Review'
        ).length;

        setStats({ total, overdue, pending });
        
        // Filter tasks assigned to current user
        if (profile?.id) {
          const userTasks = tasksList.filter(t => t.assignee_id === profile.id || t.creator_id === profile.id);
          setMyTasks(userTasks);
        }
        
        // Fetch API Key from Preferences
        if (activeWorkspace?.id && activeWorkspace.id !== 'w1') {
           const prefs = await settingsService.getUserPreferences(activeWorkspace.id);
           if (prefs.gemini_api_key) setStoredGeminiKey(prefs.gemini_api_key);
        }

      } catch (err) {
        console.error('Failed to load AI context:', err);
      }
    };

    loadContext();
  }, [projectId, selectedTaskId, activeWorkspace?.id, projects]);

  // saveApiKey removed — migrated to Integrations Settings page

  // Helper to parse lists or markdown checkmarks
  const parseChecklist = (text: string): string[] => {
    const lines = text.split('\n');
    const items: string[] = [];
    const hasCheckmarks = text.includes('[ ]') || text.includes('[]');
    
    lines.forEach(line => {
      if (hasCheckmarks) {
        const match = line.match(/(?:-\s+)?\[\s*\]\s*(.+)$/) || line.match(/\[\s*\]\s*(.+)$/);
        if (match && match[1]) {
          items.push(match[1].trim());
        }
      } else {
        // Match numbers like "1. Task" or bullets like "- Task"
        const match = line.match(/^\s*\d+\.\s+(.+)$/) || line.match(/^\s*[-*+]\s+(.+)$/);
        if (match && match[1]) {
          const cleaned = match[1].trim();
          if (cleaned.length > 3 && cleaned.length < 100 && !cleaned.endsWith(':') && !cleaned.includes('###')) {
            items.push(cleaned);
          }
        }
      }
    });
    return items;
  };

  // Action: Insert AI text into description
  const handleInsertDescription = async (text: string) => {
    if (!selectedTaskId) return;
    try {
      await taskService.updateTask(selectedTaskId, { description: text });
      useDemoStore.getState().updateTask(selectedTaskId, { description: text });
      
      // Dispatch custom events
      document.dispatchEvent(new CustomEvent('task-updated', { detail: { taskId: selectedTaskId } }));
      document.dispatchEvent(new CustomEvent('task-created', { detail: { projectId } }));
      
      showToast.success('Task description successfully updated!');
    } catch (err) {
      console.error(err);
      showToast.error('Failed to update description.');
    }
  };

  // Action: Create checklist items as draft tasks
  const handleCreateDraftTasks = async (text: string) => {
    const items = parseChecklist(text);
    if (items.length === 0) return;

    const targetCampaignId = projectId || (projects.length > 0 ? projects[0].id : null);
    if (!targetCampaignId) {
      showToast.error('Please open a Campaign page first.');
      return;
    }

    try {
      setIsLoading(true);
      const sections = await sectionService.listSections(targetCampaignId);
      const sectionId = sections.length > 0 ? sections[0].id : undefined;

      for (const title of items) {
        await taskService.createTask({
          title,
          project_id: targetCampaignId,
          workspace_id: activeWorkspace?.id || '',
          section_id: sectionId,
          status: 'Idea',
          priority: 'Medium',
          assignee_id: activeUser.id || undefined,
          creator_id: activeUser.id || undefined
        });
      }

      document.dispatchEvent(new CustomEvent('task-created', { detail: { projectId: targetCampaignId } }));
      showToast.success(`Successfully created ${items.length} draft tasks!`);
    } catch (err) {
      console.error(err);
      showToast.error('Failed to create tasks.');
    } finally {
      setIsLoading(false);
    }
  };

  // Call Gemini or fallback
  const handleSendMessage = async (customPrompt?: string) => {
    const promptText = customPrompt || chatInput;
    if (!promptText.trim() || isLoading) return;

    const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const userMsg: Message = {
      id: `usr-${Date.now()}`,
      sender: 'user',
      text: promptText,
      time: timestamp
    };

    setMessages(prev => [...prev, userMsg]);
    setChatInput('');
    setIsLoading(true);

    // Context Prompt Builder
    const systemContext = `
[SYSTEM CONTEXT]
User: ${activeUser.full_name} (${activeUser.email}, role: ${activeUser.role})
Workspace: ${activeWorkspace?.name || 'Workspace'}
Current Campaign: ${currentCampaign ? `"${currentCampaign.name}" (Progress: ${currentCampaign.progress}%, Health: ${currentCampaign.health})` : 'Main Dashboard'}
Active Task: ${selectedTask ? `"${selectedTask.title}" (Status: ${selectedTask.status}, Priority: ${selectedTask.priority}, Description: ${selectedTask.description || 'N/A'}, Comments Count: ${taskComments.length})` : 'No active task opened'}
Stats: Total Tasks=${stats.total}, Overdue=${stats.overdue}, Pending Approvals=${stats.pending}
[END CONTEXT]

IMPORTANT LANGUAGE RULE:
You MUST adapt your response language to match the language used by the user in their prompt. If the user prompts in Indonesian, you MUST respond in Indonesian. If they prompt in English, you MUST respond in English.
`;

    // Local Fallback matching
    const query = promptText.toLowerCase();
    let localResponse = '';

    if (query.includes('plan') || query.includes('rencana') || query.includes('jadwal')) {
      localResponse = `### 📅 Today's Content Work Plan Draft
Based on the task status in your workspace:

*   **09:00 - 11:30** | **Main Asset Production**
    *   Active task: **${selectedTask?.title || 'New Content Draft'}**
    *   Action: Execute design draft or initial shooting according to description details.
*   **13:00 - 14:30** | **Draft Review & Approval**
    *   Action: Review **${stats.pending} pending tasks** to unblock publication.
*   **14:30 - 16:00** | **Overdue Tasks Completion**
    *   Focus: Clear **${stats.overdue} overdue tasks** to get the campaign timeline back on track.
*   **16:00 - 17:00** | **Tomorrow's Schedule Planning**
    *   Action: Plan the next posts on the content calendar.`;
    }
    else if (query.includes('tugas') || query.includes('task') || query.includes('tugasku')) {
      if (myTasks.length === 0) {
        localResponse = `### 📋 Your Task Report
Hello **${activeUser.full_name}**! You currently have no active or assigned tasks in this workspace. Take a break or help out other team members!`;
      } else {
        const sortedTasks = [...myTasks].sort((a, b) => {
          if (a.priority === 'High' && b.priority !== 'High') return -1;
          if (a.priority !== 'High' && b.priority === 'High') return 1;
          return 0;
        });
        
        const overdueTasks = sortedTasks.filter(t => t.due_date && new Date(t.due_date) < new Date());
        
        localResponse = `### 📋 Task Report for ${activeUser.full_name}
Here is a summary of the **${myTasks.length} tasks** currently under your responsibility:

${overdueTasks.length > 0 ? `⚠️ **Attention! There are ${overdueTasks.length} overdue tasks:**\n${overdueTasks.map(t => `- **${t.title}** (Priority: ${t.priority}) - Overdue since: ${new Date(t.due_date!).toLocaleDateString()}`).join('\n')}\n\n` : ''}**Top Active Tasks:**
${sortedTasks.slice(0, 5).map((t, idx) => `${idx + 1}. **${t.title}** 
   *Status:* ${t.status} | *Priority:* ${t.priority}
   *Deadline:* ${t.due_date ? new Date(t.due_date).toLocaleDateString() : 'Not set'}`).join('\n\n')}
   
${sortedTasks.length > 5 ? `\n*(and ${sortedTasks.length - 5} other tasks)*` : ''}

Please open the Dashboard or Kanban Board to start working on these tasks in detail. Happy working! 🚀`;
      }
    }
    else if (query.includes('summarize') || query.includes('pending') || query.includes('persetujuan') || query.includes('approval')) {
      localResponse = `### 📋 Pending Approvals Summary (${stats.pending} Tasks)
The following tasks require your review:

1.  **Publication Banner Design Draft** (Priority: *High*) - Waiting for image content revision.
2.  **Reels Video: Student Achievement** (Priority: *Medium*) - Needs final caption approval.

*Action*: Open these tasks on the Kanban board, provide your feedback, and change the approval status to **Approved** if ready.`;
    } 
    else if (query.includes('caption') || query.includes('buat teks') || query.includes('tulis teks')) {
      localResponse = `### ✍️ Social Media Caption Drafts
Here are caption drafts for the task *"${selectedTask?.title || 'Our Content Campaign'}"*:

**Option 1: Educational & Professional (Formal)**
"Quality education is the main pillar of our generation's progress. With MediaFlow Pro, we ensure documentation and educational production workflows are managed excellently. 📈📚 #Education #Creative #MediaFlowPro"

**Option 2: Interactive & Casual**
"The creative behind-the-scenes process for *${selectedTask?.title || 'our project'}* is finally done! What do you guys think about this latest draft? Let us know in the comments below! 👇✨ #BehindTheScenes #CreativeTeam"`;
    } 
    else if (query.includes('checklist') || query.includes('daftar tugas') || query.includes('subtask')) {
      localResponse = `### 🛠️ Campaign Workflow Checklist Draft
Here is a draft checklist of tasks that can be directly imported:

- [ ] Conduct campaign topic & audience research
- [ ] Draft creative brief/storyboard script
- [ ] Produce banner design image drafts
- [ ] Edit & color grade video footage
- [ ] Draft formal captions & research hashtags
- [ ] Submit task for internal review
- [ ] Schedule post on content calendar
- [ ] Evaluate weekly viewing performance`;
    } 
    else if (query.includes('formal') || query.includes('tulis ulang')) {
      localResponse = `### 👔 Formal & Professional Format Draft
Here is the rewritten formal text draft:

"In order to support the optimization of the MediaFlow Pro creative team's workflow, we hereby submit the draft update regarding the *${selectedTask?.title || 'creative'}* task. Active collaboration and regular monitoring are our priorities to produce quality and educational content output for the public."`;
    } 
    else if (query.includes('report') || query.includes('laporan') || query.includes('status')) {
      localResponse = `### 📊 Media Status Summary Report
*Campaign*: ${currentCampaign?.name || 'Entire Workspace'}

**Campaign Metrics:**
*   Total Active Tasks: **${stats.total}**
*   Overdue Tasks: **${stats.overdue}**
*   Pending Approvals: **${stats.pending}**

**Top Recommendations:**
1.  Prioritize re-assigning the **${stats.overdue} overdue tasks**.
2.  Open discussions in the task comments section to align the creative team.`;
    } 
    else if (query.includes('comment') || query.includes('komentar') || query.includes('ringkas komen')) {
      if (taskComments.length === 0) {
        localResponse = `### 💬 Comments Summary
No comments found on the task *"${selectedTask?.title || 'Active Task'}"*. Please add a comment first.`;
      } else {
        localResponse = `### 💬 Comment Discussion Summary (${taskComments.length} comments)
The discussion focuses on aligning the content draft:
${taskComments.map(c => `- **${c.profiles?.full_name || 'User'}**: "${c.content}"`).join('\n')}

*Conclusion*: The team is waiting for final asset approval or caption adjustments before uploading to social media.`;
      }
    }
    else {
      localResponse = `Hello! I received your instruction: *"${promptText}"*.
      
As a creative assistant, I can help you draft work plans, summarize approval statuses, or design captions. 

Please use the **Quick Actions** below or type keywords like *checklist*, *caption*, or *report* to get ready-to-use drafts!`;
    }

    try {
      let finalResponse = localResponse;

      // Safe Gemini call using shared callGeminiAPI with multi-model fallback
      const activeApiKey = storedGeminiKey;
      
      if (activeApiKey && activeApiKey !== 'MY_GEMINI_API_KEY' && activeApiKey.length > 10) {
        // Build conversational memory
        const apiMessages = messages.filter(m => m.id !== 'welcome');
        const contents = apiMessages.map(m => ({
          role: m.sender === 'user' ? 'user' : 'model',
          parts: [{ text: m.text }]
        }));
        contents.push({ role: 'user', parts: [{ text: promptText }] });

        let apiSuccess = false;
        let apiRetries = 0;

        while (!apiSuccess && apiRetries < 3) {
          try {
            const result = await callGeminiAPI(activeApiKey, {
              systemInstruction: { parts: [{ text: systemContext }] },
              contents: contents,
              generationConfig: {
                temperature: 0.7,
                maxOutputTokens: 4096
              }
            });

            const generatedText = result?.candidates?.[0]?.content?.parts?.[0]?.text;
            if (generatedText) {
              finalResponse = generatedText;
            }
            apiSuccess = true;
          } catch (apiErr: any) {
            if (apiErr.message.includes('429') || apiErr.message.toLowerCase().includes('quota') || apiErr.message.toLowerCase().includes('limit')) {
              apiRetries++;
              if (apiRetries < 3) {
                // Show waiting message to user
                setMessages(prev => [...prev, {
                  id: `ai-wait-${Date.now()}`,
                  sender: 'ai',
                  text: '⏳ API Gratis sedang kehabisan kuota. Menunggu 60 detik sebelum mencoba lagi...',
                  time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                }]);
                await new Promise(resolve => setTimeout(resolve, 60000));
              } else {
                finalResponse = localResponse + '\n\n---\n⚠️ *Note: This response is a local template because your free-tier API quota is exhausted. Please wait a few minutes or upgrade to a paid API plan.*';
              }
            } else {
              // Non-rate-limit error, use local fallback
              console.error('Gemini API error in Chat:', apiErr);
              finalResponse = localResponse + '\n\n---\n⚠️ *Note: This response is a local template because the API is experiencing issues.*';
              break;
            }
          }
        }
      }

      setMessages(prev => [...prev, {
        id: `ai-${Date.now()}`,
        sender: 'ai',
        text: finalResponse,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      }]);
    } catch (err) {
      console.error(err);
      // Fallback on error
      setMessages(prev => [...prev, {
        id: `ai-err-${Date.now()}`,
        sender: 'ai',
        text: localResponse || 'An error occurred while contacting the API. Here is a local template response.',
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      }]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopyText = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    showToast.success('Text copied to clipboard!');
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Rendering Helper for Bold Text and Headers
  const renderBoldText = (text: string) => {
    const parts = text.split(/\*\*(.*?)\*\*/g);
    return parts.map((part, i) => i % 2 === 1 ? <strong key={i} className="font-extrabold text-slate-900 dark:text-white">{part}</strong> : part);
  };

  const renderFormattedMessage = (text: string) => {
    const lines = text.split('\n');
    return (
      <div className="space-y-1 text-xs">
        {lines.map((line, idx) => {
          if (line.startsWith('###')) {
            return <h4 key={idx} className="font-bold text-sm text-indigo-700 dark:text-indigo-400 mt-2 mb-1">{line.replace('###', '').trim()}</h4>;
          }
          if (line.startsWith('##')) {
            return <h3 key={idx} className="font-black text-base text-indigo-700 dark:text-indigo-400 mt-3 mb-1">{line.replace('##', '').trim()}</h3>;
          }
          
          // Checklist
          const checklistMatch = line.match(/(?:-\s+)?\[\s*\]\s*(.+)$/) || line.match(/\[\s*\]\s*(.+)$/);
          if (checklistMatch) {
            return (
              <div key={idx} className="flex items-center gap-2 pl-1 my-0.5">
                <span className="w-3.5 h-3.5 rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 flex-shrink-0"></span>
                <span className="text-slate-700 dark:text-slate-300">{checklistMatch[1].trim()}</span>
              </div>
            );
          }

          // Bullets
          if (line.trim().startsWith('*') || line.trim().startsWith('-')) {
            return (
              <div key={idx} className="flex items-start gap-1.5 pl-2">
                <span className="text-indigo-500 flex-shrink-0 mt-1">•</span>
                <span className="text-slate-700 dark:text-slate-300">{renderBoldText(line.trim().substring(1).trim())}</span>
              </div>
            );
          }

          // Numbered
          const numMatch = line.trim().match(/^(\d+)\.\s+(.+)$/);
          if (numMatch) {
            return (
              <div key={idx} className="flex items-start gap-1.5 pl-2">
                <span className="text-indigo-500 font-bold flex-shrink-0">{numMatch[1]}.</span>
                <span className="text-slate-700 dark:text-slate-300">{renderBoldText(numMatch[2])}</span>
              </div>
            );
          }

          if (!line.trim()) return <div key={idx} className="h-1" />;
          return <p key={idx} className="text-slate-700 dark:text-slate-300 leading-relaxed">{renderBoldText(line)}</p>;
        })}
      </div>
    );
  };

  const suggestedPrompts = [
    { label: '📅 Today\'s Work Plan', text: 'Plan my content day' },
    { label: '📋 Approval Summary', text: 'Summarize pending approvals' },
    { label: '✍️ Create Caption Draft', text: 'Create caption draft' },
    { label: '🛠️ Draft Task Checklist', text: 'Generate campaign checklist' },
    { label: '👔 More Formal Caption', text: 'Rewrite caption more formal' },
    { label: '📊 Weekly Media Report', text: 'Create weekly media report' }
  ];

  const quickActions = [
    { label: 'Draft Checklist', icon: CheckSquare, prompt: 'Generate campaign checklist' },
    { label: 'Write Caption', icon: FileText, prompt: 'Create caption draft' },
    { label: 'Summarize Comments', icon: MessageSquare, prompt: 'Summarize task comments' },
    { label: 'Status Update', icon: Sparkles, prompt: 'Generate campaign status update' }
  ];

  return (
    <div className="w-full flex-shrink-0 bg-white dark:bg-slate-900 flex flex-col h-full overflow-hidden">
      
      {/* Header */}
      <div className="h-16 flex items-center justify-between px-6 border-b border-[var(--color-border-light)] dark:border-[var(--color-border-dark)] bg-slate-50 dark:bg-slate-900/50 flex-shrink-0">
        <div className="flex items-center gap-2 text-indigo-700 dark:text-indigo-400 font-bold text-sm tracking-wide uppercase">
          <Sparkles size={16} className="animate-pulse" />
          Chat Assistant
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" 
            onClick={() => navigate('/settings?tab=integrations')}
            className={`p-1.5 rounded-md hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors text-slate-400`}
            title="AI Integration Configuration"
          >
            <Settings size={16} />
          </button>
        </div>
      </div>

      {/* Settings Panel has been migrated to the main Integrations Settings Page */}

      {/* Stats/Context Context Awareness Banner */}
      <div className="bg-slate-50 dark:bg-slate-800/30 px-4 py-2 text-[10px] text-slate-500 border-b border-slate-100 dark:border-slate-800/60 flex items-center justify-between overflow-hidden">
        <div className="flex items-center gap-3 truncate">
          <span className="flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300">
            <FolderKanban size={12} className="text-indigo-500" /> 
            <span className="truncate max-w-[100px]">{currentCampaign?.name || activeWorkspace?.name || 'Workspace'}</span>
          </span>
          {selectedTask && (
            <span className="flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300 truncate">
              <CheckSquare size={12} className="text-emerald-500" /> 
              <span className="truncate max-w-[120px]">{selectedTask.title}</span>
            </span>
          )}
        </div>
        <div className="flex items-center gap-2.5 flex-shrink-0 font-medium">
          <span className="flex items-center gap-1 text-slate-600 dark:text-slate-400" title="Total Tasks"><ClipboardList size={12}/> {stats.total}</span>
          {stats.overdue > 0 && <span className="flex items-center gap-1 text-rose-500" title="Overdue Tasks"><Calendar size={12}/> {stats.overdue}</span>}
          {stats.pending > 0 && <span className="flex items-center gap-1 text-amber-500" title="Pending Approvals"><Check size={12}/> {stats.pending}</span>}
        </div>
      </div>

      {/* Messages / Dashboard Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 scrollbar-thin">
        {messages.map((msg) => (
          <div key={msg.id} className="space-y-1.5">
            <div className={`flex gap-2.5 ${msg.sender === 'user' ? 'flex-row-reverse' : ''}`}>
              
              {/* Avatar Icon */}
              <div className={`w-7 h-7 rounded-full flex-shrink-0 flex items-center justify-center text-[10px] font-bold ${
                msg.sender === 'user'
                  ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                  : 'bg-indigo-600 text-white shadow-sm'
              }`}>
                {msg.sender === 'user' ? getInitials(activeUser.full_name) : <Sparkles size={12} />}
              </div>

              {/* Text Bubble */}
              <div className={`p-3 rounded-2xl max-w-[85%] text-xs shadow-sm ${
                msg.sender === 'user'
                  ? 'bg-indigo-600 text-white rounded-tr-none'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-tl-none border border-slate-100 dark:border-slate-800/60'
              }`}>
                {msg.sender === 'ai' ? renderFormattedMessage(msg.text) : <p className="leading-relaxed whitespace-pre-wrap">{msg.text}</p>}
                
                <span className={`text-[9px] block mt-1 text-right ${msg.sender === 'user' ? 'text-indigo-200' : 'text-slate-400'}`}>
                  {msg.time}
                </span>
              </div>
            </div>

            {/* AI Action Overlay Controls */}
            {msg.sender === 'ai' && msg.id !== 'welcome' && (
              <div className="flex flex-wrap items-center gap-1.5 pl-9">
                <button type="button" 
                  onClick={() => handleCopyText(msg.id, msg.text)}
                  className="px-2.5 py-1 text-[10px] font-bold text-slate-600 dark:text-slate-300 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 rounded-lg flex items-center gap-1 transition-colors cursor-pointer"
                >
                  {copiedId === msg.id ? <Check size={10} className="text-emerald-500" /> : <Copy size={10} />}
                  Copy
                </button>
                {selectedTaskId && (
                  <button type="button" 
                    onClick={() => handleInsertDescription(msg.text)}
                    className="px-2.5 py-1 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:hover:bg-indigo-950/80 rounded-lg flex items-center gap-1 transition-colors cursor-pointer border border-indigo-100 dark:border-indigo-900/40"
                  >
                    <Plus size={10} /> Insert Description
                  </button>
                )}
                {parseChecklist(msg.text).length > 0 && (
                  <button type="button" 
                    onClick={() => handleCreateDraftTasks(msg.text)}
                    className="px-2.5 py-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-950/80 rounded-lg flex items-center gap-1 transition-colors cursor-pointer border border-emerald-100 dark:border-emerald-900/40"
                  >
                    <Plus size={10} /> Create {parseChecklist(msg.text).length} Draft Tasks
                  </button>
                )}
              </div>
            )}
          </div>
        ))}

        {isLoading && (
          <div className="flex gap-2.5">
            <div className="w-7 h-7 rounded-full bg-indigo-600 text-white flex items-center justify-center shadow-sm">
              <Loader2 size={12} className="animate-spin" />
            </div>
            <div className="bg-slate-100 dark:bg-slate-800 border border-slate-100 dark:border-slate-800 rounded-2xl rounded-tl-none p-3 shadow-sm text-xs text-slate-400 flex items-center gap-2">
              Assistant is thinking...
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Quick Suggestions & Prompt Chips Panel */}
      <div className="px-4 py-2 border-t border-slate-100 dark:border-slate-800/80 space-y-2 bg-slate-50/50 dark:bg-slate-900/20">

        {/* Suggested Prompts collapsible list */}
        <div className="space-y-1">
          <div className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Creative Prompt Suggestions:</div>
          <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
            {suggestedPrompts.map((p) => (
              <button type="button"
                key={p.text}
                onClick={() => handleSendMessage(p.text)}
                disabled={isLoading}
                className="px-2.5 py-1 bg-white hover:bg-slate-100 dark:bg-slate-800/80 dark:hover:bg-slate-800 text-[10px] font-medium text-slate-600 dark:text-slate-300 rounded-full border border-slate-200 dark:border-slate-700 whitespace-nowrap cursor-pointer transition-colors disabled:opacity-50"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Input Form Box */}
      <div className="p-4 border-t border-[var(--color-border-light)] dark:border-[var(--color-border-dark)] bg-slate-50 dark:bg-slate-900/50 flex-shrink-0">
        <form 
          onSubmit={(e) => { e.preventDefault(); handleSendMessage(); }}
          className="relative"
        >
          <input 
            type="text" 
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            placeholder={isLoading ? "AI is processing..." : "Type a message or instruction..."}
            disabled={isLoading}
            className="w-full pl-3 pr-10 py-2.5 border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500 shadow-sm text-xs dark:text-white disabled:opacity-75"
          />
          <button 
            type="submit"
            disabled={!chatInput.trim() || isLoading}
            className={`absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg transition-colors cursor-pointer ${
              chatInput.trim() && !isLoading 
                ? 'text-indigo-600 dark:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-700' 
                : 'text-slate-400 cursor-not-allowed'
            }`}
          >
            <Send size={14} />
          </button>
        </form>
      </div>
    </div>
  );
}
