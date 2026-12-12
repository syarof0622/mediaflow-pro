import React, { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import {
  AI_MODEL_CATALOG,
  AIModelOption,
  setSelectedAiModel,
} from '../../services/aiAgentService';
import { useSelectedAiModel } from '../../hooks/useSelectedAiModel';
import { settingsService } from '../../services/settingsService';
import { showToast } from '../../lib/toast';
import { MobileSheetLayer, isInsideMenuSheet } from '../ui/MobileSheetLayer';

export function AiProviderIcon({
  provider,
  size = 14,
  className = '',
}: {
  provider: 'gemini' | 'deepseek';
  size?: number;
  className?: string;
}) {
  const gradId = useId();

  if (provider === 'deepseek') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="#4D6BFE"
        role="img"
        aria-label="DeepSeek"
        className={`shrink-0 ${className}`}
      >
        <path d="M23.748 4.651c-.254-.124-.364.113-.512.233-.051.04-.094.09-.137.137-.372.397-.806.657-1.373.626-.829-.046-1.537.214-2.163.848-.133-.782-.575-1.248-1.247-1.548-.352-.155-.708-.311-.955-.65-.172-.24-.219-.509-.305-.774-.055-.16-.11-.323-.293-.35-.2-.031-.278.136-.356.276-.313.572-.434 1.202-.422 1.84.027 1.436.633 2.58 1.838 3.393.137.094.172.187.129.323-.082.28-.18.553-.266.833-.055.179-.137.218-.328.14a5.5 5.5 0 0 1-1.737-1.179c-.857-.828-1.631-1.743-2.597-2.46a12 12 0 0 0-.689-.47c-.985-.957.13-1.743.387-1.836.27-.098.094-.433-.778-.428-.872.003-1.67.295-2.687.685a3 3 0 0 1-.465.136 9.6 9.6 0 0 0-2.883-.101c-1.885.21-3.39 1.1-4.497 2.622C.082 8.776-.231 10.854.152 13.02c.403 2.284 1.568 4.175 3.36 5.653 1.857 1.533 3.997 2.284 6.438 2.14 1.482-.085 3.132-.284 4.994-1.86.47.234.962.328 1.78.398.629.058 1.235-.031 1.705-.129.735-.155.684-.836.418-.961-2.155-1.004-1.682-.595-2.112-.926 1.095-1.295 2.768-3.598 3.284-6.733.05-.346.115-.834.108-1.114-.004-.171.035-.238.23-.257a4.2 4.2 0 0 0 1.545-.475c1.397-.763 1.96-2.016 2.093-3.517.02-.23-.004-.467-.247-.588M11.58 18.168c-2.088-1.642-3.101-2.183-3.52-2.16-.39.024-.32.472-.234.763.09.288.207.487.371.74.114.167.192.416-.113.603-.673.416-1.842-.14-1.897-.168-1.361-.801-2.5-1.86-3.301-3.306-.775-1.393-1.225-2.888-1.299-4.482-.02-.385.094-.522.477-.592a4.7 4.7 0 0 1 1.53-.038c2.131.311 3.946 1.264 5.467 2.774.868.86 1.525 1.887 2.202 2.89.72 1.066 1.494 2.082 2.48 2.915.348.291.626.513.892.677-.802.09-2.14.109-3.055-.615zm1.001-6.44a.306.306 0 0 1 .415-.287.3.3 0 0 1 .113.074.3.3 0 0 1 .086.214c0 .17-.136.307-.308.307a.303.303 0 0 1-.306-.307m3.11 1.596c-.2.081-.4.151-.591.16a1.25 1.25 0 0 1-.798-.254c-.274-.23-.47-.358-.551-.758a1.7 1.7 0 0 1 .015-.588c.07-.327-.007-.537-.238-.727-.188-.156-.426-.199-.689-.199a.6.6 0 0 1-.254-.078.253.253 0 0 1-.114-.358 1 1 0 0 1 .192-.21c.356-.202.767-.136 1.146.016.352.144.618.408 1.001.782.392.451.462.576.685.915.176.264.336.536.446.848.066.194-.02.353-.25.45" />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role="img"
      aria-label="Google Gemini"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#9B51E0" />
          <stop offset="50%" stopColor="#7C6AF2" />
          <stop offset="100%" stopColor="#2563EB" />
        </linearGradient>
      </defs>
      <path
        fill={`url(#${gradId})`}
        d="M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81"
      />
    </svg>
  );
}

interface AiModelPickerProps {
  workspaceId?: string | null;
  disabled?: boolean;
  placement?: 'up' | 'down';
  align?: 'left' | 'right';
  /** Phones: show only the provider icon so the composer toolbar fits on one row. */
  iconOnlyOnPhone?: boolean;
}

