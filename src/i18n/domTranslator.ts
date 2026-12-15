import { lookup, type Dictionary } from './dictionary';

const ATTRIBUTES = ['placeholder', 'title', 'aria-label', 'alt'] as const;
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'CODE', 'PRE', 'TEMPLATE']);
const EXCLUDED = '[data-no-translate], [translate="no"], [contenteditable=""], [contenteditable="true"], .ProseMirror';

let dict: Dictionary | null = null;
let observer: MutationObserver | null = null;
let queue = new Set<Node>();
let scheduled = false;

function excluded(el: Element | null): boolean {
  if (!el) return true;
  if (SKIP_TAGS.has(el.tagName)) return true;
  return el.closest(EXCLUDED) !== null;
}

function translateTextNode(node: Text): void {
  if (!dict) return;
  const value = node.nodeValue;
  if (!value || !/[A-Za-z]/.test(value)) return;
  const parent = node.parentElement;
  if (parent && SKIP_TAGS.has(parent.tagName)) return;
  const match = /^(\s*)([\s\S]*?)(\s*)$/.exec(value);
  if (!match) return;
  const translated = lookup(dict, match[2]);
  if (translated === null || translated === match[2]) return;
  if (excluded(parent)) return;
  node.nodeValue = match[1] + translated + match[3];
}

function translateAttributes(el: Element): void {
  if (!dict) return;
  for (const name of ATTRIBUTES) {
    const value = el.getAttribute(name);
    if (!value || !/[A-Za-z]/.test(value)) continue;
    const translated = lookup(dict, value);
    if (translated === null || translated === value) continue;
    if (el.closest(EXCLUDED) !== null) continue;
    el.setAttribute(name, translated);
  }
}

function translateTree(root: Node): void {
  if (root.nodeType === Node.TEXT_NODE) {
    translateTextNode(root as Text);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) return;
  if (root.nodeType === Node.ELEMENT_NODE) {
    translateAttributes(root as Element);
    if (SKIP_TAGS.has((root as Element).tagName)) return;
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: (n) =>
      n.nodeType === Node.ELEMENT_NODE && SKIP_TAGS.has((n as Element).tagName)
        ? (n as Element).tagName === 'TEXTAREA'
          ? NodeFilter.FILTER_ACCEPT // keep its own attributes (placeholder); its text is guarded in translateTextNode
          : NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
  });
  let node = walker.nextNode();
  while (node) {
    if (node.nodeType === Node.TEXT_NODE) translateTextNode(node as Text);
    else translateAttributes(node as Element);
    node = walker.nextNode();
  }
}

function flush(): void {
  scheduled = false;
  const batch = queue;
  queue = new Set();
  batch.forEach((node) => {
    if (node.isConnected) translateTree(node);
  });
}

function schedule(node: Node): void {
  queue.add(node);
  if (!scheduled) {
    scheduled = true;
    // Same frame as the change, before it is painted where possible.
    queueMicrotask(flush);
  }
}

export function startDomTranslator(dictionary: Dictionary): void {
  dict = dictionary;
  if (dict.exact.size === 0 && dict.patterns.length === 0) return;
  translateTree(document.documentElement);
  if (observer) observer.disconnect();
  observer = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'childList') {
        r.addedNodes.forEach((n) => schedule(n));
      } else if (r.type === 'characterData') {
        schedule(r.target);
      } else if (r.type === 'attributes') {
        translateAttributes(r.target as Element);
      }
    }
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: [...ATTRIBUTES],
  });
}

/** Translate one string outside the DOM (alert, confirm, file names ...). */
export function translateString(text: string): string {
  if (!dict) return text;
  const match = /^(\s*)([\s\S]*?)(\s*)$/.exec(text);
  if (!match) return text;
  const t = lookup(dict, match[2]);
  return t === null ? text : match[1] + t + match[3];
}
