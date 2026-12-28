// "reference style edit": rebuilt from the backup of plqa46neugdk (never modified) into refstyle01, with the app's own modules.
// Run with: node scripts/ref-edit/probe.mjs scripts/ref-edit/edit.js
const db = await import('/src/lib/db.ts');
const sl = await import('/src/lib/storyLooks.ts');
const so = await import('/src/lib/stackOps.ts');
const po = await import('/src/lib/projectOps.ts');
const lo = await import('/src/lib/layerOps.ts');
const all = await (await fetch('/api/projects')).json();
let p = structuredClone(all.find((x) => x.id === 'plqa46neugdk'));
p.id = 'refstyle01';
p.name = 'WhatsApp Video 2026-12-05 at 7.55.51 PM – reference style edit';
const log = [];

// 1. Face zone (real face of this video) so looks keep text off it.
p.faceZone = { x: 0.3, y: 0.18, w: 0.4, h: 0.34 };

// 2. Captions: Clean white look (Inter 600/700, one line at a time, 0.1 s pop), keyword line yellow like the reference,
//    dark edge for the white shirt, block moved to the chest (below the chin, also when punched in).
p = sl.applyLook(p, 'clean-white').project;
const YELLOW = '#F7D42C';
const edge = { width: 4, color: '#000000' };
const shadow = { blur: 14, x: 0, y: 4, opacity: 0.75, color: '#000000' };
const TOP = 0.625; // first line centre
await document.fonts.load('600 70px Inter'); await document.fonts.load('700 88px Inter');
const mctx = document.createElement('canvas').getContext('2d');
const fit = (text, weight, size) => { mctx.font = `${weight} ${size}px Inter`; const w = mctx.measureText(text).width; return w > 0.86 * 1080 ? Math.floor(size * 0.86 * 1080 / w) : size; };
p.captions = p.captions.map((c) => {
  if (!c.stacked || !c.lines?.length) return c;
  let q = c;
  q.lines.forEach((l, i) => {
    const emph = l.role === 'emphasis';
    const size = fit(l.text, emph ? 700 : 600, emph ? 88 : 70);
    q = so.setLine(q, i, { stroke: edge, shadow, size, ...(emph ? { color: YELLOW } : {}) });
  });
  // Re-space the lines for the bigger sizes (pitch = 1.15 x the larger of two neighbours, in frame heights).
  let y = 0;
  q = so.withLines(q, q.lines.map((l, i) => { if (i) y += 1.15 * Math.max(l.size, q.lines[i - 1].size) / 1920; return { ...l, y: +(y).toFixed(4) }; }));
  const top = Math.min(...q.lines.map((l) => l.y));
  q = so.moveStack(q, 0.5 - so.captionPos(q).x, TOP - top);
  if (q.numberPop) q = { ...q, numberPop: undefined };
  return q;
});

// 3. Person cut-outs: no longer drawn above the captions (captions now sit on the chest).
p.layers = p.layers.map((l) => (l.kind === 'media' && l.front ? { ...l, front: false } : l));

// 4. Transitions at sentence ends (pauses in the voice), alternating flash / zoom blur / whip like the reference.
const T = [
  [4.66, 'flash'], [7.65, 'zoomin'], [10.73, 'flash'], [13.82, 'whipleft'], [17.71, 'zoomin'],
  [21.189, 'flash'], [22.3, 'whipright'], [28.69, 'flash'], [33.8, 'zoomin'], [38.8, 'whipleft'], [42.95, 'flash'],
];
const DUR = { flash: 0.2, zoomin: 0.2, whipleft: 0.2, whipright: 0.2 };
const PUNCH = (type) => (type === 'flash' ? { s: 1.2, e: 0.45 } : { s: 1.12, e: 0.35 });
const r3 = (v) => Math.round(v * 1000) / 1000;

