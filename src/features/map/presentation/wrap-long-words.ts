/**
 * The letters a tour label's line holds: `text-max-width` 12 em at 13 px, and the 15 % MapLibre
 * lets a line run past it.
 */
export const LABEL_LINE_CHARS = 28;

/**
 * MapLibre wraps a label only at spaces, so one word longer than a label line (a 60-character
 * compound name) runs off the map. A word a line holds (`lineChars`) is left whole: it fits and
 * breaks nowhere. A longer one gets zero-width spaces that cut it into equal parts, each a line
 * at most, never before punctuation (a line would start with the comma of "…übernachtung,"):
 * a hyphen at a cut stays on its line, which is then one sign longer. Spaces stay as they are.
 * ponytail: cuts at a letter count, not a syllable or a measured width (MapLibre cannot
 * hyphenate); a measured-width cut would need the label's font metrics.
 */
export function wrapLongWords(text: string, lineChars = LABEL_LINE_CHARS): string {
  return text.replace(new RegExp(`\\S{${lineChars + 1},}`, 'gu'), (word) => {
    // Without what follows the word: "Hüttenübernachtung," is as long as its letters.
    const length = [...word.replace(/[^\p{L}\p{N}]+$/u, '')].length;
    if (length <= lineChars) return word;
    const part = Math.ceil(length / Math.ceil(length / lineChars));
    return word.replace(new RegExp(`.{${part}}(?=[\\p{L}\\p{N}])`, 'gu'), `$&\u200B`);
  });
}

/**
 * `text` in lines of `lineChars` letters at most, for a label with less room than a label line.
 * MapLibre's own line breaking does not keep to a width: it evens the lines out around
 * `text-max-width` and lets one run well past it. A line break it is given, it takes.
 */
export function breakIntoLines(text: string, lineChars: number): string {
  const lines: string[] = [];
  let line = '';
  // Each word, or part of a cut one, with what stands before it.
  for (const [, gap = '', part = ''] of wrapLongWords(text, lineChars).matchAll(
    /([ \u200B]*)([^ \u200B]+)/gu,
  )) {
    const joined = line + (gap.includes(' ') ? ' ' : '') + part;
    if (line && [...joined].length > lineChars) {
      lines.push(line);
      line = part;
    } else line = line ? joined : part;
  }
  return [...lines, line].join('\n');
}
