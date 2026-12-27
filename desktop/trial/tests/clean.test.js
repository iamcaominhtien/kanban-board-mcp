const assert = require('node:assert/strict');
const test = require('node:test');
const { clean } = require('../lib/clean');

const person = { home: '/Users/tien.cao', user: 'tien.cao', host: 'Tiens-Mac.local', folders: ['/Volumes/X/trial data'] };

test('folders, account, computer and mail address go away', () => {
  const text = "cannot open '/Users/tien.cao/Library/a b.node' in /Volumes/X/trial data/app of tien.cao on tiens-mac.local, ask me@mail.example.com";
  const out = clean(text, person);
  for (const secret of ['tien.cao', 'Tiens-Mac', 'tiens-mac', '/Users', 'trial data', 'me@mail']) assert.ok(!out.includes(secret), `${secret} in ${out}`);
});

test('a path of someone else and a file address go away too', () => {
  assert.equal(clean('at /home/other/x.js:1 and file:///opt/app/main.js', person), 'at <path>:1 and <file>');
});

test('what is no name stays', () => {
  const text = 'SLSSpaceCreate answered with error 1001 (CPU 2/3, a/b)';
  assert.equal(clean(text, person), text);
});

test('an account name is only replaced as a whole word, also a Vietnamese one', () => {
  const short = { home: '/home/an', user: 'an', host: 'mây', folders: [] };
  assert.equal(clean('an app cannot open, said an on mây', short), '<name> app cannot open, said <name> on <name>');
});

test('a home folder of "/" does not eat every slash', () => {
  assert.equal(clean('a/b', { home: '/', user: '', host: '', folders: [''] }), 'a/b');
});
