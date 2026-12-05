import { Section, SectionCategory, Task } from '../types';

export interface SectionColorOption {
  value: string;
  label: string;
}

export const SECTION_COLOR_OPTIONS: SectionColorOption[] = [
  { value: '#949BA8', label: 'Slate' },
  { value: '#7C6AF2', label: 'Violet' },
  { value: '#3B82F6', label: 'Blue' },
  { value: '#14B8A6', label: 'Teal' },
  { value: '#16A34A', label: 'Green' },
  { value: '#F59E0B', label: 'Amber' },
  { value: '#EC4899', label: 'Pink' },
  { value: '#EF4444', label: 'Red' },
];

export interface SectionCategoryOption {
  value: SectionCategory;
  label: string;
  description: string;
  defaultColor: string;
  defaultTaskStatus: Task['status'];
}

export const SECTION_CATEGORY_OPTIONS: SectionCategoryOption[] = [
  {
    value: 'backlog',
    label: 'Backlog / Draft',
    description: 'Counts tasks toward Draft / To Do.',
    defaultColor: '#949BA8',
    defaultTaskStatus: 'Draft',
  },
  {
    value: 'in_progress',
    label: 'In Progress',
    description: 'Counts tasks toward In Design / Production.',
    defaultColor: '#F59E0B',
    defaultTaskStatus: 'In Design',
  },
  {
    value: 'in_review',
    label: 'In Review',
    description: 'Counts tasks toward In Review / Approval.',
    defaultColor: '#EC4899',
    defaultTaskStatus: 'In Review',
  },
  {
    value: 'finished',
    label: 'Finished',
    description: 'Counts tasks as completed in progress & burndown.',
    defaultColor: '#16A34A',
    defaultTaskStatus: 'Published',
  },
];

const VALID_CATEGORIES = new Set<SectionCategory>(['backlog', 'in_progress', 'in_review', 'finished']);

export function resolveSectionCategory(section?: Pick<Section, 'name' | 'category'> | null): SectionCategory {
  if (section?.category && VALID_CATEGORIES.has(section.category)) {
    return section.category;
  }

  const lower = (section?.name || '').toLowerCase();
  if (
    lower.includes('publish') ||
    lower.includes('publikasi') ||
    lower.includes('done') ||
    lower.includes('finish') ||
    lower.includes('complete') ||
    lower.includes('selesai') ||
    lower.includes('tayang') ||
    lower.includes('approved')
  ) {
    return 'finished';
  }
  if (lower.includes('review') || lower.includes('revisi')) {
    return 'in_review';
  }
  if (
    lower.includes('design') ||
    lower.includes('progress') ||
    lower.includes('edit') ||
    lower.includes('shoot') ||
    lower.includes('proses')
  ) {
    return 'in_progress';
  }
  return 'backlog';
}

export function resolveSectionColor(section?: Pick<Section, 'name' | 'color' | 'category'> | null): string {
  if (section?.color && /^#[0-9a-fA-F]{6}$/.test(section.color)) {
    return section.color;
  }
  const category = resolveSectionCategory(section);
  return SECTION_CATEGORY_OPTIONS.find((opt) => opt.value === category)?.defaultColor || '#949BA8';
}

const SECTION_STATUS_MAP: Record<string, Task['status']> = {
  'Idea': 'Idea',
  'Draft': 'Draft',
  'In Design': 'In Design',
  'Review': 'In Review',
  'In Review': 'In Review',
  'Needs Revision': 'Needs Revision',
  'Approved': 'Approved',
  'Scheduled': 'Scheduled',
  'Published': 'Published',
  'Shooting': 'In Design',
};

export function getTaskStatusForSection(section?: Pick<Section, 'name' | 'category'> | null): Task['status'] {
  if (section?.name && SECTION_STATUS_MAP[section.name]) {
    return SECTION_STATUS_MAP[section.name];
  }
  const category = resolveSectionCategory(section);
  return SECTION_CATEGORY_OPTIONS.find((opt) => opt.value === category)?.defaultTaskStatus || 'Draft';
}

export function getTaskWorkflowCategory(
  task: Partial<Pick<Task, 'status' | 'approval_status' | 'section_id'>>,
  sectionsById?: Record<string, Section> | Map<string, Section>,
): SectionCategory {
  if (task.section_id && sectionsById) {
    const sec = sectionsById instanceof Map ? sectionsById.get(task.section_id) : sectionsById[task.section_id];
    if (sec) {
      return resolveSectionCategory(sec);
    }
  }

  const status = task.status || '';
  if (['Published', 'Scheduled', 'Approved'].includes(status) || task.approval_status === 'Published') {
    return 'finished';
  }
  if (status === 'In Review' || task.approval_status === 'Review Requested') {
    return 'in_review';
  }
  if (['In Progress', 'In Design', 'Editing', 'Needs Revision'].includes(status)) {
    return 'in_progress';
  }
  return 'backlog';
}

export function isTaskFinished(
  task: Partial<Pick<Task, 'status' | 'approval_status' | 'section_id'>>,
  sectionsById?: Record<string, Section> | Map<string, Section>,
): boolean {
  if (task.section_id && sectionsById) {
    const sec = sectionsById instanceof Map ? sectionsById.get(task.section_id) : sectionsById[task.section_id];
    if (sec) {
      return resolveSectionCategory(sec) === 'finished';
    }
  }
  return (
    ['Published', 'Scheduled', 'Approved'].includes(task.status || '') ||
    task.approval_status === 'Published'
  );
}
