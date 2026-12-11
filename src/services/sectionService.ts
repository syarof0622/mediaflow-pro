import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { cachedQuery, invalidateQueryCachePrefix } from '../lib/queryCache';
import { Section, SectionCategory } from '../types';
import { mockSections } from '../data/mockData';
import { getTaskStatusForSection } from '../utils/sectionUtils';

const SECTION_META_STORAGE_KEY = 'mfp_section_meta_v1';

interface StoredSectionMeta {
  color?: string | null;
  category?: SectionCategory | null;
}

function readLocalSectionMeta(): Record<string, StoredSectionMeta> {
  try {
    if (typeof window === 'undefined') return {};
    const raw = window.localStorage.getItem(SECTION_META_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalSectionMeta(sectionId: string, meta: StoredSectionMeta): void {
  try {
    if (typeof window === 'undefined') return;
    const all = readLocalSectionMeta();
    all[sectionId] = { ...all[sectionId], ...meta };
    window.localStorage.setItem(SECTION_META_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore storage quota errors
  }
}

function removeLocalSectionMeta(sectionId: string): void {
  try {
    if (typeof window === 'undefined') return;
    const all = readLocalSectionMeta();
    if (sectionId in all) {
      delete all[sectionId];
      window.localStorage.setItem(SECTION_META_STORAGE_KEY, JSON.stringify(all));
    }
  } catch {
    // ignore
  }
}

function isMissingColumnError(error: any): boolean {
  const msg = String(error?.message || error?.details || '');
  return error?.code === 'PGRST204' || error?.code === '42703' || /column.*(color|category)/i.test(msg);
}

function mergeSectionMeta(section: any): Section {
  const localMeta = readLocalSectionMeta()[section.id];
  return {
    ...section,
    project_id: section.campaign_id || section.project_id,
    color: section.color ?? localMeta?.color ?? null,
    category: (section.category ?? localMeta?.category ?? null) as SectionCategory | null,
  };
}

export const sectionService = {
  listSections: async (campaignId: string): Promise<Section[]> => {
    if (isSupabaseConfigured && supabase) {
      return cachedQuery(`sections:${campaignId}`, async () => {
        const { data, error } = await supabase
          .from('sections')
          .select('id, campaign_id, name, position, color, category, created_at')
          .eq('campaign_id', campaignId)
          .order('position', { ascending: true });

        if (error && isMissingColumnError(error)) {
          const fallback = await supabase
            .from('sections')
            .select('id, campaign_id, name, position, created_at')
            .eq('campaign_id', campaignId)
            .order('position', { ascending: true });
          if (fallback.error) throw fallback.error;
          return (fallback.data || []).map(mergeSectionMeta);
        }

        if (error) throw error;
        return (data || []).map(mergeSectionMeta);
      }, 30_000);
    }
    return mockSections
      .filter((s) => s.project_id === campaignId)
      .map(mergeSectionMeta)
      .sort((a, b) => a.position - b.position);
  },

  createSection: async (payload: Partial<Section>): Promise<Section> => {
    if (isSupabaseConfigured && supabase) {
      const dbPayload: any = {
        ...payload,
        campaign_id: payload.project_id || (payload as any).campaign_id,
      };
      delete dbPayload.project_id;

      let { data, error } = await supabase
        .from('sections')
        .insert([dbPayload])
        .select()
        .single();

      if (error && isMissingColumnError(error)) {
        const { color, category, ...fallbackPayload } = dbPayload;
        const retry = await supabase
          .from('sections')
          .insert([fallbackPayload])
          .select()
          .single();
        if (retry.error) throw retry.error;
        data = retry.data;
        if (data?.id && (color !== undefined || category !== undefined)) {
          writeLocalSectionMeta(data.id, { color, category });
        }
      } else if (error) {
        throw error;
      } else if (data?.id && (payload.color !== undefined || payload.category !== undefined)) {
        writeLocalSectionMeta(data.id, { color: payload.color, category: payload.category });
      }

      invalidateQueryCachePrefix('sections:');
      return mergeSectionMeta(data);
    }
    const newSection = { ...payload, id: `s${Date.now()}` } as Section;
    mockSections.push(newSection);
    return mergeSectionMeta(newSection);
  },

  createSections: async (payloads: Partial<Section>[]): Promise<Section[]> => {
    if (isSupabaseConfigured && supabase) {
      const dbPayloads = payloads.map((payload) => {
        const dbPayload: any = {
          ...payload,
          campaign_id: payload.project_id || (payload as any).campaign_id,
        };
        delete dbPayload.project_id;
        return dbPayload;
      });

      let { data, error } = await supabase
        .from('sections')
        .insert(dbPayloads)
        .select();

      if (error && isMissingColumnError(error)) {
        const fallbackPayloads = dbPayloads.map(({ color: _c, category: _cat, ...rest }) => rest);
        const retry = await supabase
          .from('sections')
          .insert(fallbackPayloads)
          .select();
        if (retry.error) throw retry.error;
        data = retry.data;
      } else if (error) {
        throw error;
      }

      invalidateQueryCachePrefix('sections:');
      return (data || []).map(mergeSectionMeta);
    }
    const newSections = payloads.map((payload, idx) => ({ ...payload, id: `s${Date.now() + idx}` } as Section));
    mockSections.push(...newSections);
    return newSections.map(mergeSectionMeta);
  },

  updateSection: async (id: string, updates: Partial<Section>): Promise<Section> => {
    if (updates.color !== undefined || updates.category !== undefined) {
      writeLocalSectionMeta(id, {
        ...(updates.color !== undefined ? { color: updates.color } : {}),
        ...(updates.category !== undefined ? { category: updates.category } : {}),
      });
    }

    if (isSupabaseConfigured && supabase) {
      const dbUpdates: any = { ...updates };
      if (dbUpdates.project_id) {
        dbUpdates.campaign_id = dbUpdates.project_id;
        delete dbUpdates.project_id;
      }

      let { data, error } = await supabase
        .from('sections')
        .update(dbUpdates)
        .eq('id', id)
        .select()
        .single();

      if (error && isMissingColumnError(error)) {
        const { color: _color, category: _category, ...fallbackUpdates } = dbUpdates;
        if (Object.keys(fallbackUpdates).length > 0) {
          const retry = await supabase
            .from('sections')
            .update(fallbackUpdates)
            .eq('id', id)
            .select()
            .single();
          if (retry.error) throw retry.error;
          data = retry.data;
        } else {
          const existing = await supabase.from('sections').select('*').eq('id', id).single();
          if (existing.error) throw existing.error;
          data = existing.data;
        }
      } else if (error) {
        throw error;
      }

      invalidateQueryCachePrefix('sections:');
      return mergeSectionMeta(data);
    }
    const index = mockSections.findIndex((s) => s.id === id);
    if (index > -1) {
      mockSections[index] = { ...mockSections[index], ...updates };
      return mergeSectionMeta(mockSections[index]);
    }
    throw new Error('Not found');
  },

  /**
   * Synchronizes task statuses inside a section when its workflow category changes
   * (e.g. marking a custom column as Finished updates tasks in it to Published so
   * workspace-wide counters, goals, reports, and progress match).
   */
  syncSectionTasksCategory: async (section: Pick<Section, 'id' | 'name' | 'category'>): Promise<void> => {
    const targetStatus = getTaskStatusForSection(section);
    if (isSupabaseConfigured && supabase) {
      await supabase
        .from('content_tasks')
        .update({ status: targetStatus })
        .eq('section_id', section.id);
    }
  },

  deleteSection: async (id: string): Promise<void> => {
    removeLocalSectionMeta(id);
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase
        .from('sections')
        .delete()
        .eq('id', id);

      if (error) throw error;
      invalidateQueryCachePrefix('sections:');
      return;
    }
    const index = mockSections.findIndex((s) => s.id === id);
    if (index > -1) {
      mockSections.splice(index, 1);
    }
  },
};
