import { useEffect, useState } from 'react';
import { AI_MODEL_CHANGED_EVENT, getSelectedAiModel } from '../services/aiAgentService';

/**
 * Single source of truth for the active AI model. Re-renders every consumer
 * (Settings, AI Assistant header, Campaign Builder, Chat) whenever the model
 * changes anywhere in the app or in another browser tab.
 */
export function useSelectedAiModel(workspaceId?: string | null): string {
  const [model, setModel] = useState<string>(() => getSelectedAiModel(workspaceId));

  useEffect(() => {
    const sync = () => setModel(getSelectedAiModel(workspaceId));
    sync();
    window.addEventListener(AI_MODEL_CHANGED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(AI_MODEL_CHANGED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [workspaceId]);

  return model;
}
