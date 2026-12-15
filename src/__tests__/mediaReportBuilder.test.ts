import { describe, expect, it } from 'vitest';
import {
  buildComprehensiveMediaReport,
  buildDirectoryMap,
  filterTasksByReportOptions,
} from '../lib/mediaReportBuilder';
import ExcelJS from 'exceljs';
import { generateMediaReportExcelBlob } from '../services/reportExcelGenerator';
import { generateMediaReportPdfBlob } from '../services/reportPdfGenerator';
import type { Project, Task } from '../types';
import type { SocialMonitoringOverview } from '../types/socialMonitoring';

describe('mediaReportBuilder', () => {
  const sampleCampaigns: Project[] = [
    {
      id: 'c1',
      workspace_id: 'w1',
      name: 'Ramadan Campaign',
      status: 'In Progress',
      progress: 75,
      health: 'On track',
    } as Project,
  ];

  const sampleTasks: Task[] = [
    {
      id: 't1',
      workspace_id: 'w1',
      project_id: 'c1',
      title: 'IG Reels Teaser',
      channel: 'Instagram',
      status: 'Published',
      approval_status: 'Approved',
      priority: 'High',
      assignee_id: 'u-syarof',
      creator_id: 'u-syarof',
      due_date: '2026-12-10T10:00:00.000Z',
    } as Task,
    {
      id: 't2',
      workspace_id: 'w1',
      project_id: 'c1',
      title: 'YouTube Recap',
      channel: 'YouTube',
      status: 'In Review',
      approval_status: 'Review Requested',
      priority: 'Medium',
      assignee_id: 'u-husain',
      creator_id: 'u-syarof',
      due_date: '2026-11-15T10:00:00.000Z',
    } as Task,
  ];

  const sampleSocial: SocialMonitoringOverview = {
    db_ready: true,
    can_edit: true,
    connections: [
      {
        platform: 'instagram',
        display_name: '@mediaflow.id',
        handle: '@mediaflow.id',
        status: 'connected',
        followers_count: 42000,
        config: {},
      },
      {
        platform: 'youtube',
        display_name: 'MediaFlow YT',
        handle: '@mediaflow',
        status: 'connected',
        followers_count: 133000,
        config: {},
      },
    ],
    metrics: [
      {
        id: 'm1',
        platform: 'instagram',
        campaign_id: 'c1',
        task_id: 't1',
        title: 'IG Reels Teaser',
        format: 'Reels',
        published_at: '2026-12-10T12:00:00.000Z',
        views: 15000,
        reach: 12000,
        likes: 900,
        comments: 120,
        shares: 80,
        saves: 100,
        clicks: 45,
        engagement_rate: 10,
        source: 'api',
      },
      {
        id: 'm2',
        platform: 'youtube',
        campaign_id: 'c1',
        task_id: 't2',
        title: 'YouTube Recap',
        format: 'Video',
        published_at: '2026-11-15T12:00:00.000Z',
        views: 8000,
        reach: 8000,
        likes: 300,
        comments: 20,
        shares: 10,
        saves: 0,
        clicks: 15,
        engagement_rate: 4.13,
        source: 'api',
      },
    ],
    mentions: [
      {
        id: 'cm1',
        platform: 'instagram',
        author_handle: '@user1',
        comment_text: 'Keren banget kontennya!',
        sentiment: 'positive',
        commented_at: '2026-12-11T09:00:00.000Z',
      },
    ],
    logs: [],
  };

  const people = buildDirectoryMap([
    { id: 'u-syarof', full_name: 'Syarofuddin', email: 'syarof@media.id' },
    { id: 'u-husain', full_name: 'Husain', email: 'husain@media.id' },
  ]);

  it('filters tasks cleanly by monthly period and userIds', () => {
    const decOnly = filterTasksByReportOptions(sampleTasks, {
      periodMode: 'monthly',
      month: '2026-12',
      userIds: [],
      campaignId: 'all',
      channel: 'all',
      status: 'all',
    });
    expect(decOnly.map((t) => t.id)).toEqual(['t1']);

    const husainAssigned = filterTasksByReportOptions(sampleTasks, {
      periodMode: 'all',
      userIds: ['u-husain'],
      userMatchMode: 'assignee',
      campaignId: 'all',
      channel: 'all',
      status: 'all',
    });
    expect(husainAssigned.map((t) => t.id)).toEqual(['t2']);
  });

  it('aggregates engagement KPIs, platform breakdown, and team performance accurately', () => {
    const pkg = buildComprehensiveMediaReport({
      workspaceId: 'w1',
      workspaceName: 'Media Flow',
      generatedBy: { name: 'Syarofuddin', email: 'syarof@media.id' },
      tasks: sampleTasks,
      campaigns: sampleCampaigns,
      peopleDirectory: people,
      socialOverview: sampleSocial,
      options: {
        periodMode: 'monthly',
        month: '2026-12',
        userIds: ['u-syarof'],
        userMatchMode: 'assignee',
        campaignId: 'all',
        channel: 'all',
        status: 'all',
      },
    });

    expect(pkg.workflowSummary.totalTasks).toBe(1);
    expect(pkg.workflowSummary.publishedTasks).toBe(1);
    expect(pkg.engagementSummary.totalReach).toBe(12000);
    expect(pkg.engagementSummary.totalInteractions).toBe(1200);
    expect(pkg.engagementSummary.weightedErPct).toBe(10);
    expect(pkg.socialPosts).toHaveLength(1);
    expect(pkg.teamWorkload[0].personName).toBe('Syarofuddin');
    expect(pkg.selectedUsersLabel).toBe('Syarofuddin');
    expect(pkg.mentions).toHaveLength(1);
  });

  it('generates a valid styled multi-sheet Excel (.xlsx) workbook with engagement data', async () => {
    const pkg = buildComprehensiveMediaReport({
      workspaceId: 'w1',
      workspaceName: 'Media Flow',
      generatedBy: { name: 'Syarofuddin', email: 'syarof@media.id' },
      tasks: sampleTasks,
      campaigns: sampleCampaigns,
      peopleDirectory: people,
      socialOverview: sampleSocial,
      options: {
        periodMode: 'all',
        userIds: [],
        campaignId: 'all',
        channel: 'all',
        status: 'all',
      },
    });

    const blob = await generateMediaReportExcelBlob(pkg);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(bytes[0]).toBe(0x50); // 'P'
    expect(bytes[1]).toBe(0x4b); // 'K'
    expect(bytes.length).toBeGreaterThan(2000);
  });

  describe('sentiment analysis & coverage in the report', () => {
    const rich: SocialMonitoringOverview = {
      ...sampleSocial,
      connections: [
        { ...sampleSocial.connections[0], config: { media_count: 250, comments_pending: 3, media_complete: true }, last_synced_at: '2026-12-12T01:00:00.000Z' },
      ],
      mentions: [
        { id: 'a', platform: 'instagram', author_handle: '@a', post_title: 'IG Reels Teaser', comment_text: 'Mantul banget kontennya, sukses selalu', sentiment: 'positive', commented_at: '2026-12-10T09:00:00.000Z' },
        { id: 'b', platform: 'instagram', author_handle: '@b', post_title: 'IG Reels Teaser', comment_text: 'Mengecewakan, kurang bagus', sentiment: 'positive', commented_at: '2026-12-11T09:00:00.000Z' },
        { id: 'c', platform: 'instagram', author_handle: '@c', post_title: 'IG Reels Teaser', comment_text: 'Harga berapa kak?', sentiment: 'question', commented_at: '2026-12-11T10:00:00.000Z' },
        { id: 'd', platform: 'instagram', author_handle: '@d', post_title: 'Carousel', comment_text: 'Keren, bagus infonya', sentiment: 'positive', commented_at: '2026-12-12T10:00:00.000Z' },
      ],
    };
    const build = () =>
      buildComprehensiveMediaReport({
        workspaceId: 'w1',
        workspaceName: 'Media Flow',
        generatedBy: { name: 'Syarofuddin', email: 'syarof@media.id' },
        tasks: sampleTasks,
        campaigns: sampleCampaigns,
        peopleDirectory: people,
        socialOverview: rich,
        options: { periodMode: 'all', userIds: [], campaignId: 'all', channel: 'all', status: 'all' },
      });

    it('carries the same sentiment summary as the panel, per-mention labels and sync coverage', () => {
      const pkg = build();
      expect(pkg.sentimentAnalysis.total).toBe(4);
      expect(pkg.sentimentAnalysis.counts.positive).toBe(2);
      expect(pkg.sentimentAnalysis.counts.negative).toBe(1);
      expect(pkg.sentimentAnalysis.counts.question).toBe(1);
      expect(pkg.sentimentAnalysis.byPost[0].title).toBe('IG Reels Teaser');
      expect(pkg.sentimentAnalysis.trend.length).toBeGreaterThan(0);
      expect(pkg.mentionAnalysis).toHaveLength(pkg.mentions.length);
      expect(pkg.mentionAnalysis.map((r) => r.label)).toEqual(['positive', 'negative', 'question', 'positive']);
      expect(pkg.syncCoverage).toEqual([
        expect.objectContaining({ platform: 'instagram', postsOnAccount: 250, commentsStored: 4, commentsPending: 3, complete: false }),
      ]);
    });

    it('writes a sentiment sheet and per-comment score/trigger columns to the Excel workbook', async () => {
      const blob = await generateMediaReportExcelBlob(build());
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(await blob.arrayBuffer());
      const names = wb.worksheets.map((w) => w.name);
      expect(names).toContain('Analisis Sentimen');
      expect(names).toContain('Audience Mentions');
      const mentions = wb.getWorksheet('Audience Mentions')!;
      expect(String(mentions.getRow(4).getCell(7).value)).toBe('Skor');
      expect(String(mentions.getRow(4).getCell(8).value)).toBe('Kata pemicu');
      expect(mentions.rowCount).toBe(4 + 4);
    });

    it('renders the PDF with the sentiment section', async () => {
      const blob = await generateMediaReportPdfBlob(build());
      expect(blob.size).toBeGreaterThan(5000);
    });
  });
});
