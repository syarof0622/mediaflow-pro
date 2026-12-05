import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import {
  Play,
  Pause,
  RotateCcw,
  Minus,
  Plus,
  Volume2,
  VolumeX,
  Music,
  MinusCircle,
  Maximize2,
  X,
  Palette,
  Circle,
  Square,
  Disc,
  RectangleHorizontal,
} from 'lucide-react';
import { useAppStore } from '../../store/appStore';
import { showToast } from '../../lib/toast';

type TimerVariant = 'orb' | 'card' | 'ring' | 'bar';

const TIMER_VARIANTS: { id: TimerVariant; label: string; icon: React.ComponentType<{ size?: number }> }[] = [
  { id: 'orb', label: 'Orb', icon: Circle },
  { id: 'card', label: 'Card', icon: Square },
  { id: 'ring', label: 'Ring', icon: Disc },
  { id: 'bar', label: 'Bar', icon: RectangleHorizontal },
];

const VARIANT_STORAGE_KEY = 'mfp_floating_timer_variant';
const TIMER_STATE_STORAGE_KEY = 'mfp_floating_timer_state';
const DEFAULT_TIMER_SECONDS = 25 * 60;
const MIN_TIMER_SECONDS = 60;
const MAX_TIMER_SECONDS = 180 * 60;
const PRESETS = [5, 15, 25, 45];

interface PersistedTimerState {
  initialTime: number;
  remainingSeconds: number;
  isRunning: boolean;
  endTimeMs: number | null;
  isMinimized: boolean;
  soundEnabled: boolean;
  completedEndTimeMs: number | null;
}

function clampSeconds(value: unknown, fallback: number, min = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(MAX_TIMER_SECONDS, Math.round(value)));
}

function computeRemainingSeconds(state: Pick<PersistedTimerState, 'isRunning' | 'endTimeMs' | 'remainingSeconds'>): number {
  if (state.isRunning && typeof state.endTimeMs === 'number' && Number.isFinite(state.endTimeMs)) {
    return Math.max(0, Math.ceil((state.endTimeMs - Date.now()) / 1000));
  }
  return clampSeconds(state.remainingSeconds, DEFAULT_TIMER_SECONDS, 0);
}

