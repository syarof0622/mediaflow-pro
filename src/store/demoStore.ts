// Demo data is isolated from production session and UI state.
import { create } from 'zustand';
import { UserProfile, Workspace, Project, Task, Section } from '../types';
import { mockUsers, mockWorkspace, mockProjects, mockTasks, mockSections } from '../data/mockData';
interface DemoState {
currentUser: UserProfile;
currentWorkspace: Workspace;
projects: Project[];
tasks: Task[];
sections: Section[];
addTask: (task: Partial<Task> & { title: string, project_id: string }) => void;
updateTask: (taskId: string, updates: Partial<Task>) => void;
deleteTask: (taskId: string) => void;
updateTaskStatus: (taskId: string, newSectionId: string, newStatus: Task['status']) => void;
addProject: (project: Partial<Project> & { name: string }) => void;
updateProject: (projectId: string, updates: Partial<Project>) => void;
deleteProject: (projectId: string) => void;
addSection: (section: Partial<Section> & { name: string, project_id: string }) => void;
}
export const useDemoStore = create<DemoState>((set)=>({
currentUser: mockUsers[0],
currentWorkspace: mockWorkspace,
projects: mockProjects,
tasks: mockTasks,
sections: mockSections,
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
  }))
}));
