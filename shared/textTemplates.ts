// Text layer templates (free fonts only), drawn in the layer's local space:
// (0,0) is the layer centre; sizes are relative to the frame width W.

import { easeInOutCubic, easeOutCubic } from './fx.ts';
import type { TemplateId, TextLayer } from './layers.ts';
import { familyFor } from './premiumPresets.ts';

type Ctx = CanvasRenderingContext2D;
export type TemplateEnv = { image(mediaId: string): CanvasImageSource | null };

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const font = (px: number, fam: string, weight: number, italic = false) => `${px.toFixed(2)}px "${familyFor(fam, weight, italic)}"`;
function springPop(p: number): number {
  if (p >= 1) return 1;
  const c1 = 1.9;
  const c3 = c1 + 1;
  const q = clamp01(p) - 1;
  return 0.6 + 0.4 * (1 + c3 * q * q * q + c1 * q * q);
}

/** Greedy wrap of text to maxW with the current ctx.font. */
export function wrap(ctx: Ctx, text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const w of para.split(/\s+/).filter(Boolean)) {
      const tryL = line ? `${line} ${w}` : w;
      if (line && ctx.measureText(tryL).width > maxW) {
        out.push(line);
        line = w;
      } else line = tryL;
    }
    if (line) out.push(line);
  }
  return out;
}

/** Shrink font size until the text fits maxW on one line. */
function fitSize(ctx: Ctx, text: string, size: number, fam: string, weight: number, italic: boolean, maxW: number): number {
  ctx.font = font(size, fam, weight, italic);
  const w = ctx.measureText(text).width;
  return w > maxW ? size * (maxW / w) : size;
}

export type TemplateDef = { id: TemplateId; label: string; defaults: Record<string, string>; duration: number; y: number };
export const TEMPLATES: TemplateDef[] = [
  { id: 'hook', label: 'Hook stack', duration: 3, y: 0.24, defaults: { l1: 'Nobody tells you', l2: 'THIS SECRET', l3: 'about growing on Instagram' } },
  { id: 'bignum', label: 'Big number', duration: 2.5, y: 0.24, defaults: { number: '73%', label: 'of creators quit in the first month' } },
  { id: 'keyword', label: 'Keyword title', duration: 2, y: 0.22, defaults: { word: 'CONSISTENCY', box: '#ffd60a', text: '#111111' } },
  { id: 'lowerthird', label: 'Lower-third badge', duration: 4, y: 0.8, defaults: { handle: '@yourhandle', subtitle: 'Tamil creator · Chennai', logo: '' } },
  { id: 'endcard', label: 'End card', duration: 3, y: 0.5, defaults: { handle: '@yourhandle', cta: 'Follow', bg: '#000000', button: '#e3191b', text: '#ffffff' } },
  { id: 'headline', label: 'Headline card', duration: 4, y: 0.42, defaults: {
    masthead: 'THE DAILY BRIEF', title: 'Small creators are winning in 2026', subtitle: 'Short videos with captions get more reach',
    body: 'Viewers watch most reels on mute. Clear captions keep them watching longer. Creators who post daily grow faster than those who post weekly.',
    highlight: 'Clear captions keep them watching longer.', image: '',
  } },
  { id: 'nametag', label: 'Name tag', duration: 3, y: 0.3, defaults: { name: 'YOUR NAME', flag: '', accent: '#ffd60a', image: '' } },
  { id: 'callcard', label: 'Incoming call', duration: 3.5, y: 0.7, defaults: { name: 'SPECIAL GUEST', status: 'is calling', slide: 'slide to answer' } },
  { id: 'appbadge', label: 'Logo title', duration: 3, y: 0.3, defaults: { title: 'My Drive', subtitle: 'portfolio.', accent: '#ffe11f', image: '' } },
];
export const templateDef = (id: TemplateId) => TEMPLATES.find((t) => t.id === id)!;

