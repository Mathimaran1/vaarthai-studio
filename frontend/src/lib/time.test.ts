import { describe, expect, it } from 'vitest';
import { formatClock, formatShort, parseTimestamp, timeAgo } from './time';

describe('time', () => {
  it('formats', () => {
    expect(formatShort(75.5)).toBe('01:15');
    expect(formatShort(3725)).toBe('1:02:05');
    expect(formatClock(6.23)).toBe('00:00:06.23');
  });
  it('parses timestamps', () => {
    expect(parseTimestamp('00:00:01,500')).toBe(1.5);
    expect(parseTimestamp('1:05')).toBe(65);
    expect(parseTimestamp('[00:04]')).toBe(4);
    expect(parseTimestamp('abc')).toBeNaN();
  });
  it('relative time', () => {
    const now = Date.parse('2026-01-10T12:00:00Z');
    expect(timeAgo('2026-01-10T11:50:00Z', now)).toBe('10 min ago');
    expect(timeAgo('2026-01-09T10:00:00Z', now)).toBe('yesterday');
  });
});
