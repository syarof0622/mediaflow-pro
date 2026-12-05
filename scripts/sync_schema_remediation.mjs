import { readFile, writeFile } from 'node:fs/promises';

const migrations = [
  ...['050_comprehensive_remediation', '052_professional_campaign_permalinks', '052_workspace_feature_flags', '053_delete_account_and_workspace_rpcs', '054_security_hardening'].map(id => ({ id, path: `../supabase/migrations/${id}.sql` })),
];
const targets = [
  '../src/lib/master_schema.sql',
  '../supabase/master_schema.sql',
  '../supabase/schema.sql',
  '../SQL-SETUP.sql',
  '../SQL-SETUP-SAFE.sql'
];

for (const relativePath of targets) {
  const target = new URL(relativePath, import.meta.url);
  let content = await readFile(target, 'utf8');
  for (const migration of migrations) {
    const marker = `-- BEGIN MIGRATION ${migration.id}.sql`;
    const existingIndex = content.indexOf(marker);
    if (existingIndex >= 0) {
      const endMarker = `-- END MIGRATION ${migration.id}.sql`;
      const end = content.indexOf(endMarker, existingIndex);
      if (end < 0) throw new Error(`Unterminated migration block: ${migration.id}`);
      content = content.slice(0, existingIndex) + content.slice(end + endMarker.length);
    }
    const sql = (await readFile(new URL(migration.path, import.meta.url), 'utf8')).trim();
    content = `${content.trimEnd()}\n\n${marker}\n${sql}\n-- END MIGRATION ${migration.id}.sql\n`;
  }
  await writeFile(target, content);
}

console.log(`Synchronized ${migrations.length} migrations into ${targets.length} schema bundles.`);
