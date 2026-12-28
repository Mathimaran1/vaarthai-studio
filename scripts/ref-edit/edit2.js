// "reference 2 style": rebuilt from plqa46neugdk (never modified) into refstyle02 with the app's own modules.
// Run with: node scripts/ref-edit/probe.mjs scripts/ref-edit/edit2.js
const db = await import('/src/lib/db.ts');
const sl = await import('/src/lib/storyLooks.ts');
const po = await import('/src/lib/projectOps.ts');
const lo = await import('/src/lib/layerOps.ts');
const all = await (await fetch('/api/projects')).json();
let p = structuredClone(all.find((x) => x.id === 'plqa46neugdk'));
p.id = 'refstyle02';
p.name = `${p.name} – reference 2 style`;
const log = [];
const r3 = (v) => Math.round(v * 1000) / 1000;
// = TRANSITION_DUR in shared/layers.ts (shared/ is outside the Vite root).
const L = { transDur: (type) => ({ filmburn: 0.3, pixelate: 0.15, whitewipe: 0.15, dipblack: 0.1 })[type] ?? 0.3 };

// 1. Face zone of this video (keeps looks off the face), captions: the new "Glow serif mix" look, no number pop.
p.faceZone = { x: 0.3, y: 0.18, w: 0.4, h: 0.34 };
await Promise.all(['700 72px "VSP Inter 700"', 'italic 700 112px "VSP Playfair Display 700i"', '700 88px "VSP Caveat 700"'].map((f) => document.fonts.load(f)));
p = sl.applyLook(p, 'glow-serif-mix', { numberPop: false }).project;
// The writer's own line breaks are kept by looks (may be wider than the frame): let those lines shrink to fit.
// The speaker wears a white shirt (the reference has dark backgrounds): a thin dark edge + darker shadow keep the
// white and yellow words readable on it.
const edge = { width: 3, color: '#111111' };
p.captions = p.captions.map((c) => (c.lines ? { ...c, lines: c.lines.map((l) => ({
  ...l, noShrink: false, stroke: edge, shadow: { ...(l.shadow ?? { blur: 12, x: 0, y: 4, color: '#000000' }), opacity: 0.85 },
})) } : c));

// 2. Person cut-out (0-21.19 s, over the red backdrop) no longer in front of the captions.
p.layers = p.layers.map((l) => (l.kind === 'media' && l.front ? { ...l, front: false } : l));

// 3. Transitions at sentence ends (voice pauses): film burn at the big beats, pixelate / white wipe in between.
const T = [
  [4.65, 'filmburn'], [7.65, 'pixelate'], [10.8, 'whitewipe'], [13.95, 'filmburn'], [17.7, 'pixelate'],
  [21.189, 'filmburn'], [22.3, 'pixelate'], [28.65, 'filmburn'], [33.8, 'whitewipe'], [36.8, 'pixelate'], [41.9, 'filmburn'], [44.0, 'whitewipe'],
];
// 3a. 0-21.19 s: the cut-out over the red backdrop is the picture, so it is split at each point; pieces alternate between
//     its track and a new track above it, the next piece starts d/2 early with the transition In (invisible until the
//     cut, exactly like a main-track cut). The last piece runs d/2 past 21.19 with a film burn Out over the main cut.
const cutId = 'laybtw2e9eulbu';
const cut = p.layers.find((l) => l.id === cutId);
const trB = { id: po.uid('trk'), kind: 'overlay', name: 'Cut-out B' };
p.layerTracks = [trB, ...p.layerTracks];
const red = T.filter(([t]) => t < 21);
const pieces = [];
let cur = { ...cut };
for (const [i, [t, type]] of red.entries()) {
  pieces.push({ ...cur, end: r3(t) });
  const d = L.transDur(type);
  const s = r3(t - d / 2);
  cur = { ...cur, id: po.uid('lay'), trackId: i % 2 === 0 ? trB.id : cut.trackId, start: s, in: r3(cut.in + (s - cut.start) * (cut.speed || 1)), transIn: { type, duration: d } };
}
const dEnd = L.transDur('filmburn');
pieces.push({ ...cur, end: r3(21.189 + dEnd / 2), out: r3(cur.out + dEnd / 2), transOut: { type: 'filmburn', duration: dEnd } });
p.layers = [...p.layers.filter((l) => l.id !== cutId), ...pieces];
log.push(`cut-out pieces: ${pieces.map((l) => `${l.start}-${l.end}${l.transIn ? ':' + l.transIn.type : ''}`).join(', ')}`);

// 3b. 21.19-46.38 s: main clip split at the sentence ends, transition into each piece (21.19 = hard cut under the burn).
for (const [t] of T.filter(([t]) => t > 21.2)) p = po.splitClip(p, po.clipAt(p.videoTrack, t).id, t);
p.videoTrack = p.videoTrack.map((c) => {
  const hit = T.find(([t]) => Math.abs(t - c.trackStart) < 0.01 && t > 21.2);
  return hit ? { ...c, transitionIn: { type: hit[1], duration: L.transDur(hit[1]) } } : c;
});
log.push(`main clips: ${p.videoTrack.map((c) => `${c.trackStart}${c.transitionIn ? ':' + c.transitionIn.type : ''}`).join(' ')}`);

// 4. Layout: "Tilted card on blur" (speaker card over a blurred copy) on two title moments, like the reference's 4.6 s card.
//    Tilted columns / side stack / 50-50 panel need B-roll or screenshots: this project has none, so they are skipped.
for (const [start, dur] of [[24.0, 2.5], [38.8, 2.1]]) {
  const res = lo.buildLayout(p, 'tilt-frame', { start, media: [], dur });
  p = res.project;
  log.push(`tilt-frame ${start}: ${res.layerIds.length} layers${res.missingSpeaker ? ' (no speaker!)' : ''}`);
}

// 5. Soft whoosh into each film burn (starts 0.3 s before), ~8 dB under the voice.
for (const [t, type] of T) if (type === 'filmburn') p = lo.addLayer(p, lo.newSfx('whoosh', r3(t - 0.3), 0.6, 0.2, 'refstyle2'), 'sfx');

p.updatedAt = new Date().toISOString();
await db.saveProject(p);
const res = await fetch(`/api/projects/${p.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p) });
log.push(`server save ${res.status}`);
return log.concat([`captions ${p.captions.length}`, JSON.stringify(p.captions.slice(0, 3).map((c) => c.lines.map((l) => [l.text, l.fontFamily, l.y])))]);
