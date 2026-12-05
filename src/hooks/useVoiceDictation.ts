import { useCallback, useEffect, useRef, useState } from 'react';
import { aiAgentService } from '../services/aiAgentService';
import { showToast } from '../lib/toast';

export type DictationStatus = 'idle' | 'listening' | 'recording' | 'transcribing';
export type DictationMode = 'speech' | 'gemini-fallback' | null;

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function canRecordAudioFallback(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined'
  );
}

function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return 'audio/webm';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || 'audio/webm';
}

function appendDictatedText(prefix: string, additions: string[]): string {
  const joined = additions.map((s) => s.trim()).filter(Boolean).join(' ').trim();
  if (!prefix) return joined;
  if (!joined) return prefix;
  return /[\s\n]$/.test(prefix) ? `${prefix}${joined}` : `${prefix} ${joined}`;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Gagal membaca rekaman audio.'));
    reader.readAsDataURL(blob);
  });
}

interface UseVoiceDictationOptions {
  currentText: string;
  onTextChange: (nextText: string) => void;
  workspaceId?: string | null;
  onCompleteFocus?: () => void;
}

const MAX_FALLBACK_RECORDING_SECONDS = 90;

/**
 * Hybrid voice dictation hook:
 * 1. Primary: browser Web Speech API for real-time zero-quota live dictation.
 * 2. Fallback: MediaRecorder + Gemini server proxy (/api/ai-proxy.php) when Web Speech is unavailable or fails.
 */