/** Draw a text layer. `lt` = seconds since layer start, `dur` = layer duration. */
export function drawTemplate(ctx: Ctx, l: TextLayer, lt: number, dur: number, W: number, H: number, env: TemplateEnv): void {
  const d = { ...templateDef(l.template).defaults, ...l.data };
  const outA = clamp01((dur - lt) / 0.18); // quick fade at the end
  ctx.save();
  ctx.globalAlpha *= outA;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  switch (l.template) {
    case 'hook': hook(ctx, d, lt, W); break;
    case 'bignum': bignum(ctx, d, lt, W); break;
    case 'keyword': keyword(ctx, d, lt, W); break;
    case 'lowerthird': lowerThird(ctx, d, lt, W, env); break;
    case 'endcard': endCard(ctx, d, lt, W, H); break;
    case 'headline': headline(ctx, d, lt, W, env); break;
    case 'nametag': nameTag(ctx, d, lt, W, env); break;
    case 'callcard': callCard(ctx, d, lt, W); break;
    case 'appbadge': appBadge(ctx, d, lt, W, env); break;
  }
  ctx.restore();
}

function popLine(ctx: Ctx, lt: number, delay: number, y: number, draw: () => void) {
  const p = clamp01((lt - delay) / 0.22);
  if (p <= 0) return;
  ctx.save();
  ctx.globalAlpha *= clamp01(p * 2.5);
  ctx.translate(0, y);
  const s = springPop(p);
  ctx.scale(s, s);
  draw();
  ctx.restore();
}

function hook(ctx: Ctx, d: Record<string, string>, lt: number, W: number) {
  const maxW = W * 0.9;
  const s1 = fitSize(ctx, d.l1, W * 0.064, 'Tinos', 700, true, maxW);
  const s2 = fitSize(ctx, d.l2.toUpperCase(), W * 0.14, 'Anton', 400, false, maxW);
  const s3 = fitSize(ctx, d.l3, W * 0.056, 'Tinos', 400, false, maxW);
  const lines = [d.l1 ? s1 * 1.15 : 0, d.l2 ? s2 * 1.08 : 0, d.l3 ? s3 * 1.2 : 0];
  let y = -lines.reduce((a, b) => a + b, 0) / 2;
  let i = 0;
  if (d.l1) {
    const yy = y + s1 * 0.85;
    popLine(ctx, lt, 0.12 * i++, yy, () => {
      ctx.font = font(s1, 'Tinos', 700, true);
      ctx.shadowColor = 'rgba(255,255,255,0.9)';
      ctx.shadowBlur = s1 * 0.45;
      ctx.fillStyle = '#111111';
      ctx.fillText(d.l1, 0, 0);
      ctx.fillText(d.l1, 0, 0);
    });
    y += lines[0];
  }
  if (d.l2) {
    const yy = y + s2 * 0.9;
    popLine(ctx, lt, 0.12 * i++, yy, () => {
      const t = d.l2.toUpperCase();
      ctx.font = font(s2, 'Anton', 400);
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = s2 * 0.12;
      ctx.shadowOffsetY = s2 * 0.04;
      ctx.fillStyle = '#e3191b';
      ctx.fillText(t, 0, 0);
      ctx.shadowColor = 'rgba(0,0,0,0)';
      ctx.lineWidth = Math.max(1, (2 * W) / 1080);
      ctx.strokeStyle = '#2a0000';
      ctx.strokeText(t, 0, 0);
      ctx.fillText(t, 0, 0);
    });
    y += lines[1];
  }
  if (d.l3) {
    const yy = y + s3 * 0.95;
    popLine(ctx, lt, 0.12 * i++, yy, () => {
      ctx.font = font(s3, 'Tinos', 400);
      ctx.shadowColor = 'rgba(0,0,0,0.7)';
      ctx.shadowBlur = s3 * 0.3;
      ctx.shadowOffsetY = s3 * 0.05;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(d.l3, 0, 0);
    });
  }
}

