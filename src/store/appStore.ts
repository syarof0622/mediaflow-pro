import { create } from 'zustand';
import { UserProfile, Workspace, Project, Task, Section } from '../types';
import { mockUsers, mockWorkspace, mockProjects, mockTasks, mockSections } from '../data/mockData';

interface AppState {
  currentUser: UserProfile;
  currentWorkspace: Workspace;
  projects: Project[];
  tasks: Task[];
  sections: Section[];
  isAIPanelOpen: boolean;
  selectedTaskId: string | null;
  isMobileSidebarOpen: boolean;
  isFloatingTimerOpen: boolean;
  toast: { message: string; type: 'success' | 'error' | 'info'; id: string } | null;
  
  // Customization
  themeColor: string;
  landingPageConfig: {
    template: 'default' | 'split' | 'minimalist';
    heroTitle: string;
    heroSubtitle: string;
    menuLinks: Array<{ label: string; href: string }>;
  };
  setThemeColor: (color: string) => void;
  updateLandingPageConfig: (config: Partial<AppState['landingPageConfig']>) => void;
  
  toggleAIPanel: () => void;
  setSelectedTask: (id: string | null) => void;
  setMobileSidebarOpen: (isOpen: boolean) => void;
  toggleFloatingTimer: () => void;
  setFloatingTimerOpen: (isOpen: boolean) => void;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
  hideToast: () => void;
  addTask: (task: Partial<Task> & { title: string, project_id: string }) => void;
  updateTask: (taskId: string, updates: Partial<Task>) => void;
  deleteTask: (taskId: string) => void;
  updateTaskStatus: (taskId: string, newSectionId: string, newStatus: Task['status']) => void;
  
  addProject: (project: Partial<Project> & { name: string }) => void;
  updateProject: (projectId: string, updates: Partial<Project>) => void;
  deleteProject: (projectId: string) => void;
  
  addSection: (section: Partial<Section> & { name: string, project_id: string }) => void;
  
  pinnedProjectIds: string[];
  togglePinProject: (projectId: string) => void;
  pinnedTaskIds: string[];
  togglePinTask: (taskId: string) => void;
}

export const useAppStore = create<AppState>((set) => ({
  currentUser: mockUsers[0],
  currentWorkspace: mockWorkspace,
  projects: mockProjects,
  tasks: mockTasks,
  sections: mockSections,
  isAIPanelOpen: false,
  selectedTaskId: null,
  isMobileSidebarOpen: false,
  isFloatingTimerOpen: false,
  toast: null,
  pinnedProjectIds: [],
  pinnedTaskIds: [],
  themeColor: localStorage.getItem('themeColor') || '#4f46e5',
  landingPageConfig: localStorage.getItem('landingPageConfig') ? JSON.parse(localStorage.getItem('landingPageConfig') as string) : {
    template: 'default',
    heroTitle: 'From content ideas to published posts — manage your entire media workflow in one place.',
    heroSubtitle: 'Plan social media content, assign creative tasks, review designs, approve captions, track campaigns, and measure performance with an AI-powered media team workspace.',
    menuLinks: [
      { label: 'Features', href: '#features' },
      { label: 'Content Calendar', href: '#calendar' },
      { label: 'Campaigns', href: '#campaigns' },
      { label: 'Workflow', href: '#workflow' },
      { label: 'Analytics', href: '#analytics' },
      { label: 'Pricing', href: '#pricing' }
    ]
  },
  setThemeColor: (color) => {
    localStorage.setItem('themeColor', color);
    set({ themeColor: color });
  },
  updateLandingPageConfig: (updates) => set((state) => {
    const newConfig = { ...state.landingPageConfig, ...updates };
    localStorage.setItem('landingPageConfig', JSON.stringify(newConfig));
    return { landingPageConfig: newConfig };
  }),
  
  toggleAIPanel: () => set((state) => ({ isAIPanelOpen: !state.isAIPanelOpen })),
  setSelectedTask: (id) => set({ selectedTaskId: id }),
  setMobileSidebarOpen: (isOpen) => set({ isMobileSidebarOpen: isOpen }),
  toggleFloatingTimer: () => set((state) => ({ isFloatingTimerOpen: !state.isFloatingTimerOpen })),
  setFloatingTimerOpen: (isOpen) => set({ isFloatingTimerOpen: isOpen }),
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
  addTask: (task) => set((state) => {
    const newTask: Task = {
      id: `t${Date.now()}`,
      title: task.title,
      description: task.description || '',
      status: task.status || 'Idea',
      priority: task.priority || 'Medium',
      section_id: task.section_id || '',
      project_id: task.project_id,
      assignee_id: task.assignee_id || state.currentUser.id,
      workspace_id: state.currentWorkspace.id,
      creator_id: state.currentUser.id,
      position: state.tasks.length,
      ...task
    };
    return { tasks: [...state.tasks, newTask] };
  }),
  addSection: (section) => set((state) => {
    const newSection: Section = {
      id: `s${Date.now()}`,
      name: section.name,
      project_id: section.project_id,
      position: state.sections.length,
      ...section
    };
    return { sections: [...state.sections, newSection] };
  }),
  updateTask: (taskId, updates) => set((state) => ({
    tasks: state.tasks.map(t => t.id === taskId ? { ...t, ...updates } : t)
  })),
  deleteTask: (taskId) => set((state) => ({
    tasks: state.tasks.filter(t => t.id !== taskId)
  })),
  updateTaskStatus: (taskId, newSectionId, newStatus) => set((state) => ({
    tasks: state.tasks.map(t => t.id === taskId ? { ...t, section_id: newSectionId, status: newStatus } : t)
  })),

  addProject: (project) => set((state) => {
    const newProject: Project = {
      id: `p${Date.now()}`,
      name: project.name,
      description: project.description || '',
      workspace_id: state.currentWorkspace.id,
      team_id: project.team_id || 't1',
      owner_id: state.currentUser.id,
      status: project.status || 'On track',
      progress: project.progress || 0,
      privacy: project.privacy || 'Public workspace',
      color: project.color || '#6366f1',
      ...project
    };
    return { projects: [...state.projects, newProject] };
  }),
  updateProject: (projectId, updates) => set((state) => ({
    projects: state.projects.map(p => p.id === projectId ? { ...p, ...updates } : p)
  })),
  deleteProject: (projectId) => set((state) => ({
    projects: state.projects.filter(p => p.id !== projectId),
    // Also cleanup tasks and sections
    tasks: state.tasks.filter(t => t.project_id !== projectId),
    sections: state.sections.filter(s => s.project_id !== projectId)
  })),
}));
