import React, { useRef, useState } from 'react';
import { X, UploadCloud, FileSpreadsheet, Download, Loader2, CheckCircle2 } from 'lucide-react';
import { CsvImportRow, SocialPlatform } from '../../types/socialMonitoring';
import { parseSocialAnalyticsCsv, socialMonitoringService } from '../../services/socialMonitoringService';
import { Project } from '../../types';
import { showToast } from '../../lib/toast';

interface SocialCsvImportModalProps {
  isOpen: boolean;
  workspaceId: string;
  campaigns: Project[];
  defaultPlatform?: SocialPlatform;
  onClose: () => void;
  onImported: () => Promise<void> | void;
}

const SAMPLE_CSV = `Title,URL,Format,Published,Views,Reach,Likes,Comments,Shares,Saves
Instagram Carousel: Enrollment Info,https://instagram.com/p/sample1,Carousel,2026-11-28,64200,64200,3938,142,210,812
TikTok: A Day in the Life of a Student,https://tiktok.com/@school/video/sample2,Short Video,2026-11-26,112800,112800,7100,150,640,310`;

export function SocialCsvImportModal({
  isOpen,
  workspaceId,
  campaigns,
  defaultPlatform = 'tiktok',
  onClose,
  onImported,
}: SocialCsvImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [platform, setPlatform] = useState<SocialPlatform>(defaultPlatform);
  const [campaignId, setCampaignId] = useState('');
  const [rows, setRows] = useState<CsvImportRow[]>([]);
  const [fileName, setFileName] = useState('');
  const [isImporting, setIsImporting] = useState(false);

  if (!isOpen) return null;

  const handleFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = parseSocialAnalyticsCsv(text);
      if (parsed.length === 0) {
        showToast.error('File CSV kosong atau header kolom tidak dikenali.');
        return;
      }
      setFileName(file.name);
      setRows(parsed);
    } catch {
      showToast.error('Gagal membaca file CSV.');
    }
  };

  const handleDownloadSample = () => {
    const blob = new Blob([SAMPLE_CSV], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mediaflow-social-metrics-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = async () => {
    if (rows.length === 0) return;
    setIsImporting(true);
    try {
      const res = await socialMonitoringService.importCsv({
        workspaceId,
        platform,
        campaignId: campaignId || undefined,
        rows,
      });
      showToast.success(`Berhasil mengimpor ${res.imported ?? rows.length} baris metrik ${platform}.`);
      setRows([]);
      setFileName('');
      await onImported();
      onClose();
    } catch (err: any) {
      showToast.error(err?.message || 'Gagal mengimpor data CSV');
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[110] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-xl max-h-[92dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#EAECEF] dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#F4F1FE] text-[#7C6AF2] flex items-center justify-center">
              <FileSpreadsheet size={17} />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#14151A] dark:text-white">Import CSV Analytics</h3>
              <p className="text-xs text-[#666D7C]">Dukungan export Meta Business Suite, TikTok Studio, atau template kustom</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#666D7C] hover:bg-[#F4F5F7] dark:hover:bg-slate-800 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#14151A] dark:text-slate-200 mb-1">
                Platform Sumber
              </label>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value as SocialPlatform)}
                className="w-full h-9 px-3 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-[#14151A] dark:text-white"
              >
                <option value="tiktok">TikTok Studio CSV</option>
                <option value="instagram">Instagram / Meta Business Suite</option>
                <option value="youtube">YouTube Studio CSV</option>
                <option value="facebook">Facebook Page Insights CSV</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#14151A] dark:text-slate-200 mb-1">
                Atribusi Campaign (Opsional)
              </label>
              <select
                value={campaignId}
                onChange={(e) => setCampaignId(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-[#14151A] dark:text-white"
              >
                <option value="">Otomatis cocokkan dari URL task</option>
                {campaigns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFile(f);
            }}
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full rounded-xl border-2 border-dashed border-[#D5D9E2] dark:border-slate-700 bg-[#F8F9FB] dark:bg-slate-800/40 hover:border-[#7C6AF2] p-6 flex flex-col items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <UploadCloud size={26} className="text-[#7C6AF2]" />
            <span className="text-xs font-semibold text-[#14151A] dark:text-white">
              {fileName ? `${fileName} (${rows.length} baris siap diimpor)` : 'Klik untuk pilih file .CSV dari komputer'}
            </span>
            <span className="text-[11px] text-[#949BA8]">
              Kolom otomatis dideteksi: Title/Caption, URL, Views, Reach, Likes, Comments, Shares, Saves
            </span>
          </button>

          {rows.length > 0 && (
            <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 overflow-hidden">
              <div className="bg-[#F4F5F7] dark:bg-slate-800 px-3 py-2 text-[11px] font-semibold text-[#666D7C] flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[#15803D]">
                  <CheckCircle2 size={13} /> Preview {Math.min(rows.length, 4)} dari {rows.length} baris
                </span>
              </div>
              <div className="divide-y divide-[#EAECEF] dark:divide-slate-800">
                {rows.slice(0, 4).map((r, i) => (
                  <div key={i} className="px-3 py-2 flex items-center justify-between gap-3 text-xs">
                    <span className="truncate font-medium text-[#14151A] dark:text-white">{r.title}</span>
                    <span className="shrink-0 text-[11px] text-[#666D7C] tabular-nums">
                      {r.reach.toLocaleString()} reach • {r.likes.toLocaleString()} likes
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-[#EAECEF] dark:border-slate-800 bg-[#F8F9FB] dark:bg-slate-900/70 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleDownloadSample}
            className="h-9 px-3 rounded-lg text-xs font-semibold text-[#7C6AF2] hover:bg-[#F4F1FE] flex items-center gap-1.5 cursor-pointer"
          >
            <Download size={13} /> Unduh Contoh CSV
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-[#14151A] dark:text-white cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleImport}
              disabled={rows.length === 0 || isImporting}
              className="h-9 px-4 rounded-lg bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isImporting && <Loader2 size={13} className="animate-spin" />}
              Import {rows.length > 0 ? `${rows.length} Baris` : ''}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
