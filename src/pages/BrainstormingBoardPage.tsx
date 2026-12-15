import { CustomSelect } from '../components/ui/CustomSelect';
import React, { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { brainstormingService } from '../services/brainstormingService';
import {
  aiAgentService,
  BrainstormingBlueprint,
  BRAINSTORM_FEATURE_CATALOG,
  getSelectedAiModel,
  isDeepSeekModel,
} from '../services/aiAgentService';
import { useAuthStore } from '../store/authStore';
import { settingsService } from '../services/settingsService';
import { showToast } from '../lib/toast';
import { getPublicAppOrigin } from '../lib/runtimeConfig';
import { BrainstormingNode, BrainstormingEdge } from '../types/brainstorming';
import {
  ArrowLeft, Loader2, Users as UsersIcon, Share2, Plus, Type, Bold,
  Square, Circle, Hand, MousePointer2, Settings, ZoomIn, ZoomOut, Maximize, Minimize, Expand, Trash2, X, Copy, Link as LinkIcon, Link2, Image as ImageIcon, ExternalLink, Palette,
  Download, Upload, FileJson, FileText, ChevronDown, ChevronLeft, ChevronRight, Folder, Sparkles, LayoutGrid, WandSparkles, Layers3, Send, Globe, Lock, Check, Undo2, Redo2
} from 'lucide-react';
import {
  areBoardSnapshotsEqual,
  BoardHistoryState,
  BoardSnapshot,
  cloneBoardSnapshot,
  createEmptyBoardHistory,
  pushBoardHistory,
  redoBoardHistory,
  undoBoardHistory,
} from '../lib/boardHistory';
import { autoLayoutBoard, NodeDimensionMap } from '../lib/boardAutoLayout';
import { downloadFullImage, isBoxInViewportBounds, resolveBoardImageUrls } from '../lib/boardImageUtils';
import { RealtimeChannel } from '@supabase/supabase-js';
import { inviteService } from '../services/inviteService';
import { storageService } from '../services/storageService';
import { LinkPreviewModal } from '../components/brainstorming/LinkPreviewModal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { SafePreviewImage, createWebpThumbnailBlob } from '../components/ui/SafeImage';
import { BoardCanvasSkeleton } from '../components/layout/LoadingSkeleton';
import { toJpeg } from 'html-to-image';
import { jsPDF } from 'jspdf';
import DOMPurify from 'dompurify';

const SANITIZE_BOARD_HTML_CONFIG = {
  ALLOWED_TAGS: ['b', 'i', 'u', 'strong', 'em', 'br', 'p', 'div', 'ul', 'ol', 'li', 'span'],
  ALLOWED_ATTR: [] as string[],
};

function sanitizeBoardRichText(html: string): string {
  return DOMPurify.sanitize(html || '', SANITIZE_BOARD_HTML_CONFIG);
}

interface StickyTheme {
  className: string;
  bg: string;
  border: string;
  text: string;
  subtext: string;
  swatch: string;
}

const STICKY_THEMES: StickyTheme[] = [
  {
    className: 'bg-yellow-200 text-amber-950 border-yellow-300 shadow-yellow-500/20',
    bg: '#FEF9C3',
    border: '#FDE047',
    text: '#713F12',
    subtext: '#854D0E',
    swatch: '#FACC15',
  },
  {
    className: 'bg-blue-200 text-blue-950 border-blue-300 shadow-blue-500/20',
    bg: '#EFF6FF',
    border: '#93C5FD',
    text: '#1E3A8A',
    subtext: '#1D4ED8',
    swatch: '#60A5FA',
  },
  {
    className: 'bg-pink-200 text-pink-950 border-pink-300 shadow-pink-500/20',
    bg: '#FDF2F8',
    border: '#F9A8D4',
    text: '#831843',
    subtext: '#9D174D',
    swatch: '#EC4899',
  },
  {
    className: 'bg-emerald-200 text-teal-950 border-emerald-300 shadow-emerald-500/20',
    bg: '#ECFDF5',
    border: '#6EE7B7',
    text: '#064E3B',
    subtext: '#047857',
    swatch: '#10B981',
  },
  {
    className: 'bg-purple-200 text-purple-950 border-purple-300 shadow-purple-500/20',
    bg: '#F5F3FF',
    border: '#C4B5FD',
    text: '#4C1D95',
    subtext: '#5B21B6',
    swatch: '#8B5CF6',
  },
  {
    className: 'bg-orange-200 text-orange-950 border-orange-300 shadow-orange-500/20',
    bg: '#FFF7ED',
    border: '#FDBA74',
    text: '#7C2D12',
    subtext: '#9A3412',
    swatch: '#F97316',
  },
];

const STICKY_COLORS = STICKY_THEMES.map(theme => theme.className);

const resolveStickyThemeIndex = (color?: string): number => {
  if (!color) return -1;
  const normalized = color.toLowerCase();
  if (normalized.includes('yellow') || normalized.includes('amber') || normalized.includes('#ffedd5') || normalized.includes('#fef9c3')) return 0;
  if (normalized.includes('blue') || normalized.includes('sky') || normalized.includes('#eff6ff')) return 1;
  if (normalized.includes('pink') || normalized.includes('fuchsia') || normalized.includes('rose') || normalized.includes('#fdf2f8')) return 2;
  if (normalized.includes('emerald') || normalized.includes('teal') || normalized.includes('green') || normalized.includes('#ecfdf5')) return 3;
  if (normalized.includes('purple') || normalized.includes('violet') || normalized.includes('indigo') || normalized.includes('#f5f3ff')) return 4;
  if (normalized.includes('orange') || normalized.includes('#fff7ed')) return 5;
  return -1;
};

// Map both legacy gradient classes and modern flat classes to active theme class strings.
const resolveStickyColor = (color?: string) => {
  if (!color) return color;
  const idx = resolveStickyThemeIndex(color);
  return idx >= 0 ? STICKY_COLORS[idx] : color;
};

const isDarkHex = (hex: string) => {
  const clean = hex.replace('#', '');
  if (clean.length !== 6 && clean.length !== 3) return false;
  const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return (r * 0.299 + g * 0.587 + b * 0.114) < 150;
};

function getNodeSurfaceStyle(node: BrainstormingNode): {
  bg: string;
  border: string;
  titleColor: string;
  descColor: string;
  badgeBg: string;
  badgeText: string;
  shadow: string;
} {
  const kind = node.data.kind || 'idea';
  const rawColor = node.data.color;

  if (kind === 'root') {
    return {
      bg: '#18181B',
      border: '#18181B',
      titleColor: '#FFFFFF',
      descColor: '#D4D4D8',
      badgeBg: '#4F46E5',
      badgeText: '#FFFFFF',
      shadow: '0 8px 24px rgba(15, 23, 42, 0.14)',
    };
  }

  if (kind === 'section') {
    const accent = rawColor?.startsWith('#') ? rawColor : '#7C6AF2';
    return {
      bg: '#FFFFFF',
      border: `${accent}66`,
      titleColor: '#14151A',
      descColor: '#666D7C',
      badgeBg: `${accent}18`,
      badgeText: accent,
      shadow: '0 4px 14px rgba(15, 23, 42, 0.06)',
    };
  }

  // AI blueprint idea nodes carry an accent hex; render crisp white Pendev card with tinted border.
  if (node.data.source === 'ai' && rawColor?.startsWith('#')) {
    return {
      bg: '#FFFFFF',
      border: `${rawColor}55`,
      titleColor: '#14151A',
      descColor: '#666D7C',
      badgeBg: `${rawColor}16`,
      badgeText: rawColor,
      shadow: '0 4px 12px rgba(15, 23, 42, 0.05)',
    };
  }

  const themeIdx = resolveStickyThemeIndex(rawColor);
  if (themeIdx >= 0) {
    const theme = STICKY_THEMES[themeIdx];
    return {
      bg: theme.bg,
      border: theme.border,
      titleColor: theme.text,
      descColor: theme.subtext,
      badgeBg: '#FFFFFFB8',
      badgeText: theme.text,
      shadow: '0 4px 12px rgba(15, 23, 42, 0.05)',
    };
  }

  if (rawColor?.startsWith('#')) {
    const dark = isDarkHex(rawColor);
    return {
      bg: rawColor,
      border: dark ? '#FFFFFF33' : '#0F172A1F',
      titleColor: dark ? '#FFFFFF' : '#14151A',
      descColor: dark ? '#E2E8F0' : '#475569',
      badgeBg: dark ? '#FFFFFF24' : '#F4F1FE',
      badgeText: dark ? '#FFFFFF' : '#7C6AF2',
      shadow: '0 4px 12px rgba(15, 23, 42, 0.06)',
    };
  }

  // Neutral / fallback (also rescues any legacy unmapped class so cards are never transparent)
  return {
    bg: '#FFFFFF',
    border: '#EAECEF',
    titleColor: '#14151A',
    descColor: '#666D7C',
    badgeBg: '#F4F1FE',
    badgeText: '#7C6AF2',
    shadow: '0 4px 12px rgba(15, 23, 42, 0.05)',
  };
}

const CURSOR_COLORS = [
  '#ef4444', '#f97316', '#84cc16', '#06b6d4', '#3b82f6', '#8b5cf6', '#d946ef', '#f43f5e'
];

interface NodeBox { x: number; y: number; w: number; h: number; }
type PortSide = 'top' | 'right' | 'bottom' | 'left';

function getPortPoint(box: NodeBox, side: PortSide, pad = 0): { x: number; y: number; nx: number; ny: number } {
  switch (side) {
    case 'right': return { x: box.x + box.w + pad, y: box.y + box.h / 2, nx: 1, ny: 0 };
    case 'left': return { x: box.x - pad, y: box.y + box.h / 2, nx: -1, ny: 0 };
    case 'bottom': return { x: box.x + box.w / 2, y: box.y + box.h + pad, nx: 0, ny: 1 };
    case 'top': return { x: box.x + box.w / 2, y: box.y - pad, nx: 0, ny: -1 };
  }
}

function getDirectionalBezierPath(
  sx: number, sy: number, nx1: number, ny1: number,
  tx: number, ty: number, nx2: number, ny2: number
) {
  const axisDist = nx1 !== 0 ? Math.abs(tx - sx) : Math.abs(ty - sy);
  const offset = Math.max(36, Math.min(axisDist * 0.5, 160));
  const c1x = sx + nx1 * offset;
  const c1y = sy + ny1 * offset;
  const c2x = tx + nx2 * offset;
  const c2y = ty + ny2 * offset;
  return `M ${sx} ${sy} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${tx} ${ty}`;
}

function getEdgeGeometry(source: NodeBox, target: NodeBox) {
  const scx = source.x + source.w / 2;
  const scy = source.y + source.h / 2;
  const tcx = target.x + target.w / 2;
  const tcy = target.y + target.h / 2;
  const dx = tcx - scx;
  const dy = tcy - scy;

  const horizGap = Math.max(
    target.x - (source.x + source.w),
    source.x - (target.x + target.w)
  );
  const vertGap = Math.max(
    target.y - (source.y + source.h),
    source.y - (target.y + target.h)
  );

  let sourceSide: PortSide;
  let targetSide: PortSide;

  if (vertGap > 12 && horizGap <= 12) {
    sourceSide = dy >= 0 ? 'bottom' : 'top';
    targetSide = dy >= 0 ? 'top' : 'bottom';
  } else if (horizGap > 12 && vertGap <= 16) {
    sourceSide = dx >= 0 ? 'right' : 'left';
    targetSide = dx >= 0 ? 'left' : 'right';
  } else if (horizGap > 12 && (horizGap >= vertGap * 0.55 || Math.abs(dx) * 1.15 >= Math.abs(dy))) {
    sourceSide = dx >= 0 ? 'right' : 'left';
    targetSide = dx >= 0 ? 'left' : 'right';
  } else if (Math.abs(dx) * 0.9 >= Math.abs(dy)) {
    sourceSide = dx >= 0 ? 'right' : 'left';
    targetSide = dx >= 0 ? 'left' : 'right';
  } else {
    sourceSide = dy >= 0 ? 'bottom' : 'top';
    targetSide = dy >= 0 ? 'top' : 'bottom';
  }

  const start = getPortPoint(source, sourceSide, 0);
  const end = getPortPoint(target, targetSide, 0);
  return {
    sx: start.x,
    sy: start.y,
    tx: end.x,
    ty: end.y,
    path: getDirectionalBezierPath(start.x, start.y, start.nx, start.ny, end.x, end.y, end.nx, end.ny)
  };
}

function getPreviewEdgeGeometry(source: NodeBox, tx: number, ty: number) {
  const scx = source.x + source.w / 2;
  const scy = source.y + source.h / 2;
  const dx = tx - scx;
  const dy = ty - scy;

  let sourceSide: PortSide;
  if (Math.abs(dx) >= Math.abs(dy)) {
    sourceSide = dx >= 0 ? 'right' : 'left';
  } else {
    sourceSide = dy >= 0 ? 'bottom' : 'top';
  }

  const start = getPortPoint(source, sourceSide, 0);
  return getDirectionalBezierPath(start.x, start.y, start.nx, start.ny, tx, ty, -start.nx, -start.ny);
}

interface Viewport { x: number; y: number; zoom: number; }
interface LiveCursor { userId: string; name: string; avatar?: string; color: string; x: number; y: number; }

function ContentEditableText({ value, onChange, className, placeholder, onPointerDown, readOnly = false }: any) {
  const ref = useRef<HTMLDivElement>(null);
  const isEditing = useRef(false);

  useEffect(() => {
    if (ref.current && !isEditing.current) {
      let cleanValue = sanitizeBoardRichText(value || '');
      // Cleanup: If user accidentally drags/pastes UI elements (like resize handles or toolbars) inside the text
      if (cleanValue.includes('absolute ') || cleanValue.includes('cursor-col-resize')) {
         const temp = document.createElement('div');
         temp.innerHTML = cleanValue;
         temp.querySelectorAll('.absolute, .brainstorming-node').forEach(el => el.remove());
         cleanValue = sanitizeBoardRichText(temp.innerHTML);
      }
      if (ref.current.innerHTML !== cleanValue) {
        ref.current.innerHTML = cleanValue;
      }
    }
  }, [value]);

  const handleInput = () => {
    if (ref.current) {
      onChange(sanitizeBoardRichText(ref.current.innerHTML));
    }
  };

  const insertPlainTextAtSelection = (text: string) => {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;
    const range = selection.getRangeAt(0);
    range.deleteContents();
    const textNode = document.createTextNode(text);
    range.insertNode(textNode);
    range.setStartAfter(textNode);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
    handleInput();
  };

  const replaceCurrentNodeWithList = (ordered: boolean) => {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || !selection.focusNode) return;
    const node = selection.focusNode;
    const listEl = document.createElement(ordered ? 'ol' : 'ul');
    const itemEl = document.createElement('li');
    listEl.appendChild(itemEl);
    if (node.parentNode) {
      node.parentNode.replaceChild(listEl, node);
      const range = document.createRange();
      range.setStart(itemEl, 0);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
      handleInput();
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const text = e.clipboardData.getData('text/plain');
    insertPlainTextAtSelection(text);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const text = e.dataTransfer.getData('text/plain');
    insertPlainTextAtSelection(text);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === ' ' || e.code === 'Space') {
      const selection = window.getSelection();
      if (!selection || !selection.focusNode) return;
      const text = selection.focusNode.textContent || '';
      
      if (text === '-' || text === '*') {
        e.preventDefault();
        replaceCurrentNodeWithList(false);
        return;
      }
      
      if (/^\d+\.$/.test(text)) {
        e.preventDefault();
        replaceCurrentNodeWithList(true);
        return;
      }
    }
  };

  return (
    <div
      ref={ref}
      contentEditable={!readOnly}
      onFocus={() => { if (!readOnly) isEditing.current = true; }}
      onBlur={() => { isEditing.current = false; if (!readOnly) handleInput(); }}
      onInput={() => { if (!readOnly) handleInput(); }}
      onPaste={(e) => { if (!readOnly) handlePaste(e); else e.preventDefault(); }}
      onDrop={(e) => { if (!readOnly) handleDrop(e); else e.preventDefault(); }}
      onKeyDown={(e) => { if (!readOnly) handleKeyDown(e); }}
      onPointerDown={onPointerDown}
      className={`${className} ${readOnly ? 'cursor-default select-text' : 'cursor-text'} focus:outline-none empty:before:content-[attr(data-placeholder)] empty:before:pointer-events-none break-words whitespace-pre-wrap [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:pl-1 [&_ul]:my-1 [&_ol]:my-1`}
      data-placeholder={readOnly ? '' : placeholder}
      spellCheck={false}
    />
  );
}

