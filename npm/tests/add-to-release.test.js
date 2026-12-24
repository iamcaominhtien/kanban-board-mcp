'use strict';
// The script that adds one platform's files to the GitHub release (release.yml), on a stand-in `gh`.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const SCRIPT = path.resolve(__dirname, '..', '..', '.github', 'scripts', 'add-to-release.sh');

// A release is the file `release`, which holds its commit. `lose` is another build that makes it a moment earlier.
const GH = `#!/usr/bin/env bash
echo "$*" >> "$STATE/calls"
case "$1 $2" in
  "release view") [ -f "$STATE/release" ] ;;
  "release create")
    cat > "$STATE/notes"
    if [ -f "$STATE/lose" ]; then mv "$STATE/lose" "$STATE/release"; echo "already_exists" >&2; exit 1; fi
    if [ -f "$STATE/refuse" ]; then echo "HTTP 500" >&2; exit 1; fi
    echo "$GITHUB_SHA" > "$STATE/release" ;;
  "release upload") : ;;
  api\\ *) cat "$STATE/release" ;;
esac
`;

function add(files, before = {}) {
  const state = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-release-'));
  fs.writeFileSync(path.join(state, 'gh'), GH, { mode: 0o755 });
  for (const [name, text] of Object.entries(before)) fs.writeFileSync(path.join(state, name), `${text}\n`);
  const env = {
    ...process.env,
    PATH: `${state}${path.delimiter}${process.env.PATH}`,
    STATE: state,
    TAG: 'v9.8.7',
    NOTES: 'It costs $5 `now`',
    GITHUB_SHA: 'mine',
    GITHUB_REPOSITORY: 'a/b',
  };
  const done = spawnSync('bash', [SCRIPT, ...files], { env, encoding: 'utf8' });
  const read = (name) => (fs.existsSync(path.join(state, name)) ? fs.readFileSync(path.join(state, name), 'utf8') : '');
  const calls = read('calls').split('\n');
  const notes = read('notes');
  fs.rmSync(state, { recursive: true, force: true });
  return { code: done.status, calls, notes, uploaded: calls.find((c) => c.startsWith('release upload')) };
}

const skip = process.platform === 'win32' && 'runs the script with a stand-in program';

test('the first build makes the release, with its notes as they are', { skip }, () => {
  const r = add(['a b.dmg']);
  assert.strictEqual(r.code, 0);
  assert.ok(r.calls.some((c) => c.startsWith('release create v9.8.7 --target mine')));
  assert.strictEqual(r.notes, 'It costs $5 `now`');
  assert.strictEqual(r.uploaded, 'release upload v9.8.7 a b.dmg --clobber');
});

test('a later build only adds its files', { skip }, () => {
  const r = add(['x.exe'], { release: 'mine' });
  assert.strictEqual(r.code, 0);
  assert.ok(!r.calls.some((c) => c.startsWith('release create')));
  assert.ok(r.uploaded);
});

test('two builds at the same moment: the one that comes second still adds its files', { skip }, () => {
  const r = add(['x.exe'], { lose: 'mine' });
  assert.strictEqual(r.code, 0);
  assert.ok(r.uploaded);
});

test('nothing is added to a release of another commit', { skip }, () => {
  const r = add(['x.exe'], { release: 'other' });
  assert.notStrictEqual(r.code, 0);
  assert.strictEqual(r.uploaded, undefined);
});

test('a release that cannot be made, or no files, is an error', { skip }, () => {
  assert.notStrictEqual(add(['x.exe'], { refuse: '1' }).code, 0);
  const none = add([]);
  assert.notStrictEqual(none.code, 0);
  assert.ok(!none.calls.some((c) => c.startsWith('release create')));
});
