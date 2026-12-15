// Keyword search over comments: every term must appear (AND), "quoted text" is matched as a phrase, matching is
// case/accent-insensitive and looks at the comment, the author handle and the post title.

const fold = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');

export function parseSearchTerms(query: string): string[] {
  const terms: string[] = [];
  const re = /"([^"]+)"|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(query || ''))) {
    const t = fold((m[1] ?? m[2] ?? '').trim());
    if (t && !terms.includes(t)) terms.push(t);
  }
  return terms;
}

export function matchesSearchTerms(
  item: { comment_text?: string | null; author_handle?: string | null; post_title?: string | null },
  terms: string[],
): boolean {
  if (terms.length === 0) return true;
  const hay = fold(`${item.comment_text ?? ''}\n${item.author_handle ?? ''}\n${item.post_title ?? ''}`);
  return terms.every((t) => hay.includes(t));
}

/** Splits text into plain/highlighted parts for the given terms (accent/case-insensitive, same length as the input). */
export function highlightParts(text: string, terms: string[]): Array<{ text: string; hit: boolean }> {
  if (!text || terms.length === 0) return [{ text: text || '', hit: false }];
  // Fold per character so offsets stay aligned with the original string.
  const folded = Array.from(text).map((ch) => fold(ch) || ch).join('');
  if (folded.length !== text.length) return [{ text, hit: false }];
  const marks = new Array<boolean>(text.length).fill(false);
  for (const t of terms) {
    let idx = folded.indexOf(t);
    while (idx !== -1) {
      for (let i = idx; i < idx + t.length; i++) marks[i] = true;
      idx = folded.indexOf(t, idx + t.length);
    }
  }
  const parts: Array<{ text: string; hit: boolean }> = [];
  let start = 0;
  for (let i = 1; i <= text.length; i++) {
    if (i === text.length || marks[i] !== marks[start]) {
      parts.push({ text: text.slice(start, i), hit: marks[start] });
      start = i;
    }
  }
  return parts;
}
