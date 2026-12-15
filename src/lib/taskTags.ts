/** Tags live in content_tasks.hashtags as a space separated string: "#Important #Review". */
export function parseTags(raw?: string | null): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of String(raw || '').split(/[\s,]+/)) {
    const tag = normalizeTag(part);
    if (tag && !seen.has(tag.toLowerCase())) {
      seen.add(tag.toLowerCase());
      out.push(tag);
    }
  }
  return out;
}

export function normalizeTag(input: string): string {
  return input.trim().replace(/^#+/, '').replace(/\s+/g, '_').replace(/[^\p{L}\p{N}_-]/gu, '').slice(0, 40);
}

export function serializeTags(tags: string[]): string | null {
  const seen = new Set<string>();
  const clean = tags
    .map(normalizeTag)
    .filter((t) => t && !seen.has(t.toLowerCase()) && (seen.add(t.toLowerCase()), true));
  return clean.length > 0 ? clean.map((t) => `#${t}`).join(' ') : null;
}
