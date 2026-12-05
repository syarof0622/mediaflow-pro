import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

function sanitizeUrl(raw: string): string | null {
  try {
    const base =
      typeof window !== 'undefined' && window.location.origin && window.location.origin !== 'null'
        ? window.location.origin
        : 'https://localhost';
    const parsed = new URL(raw.trim(), base);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
  } catch {
    return null;
  }
  return null;
}

/**
 * Tokenizes inline markdown safely into React nodes (links, inline code, bold+italic, bold, italic).
 */
function renderInline(text: string, keyPrefix = 'inl'): React.ReactNode[] {
  const tokenRegex =
    /(\[[^\]]+\]\([^)]+\)|`[^`]+`|\*\*\*(?:(?!\*\*\*)[^\n])+?\*\*\*|\*\*(?:(?!\*\*)[^\n])+?\*\*|\*[^\s*\n](?:[^*\n]*[^\s*\n])?\*|__(?:(?!__)[^\n])+?__|_[^\s_\n](?:[^_\n]*[^\s_\n])?_)/g;

  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let k = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${k++}`;

    if (token.startsWith('[')) {
      const m = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      const safe = m ? sanitizeUrl(m[2]) : null;
      if (m && safe) {
        nodes.push(
          <a
            key={key}
            href={safe}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-[#7C6AF2] underline decoration-[#7C6AF2]/40 underline-offset-2 hover:decoration-[#7C6AF2]"
          >
            {m[1]}
          </a>,
        );
      } else {
        nodes.push(token);
      }
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={key}
          className="px-1.5 py-0.5 mx-0.5 rounded-md bg-[#EEF0F4] dark:bg-slate-900/90 border border-[#E2E5EC] dark:border-slate-700 font-mono text-[12px] text-[#14151A] dark:text-indigo-300"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('***') && token.endsWith('***')) {
      nodes.push(
        <strong key={key} className="font-semibold italic text-[#14151A] dark:text-white">
          {token.slice(3, -3)}
        </strong>,
      );
    } else if ((token.startsWith('**') && token.endsWith('**')) || (token.startsWith('__') && token.endsWith('__'))) {
      nodes.push(
        <strong key={key} className="font-semibold text-[#14151A] dark:text-white">
          {renderInline(token.slice(2, -2), `${key}-b`)}
        </strong>,
      );
    } else if ((token.startsWith('*') && token.endsWith('*')) || (token.startsWith('_') && token.endsWith('_'))) {
      nodes.push(
        <em key={key} className="italic text-[#333947] dark:text-slate-200">
          {renderInline(token.slice(1, -1), `${key}-i`)}
        </em>,
      );
    } else {
      nodes.push(token);
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    void navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="my-2.5 rounded-xl border border-[#E2E5EC] dark:border-slate-700 bg-[#14151A] text-slate-100 overflow-hidden shadow-xs">
      <div className="flex items-center justify-between px-3 py-1.5 bg-[#1E2028] border-b border-white/10 text-[10.5px]">
        <span className="font-mono uppercase tracking-wider text-slate-400">{lang || 'text'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 text-slate-300 hover:text-white cursor-pointer"
        >
          {copied ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-3 overflow-x-auto text-[12px] leading-relaxed font-mono">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function splitTableCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

function isTableSeparator(line: string): boolean {
  const cleaned = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  if (!cleaned.includes('-')) return false;
  return cleaned.split('|').every((cell) => /^:?-{2,}:?$/.test(cell.trim()));
}

function isHorizontalRule(line: string): boolean {
  return /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line);
}

function isBulletLine(line: string): boolean {
  return /^\s*[-*+]\s+/.test(line);
}

function isOrderedLine(line: string): boolean {
  return /^\s*\d+\.\s+/.test(line);
}

/**
 * Pure-React structured Markdown renderer (headings, horizontal rules, tables, code blocks,
 * nested lists, checklists, blockquotes, bold/italic/inline code/links) without dangerouslySetInnerHTML.
 */
export const AiMarkdownRenderer = React.memo(function AiMarkdownRenderer({ text }: { text: string }) {
  const normalized = text.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block ```lang
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push(<CodeBlock key={`cb-${blocks.length}`} lang={lang} code={codeLines.join('\n')} />);
      continue;
    }

    // Horizontal rule --- / *** / ___
    if (isHorizontalRule(raw)) {
      blocks.push(<hr key={`hr-${blocks.length}`} className="my-3 border-t border-[#E5E7EB] dark:border-slate-700" />);
      i++;
      continue;
    }

    // Headings # .. ####
    const headingMatch = raw.match(/^\s*(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = renderInline(headingMatch[2].trim(), `hd-${blocks.length}`);
      if (level <= 2) {
        blocks.push(
          <h3
            key={`h-${blocks.length}`}
            className="text-[15px] font-bold text-[#14151A] dark:text-white mt-4 first:mt-0 mb-1.5 pb-1 border-b border-[#EAECEF] dark:border-slate-700/80"
          >
            {content}
          </h3>,
        );
      } else if (level === 3) {
        blocks.push(
          <h4
            key={`h-${blocks.length}`}
            className="text-[13.5px] font-bold text-[#5B4CE0] dark:text-indigo-300 mt-3.5 first:mt-0 mb-1"
          >
            {content}
          </h4>,
        );
      } else {
        blocks.push(
          <h5
            key={`h-${blocks.length}`}
            className="text-[13px] font-semibold text-[#14151A] dark:text-slate-100 mt-2.5 first:mt-0 mb-1"
          >
            {content}
          </h5>,
        );
      }
      i++;
      continue;
    }

    // Markdown Table (| col | col | followed by | --- | --- |)
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableCells(raw);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && !isHorizontalRule(lines[i])) {
        rows.push(splitTableCells(lines[i]));
        i++;
      }
      blocks.push(
        <div
          key={`tbl-${blocks.length}`}
          className="my-2.5 overflow-x-auto rounded-xl border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900/60"
        >
          <table className="w-full text-left border-collapse text-[12.5px]">
            <thead>
              <tr className="bg-[#F4F5F7] dark:bg-slate-800 border-b border-[#EAECEF] dark:border-slate-700">
                {headers.map((h, hIdx) => (
                  <th key={hIdx} className="px-3 py-2 font-semibold text-[#14151A] dark:text-white whitespace-nowrap">
                    {renderInline(h, `th-${blocks.length}-${hIdx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAECEF] dark:divide-slate-800">
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-[#FAFAFB] dark:hover:bg-slate-800/40">
                  {headers.map((_, cIdx) => (
                    <td key={cIdx} className="px-3 py-2 text-[#333947] dark:text-slate-300 align-top">
                      {renderInline(row[cIdx] || '', `td-${blocks.length}-${rIdx}-${cIdx}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Blockquote > ...
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push(
        <blockquote
          key={`bq-${blocks.length}`}
          className="my-2 pl-3.5 pr-3 py-2 border-l-3 border-[#7C6AF2] bg-[#F4F1FE]/55 dark:bg-indigo-950/30 rounded-r-lg text-[12.5px] text-[#333947] dark:text-slate-200 space-y-1"
        >
          {quoteLines.map((ql, qi) => (
            <p key={qi} className="leading-relaxed">
              {renderInline(ql, `bq-${blocks.length}-${qi}`)}
            </p>
          ))}
        </blockquote>,
      );
      continue;
    }

    // Unordered or checklist group
    if (isBulletLine(raw)) {
      const items: { indent: number; checked: boolean | null; content: string }[] = [];
      while (i < lines.length && (isBulletLine(lines[i]) || (!lines[i].trim() && i + 1 < lines.length && isBulletLine(lines[i + 1])))) {
        if (!lines[i].trim()) {
          i++;
          continue;
        }
        const m = lines[i].match(/^(\s*)[-*+]\s+(.*)$/);
        if (m) {
          const indent = Math.min(2, Math.floor(m[1].length / 2));
          const body = m[2].trim();
          const chk = body.match(/^\[( |x|X)\]\s+(.*)$/);
          items.push({
            indent,
            checked: chk ? chk[1].toLowerCase() === 'x' : null,
            content: chk ? chk[2] : body,
          });
        }
        i++;
      }

      blocks.push(
        <ul key={`ul-${blocks.length}`} className="my-1.5 space-y-1.5">
          {items.map((item, idx) => (
            <li
              key={idx}
              style={{ marginLeft: `${item.indent * 16}px` }}
              className="flex items-start gap-2 leading-relaxed text-[#2C313D] dark:text-slate-200"
            >
              {item.checked !== null ? (
                <span
                  className={`mt-1 w-3.5 h-3.5 rounded-[4px] border flex items-center justify-center shrink-0 ${
                    item.checked
                      ? 'bg-[#16A34A] border-[#16A34A] text-white'
                      : 'border-[#CBD5E1] dark:border-slate-600 bg-white dark:bg-slate-800'
                  }`}
                >
                  {item.checked && <Check size={9} strokeWidth={3} />}
                </span>
              ) : (
                <span
                  className={`mt-[7px] rounded-full shrink-0 ${
                    item.indent > 0
                      ? 'w-1.5 h-1.5 border border-[#7C6AF2] bg-transparent'
                      : 'w-1.5 h-1.5 bg-[#7C6AF2]'
                  }`}
                />
              )}
              <span className="flex-1 min-w-0">{renderInline(item.content, `li-${blocks.length}-${idx}`)}</span>
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    // Ordered list 1. 2. ...
    if (isOrderedLine(raw)) {
      const items: { num: string; content: string; subs: string[] }[] = [];
      while (i < lines.length && isOrderedLine(lines[i])) {
        const m = lines[i].match(/^\s*(\d+)\.\s+(.*)$/);
        const current = { num: m ? m[1] : String(items.length + 1), content: m ? m[2].trim() : lines[i], subs: [] as string[] };
        i++;
        while (i < lines.length && /^\s{2,}[-*+]\s+/.test(lines[i])) {
          const subMatch = lines[i].match(/^\s+[-*+]\s+(.*)$/);
          if (subMatch) current.subs.push(subMatch[1].trim());
          i++;
        }
        items.push(current);
      }

      blocks.push(
        <ol key={`ol-${blocks.length}`} className="my-2 space-y-2">
          {items.map((item, idx) => (
            <li key={idx} className="space-y-1">
              <div className="flex items-start gap-2 leading-relaxed text-[#2C313D] dark:text-slate-200">
                <span className="mt-0.5 min-w-[20px] h-5 px-1 rounded-md bg-[#F4F1FE] dark:bg-indigo-950/60 text-[#5B4CE0] dark:text-indigo-300 text-[11px] font-bold inline-flex items-center justify-center shrink-0">
                  {item.num}
                </span>
                <span className="flex-1 min-w-0">{renderInline(item.content, `oli-${blocks.length}-${idx}`)}</span>
              </div>
              {item.subs.length > 0 && (
                <ul className="pl-7 space-y-1">
                  {item.subs.map((sub, sIdx) => (
                    <li key={sIdx} className="flex items-start gap-2 text-[12.5px] leading-relaxed text-[#475569] dark:text-slate-300">
                      <span className="mt-[7px] w-1.5 h-1.5 rounded-full bg-[#949BA8] shrink-0" />
                      <span>{renderInline(sub, `olis-${blocks.length}-${idx}-${sIdx}`)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>,
      );
      continue;
    }

    // Standalone paragraph (merge consecutive plain lines until blank/block boundary)
    const paraLines: string[] = [trimmed];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].trim().startsWith('>') &&
      !isHorizontalRule(lines[i]) &&
      !isBulletLine(lines[i]) &&
      !isOrderedLine(lines[i])
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }

    blocks.push(
      <p key={`p-${blocks.length}`} className="leading-[1.65] text-[#2C313D] dark:text-slate-200">
        {renderInline(paraLines.join(' '), `p-${blocks.length}`)}
      </p>,
    );
  }

  return <div className="space-y-2 text-[13px] sm:text-[13.5px]">{blocks}</div>;
});
