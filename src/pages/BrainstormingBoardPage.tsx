import React, { useState, useEffect, useLayoutEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { brainstormingService } from '../services/brainstormingService';
import { aiAgentService, BrainstormingBlueprint, BRAINSTORM_FEATURE_CATALOG } from '../services/aiAgentService';
import { useAuthStore } from '../store/authStore';
import { settingsService } from '../services/settingsService';
import { showToast } from '../lib/toast';
import { BrainstormingNode, BrainstormingEdge } from '../types/brainstorming';
import {
  ArrowLeft, Loader2, Users as UsersIcon, Share2, Plus, Type, Bold,
  Square, Circle, Hand, MousePointer2, Settings, ZoomIn, ZoomOut, Maximize, Minimize, Expand, Trash2, X, Copy, Link as LinkIcon, Image as ImageIcon, ExternalLink, Palette,
  Download, Upload, FileJson, FileText, ChevronDown, Sparkles, LayoutGrid, WandSparkles, Layers3, Send
} from 'lucide-react';
import { RealtimeChannel } from '@supabase/supabase-js';
import { inviteService } from '../services/inviteService';
import { storageService } from '../services/storageService';
import { LinkPreviewModal } from '../components/brainstorming/LinkPreviewModal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { SafeImage } from '../components/ui/SafeImage';
import { toJpeg } from 'html-to-image';
import { jsPDF } from 'jspdf';

const LEGACY_STICKY_BACKGROUNDS: Record<string, string> = {
  'bg-amber-50': 'bg-yellow-200',
  'bg-sky-50': 'bg-blue-200',
  'bg-fuchsia-50': 'bg-pink-200',
  'bg-teal-50': 'bg-emerald-200',
  'bg-violet-50': 'bg-purple-200',
  'bg-orange-50': 'bg-orange-200',
};

// Notes saved before the flat-color change store gradient classes; map them to flat equivalents.
const resolveStickyColor = (color?: string) => {
  if (!color) return color;
  let resolved = color;
  for (const [legacy, flat] of Object.entries(LEGACY_STICKY_BACKGROUNDS)) resolved = resolved.replace(legacy, flat);
  return resolved;
};

const STICKY_COLORS = [
  'bg-yellow-200 text-amber-950 border-yellow-300 shadow-yellow-500/20',
  'bg-blue-200 text-blue-950 border-blue-300 shadow-blue-500/20',
  'bg-pink-200 text-pink-950 border-pink-300 shadow-pink-500/20',
  'bg-emerald-200 text-teal-950 border-emerald-300 shadow-emerald-500/20',
  'bg-purple-200 text-purple-950 border-purple-300 shadow-purple-500/20',
  'bg-orange-200 text-orange-950 border-orange-300 shadow-orange-500/20',
];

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
  const dist = Math.hypot(tx - sx, ty - sy);
  const offset = Math.max(44, Math.min(dist * 0.42, 160));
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

  let sourceSide: PortSide;
  let targetSide: PortSide;

  if (Math.abs(dx) * 0.9 >= Math.abs(dy)) {
    sourceSide = dx >= 0 ? 'right' : 'left';
    targetSide = dx >= 0 ? 'left' : 'right';
  } else {
    sourceSide = dy >= 0 ? 'bottom' : 'top';
    targetSide = dy >= 0 ? 'top' : 'bottom';
  }

  const start = getPortPoint(source, sourceSide, 0);
  const end = getPortPoint(target, targetSide, 5);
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

function ContentEditableText({ value, onChange, className, placeholder, onPointerDown }: any) {
  const ref = useRef<HTMLDivElement>(null);
  const isEditing = useRef(false);

  useEffect(() => {
    if (ref.current && !isEditing.current) {
      let cleanValue = value || '';
      // Cleanup: If user accidentally drags/pastes UI elements (like resize handles or toolbars) inside the text
      if (cleanValue.includes('absolute ') || cleanValue.includes('cursor-col-resize')) {
         const temp = document.createElement('div');
         temp.innerHTML = cleanValue;
         temp.querySelectorAll('.absolute, .brainstorming-node').forEach(el => el.remove());
         cleanValue = temp.innerHTML;
      }
      if (ref.current.innerHTML !== cleanValue) {
        ref.current.innerHTML = cleanValue;
      }
    }
  }, [value]);

  const handleInput = () => {
    if (ref.current) {
      onChange(ref.current.innerHTML);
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
      contentEditable
      onFocus={() => isEditing.current = true}
      onBlur={() => { isEditing.current = false; handleInput(); }}
      onInput={handleInput}
      onPaste={handlePaste}
      onDrop={handleDrop}
      onKeyDown={handleKeyDown}
      onPointerDown={onPointerDown}
      className={`${className} cursor-text focus:outline-none empty:before:content-[attr(data-placeholder)] empty:before:pointer-events-none break-words whitespace-pre-wrap [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:pl-1 [&_ul]:my-1 [&_ol]:my-1`}
      data-placeholder={placeholder}
      spellCheck={false}
    />
  );
}

export function BrainstormingBoardPage() {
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

  const [nodeSizes, setNodeSizes] = useState<Record<string, { w: number; h: number }>>({});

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
  }, [nodes, isLoading]);

  const getNodeBox = useCallback((node: BrainstormingNode): NodeBox => {
    const measured = nodeSizes[node.id];
    return {
      x: node.position?.x || 0,
      y: node.position?.y || 0,
      w: measured?.w || node.data?.width || 200,
      h: measured?.h || node.data?.height || 120
    };
  }, [nodeSizes]);

  const zoomAtClientPoint = useCallback((nextZoomOrFn: number | ((currentZoom: number) => number), clientX?: number, clientY?: number) => {
    const canvas = canvasRef.current;
    if (!canvas) {
      setViewport(prev => {
        const raw = typeof nextZoomOrFn === 'function' ? nextZoomOrFn(prev.zoom) : nextZoomOrFn;
        return { ...prev, zoom: Math.min(Math.max(0.15, raw), 4) };
      });
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const anchorX = (clientX !== undefined ? clientX - rect.left : rect.width / 2);
    const anchorY = (clientY !== undefined ? clientY - rect.top : rect.height / 2);

    setViewport(prev => {
      const raw = typeof nextZoomOrFn === 'function' ? nextZoomOrFn(prev.zoom) : nextZoomOrFn;
      const clampedZoom = Math.min(Math.max(0.15, raw), 4);
      const ratio = clampedZoom / prev.zoom;
      return {
        x: anchorX - (anchorX - prev.x) * ratio,
        y: anchorY - (anchorY - prev.y) * ratio,
        zoom: clampedZoom
      };
    });
  }, []);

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

  // Optimization Refs
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const syncThrottleRef = useRef<{ lastCall: number, timeout: NodeJS.Timeout | null }>({ lastCall: 0, timeout: null });
  const cursorThrottleRef = useRef<{ lastCall: number, timeout: NodeJS.Timeout | null }>({ lastCall: 0, timeout: null });
  const isBroadcasting = useRef(false); // prevent feedback loop

  // --- 1. Load Data ---
  useEffect(() => {
    if (!id) return;
    const loadBoard = async () => {
      try {
        const board = await brainstormingService.getBoard(id);
        setBoardName(board.name);
        setBoardDescription(board.description || '');
        setWorkspaceId(board.workspace_id);
        setNodes(board.nodes || []);
        setEdges(board.edges || []);
      } catch (err) {
        console.error(err);
        showToast.error('Failed to load board.');
        navigate('/brainstorming');
      } finally {
        setIsLoading(false);
      }
    };
    loadBoard();
  }, [id, navigate]);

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
    if (!id || !profile) return;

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
    if (!id) return;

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

    const blockGesture = (e: Event) => {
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
    document.addEventListener('gesturestart', blockGesture, { passive: false });
    document.addEventListener('gesturechange', blockGesture, { passive: false });
    document.addEventListener('gestureend', blockGesture, { passive: false });
    document.addEventListener('touchmove', blockMultiTouch, { passive: false });
    window.addEventListener('keydown', handleZoomShortcut);

    return () => {
      window.removeEventListener('wheel', blockPageWheelZoom, { capture: true } as EventListenerOptions);
      document.removeEventListener('gesturestart', blockGesture);
      document.removeEventListener('gesturechange', blockGesture);
      document.removeEventListener('gestureend', blockGesture);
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

      zoomAtClientPoint(newZoom, centerX, centerY);
    }
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      const sensitivity = e.deltaMode === 1 ? 0.08 : 0.008;
      const factor = Math.exp(-e.deltaY * sensitivity);
      zoomAtClientPoint(z => z * factor, e.clientX, e.clientY);
    } else {
      setViewport(prev => ({
        ...prev,
        x: prev.x - e.deltaX,
        y: prev.y - e.deltaY
      }));
    }
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.button === 1 || tool === 'pan' || (e.button === 0 && e.target === canvasRef.current)) {
      setIsPanning(true);
      lastMousePos.current = { x: e.clientX, y: e.clientY };
      setSelectedNodeId(null);
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (isPanning) {
      const dx = e.clientX - lastMousePos.current.x;
      const dy = e.clientY - lastMousePos.current.y;
      setViewport(prev => ({ ...prev, x: prev.x + dx, y: prev.y + dy }));
      lastMousePos.current = { x: e.clientX, y: e.clientY };
    } else if (isDraggingNode.current) {
      const dx = (e.clientX - lastMousePos.current.x) / viewport.zoom;
      const dy = (e.clientY - lastMousePos.current.y) / viewport.zoom;

      setNodes(prev => {
        const next = prev.map(n => n.id === isDraggingNode.current ? {
          ...n, position: { x: n.position.x + dx, y: n.position.y + dy }
        } : n);
        saveAndBroadcast(next, edges);
        return next;
      });
      lastMousePos.current = { x: e.clientX, y: e.clientY };
    } else if (isResizingNode.current) {
      const { id, dir } = isResizingNode.current;
      const dx = (e.clientX - lastMousePos.current.x) / viewport.zoom;
      const dy = (e.clientY - lastMousePos.current.y) / viewport.zoom;

      setNodes(prev => {
        const next = prev.map(n => {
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
              // If previously auto height, assume current scroll height or default
              const currentH = newHeight || 100;
              newHeight = Math.max(60, currentH + dy);
            }
            if (dir.includes('top')) {
              const currentH = newHeight || 100;
              const diff = Math.min(currentH - 60, dy);
              newHeight = currentH - diff;
              newY += diff;
            }

            return { ...n, position: { x: newX, y: newY }, data: { ...n.data, width: newWidth, height: newHeight } };
          }
          return n;
        });
        saveAndBroadcast(next, edges);
        return next;
      });
      lastMousePos.current = { x: e.clientX, y: e.clientY };
    } else if (connectingFrom.current) {
      if (canvasRef.current) {
        const rect = canvasRef.current.getBoundingClientRect();
        currentMousePos.current = {
          x: (e.clientX - rect.left - viewport.x) / viewport.zoom,
          y: (e.clientY - rect.top - viewport.y) / viewport.zoom
        };
        setActiveConnectionPos({ x: e.clientX, y: e.clientY });
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    setIsPanning(false);
    isDraggingNode.current = null;
    isResizingNode.current = null;

    // If dropping a connection on empty canvas, create a new node
    if (connectingFrom.current) {
      const sourceId = connectingFrom.current;

      // Check if dropped on another node
      const elementUnderPointer = document.elementFromPoint(e.clientX, e.clientY);
      const droppedOnNode = elementUnderPointer?.closest('.brainstorming-node');

      if (droppedOnNode) {
        const targetId = droppedOnNode.getAttribute('data-id');
        if (targetId && targetId !== sourceId) {
          const generateId = () => crypto.randomUUID ? crypto.randomUUID() : `node-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
          const newEdge: BrainstormingEdge = { id: generateId(), source: sourceId, target: targetId };
          const newEdges = [...edges, newEdge];
          setEdges(newEdges);
          saveAndBroadcast(nodes, newEdges);
        }
      } else {
        // Dropped on empty space: Create new node and connect
        const generateId = () => crypto.randomUUID ? crypto.randomUUID() : `node-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
        const newNodeId = generateId();

        // Transform screen mouse pos to canvas space
        const rect = canvasRef.current?.getBoundingClientRect();
        const offsetX = rect?.left || 0;
        const offsetY = rect?.top || 0;

        const cx = (e.clientX - offsetX - viewport.x) / viewport.zoom;
        const cy = (e.clientY - offsetY - viewport.y) / viewport.zoom;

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

        const newNodes = [...nodes, newNode];
        const newEdges = [...edges, newEdge];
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
    const generateId = () => crypto.randomUUID();
    const newNode: BrainstormingNode = {
      id: generateId(),
      type: 'sticky',
      position: {
        x: (-viewport.x + (canvasRef.current?.getBoundingClientRect().width || window.innerWidth) / 2) / viewport.zoom - 100 + Math.random() * 50,
        y: (-viewport.y + (canvasRef.current?.getBoundingClientRect().height || window.innerHeight) / 2) / viewport.zoom - 100 + Math.random() * 50
      },
      data: { label: 'New Idea', description: '', color: colorClass, width: 220, height: 140 }
    };
    const newNodes = [...nodes, newNode];
    setNodes(newNodes);
    saveAndBroadcast(newNodes, edges);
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
    e.stopPropagation();
    if (tool === 'connect') {
      startConnectionFrom(e, id);
    } else {
      setSelectedNodeId(id);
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
    isResizingNode.current = { id, dir };
    lastMousePos.current = { x: e.clientX, y: e.clientY };
    setSelectedNodeId(id);
  };

  const handleNodePointerUp = (e: React.PointerEvent, id: string) => {
    // Handled by canvas PointerUp now
  };

  const handleNodeChange = (id: string, text: string) => {
    updateNodeData(id, { label: text });
  };

  const updateNodeData = (id: string, partialData: Partial<BrainstormingNode['data']>) => {
    setNodes(prev => {
      const next = prev.map(n => n.id === id ? { ...n, data: { ...n.data, ...partialData } } : n);
      saveAndBroadcast(next, edges);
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
    const sectionGap = blueprint.layout === 'swimlane' ? 120 : 90;
    const sectionWidth = blueprint.layout === 'swimlane' ? 320 : 300;
    const sectionHeight = 124;
    const rootWidth = 440;
    const rootHeight = 190;

    const nextNodes: BrainstormingNode[] = [];
    const nextEdges: BrainstormingEdge[] = [];

    const rootId = `ai-root-${crypto.randomUUID()}`;
    const totalWidth = blueprint.layout === 'radial'
      ? 0
      : (blueprint.sections.length * sectionWidth) + ((blueprint.sections.length - 1) * sectionGap);

    const rootPosition = blueprint.layout === 'radial'
      ? { x: originX + 420, y: originY + 180 }
      : {
          x: originX + Math.max(0, (totalWidth - rootWidth) / 2),
          y: originY,
        };

    nextNodes.push({
      id: rootId,
      type: 'root',
      position: rootPosition,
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
      }
    });

    blueprint.sections.forEach((section, sectionIndex) => {
      const sectionId = `ai-section-${crypto.randomUUID()}`;
      const sectionColor = getFeatureColor(section.featureRef, sectionIndex);

      let sectionPosition = { x: originX, y: originY + 260 };
      if (blueprint.layout === 'radial') {
        const centerX = originX + 420;
        const centerY = originY + 360;
        const radius = 330;
        const angle = (Math.PI * 2 * sectionIndex) / Math.max(blueprint.sections.length, 1) - Math.PI / 2;
        sectionPosition = {
          x: centerX + Math.cos(angle) * radius - sectionWidth / 2,
          y: centerY + Math.sin(angle) * radius - sectionHeight / 2,
        };
      } else if (blueprint.layout === 'swimlane') {
        sectionPosition = {
          x: originX,
          y: originY + 280 + (sectionIndex * 260),
        };
      } else {
        sectionPosition = {
          x: originX + (sectionIndex * (sectionWidth + sectionGap)),
          y: originY + 260,
        };
      }

      nextNodes.push({
        id: sectionId,
        type: 'section',
        position: sectionPosition,
        data: {
          label: section.title,
          description: section.summary,
          width: sectionWidth,
          height: sectionHeight,
          color: sectionColor,
          kind: 'section',
          source: 'ai',
          featureRef: section.featureRef,
          summary: section.summary,
        }
      });

      nextEdges.push({
        id: `edge-${rootId}-${sectionId}`,
        source: rootId,
        target: sectionId,
        type: 'smoothstep',
        animated: false
      });

      section.items.forEach((item, itemIndex) => {
        const itemId = `ai-item-${crypto.randomUUID()}`;
        const itemColor = getFeatureColor(item.featureRef, sectionIndex + itemIndex + 1);
        const itemWidth = 240;
        const itemHeight = 140;
        const columnCount = blueprint.layout === 'swimlane' ? 1 : 2;
        const row = Math.floor(itemIndex / columnCount);
        const column = itemIndex % columnCount;

        let itemPosition = {
          x: sectionPosition.x + (column * (itemWidth + 18)),
          y: sectionPosition.y + sectionHeight + 60 + (row * 160),
        };

        if (blueprint.layout === 'radial') {
          itemPosition = {
            x: sectionPosition.x + (column * (itemWidth + 18)),
            y: sectionPosition.y + sectionHeight + 36 + (row * 150),
          };
        } else if (blueprint.layout === 'swimlane') {
          itemPosition = {
            x: sectionPosition.x + 360 + (column * (itemWidth + 18)),
            y: sectionPosition.y + 10 + (row * 160),
          };
        }

        nextNodes.push({
          id: itemId,
          type: 'sticky',
          position: itemPosition,
          data: {
            label: item.title,
            description: item.description,
            width: itemWidth,
            height: itemHeight,
            color: itemColor,
            kind: 'idea',
            source: 'ai',
            featureRef: item.featureRef || section.featureRef,
            summary: item.description,
          }
        });

        nextEdges.push({
          id: `edge-${sectionId}-${itemId}`,
          source: sectionId,
          target: itemId,
          type: 'smoothstep',
          animated: false
        });
      });
    });

    return { nodes: nextNodes, edges: nextEdges };
  };

  const handleGenerateBrainstormingBoard = async () => {
    if (!id || !workspaceId || !profile?.id) {
      showToast.error('Open a workspace first.');
      return;
    }
    if (!apiKey || apiKey.length < 10) {
      showToast.error('AI is not enabled. Add your Gemini API key in Settings > AI.');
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
      const mergedNodes = aiMode === 'append' ? [...nodes, ...generated.nodes] : generated.nodes;
      const mergedEdges = aiMode === 'append' ? [...edges, ...generated.edges] : generated.edges;

      setNodes(mergedNodes);
      setEdges(mergedEdges);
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
    try {
      const url = await storageService.uploadWorkspaceAsset(file, workspaceId, `brainstorming/${id}`);

      if (selectedNodeId) {
        updateNodeData(selectedNodeId, { imageUrl: url });
        showToast.success('Image attached to note!');
      } else {
        const generateId = () => crypto.randomUUID();
        const newNodeId = generateId();

        // If mouse is at 0,0 (e.g. freshly loaded page and using keyboard), put it in center
        let { x, y } = currentMousePos.current;
        const rect = canvasRef.current?.getBoundingClientRect();
        if (x === 0 && y === 0) {
          x = (-viewport.x + (rect?.width || window.innerWidth) / 2) / viewport.zoom;
          y = (-viewport.y + (rect?.height || window.innerHeight) / 2) / viewport.zoom;
        } else {
          x = (x - (rect?.left || 0) - viewport.x) / viewport.zoom;
          y = (y - (rect?.top || 0) - viewport.y) / viewport.zoom;
        }

        const newNode: BrainstormingNode = {
          id: newNodeId,
          type: 'sticky',
          position: { x: x - 100, y: y - 80 },
          data: { label: '', color: STICKY_COLORS[0], width: 240, height: 200, imageUrl: url }
        };

        const newNodes = [...nodes, newNode];
        setNodes(newNodes);
        saveAndBroadcast(newNodes, edges);
        setSelectedNodeId(newNodeId);
        showToast.success('Image imported to canvas!');
      }
    } catch (error) {
      console.error('Error uploading image:', error);
      showToast.error('Failed to upload image');
    } finally {
      setIsUploadingImage(false);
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

      setViewport({ x: -minX, y: -minY, zoom: 1 });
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
      setViewport(originalViewport);
      setSelectedNodeId(originalSelected);
      const allNodesDOM = document.querySelectorAll('.brainstorming-node');
      allNodesDOM.forEach((el: any) => { el.style.opacity = ''; });
      const allEdgesDOM = document.querySelectorAll('.group\\/edge');
      allEdgesDOM.forEach((el: any) => { el.style.opacity = ''; });
      setIsExportingPDF(false);
    }
  };

  const handleShare = () => {
    navigator.clipboard.writeText(window.location.href);
    showToast.success('Board link copied! Share it with your team.');
  };

  const deleteSelected = () => {
    if (!selectedNodeId) return;
    const newNodes = nodes.filter(n => n.id !== selectedNodeId);
    const newEdges = edges.filter(e => e.source !== selectedNodeId && e.target !== selectedNodeId);
    setNodes(newNodes);
    setEdges(newEdges);
    setSelectedNodeId(null);
    saveAndBroadcast(newNodes, newEdges);
  };

  const deleteEdge = (edgeId: string) => {
    const newEdges = edges.filter(e => e.id !== edgeId);
    setEdges(newEdges);
    saveAndBroadcast(nodes, newEdges);
  };

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedNodeId && e.target === document.body) {
        deleteSelected();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  const handleGenerateInvite = async () => {
    if (!workspaceId) return;
    setIsGeneratingInvite(true);
    try {
      const created = await inviteService.createInviteLink({
        workspace_id: workspaceId,
        invite_type: 'workspace'
      });
      setInviteLink(`${window.location.origin}/invite/${created.token}`);
      showToast.success('Workspace invite link generated!');
    } catch (err) {
      console.error(err);
      showToast.error('Failed to generate invite link. You might need admin privileges.');
    } finally {
      setIsGeneratingInvite(false);
    }
  };

  if (isLoading) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-900 min-h-screen">
        <Loader2 className="w-10 h-10 animate-spin text-indigo-600 mb-4" />
        <p className="text-slate-500 font-medium">Loading Board...</p>
      </div>
    );
  }

  return (
    <div ref={boardContainerRef} className="flex flex-col h-screen w-full relative overflow-hidden touch-none overscroll-none bg-[#fafafa] dark:bg-slate-950">
      {/* Image Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in"
          onClick={() => setLightboxUrl(null)}
        >
          <div className="relative max-w-5xl w-full max-h-screen flex items-center justify-center" onClick={e => e.stopPropagation()}>
            <img
              src={lightboxUrl}
              alt="Preview"
              className="max-w-full max-h-[90vh] object-contain rounded-lg shadow-2xl"
            />
            <button type="button"
              onClick={() => setLightboxUrl(null)}
              className="absolute -top-12 right-0 p-2 text-white/70 hover:text-white bg-black/40 hover:bg-black/60 rounded-full transition-colors backdrop-blur-md"
            >
              <X size={24} />
            </button>
          </div>
        </div>
      )}

      {/* Top Navbar */}
      {!isFullscreen && (
        <div className="h-16 bg-white/60 dark:bg-slate-900/60 backdrop-blur-xl border-b border-white/20 dark:border-slate-800/50 flex items-center justify-between px-6 shrink-0 z-40 shadow-sm absolute top-0 left-0 right-0">
        <div className="flex items-center gap-4">
          <button type="button" onClick={() => navigate('/brainstorming')} className="p-2 hover:bg-black/5 dark:hover:bg-white/10 rounded-xl text-slate-500 dark:text-slate-400 transition-all hover:scale-105 active:scale-95">
            <ArrowLeft size={18} />
          </button>
          <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 hidden sm:block"></div>
          <h1 className="font-extrabold text-lg text-slate-900 dark:text-white tracking-tight truncate max-w-[200px] sm:max-w-md">
            {boardName}
          </h1>
          {isSaving && <span className="text-[10px] uppercase font-bold text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full flex items-center gap-1"><Loader2 size={10} className="animate-spin" /> Saving</span>}
        </div>

        <div className="flex items-center gap-4">
          <button type="button" onClick={() => setShowUsersModal(true)} className="hidden sm:flex items-center gap-2 mr-2 hover:bg-black/5 dark:hover:bg-white/10 p-1.5 rounded-xl transition-all cursor-pointer">
            <UsersIcon size={16} className="text-slate-400" />
            <div className="flex -space-x-2">
              {activeUsers.length === 0 && (
                <div className="w-8 h-8 rounded-full ring-2 ring-white dark:ring-slate-900 bg-slate-100 text-slate-400 flex items-center justify-center text-xs font-bold overflow-hidden shadow-sm">
                  -
                </div>
              )}
              {activeUsers.map((u, i) => (
                <div key={i} title={u.name} className="w-8 h-8 rounded-full ring-2 ring-white dark:ring-slate-900 bg-indigo-100 text-indigo-600 flex items-center justify-center text-xs font-bold overflow-hidden shadow-sm">
                  {u.avatar ? <img src={u.avatar} alt="avatar" /> : u.name?.charAt(0)}
                </div>
              ))}
            </div>
          </button>
          {/* Export/Import Dropdown */}
          <div className="relative">
            <button type="button" onClick={(e) => { e.stopPropagation(); setShowExportMenu(!showExportMenu); }} className="flex items-center gap-1.5 px-4 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-xl text-sm font-semibold text-slate-700 dark:text-slate-300 transition-all shadow-sm hover:scale-105 active:scale-95 cursor-pointer">
              <Download size={16} /> <span className="hidden sm:inline">Export</span> <ChevronDown size={14} className="ml-0.5" />
            </button>
            {showExportMenu && (
              <div className="absolute top-full right-0 mt-2 w-48 bg-white dark:bg-slate-900 rounded-xl shadow-xl border border-slate-200 dark:border-slate-800 py-1.5 z-50">
                <button type="button" onClick={() => { handleExportJSON(); setShowExportMenu(false); }} className="w-full text-left px-4 py-2 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2">
                  <FileJson size={14} /> Export to JSON
                </button>
                <button type="button" onClick={() => { fileInputJSONRef.current?.click(); setShowExportMenu(false); }} className="w-full text-left px-4 py-2 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 border-b border-slate-100 dark:border-slate-800/50">
                  <Upload size={14} /> Import from JSON
                </button>
                <button type="button" onClick={() => { handleExportPDF('all'); setShowExportMenu(false); }} disabled={isExportingPDF} className="w-full text-left px-4 py-2 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2">
                  <FileText size={14} /> Export PDF (All)
                </button>
                <button type="button" onClick={() => { handleExportPDF('selected'); setShowExportMenu(false); }} disabled={isExportingPDF || !selectedNodeId} className="w-full text-left px-4 py-2 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed" title="Select a node first to export its connections">
                  <FileText size={14} /> Export PDF (Branch)
                </button>
              </div>
            )}
          </div>
          <button type="button" onClick={() => setShowAiStudio(true)} className="flex items-center gap-1.5 px-4 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-xl text-sm font-semibold text-slate-700 dark:text-slate-300 transition-all shadow-sm hover:scale-105 active:scale-95 cursor-pointer">
            <Sparkles size={16} className="text-violet-500" />
            <span className="hidden sm:inline">AI Studio</span>
          </button>
          <button type="button" onClick={handleShare} className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold transition-all shadow-md shadow-indigo-500/20 hover:scale-105 active:scale-95">
            <Share2 size={16} /> <span className="hidden sm:inline">Share</span>
          </button>
        </div>
      </div>
      )}

      {/* Toolbar */}
      <div className="absolute bottom-6 sm:bottom-auto sm:top-24 left-1/2 -translate-x-1/2 sm:translate-x-0 sm:left-6 z-30 flex flex-row sm:flex-col gap-2 sm:gap-3 items-center w-[calc(100vw-32px)] sm:w-auto overflow-x-auto no-scrollbar bg-white/80 dark:bg-slate-900/80 backdrop-blur-xl sm:bg-transparent sm:backdrop-blur-none p-1.5 sm:p-0 rounded-2xl sm:rounded-none shadow-[0_8px_30px_rgb(0,0,0,0.12)] sm:shadow-none border border-white/50 dark:border-slate-700/50 sm:border-0 ring-1 ring-slate-900/5 dark:ring-white/5 sm:ring-0 justify-start sm:justify-center">

        {/* Tools Group */}
        <div className="flex flex-row sm:flex-col gap-1 sm:gap-1.5 items-center shrink-0 sm:bg-white/70 sm:dark:bg-slate-900/70 sm:backdrop-blur-xl sm:p-2 sm:rounded-2xl sm:shadow-[0_8px_30px_rgb(0,0,0,0.08)] sm:dark:shadow-[0_8px_30px_rgb(0,0,0,0.2)] sm:border sm:border-white/50 sm:dark:border-slate-700/50 sm:ring-1 sm:ring-slate-900/5 dark:sm:ring-white/5">
          <button type="button" onClick={() => setTool('select')} className={`p-2.5 sm:p-3 rounded-xl transition-all duration-200 flex items-center justify-center ${tool === 'select' ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/20 scale-105' : 'text-slate-500 dark:text-slate-400 hover:bg-black/5 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white'}`} title="Select (V)">
            <MousePointer2 size={20} strokeWidth={2.5} />
          </button>
          <button type="button" onClick={() => setTool('pan')} className={`p-2.5 sm:p-3 rounded-xl transition-all duration-200 flex items-center justify-center ${tool === 'pan' ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/20 scale-105' : 'text-slate-500 dark:text-slate-400 hover:bg-black/5 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white'}`} title="Pan (H)">
            <Hand size={20} strokeWidth={2.5} />
          </button>
          <div className="hidden sm:block w-8 h-px bg-slate-200 dark:bg-slate-700/50 mx-auto my-1"></div>
          <button type="button" onClick={handleAddImageClick} disabled={isUploadingImage} className={`p-2.5 sm:p-3 rounded-xl transition-all duration-200 flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-black/5 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white ${isUploadingImage ? 'opacity-50 cursor-wait' : ''}`} title="Upload Image">
            {isUploadingImage ? <Loader2 size={20} className="animate-spin" /> : <ImageIcon size={20} strokeWidth={2.5} />}
          </button>
          <input
            type="file"
            accept="image/*"
            ref={fileInputRef}
            onChange={handleImageUpload}
            className="hidden"
          />
        </div>

        {/* Mobile Separator */}
        <div className="w-px h-6 sm:hidden bg-slate-200 dark:bg-slate-700/50 mx-1 shrink-0"></div>

        {/* Notes Group */}
        <div className="flex flex-row sm:flex-col gap-1.5 sm:gap-3 items-center shrink-0 sm:bg-white/70 sm:dark:bg-slate-900/70 sm:backdrop-blur-xl sm:p-3.5 sm:rounded-2xl sm:shadow-[0_8px_30px_rgb(0,0,0,0.08)] sm:dark:shadow-[0_8px_30px_rgb(0,0,0,0.2)] sm:border sm:border-white/50 sm:dark:border-slate-700/50 sm:ring-1 sm:ring-slate-900/5 dark:sm:ring-white/5 sm:animate-in sm:slide-in-from-left-4 sm:fade-in">
          <div className="hidden sm:block text-[10px] font-extrabold uppercase tracking-widest text-slate-400 dark:text-slate-500 text-center pb-2 border-b border-slate-200/50 dark:border-slate-700/50 w-full">
            Notes
          </div>
          <div className="flex flex-row sm:grid sm:grid-cols-2 gap-1.5 sm:gap-2.5">
            {STICKY_COLORS.map((color, i) => (
              <button type="button"
                key={i}
                onClick={() => addNode(color)}
                className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full sm:rounded-xl border-2 border-white/40 shadow-sm hover:shadow-md hover:scale-110 hover:-translate-y-1 active:scale-95 transition-all duration-200 shrink-0 ${color}`}
                title="Add Sticky Note"
              />
            ))}
          </div>
        </div>

        {/* Delete Group */}
        {selectedNodeId && (
          <>
            <div className="w-px h-6 sm:hidden bg-slate-200 dark:bg-slate-700/50 mx-1 shrink-0"></div>
            <div className="flex flex-row sm:flex-col gap-1 shrink-0 sm:bg-white/70 sm:dark:bg-slate-900/70 sm:backdrop-blur-xl sm:p-2 sm:rounded-2xl sm:shadow-lg sm:border sm:border-slate-200 sm:dark:border-slate-800 sm:ring-1 sm:ring-slate-900/5 dark:sm:ring-white/5 sm:mt-1 sm:animate-in sm:slide-in-from-left-4">
              <button type="button" onClick={deleteSelected} className="p-2.5 sm:p-3 rounded-xl transition-colors flex items-center justify-center text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/20" title="Delete Selected">
                <Trash2 size={20} strokeWidth={2.5} />
              </button>
            </div>
          </>
        )}
      </div>

      {/* Canvas Controls */}
      <div className="absolute right-4 sm:right-24 top-20 sm:top-auto sm:bottom-6 z-30 flex gap-2">
        <div className="bg-white/70 dark:bg-slate-900/70 backdrop-blur-xl p-1.5 rounded-2xl shadow-[0_8px_30px_rgb(0,0,0,0.08)] dark:shadow-[0_8px_30px_rgb(0,0,0,0.2)] border border-white/50 dark:border-slate-700/50 flex gap-1 ring-1 ring-slate-900/5 dark:ring-white/5">
          <button type="button" onClick={() => zoomAtClientPoint(z => z * 1.2)} className="p-2.5 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10 transition-all hover:scale-105 active:scale-95" title="Zoom In">
            <ZoomIn size={18} strokeWidth={2.5} />
          </button>
          <button type="button" onClick={() => zoomAtClientPoint(1)} className="flex items-center px-3 text-xs font-bold text-slate-600 dark:text-slate-300 min-w-[3.5rem] justify-center hover:bg-black/5 dark:hover:bg-white/10 rounded-xl transition-colors" title="Reset Zoom (100%)">
            {Math.round(viewport.zoom * 100)}%
          </button>
          <button type="button" onClick={() => zoomAtClientPoint(z => z / 1.2)} className="p-2.5 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10 transition-all hover:scale-105 active:scale-95" title="Zoom Out">
            <ZoomOut size={18} strokeWidth={2.5} />
          </button>
          <div className="w-px h-6 bg-slate-200 dark:bg-slate-700/50 mx-1 my-auto shrink-0"></div>
          <button type="button" onClick={toggleFullscreen} className="p-2.5 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10 transition-all hover:scale-105 active:scale-95" title={isFullscreen ? "Exit Fullscreen" : "Enter Fullscreen"}>
            {isFullscreen ? <Minimize size={18} strokeWidth={2.5} /> : <Maximize size={18} strokeWidth={2.5} />}
          </button>
        </div>
      </div>

      {/* Hidden File Input for JSON */}
      <input type="file" accept=".json" ref={fileInputJSONRef} className="hidden" onChange={handleImportJSON} />

      {/* Interactive Canvas Area */}
      <div
        id="brainstorming-canvas-container"
        ref={canvasRef}
        className={`flex-1 w-full h-full relative outline-none touch-none bg-[#f8fafc] dark:bg-slate-950 ${tool === 'pan' ? 'cursor-grab' : tool === 'connect' ? 'cursor-crosshair' : 'cursor-default'}`}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
      >
        {/* Ambient Glowing Orbs */}
        <div className="absolute top-0 left-0 w-full h-full overflow-hidden pointer-events-none opacity-60 dark:opacity-40 mix-blend-multiply dark:mix-blend-screen">
          <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] bg-indigo-300/30 dark:bg-indigo-600/20 rounded-full blur-[120px]"></div>
          <div className="absolute bottom-[-20%] right-[-10%] w-[50%] h-[50%] bg-purple-300/30 dark:bg-purple-600/20 rounded-full blur-[120px]"></div>
        </div>

        {/* Beautiful Dotted Grid */}
        <div
          className="absolute inset-0 pointer-events-none opacity-[0.3] dark:opacity-[0.15]"
          style={{
            backgroundImage: 'radial-gradient(circle at 2px 2px, #64748b 2px, transparent 0)',
            backgroundSize: `${32 * viewport.zoom}px ${32 * viewport.zoom}px`,
            backgroundPosition: `${viewport.x}px ${viewport.y}px`
          }}
        />

        {/* Transform Layer */}
        <div
          className="absolute top-0 left-0 w-full h-full transform-gpu origin-top-left"
          style={{ transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})` }}
        >
          {/* Edges layer */}
          <svg className="absolute inset-0 pointer-events-none overflow-visible z-[5]" style={{ width: 10000, height: 10000 }}>
            <defs>
              <marker id="arrowhead" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto" markerUnits="strokeWidth">
                <polygon points="0 0, 8 3, 0 6" fill="#94a3b8" />
              </marker>
              <marker id="arrowhead-active" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto" markerUnits="strokeWidth">
                <polygon points="0 0, 8 3, 0 6" fill="#4f46e5" />
              </marker>
              <marker id="arrowhead-delete" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto" markerUnits="strokeWidth">
                <polygon points="0 0, 8 3, 0 6" fill="#ef4444" />
              </marker>
            </defs>
            {Array.isArray(edges) && edges.map(edge => {
              const sourceNode = Array.isArray(nodes) ? nodes.find(n => n.id === edge.source) : null;
              const targetNode = Array.isArray(nodes) ? nodes.find(n => n.id === edge.target) : null;
              if (!sourceNode || !targetNode || !sourceNode.position || !targetNode.position) return null;

              const geom = getEdgeGeometry(getNodeBox(sourceNode), getNodeBox(targetNode));
              const isHighlighted = selectedNodeId === edge.source || selectedNodeId === edge.target;
              return (
                <g key={edge.id} className="group/edge" data-source={edge.source} data-target={edge.target}>
                  <path
                    d={geom.path}
                    stroke="transparent" strokeWidth={20} fill="none"
                    className="cursor-pointer pointer-events-auto"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => { e.stopPropagation(); deleteEdge(edge.id); }}
                  >
                    <title>Click to disconnect</title>
                  </path>
                  <circle
                    cx={geom.sx}
                    cy={geom.sy}
                    r={3}
                    fill={isHighlighted ? '#4f46e5' : '#94a3b8'}
                    className="transition-colors duration-150 group-hover/edge:fill-rose-500 pointer-events-none"
                  />
                  <path
                    d={geom.path}
                    stroke={isHighlighted ? '#4f46e5' : '#94a3b8'}
                    strokeWidth={isHighlighted ? 2.5 : 2}
                    strokeLinecap="round"
                    fill="none"
                    markerEnd={isHighlighted ? 'url(#arrowhead-active)' : 'url(#arrowhead)'}
                    className="opacity-85 transition-colors duration-150 group-hover/edge:opacity-100 group-hover/edge:stroke-rose-500 group-hover/edge:[marker-end:url(#arrowhead-delete)] pointer-events-none"
                  />
                </g>
              );
            })}

            {/* Active connection line */}
            {connectingFrom.current && currentMousePos.current && (
              (() => {
                const sourceNode = Array.isArray(nodes) ? nodes.find(n => n.id === connectingFrom.current) : null;
                if (!sourceNode || !sourceNode.position) return null;
                const d = getPreviewEdgeGeometry(getNodeBox(sourceNode), currentMousePos.current.x, currentMousePos.current.y);

                return (
                  <path
                    d={d}
                    stroke="#4f46e5" strokeWidth={2.5} strokeLinecap="round" fill="none" strokeDasharray="6,4"
                    className="opacity-85 pointer-events-none"
                  />
                );
              })()
            )}
          </svg>

          {/* Nodes layer */}
          {Array.isArray(nodes) && nodes.map(node => {
            if (!node || !node.position || !node.data) return null;
            const nodeKind = node.data.kind || 'idea';
            const isAiNode = node.data.source === 'ai';
            return (
              <div
                key={node.id}
                data-id={node.id}
                onPointerDown={(e) => handleNodePointerDown(e, node.id)}
                className={`brainstorming-node absolute group flex flex-col gap-2 p-4 rounded-3xl shadow-xl transition-all border-2 overflow-hidden
                  ${nodeKind === 'root' ? 'bg-indigo-600 text-white border-indigo-400/60 shadow-indigo-500/25' : ''}
                  ${nodeKind === 'section' ? 'bg-white/95 dark:bg-slate-900/95 text-slate-900 dark:text-white border-slate-200 dark:border-slate-700' : ''}
                  ${nodeKind === 'idea' ? (node.data.color?.startsWith('#') ? 'text-slate-900' : (resolveStickyColor(node.data.color) || 'bg-yellow-200 text-amber-950 border-yellow-300')) : ''}
                  ${selectedNodeId === node.id ? 'ring-2 ring-indigo-500 ring-offset-2 dark:ring-offset-slate-900 shadow-indigo-500/20 z-50' : 'hover:shadow-2xl z-10'}
                  ${tool === 'connect' ? 'cursor-crosshair' : ''}`}
                style={{
                  left: node.position.x || 0,
                  top: node.position.y || 0,
                  width: `${node.data.width || 200}px`,
                  height: node.data.height ? `${node.data.height}px` : 'max-content',
                  minHeight: 'max-content',
                  backgroundColor: nodeKind === 'idea' && node.data.color?.startsWith('#') ? node.data.color : undefined,
                  borderColor: nodeKind === 'idea' && node.data.color?.startsWith('#') ? `${node.data.color}80` : undefined,
                  boxShadow: nodeKind === 'root' ? '0 28px 70px rgba(79, 70, 229, 0.26)' : undefined,
                  transition: isDraggingNode.current === node.id ? 'none' : 'box-shadow 0.1s ease-out, transform 0.1s ease-out',
                }}
              >
                {/* Resize Handles (Visible when selected) */}
                {selectedNodeId === node.id && (
                  <>
                    {/* Edges */}
                    <div className="absolute top-1/2 -left-1.5 -translate-y-1/2 w-3 h-3 bg-white border-2 border-indigo-500 cursor-col-resize z-40 rounded-sm" onPointerDown={e => handleResizeDown(e, node.id, 'left')} />
                    <div className="absolute top-1/2 -right-1.5 -translate-y-1/2 w-3 h-3 bg-white border-2 border-indigo-500 cursor-col-resize z-40 rounded-sm" onPointerDown={e => handleResizeDown(e, node.id, 'right')} />
                    <div className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-3 h-3 bg-white border-2 border-indigo-500 cursor-row-resize z-40 rounded-sm" onPointerDown={e => handleResizeDown(e, node.id, 'top')} />
                    <div className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-3 h-3 bg-white border-2 border-indigo-500 cursor-row-resize z-40 rounded-sm" onPointerDown={e => handleResizeDown(e, node.id, 'bottom')} />
                  </>
                )}

                {/* Invisible hover-based resize handles for edges (to make it easier to grab without selecting) */}
                <div className="absolute left-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-indigo-500/20 z-30" onPointerDown={e => handleResizeDown(e, node.id, 'left')} />
                <div className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-indigo-500/20 z-30" onPointerDown={e => handleResizeDown(e, node.id, 'right')} />
                <div className="absolute left-0 right-0 top-0 h-2 cursor-row-resize hover:bg-indigo-500/20 z-30" onPointerDown={e => handleResizeDown(e, node.id, 'top')} />
                <div className="absolute left-0 right-0 bottom-0 h-2 cursor-row-resize hover:bg-indigo-500/20 z-30" onPointerDown={e => handleResizeDown(e, node.id, 'bottom')} />
                
                {/* Corners */}
                <div className="absolute top-0 left-0 w-3 h-3 cursor-nwse-resize hover:bg-indigo-500/50 z-40" onPointerDown={e => handleResizeDown(e, node.id, 'top-left')} />
                <div className="absolute top-0 right-0 w-3 h-3 cursor-nesw-resize hover:bg-indigo-500/50 z-40" onPointerDown={e => handleResizeDown(e, node.id, 'top-right')} />
                <div className="absolute bottom-0 left-0 w-3 h-3 cursor-nesw-resize hover:bg-indigo-500/50 z-40" onPointerDown={e => handleResizeDown(e, node.id, 'bottom-left')} />
                <div className="absolute bottom-0 right-0 w-3 h-3 cursor-nwse-resize hover:bg-indigo-500/50 z-40" onPointerDown={e => handleResizeDown(e, node.id, 'bottom-right')} />
                {/* Connection points (dots) */}
                <div
                  className={`absolute -top-3 left-1/2 -translate-x-1/2 w-8 h-8 -mt-2 rounded-full flex items-center justify-center cursor-crosshair transition-opacity z-20 shadow-sm ${selectedNodeId === node.id || tool === 'connect' ? 'opacity-100' : 'opacity-100 lg:opacity-0 lg:group-hover:opacity-100'}`}
                  onPointerDown={e => handleConnectionDotDown(e, node.id)}
                >
                  <div className={`w-4 h-4 rounded-full shadow-sm pointer-events-none ${nodeKind === 'root' ? 'bg-white border-4 border-white/90' : 'bg-white border-4 border-indigo-500'}`} />
                </div>
                <div
                  className={`absolute -bottom-3 left-1/2 -translate-x-1/2 w-8 h-8 -mb-2 rounded-full flex items-center justify-center cursor-crosshair transition-opacity z-20 shadow-sm ${selectedNodeId === node.id || tool === 'connect' ? 'opacity-100' : 'opacity-100 lg:opacity-0 lg:group-hover:opacity-100'}`}
                  onPointerDown={e => handleConnectionDotDown(e, node.id)}
                >
                  <div className={`w-4 h-4 rounded-full shadow-sm pointer-events-none ${nodeKind === 'root' ? 'bg-white border-4 border-white/90' : 'bg-white border-4 border-indigo-500'}`} />
                </div>
                <div
                  className={`absolute top-1/2 -left-3 -translate-y-1/2 w-8 h-8 -ml-2 rounded-full flex items-center justify-center cursor-crosshair transition-opacity z-20 shadow-sm ${selectedNodeId === node.id || tool === 'connect' ? 'opacity-100' : 'opacity-100 lg:opacity-0 lg:group-hover:opacity-100'}`}
                  onPointerDown={e => handleConnectionDotDown(e, node.id)}
                >
                  <div className={`w-4 h-4 rounded-full shadow-sm pointer-events-none ${nodeKind === 'root' ? 'bg-white border-4 border-white/90' : 'bg-white border-4 border-indigo-500'}`} />
                </div>
                <div
                  className={`absolute top-1/2 -right-3 -translate-y-1/2 w-8 h-8 -mr-2 rounded-full flex items-center justify-center cursor-crosshair transition-opacity z-20 shadow-sm ${selectedNodeId === node.id || tool === 'connect' ? 'opacity-100' : 'opacity-100 lg:opacity-0 lg:group-hover:opacity-100'}`}
                  onPointerDown={e => handleConnectionDotDown(e, node.id)}
                >
                  <div className={`w-4 h-4 rounded-full shadow-sm pointer-events-none ${nodeKind === 'root' ? 'bg-white border-4 border-white/90' : 'bg-white border-4 border-indigo-500'}`} />
                </div>

                {/* Drag Handle area (top padding) */}
                <div className="absolute top-0 left-0 w-full h-8 cursor-grab active:cursor-grabbing flex items-center justify-center opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity z-20">
                  <div className="w-10 h-1.5 rounded-full bg-black/10 dark:bg-white/10 mt-2" />
                </div>

                {/* Selected Node Floating Toolbar */}
                {selectedNodeId === node.id && (
                  <div
                    className="absolute -top-14 left-1/2 -translate-x-1/2 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md px-3 py-2 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 flex items-center gap-2 z-50 animate-in fade-in zoom-in-95 cursor-default"
                    onPointerDown={e => e.stopPropagation()}
                  >
                    <div className="flex gap-1 border-r border-slate-200 dark:border-slate-700 pr-2 items-center">
                      {STICKY_COLORS.map(color => (
                        <button type="button"
                          key={color}
                          onClick={() => updateNodeData(node.id, { color })}
                          className={`w-6 h-6 rounded-full border shadow-sm transition-transform hover:scale-110 flex-shrink-0 ${color} ${resolveStickyColor(node.data.color) === color ? 'ring-2 ring-offset-2 ring-indigo-500 dark:ring-offset-slate-900' : ''}`}
                        />
                      ))}
                      <label className={`w-7 h-7 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 shadow-sm transition-transform hover:scale-110 cursor-pointer flex-shrink-0 flex items-center justify-center overflow-hidden relative ${node.data.color?.startsWith('#') ? 'ring-2 ring-offset-2 ring-indigo-500 dark:ring-offset-slate-900' : ''}`} title="Custom Hex Color">
                        <Palette size={14} className="text-slate-500" />
                        <input
                          type="color"
                          value={node.data.color?.startsWith('#') ? node.data.color : '#ffffff'}
                          onChange={(e) => updateNodeData(node.id, { color: e.target.value })}
                          className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                        />
                      </label>
                    </div>
                    <div className="flex gap-1 border-r border-slate-200 dark:border-slate-700 px-2">
                      <button type="button"
                        onClick={() => updateNodeData(node.id, { fontWeight: node.data.fontWeight === 'bold' ? 'normal' : 'bold' })}
                        className={`p-1.5 rounded-lg transition-colors flex items-center justify-center ${node.data.fontWeight === 'bold' ? 'bg-slate-200 dark:bg-slate-700 text-slate-900 dark:text-white' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'}`}
                        title="Toggle Bold"
                      >
                        <Bold size={16} />
                      </button>
                    </div>
                    <button type="button" onClick={() => fileInputRef.current?.click()} className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 rounded-lg transition-colors" title="Attach Image">
                      <ImageIcon size={16} />
                    </button>
                    <button type="button" onClick={() => { setLinkInputValue(node.data.url || ''); setLinkInputNodeId(node.id); }} className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 rounded-lg transition-colors" title="Add/Edit Link">
                      <LinkIcon size={16} />
                    </button>
                    <button type="button" onClick={deleteSelected} className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/30 rounded-lg transition-colors" title="Delete Node">
                      <Trash2 size={16} />
                    </button>
                  </div>
                )}

                {/* Content Wrapper to handle overflow */}
                <div className="w-full flex flex-col mt-4 relative z-10">
                  {(isAiNode || nodeKind !== 'idea') && (
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-[0.18em] ${nodeKind === 'root' ? 'bg-white/15 text-white' : 'bg-indigo-50 text-indigo-600 dark:bg-indigo-900/30 dark:text-indigo-300'}`}>
                        {isAiNode ? <WandSparkles size={10} /> : <Layers3 size={10} />}
                        {nodeKind === 'root' ? 'Board Root' : nodeKind === 'section' ? 'Section' : 'Idea'}
                      </span>
                      {node.data.featureRef && (
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider ${nodeKind === 'root' ? 'bg-white/15 text-white/85' : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-300'}`}>
                          {node.data.featureRef.replace(/_/g, ' ')}
                        </span>
                      )}
                    </div>
                  )}
                  {node.data.imageUrl && (
                    <div
                      className="w-full mb-2 rounded-xl overflow-hidden shrink-0 border border-black/5 dark:border-white/5 bg-black/5 relative z-10 mt-2 pointer-events-auto flex-1 flex flex-col group/image"
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setLightboxUrl(node.data.imageUrl!);
                      }}
                    >
                      <SafeImage src={node.data.imageUrl} alt="Attachment" fallbackText="Image missing, upload again" className={`w-full h-full flex-1 min-h-0 ${node.data.imageFit === 'contain' ? 'object-contain bg-black/10' : 'object-cover'}`} draggable={false} />
                      <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover/image:opacity-100 transition-opacity">
                        <button type="button"
                          onClick={(e) => { e.stopPropagation(); updateNodeData(node.id, { imageFit: node.data.imageFit === 'contain' ? 'cover' : 'contain' }); }}
                          className="p-1.5 bg-black/50 text-white rounded-lg hover:bg-black/70 backdrop-blur-sm transition-colors"
                          title="Toggle Image Fit"
                        >
                          <Expand size={14} />
                        </button>
                        <button type="button"
                          onClick={(e) => { e.stopPropagation(); setLightboxUrl(node.data.imageUrl!); }}
                          className="p-1.5 bg-black/50 text-white rounded-lg hover:bg-black/70 backdrop-blur-sm transition-colors"
                          title="Preview Full Image"
                        >
                          <ZoomIn size={14} />
                        </button>
                        <button type="button"
                          onClick={(e) => { e.stopPropagation(); updateNodeData(node.id, { imageUrl: undefined, imageFit: undefined }); }}
                          className="p-1.5 bg-rose-500/80 text-white rounded-lg hover:bg-rose-600 backdrop-blur-sm transition-colors"
                          title="Delete Image"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  )}

                  <ContentEditableText
                    value={node.data.label || ''}
                    onChange={(val: string) => updateNodeData(node.id, { label: val })}
                    className={`w-full bg-transparent resize-none border-none outline-none ${node.data.fontWeight === 'bold' ? 'font-bold' : 'font-bold'} text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 overflow-hidden text-lg ${node.data.imageUrl ? 'mt-0' : 'mt-2'}`}
                    placeholder="Title..."
                    onPointerDown={(e: React.PointerEvent) => {
                      if (tool !== 'select') e.preventDefault();
                      e.stopPropagation();
                    }}
                  />
                  
                  <ContentEditableText
                    value={node.data.description || ''}
                    onChange={(val: string) => updateNodeData(node.id, { description: val })}
                    className={`w-full bg-transparent resize-none border-none outline-none font-normal text-slate-600 dark:text-slate-300 placeholder-slate-400/70 dark:placeholder-slate-500/70 overflow-hidden text-sm leading-relaxed mt-1`}
                    placeholder="Description..."
                    onPointerDown={(e: React.PointerEvent) => {
                      if (tool !== 'select') e.preventDefault();
                      e.stopPropagation();
                    }}
                  />

                  {/* Optional Link */}
                  {node.data.url && (
                    <div className="mt-2 pt-2 border-t border-black/10 dark:border-white/10 shrink-0 relative z-20 flex justify-center group/link">
                      <button type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPreviewUrl(node.data.url!);
                        }}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/30 dark:hover:bg-indigo-900/50 rounded-lg text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 pointer-events-auto truncate max-w-full transition-colors"
                        onPointerDown={e => e.stopPropagation()}
                      >
                        <ExternalLink size={14} className="shrink-0" />
                        <span className="truncate">{node.data.url.replace(/^https?:\/\//, '')}</span>
                      </button>
                      <button type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          e.preventDefault();
                          updateNodeData(node.id, { url: undefined });
                        }}
                        className="absolute top-1/2 -translate-y-1/2 -right-2 p-1 bg-white dark:bg-slate-800 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-slate-400 hover:text-rose-500 rounded-full opacity-0 group-hover/link:opacity-100 transition-all shadow-sm pointer-events-auto"
                        title="Remove Link"
                      >
                        <X size={12} strokeWidth={3} />
                      </button>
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
              className="absolute pointer-events-none transition-all duration-100 ease-out z-30 flex items-center gap-2"
              style={{ left: cursor.x, top: cursor.y }}
            >
              <MousePointer2 size={24} className="drop-shadow-md -ml-2 -mt-2" style={{ color: cursor.color, fill: cursor.color }} />
              <div
                className="px-2 py-1 rounded-lg text-white text-[10px] font-bold shadow-sm whitespace-nowrap"
                style={{ backgroundColor: cursor.color }}
              >
                {cursor.name}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* AI Studio Modal */}
      {showAiStudio && (
        <div className="fixed inset-0 z-[80] bg-slate-950/55 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-6 animate-in fade-in duration-200" onClick={() => setShowAiStudio(false)}>
          <div
            className="w-full sm:max-w-4xl bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[calc(100dvh-1.5rem)] sm:max-h-[88vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-violet-50 dark:bg-violet-950/30 text-violet-700 dark:text-violet-300 text-[10px] font-bold uppercase tracking-[0.2em] mb-2">
                  <WandSparkles size={11} />
                  AI Studio
                </div>
                <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white truncate">Brainstorming Generator</h3>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
                  Generate a clean, Figma-style brainstorming board from the features already inside the app, then export it as JSON or PDF.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAiStudio(false)}
                className="w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors flex items-center justify-center shrink-0"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-0 flex-1 min-h-0">
              <div className="p-5 sm:p-6 space-y-5 overflow-y-auto">
                {!apiKey && (
                  <div className="rounded-2xl border border-amber-200 bg-amber-50 dark:bg-amber-950/20 dark:border-amber-900/40 p-4 text-sm text-amber-900 dark:text-amber-200">
                    AI is not enabled. Add your Gemini API key in Settings &gt; AI to use this generator.
                  </div>
                )}

                <div className="space-y-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-400">Prompt</label>
                  <textarea
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                    rows={7}
                    className="w-full resize-none rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-4 py-3 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    placeholder="Describe the brainstorming you want to build..."
                  />
                  <div className="flex flex-wrap gap-2">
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
                        className="px-3 py-1.5 rounded-full text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-300 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1.5">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Layout</span>
                    <select
                      value={aiLayout}
                      onChange={(e) => setAiLayout(e.target.value as 'columns' | 'radial' | 'swimlane')}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="columns">Columns</option>
                      <option value="radial">Radial</option>
                      <option value="swimlane">Swimlane</option>
                    </select>
                  </label>
                  <label className="space-y-1.5">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Action</span>
                    <select
                      value={aiMode}
                      onChange={(e) => setAiMode(e.target.value as 'replace' | 'append')}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="replace">Replace current board</option>
                      <option value="append">Append to current board</option>
                    </select>
                  </label>
                </div>

                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-4">
                  <div className="flex items-center justify-between gap-3 mb-3">
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white">Feature catalog</h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400">AI is allowed to use these existing app modules.</p>
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">Locked to product features</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {BRAINSTORM_FEATURE_CATALOG.map(feature => (
                      <span
                        key={feature.id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
                      >
                        <LayoutGrid size={11} className="text-indigo-500" />
                        {feature.label}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="border-t lg:border-t-0 lg:border-l border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-5 sm:p-6 overflow-y-auto space-y-5">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-2">Board preview</h4>
                  {generatedBlueprint ? (
                    <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-lg font-extrabold text-slate-900 dark:text-white">{generatedBlueprint.title}</p>
                          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{generatedBlueprint.description}</p>
                        </div>
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/30 text-indigo-600 dark:text-indigo-300 text-[10px] font-bold uppercase tracking-[0.18em]">
                          <Layers3 size={11} />
                          {generatedBlueprint.layout}
                        </span>
                      </div>
                      <div className="mt-4 space-y-3">
                        {generatedBlueprint.sections.map((section, index) => (
                          <div key={`${section.title}-${index}`} className="rounded-2xl border border-slate-200 dark:border-slate-800 p-3">
                            <div className="flex items-center justify-between gap-3 mb-1">
                              <p className="font-bold text-slate-900 dark:text-white">{section.title}</p>
                              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{section.items.length} items</span>
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">{section.summary}</p>
                            <div className="flex flex-wrap gap-2">
                              {section.items.slice(0, 3).map((item, itemIndex) => (
                                <span key={`${item.title}-${itemIndex}`} className="px-2 py-1 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                  {item.title}
                                </span>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-3xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-sm text-slate-500 dark:text-slate-400 bg-white/70 dark:bg-slate-900/70">
                      Generate a board to see the blueprint preview here.
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">Export</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={handleExportJSON}
                      className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:text-indigo-600 transition-colors"
                    >
                      <FileJson size={15} /> JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportPDF('all')}
                      className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:text-indigo-600 transition-colors"
                    >
                      <FileText size={15} /> PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportPDF('selected')}
                      disabled={!selectedNodeId}
                      className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:text-indigo-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <Send size={15} /> Branch
                    </button>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Export uses the same board data, so AI-generated nodes stay portable and editable.
                  </p>
                </div>
              </div>
            </div>

            <div className="px-5 sm:px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 justify-between">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {apiKey ? 'AI is ready.' : 'Set your Gemini API key in Settings > AI to enable generation.'}
              </div>
              <div className="flex flex-col sm:flex-row gap-2 sm:gap-3">
                <button
                  type="button"
                  onClick={() => setShowAiStudio(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={handleGenerateBrainstormingBoard}
                  disabled={isGeneratingBoard}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold shadow-md shadow-indigo-500/20 inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 disabled:cursor-wait"
                >
                  {isGeneratingBoard ? <Loader2 size={16} className="animate-spin" /> : <WandSparkles size={16} />}
                  {isGeneratingBoard ? 'Generating...' : aiMode === 'append' ? 'Append Board' : 'Generate Board'}
                </button>
              </div>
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
                <UsersIcon size={20} className="text-indigo-600" /> Board Collaborators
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
                          <div className="w-10 h-10 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center text-sm font-bold shadow-sm relative">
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
                    <button type="button" onClick={() => { navigator.clipboard.writeText(inviteLink); showToast.success('Invite link copied!'); }} className="p-2 bg-white dark:bg-slate-700 text-slate-600 dark:text-slate-200 rounded-lg shadow-sm border border-slate-200 dark:border-slate-600 hover:text-indigo-600 transition-colors">
                      <Copy size={16} />
                    </button>
                  </div>
                ) : (
                  <button type="button" onClick={handleGenerateInvite} disabled={isGeneratingInvite} className="w-full flex items-center justify-center gap-2 py-3 bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-700 text-white rounded-xl text-sm font-bold transition-all active:scale-95 disabled:opacity-70">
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
              className="w-full p-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 mb-4 text-slate-900 dark:text-white"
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
              <button type="button" onClick={() => { updateNodeData(linkInputNodeId, { url: linkInputValue }); setLinkInputNodeId(null); }} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold transition-all hover:scale-105 active:scale-95 shadow-md">Save Link</button>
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
