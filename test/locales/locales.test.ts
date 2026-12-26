import deCH from '@/locales/de-CH.json';
import en from '@/locales/en.json';
import webDeCH from '@/locales/web/de-CH.json';
import webEn from '@/locales/web/en.json';

// Arrays (the About pages' sections) flatten by index.
type Catalog = { [key: string]: string | Catalog | Catalog[] };

function flatten(catalog: Catalog, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of Object.entries(catalog)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') out.set(key, v);
    else for (const [nk, nv] of flatten(v as Catalog, key)) out.set(nk, nv);
  }
  return out;
}

const placeholders = (text: string) => [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

// vue-i18n leftovers: pipe plurals, single-brace placeholders, {'…'} literal escapes.
const VUE_SYNTAX = /\||(?<!\{)\{\w+\}(?!\})|\{'/;

function localeProblems(source: Catalog, target: Catalog): string[] {
  const src = flatten(source);
  const tgt = flatten(target);
  const problems: string[] = [];
  for (const key of src.keys()) if (!tgt.has(key)) problems.push(`missing: ${key}`);
  for (const [key, text] of tgt) {
    if (!src.has(key)) problems.push(`extra: ${key}`);
    else if (placeholders(text).join() !== placeholders(src.get(key)!).join())
      problems.push(`placeholders: ${key}`);
  }
  for (const [key, text] of [...src, ...tgt])
    if (VUE_SYNTAX.test(text)) problems.push(`vue syntax: ${key}`);
  return problems;
}

// One way of writing "and so on" (#100): the ellipsis character, in German after a space
// (Duden), in English attached to the word. Never three dots.
function ellipsisProblems(catalog: Catalog, german: boolean): string[] {
  const wrong = german ? /\.\.\.|[\p{L}\d]…/u : /\.\.\.|[\p{L}\d] …/u;
  return [...flatten(catalog)].filter(([, text]) => wrong.test(text)).map(([key]) => key);
}

// English labels are in sentence case (#100; owner, 2026-12-23): after the first word only names
// carry a capital. "Tour Partners" beside "Start point" read as two apps. Names: products, apps
// and places, and the two legal documents (their own titles; `about.*`, `terms.*`).
const NAMES = new Set([
  'Calendar',
  'Face',
  'GitHub',
  'Open-Meteo',
  'Open-Meteo.com',
  'Switzerland',
  'TourenBuddy',
]);
const NAMED_KEYS =
  /^conditions\.areas\.|^offlineMap\.regions\.|\.demo\.|seasons\.range\.|Placeholder$|^about\.|^terms\./;

function titleCaseProblems(catalog: Catalog): string[] {
  return [...flatten(catalog)]
    .filter(([key, text]) => {
      const words = text.split(/\s+/);
      // Labels only: a sentence is judged by its reader, not by this rule.
      if (NAMED_KEYS.test(key) || words.length < 2 || words.length > 6 || text.endsWith('.'))
        return false;
      return words.slice(1).some(
        (word, i) =>
          /^[A-Z][a-z]/.test(word) &&
          // A new part starts after these: "Source: MeteoSwiss", "Valais · West".
          !/[:.·–(/?!]$/.test(words[i]!) &&
          !NAMES.has(word.replace(/[,:!?)]+$/, '')),
      );
    })
    .map(([key]) => key);
}

describe('locale catalogs', () => {
  it('should write English labels in sentence case', () => {
    expect(titleCaseProblems(en as unknown as Catalog)).toEqual([]);
    expect(titleCaseProblems(webEn as unknown as Catalog)).toEqual([]);
  });

  it('should report a label in title case and keep names and new parts', () => {
    expect(
      titleCaseProblems({
        a: 'Tour Partners',
        b: 'Report a Bug on GitHub',
        c: 'Report a bug on GitHub',
        d: 'Source: MeteoSwiss forecast',
        e: 'Open the Tours tab now.',
      }),
    ).toEqual(['a', 'b']);
  });

  it('should write the ellipsis one way in every catalog', () => {
    expect(ellipsisProblems(en as unknown as Catalog, false)).toEqual([]);
    expect(ellipsisProblems(webEn as unknown as Catalog, false)).toEqual([]);
    expect(ellipsisProblems(deCH as unknown as Catalog, true)).toEqual([]);
    expect(ellipsisProblems(webDeCH as unknown as Catalog, true)).toEqual([]);
  });

  it('should report three dots and a misplaced space at the ellipsis', () => {
    expect(ellipsisProblems({ a: 'Saving...', b: 'Loading …', c: 'Loading…' }, false)).toEqual([
      'a',
      'b',
    ]);
    expect(ellipsisProblems({ a: 'Lädt…', b: 'Lädt …' }, true)).toEqual(['a']);
  });

  it('should have the same keys, placeholders and no vue-i18n syntax', () => {
    expect(localeProblems(en as unknown as Catalog, deCH as unknown as Catalog)).toEqual([]);
  });

  it('should report a key missing from the translation', () => {
    expect(localeProblems({ a: { b: 'x' } }, { a: {} })).toEqual(['missing: a.b']);
  });

  it('should report a key only the translation has', () => {
    expect(localeProblems({}, { extra: 'x' })).toEqual(['extra: extra']);
  });

  it('should report renamed placeholders', () => {
    expect(localeProblems({ k: '{{count}} days' }, { k: '{{anzahl}} Tage' })).toEqual([
      'placeholders: k',
    ]);
  });

  it('should report leftover vue-i18n syntax in either catalog', () => {
    expect(localeProblems({ p: '{count} day | {count} days' }, { p: "du{'@'}example.ch" })).toEqual(
      ['vue syntax: p', 'vue syntax: p'],
    );
  });
});
