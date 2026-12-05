import { describe, expect, it } from 'vitest';
import { parseCaptions, parsePlain, parseSrt, parseTimestamped, parseVtt } from './parseCaptions';

const SRT = `1
00:00:01,000 --> 00:00:02,500
Vanakkam friends

2
00:00:02,500 --> 00:00:05,000
Naan content sales-la
<i>work panren</i>
`;

const VTT = `WEBVTT

NOTE this is a comment

00:01.000 --> 00:02.500 align:center
Vanakkam friends

intro
00:00:02.500 --> 00:00:05.000
Naan content sales-la
work panren
`;

describe('parseCaptions', () => {
  it('parses SRT with multi-line cues and strips tags', () => {
    const r = parseCaptions(SRT);
    expect(r.format).toBe('srt');
    expect(r.captions).toEqual([
      { text: 'Vanakkam friends', start: 1, end: 2.5 },
      { text: 'Naan content sales-la\nwork panren', start: 2.5, end: 5 },
    ]);
    expect(parseSrt(SRT.replace(/\n/g, '\r\n'))).toHaveLength(2);
  });

  it('parses VTT, skipping header, notes and cue ids', () => {
    const r = parseCaptions(VTT);
    expect(r.format).toBe('vtt');
    expect(parseVtt(VTT)).toEqual([
      { text: 'Vanakkam friends', start: 1, end: 2.5 },
      { text: 'Naan content sales-la\nwork panren', start: 2.5, end: 5 },
    ]);
  });

  it('parses timestamped lines in both styles', () => {
    const r = parseCaptions('0:01 Vanakkam friends\n[00:04] Naan content sales-la\nwork panren\n0:09 Nandri');
    expect(r.format).toBe('timestamped');
    expect(r.captions).toEqual([
      { text: 'Vanakkam friends', start: 1, end: 4 },
      { text: 'Naan content sales-la\nwork panren', start: 4, end: 9 },
      { text: 'Nandri', start: 9, end: 12 },
    ]);
    expect(parseTimestamped('hello\nworld')).toBeNull();
  });

  it('parses plain text: one non-empty line = one caption, " / " and "|" break lines', () => {
    const text = 'Vanakkam friends\n\nNaan content sales-la / work panren\nIndha video-la|oru tip solren\n\n  Date 1/2/2026 stays  \n';
    const r = parseCaptions(text);
    expect(r.format).toBe('plain');
    expect(r.timed).toBe(false);
    expect(r.captions.map((c) => c.text)).toEqual([
      'Vanakkam friends',
      'Naan content sales-la\nwork panren',
      'Indha video-la\noru tip solren',
      'Date 1/2/2026 stays',
    ]);
    expect(parsePlain('')).toEqual([]);
  });

  it('does not mistake plain text with a number for SRT', () => {
    expect(parseCaptions('2 friends\nvanakkam').format).toBe('plain');
  });
});

describe('word timing lists', () => {
  const list = `0.08 0.561 Deepavalikku
0.661 0.941 pudhu
1.001 1.321 dress
1.341 1.481 pudhu
1.621 1.902 shoes
1.942 2.182 ellame
2.202 2.382 ready
2.402 3.023 panniruppeenga
3.023 3.203 aana
3.243 3.483 naan
3.503 3.743 solra
3.803 3.944 indha
4.044 4.244 foot
4.244 4.464 care
4.464 4.844 tips
4.925 5.345 diabetes
5.345 5.485 irukka
5.565 6.086 ellaarukkume
6.186 6.566 usefully-aa`;
  it('groups words into short timed captions with exact word times', () => {
    const r = parseCaptions(list);
    expect(r.format).toBe('words');
    expect(r.timed).toBe(true);
    const caps = r.captions;
    expect(caps[0].text).toBe('Deepavalikku pudhu dress pudhu');
    expect(caps[0].start).toBe(0.08);
    expect(caps[0].words![2]).toEqual({ text: 'dress', start: 1.001, end: 1.321 });
    expect(caps.every((c) => c.words!.length <= 4 && c.text.length <= 32 + 15)).toBe(true);
    expect(caps.flatMap((c) => c.words!).length).toBe(19);
    for (let i = 1; i < caps.length; i++) expect(caps[i].start!).toBeGreaterThanOrEqual(caps[i - 1].end! - 1e-9);
  });
  it('does not mistake normal text with numbers for word timings', () => {
    expect(parseCaptions('1 2 three\nhello there\nhow are you').format).toBe('plain');
  });
});