/** "73%" → { prefix: '', value: 73, decimals: 0, suffix: '%' } */
export function parseNumber(s: string) {
  const m = s.match(/(-?\d+(?:[.,]\d+)?)/);
  if (!m) return null;
  const raw = m[1].replace(',', '.');
  return { prefix: s.slice(0, m.index), value: parseFloat(raw), decimals: raw.includes('.') ? raw.split('.')[1].length : 0, suffix: s.slice((m.index ?? 0) + m[1].length) };
}
export function countUp(s: string, lt: number, ms = 600): string {
  const n = parseNumber(s);
  if (!n) return s;
  const v = n.value * easeOutCubic(lt / (ms / 1000));
  return `${n.prefix}${v.toFixed(n.decimals)}${n.suffix}`;
}

function bignum(ctx: Ctx, d: Record<string, string>, lt: number, W: number) {
  const numSize = fitSize(ctx, d.number, W * 0.28, 'Anton', 400, false, W * 0.9);
  const labSize = W * 0.056;
  ctx.font = font(labSize, 'Tinos', 400);
  const lab = wrap(ctx, d.label, W * 0.82).slice(0, 3);
  const total = numSize * 1.0 + lab.length * labSize * 1.25;
  const y0 = -total / 2;
  popLine(ctx, lt, 0, y0 + numSize * 0.86, () => {
    ctx.font = font(numSize, 'Anton', 400);
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = numSize * 0.08;
    ctx.shadowOffsetY = numSize * 0.03;
    ctx.fillStyle = '#e3191b';
    ctx.fillText(countUp(d.number, lt), 0, 0);
  });
  lab.forEach((line, i) => popLine(ctx, lt, 0.12, y0 + numSize + labSize * (1 + 1.25 * i), () => {
    ctx.font = font(labSize, 'Tinos', 400);
    ctx.shadowColor = 'rgba(0,0,0,0.7)';
    ctx.shadowBlur = labSize * 0.3;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(line, 0, 0);
  }));
}

function keyword(ctx: Ctx, d: Record<string, string>, lt: number, W: number) {
  const word = d.word.toUpperCase();
  const size = fitSize(ctx, word, W * 0.16, 'Anton', 400, false, W * 0.84);
  ctx.font = font(size, 'Anton', 400);
  const tw = ctx.measureText(word).width;
  const padX = size * 0.22;
  const bw = tw + padX * 2;
  const bh = size * 1.18;
  const grow = easeInOutCubic(lt / 0.28); // highlight box slides in from the left
  ctx.save();
  ctx.fillStyle = d.box || '#ffd60a';
  ctx.beginPath();
  ctx.roundRect(-bw / 2, -bh / 2, bw * grow, bh, size * 0.08);
  ctx.fill();
  ctx.restore();
  popLine(ctx, lt, 0.1, size * 0.36, () => {
    ctx.font = font(size, 'Anton', 400);
    ctx.fillStyle = d.text || '#111111';
    ctx.fillText(word, 0, 0);
  });
}

function lowerThird(ctx: Ctx, d: Record<string, string>, lt: number, W: number, env: TemplateEnv) {
  const p = easeOutCubic(lt / 0.4);
  ctx.globalAlpha *= p;
  ctx.translate(0, (1 - p) * W * 0.05);
  const h = W * 0.13;
  const hs = h * 0.3;
  const ss = h * 0.21;
  ctx.font = font(hs, 'Inter', 700);
  const w1 = ctx.measureText(d.handle).width;
  ctx.font = font(ss, 'Inter', 500);
  const w2 = ctx.measureText(d.subtitle).width;
  const logo = h * 0.76;
  const pad = h * 0.14;
  const w = pad + logo + pad * 0.9 + Math.max(w1, w2) + pad * 1.6;
  const x0 = -w / 2;
  // Glossy dark pill.
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = h * 0.25;
  ctx.shadowOffsetY = h * 0.08;
  const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  g.addColorStop(0, '#3a3a42');
  g.addColorStop(0.5, '#17171c');
  g.addColorStop(1, '#0b0b0e');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(x0, -h / 2, w, h, h / 2);
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x0, -h / 2, w, h, h / 2);
  ctx.clip();
  const gl = ctx.createLinearGradient(0, -h / 2, 0, 0);
  gl.addColorStop(0, 'rgba(255,255,255,0.18)');
  gl.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gl;
  ctx.fillRect(x0, -h / 2, w, h / 2);
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = Math.max(1, W / 1080);
  ctx.beginPath();
  ctx.roundRect(x0, -h / 2, w, h, h / 2);
  ctx.stroke();
  // Round logo.
  const lx = x0 + pad + logo / 2;
  ctx.save();
  ctx.beginPath();
  ctx.arc(lx, 0, logo / 2, 0, Math.PI * 2);
  ctx.clip();
  const img = d.logo ? env.image(d.logo) : null;
  if (img) {
    ctx.drawImage(img, lx - logo / 2, -logo / 2, logo, logo);
  } else {
    ctx.fillStyle = '#3ee0b5';
    ctx.fillRect(lx - logo / 2, -logo / 2, logo, logo);
    ctx.fillStyle = '#062a20';
    ctx.font = font(logo * 0.5, 'Inter', 700);
    ctx.textAlign = 'center';
    ctx.fillText((d.handle.replace('@', '')[0] || 'V').toUpperCase(), lx, logo * 0.18);
  }
  ctx.restore();
  ctx.textAlign = 'left';
  const tx = lx + logo / 2 + pad * 0.9;
  ctx.font = font(hs, 'Inter', 700);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(d.handle, tx, -h * 0.02);
  ctx.font = font(ss, 'Inter', 500);
  ctx.fillStyle = '#b8b8c2';
  ctx.fillText(d.subtitle, tx, h * 0.28);
}

