import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import * as path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const supabaseUrl = process.env.VITE_SUPABASE_URL || '';
const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY || '';

if (!supabaseUrl || !supabaseKey) {
  console.error("Missing credentials");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

async function inspect() {
  const { data: profiles, error: err1 } = await supabase.from('profiles').select('*');
  const { data: workspaces, error: err2 } = await supabase.from('workspaces').select('*');
  const { data: members, error: err3 } = await supabase.from('workspace_members').select('*');

  console.log('Profiles:', profiles, err1);
  console.log('Workspaces:', workspaces, err2);
  console.log('Members:', members, err3);
}

inspect();
