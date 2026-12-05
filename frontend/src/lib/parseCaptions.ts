// Caption import parser.
// Detects, in order: SRT -> VTT -> timestamped lines -> plain text.

import { parseTimestamp } from './time';

export type ParsedCaption = { text: string; start?: number; end?: number; words?: { text: string; start: number; end: number }[] };
export type ParsedFormat = 'srt' | 'vtt' | 'words' | 'timestamped' | 'plain';
export type ParseResult = { format: ParsedFormat; captions: ParsedCaption[]; timed: boolean };

const ARROW = /^\s*([\d:.,]+)\s*-->\s*([\d:.,]+)/;
const TS_LINE = /^\s*(\[\s*[\d:.,]+\s*\]|\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d+)?)\s*[-–]?\s*(.*)$/;

const normalise = (input: string) => input.replace(/^﻿/, '').replace(/\r\n?/g, '\n');

/** Split into blocks separated by one or more blank lines. */
function blocks(input: string): string[][] {
  return input
    .split(/\n[ \t]*\n+/)
    .map((b) => b.split('\n').map((l) => l.trimEnd()))
    .map((lines) => lines.filter((l, i) => l.trim() !== '' || (i > 0 && i < lines.length - 1)))
    .filter((lines) => lines.some((l) => l.trim() !== ''));
}

/** Strip simple markup used inside SRT/VTT cues (<i>, <b>, {\an8}, <c.x>). */
function clean(text: string): string {
  return text
    .replace(/<[^>]+>/g, '')
    .replace(/\{\\[^}]*\}/g, '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n');
}

export function isSrt(input: string): boolean {
  const lines = normalise(input).trim().split('\n');
  return lines.length >= 2 && /^\d+$/.test(lines[0].trim()) && ARROW.test(lines[1]);
}

export function isVtt(input: string): boolean {
  return /^WEBVTT/.test(normalise(input).trimStart());
}

function parseCueBlocks(input: string, skipHeader: boolean): ParsedCaption[] {
  const out: ParsedCaption[] = [];
  for (const b of blocks(input)) {
    const arrowIdx = b.findIndex((l) => ARROW.test(l));
    if (arrowIdx < 0) continue; // header, NOTE, STYLE, numbering-only
    if (skipHeader && /^(NOTE|STYLE|REGION)\b/.test(b[0])) continue;
    const m = b[arrowIdx].match(ARROW)!;
    const start = parseTimestamp(m[1]);
    const end = parseTimestamp(m[2]);
    const text = clean(b.slice(arrowIdx + 1).join('\n'));
    if (!text || Number.isNaN(start) || Number.isNaN(end)) continue;
    out.push({ text, start, end });
  }
  return out;
}

export function parseSrt(input: string): ParsedCaption[] {
  return parseCueBlocks(normalise(input), false);
}

export function parseVtt(input: string): ParsedCaption[] {
  return parseCueBlocks(normalise(input), true);
}

/** Lines like "0:01 text" or "[00:01] text". End = next start (last: +3 s). */
// "start end word" per line (seconds), e.g. "0.08 0.561 Deepavalikku" — word lists from an aligner.
const WORD_LINE = /^\s*(\d+(?:\.\d+)?)[\s,;|\t]+(\d+(?:\.\d+)?)[\s,;|\t]+(\S.*?)\s*$/;

/** Group a word-timing list into short captions (≤4 words, ≤32 letters, new caption after a pause or a full stop). */
export function parseWordTimings(input: string, maxWords = 4, maxChars = 32, pause = 0.45): ParsedCaption[] | null {
  const lines = normalise(input).split('\n').filter((l) => l.trim());
  if (lines.length < 2) return null;
  const words: { text: string; start: number; end: number }[] = [];
  for (const line of lines) {
    const m = line.match(WORD_LINE);
    if (!m) continue;
    const start = Number(m[1]);
    const end = Math.max(start + 0.02, Number(m[2]));
    words.push({ text: m[3], start, end });
  }
  if (words.length < Math.max(2, Math.ceil(lines.length * 0.8))) return null;
  // Real word lists only: times go forward and words are short.
  if (words.some((w, i) => i > 0 && w.start < words[i - 1].start - 0.5) || words.filter((w) => w.text.split(/\s+/).length > 3).length > words.length / 4) return null;
  words.sort((a, b) => a.start - b.start);
  const out: ParsedCaption[] = [];
  let cur: typeof words = [];
  const flush = () => {
    if (!cur.length) return;
    out.push({ text: cur.map((w) => w.text).join(' '), start: cur[0].start, end: cur[cur.length - 1].end, words: cur });
    cur = [];
  };
  for (const w of words) {
    const prev = cur[cur.length - 1];
    const chars = cur.reduce((n, x) => n + x.text.length + 1, 0) + w.text.length;
    if (prev && (cur.length >= maxWords || chars > maxChars || w.start - prev.end > pause || /[.!?]$/.test(prev.text))) flush();
    cur.push(w);
  }
  flush();
  // Close tiny gaps so captions don't flicker off between words.
  for (let i = 0; i < out.length - 1; i++) {
    const gap = out[i + 1].start! - out[i].end!;
    if (gap > 0 && gap < 0.3) out[i].end = out[i + 1].start;
  }
  return out;
}

export function parseTimestamped(input: string): ParsedCaption[] | null {
  const lines = normalise(input).split('\n').filter((l) => l.trim());
  if (!lines.length) return null;
  const rows: { t: number; text: string }[] = [];
  let tsCount = 0;
  for (const line of lines) {
    const m = line.match(TS_LINE);
    const t = m ? parseTimestamp(m[1]) : NaN;
    if (m && !Number.isNaN(t)) {
      tsCount++;
      rows.push({ t, text: m[2].trim() });
    } else if (rows.length) {
      // Continuation line belongs to the previous caption (multi-line caption).
      rows[rows.length - 1].text += (rows[rows.length - 1].text ? '\n' : '') + line.trim();
    } else {
      return null;
    }
  }
  if (tsCount < Math.max(1, Math.ceil(lines.length / 2))) return null;
  return rows
    .map((r, i) => ({ text: r.text, start: r.t, end: i + 1 < rows.length ? rows[i + 1].t : r.t + 3 }))
    .filter((r) => r.text);
}

/** One non-empty line = one caption. " / " or "|" inside a line = a line break within the caption. */
export function parsePlain(input: string): ParsedCaption[] {
  return normalise(input)
    .split('\n')
    .map((l) => l.split(/\s+\/\s+|\s*\|\s*/).map((x) => x.trim()).filter(Boolean).join('\n'))
    .filter(Boolean)
    .map((text) => ({ text }));
}

export function parseCaptions(input: string): ParseResult {
  if (isSrt(input)) return { format: 'srt', captions: parseSrt(input), timed: true };
  if (isVtt(input)) return { format: 'vtt', captions: parseVtt(input), timed: true };
  const words = parseWordTimings(input);
  if (words && words.length) return { format: 'words', captions: words, timed: true };
  const ts = parseTimestamped(input);
  if (ts && ts.length) return { format: 'timestamped', captions: ts, timed: true };
  return { format: 'plain', captions: parsePlain(input), timed: false };
}
