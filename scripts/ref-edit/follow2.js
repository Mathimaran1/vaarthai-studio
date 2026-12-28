// refstyle02: caption motion from the video only (reference 2 "Caption motion while on screen").
// Eased push-ins on the main clip per shot (Clip.frames, +12-14 % over 0.8 s, held to the cut), zoom-outs after the
// two tilted cards (26.5 s, 40.9 s) and at 33.8 s; every caption gets followVideo and loses hold2.js's "push" loop.
// 0-21.19 s the picture is the red backdrop + cut-out layers (main clip hidden), so no ranges there and the hidden
// clip's 1.124 base zoom is removed (it would only have scaled the captions). Timing and text unchanged.
// Run with: node scripts/ref-edit/probe.mjs scripts/ref-edit/follow2.js
const db = await import('/src/lib/db.ts');
const p = await db.loadProject('refstyle02');
if (!p) return 'refstyle02 not found';
const face = { panX: 0, panY: -0.25 }; // a little towards the top so the face stays in frame
const push = (scale, start, end, ease = 0.8) => ({ start, end, ease, frame: { scale, ...face, x: 0, y: 0 } });
// Ranges are timeline seconds; an end past the clip's end = the zoom holds to the cut. A start before the clip
// = the shot opens zoomed in and eases out (zoom-out).
const plan = {
  vw4x7jqg9gdl: { frame: undefined, frames: undefined },
  v9jz1yln4xlb: { frames: [push(1.12, 21.189, 23.1, 0.6)] },
  vi52zlm33700: { frames: [push(1.12, 22.3, 27.3)] }, // in at 22.3, held under the card, out at 26.5
  vkdts6mjz701: { frames: [push(1.14, 28.65, 34.6)] },
  vz5rq1n8q701: { frames: [push(1.14, 33.0, 34.6)] }, // opens at 114 %, eases out to 100 %
  vrrq36t56701: { frames: [push(1.12, 36.8, 41.7)] }, // in at 36.8, held under the card, out at 40.9
  v7nt1exz5701: { frames: [push(1.12, 41.9, 44.8)] },
  vrozeg5qf701: { frames: [push(1.12, 44.0, 47.2)] },
};
p.videoTrack = p.videoTrack.map((c) => {
  const q = plan[c.id];
  if (!q) return c;
  const n = { ...c, ...q };
  for (const k of ['frame', 'frames']) if (n[k] === undefined) delete n[k];
  return n;
});
let loops = 0;
p.captions = p.captions.map((c) => ({
  ...c, followVideo: true,
  lines: c.lines?.map((l) => {
    if (l.anim?.loop?.type !== 'push') return l;
    loops++;
    const { loop: _l, ...anim } = l.anim;
    return { ...l, anim };
  }),
}));
p.updatedAt = new Date().toISOString();
await db.saveProject(p);
const res = await fetch(`/api/projects/${p.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p) });
return { removedLoops: loops, captions: p.captions.length, server: res.status, clips: p.videoTrack.map((c) => `${c.trackStart}:${(c.frames ?? []).map((r) => `${r.start}-${r.end}@${r.frame.scale}`).join(',')}`) };
