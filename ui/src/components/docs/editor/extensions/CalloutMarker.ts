import { Extension } from '@tiptap/core';

/**
 * Keeps the word a callout was written with (`IMPORTANT`, `CAUTION`) on an idea's page. Only there: a Docs page is
 * stored as JSON, whose schema has no such attribute.
 */
export const CalloutMarker = Extension.create({
  name: 'calloutMarker',
  addGlobalAttributes() {
    return [
      {
        types: ['callout'],
        attributes: {
          marker: {
            default: null,
            parseHTML: (el: HTMLElement) => el.dataset.marker ?? null,
            renderHTML: (attrs: Record<string, unknown>) => (attrs.marker ? { 'data-marker': attrs.marker } : {}),
          },
        },
      },
    ];
  },
});
