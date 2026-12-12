// Supabase Edge Function entry point for the MediaFlow Pro MCP server.
// Deployed with verify_jwt = false: the server authenticates its own
// personal access tokens (see server.ts and migration 061).
import postgres from 'npm:postgres@3.4.5';
import { createMcpHandler } from './server.ts';

const dbUrl = Deno.env.get('SUPABASE_DB_URL');
if (!dbUrl) throw new Error('SUPABASE_DB_URL is not set');

const sql = postgres(dbUrl, {
  prepare: false,
  max: 3,
  idle_timeout: 20,
  connect_timeout: 10,
  // Keep DATE columns as plain YYYY-MM-DD strings instead of JS Dates.
  types: {
    date: { to: 1082, from: [1082], serialize: (x: string) => x, parse: (x: string) => x },
  },
});

Deno.serve(createMcpHandler({ sql }));