function endCard(ctx: Ctx, d: Record<string, string>, lt: number, W: number, H: number) {
  const p = easeOutCubic(lt / 0.45);
  ctx.save();
  ctx.globalAlpha *= p;
  ctx.fillStyle = d.bg || '#000000';
  ctx.fillRect(-W, -H, W * 2, H * 2);
  ctx.restore();
  ctx.globalAlpha *= p;
  const hs = W * 0.075;
  ctx.font = font(hs, 'Inter', 700);
  ctx.fillStyle = d.text || '#ffffff';
  ctx.fillText(d.handle, 0, -hs * 0.2);
  ctx.font = font(W * 0.042, 'Tinos', 400, true);
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.fillText('Thanks for watching', 0, -hs * 1.4);
  const bs = W * 0.052;
  ctx.font = font(bs, 'Inter', 700);
  const bw = ctx.measureText(d.cta).width + bs * 2.4;
  const bh = bs * 2.1;
  const pop = 0.85 + 0.15 * easeOutCubic((lt - 0.2) / 0.3);
  ctx.save();
  ctx.translate(0, hs * 1.3);
  ctx.scale(pop, pop);
  ctx.fillStyle = d.button || '#e3191b';
  ctx.beginPath();
  ctx.roundRect(-bw / 2, -bh / 2, bw, bh, bh / 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(d.cta, 0, bs * 0.36);
  ctx.restore();
}

function headline(ctx: Ctx, d: Record<string, string>, lt: number, W: number, env: TemplateEnv) {
  const p = easeOutCubic(lt / 0.4);
  ctx.globalAlpha *= p;
  ctx.translate(0, (1 - p) * W * 0.06);
  const cw = W * 0.84;
  const pad = W * 0.045;
  const inner = cw - pad * 2;
  const ms = W * 0.028;
  const ts = W * 0.062;
  const ss = W * 0.038;
  const bs = W * 0.033;
  ctx.font = font(ts, 'Tinos', 700);
  const title = wrap(ctx, d.title, inner).slice(0, 3);
  ctx.font = font(ss, 'Tinos', 400, true);
  const sub = d.subtitle ? wrap(ctx, d.subtitle, inner).slice(0, 2) : [];
  ctx.font = font(bs, 'Tinos', 400);
  const body = d.body ? wrap(ctx, d.body, inner).slice(0, 6) : [];
  const img = d.image ? env.image(d.image) : null;
  const imgH = img ? inner * 0.5 : 0;
  const ch = pad + ms * 1.6 + (img ? imgH + pad * 0.6 : 0) + title.length * ts * 1.12 + sub.length * ss * 1.3 + pad * 0.4 + body.length * bs * 1.45 + pad;
  const x0 = -cw / 2;
  let y = -ch / 2;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = W * 0.03;
  ctx.shadowOffsetY = W * 0.01;
  ctx.fillStyle = '#f6f3ec';
  ctx.beginPath();
  ctx.roundRect(x0, y, cw, ch, W * 0.018);
  ctx.fill();
  ctx.restore();
  ctx.textAlign = 'left';
  y += pad;
  ctx.font = font(ms, 'Tinos', 700);
  ctx.fillStyle = '#111111';
  ctx.letterSpacing = `${(ms * 0.18).toFixed(2)}px`;
  ctx.fillText(d.masthead || 'THE DAILY BRIEF', x0 + pad, y + ms * 0.8);
  ctx.letterSpacing = '0px';
  ctx.fillRect(x0 + pad, y + ms * 1.15, inner, Math.max(1, W / 1080));
  y += ms * 1.6;
  if (img) {
    const iw = (img as unknown as { width: number }).width || 1;
    const ih = (img as unknown as { height: number }).height || 1;
    const s = Math.max(inner / iw, imgH / ih);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0 + pad, y, inner, imgH);
    ctx.clip();
    ctx.drawImage(img, x0 + pad + (inner - iw * s) / 2, y + (imgH - ih * s) / 2, iw * s, ih * s);
    ctx.restore();
    y += imgH + pad * 0.6;
  }
  ctx.font = font(ts, 'Tinos', 700);
  ctx.fillStyle = '#111111';
  for (const line of title) {
    y += ts * 1.12;
    ctx.fillText(line, x0 + pad, y - ts * 0.2);
  }
  ctx.font = font(ss, 'Tinos', 400, true);
  ctx.fillStyle = '#444444';
  for (const line of sub) {
    y += ss * 1.3;
    ctx.fillText(line, x0 + pad, y - ss * 0.25);
  }
  y += pad * 0.4;
  // Body with a highlighted sentence (marker behind its words).
  ctx.font = font(bs, 'Tinos', 400);
  const hl = (d.highlight || '').trim();
  const hlWords = new Set(hl ? hl.split(/\s+/) : []);
  let inHl = 0;
  const words = (d.body || '').split(/\s+/).filter(Boolean);
  const hlStart = hl ? words.findIndex((_, i) => words.slice(i, i + hlWords.size).join(' ') === hl) : -1;
  let wi = 0;
  for (const line of body) {
    y += bs * 1.45;
    let x = x0 + pad;
    for (const w of line.split(' ')) {
      const ww = ctx.measureText(w).width;
      const sp = ctx.measureText(' ').width;
      inHl = hlStart >= 0 && wi >= hlStart && wi < hlStart + hlWords.size ? 1 : 0;
      if (inHl) {
        ctx.fillStyle = '#ffe066';
        ctx.fillRect(x - sp * 0.3, y - bs * 1.05, ww + sp * 0.9, bs * 1.3);
      }
      ctx.fillStyle = '#222222';
      ctx.fillText(w, x, y - bs * 0.2);
      x += ww + sp;
      wi++;
    }
  }
}

