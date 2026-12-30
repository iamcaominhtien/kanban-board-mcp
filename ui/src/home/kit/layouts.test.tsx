// @vitest-environment jsdom
/** Every state of the layouts, the menu and the settings opens on the kit page with the words the design gives it. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { createElement, StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LayoutScene } from './LayoutScene';
import { LAYOUT_STATES } from './layoutStates';

interface Drawn {
  id: string;
  words: string;
}

/** States of pieces that are not built yet: the lock screen (B11), other displays (B10). */
const LATER = ['choosing_lock', 'choosing_displays'].map((n) => `layouts.settings.${n}`);

// the UI's own CI job checks out ui/ alone: there the design folder is absent and only the check against it cannot run
const found = import.meta.glob<Drawn[] | { states: Drawn[] }>('../../../../design/detail/states.json', {
  eager: true,
  import: 'default',
});
const design = Object.values(found)[0] ?? [];
const listed = Array.isArray(design) ? design : design.states;
const drawn = listed.filter((s) => s.id.startsWith('layouts.'));

beforeEach(() => {
  window.innerWidth = 1600;
  window.innerHeight = 1000;
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const opened = (id: string) =>
  // in StrictMode, as the app runs it in development
  render(
    createElement(
      StrictMode,
      null,
      createElement(QueryClientProvider, { client: new QueryClient() }, createElement(LayoutScene, { id })),
    ),
  );

/**
 * Words the design has that this piece does not show: the rows of later pieces, those only the desktop app has, and
 * a project of the design's own list.
 */
const NOT_HERE = new Set([
  'Other displays',
  'Computer',
  'Home on the desktop',
  'No file is moved or renamed.',
  'Lock screen',
  'All runs',
  // a sample name of the design's list: the paintings offered are the ticket's seven
  'Wheat Field with Cypresses',
]);

/** What the page says, with the words of its fields and the names its widgets go by. */
function said(): string {
  const fields = [...document.querySelectorAll('input')].map((i) => `${i.value} ${i.placeholder}`);
  const names = [...document.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label'));
  return [document.body.textContent, ...fields, ...names].join(' ');
}

describe('the states of the design', () => {
  it.runIf(drawn.length)('are all on the kit page, but those of later pieces', () => {
    expect(Object.keys(LAYOUT_STATES).sort()).toEqual(
      drawn
        .map((s) => s.id)
        .filter((id) => !LATER.includes(id))
        .sort(),
    );
  });

  it.each(Object.keys(LAYOUT_STATES))('%s shows its words', async (id) => {
    opened(id);
    const words =
      drawn
        .find((s) => s.id === id)
        ?.words.split(' | ')
        .filter((word) => !NOT_HERE.has(word)) ?? [];
    const selector = SHOWS[id.replace('layouts.', '')];
    await waitFor(() => {
      expect(words.filter((word) => !said().includes(word))).toEqual([]);
      expect(document.querySelector(selector)).toBeTruthy();
    });
  });

  it('says so for a name the design has not', () => {
    opened('layouts.menu.nothing');
    expect(screen.getByText('No state has this name.')).toBeTruthy();
  });
});

/** What tells each state from the others: an element that is there. */
const SHOWS: Record<string, string> = {
  'home.full': '[data-focus="layouts"][aria-expanded="false"]:focus',
  'home.board': '[data-focus="layouts"]:focus',
  'home.shelf': '[data-focus="layouts"]:focus',
  'home.turn': '[data-focus="layouts"]:focus',
  'home.side': '[data-focus="layouts"]:focus',
  'home.picture': '[data-focus="layouts"]:focus',
  'home.asked': '.panel.preview .bt:focus',
  'home.kept': '[data-focus="layouts"]:focus',
  'menu.loading': '.panel-layouts .gal-loading',
  'menu.failed': '.panel-layouts .line-bad button:focus',
  'menu.open': '.panel-layouts .suggest',
  'menu.quiet': '.panel-layouts .suggest',
  'menu.runs': '.panel-layouts .suggest',
  'menu.evening': '.panel-layouts .suggest',
  'menu.no_suggestion': '.panel-layouts > .tiles:first-child',
  'menu.hover': '.tile.is-hover',
  'menu.pressed': '.tile.is-pressed',
  'menu.focus': '.tile:focus',
  'menu.typed': '#home-wish[value="I want to see tokens and reviews"]',
  'menu.asking': '.panel-layouts [aria-disabled="true"]',
  'menu.not_possible': '.panel-layouts .line',
  'menu.ai_failed': '.panel-layouts .line-bad',
  'menu.ai_off': '#home-wish:disabled',
  'menu.no_account': '#home-wish:disabled',
  'menu.reset_ask': '.panel-ask',
  'menu.reset_done': '.panel-layouts .line',
  'menu.long': '.panel-layouts .suggest',
  'settings.loading': '.panel-settings .gal-loading',
  'settings.failed': '.panel-settings .line-bad button:focus',
  'settings.open': '.panel-settings .settings-body',
  'settings.choosing': '[role="listbox"]',
  'settings.choosing_background': '[role="listbox"]',
  'settings.choosing_start': '[role="listbox"]',
  'settings.choosing_days': '[role="listbox"]',
  'settings.choosing_layout': '[role="listbox"]',
  'settings.saved': '[aria-label="Movement: Calm"]',
  'settings.switched': '[aria-label="Backlog column"][aria-checked="false"]',
  'settings.suggest_off': '[aria-label="Suggest a layout"][aria-checked="false"]',
  'settings.ai_off': '[aria-label="Ask AI for a layout"][aria-checked="false"]',
  'settings.not_saved': '[aria-label="Movement: Full"]',
  'settings.other_window': '[aria-label="Movement: Still"]',
  'settings.web': '.panel-settings .settings-body',
  'settings.focus': '[aria-label^="Movement:"]:focus',
};
