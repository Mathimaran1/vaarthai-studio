import { describe, expect, it } from 'vitest';
import { cleanBlockTimes, parseCaptions, parsePlain, parseSrt, parseTimestamped, parseVtt } from './parseCaptions';
import { replaceCaptions } from './projectOps';
import type { Caption } from '../types';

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

describe('time blocks ("00:00 - 00:03" then the caption lines)', () => {
  const BLOCKS = `00:00 - 00:03
Oru chinna mistake
8,500 kodi roobai
valuation-la irundha

00:03 - 00:05
oru company-a
mudichiruchu.
Innaikki adhe thappa dhaan

00:06 - 00:08
neraya startup owners-um
pannittu irukkaanga.
Oru kaalathula
`;
  const times = (r: { captions: { start?: number; end?: number }[] }) => r.captions.map((c) => [c.start, c.end]);

  it('one block = one timed caption, its lines kept as manual line breaks, gaps kept', () => {
    const r = parseCaptions(BLOCKS);
    expect(r.format).toBe('blocks');
    expect(r.timed).toBe(true);
    expect(times(r)).toEqual([[0, 3], [3, 5], [6, 8]]);
    expect(r.captions.map((c) => c.text.split('\n'))).toEqual([
      ['Oru chinna mistake', '8,500 kodi roobai', 'valuation-la irundha'],
      ['oru company-a', 'mudichiruchu.', 'Innaikki adhe thappa dhaan'],
      ['neraya startup owners-um', 'pannittu irukkaanga.', 'Oru kaalathula'],
    ]);
    expect(r.captions.every((c) => c.manualLines)).toBe(true);
  });

  it('brackets, en/em dashes, "-->", fractions and h:mm:ss; "##" sections; empty blocks skipped', () => {
    const r = parseCaptions('## Intro\n[00:00 – 00:02.5]\nVanakkam\n\n0:00:02,500—0:00:04\nfriends\n\n00:04 --> 00:05\n\n00:05 - 00:07\nNandri');
    expect(times(r)).toEqual([[0, 2.5], [2.5, 4], [5, 7]]);
    expect(r.captions.map((c) => c.text)).toEqual(['Vanakkam', 'friends', 'Nandri']);
    expect(r.captions[0].section).toBe('Intro');
    expect(r.captions[1].section).toBeUndefined();
  });

  it('"Keep my times exactly": 00:03 - 00:05 before 00:06 - 00:08 keeps its end 5.00 through the commit', () => {
    const caps = cleanBlockTimes(parseCaptions(BLOCKS).captions, 46.38);
    const committed = replaceCaptions(caps.map((c, i) => ({ id: `c${i}`, text: c.text, start: c.start, end: c.end } as Caption)), 46.38);
    expect(committed.map((c) => [c.start, c.end])).toEqual([[0, 3], [3, 5], [6, 8]]);
    const ws = committed[1].words!;
    expect(ws[ws.length - 1].end).toBe(5);
  });

  it('end clamped to the video, overlaps cut at the next start, end <= start gets 0.5 s', () => {
    expect(times({ captions: cleanBlockTimes([{ start: 44, end: 46 }, { start: 46, end: 47 }], 46.38) })).toEqual([[44, 46], [46, 46.38]]);
    const r = parseCaptions('00:00 - 00:04\na\n\n00:03 - 00:03\nb\n\n00:05 - 00:06\nc');
    expect(times(r)).toEqual([[0, 3], [3, 3.5], [5, 6]]);
  });

  it('a wrong header is a clear error; SRT and timestamped lines are not time blocks', () => {
    const bad = parseCaptions('00:00 - 00:03\nVanakkam\n\n00:03 - \nfriends');
    expect(bad.format).toBe('blocks');
    expect(bad.captions).toEqual([]);
    expect(bad.error).toMatch(/Line 4: "00:03 -" is not a time range/);
    expect(parseCaptions('00:00 - 00:03\nVanakkam\n\nno header here').error).toMatch(/no time range above it/);
    expect(parseCaptions(SRT).format).toBe('srt');
    expect(parseCaptions('0:01 Vanakkam friends\n[00:04] Naan content').format).toBe('timestamped');
  });
});
