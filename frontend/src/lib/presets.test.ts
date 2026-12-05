import { describe, expect, it } from 'vitest';
import { BUILTIN_PRESETS, DEPRECATED_PRESETS } from './presets';

describe('simple presets', () => {
  it('deprecated styles still render (old projects) and are marked', () => {
    for (const n of DEPRECATED_PRESETS) expect(BUILTIN_PRESETS[n]).toBeDefined();
    expect([...DEPRECATED_PRESETS].sort()).toEqual(['Chunky', 'Label', 'Punch', 'Rounded', 'Smooth', 'Tall']);
  });
  it('default sizes are at least as big as the premium ones (>= 75 px on a 1080 frame)', () => {
    for (const [n, p] of Object.entries(BUILTIN_PRESETS)) expect(p.size, n).toBeGreaterThanOrEqual(75);
  });
  it('Glow has a real glow, Script a thin dark stroke', () => {
    expect(BUILTIN_PRESETS.Glow.glow).toBeGreaterThanOrEqual(20);
    expect(BUILTIN_PRESETS.Script.stroke).not.toBe('#ffffff');
    expect(BUILTIN_PRESETS.Script.strokeWidth).toBeLessThanOrEqual(4);
    expect(BUILTIN_PRESETS.Script.font).toBe('Kaushan Script');
  });
});
