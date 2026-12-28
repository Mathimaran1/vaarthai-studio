// refstyle02: the "Glow serif mix" hold motion (Loop: Camera push 12 % / 0.8 s) on every caption line; timing and text unchanged.
// Run with: node scripts/ref-edit/probe.mjs scripts/ref-edit/hold2.js
const db = await import('/src/lib/db.ts');
const p = await db.loadProject('refstyle02');
if (!p) return 'refstyle02 not found';
const loop = { type: 'push', amount: 12, duration: 0.8 };
let n = 0;
p.captions = p.captions.map((c) => (c.lines ? { ...c, lines: c.lines.map((l) => { n++; return { ...l, anim: { ...(l.anim ?? {}), loop: { ...loop } } }; }) } : c));
p.updatedAt = new Date().toISOString();
await db.saveProject(p);
return { lines: n, captions: p.captions.length };
