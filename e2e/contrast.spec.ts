import { expect, test, type Page } from '@playwright/test';

// WCAG AA text contrast (4.5:1, 3:1 for large text) and visible inputs/icons, in light and dark mode, with the
// default accent and an awkward one (bright yellow): the accent is derived so nothing can become unreadable.
const ROUTES = ['/', '/login', '/dashboard', '/projects', '/my-tasks', '/inbox', '/reports', '/social-monitoring', '/goals', '/workload', '/templates', '/ai', '/settings'];
const ACCENTS = (process.env.CONTRAST_ACCENTS || '#7c6af2,#ffff00').split(',');
const MODES = ['light', 'dark'];

async function demo(page: Page, mode: string, accent: string) {
  await page.addInitScript(([m, a]) => {
    localStorage.setItem('mfp_setup_config', JSON.stringify({ SUPABASE_URL: '', SUPABASE_ANON_KEY: '', DISTRIBUTION_MODE: 'development', APP_ID: 'mediaflow-pro', APP_VERSION: '1.0.0' }));
    localStorage.setItem('theme', m);
    localStorage.setItem('themeColor', a);
  }, [mode, accent]);
  await page.route('**/config/runtime-config.json', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }));
}

const scan = () => {
  const cv = document.createElement('canvas'); cv.width = 1; cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true })!;
  const cache = new Map<string, number[]>();
  const parse = (c: string): number[] => {
    const hit = cache.get(c); if (hit) return hit;
    cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1);
    const d = cx.getImageData(0, 0, 1, 1).data;
    const v = [d[0], d[1], d[2], d[3] / 255]; cache.set(c, v); return v;
  };
  const lum = (r:number,g:number,b:number) => { const f=(v:number)=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)}; return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b); };
  const ratio = (a:number[],b:number[]) => { const l1=lum(a[0],a[1],a[2]), l2=lum(b[0],b[1],b[2]); return (Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05); };
  const over = (top:number[], bottom:number[]) => { const a=top[3]; return [top[0]*a+bottom[0]*(1-a), top[1]*a+bottom[1]*(1-a), top[2]*a+bottom[2]*(1-a),1]; };
  const c0 = (cs: CSSStyleDeclaration) => cs.backgroundImage.includes('gradient') || cs.backgroundImage.includes('url(');
  let unknown = false;
  const bgOf = (el: Element) => {
    unknown = false;
    const chain: number[][] = [];
    for (let n: Element|null = el; n; n = n.parentElement) {
      const cs = getComputedStyle(n);
      const bi = cs.backgroundImage;
      if (bi && bi !== 'none' && c0(cs)) { unknown = true; }
      const c = parse(cs.backgroundColor);
      if (c[3] > 0) { chain.push(c); if (c[3] >= 1) break; }
    }
    let base = [255,255,255,1];
    if (document.documentElement.classList.contains('dark')) base = [11,18,32,1];
    for (let i = chain.length - 1; i >= 0; i--) base = over(chain[i], base);
    return base;
  };
  const out: any[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set<Element>();
  let node: Node|null;
  while ((node = walker.nextNode())) {
    const t = (node.textContent || '').trim();
    if (!t) continue;
    const el = node.parentElement; if (!el || seen.has(el)) continue;
    seen.add(el);
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || parseFloat(cs.opacity) === 0) continue;
    const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue;
    if (el.closest('script,style,noscript,[aria-hidden="true"],:disabled,[aria-disabled="true"]')) continue;
    // opacity of ancestors
    let op = 1; for (let n: Element|null = el; n; n = n.parentElement) op *= parseFloat(getComputedStyle(n).opacity);
    if (op < 0.05) continue;
    const bg = bgOf(el);
    if (unknown) continue; // gradient / image backdrop: cannot be measured reliably
    let fg = parse(cs.color); fg = over([fg[0],fg[1],fg[2],fg[3]*op], bg);
    const cr = ratio(fg, bg);
    const size = parseFloat(cs.fontSize), bold = parseInt(cs.fontWeight) >= 700;
    const large = size >= 24 || (size >= 18.66 && bold);
    const need = large ? 3 : 4.5;
    if (cr < need) out.push({ text: t.slice(0,40), cr: +cr.toFixed(2), need, fg: cs.color, bg: `rgb(${bg.slice(0,3).map(Math.round)})`, cls: (el.getAttribute('class')||'').slice(0,110), tag: el.tagName });
  }
  // Icons and form controls that could disappear into their background.
  const shapes = document.querySelectorAll('svg, input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]), select, textarea');
  const seenShape = new Set<string>();
  shapes.forEach((el) => {
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') return;
    const r = el.getBoundingClientRect(); if (r.width < 6 || r.height < 6) return;
    if (el.closest('[aria-hidden="true"],:disabled,[aria-disabled="true"],script,style')) return;
    let op = 1; for (let n: Element|null = el; n; n = n.parentElement) op *= parseFloat(getComputedStyle(n).opacity);
    if (op < 0.2) return;
    if (el.tagName.toLowerCase() === 'svg') {
      if (el.closest('.recharts-wrapper')) return; // chart marks are measured separately
      const stroke = cs.stroke !== 'none' && cs.stroke !== '' ? cs.stroke : cs.color;
      const bg = bgOf(el); if (unknown) return;
      let fg = parse(cs.stroke && cs.stroke !== 'none' && !cs.stroke.startsWith('url') ? cs.stroke : cs.color);
      fg = over([fg[0], fg[1], fg[2], fg[3] * op], bg);
      const cr = ratio(fg, bg);
      if (cr < 2.2) { const key = 'icon' + cs.color + bg; if (!seenShape.has(key)) { seenShape.add(key); out.push({ text: '[icon] ' + (el.parentElement?.getAttribute('aria-label') || el.parentElement?.textContent?.trim().slice(0, 20) || el.getAttribute('class') || ''), cr: +cr.toFixed(2), need: 2.2, fg: cs.color, bg: `rgb(${bg.slice(0,3).map(Math.round)})`, cls: (el.getAttribute('class') || '').slice(0, 90), tag: 'SVG' }); } }
    } else {
      // an input must be distinguishable from its surroundings: its own fill or its border must differ from the parent
      if ((el.getAttribute('class') || '').includes('border-0')) return; // sits inside a bordered composer
      const parentBg = bgOf(el.parentElement || el); if (unknown) return;
      const own = parse(cs.backgroundColor);
      const fill = own[3] > 0 ? over(own, parentBg) : parentBg;
      const border = parse(cs.borderTopColor);
      const hasBorder = parseFloat(cs.borderTopWidth) > 0 && border[3] > 0;
      const bc = hasBorder ? ratio(over(border, parentBg), parentBg) : 1;
      const fc = ratio(fill, parentBg);
      if (Math.max(bc, fc) < 1.25 && (cs.boxShadow === 'none' || cs.boxShadow === '') && cs.outlineStyle === 'none') {
        out.push({ text: '[input] ' + ((el as HTMLInputElement).placeholder || el.getAttribute('name') || el.tagName), cr: +Math.max(bc, fc).toFixed(2), need: 1.25, fg: cs.borderTopColor, bg: `rgb(${parentBg.slice(0,3).map(Math.round)})`, cls: (el.getAttribute('class') || '').slice(0, 90), tag: el.tagName });
      }
    }
  });
  return out;
};

for (const accent of ACCENTS) for (const mode of MODES) {
  test(`no contrast or visibility problems: ${mode} mode, accent ${accent}`, async ({ page }) => {
    test.setTimeout(120_000);
    await demo(page, mode, accent);
    await page.setViewportSize({ width: 1366, height: 900 });
    const problems: string[] = [];
    for (const route of ROUTES) {
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('main, nav, h1, h2, body', { timeout: 15000 });
      await page.waitForTimeout(600);
      const found: any[] = await page.evaluate(scan);
      for (const f of found) problems.push(`${route}  ${f.cr}:1 (needs ${f.need})  "${f.text}"  fg ${f.fg}  bg ${f.bg}  ${f.cls}`);
    }
    expect(problems, problems.join('\n')).toEqual([]);
  });
}