export function useVoiceDictation({
  currentText,
  onTextChange,
  workspaceId,
  onCompleteFocus,
}: UseVoiceDictationOptions) {
  const [status, setStatus] = useState<DictationStatus>('idle');
  const [mode, setMode] = useState<DictationMode>(null);
  const [recordingSeconds, setRecordingSeconds] = useState(0);

  const currentTextRef = useRef(currentText);
  currentTextRef.current = currentText;

  const onTextChangeRef = useRef(onTextChange);
  onTextChangeRef.current = onTextChange;

  const workspaceIdRef = useRef(workspaceId);
  workspaceIdRef.current = workspaceId;

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const speechPrefixRef = useRef('');
  const manualStopRef = useRef(false);
  const fallbackTriggeredRef = useRef(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const unmountedRef = useRef(false);

  const isSupported =
    typeof window !== 'undefined' &&
    (Boolean(getSpeechRecognitionCtor()) || canRecordAudioFallback());

  const stopTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setRecordingSeconds(0);
  }, []);

  const releaseStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  const startGeminiRecorderFallback = useCallback(async () => {
    if (!canRecordAudioFallback()) {
      showToast.error('Browser tidak mendukung Live Dictate maupun rekaman mikrofon.');
      setStatus('idle');
      setMode(null);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = pickSupportedAudioMimeType();
      const recorder = new MediaRecorder(stream, {
        mimeType,
        audioBitsPerSecond: 32_000,
      });
      recorderRef.current = recorder;
      chunksRef.current = [];
      manualStopRef.current = false;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        stopTimer();
        releaseStream();
        recorderRef.current = null;

        const chunks = chunksRef.current;
        chunksRef.current = [];
        if (unmountedRef.current || chunks.length === 0) {
          if (!unmountedRef.current) {
            setStatus('idle');
            setMode(null);
          }
          return;
        }

        const audioBlob = new Blob(chunks, { type: mimeType.split(';')[0] || 'audio/webm' });
        if (audioBlob.size < 400) {
          setStatus('idle');
          setMode(null);
          return;
        }

        setStatus('transcribing');
        try {
          const base64 = await blobToBase64(audioBlob);
          if (unmountedRef.current) return;
          const transcript = await aiAgentService.transcribeAudio(
            base64,
            audioBlob.type || 'audio/webm',
            workspaceIdRef.current
          );
          if (unmountedRef.current) return;
          if (transcript) {
            onTextChangeRef.current(appendDictatedText(currentTextRef.current, [transcript]));
            onCompleteFocus?.();
          } else {
            showToast.info('Tidak ada suara yang terdeteksi.');
          }
        } catch (err: any) {
          if (!unmountedRef.current) {
            showToast.error(err?.message || 'Gagal mentranskrip rekaman audio.');
          }
        } finally {
          if (!unmountedRef.current) {
            setStatus('idle');
            setMode(null);
          }
        }
      };

      recorder.start(400);
      setMode('gemini-fallback');
      setStatus('recording');
      setRecordingSeconds(0);

      timerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => {
          const next = prev + 1;
          if (next >= MAX_FALLBACK_RECORDING_SECONDS && recorderRef.current?.state === 'recording') {
            recorderRef.current.stop();
          }
          return next;
        });
      }, 1000);
    } catch (err: any) {
      stopTimer();
      releaseStream();
      setStatus('idle');
      setMode(null);
      const msg = String(err?.message || '').toLowerCase();
      if (msg.includes('permission') || msg.includes('denied') || err?.name === 'NotAllowedError') {
        showToast.error('Izin mikrofon ditolak di browser.');
      } else {
        showToast.error('Gagal mengakses mikrofon.');
      }
    }
  }, [onCompleteFocus, releaseStream, stopTimer]);

  const stopDictation = useCallback(() => {
    manualStopRef.current = true;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore stop errors
      }
      recognitionRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      try {
        recorderRef.current.stop();
      } catch {
        stopTimer();
        releaseStream();
        setStatus('idle');
        setMode(null);
      }
      return;
    }
    stopTimer();
    releaseStream();
    if (status !== 'transcribing') {
      setStatus('idle');
      setMode(null);
    }
  }, [releaseStream, status, stopTimer]);

  const startDictation = useCallback(async () => {
    if (status !== 'idle') return;
    manualStopRef.current = false;
    fallbackTriggeredRef.current = false;

    const SpeechCtor = getSpeechRecognitionCtor();
    if (!SpeechCtor) {
      await startGeminiRecorderFallback();
      return;
    }

    try {
      const recognition = new SpeechCtor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang =
        typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('en')
          ? 'en-US'
          : 'id-ID';

      speechPrefixRef.current = currentTextRef.current;
      let finalized = '';

      recognition.onresult = (event) => {
        let interim = '';
        let finalChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcript = event.results[i]?.[0]?.transcript || '';
          if (event.results[i]?.isFinal) {
            finalChunk += transcript + ' ';
          } else {
            interim += transcript;
          }
        }
        if (finalChunk) {
          finalized = `${finalized}${finalChunk}`;
        }
        onTextChangeRef.current(appendDictatedText(speechPrefixRef.current, [finalized, interim]));
      };

      recognition.onerror = (event) => {
        const code = event?.error || '';
        if (code === 'aborted' || code === 'no-speech') return;

        if (code === 'not-allowed' || code === 'service-not-allowed') {
          manualStopRef.current = true;
          showToast.error('Izin mikrofon ditolak di browser.');
          setStatus('idle');
          setMode(null);
          return;
        }

        // Some Chromium/Electron/Arc builds lack Google speech server access and emit 'network'
        if (!fallbackTriggeredRef.current && canRecordAudioFallback()) {
          fallbackTriggeredRef.current = true;
          try {
            recognition.abort();
          } catch {
            // ignore abort error
          }
          recognitionRef.current = null;
          void startGeminiRecorderFallback();
        }
      };

      recognition.onend = () => {
        recognitionRef.current = null;
        if (!fallbackTriggeredRef.current) {
          setStatus('idle');
          setMode(null);
          onCompleteFocus?.();
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
      setMode('speech');
      setStatus('listening');
    } catch {
      await startGeminiRecorderFallback();
    }
  }, [onCompleteFocus, startGeminiRecorderFallback, status]);

  const toggleDictation = useCallback(() => {
    if (status === 'transcribing') return;
    if (status === 'listening' || status === 'recording') {
      stopDictation();
    } else {
      void startDictation();
    }
  }, [startDictation, status, stopDictation]);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
      }
      if (recorderRef.current && recorderRef.current.state === 'recording') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      stopTimer();
      releaseStream();
    };
  }, [releaseStream, stopTimer]);

  return {
    isSupported,
    status,
    mode,
    recordingSeconds,
    isActive: status === 'listening' || status === 'recording',
    toggleDictation,
    stopDictation,
  };
}
