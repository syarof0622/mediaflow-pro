export interface BrainstormingNode {
  id: string;
  type: string;
  position: { x: number; y: number };
  data: {
    label: string;
    description?: string;
    color?: string;
    width?: number;
    height?: number;
    imageUrl?: string;
    imageOriginalUrl?: string;
    imageFit?: 'cover' | 'contain';
    url?: string;
    fontWeight?: 'normal' | 'bold';
    kind?: 'root' | 'section' | 'idea' | 'note';
    featureRef?: string;
    source?: 'manual' | 'ai';
    summary?: string;
  };
}

export interface BrainstormingEdge {
  id: string;
  source: string;
  target: string;
  type?: string;
  animated?: boolean;
}

export interface BrainstormingBoard {
  id: string;
  workspace_id: string;
  name: string;
  description?: string;
  nodes: BrainstormingNode[];
  edges: BrainstormingEdge[];
  created_by?: string;
  is_public?: boolean;
  share_mode?: 'teams' | 'public';
  created_at: string;
  updated_at: string;

  // UI helper props
  _creator?: {
    id: string;
    full_name: string;
    avatar_url?: string;
  };
}