export function AiModelPicker({
  workspaceId,
  disabled = false,
  placement = 'up',
  align = 'right',
  iconOnlyOnPhone = false,
}: AiModelPickerProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const selectedModel = useSelectedAiModel(workspaceId);

  const activeMeta: AIModelOption =
    AI_MODEL_CATALOG.find((m) => m.id === selectedModel) || AI_MODEL_CATALOG[0];

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: PointerEvent) => {
      if (isInsideMenuSheet(e.target)) return;
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const handleSelect = async (model: AIModelOption) => {
    setOpen(false);
    if (model.id === selectedModel) return;

    setSelectedAiModel(model.id);
    if (workspaceId) {
      setSelectedAiModel(model.id, workspaceId);
    }
    showToast.success(`Model AI diubah ke ${model.label}`);

    if (workspaceId && workspaceId !== 'w1') {
      try {
        const currentPrefs = await settingsService.getUserPreferences(workspaceId);
        await settingsService.updateUserPreferences(workspaceId, {
          ...currentPrefs,
          ai_model: model.id,
        });
      } catch {
        // local preference already applied
      }
    }
  };

  const geminiModels = AI_MODEL_CATALOG.filter((m) => m.provider === 'gemini');
  const deepseekModels = AI_MODEL_CATALOG.filter((m) => m.provider === 'deepseek');

  return (
    <div ref={containerRef} className="relative inline-flex">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Pilih Model AI: ${activeMeta.label}`}
        className={`touch-hit inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full text-[11.5px] font-medium text-[#475467] dark:text-slate-300 bg-[#F4F5F7]/80 dark:bg-slate-800/80 hover:bg-[#EAECEF] dark:hover:bg-slate-800 border border-[#E4E7EC] dark:border-slate-700/80 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed max-w-[165px] sm:max-w-none ${iconOnlyOnPhone ? 'max-sm:w-8 max-sm:h-8 max-sm:px-0 max-sm:justify-center' : ''}`}
      >
        <AiProviderIcon provider={activeMeta.provider} size={13} />
        <span className={`truncate ${iconOnlyOnPhone ? 'hidden sm:inline' : ''}`}>{activeMeta.label}</span>
        <ChevronDown
          size={12}
          className={`text-[#949BA8] shrink-0 transition-transform ${open ? 'rotate-180' : ''} ${iconOnlyOnPhone ? 'hidden sm:block' : ''}`}
        />
      </button>

      {open && (
        <MobileSheetLayer onClose={() => setOpen(false)}>
        <div
          role="listbox"
          aria-label="Daftar Model AI"
          className={`fixed inset-x-3 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-[71] w-auto max-h-[min(70dvh,460px)] sm:absolute sm:inset-x-auto sm:bottom-auto sm:z-50 ${
            placement === 'up' ? 'sm:bottom-full sm:mb-2' : 'sm:top-full sm:mt-2'
          } ${
            align === 'right' ? 'sm:right-0' : 'sm:left-0'
          } sm:w-[270px] sm:max-h-[min(420px,70dvh)] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 shadow-[0_14px_38px_rgba(15,23,42,0.14)] dark:shadow-[0_14px_38px_rgba(0,0,0,0.5)] p-1.5`}
        >
          <div className="px-2.5 py-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#666D7C] dark:text-slate-400">
            <AiProviderIcon provider="gemini" size={11} />
            <span>Google Gemini</span>
          </div>
          {geminiModels.map((model) => {
            const active = model.id === selectedModel;
            return (
              <button
                key={model.id}
                type="button"
                role="option"
                title={model.description}
                aria-selected={active}
                onClick={() => handleSelect(model)}
                className={`w-full text-left px-3 py-2.5 sm:px-2.5 sm:py-1.5 rounded-xl flex items-center gap-2 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#F4F1FE] dark:bg-indigo-950/60 text-[#14151A] dark:text-white'
                    : 'hover:bg-[#F8F9FB] dark:hover:bg-slate-800/70 text-[#14151A] dark:text-slate-200'
                }`}
              >
                <AiProviderIcon provider="gemini" size={13} />
                <span className="flex-1 text-[13px] sm:text-[12px] font-medium truncate">{model.label}</span>
                {active && <Check size={13} className="text-[#7C6AF2] shrink-0" />}
              </button>
            );
          })}

          <div className="my-1 border-t border-[#EAECEF] dark:border-slate-800" />

          <div className="px-2.5 py-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#2563EB] dark:text-blue-400">
            <AiProviderIcon provider="deepseek" size={11} />
            <span>DeepSeek</span>
          </div>
          {deepseekModels.map((model) => {
            const active = model.id === selectedModel;
            return (
              <button
                key={model.id}
                type="button"
                role="option"
                title={model.description}
                aria-selected={active}
                onClick={() => handleSelect(model)}
                className={`w-full text-left px-3 py-2.5 sm:px-2.5 sm:py-1.5 rounded-xl flex items-center gap-2 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#EFF6FF] dark:bg-blue-950/60 text-[#14151A] dark:text-white'
                    : 'hover:bg-[#F8F9FB] dark:hover:bg-slate-800/70 text-[#14151A] dark:text-slate-200'
                }`}
              >
                <AiProviderIcon provider="deepseek" size={13} />
                <span className="flex-1 text-[13px] sm:text-[12px] font-medium truncate">{model.label}</span>
                {active && <Check size={13} className="text-[#2563EB] shrink-0" />}
              </button>
            );
          })}
        </div>
        </MobileSheetLayer>
      )}
    </div>
  );
}
