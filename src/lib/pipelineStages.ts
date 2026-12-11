export type PipelineStage = 'Draft' | 'In Design' | 'In Review' | 'Published';

export function getTaskPipelineStage(task: {
  status?: string | null;
  approval_status?: string | null;
}): PipelineStage {
  const s = (task.status || '').toLowerCase();
  if (s === 'published' || s === 'scheduled') return 'Published';
  if (
    s === 'in review' ||
    task.approval_status === 'Review Requested' ||
    task.approval_status === 'Needs Revision'
  ) {
    return 'In Review';
  }
  if (s === 'in progress' || s === 'in design' || s === 'editing') return 'In Design';
  return 'Draft';
}

export function campaignStatusMatchesStage(
  status: string | null | undefined,
  stage: string
): boolean {
  const st = (status || 'Planning').toLowerCase();
  if (stage === 'Draft') return st.includes('plan') || st.includes('draft');
  if (stage === 'In Design') return st.includes('progress') || st.includes('design');
  if (stage === 'In Review')
    return st.includes('review') || st.includes('approv') || st.includes('sched');
  if (stage === 'Published')
    return st.includes('publish') || st.includes('done') || st.includes('complete');
  return true;
}