/** Cover-fit an image into a rounded square / circle centred on (0, cy). */
function picture(ctx: Ctx, img: CanvasImageSource, cy: number, size: number, round: number) {
  const iw = (img as unknown as { width: number }).width || 1;
  const ih = (img as unknown as { height: number }).height || 1;
  const s = Math.max(size / iw, size / ih);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(-size / 2, cy - size / 2, size, size, round);
  ctx.clip();
  ctx.drawImage(img, (-iw * s) / 2, cy - (ih * s) / 2, iw * s, ih * s);
  ctx.restore();
}

function glowText(ctx: Ctx, text: string, y: number, size: number, color: string) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.75)';
  ctx.shadowBlur = size * 0.25;
  ctx.shadowOffsetY = size * 0.05;
  ctx.lineWidth = size * 0.07;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(0,0,0,0.8)';
  ctx.strokeText(text, 0, y);
  ctx.fillStyle = color;
  ctx.fillText(text, 0, y);
  ctx.restore();
}

function nameTag(ctx: Ctx, d: Record<string, string>, lt: number, W: number, env: TemplateEnv) {
  const label = [d.name, d.flag].filter(Boolean).join('  ');
  const size = fitSize(ctx, label, W * 0.085, 'Montserrat', 900, false, W * 0.86);
  const face = W * 0.2;
  const img = d.image ? env.image(d.image) : null;
  if (img) popLine(ctx, lt, 0, -size - face / 2, () => picture(ctx, img, 0, face, face / 2));
  popLine(ctx, lt, 0.1, 0, () => {
    ctx.font = font(size, 'Montserrat', 900);
    glowText(ctx, label, 0, size, '#ffffff');
  });
  popLine(ctx, lt, 0.28, size * 0.55 + Math.sin(lt * 7) * size * 0.08, () => {
    ctx.fillStyle = d.accent || '#ffd60a';
    ctx.beginPath();
    ctx.moveTo(-size * 0.35, -size * 0.2);
    ctx.lineTo(size * 0.35, -size * 0.2);
    ctx.lineTo(0, size * 0.25);
    ctx.fill();
  });
}

