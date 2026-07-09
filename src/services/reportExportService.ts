import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { Task } from '../types';

export interface ReportExportFile {
  name: string;
  created_at: string;
  size: number;
}

export const reportExportService = {
  /**
   * Sanitizes a single CSV field.
   * - Wraps in double-quotes
   * - Escapes existing double-quotes by doubling them
   * - Prefixes formula-injection chars (=, +, -, @, TAB, CR) with a single quote
   */
  sanitizeCsvField(value: string | null | undefined): string {
    const str = String(value ?? '');
    // Prefix formula-triggering characters to prevent CSV injection in Excel/Google Sheets
    const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    // Wrap in quotes and escape any internal double-quotes
    return `"${safe.replace(/"/g, '""')}"`;
  },

  /**
   * Converts an array of tasks into a CSV string.
   */
  generateCSV(tasks: Task[]): string {
    if (!tasks || tasks.length === 0) return '';

    const headers = [
      'ID',
      'Title',
      'Project ID',
      'Campaign ID',
      'Channel',
      'Status',
      'Approval Status',
      'Priority',
      'Due Date',
      'Created At'
    ];

    const rows = tasks.map(t => [
      this.sanitizeCsvField(t.id),
      this.sanitizeCsvField(t.title),
      this.sanitizeCsvField(t.project_id),
      this.sanitizeCsvField((t as any).campaign_id),
      this.sanitizeCsvField(t.channel),
      this.sanitizeCsvField(t.status),
      this.sanitizeCsvField(t.approval_status),
      this.sanitizeCsvField(t.priority),
      this.sanitizeCsvField(t.due_date),
      this.sanitizeCsvField(t.created_at)
    ]);

    const csvContent = [
      headers.join(','),
      ...rows.map(r => r.join(','))
    ].join('\n');

    return csvContent;
  },

  /**
   * Uploads the CSV content to Supabase Storage in the media-assets bucket.
   */
  async uploadExport(workspaceId: string, csvContent: string): Promise<string> {
    const timestamp = new Date().getTime();
    const fileName = `report_export_${timestamp}.csv`;
    const blob = new Blob([csvContent], { type: 'text/csv' });
    const file = new File([blob], fileName, { type: 'text/csv' });

    const { storageService: storage } = await import('./storageService');
    
    if (storage.isCpanelStorageConfigured()) {
      return await storage.uploadToCpanel(file, `exports/${workspaceId}`);
    }

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Supabase is not configured');
    }

    // We store exports in the 'media-assets' bucket under workspaceId/exports/
    const filePath = `${workspaceId}/exports/${fileName}`;

    const { error: uploadError } = await supabase.storage
      .from('report-exports')
      .upload(filePath, file, {
        cacheControl: '3600',
        upsert: false,
        contentType: 'text/csv'
      });

    if (uploadError) {
      throw uploadError;
    }

    const { data, error: signedError } = await supabase.storage
      .from('report-exports')
      .createSignedUrl(filePath, 60 * 60); // 1 hour expiry

    if (signedError || !data) {
      throw new Error('Failed to generate secure download link');
    }

    return data.signedUrl;
  },

  /**
   * Generates a temporary secure download URL for an existing export file.
   */
  async getDownloadUrl(workspaceId: string, fileName: string): Promise<string> {
    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Supabase is not configured');
    }

    const filePath = `${workspaceId}/exports/${fileName}`;
    const { data, error } = await supabase.storage
      .from('report-exports')
      .createSignedUrl(filePath, 60 * 60);

    if (error || !data) {
      throw new Error('Failed to generate secure download link');
    }

    return data.signedUrl;
  },

  /**
   * Lists recently generated exports for the workspace.
   */
  async listRecentExports(workspaceId: string): Promise<ReportExportFile[]> {
    if (!isSupabaseConfigured || !supabase) {
      return [];
    }

    const folderPath = `${workspaceId}/exports`;
    
    const { data, error } = await supabase.storage
      .from('report-exports')
      .list(folderPath, {
        limit: 20,
        offset: 0,
        sortBy: { column: 'created_at', order: 'desc' },
      });

    if (error) {
      console.error('Error listing exports:', error);
      throw error;
    }

    if (!data) return [];

    // Filter out potential placeholder files like .emptyFolderPlaceholder
    const validFiles = data.filter(file => file.name.endsWith('.csv'));

    return validFiles.map(file => {
      return {
        name: file.name,
        created_at: file.created_at,
        size: file.metadata?.size || 0
      };
    });
  }
};
