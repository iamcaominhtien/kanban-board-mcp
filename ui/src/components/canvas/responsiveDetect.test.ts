// @vitest-environment jsdom
import { describe, expect, test } from 'vitest';
import { isDocumentResponsive } from './responsiveDetect';

function docFrom(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

describe('isDocumentResponsive', () => {
  test('returns false for fixed-width artboards without viewport meta', () => {
    const doc = docFrom(`<!doctype html><html><head></head><body>
      <x-dc><div style="width: 1480px; height: 4000px;">Spec</div></x-dc>
    </body></html>`);
    expect(isDocumentResponsive(doc)).toBe(false);
  });

  test('returns false when viewport exists but root locks a wide pixel width without media queries', () => {
    const doc = docFrom(`<!doctype html><html><head>
      <meta name="viewport" content="width=device-width, initial-scale=1">
    </head><body>
      <div style="width: 1240px;">Fixed board</div>
    </body></html>`);
    expect(isDocumentResponsive(doc)).toBe(false);
  });

  test('returns true for pages with viewport meta and width media queries', () => {
    const doc = docFrom(`<!doctype html><html><head>
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <style>@media (max-width: 820px) { .grid { display: block; } }</style>
    </head><body><main style="max-width: 1200px;">App</main></body></html>`);
    expect(isDocumentResponsive(doc)).toBe(true);
  });

  test('returns true for fluid pages with viewport meta and no fixed wide root', () => {
    const doc = docFrom(`<!doctype html><html><head>
      <meta name="viewport" content="width=device-width, initial-scale=1">
    </head><body><main style="width: 100%; max-width: 960px;">Fluid</main></body></html>`);
    expect(isDocumentResponsive(doc)).toBe(true);
  });
});
