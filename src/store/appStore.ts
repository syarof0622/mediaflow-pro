import { create } from 'zustand';
import {
  applyCompactMode,
  applyThemeMode,
  getStoredAccentColor,
  getStoredCompactMode,
  getStoredThemeMode,
  type ThemeMode,
} from '../lib/theme';

export type LandingPageTemplate = 'default' | 'split' | 'minimalist';

export interface LandingPageLink {
  label: string;
  href: string;
}

export interface LandingPageConfig {
  template: LandingPageTemplate;
  heroTitle: string;
  heroSubtitle: string;
  menuLinks: LandingPageLink[];
}

export const DEFAULT_LANDING_PAGE_LINKS: LandingPageLink[] = [
  { label: 'Features', href: '#features' },
  { label: 'Content Calendar', href: '#calendar' },
  { label: 'Campaigns', href: '#campaigns' },
  { label: 'Workflow', href: '#workflow' },
  { label: 'Analytics', href: '#analytics' },
  { label: 'Security', href: '#security' }
];

export const DEFAULT_LANDING_PAGE_CONFIG: LandingPageConfig = {
  template: 'default',
  heroTitle: 'From content brief to published post, run your entire media desk in one workspace.',
  heroSubtitle: 'Plan editorial calendars, assign design and copy tasks, track revisions, approve publications, and export campaign reports without losing files across chat threads.',
  menuLinks: DEFAULT_LANDING_PAGE_LINKS
};

export const normalizeLandingPageConfig = (config?: Partial<LandingPageConfig> & { landingPageTemplate?: string } | null): LandingPageConfig => {
  const template = config?.template === 'split' || config?.template === 'minimalist'
    ? config.template
    : config?.landingPageTemplate === 'split' || config?.landingPageTemplate === 'minimalist'
      ? config.landingPageTemplate
      : DEFAULT_LANDING_PAGE_CONFIG.template;

  const menuLinks = Array.isArray(config?.menuLinks)
    ? config.menuLinks
        .map((link) => ({
          label: typeof link?.label === 'string' ? link.label.trim() : '',
          href: typeof link?.href === 'string' ? link.href.trim() : ''
        }))
    : DEFAULT_LANDING_PAGE_CONFIG.menuLinks;

  return {
    template,
    heroTitle: typeof config?.heroTitle === 'string' ? config.heroTitle : DEFAULT_LANDING_PAGE_CONFIG.heroTitle,
    heroSubtitle: typeof config?.heroSubtitle === 'string' ? config.heroSubtitle : DEFAULT_LANDING_PAGE_CONFIG.heroSubtitle,
    menuLinks
  };
};
interface AppState {
isAIPanelOpen: boolean;
selectedTaskId: string | null;
isMobileSidebarOpen: boolean;
isFloatingTimerOpen: boolean;
toast: { message: string; type: 'success' | 'error' | 'info'; id: string } | null;
themeMode: ThemeMode;
compactMode: boolean;
themeColor: string;
landingPageConfig: LandingPageConfig;
setThemeMode: (mode: ThemeMode) => void;
setCompactMode: (enabled: boolean) => void;
setThemeColor: (color: string) => void;
updateLandingPageConfig: (config: Partial<AppState['landingPageConfig']>) => void;
toggleAIPanel: () => void;
setSelectedTask: (id: string | null) => void;
setMobileSidebarOpen: (isOpen: boolean) => void;
toggleFloatingTimer: () => void;
setFloatingTimerOpen: (isOpen: boolean) => void;
showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
hideToast: () => void;
pinnedProjectIds: string[];
togglePinProject: (projectId: string) => void;
pinnedTaskIds: string[];
togglePinTask: (taskId: string) => void;
setPinnedItems: (projectIds: string[], taskIds: string[]) => void;
}
export const useAppStore = create<AppState>((set)=>({
isAIPanelOpen: false,
selectedTaskId: null,
isMobileSidebarOpen: false,
isFloatingTimerOpen: (() => {
  try {
    if (localStorage.getItem('floating_timer_open') === 'true') return true;
    const rawTimer = localStorage.getItem('mfp_floating_timer_state');
    if (rawTimer) {
      const parsed = JSON.parse(rawTimer) as { isRunning?: boolean; endTimeMs?: number | null };
      if (parsed?.isRunning && typeof parsed.endTimeMs === 'number' && parsed.endTimeMs > Date.now()) {
        localStorage.setItem('floating_timer_open', 'true');
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
})(),
toast: null,
pinnedProjectIds: [],
pinnedTaskIds: [],
themeMode: getStoredThemeMode(),
compactMode: getStoredCompactMode(),
themeColor: getStoredAccentColor(),
landingPageConfig: (() => {
    try {
      const stored = localStorage.getItem('landingPageConfig');
      if (!stored) return DEFAULT_LANDING_PAGE_CONFIG;
      return normalizeLandingPageConfig(JSON.parse(stored));
    } catch {
      return DEFAULT_LANDING_PAGE_CONFIG;
    }
  })(),
setThemeMode: (mode) => {
    applyThemeMode(mode, true);
    set({ themeMode: mode });
  },
setCompactMode: (enabled) => {
    applyCompactMode(enabled, true);
    set({ compactMode: enabled });
  },
setThemeColor: (color) => {
    try {
      localStorage.setItem('themeColor', color);
    } catch {
      // ignore
    }
    set({ themeColor: color });
  },
updateLandingPageConfig: (updates) => set((state) => {
    const newConfig = normalizeLandingPageConfig({ ...state.landingPageConfig, ...updates });
    localStorage.setItem('landingPageConfig', JSON.stringify(newConfig));
    return { landingPageConfig: newConfig };
  }),
toggleAIPanel: () => set((state) => ({ isAIPanelOpen: !state.isAIPanelOpen })),
setSelectedTask: (id) => set({ selectedTaskId: id }),
setMobileSidebarOpen: (isOpen) => set({ isMobileSidebarOpen: isOpen }),
toggleFloatingTimer: () => set((state) => {
    const next = !state.isFloatingTimerOpen;
    try {
      localStorage.setItem('floating_timer_open', next ? 'true' : 'false');
    } catch {
      // ignore
    }
    return { isFloatingTimerOpen: next };
  }),
setFloatingTimerOpen: (isOpen) => {
    try {
      localStorage.setItem('floating_timer_open', isOpen ? 'true' : 'false');
    } catch {
      // ignore
    }
    set({ isFloatingTimerOpen: isOpen });
  },
showToast: (message, type = 'success') => set({ toast: { message, type, id: `${Date.now()}` } }),
hideToast: () => set({ toast: null }),
togglePinProject: (id) => set((state) => ({
    pinnedProjectIds: state.pinnedProjectIds.includes(id) 
      ? state.pinnedProjectIds.filter(pid => pid !== id)
      : [...state.pinnedProjectIds, id]
  })),
togglePinTask: (id) => set((state) => ({
    pinnedTaskIds: state.pinnedTaskIds.includes(id) 
      ? state.pinnedTaskIds.filter(tid => tid !== id)
      : [...state.pinnedTaskIds, id]
  })),
setPinnedItems: (projectIds, taskIds) => set({
    pinnedProjectIds: projectIds,
    pinnedTaskIds: taskIds
  })
}));
