export interface AiBuilderFile {
  name: string;
  mimeType: string;
  data?: string;
  text?: string;
  summary?: string;
}

export interface AiBuilderJob {
  id: string;
  workspaceId: string;
  userId: string;
  prompt: string;
  detailLevel: 'short' | 'detailed';
  model: string;
  runId?: string | null;
  serverJobId?: string | null;
  plan?: any;
  nextBatch: number;
  status: 'running' | 'done' | 'failed';
  tabId: string;
  heartbeat: number;
  startedAt: number;
  logs: { time: number; message: string }[];
  files?: AiBuilderFile[];
  filesDropped?: boolean;
  error?: string;
  resultRun?: any;
}

const TAB_ID_KEY = 'mfp:tab_id';
const jobKey = (workspaceId: string, userId: string) => `mfp:ai_job:${workspaceId}:${userId}`;

export function getTabId(): string {
  try {
    let id = sessionStorage.getItem(TAB_ID_KEY);
    if (!id) {
      id = crypto.randomUUID();
      sessionStorage.setItem(TAB_ID_KEY, id);
    }
    return id;
  } catch {
    return 'tab-unknown';
  }
}

export function loadJob(workspaceId: string, userId: string): AiBuilderJob | null {
  try {
    const raw = localStorage.getItem(jobKey(workspaceId, userId));
    return raw ? (JSON.parse(raw) as AiBuilderJob) : null;
  } catch {
    return null;
  }
}

export function saveJob(job: AiBuilderJob): void {
  const key = jobKey(job.workspaceId, job.userId);
  try {
    localStorage.setItem(key, JSON.stringify(job));
  } catch {
    // Quota exceeded (large attached files): keep progress, drop the heavy attachments.
    try {
      localStorage.setItem(key, JSON.stringify({ ...job, files: undefined, filesDropped: Boolean(job.files?.length) || job.filesDropped }));
    } catch {
      // nothing more we can do
    }
  }
}

export function clearJob(workspaceId: string, userId: string): void {
  try {
    localStorage.removeItem(jobKey(workspaceId, userId));
  } catch {
    // ignore
  }
}
