import bidiFactory from 'bidi-js';
import ArabicReshaper from 'arabic-reshaper';

/**
 * Arabic text preparation for PDF output.
 *
 * PDF viewers draw glyphs strictly left-to-right and do not apply OpenType
 * shaping. So before handing text to jsPDF we:
 *   1. shape Arabic letters into their contextual presentation forms
 *      (isolated / initial / medial / final, plus lam-alef ligatures),
 *   2. run the Unicode Bidirectional Algorithm (UAX #9) to get the visual order,
 *      mirroring brackets inside RTL runs,
 * and wrap lines in *logical* order first so multi-line text reads correctly.
 */

const bidi = bidiFactory();

const ARABIC_RE = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;
const STRONG_LTR_RE = /[A-Za-zÀ-ɏ]/;

export type TextDirection = 'rtl' | 'ltr';

export function hasArabic(text: string): boolean {
  return ARABIC_RE.test(text ?? '');
}

/** Direction of the first strong character (UAX #9 rules P2/P3). */
export function baseDirection(text: string): TextDirection {
  for (const ch of text ?? '') {
    if (ARABIC_RE.test(ch)) return 'rtl';
    if (STRONG_LTR_RE.test(ch)) return 'ltr';
  }
  return 'ltr';
}

/** Converts one logical line into a shaped, visually ordered string. */
export function toVisual(line: string, direction: TextDirection = baseDirection(line)): string {
  if (!line || !hasArabic(line)) return line ?? '';
  const shaped: string = ArabicReshaper.convertArabic(line);
  const levels = bidi.getEmbeddingLevels(shaped, direction);
  const chars = shaped.split('');
  bidi.getMirroredCharactersMap(shaped, levels.levels).forEach((mirror, index) => {
    chars[index] = mirror;
  });
  for (const [start, end] of bidi.getReorderSegments(shaped, levels)) {
    const segment = chars.slice(start, end + 1).reverse();
    chars.splice(start, segment.length, ...segment);
  }
  return chars.join('');
}

export interface PreparedLine {
  /** Text ready to draw (shaped + visual order). */
  text: string;
  direction: TextDirection;
}

/**
 * Wraps text to `maxWidth` using the caller's measuring function and returns
 * PDF-ready lines. Paragraph direction is detected per paragraph so mixed
 * Arabic / English notes keep their natural alignment.
 */
export function prepareParagraphs(
  text: string,
  maxWidth: number,
  measure: (visual: string) => number,
): PreparedLine[] {
  const result: PreparedLine[] = [];
  const paragraphs = (text ?? '').replace(/\r\n?/g, '\n').split('\n');
  for (const paragraph of paragraphs) {
    const direction = baseDirection(paragraph);
    for (const line of wrapLogical(paragraph, maxWidth, (s) => measure(toVisual(s, direction)))) {
      result.push({ text: toVisual(line, direction), direction });
    }
  }
  return result;
}

/** Greedy word wrap on logical text; very long words are split by characters. */
export function wrapLogical(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const trimmed = text.replace(/[ \t]+/g, ' ').trim();
  if (!trimmed) return [''];
  if (measure(trimmed) <= maxWidth) return [trimmed];

  const lines: string[] = [];
  let current = '';
  for (const word of trimmed.split(' ')) {
    const candidate = current ? `${current} ${word}` : word;
    if (measure(candidate) <= maxWidth) {
      current = candidate;
      continue;
    }
    if (current) lines.push(current);
    if (measure(word) <= maxWidth) {
      current = word;
      continue;
    }
    // Word longer than the line: hard-break it.
    let piece = '';
    for (const ch of word) {
      if (measure(piece + ch) > maxWidth && piece) {
        lines.push(piece);
        piece = ch;
      } else {
        piece += ch;
      }
    }
    current = piece;
  }
  if (current) lines.push(current);
  return lines;
}
