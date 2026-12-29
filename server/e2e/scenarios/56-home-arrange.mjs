import { createTicket, ensureProject } from '../lib/ui.mjs';

// Home (gh-511): the gallery behind "Widgets" and arranging, each journey of the ticket by mouse and by keyboard:
// add a widget, make it bigger, move it, take the step back, and find it there after a reload.

/** From one square of the shelf to the next, in design pixels; the window is at the design size. */
const PITCH = 154;

export default {
  name: 'Home: widgets added, sized, moved and taken back, by mouse and by keyboard',
  viewport: { width: 1600, height: 1000 },
  async run(s) {
    const p = s.page;
    const home = async () => {
      await p.goto(`${s.server.base}/?home=1`);
      await p.getByRole('button', { name: 'Widgets', exact: true }).waitFor();
    };
    const button = (name) => p.getByRole('button', { name, exact: true });
    const gallery = p.getByRole('dialog', { name: 'Widgets' });
    const category = (name) => gallery.getByRole('button', { name: new RegExp(`^${name}`) });
    const line = (words) => p.getByText(words, { exact: true }).waitFor();
    const stored = () =>
      p.evaluate(() => JSON.parse(localStorage.getItem('kb.home.v1') ?? 'null')?.own?.['board-shelf']?.['16:10'] ?? null);
    /** Where a widget is stored: its column, row and size. */
    const at = async (id, expected) => {
      const found = (await stored())?.find((w) => w.id === id);
      const got = found ? `${found.col},${found.row} ${found.size}` : 'off';
      if (got !== expected) throw new Error(`${id} is stored at ${got}, expected ${expected}`);
    };
    /** No widget lies under another, once they have settled. */
    const apart = async () => {
      await p.waitForFunction(() => document.getAnimations().every((a) => 'animationName' in a || a.playState !== 'running'));
      const boxes = await p.locator('.place > .wg').evaluateAll((all) => all.map((w) => w.getBoundingClientRect().toJSON()));
      boxes.forEach((a, i) => {
        const under = boxes.slice(i + 1).find((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom);
        if (under) throw new Error(`a widget lies under another at ${a.left},${a.top}`);
      });
    };
    /** Carries what stands at `from` by whole squares. */
    const carry = async (locator, cols, rows) => {
      const from = await locator.boundingBox();
      const [x, y] = [from.x + 20, from.y + 40];
      await p.mouse.move(x, y);
      await p.mouse.down();
      await p.mouse.move(x + cols * PITCH, y - rows * PITCH, { steps: 8 });
      await p.locator('.drop').waitFor();
      await p.mouse.up();
    };
    const grab = (id) => p.locator(`[data-grab="${id}"]`);
    const focused = () =>
      p.evaluate(() => {
        const el = document.activeElement;
        return el === document.body ? 'nothing' : el.getAttribute('aria-label') ?? el.textContent.trim();
      });
    /** Tab (or Shift+Tab) until the focus is on the control of that name. */
    const tabTo = async (name, back = false) => {
      for (let i = 0; i < 120; i++) {
        if ((await focused()) === name) return;
        await p.keyboard.press(back ? 'Shift+Tab' : 'Tab');
      }
      throw new Error(`Tab never reached "${name}"`);
    };
    const press = async (key) => {
      await p.keyboard.press(key);
      if ((await focused()) === 'nothing') throw new Error(`the focus was lost after ${key}`);
    };

    await s.step('a project with tickets', async () => {
      await ensureProject(s);
      await createTicket(s, { title: 'Draw the gallery' });
    });
    await s.step('"Widgets" opens the gallery, with the focus in the find field', async () => {
      await home();
      await button('Widgets').click();
      await gallery.waitFor();
      await p.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Find a widget');
      await s.shot('gallery');
    });
    await s.step('mouse: a widget is taken off, added again, and made bigger', async () => {
      await category('Needs you').click();
      await button('Take off Review').click();
      await line('Review is off Home. Its data stays on the board.');
      await button('Review, 1 × 1').click();
      await button('Add Review, 1 × 1').click();
      await line('Review is on Home.');
      await at('review', '6,1 1x1');
      await button('Arrange').click();
      await p.getByText('Drag to move. Drop on another to swap.').waitFor();
      await button('Review, 1 × 1. Change to 2 × 1').click();
      await line('Review is now 2 × 1.');
      await at('review', '0,2 2x1');
      await apart();
      await s.shot('bigger');
    });
    await s.step('mouse: it is moved, and both steps are taken back', async () => {
      await carry(grab('review'), 2, 0);
      await line('Review moved.');
      await at('review', '2,2 2x1');
      await button('Undo').click();
      await line('Undone.');
      await at('review', '0,2 2x1');
      await button('Undo').click();
      await at('review', '6,1 1x1');
    });
    await s.step('mouse: reviews and tokens go to the top, and stay after a reload', async () => {
      await carry(grab('review'), 0, 1);
      await at('review', '6,2 1x1');
      await carry(grab('tokens'), -6, 2);
      await line('Tokens this week moved.');
      await at('tokens', '0,2 2x1');
      await apart();
      await button('Done').click();
      await home();
      await at('review', '6,2 1x1');
      await at('tokens', '0,2 2x1');
      await apart();
      await s.shot('third-row');
    });
    await s.step('mouse: a picture dragged down out of the gallery lands, and Home is being arranged', async () => {
      await button('Widgets').click();
      await category('Work going on').click();
      const picture = await button('Drag At work, 2 × 1, to its place').boundingBox();
      const bar = await p.locator('.place[data-key="review"] > .wg').boundingBox();
      // to the third row, three squares left of Review
      await p.mouse.move(picture.x + picture.width / 2, picture.y + picture.height / 2);
      await p.mouse.down();
      await p.mouse.move(bar.x - 3 * PITCH + 147, bar.y + 70, { steps: 10 });
      await p.mouse.up();
      await p.getByText('Drag to move. Drop on another to swap.').waitFor();
      await at('at_work', '3,2 2x1');
      await apart();
      await button('Done').click();
    });
    await s.step('keyboard: the gallery is reached, a widget taken off and added again', async () => {
      await p.evaluate(() => localStorage.removeItem('kb.home.v1'));
      await home();
      await tabTo('Widgets');
      await press('Enter');
      await gallery.waitFor();
      await p.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Find a widget');
      await p.keyboard.type('review');
      await tabTo('Take off Review');
      await press('Enter');
      await line('Review is off Home. Its data stays on the board.');
      // the button stays where it is, now as "Add"
      if ((await focused()) !== 'Add Review, 1 × 1') throw new Error(`the focus is on "${await focused()}"`);
      await press('Enter');
      await line('Review is on Home.');
    });
    await s.step('keyboard: it is made bigger, moved, taken back, taken off and brought back', async () => {
      await tabTo('Arrange', true);
      await press('Enter');
      await p.getByText('Drag to move. Drop on another to swap.').waitFor();
      if (!(await focused()).startsWith('Take off ')) throw new Error(`arranging starts on "${await focused()}"`);
      await tabTo('Take off Review');
      await press('Shift+ArrowRight');
      await line('Review is now 2 × 1.');
      await press('ArrowRight');
      await press('ArrowRight');
      await line('Moved Review to column 3, row 3.');
      await at('review', '2,2 2x1');
      await s.shot('keyboard');
      await press('Control+z');
      await line('Undone.');
      await at('review', '1,2 2x1');
      await press('Meta+z');
      await at('review', '0,2 2x1');
      await press('Delete');
      await line('Review is off Home. Its data stays on the board.');
      await press('Control+z');
      await at('review', '0,2 2x1');
      await apart();
    });
    await s.step('keyboard: Escape is "Done", and the layout is there after a reload', async () => {
      await press('Escape');
      await p.waitForFunction(() => document.activeElement?.textContent?.trim() === 'Widgets');
      await home();
      await at('review', '0,2 2x1');
      await p.locator('.place[data-key="review"] > .wg-2x1').waitFor();
    });
    await s.step('a narrow window: a change there keeps the rest of the wide layout', async () => {
      await p.evaluate(() => localStorage.removeItem('kb.home.v1'));
      await p.setViewportSize({ width: 1000, height: 640 });
      await home();
      await button('Widgets').click();
      // the gallery ends above the shelf, so that a picture can be dragged down to it
      const over = await gallery.boundingBox();
      const tops = await p.locator('.place > .wg').evaluateAll((all) => all.map((w) => w.getBoundingClientRect().top));
      if (over.y + over.height > Math.min(...tops)) throw new Error('the gallery covers the shelf');
      await category('Needs you').click();
      await button('Take off Your turn').click();
      await line('Your turn is off Home. Its data stays on the board.');
      // the widgets this window has no room for stay where the wide window has them
      await at('new_ticket', '9,1 1x1');
      await at('tokens', '6,0 2x1');
      await at('apps', '8,1 1x1');
      await s.shot('narrow');
      await button('Done').click();
      await p.setViewportSize({ width: 1600, height: 1000 });
      await home();
      await p.locator('.place[data-key="apps"] > .wg').waitFor();
      await apart();
    });
    await s.step('a layout that cannot be stored stays said after "Done", until it is stored', async () => {
      await p.evaluate(() => {
        window.realSetItem = Storage.prototype.setItem;
        Storage.prototype.setItem = () => {
          throw new Error('full');
        };
      });
      await button('Widgets').click();
      await category('Needs you').click();
      await button('Take off Review').click();
      await line("Couldn't save Home. Your change is still here.");
      await button('Done').click();
      // beside the project now that the gallery is closed
      const unsaved = p.getByRole('alert').filter({ hasText: "Couldn't save Home." });
      await unsaved.waitFor();
      await p.evaluate(() => {
        Storage.prototype.setItem = window.realSetItem;
      });
      await button('Try again').click();
      await unsaved.waitFor({ state: 'detached' });
      await at('review', 'off');
    });
  },
};
