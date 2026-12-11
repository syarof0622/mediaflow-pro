import { describe, expect, it } from 'vitest';
import { campaignStatusMatchesStage, getTaskPipelineStage } from '../lib/pipelineStages';

describe('pipelineStages', () => {
  it('classifies task statuses into the four sidebar pipeline stages consistently', () => {
    expect(getTaskPipelineStage({ status: 'Published' })).toBe('Published');
    expect(getTaskPipelineStage({ status: 'Scheduled' })).toBe('Published');
    expect(getTaskPipelineStage({ status: 'In Review' })).toBe('In Review');
    expect(getTaskPipelineStage({ status: 'Draft', approval_status: 'Review Requested' })).toBe('In Review');
    expect(getTaskPipelineStage({ status: 'In Progress', approval_status: 'Needs Revision' })).toBe('In Review');
    expect(getTaskPipelineStage({ status: 'In Progress' })).toBe('In Design');
    expect(getTaskPipelineStage({ status: 'In Design' })).toBe('In Design');
    expect(getTaskPipelineStage({ status: 'Editing' })).toBe('In Design');
    expect(getTaskPipelineStage({ status: 'Draft' })).toBe('Draft');
    expect(getTaskPipelineStage({ status: '' })).toBe('Draft');
  });

  it('matches campaign statuses to stage filters accurately', () => {
    expect(campaignStatusMatchesStage('Planning', 'Draft')).toBe(true);
    expect(campaignStatusMatchesStage('In Progress', 'In Design')).toBe(true);
    expect(campaignStatusMatchesStage('In Review', 'In Review')).toBe(true);
    expect(campaignStatusMatchesStage('Published', 'Published')).toBe(true);
    expect(campaignStatusMatchesStage('Planning', 'Published')).toBe(false);
  });
});
