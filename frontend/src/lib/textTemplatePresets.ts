// Text template presets shown in the Text tab: one of the shared template
// kinds + short sample data. Thumbnails are rendered once with the shared
// renderer, fitted (contain) into a square tile and cached as an image URL.

import type { TemplateId } from '../../../shared/layers.ts';
import { drawTemplate, templateDef } from '../../../shared/textTemplates.ts';
import { newTextLayer } from './layerOps';
import { loadPremiumFonts } from './premium';
import { alphaBBox, drawContain } from './thumbFit';

export type TemplateGroup = 'Titles' | 'Lower thirds' | 'Quotes' | 'Numbers' | 'Labels';
export const TEMPLATE_GROUPS: TemplateGroup[] = ['Titles', 'Lower thirds', 'Quotes', 'Numbers', 'Labels'];

export interface TextTemplatePreset {
  key: string;
  group: TemplateGroup;
  label: string;
  template: TemplateId;
  /** Data used when adding (and for the thumbnail). Brand data fills lower thirds when not given. */
  data: Record<string, string>;
}

export const TEXT_TEMPLATE_PRESETS: TextTemplatePreset[] = [
  { key: 'hook', group: 'Titles', label: 'Hook stack', template: 'hook', data: { l1: 'Nobody tells you', l2: 'Your text', l3: 'watch till the end' } },
  { key: 'title-sub', group: 'Titles', label: 'Title + subtitle', template: 'hook', data: { l1: '', l2: 'Your text', l3: 'Add a short subtitle' } },
  { key: 'keyword-yellow', group: 'Titles', label: 'Highlight title', template: 'keyword', data: { word: 'Your text', box: '#ffd60a', text: '#111111' } },

  { key: 'badge', group: 'Lower thirds', label: 'Handle badge', template: 'lowerthird', data: {} },
  { key: 'name-role', group: 'Lower thirds', label: 'Name & role', template: 'lowerthird', data: { handle: 'Your name', subtitle: 'Your role · City', logo: '' } },
  { key: 'endcard', group: 'Lower thirds', label: 'Follow end card', template: 'endcard', data: {} },

  { key: 'name-tag', group: 'Lower thirds', label: 'Name tag', template: 'nametag', data: {} },
  { key: 'call-card', group: 'Lower thirds', label: 'Incoming call', template: 'callcard', data: {} },
  { key: 'logo-title', group: 'Titles', label: 'Logo title', template: 'appbadge', data: {} },

  { key: 'quote', group: 'Quotes', label: 'Quote stack', template: 'hook', data: { l1: 'They told me', l2: '“Your text”', l3: '— Your name' } },
  { key: 'quote-card', group: 'Quotes', label: 'Quote card', template: 'headline', data: {
    masthead: 'QUOTE', title: '“Your text”', subtitle: '— Your name', body: '', highlight: '', image: '',
  } },
  { key: 'news-card', group: 'Quotes', label: 'News card', template: 'headline', data: {
    masthead: 'THE DAILY BRIEF', title: 'Your text', subtitle: 'A short subtitle', body: 'Write one or two lines here. This line gets a highlight.', highlight: 'This line gets a highlight.', image: '',
  } },

  { key: 'percent', group: 'Numbers', label: 'Big percent', template: 'bignum', data: { number: '73%', label: 'Your text' } },
  { key: 'count', group: 'Numbers', label: 'Big count', template: 'bignum', data: { number: '10K', label: 'Your text' } },
  { key: 'multiplier', group: 'Numbers', label: 'Multiplier', template: 'bignum', data: { number: '3X', label: 'Your text' } },

  { key: 'label-red', group: 'Labels', label: 'Red label', template: 'keyword', data: { word: 'Your text', box: '#e3191b', text: '#ffffff' } },
  { key: 'label-mint', group: 'Labels', label: 'Mint label', template: 'keyword', data: { word: 'Your text', box: '#3ee0b5', text: '#0e0e11' } },
  { key: 'label-dark', group: 'Labels', label: 'Dark label', template: 'keyword', data: { word: 'Your text', box: '#111114', text: '#ffffff' } },
  // A solid bar to hide a word (the text is the same colour as the bar; type more or fewer blocks to change its width).
  { key: 'censor-black', group: 'Labels', label: 'Censor bar', template: 'keyword', data: { word: '██████████', box: '#000000', text: '#000000' } },
  { key: 'censor-white', group: 'Labels', label: 'Censor bar (white)', template: 'keyword', data: { word: '██████████', box: '#ffffff', text: '#ffffff' } },
];

export const presetByKey = (key: string) => TEXT_TEMPLATE_PRESETS.find((p) => p.key === key);

const TILE = 240; // thumbnail size in px (square)
const PAD = 22;
const cache = new Map<string, Promise<string>>();

/** Render a preset once with the shared renderer and return a cached PNG data URL. */
export function templateThumb(p: TextTemplatePreset, brand: Record<string, string>): Promise<string> {
  const ck = `${p.key}|${JSON.stringify(brand)}`;
  let hit = cache.get(ck);
  if (!hit) {
    hit = loadPremiumFonts().catch(() => undefined).then(() => {
      const def = templateDef(p.template);
      const W = 540;
      const H = 960;
      const src = document.createElement('canvas');
      src.width = W;
      src.height = H;
      const sctx = src.getContext('2d', { willReadFrequently: true })!;
      // End cards fill the frame; draw them without the backdrop so the tile shows the content.
      const data = { ...brand, ...p.data, ...(p.template === 'endcard' ? { bg: 'rgba(0,0,0,0)' } : {}) };
      const l = newTextLayer(p.template, 0, data);
      sctx.save();
      sctx.translate(W / 2, H / 2);
      drawTemplate(sctx as never, l, def.duration * 0.6, def.duration, W, H, { image: () => null });
      sctx.restore();
      const box = alphaBBox(src);
      const out = document.createElement('canvas');
      out.width = TILE;
      out.height = TILE;
      if (box) drawContain(out.getContext('2d')!, src, box, TILE, TILE, PAD, 1);
      return out.toDataURL('image/png');
    });
    cache.set(ck, hit);
  }
  return hit;
}
