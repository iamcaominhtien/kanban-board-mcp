// Takes out of a text what says who the person is: the result file is sent to someone.

const os = require('node:os');

/** What names this person and this computer. `folders` are folders of the app that may lie in the home folder. */
function personOf(folders = []) {
  return { home: os.homedir(), user: os.userInfo().username, host: os.hostname(), folders };
}

function wordOf(name) {
  const escaped = name.replaceAll(/[$()*+.?[\\\]^{|}]/g, String.raw`\$&`);
  return new RegExp(String.raw`(?<![\p{L}\p{N}])${escaped}(?![\p{L}\p{N}])`, 'giu');
}

/** Returns the text without folders, account name, computer name and mail addresses. */
function clean(text, person) {
  let out = String(text);
  for (const folder of [...person.folders, person.home]) {
    if (folder && folder !== '/') out = out.replaceAll(folder, '<folder>');
  }
  out = out
    .replaceAll(/file:\/\/[^\s'")]+/g, '<file>')
    .replaceAll(/(?<![\w<>])(?:\/[\w.@+~-]+){2,}/g, '<path>')
    .replaceAll(/[\w.+-]{1,64}@[\w-]{1,64}(?:\.[\w-]{1,64}){1,4}/g, '<mail>');
  for (const name of [person.user, person.host]) {
    if (name) out = out.replaceAll(wordOf(name), '<name>');
  }
  return out;
}

module.exports = { clean, personOf };
