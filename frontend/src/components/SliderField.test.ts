import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import SliderField, { fromShown, shownDigits, toShown } from './SliderField';

describe('SliderField', () => {
  it('renders a range input and a number box with the same value and unit', () => {
    const html = renderToStaticMarkup(createElement(SliderField, { label: 'Opacity', value: 0.35, min: 0, max: 1, step: 0.05, unit: '%', scale: 100, onChange: () => {} }));
    expect(html).toMatch(/type="range"[^>]*value="0.35"|value="0.35"[^>]*type="range"/);
    expect(html).toMatch(/type="text"[^>]*value="35"/);
    expect(html).toContain('aria-label="Opacity value"');
    expect(html).toContain('>%</span>');
  });

  it('maps stored <-> shown values and clamps typed values to min / max', () => {
    expect(shownDigits(0.05, 100)).toBe(0);
    expect(shownDigits(0.05)).toBe(2);
    expect(shownDigits(0.5)).toBe(1);
    expect(toShown(0.29, 100)).toBe(29);
    expect(fromShown(29, 0, 1, 100)).toBe(0.29);
    expect(fromShown(250, 0, 1.5, 100)).toBe(1.5);
    expect(fromShown(-5, 0.15, 1, 100)).toBe(0.15);
    expect(fromShown(400, 16, 300)).toBe(300);
  });
});

describe('every slider has a number box', () => {
  // Timeline zoom and the monitor's seek bar are view controls (the time is shown as a clock), so they stay bare.
  const EXCEPTIONS = ['Timeline.tsx', 'Player.tsx'];
  const sources = import.meta.glob<string>('../**/*.tsx', { query: '?raw', import: 'default', eager: true });

  it('has no bare type="range" outside SliderField without an adjacent NumberField', () => {
    const bare: string[] = [];
    expect(Object.keys(sources).length).toBeGreaterThan(20);
    for (const [path, src] of Object.entries(sources)) {
      const rel = path.replace(/^(\.\.?\/)+/, '');
      if (['SliderField.tsx', ...EXCEPTIONS].some((x) => rel === x || path.endsWith(`/${x}`))) continue;
      const lines = src.split('\n');
      lines.forEach((l, i) => {
        if (/type=["']range["']/.test(l) && !lines.slice(i, i + 5).some((x) => x.includes('<NumberField') || x.includes('<Scrub'))) bare.push(`${rel}:${i + 1}`);
      });
    }
    expect(bare).toEqual([]);
  });
});
