import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CaptionListToolbar } from './CaptionsPanel';

describe('Caption list toolbar', () => {
  it('renders Add caption, Split into lines and the Timing menu in a wrapping row', () => {
    const noop = () => {};
    const html = renderToStaticMarkup(createElement(CaptionListToolbar, {
      shown: 2, total: 2, canMatch: true, hasGoogle: true, matching: false, googling: false, onSplit: noop, onMatch: noop, onGoogle: noop,
    }));
    expect(html).toContain('>Split into lines</button>');
    expect(html).toContain('>+ Add caption</button>');
    // Match to audio and Time with Google live in the "Timing" menu.
    expect(html).toMatch(/aria-haspopup="menu"[^>]*title="Timing"/);
    const row = html.match(/<div class="([^"]*)" role="toolbar"/)![1];
    expect(row.split(' ')).toEqual(expect.arrayContaining(['flex', 'flex-wrap']));
    expect(row).toMatch(/gap-/);
  });
});
