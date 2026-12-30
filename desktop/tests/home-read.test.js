const test = require('node:test');
const assert = require('node:assert');
const { createHomeReader, queryOf } = require('../home-read');

function world(status = 200) {
  const asked = [];
  const clock = { at: 1000 };
  const server = { status };
  const reader = createHomeReader({
    port: () => 4100,
    secret: () => 'secret',
    now: () => clock.at,
    fetch: async (url, options) => {
      asked.push([url, options.headers]);
      if (server.status === 0) throw new Error('refused');
      return new Response(server.status === 200 ? '{"columns":[]}' : null, {
        status: server.status,
        headers: { etag: '"home-1"' },
      });
    },
  });
  return { reader, asked, clock, server };
}

const question = { params: { project: 'p-1', days: 7 }, maxAge: 4500, since: 1000 };

test('pages that ask the same at once share one request, and each is told what it has not', async () => {
  const { reader, asked } = world();
  const [first, second, third] = await Promise.all([
    reader.read(question),
    reader.read(question),
    reader.read({ ...question, etag: '"home-1"' }),
  ]);
  assert.strictEqual(asked.length, 1);
  assert.deepStrictEqual(asked[0], ['http://127.0.0.1:4100/api/home?project=p-1&days=7', { 'X-Kanban-Secret': 'secret' }]);
  assert.deepStrictEqual(first, { status: 200, etag: '"home-1"', body: '{"columns":[]}' });
  assert.deepStrictEqual(second, first);
  assert.deepStrictEqual(third, { status: 304, etag: '"home-1"', body: null });
});

test('an answer older than the change a page heard of, or than the page allows, is asked again', async () => {
  const { reader, asked, clock } = world();
  await reader.read(question);
  clock.at = 3000;
  await reader.read(question);
  assert.strictEqual(asked.length, 1);
  await reader.read({ ...question, since: 2000 });
  assert.strictEqual(asked.length, 2);
  clock.at = 9000;
  await reader.read(question);
  assert.strictEqual(asked.length, 3);
  clock.at = 60_000;
  await reader.read({ ...question, maxAge: 120_000 });
  assert.strictEqual(asked.length, 3);
  await reader.read({ ...question, params: { project: 'p-2' }, actor: 'An' });
  assert.deepStrictEqual(asked.at(-1)[1], { 'X-Kanban-Secret': 'secret', 'X-Actor': 'An' });
});

test('what failed is not kept: the next page asks', async () => {
  const { reader, asked, server } = world(0);
  assert.deepStrictEqual(await reader.read(question), { status: 0, etag: '', body: null });
  server.status = 503;
  assert.strictEqual((await reader.read(question)).status, 503);
  server.status = 200;
  assert.strictEqual((await reader.read(question)).status, 200);
  assert.strictEqual(asked.length, 3);
});

test('only what the board knows is asked', () => {
  assert.strictEqual(queryOf({ project: 'a b', days: 'all', since: undefined, other: 'x' }), 'project=a+b&days=all');
  assert.strictEqual(queryOf(undefined), '');
});
