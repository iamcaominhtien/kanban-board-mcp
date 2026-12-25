import { afterEach, expect, it, vi } from 'vitest';
import { openHere } from './windows';

afterEach(() => vi.unstubAllGlobals());

it('knows that another window has the canvas open, until that one closes it', async () => {
  const held: { name: string }[] = [];
  const request = async (name: string, _mode: unknown, f: () => Promise<void>) => {
    const mine = { name };
    held.push(mine);
    await f();
    held.splice(held.indexOf(mine), 1);
  };
  vi.stubGlobal('navigator', { locks: { query: async () => ({ held: [...held] }), request } });
  const settled = () => new Promise((r) => setTimeout(r));
  const one = openHere('cv_1');
  expect(await one.elsewhere).toBe(false);
  await settled();
  expect(await openHere('cv_2').elsewhere).toBe(false);
  const two = openHere('cv_1');
  expect(await two.elsewhere).toBe(true);
  await settled();
  one.leave();
  two.leave();
  await settled();
  expect(await openHere('cv_1').elsewhere).toBe(false);
});

it('says no where the browser cannot tell', async () => {
  vi.stubGlobal('navigator', {});
  expect(await openHere('cv_1').elsewhere).toBe(false);
});
