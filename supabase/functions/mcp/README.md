# MediaFlow Pro MCP server

Lets AI assistants that speak the [Model Context Protocol](https://modelcontextprotocol.io)
(Claude Code, Claude Desktop, Cursor, VS Code, ChatGPT connectors, ...) read and update a
MediaFlow workspace on behalf of a user.

- **Endpoint:** `https://<project-ref>.supabase.co/functions/v1/mcp`
  (production: `https://tfegquauqudcwiecflvb.supabase.co/functions/v1/mcp`)
- **Transport:** Streamable HTTP, stateless, JSON responses (POST only).
  Protocol versions 2025-11-25, 2025-06-18, 2025-03-26 and 2024-11-05.
- **Auth:** `Authorization: Bearer mfp_...` personal access token.

## Tokens

Users create tokens in **Settings > Integrations > MCP Server**. The browser generates
32 random bytes, stores only the SHA-256 hash in `public.mcp_access_tokens`
(migration `061_mcp_access_tokens.sql`) and shows the token once.

| Scope | Tools |
|---|---|
| `read` | list_workspaces, list_members, list_campaigns, list_sections, list_tasks, get_task, list_goals, list_meetings |
| `write` | all read tools, plus create_task, update_task, add_task_comment, create_subtask, set_subtask_completed |

There is no delete tool. Each user can have at most 10 active tokens. Tokens can expire
and can be revoked at any time; a revoked token is rejected on its next request.

## Security model

1. The function looks up the token hash as the database owner (`SUPABASE_DB_URL`).
2. Every tool call runs in its own transaction that sets `request.jwt.claims`
   (`sub` = token owner) and `SET LOCAL ROLE authenticated`. The same RLS policies
   as the web app decide what is visible or writable. Read tools run in a
   `READ ONLY` transaction, and the statement timeout is 8 s.
3. Write tools need a `write` token. Each write is recorded in `activity_logs`
   with `action = 'mcp.<tool>'` and `metadata.via = 'mcp'`.
4. Each token is limited to 120 requests per minute per function instance.
   Request bodies are limited to 256 KB and batches to 20 messages.

## Connect a client

Claude Code:

```bash
claude mcp add --transport http mediaflow https://tfegquauqudcwiecflvb.supabase.co/functions/v1/mcp \
  --header "Authorization: Bearer mfp_..."
```

Claude Desktop / Cursor (JSON config, via `mcp-remote`):

```json
{
  "mcpServers": {
    "mediaflow": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://tfegquauqudcwiecflvb.supabase.co/functions/v1/mcp",
               "--header", "Authorization:Bearer mfp_..."]
    }
  }
}
```

## Develop and deploy

```bash
npm run test:mcp                      # deno check + protocol/auth tests (fake SQL)
supabase functions deploy mcp --no-verify-jwt
```

`verify_jwt` must stay **off**: the function authenticates its own tokens, and MCP
clients do not send Supabase JWTs.
