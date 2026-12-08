import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { GoogleKeyList, googleKeyBadge } from './Settings';
import type { GoogleKeyInfo } from '../lib/api';

describe('Settings: Google AI keys list', () => {
  it('shows labels, last-4 hints and statuses in order (the API never sends full keys)', () => {
    const until = new Date(2026, 0, 1, 14, 5).getTime() / 1000;
    const keys: GoogleKeyInfo[] = [
      { id: 'a', label: 'Main', hint: '…wxyz', status: 'limited', until },
      { id: 'b', label: 'Backup', hint: '…1234', status: 'ready' },
      { id: 'c', label: 'Old', hint: '…9999', status: 'invalid' },
    ];
    const html = renderToStaticMarkup(createElement(GoogleKeyList, { keys, onMove: () => undefined, onRemove: () => undefined }));
    expect(html.indexOf('Main')).toBeLessThan(html.indexOf('Backup'));
    expect(html).toContain('…wxyz');
    expect(html).toContain('At limit until 14:05');
    expect(html).toContain('Ready');
    expect(html).toContain('Invalid');
    expect(html).not.toMatch(/AIza/);
    expect(googleKeyBadge({ id: 'x', label: 'x', hint: '…x', status: 'limited' })).toBe('At limit');
  });

  it('shows Space-secret keys as read-only (no Remove or move buttons)', () => {
    const keys: GoogleKeyInfo[] = [{ id: 'env-1', label: 'Space secret 1', hint: '…abcd', status: 'ready', readonly: true }];
    const html = renderToStaticMarkup(createElement(GoogleKeyList, { keys, onMove: () => undefined, onRemove: () => undefined }));
    expect(html).toContain('From Space secret …abcd');
    expect(html).not.toContain('Remove');
    expect(html).not.toContain('Move');
  });
});
