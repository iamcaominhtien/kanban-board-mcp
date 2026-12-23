// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { encodeActor } from './actorHeader';
import { client } from './client';

/** The header the JSON client puts on a request. */
async function sentActor(): Promise<unknown> {
  const response = await client.get('/probe', {
    adapter: async (config) => ({ data: null, status: 200, statusText: 'OK', headers: {}, config }),
  });
  return response.config.headers.get('X-Actor');
}

describe('X-Actor', () => {
  afterEach(() => localStorage.clear());

  it.each(['Nguyễn Văn Ánh', '王小明', 'José', 'An 🚀', 'two\nlines'])(
    'sends %j as a header a browser accepts',
    async (name) => {
      localStorage.setItem('kanbanActor', name);
      const value = (await sentActor()) as string;
      expect(() => new Headers({ 'X-Actor': value })).not.toThrow();
      expect(value.startsWith("UTF-8''")).toBe(true);
      expect(decodeURIComponent(value.slice("UTF-8''".length))).toBe(name);
    },
  );

  it.each(['Bao', 'An Nguyen', '100% Bob', "O'Neil (QA)"])('sends the plain name %j as it is', async (name) => {
    localStorage.setItem('kanbanActor', name);
    expect(await sentActor()).toBe(name);
  });

  it('encodes a name that looks encoded, so the server gives it back unchanged', () => {
    expect(encodeActor("UTF-8''x%41")).toBe("UTF-8''UTF-8''x%2541");
  });

  it('does not throw on half of a surrogate pair', () => {
    expect(encodeActor('A\ud800')).toBe("UTF-8''A%EF%BF%BD");
  });

  it('sends no header when nobody is chosen', async () => {
    expect(await sentActor()).toBeUndefined();
  });
});