export function BrainstormingBoardPage({ isPublicRoute = false }: { isPublicRoute?: boolean }) {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { profile } = useAuthStore();

  const [boardName, setBoardName] = useState('Loading...');
  const [boardDescription, setBoardDescription] = useState('');
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [nodes, setNodes] = useState<BrainstormingNode[]>([]);
  const [edges, setEdges] = useState<BrainstormingEdge[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [apiKey, setApiKey] = useState('');
  const [isReadOnly, setIsReadOnly] = useState(isPublicRoute);
  const [shareMode, setShareMode] = useState<'teams' | 'public'>('teams');
  const [showShareModal, setShowShareModal] = useState(false);
  const [isUpdatingShare, setIsUpdatingShare] = useState(false);
  const [shareLinkCopied, setShareLinkCopied] = useState(false);
  const [accessDeniedReason, setAccessDeniedReason] = useState<string | null>(null);

  // Export/Import State
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [isExportingPDF, setIsExportingPDF] = useState(false);
  const fileInputJSONRef = useRef<HTMLInputElement>(null);

  // Close export menu when clicking outside
  useEffect(() => {
    if (!showExportMenu) return;
    const handleClick = () => setShowExportMenu(false);
    window.addEventListener('click', handleClick);
    return () => window.removeEventListener('click', handleClick);
  }, [showExportMenu]);

  // Modal State
  const [showUsersModal, setShowUsersModal] = useState(false);
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isGeneratingInvite, setIsGeneratingInvite] = useState(false);
  const [showAiStudio, setShowAiStudio] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('Create a clean brainstorming board to improve the media workflow in this app. Focus on existing features, group them into practical sections, and make the result easy to present to the team.');
  const [aiLayout, setAiLayout] = useState<'columns' | 'radial' | 'swimlane'>('columns');
  const [aiMode, setAiMode] = useState<'replace' | 'append'>('replace');
  const [isGeneratingBoard, setIsGeneratingBoard] = useState(false);
  const [generatedBlueprint, setGeneratedBlueprint] = useState<BrainstormingBlueprint | null>(null);

  // File selection
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Lightbox
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ fileName: string; percent: number } | null>(null);
  const [linkInputNodeId, setLinkInputNodeId] = useState<string | null>(null);
  const [linkInputValue, setLinkInputValue] = useState('');

  // Canvas State
  const [viewport, setViewport] = useState<Viewport>({ x: 0, y: 0, zoom: 1 });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const boardContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleFullscreenChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      boardContainerRef.current?.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen();
    }
  };
  const viewportRef = useRef(viewport);
  useEffect(() => { viewportRef.current = viewport; }, [viewport]);

  const gridLayerRef = useRef<HTMLDivElement>(null);
  const transformLayerRef = useRef<HTMLDivElement>(null);
  const zoomLabelRef = useRef<HTMLSpanElement>(null);
  const viewportRafRef = useRef<number | null>(null);
  const viewportSyncTimeoutRef = useRef<number | null>(null);
  const [canvasSize, setCanvasSize] = useState<{ w: number; h: number }>({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  });

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setCanvasSize({ w: rect.width, h: rect.height });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isLoading]);

  useEffect(() => {
    return () => {
      if (viewportRafRef.current !== null) cancelAnimationFrame(viewportRafRef.current);
      if (viewportSyncTimeoutRef.current !== null) window.clearTimeout(viewportSyncTimeoutRef.current);
    };
  }, []);

  const applyViewportLive = useCallback((nextOrFn: Viewport | ((prev: Viewport) => Viewport), immediateSync = false) => {
    const next = typeof nextOrFn === 'function' ? nextOrFn(viewportRef.current) : nextOrFn;
    viewportRef.current = next;

    if (viewportRafRef.current !== null) {
      cancelAnimationFrame(viewportRafRef.current);
    }
    viewportRafRef.current = requestAnimationFrame(() => {
      viewportRafRef.current = null;
      const v = viewportRef.current;
      if (transformLayerRef.current) {
        transformLayerRef.current.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.zoom})`;
      }
      if (gridLayerRef.current) {
        gridLayerRef.current.style.backgroundSize = `${24 * v.zoom}px ${24 * v.zoom}px`;
        gridLayerRef.current.style.backgroundPosition = `${v.x}px ${v.y}px`;
      }
      if (zoomLabelRef.current) {
        zoomLabelRef.current.textContent = `${Math.round(v.zoom * 100)}%`;
      }
    });

    if (viewportSyncTimeoutRef.current !== null) {
      window.clearTimeout(viewportSyncTimeoutRef.current);
      viewportSyncTimeoutRef.current = null;
    }

    if (immediateSync) {
      setViewport(next);
    } else {
      viewportSyncTimeoutRef.current = window.setTimeout(() => {
        viewportSyncTimeoutRef.current = null;
        setViewport(viewportRef.current);
      }, 120);
    }
  }, []);

  const [nodeSizes, setNodeSizes] = useState<Record<string, { w: number; h: number }>>({});
  const nodeIdsKey = useMemo(() => nodes.map(n => n.id).join('|'), [nodes]);
  const nodeMap = useMemo(() => {
    const map = new Map<string, BrainstormingNode>();
    for (const node of nodes) {
      if (node?.id) map.set(node.id, node);
    }
    return map;
  }, [nodes]);

  useLayoutEffect(() => {
    if (isLoading) return;
    const elements = Array.from(document.querySelectorAll<HTMLElement>('.brainstorming-node[data-id]'));
    if (elements.length === 0) return;

    const measureAll = () => {
      setNodeSizes(prev => {
        let changed = false;
        const next: Record<string, { w: number; h: number }> = { ...prev };
        for (const el of elements) {
          const nid = el.dataset.id;
          if (!nid) continue;
          const w = el.offsetWidth;
          const h = el.offsetHeight;
          if (!prev[nid] || prev[nid].w !== w || prev[nid].h !== h) {
            next[nid] = { w, h };
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    };

    measureAll();
    const ro = new ResizeObserver(measureAll);
    elements.forEach(el => ro.observe(el));
    return () => ro.disconnect();
  }, [nodeIdsKey, isLoading]);

  const getNodeBox = useCallback((node: BrainstormingNode): NodeBox => {
    const measured = nodeSizes[node.id];
    return {
      x: node.position?.x || 0,
      y: node.position?.y || 0,
      w: measured?.w || node.data?.width || 200,
      h: measured?.h || node.data?.height || 120
    };
  }, [nodeSizes]);

  const zoomAtClientPoint = useCallback((
    nextZoomOrFn: number | ((currentZoom: number) => number),
    clientX?: number,
    clientY?: number,
    immediateSync = true
  ) => {
    const canvas = canvasRef.current;
    if (!canvas) {
      applyViewportLive(prev => {
        const raw = typeof nextZoomOrFn === 'function' ? nextZoomOrFn(prev.zoom) : nextZoomOrFn;
        return { ...prev, zoom: Math.min(Math.max(0.15, raw), 4) };
      }, immediateSync);
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const anchorX = (clientX !== undefined ? clientX - rect.left : rect.width / 2);
    const anchorY = (clientY !== undefined ? clientY - rect.top : rect.height / 2);

    applyViewportLive(prev => {
      const raw = typeof nextZoomOrFn === 'function' ? nextZoomOrFn(prev.zoom) : nextZoomOrFn;
      const clampedZoom = Math.min(Math.max(0.15, raw), 4);
      const ratio = clampedZoom / prev.zoom;
      return {
        x: anchorX - (anchorX - prev.x) * ratio,
        y: anchorY - (anchorY - prev.y) * ratio,
        zoom: clampedZoom
      };
    }, immediateSync);
  }, [applyViewportLive]);

  useEffect(() => {
    // Prevent Mac trackpad swipe-to-go-back and browser pinch-zoom while on this board
    const prevX = document.body.style.overscrollBehaviorX;
    const prevY = document.body.style.overscrollBehaviorY;
    const prevTouch = document.documentElement.style.touchAction;
    document.body.style.overscrollBehaviorX = 'none';
    document.body.style.overscrollBehaviorY = 'none';
    document.documentElement.style.touchAction = 'none';
    return () => {
      document.body.style.overscrollBehaviorX = prevX;
      document.body.style.overscrollBehaviorY = prevY;
      document.documentElement.style.touchAction = prevTouch;
    };
  }, []);
  const [isPanning, setIsPanning] = useState(false);
  const [tool, setTool] = useState<'select' | 'pan' | 'connect'>('select');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  // Realtime State
  const [cursors, setCursors] = useState<Record<string, LiveCursor>>({});
  const [activeUsers, setActiveUsers] = useState<any[]>([]);
  const channelRef = useRef<RealtimeChannel | null>(null);

  const canvasRef = useRef<HTMLDivElement>(null);
  const isDraggingNode = useRef<string | null>(null);
  const isResizingNode = useRef<{ id: string, dir: string } | null>(null);
  const lastMousePos = useRef({ x: 0, y: 0 });
  const connectingFrom = useRef<string | null>(null);
  const currentMousePos = useRef({ x: 0, y: 0 }); // for drawing active connection line
  const [activeConnectionPos, setActiveConnectionPos] = useState<{ x: number, y: number } | null>(null);

  // Optimization & History Refs
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const syncThrottleRef = useRef<{ lastCall: number, timeout: NodeJS.Timeout | null }>({ lastCall: 0, timeout: null });
  const cursorThrottleRef = useRef<{ lastCall: number, timeout: NodeJS.Timeout | null }>({ lastCall: 0, timeout: null });
  const isBroadcasting = useRef(false); // prevent feedback loop

  const nodesRef = useRef<BrainstormingNode[]>(nodes);
  const edgesRef = useRef<BrainstormingEdge[]>(edges);
  useEffect(() => { nodesRef.current = nodes; }, [nodes]);
  useEffect(() => { edgesRef.current = edges; }, [edges]);

  const historyRef = useRef<BoardHistoryState<BrainstormingNode, BrainstormingEdge>>(createEmptyBoardHistory());
  const dragSnapshotRef = useRef<BoardSnapshot<BrainstormingNode, BrainstormingEdge> | null>(null);
  const textEditCoalesceRef = useRef<{ key: string; ts: number } | null>(null);
  const [historyCounts, setHistoryCounts] = useState({ past: 0, future: 0 });
  const canUndo = historyCounts.past > 0;
  const canRedo = historyCounts.future > 0;

  const syncHistoryCounts = useCallback(() => {
    setHistoryCounts({
      past: historyRef.current.past.length,
      future: historyRef.current.future.length,
    });
  }, []);

  const resetHistory = useCallback(() => {
    historyRef.current = createEmptyBoardHistory();
    dragSnapshotRef.current = null;
    textEditCoalesceRef.current = null;
    syncHistoryCounts();
  }, [syncHistoryCounts]);

  const recordHistorySnapshot = useCallback(
    (
      snapshotNodes: BrainstormingNode[],
      snapshotEdges: BrainstormingEdge[],
      coalesceKey?: string
    ) => {
      if (isReadOnly) return;
      const now = Date.now();
      if (
        coalesceKey &&
        textEditCoalesceRef.current &&
        textEditCoalesceRef.current.key === coalesceKey &&
        now - textEditCoalesceRef.current.ts < 1200
      ) {
        textEditCoalesceRef.current.ts = now;
        return;
      }

      textEditCoalesceRef.current = coalesceKey ? { key: coalesceKey, ts: now } : null;
      historyRef.current = pushBoardHistory(historyRef.current, {
        nodes: snapshotNodes,
        edges: snapshotEdges,
      });
      syncHistoryCounts();
    },
    [isReadOnly, syncHistoryCounts]
  );

  // --- 1. Load Data ---
  useEffect(() => {
    if (!id) return;
    let cancelled = false;

    const loadBoard = async () => {
      setIsLoading(true);
      setAccessDeniedReason(null);
      try {
        if (!isPublicRoute) {
          try {
            const board = await brainstormingService.getBoard(id);
            if (cancelled) return;
            setBoardName(board.name);
            setBoardDescription(board.description || '');
            setWorkspaceId(board.workspace_id);
            setNodes(board.nodes || []);
            setEdges(board.edges || []);
            nodesRef.current = board.nodes || [];
            edgesRef.current = board.edges || [];
            resetHistory();
            setIsReadOnly(false);
            if (board.is_public) setShareMode('public');

            // Sync share visibility from backend controller
            void brainstormingService.getSharedBoard(id).then((shared) => {
              if (!cancelled && shared.board) {
                setShareMode(shared.share_mode);
              }
            }).catch(() => {});
            return;
          } catch {
            // Fall through to server share resolver (handles cross-workspace members & Public shared boards)
          }
        }

        const shared = await brainstormingService.getSharedBoard(id);
        if (cancelled) return;

        if (!shared.board || shared.access === 'denied') {
          setAccessDeniedReason(
            shared.error ||
              'Board ini bersifat Teams only. Minta pemilik board mengundang Anda ke workspace atau mengubah akses board menjadi Public.'
          );
          return;
        }

        setBoardName(shared.board.name);
        setBoardDescription(shared.board.description || '');
        setWorkspaceId(shared.board.workspace_id);
        setNodes(shared.board.nodes || []);
        setEdges(shared.board.edges || []);
        nodesRef.current = shared.board.nodes || [];
        edgesRef.current = shared.board.edges || [];
        resetHistory();
        setShareMode(shared.share_mode);
        setIsReadOnly(isPublicRoute || shared.access !== 'member');
      } catch (err: any) {
        console.error(err);
        if (!cancelled) {
          setAccessDeniedReason(err?.message || 'Gagal memuat brainstorming board.');
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    void loadBoard();
    return () => {
      cancelled = true;
    };
  }, [id, isPublicRoute]);

  useEffect(() => {
    if (!workspaceId) return;
    let cancelled = false;

    settingsService.getUserPreferences(workspaceId)
      .then(prefs => {
        if (!cancelled && prefs.gemini_api_key) {
          setApiKey(prefs.gemini_api_key);
        }
      })
      .catch(err => {
        console.warn('Failed to load AI settings for brainstorming:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [workspaceId]);

  // --- 2. Realtime Sync ---
  useEffect(() => {
    if (!id || !profile || isReadOnly) return;

    const myColor = CURSOR_COLORS[Math.floor(Math.random() * CURSOR_COLORS.length)];

    // Ensure no zombie channels exist from previous fast refreshes
    supabase.getChannels().forEach(c => {
      if (c.topic === `realtime:board:${id}`) {
        supabase.removeChannel(c);
      }
    });

    const channel = supabase.channel(`board:${id}`, {
      config: { presence: { key: profile.id }, broadcast: { self: false } }
    });

    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState();
        const users = Object.values(state).map((p: any) => p[0]);
        setActiveUsers(users);

        // Remove disconnected cursors
        setCursors(prev => {
          const next = { ...prev };
          const activeIds = users.map(u => u.id);
          Object.keys(next).forEach(k => {
            if (!activeIds.includes(k)) delete next[k];
          });
          return next;
        });
      })
      .on('broadcast', { event: 'cursor_move' }, ({ payload }) => {
        if (payload.userId === profile.id) return;
        setCursors(prev => ({
          ...prev,
          [payload.userId]: { ...payload }
        }));
      })
      .on('broadcast', { event: 'board_update' }, ({ payload }) => {
        if (payload.nodes) {
          setNodes(prev => {
            if (!isDraggingNode.current) return payload.nodes;
            const activeId = isDraggingNode.current;
            const localActiveNode = prev.find(n => n.id === activeId);
            if (!localActiveNode) return payload.nodes;
            return payload.nodes.map((n: BrainstormingNode) => n.id === activeId ? localActiveNode : n);
          });
        }
        if (payload.edges) setEdges(payload.edges);
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({
            id: profile.id,
            name: profile.full_name,
            avatar: profile.avatar_url,
            color: myColor
          });
        }
      });

    channelRef.current = channel;

    const handleMouseMove = (e: MouseEvent) => {
      if (!canvasRef.current) return;
      const rect = canvasRef.current.getBoundingClientRect();
      const vp = viewportRef.current;
      const x = (e.clientX - rect.left - vp.x) / vp.zoom;
      const y = (e.clientY - rect.top - vp.y) / vp.zoom;

      currentMousePos.current = { x, y };
      if (connectingFrom.current) {
        setActiveConnectionPos({ x, y });
      }

      // Throttled Cursor Broadcast (Max 20fps)
      const now = Date.now();
      const payload = {
        type: 'broadcast' as const,
        event: 'cursor_move', payload: { userId: profile.id, name: profile.full_name, avatar: profile.avatar_url, color: myColor, x, y }
      };
      const fireCursor = () => {
        channelRef.current?.send(payload).catch(() => { });
        cursorThrottleRef.current.lastCall = Date.now();
        cursorThrottleRef.current.timeout = null;
      };

      if (now - cursorThrottleRef.current.lastCall > 50) {
        if (cursorThrottleRef.current.timeout) clearTimeout(cursorThrottleRef.current.timeout);
        fireCursor();
      } else if (!cursorThrottleRef.current.timeout) {
        cursorThrottleRef.current.timeout = setTimeout(fireCursor, 50);
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      supabase.removeChannel(channel);
    };
  }, [id, profile]);

  // --- 3. Save & Broadcast ---
  const saveAndBroadcast = useCallback((newNodes: BrainstormingNode[], newEdges: BrainstormingEdge[]) => {
    if (!id || isReadOnly) return;

    // Throttled Realtime Sync Broadcast (Max 15fps to save quota)
    const now = Date.now();
    const syncPayload = {
      type: 'broadcast' as const,
      event: 'board_update', payload: { nodes: newNodes, edges: newEdges }
    };
    const fireSync = () => {
      channelRef.current?.send(syncPayload).catch(() => { });
      syncThrottleRef.current.lastCall = Date.now();
      syncThrottleRef.current.timeout = null;
    };

    if (now - syncThrottleRef.current.lastCall > 66) {
      if (syncThrottleRef.current.timeout) clearTimeout(syncThrottleRef.current.timeout);
      fireSync();
    } else if (!syncThrottleRef.current.timeout) {
      syncThrottleRef.current.timeout = setTimeout(fireSync, 66);
    }

    // Debounce save to DB (1000ms)
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(async () => {
      setIsSaving(true);
      try {
        await brainstormingService.updateBoard(id, { nodes: newNodes, edges: newEdges });
      } catch (err) {
        console.error('Save failed:', err);
      } finally {
        setIsSaving(false);
      }
    }, 1500);
  }, [id]);

  const getLiveNodeDimensions = useCallback((): NodeDimensionMap => {
    const merged: NodeDimensionMap = { ...nodeSizes };
    const elements = document.querySelectorAll<HTMLElement>('.brainstorming-node[data-id]');
    elements.forEach((el) => {
      const nid = el.dataset.id;
      if (!nid) return;
      if (el.offsetWidth > 0 && el.offsetHeight > 0) {
        merged[nid] = { w: el.offsetWidth, h: el.offsetHeight };
      }
    });
    return merged;
  }, [nodeSizes]);

  const fitViewportToNodes = useCallback((targetNodes: BrainstormingNode[], dims?: NodeDimensionMap) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || targetNodes.length === 0) return;
    const sizeMap = dims || nodeSizes;
    const minX = Math.min(...targetNodes.map(n => n.position?.x || 0));
    const minY = Math.min(...targetNodes.map(n => n.position?.y || 0));
    const maxX = Math.max(...targetNodes.map(n => (n.position?.x || 0) + (sizeMap[n.id]?.w || n.data?.width || 240)));
    const maxY = Math.max(...targetNodes.map(n => (n.position?.y || 0) + (sizeMap[n.id]?.h || n.data?.height || 140)));
    const pad = 60;
    const zoom = Math.min(1, Math.max(0.25, Math.min(
      (rect.width - pad * 2) / Math.max(1, maxX - minX),
      (rect.height - pad * 2) / Math.max(1, maxY - minY)
    )));
    applyViewportLive({
      zoom,
      x: (rect.width - (maxX - minX) * zoom) / 2 - minX * zoom,
      y: pad - minY * zoom,
    }, true);
  }, [nodeSizes, applyViewportLive]);

  const handleAutoLayout = useCallback(() => {
    if (isReadOnly) return;
    const currentNodes = nodesRef.current;
    const currentEdges = edgesRef.current;
    if (currentNodes.length === 0) {
      showToast.info('Belum ada kartu di papan untuk dirapikan.');
      return;
    }

    const liveSizes = getLiveNodeDimensions();
    const { nodes: tidyNodes, movedCount } = autoLayoutBoard(currentNodes, currentEdges, liveSizes);

    if (movedCount === 0) {
      fitViewportToNodes(currentNodes, liveSizes);
      showToast.success('Tata letak papan sudah rapi!');
      return;
    }

    recordHistorySnapshot(currentNodes, currentEdges);
    nodesRef.current = tidyNodes;
    setNodes(tidyNodes);
    saveAndBroadcast(tidyNodes, currentEdges);
    fitViewportToNodes(tidyNodes, liveSizes);
    showToast.success('Papan berhasil dirapikan otomatis!');
  }, [isReadOnly, getLiveNodeDimensions, recordHistorySnapshot, saveAndBroadcast, fitViewportToNodes]);

  // --- 4. Canvas Interactions ---
  useEffect(() => {
    // Block native browser page zoom (trackpad pinch sends ctrlKey wheel, Safari sends gesture* events,
    // and two-finger touchmove can pinch-zoom the page) across the entire board route.
    const blockPageWheelZoom = (e: WheelEvent) => {
      const target = e.target as HTMLElement | null;
      const inCanvas = canvasRef.current ? canvasRef.current.contains(target) : false;
      if (e.ctrlKey || e.metaKey || inCanvas) {
        e.preventDefault();
      }
    };

    let gestureStartZoom = 1;

    const handleGestureStart = (e: Event) => {
      e.preventDefault();
      gestureStartZoom = viewportRef.current.zoom;
    };

    const handleGestureChange = (e: Event) => {
      e.preventDefault();
      const ge = e as Event & { scale?: number; clientX?: number; clientY?: number };
      if (typeof ge.scale !== 'number' || !Number.isFinite(ge.scale)) return;
      const target = e.target as HTMLElement | null;
      const inCanvas = canvasRef.current ? canvasRef.current.contains(target) : true;
      if (!inCanvas) return;
      zoomAtClientPoint(gestureStartZoom * ge.scale, ge.clientX, ge.clientY, false);
    };

    const handleGestureEnd = (e: Event) => {
      e.preventDefault();
    };

    const blockMultiTouch = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        e.preventDefault();
      }
    };

    const handleZoomShortcut = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
      const isEditingText =
        activeTag === 'INPUT' ||
        activeTag === 'TEXTAREA' ||
        (document.activeElement as HTMLElement | null)?.isContentEditable;
      if (isEditingText) return;

      if (e.key === '=' || e.key === '+') {
        e.preventDefault();
        zoomAtClientPoint(z => z * 1.2);
      } else if (e.key === '-') {
        e.preventDefault();
        zoomAtClientPoint(z => z / 1.2);
      } else if (e.key === '0') {
        e.preventDefault();
        zoomAtClientPoint(1);
      }
    };

    window.addEventListener('wheel', blockPageWheelZoom, { passive: false, capture: true });
    document.addEventListener('gesturestart', handleGestureStart, { passive: false });
    document.addEventListener('gesturechange', handleGestureChange, { passive: false });
    document.addEventListener('gestureend', handleGestureEnd, { passive: false });
    document.addEventListener('touchmove', blockMultiTouch, { passive: false });
    window.addEventListener('keydown', handleZoomShortcut);

    return () => {
      window.removeEventListener('wheel', blockPageWheelZoom, { capture: true } as EventListenerOptions);
      document.removeEventListener('gesturestart', handleGestureStart);
      document.removeEventListener('gesturechange', handleGestureChange);
      document.removeEventListener('gestureend', handleGestureEnd);
      document.removeEventListener('touchmove', blockMultiTouch);
      window.removeEventListener('keydown', handleZoomShortcut);
    };
  }, [isLoading, zoomAtClientPoint]);

  const touchZoomCache = useRef<{ d: number, z: number }>({ d: 0, z: 1 });

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      touchZoomCache.current.d = Math.hypot(dx, dy);
      touchZoomCache.current.z = viewportRef.current.zoom;
      setIsPanning(false);
      isDraggingNode.current = null;
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const distance = Math.hypot(dx, dy);

      if (touchZoomCache.current.d === 0) return;
      const scale = distance / touchZoomCache.current.d;
      const newZoom = Math.min(Math.max(0.15, touchZoomCache.current.z * scale), 4);
      const centerX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
      const centerY = (e.touches[0].clientY + e.touches[1].clientY) / 2;

      zoomAtClientPoint(newZoom, centerX, centerY, false);
    }
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      const sensitivity = e.deltaMode === 1 ? 0.08 : 0.008;
      const factor = Math.exp(-e.deltaY * sensitivity);
      zoomAtClientPoint(z => z * factor, e.clientX, e.clientY, false);
    } else {
      applyViewportLive(prev => ({
        ...prev,
        x: prev.x - e.deltaX,
        y: prev.y - e.deltaY
      }), false);
    }
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (isReadOnly || e.button === 1 || tool === 'pan' || (e.button === 0 && e.target === canvasRef.current)) {
      setIsPanning(true);
      lastMousePos.current = { x: e.clientX, y: e.clientY };
      setSelectedNodeId(null);
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const vp = viewportRef.current;
    if (isPanning) {
      const dx = e.clientX - lastMousePos.current.x;
      const dy = e.clientY - lastMousePos.current.y;
      applyViewportLive(prev => ({ ...prev, x: prev.x + dx, y: prev.y + dy }), false);
      lastMousePos.current = { x: e.clientX, y: e.clientY };
    } else if (isDraggingNode.current) {
      const dragId = isDraggingNode.current;
      const dx = (e.clientX - lastMousePos.current.x) / vp.zoom;
      const dy = (e.clientY - lastMousePos.current.y) / vp.zoom;

      const next = nodesRef.current.map(n => n.id === dragId ? {
        ...n, position: { x: n.position.x + dx, y: n.position.y + dy }
      } : n);
      nodesRef.current = next;
      setNodes(next);
      saveAndBroadcast(next, edgesRef.current);
      lastMousePos.current = { x: e.clientX, y: e.clientY };
    } else if (isResizingNode.current) {
      const { id, dir } = isResizingNode.current;
      const dx = (e.clientX - lastMousePos.current.x) / vp.zoom;
      const dy = (e.clientY - lastMousePos.current.y) / vp.zoom;

      const next = nodesRef.current.map(n => {
        if (n.id === id) {
          let newWidth = n.data.width || 200;
          let newHeight = n.data.height; // Can be undefined (auto)
          let newX = n.position.x;
          let newY = n.position.y;

          if (dir.includes('right')) newWidth = Math.max(140, newWidth + dx);
          if (dir.includes('left')) {
            const diff = Math.min(newWidth - 140, dx);
            newWidth -= diff;
            newX += diff;
          }

          if (dir.includes('bottom')) {
            const currentH = newHeight || nodeSizes[n.id]?.h || 120;
            newHeight = Math.max(60, currentH + dy);
          }
          if (dir.includes('top')) {
            const currentH = newHeight || nodeSizes[n.id]?.h || 120;
            const diff = Math.min(currentH - 60, dy);
            newHeight = currentH - diff;
            newY += diff;
          }

          return { ...n, position: { x: newX, y: newY }, data: { ...n.data, width: newWidth, height: newHeight } };
        }
        return n;
      });
      nodesRef.current = next;
      setNodes(next);
      saveAndBroadcast(next, edgesRef.current);
      lastMousePos.current = { x: e.clientX, y: e.clientY };
    } else if (connectingFrom.current) {
      if (canvasRef.current) {
        const rect = canvasRef.current.getBoundingClientRect();
        currentMousePos.current = {
          x: (e.clientX - rect.left - vp.x) / vp.zoom,
          y: (e.clientY - rect.top - vp.y) / vp.zoom
        };
        setActiveConnectionPos({ x: e.clientX, y: e.clientY });
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    setIsPanning(false);
    isDraggingNode.current = null;
    isResizingNode.current = null;

    if (dragSnapshotRef.current) {
      const currentSnapshot = { nodes: nodesRef.current, edges: edgesRef.current };
      if (!areBoardSnapshotsEqual(dragSnapshotRef.current, currentSnapshot)) {
        recordHistorySnapshot(dragSnapshotRef.current.nodes, dragSnapshotRef.current.edges);
      }
      dragSnapshotRef.current = null;
    }

    // If dropping a connection on empty canvas, create a new node
    if (connectingFrom.current) {
      const sourceId = connectingFrom.current;

      // Check if dropped on another node
      const elementUnderPointer = document.elementFromPoint(e.clientX, e.clientY);
      const droppedOnNode = elementUnderPointer?.closest('.brainstorming-node');

      if (droppedOnNode) {
        const targetId = droppedOnNode.getAttribute('data-id');
        if (targetId && targetId !== sourceId) {
          recordHistorySnapshot(nodesRef.current, edgesRef.current);
          const generateId = () => crypto.randomUUID ? crypto.randomUUID() : `node-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
          const newEdge: BrainstormingEdge = { id: generateId(), source: sourceId, target: targetId };
          const newEdges = [...edgesRef.current, newEdge];
          edgesRef.current = newEdges;
          setEdges(newEdges);
          saveAndBroadcast(nodesRef.current, newEdges);
        }
      } else {
        // Dropped on empty space: Create new node and connect
        recordHistorySnapshot(nodesRef.current, edgesRef.current);
        const generateId = () => crypto.randomUUID ? crypto.randomUUID() : `node-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
        const newNodeId = generateId();

        // Transform screen mouse pos to canvas space
        const rect = canvasRef.current?.getBoundingClientRect();
        const offsetX = rect?.left || 0;
        const offsetY = rect?.top || 0;
        const vp = viewportRef.current;

        const cx = (e.clientX - offsetX - vp.x) / vp.zoom;
        const cy = (e.clientY - offsetY - vp.y) / vp.zoom;

        const newNode: BrainstormingNode = {
          id: newNodeId,
          type: 'sticky',
          position: { x: cx - 100, y: cy - 60 }, // center the new node at mouse
          data: { label: 'New Idea', description: '', color: STICKY_COLORS[0], width: 220, height: 140 }
        };

        const newEdge: BrainstormingEdge = {
          id: generateId(),
          source: sourceId,
          target: newNodeId
        };

        const newNodes = [...nodesRef.current, newNode];
        const newEdges = [...edgesRef.current, newEdge];
        nodesRef.current = newNodes;
        edgesRef.current = newEdges;
        setNodes(newNodes);
        setEdges(newEdges);
        saveAndBroadcast(newNodes, newEdges);
        setSelectedNodeId(newNodeId);
      }
    }

    connectingFrom.current = null;
    setActiveConnectionPos(null);
  };

  // --- 5. Node Interactions ---
  const addNode = (colorClass: string) => {
    recordHistorySnapshot(nodesRef.current, edgesRef.current);
    const generateId = () => crypto.randomUUID();
    const vp = viewportRef.current;
    const newNode: BrainstormingNode = {
      id: generateId(),
      type: 'sticky',
      position: {
        x: (-vp.x + (canvasRef.current?.getBoundingClientRect().width || window.innerWidth) / 2) / vp.zoom - 100 + Math.random() * 50,
        y: (-vp.y + (canvasRef.current?.getBoundingClientRect().height || window.innerHeight) / 2) / vp.zoom - 100 + Math.random() * 50
      },
      data: { label: 'New Idea', description: '', color: colorClass, width: 220, height: 140 }
    };
    const newNodes = [...nodesRef.current, newNode];
    nodesRef.current = newNodes;
    setNodes(newNodes);
    saveAndBroadcast(newNodes, edgesRef.current);
    setTool('select');
    showToast.success('Sticky note added to center of screen');
  };

  const startConnectionFrom = (e: React.PointerEvent, id: string) => {
    connectingFrom.current = id;
    if (canvasRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      const vp = viewportRef.current;
      currentMousePos.current = {
        x: (e.clientX - rect.left - vp.x) / vp.zoom,
        y: (e.clientY - rect.top - vp.y) / vp.zoom
      };
    }
    setActiveConnectionPos({ x: e.clientX, y: e.clientY });
  };

  const handleNodePointerDown = (e: React.PointerEvent, id: string) => {
    if (isReadOnly) return;
    e.stopPropagation();
    const target = e.target as HTMLElement | null;
    const isInteractiveChild = Boolean(
      target?.closest('[contenteditable="true"], input, textarea, select, button, a')
    );
    if (!isInteractiveChild && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    if (tool === 'connect') {
      startConnectionFrom(e, id);
    } else {
      setSelectedNodeId(id);
      dragSnapshotRef.current = cloneBoardSnapshot(nodesRef.current, edgesRef.current);
      isDraggingNode.current = id;
      lastMousePos.current = { x: e.clientX, y: e.clientY };
    }
  };

  const handleConnectionDotDown = (e: React.PointerEvent, id: string) => {
    e.stopPropagation();
    startConnectionFrom(e, id);
  };

  const handleResizeDown = (e: React.PointerEvent, id: string, dir: string) => {
    e.stopPropagation();
    dragSnapshotRef.current = cloneBoardSnapshot(nodesRef.current, edgesRef.current);
    isResizingNode.current = { id, dir };
    lastMousePos.current = { x: e.clientX, y: e.clientY };
    setSelectedNodeId(id);
  };

  // If the pointer is released outside the canvas (over a toolbar, outside the window, after a cancelled
  // touch), the canvas handler never fires and the node keeps following the cursor ("kegeser"). Finish the
  // gesture from the window instead.
  const pointerUpRef = useRef<(e: React.PointerEvent) => void>(() => {});
  pointerUpRef.current = handlePointerUp;
  useEffect(() => {
    const finish = (e: PointerEvent) => {
      if (isDraggingNode.current || isResizingNode.current) {
        pointerUpRef.current(e as unknown as React.PointerEvent);
      }
    };
    const onBlur = () => {
      if (isDraggingNode.current || isResizingNode.current) {
        pointerUpRef.current({ clientX: 0, clientY: 0 } as unknown as React.PointerEvent);
      }
    };
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const handleNodePointerUp = (e: React.PointerEvent, id: string) => {
    // Handled by canvas PointerUp now
  };

  const handleNodeChange = (id: string, text: string) => {
    updateNodeData(id, { label: text });
  };

  const updateNodeData = (id: string, partialData: Partial<BrainstormingNode['data']>) => {
    const keys = Object.keys(partialData);
    const isTextOnlyEdit = keys.length === 1 && (keys[0] === 'label' || keys[0] === 'description');
    const coalesceKey = isTextOnlyEdit ? `${id}:${keys[0]}` : undefined;

    recordHistorySnapshot(nodesRef.current, edgesRef.current, coalesceKey);

    setNodes(prev => {
      const next = prev.map(n => n.id === id ? { ...n, data: { ...n.data, ...partialData } } : n);
      nodesRef.current = next;
      saveAndBroadcast(next, edgesRef.current);
      return next;
    });
  };

  const FEATURE_COLORS: Record<string, string> = {
    dashboard: '#4f46e5',
    tasks: '#0ea5e9',
    projects: '#8b5cf6',
    reports: '#10b981',
    brainstorming: '#f59e0b',
    chat: '#ec4899',
    ai_assistant: '#6366f1',
    settings: '#64748b',
    workspace_admin: '#ef4444',
    workload: '#14b8a6',
    goals: '#f97316',
    templates: '#06b6d4',
    automations: '#7c3aed',
    forms: '#d946ef',
    media_programs: '#22c55e',
    inbox: '#f43f5e',
  };

  const getFeatureColor = (featureRef?: string, fallbackIndex = 0) => {
    if (featureRef && FEATURE_COLORS[featureRef]) return FEATURE_COLORS[featureRef];
    const palette = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6'];
    return palette[fallbackIndex % palette.length];
  };

  const buildBoardFromBlueprint = (blueprint: BrainstormingBlueprint, mode: 'replace' | 'append') => {
    const currentMaxX = nodes.reduce((max, node) => {
      const width = node.data.width || 240;
      return Math.max(max, (node.position?.x || 0) + width);
    }, 0);

    const originX = mode === 'append' ? currentMaxX + 320 : 120;
    const originY = mode === 'append' ? 120 : 100;

    const rootWidth = 440;
    const rootHeight = 150;
    const sectionWidth = 300;
    const sectionHeight = 110;
    const itemWidth = 250;
    const itemHeight = 130;
    const itemGapX = 24;
    const itemGapY = 24;
    const blockGap = 70;
    const rootToSectionGap = 90;
    const sectionToItemGap = 56;

    const nextNodes: BrainstormingNode[] = [];
    const nextEdges: BrainstormingEdge[] = [];
    const sections = blueprint.sections || [];
    const layout = blueprint.layout;

    const rootId = `ai-root-${crypto.randomUUID()}`;

    const makeRoot = (x: number, y: number) => {
      nextNodes.push({
        id: rootId,
        type: 'root',
        position: { x, y },
        data: {
          label: blueprint.title || 'AI Brainstorm',
          description: blueprint.description || '',
          width: rootWidth,
          height: rootHeight,
          color: '#4f46e5',
          kind: 'root',
          source: 'ai',
          featureRef: 'brainstorming',
          summary: blueprint.description || '',
        },
      });
    };

    const pushSection = (section: typeof sections[number], index: number, x: number, y: number) => {
      const sectionId = `ai-section-${crypto.randomUUID()}`;
      nextNodes.push({
        id: sectionId,
        type: 'section',
        position: { x, y },
        data: {
          label: section.title,
          description: section.summary,
          width: sectionWidth,
          height: sectionHeight,
          color: getFeatureColor(section.featureRef, index),
          kind: 'section',
          source: 'ai',
          featureRef: section.featureRef,
          summary: section.summary,
        },
      });
      nextEdges.push({ id: `edge-${rootId}-${sectionId}`, source: rootId, target: sectionId, type: 'smoothstep', animated: false });
      return sectionId;
    };

    const pushItem = (
      section: typeof sections[number],
      sectionId: string,
      item: typeof sections[number]['items'][number],
      colorIndex: number,
      x: number,
      y: number
    ) => {
      const itemId = `ai-item-${crypto.randomUUID()}`;
      nextNodes.push({
        id: itemId,
        type: 'sticky',
        position: { x, y },
        data: {
          label: item.title,
          description: item.description,
          width: itemWidth,
          height: itemHeight,
          color: getFeatureColor(item.featureRef || section.featureRef, colorIndex),
          kind: 'idea',
          source: 'ai',
          featureRef: item.featureRef || section.featureRef,
          summary: item.description,
        },
      });
      nextEdges.push({ id: `edge-${sectionId}-${itemId}`, source: sectionId, target: itemId, type: 'smoothstep', animated: false });
    };

    if (layout === 'swimlane') {
      // Each section is a horizontal lane: section card on the left, its ideas flowing to the right in rows.
      const itemsPerRow = 3;
      const laneGap = 40;
      let cursorY = originY + rootHeight + rootToSectionGap;
      const laneHeights = sections.map((section) => {
        const rows = Math.max(1, Math.ceil((section.items?.length || 0) / itemsPerRow));
        return Math.max(sectionHeight, rows * itemHeight + (rows - 1) * itemGapY);
      });
      const laneWidth = sectionWidth + 80 + itemsPerRow * itemWidth + (itemsPerRow - 1) * itemGapX;
      makeRoot(originX + (laneWidth - rootWidth) / 2, originY);

      sections.forEach((section, sIdx) => {
        const laneH = laneHeights[sIdx];
        const sectionId = pushSection(section, sIdx, originX, cursorY + (laneH - sectionHeight) / 2);
        (section.items || []).forEach((item, iIdx) => {
          const row = Math.floor(iIdx / itemsPerRow);
          const col = iIdx % itemsPerRow;
          pushItem(
            section, sectionId, item, sIdx + iIdx + 1,
            originX + sectionWidth + 80 + col * (itemWidth + itemGapX),
            cursorY + row * (itemHeight + itemGapY)
          );
        });
        cursorY += laneH + laneGap;
      });
    } else if (layout === 'radial') {
      // Sections orbit the root; each section's ideas fan outward along the same direction so nothing overlaps.
      const count = Math.max(sections.length, 1);
      const maxItems = Math.max(1, ...sections.map((s) => s.items?.length || 0));
      const radius = Math.max(430, (count * (sectionWidth + 50)) / (2 * Math.PI));
      const rootCx = originX + radius + itemWidth * 2 + 200;
      const rootCy = originY + radius + itemHeight * 2 + 120;
      makeRoot(rootCx - rootWidth / 2, rootCy - rootHeight / 2);

      sections.forEach((section, sIdx) => {
        const angle = (Math.PI * 2 * sIdx) / count - Math.PI / 2;
        const dx = Math.cos(angle);
        const dy = Math.sin(angle);
        const scx = rootCx + dx * radius;
        const scy = rootCy + dy * radius;
        const sectionId = pushSection(section, sIdx, scx - sectionWidth / 2, scy - sectionHeight / 2);
        const step = Math.abs(dx) * (itemWidth + 36) + Math.abs(dy) * (itemHeight + 36);
        const firstOffset = Math.abs(dx) * (sectionWidth / 2 + itemWidth / 2 + 50) + Math.abs(dy) * (sectionHeight / 2 + itemHeight / 2 + 50);
        (section.items || []).slice(0, Math.max(maxItems, 1)).forEach((item, iIdx) => {
          const dist = firstOffset + iIdx * step;
          pushItem(
            section, sectionId, item, sIdx + iIdx + 1,
            scx + dx * dist - itemWidth / 2,
            scy + dy * dist - itemHeight / 2
          );
        });
      });
    } else {
      // Tree columns: width of every branch is computed from its own ideas, so adjacent branches never collide.
      const blocks = sections.map((section) => {
        const itemCount = section.items?.length || 0;
        const cols = itemCount > 4 ? 2 : 1;
        const rows = Math.ceil(itemCount / cols);
        const width = Math.max(sectionWidth, cols * itemWidth + (cols - 1) * itemGapX);
        return { cols, rows, width };
      });
      const totalWidth = blocks.reduce((sum, b) => sum + b.width, 0) + Math.max(0, blocks.length - 1) * blockGap;
      makeRoot(originX + Math.max(0, (totalWidth - rootWidth) / 2), originY);

      let cursorX = originX;
      const sectionY = originY + rootHeight + rootToSectionGap;
      sections.forEach((section, sIdx) => {
        const block = blocks[sIdx];
        const sectionId = pushSection(section, sIdx, cursorX + (block.width - sectionWidth) / 2, sectionY);
        const itemsWidth = block.cols * itemWidth + (block.cols - 1) * itemGapX;
        const itemsStartX = cursorX + (block.width - itemsWidth) / 2;
        (section.items || []).forEach((item, iIdx) => {
          const row = Math.floor(iIdx / block.cols);
          const col = iIdx % block.cols;
          pushItem(
            section, sectionId, item, sIdx + iIdx + 1,
            itemsStartX + col * (itemWidth + itemGapX),
            sectionY + sectionHeight + sectionToItemGap + row * (itemHeight + itemGapY)
          );
        });
        cursorX += block.width + blockGap;
      });
    }

    return { nodes: nextNodes, edges: nextEdges };
  };

  const handleGenerateBrainstormingBoard = async () => {
    if (!id || !workspaceId || !profile?.id) {
      showToast.error('Open a workspace first.');
      return;
    }
    const usingDeepSeek = isDeepSeekModel(getSelectedAiModel(workspaceId));
    if (!usingDeepSeek && (!apiKey || apiKey.length < 10)) {
      showToast.error('AI is not enabled. Connect Gemini or DeepSeek in Settings > Integrations.');
      return;
    }
    if (!aiPrompt.trim()) {
      showToast.error('Write a brainstorming prompt first.');
      return;
    }

    setIsGeneratingBoard(true);
    try {
      const blueprint = await aiAgentService.generateBrainstormBlueprint(
        aiPrompt,
        {
          workspace_name: useAuthStore.getState().workspace?.name || 'Workspace',
          board_name: boardName,
          board_description: boardDescription,
          existing_nodes: nodes.slice(0, 12).map(node => node.data?.label).filter(Boolean) as string[],
          current_features: BRAINSTORM_FEATURE_CATALOG,
        },
        apiKey,
        aiLayout
      );

      const generated = buildBoardFromBlueprint(blueprint, aiMode);
      const mergedNodes = aiMode === 'append' ? [...nodesRef.current, ...generated.nodes] : generated.nodes;
      const mergedEdges = aiMode === 'append' ? [...edgesRef.current, ...generated.edges] : generated.edges;

      recordHistorySnapshot(nodesRef.current, edgesRef.current);
      nodesRef.current = mergedNodes;
      edgesRef.current = mergedEdges;
      setNodes(mergedNodes);
      setEdges(mergedEdges);

      // Auto fit the whole generated board into the visible canvas.
      fitViewportToNodes(generated.nodes);
      setGeneratedBlueprint(blueprint);
      setBoardName(blueprint.title || boardName);
      setBoardDescription(blueprint.description || boardDescription);
      saveAndBroadcast(mergedNodes, mergedEdges);
      await brainstormingService.updateBoard(id!, {
        name: blueprint.title || boardName,
        description: blueprint.description || boardDescription,
        nodes: mergedNodes,
        edges: mergedEdges,
      });

      showToast.success('AI brainstorming generated successfully.');
      setShowAiStudio(true);
    } catch (err: any) {
      console.error(err);
      showToast.error(err.message || 'Failed to generate AI brainstorming board.');
    } finally {
      setIsGeneratingBoard(false);
    }
  };

  const handleAddImageClick = () => {
    fileInputRef.current?.click();
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !workspaceId || !id) return;

    setIsUploadingImage(true);
    setUploadProgress({ fileName: file.name, percent: 5 });
    try {
      const originalResult = await storageService.uploadFile(
        file,
        workspaceId,
        `brainstorming/${id}`,
        (percent) => {
          const clamped = Math.max(5, Math.min(82, Math.round(percent * 0.82)));
          setUploadProgress({ fileName: file.name, percent: clamped });
        }
      );

      let previewUrl = originalResult.thumbnail_url || originalResult.url;
      setUploadProgress({ fileName: file.name, percent: 88 });

      const webpPreviewFile = await createWebpThumbnailBlob(file, 400, 0.72);
      if (webpPreviewFile !== file && webpPreviewFile.type === 'image/webp') {
        try {
          const webpResult = await storageService.uploadFile(
            webpPreviewFile,
            workspaceId,
            `brainstorming/${id}/previews`,
            (percent) => {
              const clamped = Math.max(88, Math.min(99, Math.round(88 + percent * 0.11)));
              setUploadProgress({ fileName: file.name, percent: clamped });
            }
          );
          if (webpResult.url) {
            previewUrl = webpResult.url;
          }
        } catch (webpErr) {
          console.warn('WebP preview upload failed, falling back to server thumbnail:', webpErr);
        }
      }

      setUploadProgress({ fileName: file.name, percent: 100 });
      const fullOriginalUrl = originalResult.url;

      if (selectedNodeId) {
        updateNodeData(selectedNodeId, { imageUrl: previewUrl, imageOriginalUrl: fullOriginalUrl });
        showToast.success('Image attached to note!');
      } else {
        const generateId = () => crypto.randomUUID();
        const newNodeId = generateId();

        // If mouse is at 0,0 (e.g. freshly loaded page and using keyboard), put it in center
        let { x, y } = currentMousePos.current;
        const rect = canvasRef.current?.getBoundingClientRect();
        const vp = viewportRef.current;
        if (x === 0 && y === 0) {
          x = (-vp.x + (rect?.width || window.innerWidth) / 2) / vp.zoom;
          y = (-vp.y + (rect?.height || window.innerHeight) / 2) / vp.zoom;
        } else {
          x = (x - (rect?.left || 0) - vp.x) / vp.zoom;
          y = (y - (rect?.top || 0) - vp.y) / vp.zoom;
        }

        const newNode: BrainstormingNode = {
          id: newNodeId,
          type: 'sticky',
          position: { x: x - 100, y: y - 80 },
          data: {
            label: '',
            color: STICKY_COLORS[0],
            width: 240,
            height: 200,
            imageUrl: previewUrl,
            imageOriginalUrl: fullOriginalUrl,
          }
        };

        recordHistorySnapshot(nodesRef.current, edgesRef.current);
        const newNodes = [...nodesRef.current, newNode];
        nodesRef.current = newNodes;
        setNodes(newNodes);
        saveAndBroadcast(newNodes, edgesRef.current);
        setSelectedNodeId(newNodeId);
        showToast.success('Image imported to canvas!');
      }
    } catch (error: any) {
      console.error('Error uploading image:', error);
      showToast.error(error?.message || 'Failed to upload image');
    } finally {
      setIsUploadingImage(false);
      setUploadProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // --- EXPORT & IMPORT ---
  const handleExportJSON = () => {
    try {
      const payload = {
        type: 'mediaflow-brainstorm',
        version: '1.0',
        boardName,
        boardDescription,
        exportedAt: new Date().toISOString(),
        source: {
          aiStudioEnabled: Boolean(apiKey),
          generatedBlueprint: generatedBlueprint ? {
            title: generatedBlueprint.title,
            description: generatedBlueprint.description,
            layout: generatedBlueprint.layout,
            sections: generatedBlueprint.sections.map(section => ({
              title: section.title,
              summary: section.summary,
              featureRef: section.featureRef,
              itemCount: section.items.length,
            }))
          } : null,
        },
        nodes,
        edges
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${boardName.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_export.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast.success('Exported to JSON successfully');
    } catch (e) {
      showToast.error('Failed to export JSON');
    }
  };

  const [pendingImport, setPendingImport] = useState<{ nodes: any[]; edges: any[] } | null>(null);

  const applyImport = (data: { nodes: any[]; edges: any[] }) => {
    // Anti-fail: Validate and sanitize imported nodes to prevent rendering crashes
    const sanitizedNodes: any[] = data.nodes
      .filter((n: any) => n && typeof n === 'object' && n.id)
      .map((n: any) => ({
        id: n.id,
        position: n.position || { x: 0, y: 0 },
        data: n.data || { label: 'Empty Node', type: 'text', width: 200 }
      }));

    const sanitizedEdges: any[] = data.edges
      .filter((e: any) => e && typeof e === 'object' && e.id && e.source && e.target);

    recordHistorySnapshot(nodesRef.current, edgesRef.current);
    nodesRef.current = sanitizedNodes;
    edgesRef.current = sanitizedEdges;
    setNodes(sanitizedNodes);
    setEdges(sanitizedEdges);
    saveAndBroadcast(sanitizedNodes, sanitizedEdges);
    showToast.success('Board imported successfully');
  };

  const handleImportJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const data = JSON.parse(event.target?.result as string);
        if (data.type !== 'mediaflow-brainstorm' || !Array.isArray(data.nodes) || !Array.isArray(data.edges)) {
          showToast.error('Invalid file format. Please upload a valid Brainstorming JSON file.');
          return;
        }
        setPendingImport({ nodes: data.nodes, edges: data.edges });
      } catch (e) {
        showToast.error('Failed to parse JSON file');
      }
    };
    reader.readAsText(file);
    if (fileInputJSONRef.current) fileInputJSONRef.current.value = '';
  };

  const getConnectedNodes = (startNodeId: string) => {
    const connected = new Set<string>();
    const queue = [startNodeId];
    
    while (queue.length > 0) {
      const current = queue.shift()!;
      if (!connected.has(current)) {
        connected.add(current);
        edges.forEach(edge => {
          if (edge.source === current && !connected.has(edge.target)) queue.push(edge.target);
          if (edge.target === current && !connected.has(edge.source)) queue.push(edge.source);
        });
      }
    }
    return connected;
  };

  const handleExportPDF = async (mode: 'all' | 'selected') => {
    if (nodes.length === 0) {
      showToast.error('Board is empty');
      return;
    }

    let targetNodes = nodes;

    if (mode === 'selected') {
      if (!selectedNodeId) {
        showToast.error('Please select a node first to export its connections');
        return;
      }
      const connectedSet = getConnectedNodes(selectedNodeId);
      targetNodes = nodes.filter(n => connectedSet.has(n.id));
    }

    if (targetNodes.length === 0) return;

    setIsExportingPDF(true);
    showToast.success('Preparing PDF... Please wait');

    const originalViewport = { ...viewport };
    const originalSelected = selectedNodeId;

    try {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      targetNodes.forEach(n => {
        if (n.position.x < minX) minX = n.position.x;
        if (n.position.y < minY) minY = n.position.y;
        const w = n.data.width || 200;
        const h = n.data.height ? n.data.height : 200;
        if (n.position.x + w > maxX) maxX = n.position.x + w;
        if (n.position.y + h > maxY) maxY = n.position.y + h;
      });

      const padding = 100;
      minX -= padding;
      minY -= padding;
      maxX += padding;
      maxY += padding;
      const width = maxX - minX;
      const height = Math.max(maxY - minY, 100);

      setSelectedNodeId(null);

      // Hide non-target nodes visually
      const allNodesDOM = document.querySelectorAll('.brainstorming-node');
      allNodesDOM.forEach((el: any) => {
        if (mode === 'selected' && !targetNodes.find(n => n.id === el.dataset.id)) {
          el.style.opacity = '0';
        }
      });
      // Hide non-target edges
      const allEdgesDOM = document.querySelectorAll('.group\\/edge');
      allEdgesDOM.forEach((el: any) => {
         if (mode === 'selected') {
           const source = el.dataset.source;
           const target = el.dataset.target;
           if (!targetNodes.find(n => n.id === source) || !targetNodes.find(n => n.id === target)) {
             el.style.opacity = '0';
           }
         }
      });

      applyViewportLive({ x: -minX, y: -minY, zoom: 1 }, true);
      await new Promise(resolve => setTimeout(resolve, 800)); // wait for DOM to reflect

      const canvasContainer = document.getElementById('brainstorming-canvas-container');
      if (!canvasContainer) throw new Error('Canvas not found');

      const dataUrl = await toJpeg(canvasContainer, {
        width,
        height,
        backgroundColor: '#ffffff',
        pixelRatio: window.devicePixelRatio || 2,
        style: {
          transform: 'none',
        },
        skipFonts: true,
        imagePlaceholder: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
        fetchRequestInit: {
          cache: 'no-cache'
        }
      });

      const pdf = new jsPDF({
        orientation: width > height ? 'landscape' : 'portrait',
        unit: 'px',
        format: [width, height]
      });
      
      pdf.addImage(dataUrl, 'JPEG', 0, 0, width, height);
      pdf.save(`${boardName.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_${mode}.pdf`);

      showToast.success('PDF generated successfully!');
    } catch (err: any) {
      console.error('PDF Export Error:', err);
      showToast.error(`Failed to generate PDF: ${err.message || 'Unknown error'}`);
    } finally {
      // Anti-fail: Guarantee that viewport and opacity are restored even if the export crashes
      applyViewportLive(originalViewport, true);
      setSelectedNodeId(originalSelected);
      const allNodesDOM = document.querySelectorAll('.brainstorming-node');
      allNodesDOM.forEach((el: any) => { el.style.opacity = ''; });
      const allEdgesDOM = document.querySelectorAll('.group\\/edge');
      allEdgesDOM.forEach((el: any) => { el.style.opacity = ''; });
      setIsExportingPDF(false);
    }
  };

  const handleShare = () => {
    setShowShareModal(true);
  };

  const handleChangeShareMode = async (nextMode: 'teams' | 'public') => {
    if (!id || isUpdatingShare || shareMode === nextMode) return;
    setIsUpdatingShare(true);
    try {
      const updated = await brainstormingService.setShareMode(id, nextMode);
      setShareMode(updated);
      showToast.success(
        updated === 'public'
          ? 'Akses Public diaktifkan! Siapa saja dengan link dapat melihat board ini.'
          : 'Akses diubah ke Teams only. Hanya anggota workspace yang dapat membuka board.'
      );
    } catch (err: any) {
      console.error(err);
      showToast.error(err?.message || 'Gagal memperbarui pengaturan share board.');
    } finally {
      setIsUpdatingShare(false);
    }
  };

  const activeShareUrl =
    shareMode === 'public'
      ? `${getPublicAppOrigin()}/share/b/${id}`
      : `${getPublicAppOrigin()}/brainstorming/${id}`;

  const handleCopyShareLink = () => {
    try {
      navigator.clipboard.writeText(activeShareUrl);
    } catch {
      // ignore clipboard errors
    }
    setShareLinkCopied(true);
    setTimeout(() => setShareLinkCopied(false), 2500);
    showToast.success(
      shareMode === 'public' ? 'Public link berhasil disalin!' : 'Teams link berhasil disalin!'
    );
  };

  const handleUndo = useCallback(() => {
    if (isReadOnly) return;
    if (document.activeElement instanceof HTMLElement && document.activeElement.isContentEditable) {
      document.activeElement.blur();
    }
    const result = undoBoardHistory(historyRef.current, {
      nodes: nodesRef.current,
      edges: edgesRef.current,
    });
    if (!result) return;

    historyRef.current = result.nextHistory;
    textEditCoalesceRef.current = null;
    dragSnapshotRef.current = null;
    nodesRef.current = result.snapshot.nodes;
    edgesRef.current = result.snapshot.edges;
    setNodes(result.snapshot.nodes);
    setEdges(result.snapshot.edges);
    setSelectedNodeId((prev) =>
      prev && result.snapshot.nodes.some((n) => n.id === prev) ? prev : null
    );
    syncHistoryCounts();
    saveAndBroadcast(result.snapshot.nodes, result.snapshot.edges);
  }, [isReadOnly, saveAndBroadcast, syncHistoryCounts]);

  const handleRedo = useCallback(() => {
    if (isReadOnly) return;
    if (document.activeElement instanceof HTMLElement && document.activeElement.isContentEditable) {
      document.activeElement.blur();
    }
    const result = redoBoardHistory(historyRef.current, {
      nodes: nodesRef.current,
      edges: edgesRef.current,
    });
    if (!result) return;

    historyRef.current = result.nextHistory;
    textEditCoalesceRef.current = null;
    dragSnapshotRef.current = null;
    nodesRef.current = result.snapshot.nodes;
    edgesRef.current = result.snapshot.edges;
    setNodes(result.snapshot.nodes);
    setEdges(result.snapshot.edges);
    setSelectedNodeId((prev) =>
      prev && result.snapshot.nodes.some((n) => n.id === prev) ? prev : null
    );
    syncHistoryCounts();
    saveAndBroadcast(result.snapshot.nodes, result.snapshot.edges);
  }, [isReadOnly, saveAndBroadcast, syncHistoryCounts]);

  const deleteSelected = () => {
    if (isReadOnly || !selectedNodeId) return;
    recordHistorySnapshot(nodesRef.current, edgesRef.current);
    const newNodes = nodesRef.current.filter(n => n.id !== selectedNodeId);
    const newEdges = edgesRef.current.filter(e => e.source !== selectedNodeId && e.target !== selectedNodeId);
    nodesRef.current = newNodes;
    edgesRef.current = newEdges;
    setNodes(newNodes);
    setEdges(newEdges);
    setSelectedNodeId(null);
    saveAndBroadcast(newNodes, newEdges);
  };

  const deleteEdge = (edgeId: string) => {
    if (isReadOnly) return;
    recordHistorySnapshot(nodesRef.current, edgesRef.current);
    const newEdges = edgesRef.current.filter(e => e.id !== edgeId);
    edgesRef.current = newEdges;
    setEdges(newEdges);
    saveAndBroadcast(nodesRef.current, newEdges);
  };

  // Keyboard shortcuts (Undo/Redo, Escape, Delete/Backspace)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isReadOnly) return;
      const target = e.target as HTMLElement | null;
      const isEditingText = Boolean(
        target && (
          target.isContentEditable ||
          target.closest('[contenteditable="true"]') ||
          ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
        )
      );

      if ((e.metaKey || e.ctrlKey) && !isEditingText) {
        const keyLower = e.key.toLowerCase();
        if (keyLower === 'z') {
          e.preventDefault();
          if (e.shiftKey) {
            handleRedo();
          } else {
            handleUndo();
          }
          return;
        }
        if (keyLower === 'y') {
          e.preventDefault();
          handleRedo();
          return;
        }
      }

      if (!selectedNodeId) return;
      if (e.key === 'Escape') {
        if (isEditingText && document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        } else {
          setSelectedNodeId(null);
        }
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && !isEditingText) {
        e.preventDefault();
        deleteSelected();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isReadOnly, selectedNodeId, handleUndo, handleRedo]);

  const handleGenerateInvite = async () => {
    if (!workspaceId) return;
    setIsGeneratingInvite(true);
    try {
      const created = await inviteService.createInviteLink({
        workspace_id: workspaceId,
        invite_type: 'workspace'
      });
      setInviteLink(`${getPublicAppOrigin()}/invite/${created.token}`);
      showToast.success('Workspace invite link generated!');
    } catch (err) {
      console.error(err);
      showToast.error('Failed to generate invite link. You might need admin privileges.');
    } finally {
      setIsGeneratingInvite(false);
    }
  };

  if (isLoading) {
    return <BoardCanvasSkeleton />;
  }

  if (accessDeniedReason) {
    return (
      <div className="h-full min-h-dvh w-full flex flex-col items-center justify-center bg-[#F8F9FB] dark:bg-slate-950 px-4">
        <div className="bg-white dark:bg-slate-900 p-8 rounded-2xl border border-[#EAECEF] dark:border-slate-800 max-w-md w-full text-center shadow-sm">
          <div className="w-12 h-12 rounded-xl bg-[#FEF2F2] dark:bg-rose-950/50 text-[#B91C1C] flex items-center justify-center mx-auto mb-4">
            <Lock size={22} />
          </div>
          <h2 className="text-[18px] font-bold text-[#14151A] dark:text-white mb-2">
            Akses Board Terbatas
          </h2>
          <p className="text-[13px] text-[#666D7C] dark:text-slate-400 mb-6 leading-relaxed">
            {accessDeniedReason}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => navigate(profile ? '/brainstorming' : '/login')}
              className="h-9 px-4 rounded-lg bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] text-white text-[13px] font-semibold transition-colors cursor-pointer"
            >
              {profile ? 'Kembali ke Brainstorming' : 'Sign In'}
            </button>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="h-9 px-4 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-[#14151A] dark:text-slate-200 text-[13px] font-semibold hover:bg-[#F4F5F7] transition-colors cursor-pointer"
            >
              Beranda
            </button>
          </div>
        </div>
      </div>
    );
  }

  const aiStudioInner = (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900">
      <div className="px-5 py-4 border-b border-[#EAECEF] dark:border-slate-800 flex items-start justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#EEF2FF] dark:bg-indigo-950/40 text-[#4338CA] dark:text-indigo-300 text-[10px] font-bold uppercase tracking-[0.14em] mb-1.5">
            <WandSparkles size={11} />
            AI MIND MAP STUDIO
          </div>
          <h3 className="text-[15px] font-bold text-[#14151A] dark:text-white truncate">Generate Mind Map with AI</h3>
          <p className="text-xs text-[#666D7C] dark:text-slate-400 mt-0.5">
            Turn campaign goals into editable nodes &amp; connectors, or export directly.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAiStudio(false)}
          className="w-8 h-8 rounded-lg border border-[#EAECEF] dark:border-slate-700 text-[#666D7C] hover:text-[#14151A] dark:hover:text-white hover:bg-[#F4F5F7] dark:hover:bg-slate-800 transition-colors flex items-center justify-center shrink-0 cursor-pointer"
          title="Close AI Studio"
        >
          <X size={16} />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
        {!apiKey && (
          <div className="rounded-xl border border-[#FED7AA] bg-[#FFF7ED] dark:bg-amber-950/20 dark:border-amber-900/40 p-3 text-xs text-[#9A3412] dark:text-amber-200">
            AI is not enabled. Add your Gemini API key in Settings &gt; AI to use this generator.
          </div>
        )}

        <div className="space-y-2">
          <label className="text-[11px] font-bold uppercase tracking-wider text-[#667085]">Prompt</label>
          <textarea
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            rows={4}
            className="w-full resize-none rounded-xl border border-[#EAECEF] dark:border-slate-700 bg-[#F8F9FB] dark:bg-slate-800/70 px-3.5 py-2.5 text-[13px] text-[#14151A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7C6AF2]"
            placeholder="Describe the brainstorming you want to build..."
          />
          <div className="flex flex-wrap gap-1.5">
            {[
              { label: 'Peta Produk', value: 'Buat brainstorming board untuk meningkatkan pengalaman aplikasi, dikelompokkan berdasarkan fitur yang sudah ada dan alur pengguna.' },
              { label: 'Alur Mobile', value: 'Buat brainstorming board yang fokus ke pengalaman mobile, jarak elemen, navigasi, dan aksesibilitas.' },
              { label: 'Rencana Campaign', value: 'Buat board perencanaan campaign yang memakai fitur aplikasi untuk mengatur produksi konten, approval, dan publishing.' },
              { label: 'Audit Fitur', value: 'Rancang board yang meninjau tiap fitur yang sudah ada, menemukan gap, dan memberi usulan perbaikan yang praktis.' },
            ].map(preset => (
              <button
                key={preset.label}
                type="button"
                onClick={() => setAiPrompt(preset.value)}
                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 text-[#666D7C] dark:text-slate-300 hover:text-[#14151A] hover:border-[#C7D2FE] transition-colors cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <label className="space-y-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#667085]">Layout</span>
            <CustomSelect
              value={aiLayout}
              onChange={(e) => setAiLayout(e.target.value as 'columns' | 'radial' | 'swimlane')}
              className="w-full rounded-xl border border-[#EAECEF] dark:border-slate-700 bg-[#F8F9FB] dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-[#14151A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7C6AF2]"
            >
              <option value="columns">Columns</option>
              <option value="radial">Radial</option>
              <option value="swimlane">Swimlane</option>
            </CustomSelect>
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#667085]">Action</span>
            <CustomSelect
              value={aiMode}
              onChange={(e) => setAiMode(e.target.value as 'replace' | 'append')}
              className="w-full rounded-xl border border-[#EAECEF] dark:border-slate-700 bg-[#F8F9FB] dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-[#14151A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7C6AF2]"
            >
              <option value="replace">Replace board</option>
              <option value="append">Append nodes</option>
            </CustomSelect>
          </label>
        </div>

        <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-[#F8F9FB] dark:bg-slate-900/60 p-3.5">
          <div className="flex items-center justify-between gap-2 mb-2">
            <h4 className="text-xs font-bold text-[#14151A] dark:text-white">Workspace Feature Catalog</h4>
            <span className="text-[10px] font-semibold text-[#667085]">Synced</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {BRAINSTORM_FEATURE_CATALOG.slice(0, 10).map(feature => (
              <span
                key={feature.id}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 text-[11px] font-medium text-[#666D7C] dark:text-slate-300"
              >
                <LayoutGrid size={10} className="text-[#7C6AF2]" />
                {feature.label}
              </span>
            ))}
          </div>
        </div>

        <div>
          <h4 className="text-xs font-bold text-[#14151A] dark:text-white mb-2">Board Blueprint Preview</h4>
          {generatedBlueprint ? (
            <div className="rounded-xl border border-[#EAECEF] dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#14151A] dark:text-white truncate">{generatedBlueprint.title}</p>
                  <p className="text-[11px] text-[#666D7C] dark:text-slate-400 line-clamp-2">{generatedBlueprint.description}</p>
                </div>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EEF2FF] text-[#4338CA] text-[10px] font-bold uppercase shrink-0">
                  {generatedBlueprint.layout}
                </span>
              </div>
              <div className="space-y-2">
                {generatedBlueprint.sections.map((section, index) => (
                  <div key={`${section.title}-${index}`} className="rounded-lg border border-[#EAECEF] dark:border-slate-800 p-2.5 bg-[#FAFAFB] dark:bg-slate-950/40">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-[#14151A] dark:text-white truncate">{section.title}</p>
                      <span className="text-[10px] font-semibold text-[#667085] shrink-0">{section.items.length} items</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[#EAECEF] dark:border-slate-800 p-4 text-xs text-[#666D7C] dark:text-slate-400 bg-[#FAFAFB] dark:bg-slate-900/70">
              Generate a board to preview AI-grouped sections and connected child nodes.
            </div>
          )}
        </div>
      </div>

      <div className="p-4 border-t border-[#EAECEF] dark:border-slate-800 bg-[#FAFAFB] dark:bg-slate-950/40 space-y-2.5 shrink-0">
        <button
          type="button"
          onClick={handleGenerateBrainstormingBoard}
          disabled={isGeneratingBoard}
          className="w-full h-10 rounded-xl bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] dark:hover:bg-[#6D5AE6] text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 disabled:cursor-wait cursor-pointer"
        >
          {isGeneratingBoard ? <Loader2 size={15} className="animate-spin" /> : <WandSparkles size={15} />}
          {isGeneratingBoard ? 'Generating...' : aiMode === 'append' ? 'Append Nodes to Canvas' : 'Generate & Sync Canvas'}
        </button>
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={handleExportJSON}
            className="inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-[#666D7C] dark:text-slate-300 hover:text-[#14151A] transition-colors cursor-pointer"
          >
            <FileJson size={13} /> JSON
          </button>
          <button
            type="button"
            onClick={() => handleExportPDF('all')}
            className="inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-[#666D7C] dark:text-slate-300 hover:text-[#14151A] transition-colors cursor-pointer"
          >
            <FileText size={13} /> PDF (All)
          </button>
          <button
            type="button"
            onClick={() => handleExportPDF('selected')}
            disabled={!selectedNodeId}
            className="inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-[#666D7C] dark:text-slate-300 hover:text-[#14151A] transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
          >
            <Send size={13} /> Branch
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div ref={boardContainerRef} className="flex flex-col h-full w-full relative overflow-hidden touch-none overscroll-none bg-[#FAFAFB] dark:bg-slate-950">
      {/* Image Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in"
          onClick={() => setLightboxUrl(null)}
        >
          <div className="relative max-w-5xl w-full max-h-dvh flex items-center justify-center" onClick={e => e.stopPropagation()}>
            <img
              src={lightboxUrl}
              alt="Preview"
              className="max-w-full max-h-[90dvh] object-contain rounded-lg shadow-2xl"
            />
            <div className="absolute -top-12 right-0 flex items-center gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  downloadFullImage(lightboxUrl);
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white/90 hover:text-white bg-black/50 hover:bg-black/75 rounded-full transition-colors backdrop-blur-md cursor-pointer"
                title="Unduh Ukuran Penuh"
              >
                <Download size={15} />
                <span>Unduh Ukuran Penuh</span>
              </button>
              <button type="button"
                onClick={() => setLightboxUrl(null)}
                className="p-2 text-white/70 hover:text-white bg-black/40 hover:bg-black/60 rounded-full transition-colors backdrop-blur-md cursor-pointer"
                title="Close Preview"
              >
                <X size={24} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top Navigation Bar */}
      {!isFullscreen && (
        <div className="h-[58px] bg-white dark:bg-slate-900 border-b border-[#EAECEF] dark:border-slate-800 flex items-center justify-between px-4 sm:px-6 shrink-0 z-40">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => navigate('/brainstorming')}
              className="w-8 h-8 flex items-center justify-center hover:bg-[#F4F5F7] dark:hover:bg-white/10 rounded-lg text-[#666D7C] dark:text-slate-400 transition-colors cursor-pointer shrink-0"
              title="Back to Brainstorming"
            >
              <ArrowLeft size={16} />
            </button>
            <div className="hidden md:flex items-center gap-1.5 text-[13px] font-medium text-[#666D7C] dark:text-slate-400 shrink-0">
              <Folder size={14} className="text-[#667085]" />
              <span>Brainstorming</span>
              <ChevronRight size={13} className="text-[#667085]" />
            </div>
            <h1 className="font-semibold text-[14px] sm:text-[15px] text-[#14151A] dark:text-white tracking-tight truncate max-w-[150px] sm:max-w-[280px] lg:max-w-md">
              {boardName}
            </h1>
            {isReadOnly ? (
              <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#F4F1FE] text-[#7C6AF2] dark:bg-indigo-950/60 dark:text-indigo-300 shrink-0">
                <Globe size={11} /> Public Read-Only
              </span>
            ) : isSaving ? (
              <span className="hidden sm:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#F4F5F7] dark:bg-slate-800 text-[#666D7C] dark:text-slate-300 shrink-0">
                <Loader2 size={10} className="animate-spin text-[#7C6AF2]" /> Saving
              </span>
            ) : (
              <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#DCFCE7] text-[#15803D] dark:bg-emerald-950/50 dark:text-emerald-300 shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A]" /> Synced
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isReadOnly && (
              <>
                <button type="button" onClick={() => setShowUsersModal(true)} className="hidden sm:flex items-center gap-1.5 hover:bg-[#F4F5F7] dark:hover:bg-white/10 p-1 rounded-lg transition-colors cursor-pointer">
                  <div className="flex -space-x-1.5">
                    {activeUsers.length === 0 ? (
                      <div className="w-7 h-7 rounded-full ring-2 ring-white dark:ring-slate-900 bg-[#EEF2FF] text-[#4338CA] flex items-center justify-center text-[11px] font-bold">
                        {profile?.full_name?.charAt(0) || 'Y'}
                      </div>
                    ) : activeUsers.map((u, i) => (
                      <div key={i} title={u.name} className="w-7 h-7 rounded-full ring-2 ring-white dark:ring-slate-900 bg-[#EEF2FF] text-[#4338CA] flex items-center justify-center text-[11px] font-bold overflow-hidden">
                        {u.avatar ? <img src={u.avatar} alt="avatar" className="w-full h-full object-cover" /> : u.name?.charAt(0)}
                      </div>
                    ))}
                  </div>
                </button>
                <div className="hidden sm:block w-px h-4 bg-[#EAECEF] dark:bg-slate-700 mx-0.5" />
              </>
            )}
            {/* Export/Import Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setShowExportMenu(!showExportMenu); }}
                aria-label="Export or Import Board"
                title="Export / Import"
                className="w-[34px] h-[34px] flex items-center justify-center bg-white dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 hover:bg-[#F4F5F7] dark:hover:bg-slate-700 rounded-lg text-[#14151A] dark:text-slate-300 transition-colors cursor-pointer"
              >
                <Download size={15} />
              </button>
              {showExportMenu && (
                <div className="absolute top-full right-0 mt-2 w-48 bg-white dark:bg-slate-900 rounded-xl shadow-lg border border-[#EAECEF] dark:border-slate-800 py-1.5 z-50">
                  <button type="button" onClick={() => { handleExportJSON(); setShowExportMenu(false); }} className="w-full text-left px-4 py-2 text-sm text-[#14151A] dark:text-slate-300 hover:bg-[#F8F9FB] dark:hover:bg-slate-800 flex items-center gap-2">
                    <FileJson size={14} /> Export to JSON
                  </button>
                  {!isReadOnly && (
                    <button type="button" onClick={() => { fileInputJSONRef.current?.click(); setShowExportMenu(false); }} className="w-full text-left px-4 py-2 text-sm text-[#14151A] dark:text-slate-300 hover:bg-[#F8F9FB] dark:hover:bg-slate-800 flex items-center gap-2 border-b border-[#EAECEF] dark:border-slate-800/50">
                      <Upload size={14} /> Import from JSON
                    </button>
                  )}
                  <button type="button" onClick={() => { handleExportPDF('all'); setShowExportMenu(false); }} disabled={isExportingPDF} className="w-full text-left px-4 py-2 text-sm text-[#14151A] dark:text-slate-300 hover:bg-[#F8F9FB] dark:hover:bg-slate-800 flex items-center gap-2">
                    <FileText size={14} /> Export PDF (All)
                  </button>
                  {!isReadOnly && (
                    <button type="button" onClick={() => { handleExportPDF('selected'); setShowExportMenu(false); }} disabled={isExportingPDF || !selectedNodeId} className="w-full text-left px-4 py-2 text-sm text-[#14151A] dark:text-slate-300 hover:bg-[#F8F9FB] dark:hover:bg-slate-800 flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed" title="Select a node first to export its connections">
                      <FileText size={14} /> Export PDF (Branch)
                    </button>
                  )}
                </div>
              )}
            </div>
            {!isReadOnly ? (
              <>
                <button
                  type="button"
                  onClick={handleAutoLayout}
                  disabled={nodes.length === 0}
                  aria-label="Rapikan Tata Letak Otomatis"
                  title="Rapikan Tata Letak Otomatis"
                  className="w-[34px] h-[34px] flex items-center justify-center bg-white dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 hover:bg-[#F4F5F7] dark:hover:bg-slate-700 text-[#14151A] dark:text-slate-200 rounded-lg transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <LayoutGrid size={15} className="text-[#7C6AF2]" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowAiStudio(prev => !prev)}
                  aria-label="Toggle AI Studio"
                  title="AI Studio"
                  className={`w-[34px] h-[34px] flex items-center justify-center border rounded-lg transition-colors cursor-pointer ${
                    showAiStudio
                      ? 'bg-[#EEF2FF] border-[#C7D2FE] text-[#4338CA] dark:bg-indigo-950/60 dark:border-indigo-700 dark:text-indigo-200'
                      : 'bg-white dark:bg-slate-800 border-[#EAECEF] dark:border-slate-700 hover:bg-[#F4F5F7] text-[#14151A] dark:text-slate-200'
                  }`}
                >
                  <Sparkles size={15} className={showAiStudio ? 'text-[#4F46E5]' : 'text-[#7C6AF2]'} />
                </button>
                <button
                  type="button"
                  onClick={handleShare}
                  aria-label="Share Board"
                  title="Share Board"
                  className="w-[34px] h-[34px] flex items-center justify-center bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] text-white rounded-lg transition-colors cursor-pointer"
                >
                  {shareMode === 'public' ? <Globe size={15} /> : <Share2 size={15} />}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => navigate(profile ? '/brainstorming' : '/login')}
                className="h-[34px] flex items-center gap-1.5 px-3 sm:px-3.5 bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] text-white rounded-lg text-[12.5px] font-semibold transition-colors cursor-pointer"
              >
                {profile ? 'Open Workspace' : 'Sign In'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Hidden File Input for JSON */}
      <input type="file" accept=".json" ref={fileInputJSONRef} className="hidden" onChange={handleImportJSON} />

      {/* Board + AI Studio Split Workspace */}
      <div className="flex-1 flex min-h-0 relative w-full overflow-hidden">
        {/* Infinite Mind Map Canvas */}
        <div className="flex-1 min-w-0 h-full relative overflow-hidden">
          {/* Floating Left Tool Dock (Desktop) & Bottom Dock (Mobile) — Editor only */}
          {!isReadOnly && (
          <div className="absolute bottom-3 sm:bottom-auto sm:top-5 left-1/2 -translate-x-1/2 sm:translate-x-0 sm:left-5 z-30 flex flex-row sm:flex-col gap-2 sm:gap-2 items-center max-w-[calc(100vw-24px)] sm:w-[54px] overflow-x-auto no-scrollbar bg-white dark:bg-slate-900 rounded-[14px] border border-[#EAECEF] dark:border-slate-800 shadow-[0_6px_20px_rgba(15,23,42,0.07)] px-2.5 py-2 sm:py-3 sm:px-2">
            <button
              type="button"
              onClick={() => setTool('select')}
              className={`w-9 h-9 rounded-[9px] transition-colors flex items-center justify-center shrink-0 cursor-pointer ${tool === 'select' ? 'bg-[#18181B] text-white dark:bg-[#7C6AF2]' : 'bg-white dark:bg-slate-900 text-[#666D7C] dark:text-slate-400 hover:bg-[#F4F5F7] dark:hover:bg-white/10 hover:text-[#14151A]'}`}
              title="Select & Move (V)"
            >
              <MousePointer2 size={16} strokeWidth={2.2} />
            </button>
            <button
              type="button"
              onClick={() => setTool('pan')}
              className={`w-9 h-9 rounded-[9px] transition-colors flex items-center justify-center shrink-0 cursor-pointer ${tool === 'pan' ? 'bg-[#18181B] text-white dark:bg-[#7C6AF2]' : 'bg-white dark:bg-slate-900 text-[#666D7C] dark:text-slate-400 hover:bg-[#F4F5F7] dark:hover:bg-white/10 hover:text-[#14151A]'}`}
              title="Pan Canvas (H)"
            >
              <Hand size={16} strokeWidth={2.2} />
            </button>
            <button
              type="button"
              onClick={() => setTool(prev => prev === 'connect' ? 'select' : 'connect')}
              className={`w-9 h-9 rounded-[9px] transition-colors flex items-center justify-center shrink-0 cursor-pointer ${tool === 'connect' ? 'bg-[#18181B] text-white dark:bg-[#7C6AF2]' : 'bg-white dark:bg-slate-900 text-[#666D7C] dark:text-slate-400 hover:bg-[#F4F5F7] dark:hover:bg-white/10 hover:text-[#14151A]'}`}
              title="Connect Nodes"
            >
              <Link2 size={16} strokeWidth={2.2} />
            </button>
            <button
              type="button"
              onClick={handleAddImageClick}
              disabled={isUploadingImage}
              className={`w-9 h-9 rounded-[9px] transition-colors flex items-center justify-center shrink-0 text-[#666D7C] dark:text-slate-400 hover:bg-[#F4F5F7] dark:hover:bg-white/10 hover:text-[#14151A] cursor-pointer ${isUploadingImage ? 'bg-[#F0EDFE] dark:bg-[#7C6AF2]/15 text-[#7C6AF2] cursor-wait' : ''}`}
              title={uploadProgress ? `Uploading ${uploadProgress.fileName} (${uploadProgress.percent}%)` : 'Upload Image'}
            >
              {isUploadingImage ? (
                uploadProgress ? (
                  <span className="text-[10px] font-bold tabular-nums tracking-tight text-[#7C6AF2]">
                    {uploadProgress.percent}%
                  </span>
                ) : (
                  <Loader2 size={16} className="animate-spin" />
                )
              ) : (
                <ImageIcon size={16} strokeWidth={2.2} />
              )}
            </button>
            <input
              type="file"
              accept="image/*"
              ref={fileInputRef}
              onChange={handleImageUpload}
              className="hidden"
            />

            <div className="w-px h-6 sm:w-7 sm:h-px bg-[#EAECEF] dark:bg-slate-700/60 shrink-0 my-0.5" />

            <div className="hidden sm:block text-[8.5px] font-bold uppercase tracking-[0.12em] text-[#667085] select-none">
              NOTES
            </div>

            <div className="flex flex-row sm:flex-col gap-1.5 sm:gap-2 items-center shrink-0">
              {STICKY_THEMES.map((theme, i) => (
                <button
                  type="button"
                  key={i}
                  onClick={() => addNode(theme.className)}
                  className="w-[26px] h-[26px] rounded-[7px] border-[1.5px] border-white dark:border-slate-900 shadow-xs hover:scale-110 active:scale-95 transition-transform shrink-0 cursor-pointer"
                  style={{ backgroundColor: theme.swatch }}
                  title="Add Sticky Note"
                />
              ))}
            </div>

            {selectedNodeId && (
              <>
                <div className="w-px h-6 sm:w-7 sm:h-px bg-[#EAECEF] dark:bg-slate-700/60 shrink-0" />
                <button
                  type="button"
                  onClick={deleteSelected}
                  className="w-9 h-9 rounded-[9px] transition-colors flex items-center justify-center shrink-0 text-[#EF4444] hover:bg-rose-50 dark:hover:bg-rose-900/20 cursor-pointer"
                  title="Delete Selected Node (Delete / Backspace)"
                >
                  <Trash2 size={16} strokeWidth={2.2} />
                </button>
              </>
            )}
          </div>
          )}

          {uploadProgress && (
            <div
              role="status"
              aria-live="polite"
              className="absolute top-14 sm:top-5 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-32px)] max-w-[320px] bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-3.5 py-2.5 rounded-[12px] border border-[#EAECEF] dark:border-slate-800 shadow-[0_8px_24px_rgba(15,23,42,0.10)]"
            >
              <div className="flex items-center justify-between gap-2.5 mb-1.5">
                <div className="flex items-center gap-2 min-w-0">
                  <Loader2 size={14} className="animate-spin text-[#7C6AF2] shrink-0" />
                  <span className="text-[12px] font-semibold text-[#14151A] dark:text-slate-100 truncate">
                    Mengunggah {uploadProgress.fileName}
                  </span>
                </div>
                <span className="text-[12px] font-bold tabular-nums text-[#7C6AF2] shrink-0">
                  {uploadProgress.percent}%
                </span>
              </div>
              <div className="w-full h-1.5 bg-[#EAECEF] dark:bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#7C6AF2] rounded-full transition-all duration-150 ease-out"
                  style={{ width: `${uploadProgress.percent}%` }}
                />
              </div>
            </div>
          )}

          {/* Bottom Undo/Redo, Zoom & Fullscreen Controls */}
          <div className="absolute top-3 right-3 sm:top-auto sm:right-auto sm:bottom-5 sm:left-1/2 sm:-translate-x-1/2 z-30 max-w-[calc(100vw-24px)]">
            <div className="bg-white dark:bg-slate-900 px-2 py-1.5 rounded-[11px] border border-[#EAECEF] dark:border-slate-800 shadow-[0_4px_14px_rgba(15,23,42,0.06)] flex items-center gap-1 overflow-x-auto no-scrollbar">
              {!isReadOnly && (
                <>
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={!canUndo}
                    aria-label="Undo"
                    title="Undo (Ctrl/⌘+Z)"
                    className="p-1.5 rounded-lg text-[#666D7C] dark:text-slate-300 hover:bg-[#F4F5F7] dark:hover:bg-white/10 hover:text-[#14151A] transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed shrink-0"
                  >
                    <Undo2 size={15} strokeWidth={2.2} />
                  </button>
                  <button
                    type="button"
                    onClick={handleRedo}
                    disabled={!canRedo}
                    aria-label="Redo"
                    title="Redo (Ctrl/⌘+Shift+Z)"
                    className="p-1.5 rounded-lg text-[#666D7C] dark:text-slate-300 hover:bg-[#F4F5F7] dark:hover:bg-white/10 hover:text-[#14151A] transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed shrink-0"
                  >
                    <Redo2 size={15} strokeWidth={2.2} />
                  </button>
                  <div className="w-px h-4 bg-[#EAECEF] dark:bg-slate-700 mx-0.5 shrink-0" />
                </>
              )}
              <button
                type="button"
                onClick={() => zoomAtClientPoint(z => z / 1.2)}
                className="p-1.5 rounded-lg text-[#666D7C] dark:text-slate-300 hover:bg-[#F4F5F7] dark:hover:bg-white/10 hover:text-[#14151A] transition-colors cursor-pointer"
                title="Zoom Out"
              >
                <ZoomOut size={15} strokeWidth={2.2} />
              </button>
              <button
                type="button"
                onClick={() => zoomAtClientPoint(1)}
                className="px-2 py-1 text-[11.5px] font-semibold text-[#14151A] dark:text-slate-200 min-w-[3.2rem] text-center hover:bg-[#F4F5F7] dark:hover:bg-white/10 rounded-lg transition-colors cursor-pointer tabular-nums"
                title="Reset Zoom (100%)"
              >
                <span ref={zoomLabelRef}>{Math.round(viewport.zoom * 100)}%</span>
              </button>
              <button
                type="button"
                onClick={() => zoomAtClientPoint(z => z * 1.2)}
                className="p-1.5 rounded-lg text-[#666D7C] dark:text-slate-300 hover:bg-[#F4F5F7] dark:hover:bg-white/10 hover:text-[#14151A] transition-colors cursor-pointer"
                title="Zoom In"
              >
                <ZoomIn size={15} strokeWidth={2.2} />
              </button>
              <div className="w-px h-4 bg-[#EAECEF] dark:bg-slate-700 mx-0.5 shrink-0" />
              <button
                type="button"
                onClick={toggleFullscreen}
                className="p-1.5 rounded-lg text-[#666D7C] dark:text-slate-300 hover:bg-[#F4F5F7] dark:hover:bg-white/10 hover:text-[#14151A] transition-colors cursor-pointer"
                title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
              >
                {isFullscreen ? <Minimize size={15} strokeWidth={2.2} /> : <Maximize size={15} strokeWidth={2.2} />}
              </button>
            </div>
          </div>

          {/* Interactive Canvas Surface */}
          <div
            id="brainstorming-canvas-container"
            ref={canvasRef}
            className={`w-full h-full relative outline-none touch-none bg-[#FAFAFB] dark:bg-slate-950 ${tool === 'pan' ? 'cursor-grab' : tool === 'connect' ? 'cursor-crosshair' : 'cursor-default'}`}
            onWheel={handleWheel}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
          >
            {/* Subtle Micro Dot Grid */}
            <div
              ref={gridLayerRef}
              className="absolute inset-0 pointer-events-none opacity-65 dark:opacity-25"
              style={{
                backgroundImage: 'radial-gradient(circle, rgba(148, 163, 184, 0.36) 1px, transparent 1px)',
                backgroundSize: `${24 * viewport.zoom}px ${24 * viewport.zoom}px`,
                backgroundPosition: `${viewport.x}px ${viewport.y}px`
              }}
            />

            {/* Transform Layer */}
            <div
              ref={transformLayerRef}
              className="absolute top-0 left-0 w-full h-full origin-top-left"
              style={{ transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`, willChange: 'transform' }}
            >
              {/* Edges Layer */}
              <svg className="absolute top-0 left-0 pointer-events-none overflow-visible z-[5]" style={{ width: 1, height: 1 }}>
                {Array.isArray(edges) && edges.map(edge => {
                  const sourceNode = nodeMap.get(edge.source) || null;
                  const targetNode = nodeMap.get(edge.target) || null;
                  if (!sourceNode || !targetNode || !sourceNode.position || !targetNode.position) return null;

                  const geom = getEdgeGeometry(getNodeBox(sourceNode), getNodeBox(targetNode));
                  const isHighlighted = selectedNodeId === edge.source || selectedNodeId === edge.target;
                  const strokeColor = isHighlighted ? '#4F46E5' : '#7C6AF2';

                  return (
                    <g key={edge.id} className="group/edge" data-source={edge.source} data-target={edge.target}>
                      <path
                        d={geom.path}
                        stroke="transparent"
                        strokeWidth={20}
                        fill="none"
                        className={isReadOnly ? 'pointer-events-none' : 'cursor-pointer pointer-events-auto'}
                        onPointerDown={(e) => { if (!isReadOnly) e.stopPropagation(); }}
                        onClick={(e) => { if (!isReadOnly) { e.stopPropagation(); deleteEdge(edge.id); } }}
                      >
                        <title>Click to disconnect</title>
                      </path>
                      <path
                        d={geom.path}
                        stroke={strokeColor}
                        strokeWidth={isHighlighted ? 2.5 : 2}
                        strokeLinecap="round"
                        fill="none"
                        className="transition-colors duration-150 group-hover/edge:stroke-[#EF4444] pointer-events-none"
                      />
                      <circle
                        cx={geom.sx}
                        cy={geom.sy}
                        r={4}
                        fill="#FFFFFF"
                        stroke={strokeColor}
                        strokeWidth={2}
                        className="transition-colors duration-150 group-hover/edge:stroke-[#EF4444] dark:fill-slate-900 pointer-events-none"
                      />
                      <circle
                        cx={geom.tx}
                        cy={geom.ty}
                        r={4}
                        fill="#FFFFFF"
                        stroke={strokeColor}
                        strokeWidth={2}
                        className="transition-colors duration-150 group-hover/edge:stroke-[#EF4444] dark:fill-slate-900 pointer-events-none"
                      />
                    </g>
                  );
                })}

                {/* Active connection preview line */}
                {connectingFrom.current && currentMousePos.current && (
                  (() => {
                    const sourceNode = nodeMap.get(connectingFrom.current!) || null;
                    if (!sourceNode || !sourceNode.position) return null;
                    const d = getPreviewEdgeGeometry(getNodeBox(sourceNode), currentMousePos.current.x, currentMousePos.current.y);

                    return (
                      <g className="pointer-events-none">
                        <path
                          d={d}
                          stroke="#7C6AF2"
                          strokeWidth={2}
                          strokeLinecap="round"
                          fill="none"
                          strokeDasharray="6,4"
                          className="opacity-90"
                        />
                        <circle
                          cx={currentMousePos.current.x}
                          cy={currentMousePos.current.y}
                          r={4}
                          fill="#FFFFFF"
                          stroke="#7C6AF2"
                          strokeWidth={2}
                        />
                      </g>
                    );
                  })()
                )}
              </svg>

              {/* Nodes Layer */}
              {Array.isArray(nodes) && nodes.map(node => {
                if (!node || !node.position || !node.data) return null;
                const nodeKind = node.data.kind || 'idea';
                const isAiNode = node.data.source === 'ai';
                const surface = getNodeSurfaceStyle(node);
                const nodeBox = getNodeBox(node);
                const isCardVisible = isExportingPDF || isBoxInViewportBounds(nodeBox, viewport, canvasSize);

                return (
                  <div
                    key={node.id}
                    data-id={node.id}
                    onPointerDown={(e) => handleNodePointerDown(e, node.id)}
                    className={`brainstorming-node absolute group flex flex-col gap-1.5 p-3.5 rounded-xl border-[1.5px] overflow-visible
                      ${selectedNodeId === node.id ? 'ring-2 ring-[#7C6AF2] ring-offset-2 ring-offset-[#FAFAFB] dark:ring-offset-slate-950 z-50' : 'z-10 hover:z-20'}
                      ${tool === 'connect' ? 'cursor-crosshair' : ''}`}
                    style={{
                      left: node.position.x || 0,
                      top: node.position.y || 0,
                      width: `${node.data.width || 220}px`,
                      height: node.data.height ? `${node.data.height}px` : 'max-content',
                      minHeight: 'max-content',
                      backgroundColor: surface.bg,
                      borderColor: selectedNodeId === node.id ? '#7C6AF2' : surface.border,
                      boxShadow: isPanning ? 'none' : surface.shadow,
                      contain: 'layout style',
                      transition: isDraggingNode.current === node.id || isPanning ? 'none' : 'box-shadow 0.15s ease-out',
                    }}
                  >
                    {/* Resize Handles (Visible when selected) */}
                    {!isReadOnly && selectedNodeId === node.id && (
                      <>
                        <div className="absolute top-1/2 -left-1.5 -translate-y-1/2 w-3 h-3 bg-white border-2 border-[#7C6AF2] cursor-col-resize z-40 rounded-sm" onPointerDown={e => handleResizeDown(e, node.id, 'left')} />
                        <div className="absolute top-1/2 -right-1.5 -translate-y-1/2 w-3 h-3 bg-white border-2 border-[#7C6AF2] cursor-col-resize z-40 rounded-sm" onPointerDown={e => handleResizeDown(e, node.id, 'right')} />
                        <div className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-3 h-3 bg-white border-2 border-[#7C6AF2] cursor-row-resize z-40 rounded-sm" onPointerDown={e => handleResizeDown(e, node.id, 'top')} />
                        <div className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-3 h-3 bg-white border-2 border-[#7C6AF2] cursor-row-resize z-40 rounded-sm" onPointerDown={e => handleResizeDown(e, node.id, 'bottom')} />
                      </>
                    )}

                    {!isReadOnly && (
                      <>
                        {/* Edge & corner resize hit targets */}
                        <div className="absolute left-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-[#7C6AF2]/15 z-30" onPointerDown={e => handleResizeDown(e, node.id, 'left')} />
                        <div className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-[#7C6AF2]/15 z-30" onPointerDown={e => handleResizeDown(e, node.id, 'right')} />
                        <div className="absolute left-0 right-0 top-0 h-2 cursor-row-resize hover:bg-[#7C6AF2]/15 z-30" onPointerDown={e => handleResizeDown(e, node.id, 'top')} />
                        <div className="absolute left-0 right-0 bottom-0 h-2 cursor-row-resize hover:bg-[#7C6AF2]/15 z-30" onPointerDown={e => handleResizeDown(e, node.id, 'bottom')} />

                        <div className="absolute top-0 left-0 w-3 h-3 cursor-nwse-resize z-40" onPointerDown={e => handleResizeDown(e, node.id, 'top-left')} />
                        <div className="absolute top-0 right-0 w-3 h-3 cursor-nesw-resize z-40" onPointerDown={e => handleResizeDown(e, node.id, 'top-right')} />
                        <div className="absolute bottom-0 left-0 w-3 h-3 cursor-nesw-resize z-40" onPointerDown={e => handleResizeDown(e, node.id, 'bottom-left')} />
                        <div className="absolute bottom-0 right-0 w-3 h-3 cursor-nwse-resize z-40" onPointerDown={e => handleResizeDown(e, node.id, 'bottom-right')} />

                        {/* Connection port handles (show on hover/select/connect) */}
                        {(['top', 'bottom', 'left', 'right'] as const).map(side => {
                          const posClass =
                            side === 'top' ? '-top-3.5 left-1/2 -translate-x-1/2' :
                            side === 'bottom' ? '-bottom-3.5 left-1/2 -translate-x-1/2' :
                            side === 'left' ? 'top-1/2 -left-3.5 -translate-y-1/2' :
                            'top-1/2 -right-3.5 -translate-y-1/2';
                          return (
                            <div
                              key={side}
                              className={`absolute ${posClass} w-7 h-7 rounded-full flex items-center justify-center cursor-crosshair transition-opacity z-20 ${selectedNodeId === node.id || tool === 'connect' ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}
                              onPointerDown={e => handleConnectionDotDown(e, node.id)}
                            >
                              <div className="w-2.5 h-2.5 rounded-full bg-white border-2 border-[#7C6AF2] shadow-xs pointer-events-none" />
                            </div>
                          );
                        })}

                        {/* Subtle top drag grip */}
                        <div className="absolute top-0 left-0 w-full h-4 cursor-grab active:cursor-grabbing flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity z-20">
                          <div className={`w-7 h-1 rounded-full ${nodeKind === 'root' ? 'bg-white/25' : 'bg-slate-400/35'}`} />
                        </div>
                      </>
                    )}

                    {/* Selected Node Floating Toolbar */}
                    {!isReadOnly && selectedNodeId === node.id && (
                      <div
                        className="absolute -top-13 left-1/2 -translate-x-1/2 bg-white dark:bg-slate-900 px-2.5 py-1.5 rounded-xl shadow-[0_8px_24px_rgba(15,23,42,0.12)] border border-[#EAECEF] dark:border-slate-800 flex items-center gap-1.5 z-50 cursor-default"
                        onPointerDown={e => e.stopPropagation()}
                      >
                        <div className="flex gap-1 border-r border-[#EAECEF] dark:border-slate-700 pr-2 items-center">
                          {STICKY_THEMES.map(theme => (
                            <button
                              type="button"
                              key={theme.className}
                              onClick={() => updateNodeData(node.id, { color: theme.className })}
                              className={`w-5 h-5 rounded-md border border-black/10 transition-transform hover:scale-110 shrink-0 cursor-pointer ${resolveStickyColor(node.data.color) === theme.className ? 'ring-2 ring-offset-1 ring-[#7C6AF2]' : ''}`}
                              style={{ backgroundColor: theme.swatch }}
                            />
                          ))}
                          <label className={`w-6 h-6 rounded-md border border-[#EAECEF] dark:border-slate-700 bg-[#F8F9FB] dark:bg-slate-800 transition-transform hover:scale-110 cursor-pointer shrink-0 flex items-center justify-center overflow-hidden relative ${node.data.color?.startsWith('#') ? 'ring-2 ring-offset-1 ring-[#7C6AF2]' : ''}`} title="Custom Hex Color">
                            <Palette size={12} className="text-[#666D7C]" />
                            <input
                              type="color"
                              value={node.data.color?.startsWith('#') ? node.data.color : '#ffffff'}
                              onChange={(e) => updateNodeData(node.id, { color: e.target.value })}
                              className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                            />
                          </label>
                        </div>
                        <button
                          type="button"
                          onClick={() => updateNodeData(node.id, { fontWeight: node.data.fontWeight === 'bold' ? 'normal' : 'bold' })}
                          className={`p-1.5 rounded-lg transition-colors flex items-center justify-center cursor-pointer ${node.data.fontWeight === 'bold' ? 'bg-[#F4F5F7] text-[#14151A] dark:bg-slate-700 dark:text-white' : 'text-[#666D7C] hover:bg-[#F4F5F7] dark:hover:bg-slate-800'}`}
                          title="Toggle Bold"
                        >
                          <Bold size={14} />
                        </button>
                        <button type="button" onClick={() => fileInputRef.current?.click()} className="p-1.5 text-[#666D7C] hover:text-[#7C6AF2] hover:bg-[#F4F1FE] rounded-lg transition-colors cursor-pointer" title="Attach Image">
                          <ImageIcon size={14} />
                        </button>
                        <button type="button" onClick={() => { setLinkInputValue(node.data.url || ''); setLinkInputNodeId(node.id); }} className="p-1.5 text-[#666D7C] hover:text-[#7C6AF2] hover:bg-[#F4F1FE] rounded-lg transition-colors cursor-pointer" title="Add/Edit Link">
                          <LinkIcon size={14} />
                        </button>
                        <button type="button" onClick={deleteSelected} className="p-1.5 text-[#666D7C] hover:text-[#EF4444] hover:bg-rose-50 rounded-lg transition-colors cursor-pointer" title="Delete Node (Delete / Backspace)">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    )}

                    {/* Node Content */}
                    <div className="w-full flex flex-col gap-1 relative z-10">
                      {(isAiNode || nodeKind !== 'idea') && (
                        <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                          <span
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[5px] text-[9.5px] font-bold uppercase tracking-[0.06em]"
                            style={{ backgroundColor: surface.badgeBg, color: surface.badgeText }}
                          >
                            {isAiNode ? <WandSparkles size={9} /> : <Layers3 size={9} />}
                            {nodeKind === 'root' ? 'Board Root' : nodeKind === 'section' ? 'Section' : 'Idea'}
                          </span>
                          {node.data.featureRef && (
                            <span
                              className="inline-flex items-center px-1.5 py-0.5 rounded-[5px] text-[9.5px] font-semibold uppercase tracking-wider"
                              style={{
                                backgroundColor: nodeKind === 'root' ? 'rgba(255,255,255,0.14)' : '#F4F5F7',
                                color: nodeKind === 'root' ? '#E4E4E7' : '#666D7C',
                              }}
                            >
                              {node.data.featureRef.replace(/_/g, ' ')}
                            </span>
                          )}
                        </div>
                      )}

                      {(node.data.imageUrl || node.data.imageOriginalUrl) && (() => {
                        const resolvedImg = resolveBoardImageUrls(node.data);
                        const fullDownloadUrl = resolvedImg.fullUrl || resolvedImg.previewUrl;
                        if (!resolvedImg.previewUrl && !fullDownloadUrl) return null;
                        return (
                          <div
                            className="w-full mb-1.5 rounded-lg overflow-hidden shrink-0 border border-black/8 bg-black/5 relative z-10 pointer-events-auto flex-1 flex flex-col group/image"
                            style={{ contain: 'layout style' }}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              if (fullDownloadUrl) setLightboxUrl(fullDownloadUrl);
                            }}
                          >
                            <SafePreviewImage
                              src={resolvedImg.previewUrl}
                              fallbackSrc={resolvedImg.fallbackUrl}
                              isVisible={isCardVisible}
                              alt="Attachment"
                              fallbackText="Image missing, upload again"
                              className={`w-full h-full flex-1 min-h-0 ${node.data.imageFit === 'contain' ? 'object-contain bg-black/10' : 'object-cover'}`}
                              draggable={false}
                            />
                            <div className="absolute top-1.5 right-1.5 flex gap-1 opacity-0 group-hover/image:opacity-100 transition-opacity">
                              {!isReadOnly && (
                                <button type="button"
                                  onClick={(e) => { e.stopPropagation(); updateNodeData(node.id, { imageFit: node.data.imageFit === 'contain' ? 'cover' : 'contain' }); }}
                                  className="p-1 bg-black/55 text-white rounded-md hover:bg-black/75 transition-colors cursor-pointer"
                                  title="Toggle Image Fit"
                                >
                                  <Expand size={12} />
                                </button>
                              )}
                              <button type="button"
                                onClick={(e) => { e.stopPropagation(); if (fullDownloadUrl) setLightboxUrl(fullDownloadUrl); }}
                                className="p-1 bg-black/55 text-white rounded-md hover:bg-black/75 transition-colors cursor-pointer"
                                title="Preview Ukuran Penuh"
                              >
                                <ZoomIn size={12} />
                              </button>
                              <button type="button"
                                onClick={(e) => { e.stopPropagation(); if (fullDownloadUrl) downloadFullImage(fullDownloadUrl, node.data.label); }}
                                className="p-1 bg-black/55 text-white rounded-md hover:bg-black/75 transition-colors cursor-pointer"
                                title="Unduh Ukuran Penuh"
                              >
                                <Download size={12} />
                              </button>
                              {!isReadOnly && (
                                <button type="button"
                                  onClick={(e) => { e.stopPropagation(); updateNodeData(node.id, { imageUrl: undefined, imageOriginalUrl: undefined, imageFit: undefined }); }}
                                  className="p-1 bg-rose-500/85 text-white rounded-md hover:bg-rose-600 transition-colors cursor-pointer"
                                  title="Delete Image"
                                >
                                  <Trash2 size={12} />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })()}

                      <div style={{ color: surface.titleColor }}>
                        <ContentEditableText
                          value={node.data.label || ''}
                          readOnly={isReadOnly}
                          onChange={(val: string) => updateNodeData(node.id, { label: val })}
                          className={`w-full bg-transparent resize-none border-none outline-none font-bold overflow-hidden leading-snug ${nodeKind === 'root' ? 'text-[15px]' : 'text-[13.5px]'}`}
                          placeholder="Title..."
                          onPointerDown={(e: React.PointerEvent) => {
                            if (!isReadOnly) {
                              if (tool !== 'select') e.preventDefault();
                              e.stopPropagation();
                            }
                          }}
                        />
                      </div>

                      <div style={{ color: surface.descColor }}>
                        <ContentEditableText
                          value={node.data.description || ''}
                          readOnly={isReadOnly}
                          onChange={(val: string) => updateNodeData(node.id, { description: val })}
                          className="w-full bg-transparent resize-none border-none outline-none font-normal overflow-hidden text-[12px] leading-[1.45] opacity-90"
                          placeholder="Description..."
                          onPointerDown={(e: React.PointerEvent) => {
                            if (!isReadOnly) {
                              if (tool !== 'select') e.preventDefault();
                              e.stopPropagation();
                            }
                          }}
                        />
                      </div>

                      {node.data.url && (
                        <div className="mt-1.5 pt-2 border-t border-black/8 shrink-0 relative z-20 flex items-center justify-between group/link">
                          <button type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPreviewUrl(node.data.url!);
                            }}
                            className="flex items-center gap-1.5 px-2.5 py-1 bg-[#F4F1FE] hover:bg-[#ECE8FD] rounded-md text-[11px] font-semibold text-[#7C6AF2] pointer-events-auto truncate max-w-full transition-colors cursor-pointer"
                            onPointerDown={e => e.stopPropagation()}
                          >
                            <ExternalLink size={12} className="shrink-0" />
                            <span className="truncate">{node.data.url.replace(/^https?:\/\//, '')}</span>
                          </button>
                          {!isReadOnly && (
                            <button type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                e.preventDefault();
                                updateNodeData(node.id, { url: undefined });
                              }}
                              className="p-1 bg-white hover:bg-rose-50 text-[#667085] hover:text-[#EF4444] rounded-full opacity-0 group-hover/link:opacity-100 transition-opacity pointer-events-auto shrink-0 ml-1"
                              title="Remove Link"
                            >
                              <X size={11} strokeWidth={2.5} />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Live Cursors (Excluding Self) */}
              {Object.values(cursors).filter(c => c.userId !== profile?.id).map(cursor => (
                <div
                  key={cursor.userId}
                  className="absolute pointer-events-none transition-all duration-100 ease-out z-30 flex items-center gap-1.5"
                  style={{ left: cursor.x, top: cursor.y }}
                >
                  <MousePointer2 size={20} className="drop-shadow-sm -ml-1.5 -mt-1.5" style={{ color: cursor.color, fill: cursor.color }} />
                  <div
                    className="px-2 py-0.5 rounded-full text-white text-[10px] font-bold shadow-xs whitespace-nowrap"
                    style={{ backgroundColor: cursor.color }}
                  >
                    {cursor.name}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Desktop AI Studio Right Split Panel */}
        {showAiStudio && (
          <aside className="hidden lg:flex w-[380px] xl:w-[400px] shrink-0 h-full border-l border-[#EAECEF] dark:border-slate-800 shadow-[-6px_0_20px_rgba(15,23,42,0.04)] z-30 flex-col">
            {aiStudioInner}
          </aside>
        )}
      </div>

      {/* Mobile AI Studio Bottom Sheet / Modal */}
      {showAiStudio && (
        <div className="lg:hidden fixed inset-0 z-[80] bg-slate-950/55 backdrop-blur-xs flex items-end justify-center p-2.5 animate-in fade-in duration-200" onClick={() => setShowAiStudio(false)}>
          <div
            className="w-full bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-[#EAECEF] dark:border-slate-800 overflow-hidden flex flex-col max-h-[86dvh]"
            onClick={(e) => e.stopPropagation()}
          >
            {aiStudioInner}
          </div>
        </div>
      )}

      {/* Share Board Modal (Public vs Teams) */}
      {showShareModal && (
        <div
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={() => setShowShareModal(false)}
        >
          <div
            className="bg-white dark:bg-slate-900 w-full max-w-md rounded-2xl shadow-2xl border border-[#EAECEF] dark:border-slate-800 overflow-hidden animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#EAECEF] dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Share2 size={17} className="text-[#7C6AF2]" />
                <h3 className="font-bold text-[15px] text-[#14151A] dark:text-white">
                  Share Brainstorming Board
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowShareModal(false)}
                className="p-1.5 rounded-lg text-[#666D7C] hover:bg-[#F4F5F7] dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="space-y-2">
                <span className="block text-[11px] font-bold uppercase tracking-wider text-[#667085]">
                  Siapa yang bisa membuka link ini?
                </span>

                {/* Option 1: Teams */}
                <button
                  type="button"
                  disabled={isUpdatingShare}
                  onClick={() => void handleChangeShareMode('teams')}
                  className={`w-full text-left p-3.5 rounded-xl border transition-all flex items-start gap-3 cursor-pointer ${
                    shareMode === 'teams'
                      ? 'border-[#7C6AF2] bg-[#F4F1FE]/60 dark:bg-indigo-950/30'
                      : 'border-[#EAECEF] dark:border-slate-800 hover:border-[#D5D9E2] dark:hover:border-slate-700'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                      shareMode === 'teams'
                        ? 'bg-[#7C6AF2] text-white'
                        : 'bg-[#F4F5F7] dark:bg-slate-800 text-[#666D7C]'
                    }`}
                  >
                    <UsersIcon size={17} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13.5px] font-bold text-[#14151A] dark:text-white">
                        Teams (Workspace Members)
                      </span>
                      {shareMode === 'teams' && <Check size={15} className="text-[#7C6AF2] shrink-0" />}
                    </div>
                    <p className="text-[12px] text-[#666D7C] dark:text-slate-400 mt-0.5 leading-snug">
                      Hanya anggota workspace &amp; tim ini yang dapat membuka dan mengedit board secara kolaboratif.
                    </p>
                  </div>
                </button>

                {/* Option 2: Public */}
                <button
                  type="button"
                  disabled={isUpdatingShare}
                  onClick={() => void handleChangeShareMode('public')}
                  className={`w-full text-left p-3.5 rounded-xl border transition-all flex items-start gap-3 cursor-pointer ${
                    shareMode === 'public'
                      ? 'border-[#7C6AF2] bg-[#F4F1FE]/60 dark:bg-indigo-950/30'
                      : 'border-[#EAECEF] dark:border-slate-800 hover:border-[#D5D9E2] dark:hover:border-slate-700'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                      shareMode === 'public'
                        ? 'bg-[#7C6AF2] text-white'
                        : 'bg-[#F4F5F7] dark:bg-slate-800 text-[#666D7C]'
                    }`}
                  >
                    <Globe size={17} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13.5px] font-bold text-[#14151A] dark:text-white">
                        Public (Anyone with the link)
                      </span>
                      {shareMode === 'public' && <Check size={15} className="text-[#7C6AF2] shrink-0" />}
                    </div>
                    <p className="text-[12px] text-[#666D7C] dark:text-slate-400 mt-0.5 leading-snug">
                      Akun lain maupun tamu tanpa login bisa membuka board ini dalam mode lihat saja (read-only).
                    </p>
                  </div>
                </button>
              </div>

              {/* Copy Link Box */}
              <div className="space-y-1.5 pt-1">
                <span className="block text-[11px] font-bold uppercase tracking-wider text-[#667085]">
                  {shareMode === 'public' ? 'Public View Link' : 'Team Board Link'}
                </span>
                <div className="flex items-center gap-2 bg-[#F8F9FB] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-xl p-1.5 pl-3">
                  <input
                    type="text"
                    readOnly
                    value={activeShareUrl}
                    className="flex-1 bg-transparent text-[12px] font-medium text-[#14151A] dark:text-slate-200 outline-none truncate"
                  />
                  <button
                    type="button"
                    onClick={handleCopyShareLink}
                    className="h-8 px-3 rounded-lg bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] text-white text-[12px] font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
                  >
                    {shareLinkCopied ? <Check size={13} /> : <Copy size={13} />}
                    {shareLinkCopied ? 'Copied' : 'Copy Link'}
                  </button>
                </div>
                {shareMode === 'public' && (
                  <p className="text-[11px] text-[#666D7C] dark:text-slate-400">
                    Link langsung <code className="text-[10.5px]">/brainstorming/{id}</code> juga bisa dibuka oleh akun lain selama mode Public aktif.
                  </p>
                )}
              </div>

              {/* Workspace invite helper in Teams mode */}
              {shareMode === 'teams' && (
                <div className="pt-3 border-t border-[#EAECEF] dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-semibold text-[#14151A] dark:text-slate-200">
                      Akun rekan belum bergabung di workspace?
                    </span>
                  </div>
                  {inviteLink ? (
                    <div className="flex items-center gap-2 bg-[#F8F9FB] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-xl p-1.5 pl-3">
                      <input
                        type="text"
                        readOnly
                        value={inviteLink}
                        className="flex-1 bg-transparent text-[12px] text-[#666D7C] dark:text-slate-300 outline-none truncate"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          try { navigator.clipboard.writeText(inviteLink); } catch {}
                          showToast.success('Invite link disalin!');
                        }}
                        className="h-8 px-3 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#14151A] dark:text-slate-200 text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Copy size={12} /> Copy
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={handleGenerateInvite}
                      disabled={isGeneratingInvite}
                      className="w-full h-9 rounded-xl border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-[#F4F5F7] dark:hover:bg-slate-700 text-[#14151A] dark:text-slate-200 text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      {isGeneratingInvite ? <Loader2 size={14} className="animate-spin" /> : <LinkIcon size={14} />}
                      Buat Link Undangan Workspace (Teams)
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Users & Invite Modal */}
      {showUsersModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setShowUsersModal(false)}>
          <div className="bg-white dark:bg-slate-900 w-full max-w-md rounded-3xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200" onClick={e => e.stopPropagation()}>
            <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex justify-between items-center bg-slate-50/50 dark:bg-slate-900/50">
              <h3 className="font-bold text-lg text-slate-900 dark:text-white flex items-center gap-2">
                <UsersIcon size={20} className="text-[#7C6AF2]" /> Board Collaborators
              </h3>
              <button type="button" onClick={() => setShowUsersModal(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl">
                <X size={20} />
              </button>
            </div>

            <div className="p-6">
              <div className="mb-6">
                <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">Online Now ({activeUsers.length})</h4>
                {activeUsers.length === 0 ? (
                  <p className="text-slate-500 text-sm italic">You are the only one here.</p>
                ) : (
                  <div className="flex flex-col gap-3">
                    {activeUsers.map(u => (
                      <div key={u.id} className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-700/50">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full bg-[#ECE8FD] text-[#7C6AF2] flex items-center justify-center text-sm font-bold shadow-sm relative">
                            {u.avatar ? <img src={u.avatar} alt="avatar" className="w-full h-full rounded-full object-cover" /> : u.name?.charAt(0)}
                            <div className="absolute bottom-0 right-0 w-3 h-3 bg-emerald-500 border-2 border-white dark:border-slate-800 rounded-full"></div>
                          </div>
                          <div>
                            <p className="text-sm font-bold text-slate-900 dark:text-white">{u.name}</p>
                            <p className="text-xs text-emerald-600 font-medium">Active viewing</p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-6 border-t border-slate-100 dark:border-slate-800">
                <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">Add New Members</h4>
                <p className="text-sm text-slate-600 dark:text-slate-400 mb-4">Generate an invite link to add new members to this workspace so they can collaborate on this board.</p>

                {inviteLink ? (
                  <div className="bg-slate-50 dark:bg-slate-800 p-4 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center gap-3">
                    <input type="text" readOnly value={inviteLink} className="flex-1 bg-transparent text-sm text-slate-600 dark:text-slate-300 outline-none" />
                    <button type="button" onClick={() => { navigator.clipboard.writeText(inviteLink); showToast.success('Invite link copied!'); }} className="p-2 bg-white dark:bg-slate-700 text-slate-600 dark:text-slate-200 rounded-lg shadow-sm border border-slate-200 dark:border-slate-600 hover:text-[#7C6AF2] transition-colors">
                      <Copy size={16} />
                    </button>
                  </div>
                ) : (
                  <button type="button" onClick={handleGenerateInvite} disabled={isGeneratingInvite} className="w-full flex items-center justify-center gap-2 py-3 bg-slate-900 hover:bg-slate-800 dark:bg-[#7C6AF2] dark:hover:bg-[#27272A] text-white rounded-xl text-sm font-bold transition-all active:scale-95 disabled:opacity-70">
                    {isGeneratingInvite ? <Loader2 size={16} className="animate-spin" /> : <LinkIcon size={16} />}
                    Generate Invite Link
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Link Input Modal */}
      {linkInputNodeId && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setLinkInputNodeId(null)}>
          <div className="bg-white dark:bg-slate-900 w-full max-w-sm rounded-3xl shadow-2xl p-6 animate-in zoom-in-95" onClick={e => e.stopPropagation()}>
            <h3 className="font-bold text-lg text-slate-900 dark:text-white mb-4">Attach Link</h3>
            <input
              type="url"
              autoFocus
              placeholder="https://example.com"
              className="w-full p-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-[#7C6AF2] mb-4 text-slate-900 dark:text-white"
              value={linkInputValue}
              onChange={e => setLinkInputValue(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  updateNodeData(linkInputNodeId, { url: linkInputValue });
                  setLinkInputNodeId(null);
                }
              }}
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setLinkInputNodeId(null)} className="px-4 py-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl font-semibold transition-colors">Cancel</button>
              <button type="button" onClick={() => { updateNodeData(linkInputNodeId, { url: linkInputValue }); setLinkInputNodeId(null); }} className="px-4 py-2 bg-[#18181B] hover:bg-[#27272A] text-white rounded-xl font-bold transition-all hover:scale-105 active:scale-95 shadow-md">Save Link</button>
            </div>
          </div>
        </div>
      )}

      {/* Link Preview Modal */}
      {previewUrl && (
        <LinkPreviewModal
          url={previewUrl}
          onClose={() => setPreviewUrl(null)}
        />
      )}

      <ConfirmDialog
        open={!!pendingImport}
        title="Import Board"
        description="Are you sure you want to import this board? This will replace your current board."
        confirmLabel="Import"
        variant="default"
        onConfirm={() => {
          if (pendingImport) applyImport(pendingImport);
          setPendingImport(null);
        }}
        onCancel={() => setPendingImport(null)}
      />
    </div>
  );
}
