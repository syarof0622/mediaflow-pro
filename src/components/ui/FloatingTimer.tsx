import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Play, Pause, RotateCcw, Minus, Plus, Volume2, VolumeX, Music, MinusCircle, Maximize2, X } from 'lucide-react';
import { useAppStore } from '../../store/appStore';

export function FloatingTimer() {
  const { isFloatingTimerOpen, setFloatingTimerOpen } = useAppStore();
  const [timeLeft, setTimeLeft] = useState(25 * 60); // 25 minutes default
  const [initialTime, setInitialTime] = useState(25 * 60);
  const [isRunning, setIsRunning] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);

  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isRunning && timeLeft > 0) {
      interval = setInterval(() => {
        setTimeLeft((prev) => prev - 1);
      }, 1000);
    } else if (timeLeft === 0 && isRunning) {
      setIsRunning(false);
      if (soundEnabled) {
        // play sound
        try {
          const audio = new Audio('/notification.mp3'); // Fallback if exists
          audio.play().catch(() => {});
        } catch (e) {}
      }
    }
    return () => clearInterval(interval);
  }, [isRunning, timeLeft, soundEnabled]);

  if (!isFloatingTimerOpen) return null;

  const adjustTime = (mins: number) => {
    if (!isRunning) {
      const newTime = Math.max(60, initialTime + mins * 60);
      setInitialTime(newTime);
      setTimeLeft(newTime);
    }
  };

  const formatTime = (time: number) => {
    const m = Math.floor(time / 60).toString().padStart(2, '0');
    const s = (time % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  if (isMinimized) {
    return (
      <motion.div
        drag
        dragMomentum={false}
        initial={{ opacity: 0, scale: 0.8 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.8 }}
        className="fixed bottom-24 right-6 z-[100] bg-white dark:bg-slate-800 shadow-xl shadow-indigo-900/5 rounded-full px-4 py-2 flex items-center gap-3 border border-slate-200 dark:border-slate-700 cursor-move"
      >
        <span className="font-mono font-bold text-lg text-indigo-600 dark:text-indigo-400 pointer-events-none">
          {formatTime(timeLeft)}
        </span>
        <button type="button" onClick={() => setIsRunning(!isRunning)} className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors">
          {isRunning ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" className="ml-0.5" />}
        </button>
        <button type="button" onClick={() => setIsMinimized(false)} className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors">
          <Maximize2 size={16} />
        </button>
        <button type="button" onClick={() => setFloatingTimerOpen(false)} className="p-1.5 rounded-full hover:bg-red-50 dark:hover:bg-red-900/20 text-red-500 transition-colors">
          <X size={16} />
        </button>
      </motion.div>
    );
  }

  return (
    <motion.div
      drag
      dragMomentum={false}
      initial={{ opacity: 0, y: 50, scale: 0.9 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 50, scale: 0.9 }}
      className="fixed bottom-24 right-6 z-[100] flex flex-col items-center gap-3 cursor-move"
    >
      {/* Top Controls */}
      <div className="bg-white/90 dark:bg-slate-800/90 backdrop-blur-md rounded-full shadow-lg border border-slate-200 dark:border-slate-700 px-5 py-2.5 flex items-center gap-5">
        <button type="button" className="text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors">
          <Music size={18} />
        </button>
        <button type="button" onClick={() => setSoundEnabled(!soundEnabled)} className="text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors">
          {soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
        </button>
        <div className="w-px h-4 bg-slate-300 dark:bg-slate-600" />
        <button type="button" onClick={() => setIsMinimized(true)} className="text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors">
          <MinusCircle size={18} />
        </button>
      </div>

      {/* Main Timer Circle */}
      <div className="w-64 h-64 bg-white/95 dark:bg-slate-800/95 backdrop-blur-xl rounded-full shadow-2xl shadow-indigo-900/10 border-[6px] border-indigo-50 dark:border-slate-700/50 flex flex-col items-center justify-center relative overflow-hidden">
        {/* Progress Background */}
        <div 
          className="absolute bottom-0 left-0 right-0 bg-indigo-50/50 dark:bg-indigo-900/20 transition-all duration-1000 ease-linear"
          style={{ height: `${(timeLeft / initialTime) * 100}%` }}
        />

        <div className="relative z-10 flex flex-col items-center pointer-events-none">
          {/* Adjust Time */}
          <div className="bg-slate-100 dark:bg-slate-900 rounded-full px-4 py-1.5 flex items-center gap-4 mb-3 pointer-events-auto">
            <button type="button" 
              onClick={() => adjustTime(-1)} 
              disabled={isRunning || initialTime <= 60}
              className="text-slate-500 hover:text-slate-900 dark:hover:text-white disabled:opacity-50 transition-colors"
            >
              <Minus size={14} />
            </button>
            <span className="text-sm font-medium text-slate-700 dark:text-slate-300 min-w-[3rem] text-center">
              {Math.floor(initialTime / 60)} min
            </span>
            <button type="button" 
              onClick={() => adjustTime(1)} 
              disabled={isRunning}
              className="text-slate-500 hover:text-slate-900 dark:hover:text-white disabled:opacity-50 transition-colors"
            >
              <Plus size={14} />
            </button>
          </div>

          {/* Time Display */}
          <div className="text-[4rem] leading-none font-bold text-slate-900 dark:text-white mb-2 font-mono tracking-tighter drop-shadow-sm">
            {formatTime(timeLeft)}
          </div>
          <div className="w-40 h-1 bg-indigo-600 dark:bg-indigo-500 rounded-full mb-6" />

          {/* Controls */}
          <div className="flex items-center gap-4 pointer-events-auto">
            <button type="button" 
              onClick={() => setIsRunning(!isRunning)}
              className="w-14 h-14 bg-indigo-600 hover:bg-indigo-700 text-white rounded-full flex items-center justify-center shadow-lg shadow-indigo-600/30 transition-transform active:scale-95"
            >
              {isRunning ? <Pause size={24} fill="currentColor" /> : <Play size={24} fill="currentColor" className="ml-1" />}
            </button>
            <button type="button" 
              onClick={() => { setIsRunning(false); setTimeLeft(initialTime); }}
              className="w-12 h-12 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-full flex items-center justify-center shadow-sm transition-transform active:scale-95"
            >
              <RotateCcw size={20} />
            </button>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