// 4a. 0-21.19 s (red backdrop part): the visible picture is the cut-out layer over the red backdrop, so main-track
//     transitions don't show. The cut-out is split at each point (hard cut) and gets scale keyframes (push-in) plus, at
//     zoom-blur points, blur + scale keyframes on both sides of the cut. Flashes = a white solid (Studio white backdrop)
//     0.2 s on the top overlay track with 0.08 / 0.1 s fades.
const cutId = 'laybtw2e9eulbu';
const cut = p.layers.find((l) => l.id === cutId);
const red = T.filter(([t]) => t < 21);
const pieces = [];
let cur = { ...cut };
for (const [t, type] of red) {
  pieces.push({ ...cur, end: r3(t), transOut: undefined, typeIn: cur.typeIn, typeOut: type });
  cur = { ...cur, id: po.uid('lay'), start: r3(t), in: r3(cur.in + (t - cur.start) * (cur.speed || 1)), transIn: undefined, keyframes: undefined, typeIn: type };
}
pieces.push({ ...cur, typeOut: 'flash' });
const BLUR = 18, BT = 0.1;
for (const l of pieces) {
  const len = r3(l.end - l.start);
  const k = l.typeIn ? PUNCH(l.typeIn === 'flash' ? 'flash' : 'zoomin') : { s: 1.08, e: len };
  const hold = r3(k.s + (l.typeIn ? 0.03 : 0));
  const blurOut = l.typeOut && l.typeOut !== 'flash' && l.end < 21;
  const blurIn = l.typeIn && l.typeIn !== 'flash';
  const sc = [{ t: 0, v: blurIn ? 1.06 : 1, ease: 'easeInOut' }];
  if (l.typeIn) sc.push({ t: k.e, v: k.s, ease: 'easeInOut' });
  sc.push({ t: r3(len - (blurOut ? BT : 0)), v: hold, ease: 'easeInOut' });
  if (blurOut) sc.push({ t: len, v: r3(hold + 0.1), ease: 'easeInOut' });
  const bl = [];
  if (blurIn) bl.push({ t: 0, v: BLUR, ease: 'easeInOut' }, { t: 0.13, v: 0, ease: 'easeInOut' });
  if (blurOut) bl.push({ t: r3(len - BT), v: 0, ease: 'easeInOut' }, { t: len, v: BLUR, ease: 'easeInOut' });
  l.keyframes = bl.length ? { scale: sc, blur: bl } : { scale: sc };
  delete l.typeIn; delete l.typeOut;
}
p.layers = [...p.layers.filter((l) => l.id !== cutId), ...pieces];
log.push(`cut-out pieces: ${pieces.map((l) => `${l.start}-${l.end}`).join(', ')}`);
// White flash solids (also over the 21.19 cut, on top of the main-track flash there).
const bd = await import('/src/lib/backdrops.ts');
const api = await import('/src/lib/api.ts');
let white = p.media.find((m) => m.name === 'Backdrop Studio white.png');
if (!white) {
  const res = await api.uploadMedia(await bd.backdropFile(bd.BACKDROPS.find((b) => b.id === 'studio'), p.ratio), () => undefined).promise;
  white = { ...res.media, duration: 5 };
  p.media = [...p.media, white];
}
const tr = lo.addTrack(p, 'overlay');
p = tr.project;
for (const [t] of T.filter(([t, type]) => type === 'flash' && t < 21.5)) {
  const base = lo.fitLayer(lo.newMediaLayer(white, r3(t - 0.1), 'full', 9 / 16, 0.2), white, p.ratio, 'fill');
  const flash = { ...base, mask: undefined, volume: 0, muted: true, in: 0, out: 0.2, transIn: { type: 'dissolve', duration: 0.08 }, transOut: { type: 'dissolve', duration: 0.1 } };
  p = lo.addLayer(p, flash, 'overlay', tr.track.id);
}
p.layerTracks = p.layerTracks.map((x) => (x.id === tr.track.id ? { ...x, name: 'Flashes' } : x));

// 4b. 21.19-46.38 s: main clip split at the sentence ends, transition into each piece, eased push-in held to the cut.
for (const [t] of T.filter(([t]) => t > 21.2)) {
  const c = po.clipAt(p.videoTrack, t);
  p = po.splitClip(p, c.id, t);
}
p.videoTrack = p.videoTrack.map((c) => {
  const hit = T.find(([t]) => Math.abs(t - c.trackStart) < 0.01 && t > 21);
  if (!hit) return c;
  const [, type] = hit;
  const k = PUNCH(type);
  const end = c.trackStart + po.clipDur(c);
  // Range runs 0.6 s past the cut so the zoom holds until the next transition (no ease back out).
  return { ...c, transitionIn: { type, duration: DUR[type] }, frames: [{ start: r3(c.trackStart), end: r3(end + 0.6), frame: { scale: k.s, panX: 0, panY: 0 }, ease: k.e }] };
});
log.push(`main clips: ${p.videoTrack.map((c) => `${c.trackStart}${c.transitionIn ? ':' + c.transitionIn.type : ''}`).join(' ')}`);

// 5. SFX: whoosh into flashes, swoosh into zoom blurs / whips, impact on two key flashes. Levels ~8-10 dB under the voice.
const sfx = [];
for (const [t, type] of T) {
  if (type === 'flash') sfx.push(lo.newSfx('whoosh', r3(t - 0.35), 0.8, 0.2, 'refstyle'));
  else sfx.push(lo.newSfx('swoosh', r3(t - 0.2), 0.45, 0.2, 'refstyle'));
}
for (const t of [10.73, 42.95]) sfx.push(lo.newSfx('impact', r3(t), 0.8, 0.3, 'refstyle'));
for (const s of sfx) p = lo.addLayer(p, s, 'sfx');
log.push(`sfx: ${sfx.length}`);

p.updatedAt = new Date().toISOString();
await db.saveProject(p);
return log.concat([`captions ${p.captions.length}`, JSON.stringify(p.captions[2].lines.map((l) => [l.text, l.y, l.color]))]);