function loadSavedTimerState(): PersistedTimerState {
  const defaults: PersistedTimerState = {
    initialTime: DEFAULT_TIMER_SECONDS,
    remainingSeconds: DEFAULT_TIMER_SECONDS,
    isRunning: false,
    endTimeMs: null,
    isMinimized: false,
    soundEnabled: true,
    completedEndTimeMs: null,
  };
  try {
    const raw = localStorage.getItem(TIMER_STATE_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PersistedTimerState>;
    const initialTime = clampSeconds(parsed.initialTime, DEFAULT_TIMER_SECONDS, MIN_TIMER_SECONDS);
    const remainingSeconds = clampSeconds(parsed.remainingSeconds, initialTime, 0);
    const endTimeMs =
      typeof parsed.endTimeMs === 'number' && Number.isFinite(parsed.endTimeMs) ? parsed.endTimeMs : null;
    return {
      initialTime,
      remainingSeconds,
      isRunning: Boolean(parsed.isRunning && endTimeMs !== null),
      endTimeMs,
      isMinimized: Boolean(parsed.isMinimized),
      soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
      completedEndTimeMs:
        typeof parsed.completedEndTimeMs === 'number' && Number.isFinite(parsed.completedEndTimeMs)
          ? parsed.completedEndTimeMs
          : null,
    };
  } catch {
    return defaults;
  }
}

function saveTimerState(state: PersistedTimerState): void {
  try {
    localStorage.setItem(TIMER_STATE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

function loadSavedVariant(): TimerVariant {
  try {
    const raw = localStorage.getItem(VARIANT_STORAGE_KEY);
    if (raw === 'orb' || raw === 'card' || raw === 'ring' || raw === 'bar') {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return 'orb';
}

let sharedAudioCtx: AudioContext | null = null;
let cachedCompletionWavUrl: string | null = null;

function getSharedAudioContext(): AudioContext | null {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function unlockAudioContext(): AudioContext | null {
  const ctx = getSharedAudioContext();
  if (!ctx) return null;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
  try {
    const silentBuffer = ctx.createBuffer(1, 1, 22050);
    const src = ctx.createBufferSource();
    src.buffer = silentBuffer;
    src.connect(ctx.destination);
    src.start(0);
  } catch {
    // ignore iOS/Safari unlock errors
  }
  return ctx;
}

function getCompletionWavUrl(): string {
  if (cachedCompletionWavUrl) return cachedCompletionWavUrl;
  const sampleRate = 22050;
  const durationSec = 1.65;
  const totalSamples = Math.floor(sampleRate * durationSec);
  const buffer = new ArrayBuffer(44 + totalSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + totalSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, totalSamples * 2, true);

  const chimes = [
    { start: 0.0, freq: 523.25 },
    { start: 0.14, freq: 659.25 },
    { start: 0.28, freq: 783.99 },
    { start: 0.44, freq: 1046.5 },
    { start: 0.85, freq: 659.25 },
    { start: 1.0, freq: 783.99 },
    { start: 1.15, freq: 1046.5 },
  ];

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;
    for (const c of chimes) {
      const dt = t - c.start;
      if (dt >= 0 && dt < 0.55) {
        const env = Math.min(1, dt / 0.015) * Math.exp(-dt * 7.5);
        sample += (Math.sin(2 * Math.PI * c.freq * dt) + 0.28 * Math.sin(4 * Math.PI * c.freq * dt)) * env * 0.35;
      }
    }
    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(44 + i * 2, clamped * 32767, true);
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  cachedCompletionWavUrl = URL.createObjectURL(blob);
  return cachedCompletionWavUrl;
}

function playBellPhrase(ctx: AudioContext, notes: { offset: number; freq: number; gainPeak: number; dur: number }[]) {
  notes.forEach(({ offset, freq, gainPeak, dur }) => {
    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    overtone.type = 'triangle';
    overtone.frequency.value = freq * 2;

    const overtoneGain = ctx.createGain();
    overtoneGain.gain.value = 0.22;

    const start = ctx.currentTime + offset;
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.linearRampToValueAtTime(gainPeak, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, start + dur);

    osc.connect(gain);
    overtone.connect(overtoneGain);
    overtoneGain.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    overtone.start(start);
    osc.stop(start + dur + 0.05);
    overtone.stop(start + dur + 0.05);
  });
}

function playShortPing() {
  try {
    const ctx = unlockAudioContext();
    if (!ctx) return;
    playBellPhrase(ctx, [
      { offset: 0, freq: 783.99, gainPeak: 0.2, dur: 0.22 },
      { offset: 0.09, freq: 1046.5, gainPeak: 0.24, dur: 0.32 },
    ]);
  } catch {
    // ignore Web Audio block
  }
}

function playCompletionChime() {
  try {
    const ctx = unlockAudioContext();
    if (ctx && ctx.state === 'running') {
      playBellPhrase(ctx, [
        { offset: 0.0, freq: 523.25, gainPeak: 0.32, dur: 0.45 },
        { offset: 0.14, freq: 659.25, gainPeak: 0.32, dur: 0.45 },
        { offset: 0.28, freq: 783.99, gainPeak: 0.34, dur: 0.5 },
        { offset: 0.44, freq: 1046.5, gainPeak: 0.36, dur: 0.6 },
        { offset: 0.85, freq: 659.25, gainPeak: 0.3, dur: 0.45 },
        { offset: 1.0, freq: 783.99, gainPeak: 0.34, dur: 0.5 },
        { offset: 1.15, freq: 1046.5, gainPeak: 0.38, dur: 0.75 },
      ]);
      return;
    }
  } catch {
    // fallback to HTMLAudioElement below
  }

  try {
    const audio = new Audio(getCompletionWavUrl());
    audio.volume = 0.85;
    void audio.play().catch(() => {});
  } catch {
    // ignore playback block
  }
}

export function FloatingTimer() {
  const { isFloatingTimerOpen, setFloatingTimerOpen } = useAppStore();
  const [initialTimer] = useState<PersistedTimerState>(loadSavedTimerState);
  const [initialTime, setInitialTime] = useState<number>(initialTimer.initialTime);
  const [timeLeft, setTimeLeft] = useState<number>(() => computeRemainingSeconds(initialTimer));
  const [isRunning, setIsRunning] = useState<boolean>(() => {
    if (!initialTimer.isRunning) return false;
    return computeRemainingSeconds(initialTimer) > 0;
  });
  const [endTimeMs, setEndTimeMs] = useState<number | null>(() => {
    if (!initialTimer.isRunning || initialTimer.endTimeMs === null) return null;
    return computeRemainingSeconds(initialTimer) > 0 ? initialTimer.endTimeMs : null;
  });
  const [isMinimized, setIsMinimized] = useState<boolean>(initialTimer.isMinimized);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(initialTimer.soundEnabled);
  const [ambientEnabled, setAmbientEnabled] = useState(false);
  const [justCompleted, setJustCompleted] = useState(false);
  const [variant, setVariant] = useState<TimerVariant>(loadSavedVariant);
  const [showStylePicker, setShowStylePicker] = useState(false);

  const ambientStopRef = useRef<(() => void) | null>(null);
  const savedDocTitleRef = useRef<string | null>(null);

  const commitState = (next: PersistedTimerState) => {
    saveTimerState(next);
    setInitialTime(next.initialTime);
    setTimeLeft(computeRemainingSeconds(next));
    setIsRunning(next.isRunning);
    setEndTimeMs(next.endTimeMs);
    setIsMinimized(next.isMinimized);
    setSoundEnabled(next.soundEnabled);
    if (next.isRunning) {
      setJustCompleted(false);
      if (!isFloatingTimerOpen) {
        setFloatingTimerOpen(true);
      }
    }
  };

  const stopAmbient = () => {
    if (ambientStopRef.current) {
      ambientStopRef.current();
      ambientStopRef.current = null;
    }
  };

  const triggerCompletionAlert = (playChime: boolean) => {
    setJustCompleted(true);
    showToast.success('Focus Timer selesai! Sesi fokus telah berakhir.');
    if (playChime) {
      playCompletionChime();
    }
    try {
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification('Focus Timer Selesai!', {
          body: 'Sesi fokus Anda di Media Flow Pro telah berakhir.',
          tag: 'mfp-focus-timer-complete',
        });
      }
    } catch {
      // ignore notification errors
    }
    if (document.hidden) {
      if (savedDocTitleRef.current === null) {
        savedDocTitleRef.current = document.title;
      }
      document.title = '⏰ Timer Selesai! — Media Flow Pro';
    }
  };

  useEffect(() => {
    const restoreTitle = () => {
      if (savedDocTitleRef.current !== null && !document.hidden) {
        document.title = savedDocTitleRef.current;
        savedDocTitleRef.current = null;
      }
    };
    window.addEventListener('focus', restoreTitle);
    document.addEventListener('visibilitychange', restoreTitle);
    return () => {
      window.removeEventListener('focus', restoreTitle);
      document.removeEventListener('visibilitychange', restoreTitle);
    };
  }, []);

  useEffect(() => {
    if (!isFloatingTimerOpen || !ambientEnabled) {
      stopAmbient();
      return;
    }
    try {
      const ctx = unlockAudioContext();
      if (!ctx) return;

      // Normalized Paul Kellet pink noise (warm rain texture, clearly audible) + gentle warm Cmaj chord hum
      const bufferSize = 4 * ctx.sampleRate;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      let b0 = 0; let b1 = 0; let b2 = 0; let b3 = 0; let b4 = 0; let b5 = 0; let b6 = 0;
      let peak = 0.001;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
        b6 = white * 0.115926;
        output[i] = pink;
        const abs = Math.abs(pink);
        if (abs > peak) peak = abs;
      }
      const norm = 0.85 / peak;
      for (let i = 0; i < bufferSize; i++) {
        output[i] *= norm;
      }

      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.001, ctx.currentTime);
      masterGain.gain.linearRampToValueAtTime(1.0, ctx.currentTime + 0.3);
      masterGain.connect(ctx.destination);

      const noiseSource = ctx.createBufferSource();
      noiseSource.buffer = noiseBuffer;
      noiseSource.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1100;

      const noiseGain = ctx.createGain();
      noiseGain.gain.value = 0.24;

      noiseSource.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(masterGain);
      noiseSource.start();

      // Gentle warm ambient focus pad (G3, C4, E4)
      const padOscs: OscillatorNode[] = [];
      const padFilter = ctx.createBiquadFilter();
      padFilter.type = 'lowpass';
      padFilter.frequency.value = 650;
      const padGain = ctx.createGain();
      padGain.gain.value = 0.025;
      padFilter.connect(padGain);
      padGain.connect(masterGain);

      [196.0, 261.63, 329.63].forEach((freq) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        osc.connect(padFilter);
        osc.start();
        padOscs.push(osc);
      });

      ambientStopRef.current = () => {
        try {
          noiseSource.stop();
          noiseSource.disconnect();
        } catch {
          // ignore
        }
        padOscs.forEach((osc) => {
          try {
            osc.stop();
            osc.disconnect();
          } catch {
            // ignore
          }
        });
        try {
          masterGain.disconnect();
        } catch {
          // ignore
        }
      };
    } catch {
      setAmbientEnabled(false);
    }
    return () => {
      stopAmbient();
    };
  }, [ambientEnabled, isFloatingTimerOpen]);

  // Ensure running countdown re-opens widget if state was restored active and handles background completion cleanly.
  useEffect(() => {
    const saved = loadSavedTimerState();
    if (saved.isRunning && saved.endTimeMs !== null) {
      const remaining = computeRemainingSeconds(saved);
      if (remaining > 0) {
        if (!isFloatingTimerOpen) {
          setFloatingTimerOpen(true);
        }
      } else if (saved.completedEndTimeMs !== saved.endTimeMs) {
        saveTimerState({
          ...saved,
          isRunning: false,
          endTimeMs: null,
          remainingSeconds: 0,
          completedEndTimeMs: saved.endTimeMs,
        });
        setIsRunning(false);
        setEndTimeMs(null);
        setTimeLeft(0);
        triggerCompletionAlert(saved.soundEnabled);
      }
    }
  }, [isFloatingTimerOpen, setFloatingTimerOpen]);

  // Wall-clock tick loop + visibility/focus recovery so background tab throttling never stops the countdown.
  useEffect(() => {
    if (!isRunning || endTimeMs === null) return;

    const completeSession = (targetEndTimeMs: number, playChime: boolean) => {
      const latest = loadSavedTimerState();
      if (latest.completedEndTimeMs !== targetEndTimeMs) {
        saveTimerState({
          ...latest,
          isRunning: false,
          endTimeMs: null,
          remainingSeconds: 0,
          completedEndTimeMs: targetEndTimeMs,
        });
        triggerCompletionAlert(playChime);
      }
      setIsRunning(false);
      setEndTimeMs(null);
      setTimeLeft(0);
    };

    const syncClock = () => {
      const remaining = Math.max(0, Math.ceil((endTimeMs - Date.now()) / 1000));
      setTimeLeft((prev) => (prev === remaining ? prev : remaining));
      if (remaining === 0) {
        completeSession(endTimeMs, soundEnabled);
      }
    };

    syncClock();
    const interval = window.setInterval(syncClock, 250);
    const handleVisibilityOrFocus = () => {
      if (!document.hidden) {
        syncClock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', syncClock);
    window.addEventListener('pageshow', syncClock);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', syncClock);
      window.removeEventListener('pageshow', syncClock);
    };
  }, [isRunning, endTimeMs, soundEnabled]);

  // Synchronize timer open state, running countdown, and visual style across browser tabs.
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'floating_timer_open') {
        setFloatingTimerOpen(e.newValue === 'true');
        return;
      }
      if (e.key === VARIANT_STORAGE_KEY) {
        setVariant(loadSavedVariant());
        return;
      }
      if (e.key === TIMER_STATE_STORAGE_KEY) {
        const synced = loadSavedTimerState();
        const rem = computeRemainingSeconds(synced);
        const active = synced.isRunning && rem > 0;
        setInitialTime(synced.initialTime);
        setTimeLeft(rem);
        setIsRunning(active);
        setEndTimeMs(active ? synced.endTimeMs : null);
        setIsMinimized(synced.isMinimized);
        setSoundEnabled(synced.soundEnabled);
        if (active) {
          setFloatingTimerOpen(true);
        }
      }
    };

    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('storage', handleStorage);
    };
  }, [setFloatingTimerOpen]);

  if (!isFloatingTimerOpen) return null;

  const selectVariant = (next: TimerVariant) => {
    setVariant(next);
    try {
      localStorage.setItem(VARIANT_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  };

  const toggleRunning = () => {
    unlockAudioContext();
    const current = loadSavedTimerState();
    if (isRunning && endTimeMs !== null) {
      const remaining = Math.max(0, Math.ceil((endTimeMs - Date.now()) / 1000));
      commitState({
        ...current,
        initialTime,
        remainingSeconds: remaining,
        isRunning: false,
        endTimeMs: null,
        isMinimized,
        soundEnabled,
      });
      return;
    }

    try {
      if ('Notification' in window && Notification.permission === 'default') {
        void Notification.requestPermission().catch(() => {});
      }
    } catch {
      // ignore Notification permission prompt error
    }

    const startSeconds = timeLeft > 0 ? timeLeft : initialTime;
    const nextEndTimeMs = Date.now() + startSeconds * 1000;
    commitState({
      ...current,
      initialTime,
      remainingSeconds: startSeconds,
      isRunning: true,
      endTimeMs: nextEndTimeMs,
      isMinimized,
      soundEnabled,
      completedEndTimeMs: null,
    });
  };

  const updateMinimized = (minimized: boolean) => {
    const current = loadSavedTimerState();
    const remaining = isRunning && endTimeMs !== null
      ? Math.max(0, Math.ceil((endTimeMs - Date.now()) / 1000))
      : timeLeft;
    commitState({
      ...current,
      initialTime,
      remainingSeconds: remaining,
      isRunning,
      endTimeMs,
      isMinimized: minimized,
      soundEnabled,
    });
  };

  const toggleSound = () => {
    const nextSound = !soundEnabled;
    if (nextSound) {
      unlockAudioContext();
      playShortPing();
      showToast.info('Suara alarm selesai diaktifkan');
    } else {
      showToast.info('Suara alarm selesai dimatikan');
    }
    const current = loadSavedTimerState();
    const remaining = isRunning && endTimeMs !== null
      ? Math.max(0, Math.ceil((endTimeMs - Date.now()) / 1000))
      : timeLeft;
    commitState({
      ...current,
      initialTime,
      remainingSeconds: remaining,
      isRunning,
      endTimeMs,
      isMinimized,
      soundEnabled: nextSound,
    });
  };

  const toggleAmbient = () => {
    const next = !ambientEnabled;
    if (next) {
      unlockAudioContext();
      showToast.info('Suara fokus ambient aktif');
    }
    setAmbientEnabled(next);
  };

  const setPresetMinutes = (mins: number) => {
    setJustCompleted(false);
    const secs = mins * 60;
    const current = loadSavedTimerState();
    commitState({
      ...current,
      initialTime: secs,
      remainingSeconds: secs,
      isRunning: false,
      endTimeMs: null,
      isMinimized,
      soundEnabled,
      completedEndTimeMs: null,
    });
  };

  const adjustTime = (mins: number) => {
    if (!isRunning) {
      setJustCompleted(false);
      const newTime = Math.max(MIN_TIMER_SECONDS, Math.min(MAX_TIMER_SECONDS, initialTime + mins * 60));
      const current = loadSavedTimerState();
      commitState({
        ...current,
        initialTime: newTime,
        remainingSeconds: newTime,
        isRunning: false,
        endTimeMs: null,
        isMinimized,
        soundEnabled,
        completedEndTimeMs: null,
      });
    }
  };

  const resetTimer = () => {
    setJustCompleted(false);
    const current = loadSavedTimerState();
    commitState({
      ...current,
      initialTime,
      remainingSeconds: initialTime,
      isRunning: false,
      endTimeMs: null,
      isMinimized,
      soundEnabled,
      completedEndTimeMs: null,
    });
  };

  const closeTimer = () => {
    setJustCompleted(false);
    const current = loadSavedTimerState();
    const remaining = isRunning && endTimeMs !== null
      ? Math.max(0, Math.ceil((endTimeMs - Date.now()) / 1000))
      : timeLeft;
    saveTimerState({
      ...current,
      initialTime,
      remainingSeconds: remaining,
      isRunning: false,
      endTimeMs: null,
      isMinimized,
      soundEnabled,
    });
    setIsRunning(false);
    setEndTimeMs(null);
    setTimeLeft(remaining);
    setAmbientEnabled(false);
    setFloatingTimerOpen(false);
  };

  const formatTime = (time: number) => {
    const m = Math.floor(time / 60).toString().padStart(2, '0');
    const s = (time % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  const progressRatio = initialTime > 0 ? Math.max(0, Math.min(1, timeLeft / initialTime)) : 0;
  const elapsedRatio = 1 - progressRatio;
  const stopDrag = (e: React.PointerEvent) => e.stopPropagation();

  if (isMinimized) {
    return (
      <motion.div
        drag
        dragMomentum={false}
        initial={{ opacity: 0, scale: 0.85 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.85 }}
        className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] sm:bottom-6 right-3 sm:right-6 z-[100] bg-white dark:bg-slate-900 shadow-lg rounded-full px-3.5 sm:px-4 py-2 flex items-center gap-2 sm:gap-2.5 border border-[#EAECEF] dark:border-slate-700 cursor-move"
      >
        <span className={`w-2 h-2 rounded-full ${justCompleted ? 'bg-emerald-500 animate-ping' : 'bg-[#7C6AF2] animate-pulse'} shrink-0`} />
        <span className="font-mono font-bold text-base text-[#14151A] dark:text-white pointer-events-none tabular-nums">
          {justCompleted ? 'Selesai!' : formatTime(timeLeft)}
        </span>
        <button
          type="button"
          onPointerDown={stopDrag}
          onClick={toggleRunning}
          aria-label={isRunning ? 'Pause timer' : 'Start timer'}
          className="p-1.5 rounded-full hover:bg-[#F4F5F7] dark:hover:bg-slate-800 text-[#14151A] dark:text-slate-200 transition-colors cursor-pointer"
        >
          {isRunning ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" className="ml-0.5" />}
        </button>
        <button
          type="button"
          onPointerDown={stopDrag}
          onClick={() => updateMinimized(false)}
          aria-label="Expand timer"
          className="p-1.5 rounded-full hover:bg-[#F4F5F7] dark:hover:bg-slate-800 text-[#666D7C] dark:text-slate-300 transition-colors cursor-pointer"
        >
          <Maximize2 size={15} />
        </button>
        <button
          type="button"
          onPointerDown={stopDrag}
          onClick={closeTimer}
          aria-label="Close timer"
          className="p-1.5 rounded-full hover:bg-red-50 dark:hover:bg-red-950/40 text-red-500 transition-colors cursor-pointer"
        >
          <X size={15} />
        </button>
      </motion.div>
    );
  }

  const ringRadius = 92;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - progressRatio);

  const renderStylePicker = () => (
    <div
      onPointerDown={stopDrag}
      className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-2xl shadow-lg border border-[#EAECEF] dark:border-slate-700 p-1.5 flex items-center gap-1"
    >
      {TIMER_VARIANTS.map((item) => {
        const Icon = item.icon;
        const active = variant === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => selectVariant(item.id)}
            className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
              active
                ? 'bg-[#18181B] dark:bg-[#7C6AF2] text-white'
                : 'text-[#666D7C] dark:text-slate-300 hover:bg-[#F4F5F7] dark:hover:bg-slate-800 hover:text-[#14151A]'
            }`}
          >
            <Icon size={12} />
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>
  );

  const renderTopControls = () => (
    <div
      onPointerDown={stopDrag}
      className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-full shadow-lg border border-[#EAECEF] dark:border-slate-700 px-3.5 py-1.5 flex items-center gap-3"
    >
      <button
        type="button"
        onClick={toggleAmbient}
        title={ambientEnabled ? 'Matikan suara fokus ambient' : 'Putar suara fokus ambient'}
        aria-label="Toggle focus ambient sound"
        className={`transition-colors cursor-pointer ${
          ambientEnabled ? 'text-[#7C6AF2]' : 'text-[#666D7C] dark:text-slate-400 hover:text-[#7C6AF2]'
        }`}
      >
        <Music size={15} />
      </button>
      <button
        type="button"
        onClick={toggleSound}
        title={soundEnabled ? 'Mute completion chime' : 'Unmute completion chime'}
        aria-label="Toggle timer sound"
        className="text-[#666D7C] dark:text-slate-400 hover:text-[#7C6AF2] transition-colors cursor-pointer"
      >
        {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
      </button>
      <button
        type="button"
        onClick={() => setShowStylePicker((prev) => !prev)}
        title="Switch timer shape & style"
        aria-label="Switch timer design"
        className={`transition-colors cursor-pointer flex items-center gap-1 text-[11px] font-semibold ${
          showStylePicker ? 'text-[#7C6AF2]' : 'text-[#666D7C] dark:text-slate-400 hover:text-[#14151A] dark:hover:text-white'
        }`}
      >
        <Palette size={15} />
      </button>
      <div className="w-px h-3.5 bg-[#EAECEF] dark:bg-slate-700" />
      <button
        type="button"
        onClick={() => updateMinimized(true)}
        title="Minimize timer"
        aria-label="Minimize timer"
        className="text-[#666D7C] dark:text-slate-400 hover:text-[#14151A] dark:hover:text-white transition-colors cursor-pointer"
      >
        <MinusCircle size={15} />
      </button>
      <button
        type="button"
        onClick={closeTimer}
        title="Close timer"
        aria-label="Close timer"
        className="text-[#666D7C] dark:text-slate-400 hover:text-red-500 transition-colors cursor-pointer"
      >
        <X size={15} />
      </button>
    </div>
  );

  const renderPresets = (compact = false) => (
    <div onPointerDown={stopDrag} className={`flex items-center ${compact ? 'gap-1' : 'gap-1.5'} pointer-events-auto`}>
      {PRESETS.map((m) => {
        const active = Math.floor(initialTime / 60) === m;
        return (
          <button
            key={m}
            type="button"
            onClick={() => setPresetMinutes(m)}
            className={`${compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px]'} rounded-full font-semibold transition-colors cursor-pointer ${
              active
                ? 'bg-[#7C6AF2] text-white'
                : 'bg-[#F4F5F7] dark:bg-slate-800 text-[#666D7C] dark:text-slate-300 hover:text-[#14151A] dark:hover:text-white'
            }`}
          >
            {m}m
          </button>
        );
      })}
    </div>
  );

  const renderAdjustPill = () => (
    <div
      onPointerDown={stopDrag}
      className="bg-[#F4F5F7] dark:bg-slate-800 border border-[#EAECEF] dark:border-slate-700 rounded-full px-3 py-0.5 flex items-center gap-3 pointer-events-auto"
    >
      <button
        type="button"
        onClick={() => adjustTime(-1)}
        disabled={isRunning || initialTime <= 60}
        aria-label="Decrease 1 minute"
        className="text-[#666D7C] hover:text-[#14151A] dark:hover:text-white disabled:opacity-40 transition-colors cursor-pointer"
      >
        <Minus size={12} />
      </button>
      <span className="text-[11px] font-semibold text-[#14151A] dark:text-slate-300 min-w-[2.5rem] text-center tabular-nums">
        {Math.floor(initialTime / 60)} min
      </span>
      <button
        type="button"
        onClick={() => adjustTime(1)}
        disabled={isRunning}
        aria-label="Increase 1 minute"
        className="text-[#666D7C] hover:text-[#14151A] dark:hover:text-white disabled:opacity-40 transition-colors cursor-pointer"
      >
        <Plus size={12} />
      </button>
    </div>
  );

  const renderPlayReset = (darkSize = 'w-11 h-11', resetSize = 'w-10 h-10') => (
    <div onPointerDown={stopDrag} className="flex items-center gap-2.5 pointer-events-auto">
      <button
        type="button"
        onClick={toggleRunning}
        aria-label={isRunning ? 'Pause timer' : 'Start timer'}
        className={`${darkSize} bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] text-white rounded-full flex items-center justify-center transition-transform active:scale-95 cursor-pointer`}
      >
        {isRunning ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" className="ml-0.5" />}
      </button>
      <button
        type="button"
        onClick={resetTimer}
        aria-label="Reset timer"
        className={`${resetSize} bg-white dark:bg-slate-800 text-[#666D7C] dark:text-slate-300 border border-[#EAECEF] dark:border-slate-700 hover:bg-[#F4F5F7] dark:hover:bg-slate-700 rounded-full flex items-center justify-center transition-transform active:scale-95 cursor-pointer`}
      >
        <RotateCcw size={15} />
      </button>
    </div>
  );

  return (
    <motion.div
      drag
      dragMomentum={false}
      initial={{ opacity: 0, y: 40, scale: 0.92 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 40, scale: 0.92 }}
      className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] sm:bottom-6 right-3 sm:right-6 z-[100] flex flex-col items-center gap-2 cursor-move max-w-[calc(100vw-1.5rem)]"
    >
      {renderTopControls()}
      {justCompleted && (
        <div
          onPointerDown={stopDrag}
          className="bg-emerald-600 text-white rounded-full shadow-lg px-3.5 py-1 text-[11px] font-bold flex items-center gap-2 animate-bounce"
        >
          <span>Waktu Focus selesai!</span>
          <button
            type="button"
            onClick={() => setJustCompleted(false)}
            aria-label="Tutup notifikasi selesai"
            className="opacity-80 hover:opacity-100 cursor-pointer"
          >
            <X size={12} />
          </button>
        </div>
      )}
      {showStylePicker && renderStylePicker()}

      {variant === 'orb' && (
        <div className="w-52 h-52 sm:w-60 sm:h-60 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl rounded-full shadow-xl border-4 border-[#EAECEF] dark:border-slate-700 flex flex-col items-center justify-center relative overflow-hidden">
          <div
            className="absolute bottom-0 left-0 right-0 bg-[#F4F1FE] dark:bg-indigo-950/35 transition-all duration-1000 ease-linear"
            style={{ height: `${progressRatio * 100}%` }}
          />
          <div className="relative z-10 flex flex-col items-center pointer-events-none">
            <div className="mb-2">{renderPresets(true)}</div>
            <div className="mb-2">{renderAdjustPill()}</div>
            <div className="text-[2.75rem] leading-none font-bold text-[#14151A] dark:text-white mb-2 font-mono tracking-tight tabular-nums">
              {formatTime(timeLeft)}
            </div>
            <div className="w-28 h-1 bg-[#7C6AF2] rounded-full mb-3.5" />
            {renderPlayReset()}
          </div>
        </div>
      )}

      {variant === 'card' && (
        <div className="w-[296px] sm:w-[320px] bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl rounded-2xl shadow-xl border border-[#EAECEF] dark:border-slate-700 p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className={`w-2 h-2 rounded-full ${isRunning ? 'bg-emerald-500 animate-pulse' : 'bg-[#7C6AF2]'}`} />
              <span className="text-xs font-semibold text-[#14151A] dark:text-white">Focus Timer</span>
            </div>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#F4F1FE] dark:bg-indigo-950/40 text-[#7C6AF2]">
              {Math.round(elapsedRatio * 100)}% done
            </span>
          </div>

          <div className="bg-[#F8F9FB] dark:bg-slate-800/70 border border-[#EAECEF] dark:border-slate-700/80 rounded-xl px-4 py-3 flex items-center justify-between">
            <div className="text-[2.35rem] leading-none font-bold text-[#14151A] dark:text-white font-mono tracking-tight tabular-nums">
              {formatTime(timeLeft)}
            </div>
            {renderAdjustPill()}
          </div>

          <div className="w-full h-1.5 bg-[#F4F5F7] dark:bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#7C6AF2] rounded-full transition-all duration-1000 ease-linear"
              style={{ width: `${progressRatio * 100}%` }}
            />
          </div>

          <div className="flex items-center justify-between pt-0.5">
            {renderPresets(true)}
            {renderPlayReset('w-9 h-9', 'w-9 h-9')}
          </div>
        </div>
      )}

      {variant === 'ring' && (
        <div className="w-56 sm:w-64 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl rounded-3xl shadow-xl border border-[#EAECEF] dark:border-slate-700 p-4 flex flex-col items-center gap-3">
          <div className="relative w-44 h-44 sm:w-48 sm:h-48 flex items-center justify-center">
            <svg className="w-full h-full -rotate-90" viewBox="0 0 210 210">
              <circle
                cx="105"
                cy="105"
                r={ringRadius}
                fill="none"
                stroke="currentColor"
                strokeWidth="10"
                className="text-[#F4F5F7] dark:text-slate-800"
              />
              <circle
                cx="105"
                cy="105"
                r={ringRadius}
                fill="none"
                stroke="#7C6AF2"
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                className="transition-all duration-1000 ease-linear"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#949BA8]">
                {isRunning ? 'Focusing' : 'Ready'}
              </span>
              <div className="text-[2.35rem] leading-none font-bold text-[#14151A] dark:text-white font-mono tracking-tight tabular-nums">
                {formatTime(timeLeft)}
              </div>
              {renderAdjustPill()}
            </div>
          </div>

          <div className="w-full flex items-center justify-between pt-1 border-t border-[#EAECEF] dark:border-slate-800">
            {renderPresets(true)}
            {renderPlayReset('w-9 h-9', 'w-9 h-9')}
          </div>
        </div>
      )}

      {variant === 'bar' && (
        <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl rounded-2xl shadow-xl border border-[#EAECEF] dark:border-slate-700 px-3.5 py-2.5 flex flex-wrap sm:flex-nowrap items-center gap-3">
          <div className="flex items-center gap-2.5">
            <span className={`w-2.5 h-2.5 rounded-full ${isRunning ? 'bg-emerald-500 animate-pulse' : 'bg-[#7C6AF2]'}`} />
            <span className="text-2xl leading-none font-bold text-[#14151A] dark:text-white font-mono tracking-tight tabular-nums">
              {formatTime(timeLeft)}
            </span>
          </div>
          <div className="hidden sm:block w-px h-6 bg-[#EAECEF] dark:bg-slate-700" />
          {renderPresets(true)}
          {renderPlayReset('w-9 h-9', 'w-8 h-8')}
        </div>
      )}
    </motion.div>
  );
}
