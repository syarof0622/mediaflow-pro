import { describe, expect, it } from 'vitest';
import { lookup, normalizeKey, type Dictionary } from '../i18n/dictionary';
import { startDomTranslator } from '../i18n/domTranslator';

const files = import.meta.glob('../i18n/dict/*/*.json', { eager: true, import: 'default' }) as Record<string, Record<string, string>>;

function build(entries: Record<string, string>): Dictionary {
  const exact = new Map<string, string>();
  const patterns: Dictionary['patterns'] = [];
  for (const [from, to] of Object.entries(entries)) {
    if (/\{\d+\}/.test(from)) {
      const src = '^' + from.split(/(\{\d+\})/).map((p) => (/^\{\d+\}$/.test(p) ? '([\\s\\S]+?)' : p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('') + '$';
      patterns.push({ re: new RegExp(src), to });
    } else exact.set(normalizeKey(from), to);
  }
  return { exact, patterns };
}

describe('i18n dictionaries', () => {
  it('keep every {N} placeholder of the source in the translation', () => {
    const broken: string[] = [];
    for (const [file, table] of Object.entries(files)) {
      for (const [from, to] of Object.entries(table)) {
        const need = (from.match(/\{\d+\}/g) ?? []).sort().join();
        const got = (to.match(/\{\d+\}/g) ?? []).sort().join();
        if (need !== got) broken.push(`${file}: ${from}`);
      }
    }
    expect(broken).toEqual([]);
  });

  it('translates exact, pattern and nested values', () => {
    const dict = build({ Save: 'Simpan', 'Showing {0} of {1}': 'Menampilkan {0} dari {1}', Tasks: 'Task' });
    expect(lookup(dict, 'Save')).toBe('Simpan');
    expect(lookup(dict, 'Showing 3 of 10')).toBe('Menampilkan 3 dari 10');
    expect(lookup(dict, 'Unknown text')).toBeNull();
  });

  it('decodes HTML entities in dictionary values', async () => {
    const { loadDictionary } = await import('../i18n/dictionary');
    const dict = await loadDictionary('id');
    expect(dict.exact.get('Theme & Workspace Density')).toBe('Tema & Kepadatan Workspace');
  });

  it('translates month and weekday names in dates for Indonesian only when digits are present', () => {
    const dict = { ...build({}), dateNames: true };
    expect(lookup(dict, 'Dec 15, 2026')).toBe('Des 15, 2026');
    expect(lookup(dict, 'Mon 02')).toBe('Sen 02');
    expect(lookup(dict, 'May I help you')).toBeNull();
  });

  it('translates text and placeholders, keeps whitespace and skips opted-out blocks', async () => {
    document.body.innerHTML = '<div id="a">  Save </div><textarea id="t" placeholder="Save"></textarea><div data-no-translate>Save</div>';
    startDomTranslator(build({ Save: 'Simpan' }));
    expect(document.getElementById('a')!.textContent).toBe('  Simpan ');
    expect((document.getElementById('t') as HTMLTextAreaElement).placeholder).toBe('Simpan');
    expect(document.querySelector('[data-no-translate]')!.textContent).toBe('Save');
    const added = document.createElement('p');
    added.textContent = 'Save';
    document.body.appendChild(added);
    await new Promise((r) => setTimeout(r, 0));
    expect(added.textContent).toBe('Simpan');
  });
});