function callCard(ctx: Ctx, d: Record<string, string>, lt: number, W: number) {
  const size = fitSize(ctx, d.name, W * 0.08, 'Anton', 400, false, W * 0.84);
  popLine(ctx, lt, 0, -W * 0.09, () => {
    ctx.font = font(size, 'Anton', 400);
    glowText(ctx, d.name, 0, size, '#ffffff');
  });
  popLine(ctx, lt, 0.12, -W * 0.035, () => {
    ctx.font = font(W * 0.034, 'Inter', 600);
    glowText(ctx, `${d.status}${'.'.repeat(1 + (Math.floor(lt * 3) % 3))}`, 0, W * 0.034, '#ffffff');
  });
  popLine(ctx, lt, 0.22, W * 0.065, () => {
    const w = W * 0.6;
    const h = W * 0.13;
    ctx.fillStyle = 'rgba(225,215,215,0.9)';
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, h / 2);
    ctx.fill();
    // The button nudges to the right, as if inviting a swipe.
    const x = -w / 2 + h / 2 + Math.max(0, Math.sin(lt * 4)) * h * 0.35;
    ctx.fillStyle = '#2fc42f';
    ctx.beginPath();
    ctx.arc(x, 0, h * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(x, 0);
    ctx.strokeStyle = '#ffffff';
    ctx.lineCap = 'round';
    ctx.lineWidth = h * 0.1;
    ctx.beginPath();
    ctx.arc(h * 0.1, -h * 0.1, h * 0.22, Math.PI * 0.55, Math.PI * 0.95);
    ctx.stroke();
    ctx.restore();
    ctx.font = font(h * 0.3, 'Inter', 500);
    ctx.fillStyle = '#4a4448';
    ctx.fillText(d.slide, h * 0.35, h * 0.1);
  });
}

function appBadge(ctx: Ctx, d: Record<string, string>, lt: number, W: number, env: TemplateEnv) {
  const s1 = fitSize(ctx, d.title, W * 0.085, 'Montserrat', 900, false, W * 0.72);
  const s2 = fitSize(ctx, d.subtitle, W * 0.095, 'Playfair Display', 700, true, W * 0.8);
  popLine(ctx, lt, 0, 0, () => {
    ctx.font = font(s1, 'Montserrat', 900);
    glowText(ctx, d.title, 0, s1, d.accent || '#ffe11f');
  });
  const img = d.image ? env.image(d.image) : null;
  if (img) {
    ctx.font = font(s1, 'Montserrat', 900);
    const x = ctx.measureText(d.title).width / 2 + s1 * 0.2;
    popLine(ctx, lt, 0.2, -s1 * 0.8, () => {
      ctx.translate(x, 0);
      picture(ctx, img, 0, s1 * 1.1, s1 * 0.22);
    });
  }
  popLine(ctx, lt, 0.14, s2 * 0.95, () => {
    ctx.font = font(s2, 'Playfair Display', 700, true);
    glowText(ctx, d.subtitle, 0, s2, '#ffffff');
  });
}
