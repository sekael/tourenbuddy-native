import { breakIntoLines, wrapLongWords } from '@/features/map/presentation/wrap-long-words';

const ZWSP = '\u200B';

describe('wrapLongWords', () => {
  it('should leave a word that fits a label line whole', () => {
    // 23 and 28 characters: words a label line holds, cut all the same before (#100).
    expect(wrapLongWords('über den Mittelaletschgletscher, Übernachtung')).toBe(
      'über den Mittelaletschgletscher, Übernachtung',
    );
    expect(wrapLongWords('Finsteraarhornüberschreitung')).toBe('Finsteraarhornüberschreitung');
  });

  it('should cut a word longer than a label line into equal parts, and keep the spaces', () => {
    const wrapped = wrapLongWords('QA Lawinenverschüttetensuchgerätetraining Grindelwald');

    // 38 letters: two parts of 19, not a full line and a rest of 10.
    expect(wrapped).toBe(`QA Lawinenverschüttete${ZWSP}nsuchgerätetraining Grindelwald`);
  });

  it('should break a 99-character word into line-sized pieces without losing a character', () => {
    const word = 'x'.repeat(99);
    const wrapped = wrapLongWords(word);

    expect(wrapped.split(ZWSP).map((part) => part.length)).toEqual([25, 25, 25, 24]);
    expect(wrapped.replaceAll(ZWSP, '')).toBe(word);
  });

  it('should cut for a shorter line where the label has less room', () => {
    // The open tour's label beside a drawer at 200 % text size holds 16 letters.
    expect(wrapLongWords('Hochtourenwoche Finsteraarhornüberschreitung', 16)).toBe(
      `Hochtourenwoche Finsteraarhorn${ZWSP}überschreitung`,
    );
  });

  it('should not put a break point before punctuation: no line starts with a hyphen or comma', () => {
    // Cut by count, the hyphen alone went to the next line.
    expect(wrapLongWords(`${'a'.repeat(15)}-${'b'.repeat(14)}`)).toBe(
      `${'a'.repeat(15)}-${ZWSP}${'b'.repeat(14)}`,
    );
    expect(wrapLongWords(`${'a'.repeat(16)},`, 16)).toBe(`${'a'.repeat(16)},`);
  });

  it('should not end a word with a break point, nor change an empty text', () => {
    expect(wrapLongWords('a'.repeat(56)).endsWith(ZWSP)).toBe(false);
    expect(wrapLongWords('')).toBe('');
  });
});

describe('breakIntoLines', () => {
  it('should keep every line within the letters given, cutting only the word that is longer', () => {
    // The open tour's name beside the drawer at 200 % text size: 16 letters a line (#100).
    const lines = breakIntoLines(
      'QA R4 Hochtourenwoche Konkordiaplatz mit Finsteraarhornüberschreitung und Hüttenzustieg, geändert',
      16,
    ).split('\n');

    expect(lines).toEqual([
      'QA R4',
      'Hochtourenwoche',
      'Konkordiaplatz',
      'mit',
      'Finsteraarhorn',
      'überschreitung',
      'und',
      'Hüttenzustieg,',
      'geändert',
    ]);
  });

  it('should put words that fit a line together on it', () => {
    expect(breakIntoLines('Col du Génépi par le glacier', 16)).toBe(
      'Col du Génépi\npar le glacier',
    );
  });

  it('should join the parts of a cut word without a space, and leave a short or empty text alone', () => {
    expect(breakIntoLines('x'.repeat(20), 8)).toBe('xxxxxxx\nxxxxxxx\nxxxxxx');
    expect(breakIntoLines('Niesen', 16)).toBe('Niesen');
    expect(breakIntoLines('', 16)).toBe('');
  });
});
