// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { htmlToMarkdown, markdownToHtml } from './markdownWysiwyg';
import { setKeyPrefix, snapRefTokens } from './docRefTokens';

/** What the ticket page's editor saves for a text it was given: open, then serialize. */
function saved(md: string): string {
  const root = document.createElement('div');
  root.innerHTML = markdownToHtml(md);
  snapRefTokens(root, false);
  return htmlToMarkdown(root);
}

const SK = 'sk_0a1b2c3d';
const DG = 'dg_0a1b2c3d';
const CV = 'cv_0a1b2c3d';

afterEach(() => setKeyPrefix(null));

describe('saving a description keeps drawings', () => {
  it.each([
    `![Run card](sketch:${SK})`,
    `![Cost flow](diagram:${DG})`,
    `![Mockups](canvas:${CV})`,
    `- ![Run card](sketch:${SK})`,
    `- [Run card link](sketch:${SK})`,
    `- ![Cost flow](diagram:${DG})`,
    `- [Cost flow link](diagram:${DG})`,
    `- ![One frame](canvas:${CV}#b_0a1b2c3d)`,
    `- [Design](canvas:${CV})`,
    `See ![Run card](sketch:${SK}) and [Cost flow](diagram:${DG}) before starting.`,
    `> Look at ![Run card](sketch:${SK})`,
    `## With [Cost flow](diagram:${DG})`,
    `| a | b |\n| --- | --- |\n| ![Run card](sketch:${SK}) | [Design](canvas:${CV}) |`,
    `- [ ] check ![Lan's "new" flow](sketch:${SK})`,
    `- [a](canvas:cv_11111111) and [b](canvas:cv_22222222)`,
  ])('%s', (md) => {
    setKeyPrefix('KAN');
    expect(saved(md)).toBe(md);
  });

  it('keeps an apostrophe in the title of a sketch on its own line', () => {
    expect(saved(`![Lan's flow](sketch:${SK})`)).toBe(`![Lan's flow](sketch:${SK})`);
  });
});

describe('saving a description keeps addresses', () => {
  it.each([
    '[pricing](https://example.com/pricing?a=1&b=2)',
    '[K notes](https://example.com/KAN-4/notes.md)',
    '[spec](https://example.com/files/KAN-4-spec_v2_final.pdf)',
    '![shot](https://example.com/KAN-4_a_b.png)',
    '![KAN-4 shot|320](/uploads/a_b_c.png)',
    '[notes](/tickets/KAN-4/workspace/file?path=research%2Fmy_notes.md&download=1)',
    'https://example.com/KAN-4/my_file_name',
    'see https://example.com/a_b_c, then KAN-4.',
    '**see https://example.com/x**',
    'plain /tickets/KAN-4/workspace/file?path=a_b.md here',
    '[wiki](https://en.wikipedia.org/wiki/Foo_(bar))',
    'snake_case_name and MAX_UPLOAD_SIZE',
    '_From idea `IDEA-4`_ and *another* one',
    '`a_b_c **not bold**`',
    '[bad](javascript:alert)',
    '[custom](notes:KAN-4) ![x](data:abc)',
    '[[Cost & limits#Run_card|the limits]]',
  ])('%s', (md) => {
    setKeyPrefix('KAN');
    expect(saved(md)).toBe(md);
  });

  it('never loads or links an unsafe address', () => {
    const html = markdownToHtml('[bad](javascript:alert) ![x](data:abc)');
    expect(html).not.toContain('<a ');
    expect(html).not.toContain('<img');
  });

  it('still formats text and shows ticket keys as pills', () => {
    setKeyPrefix('KAN');
    const html = markdownToHtml('**bold** _it_ *it* ~~gone~~ ==hi== KAN-4 [**go**](https://x.test/y)');
    expect(html).toContain('<strong>bold</strong>');
    expect(html.match(/<em( data-mark="_")?>it<\/em>/g)).toHaveLength(2);
    expect(html).toContain('<del>gone</del>');
    expect(html).toContain('<mark>hi</mark>');
    expect(html).toContain('data-key="KAN-4"');
    expect(html).toContain('<a href="https://x.test/y"><strong>go</strong></a>');
  });

  it('a key typed inside an address stays text while the person edits', () => {
    setKeyPrefix('KAN');
    const root = document.createElement('div');
    root.innerHTML = '<p>https://example.com/KAN-4/a and KAN-5</p>';
    snapRefTokens(root, false);
    expect([...root.querySelectorAll('[data-key]')].map((e) => e.getAttribute('data-key'))).toEqual(['KAN-5']);
  });
});

describe('saving keeps what was written inside names and addresses', () => {
  it.each([
    '![Run `npm test`](/uploads/a.png)',
    '![see [[Page]] x](/uploads/a.png)',
    '[a](x`y`z)',
    '[a](https://x.test/[[P]])',
    'x ![see `x` y](sketch:sk_0a1b2c3d) y',
    '![Run [v2]](sketch:sk_0a1b2c3d)',
    'see [Flow [v2]](diagram:dg_0a1b2c3d) here',
    '![a](https://other.test/uploads/a.png)',
    '![a](/uploads/a.png?x=1)',
    '![a](/uploads/a.png "title")',
    '[Run card link](sketch:sk_0a1b2c3d)',
    '![Cost flow](diagram:dg_0a1b2c3d)',
    '`/api/uploads/a.png`',
  ])('%s', (md) => {
    expect(saved(md)).toBe(md);
  });

  it('never lets an address close its attribute', () => {
    const root = document.createElement('div');
    root.innerHTML = markdownToHtml('[a](![x](/uploads/a onfocus=window.hit=1 tabindex=1 autofocus ))');
    expect(root.querySelector('[onfocus], [autofocus], [tabindex]')).toBeNull();
    expect(saved('[a](![x](/uploads/a onfocus=window.hit=1 tabindex=1 autofocus ))')).toBe(
      '[a](![x](/uploads/a onfocus=window.hit=1 tabindex=1 autofocus ))',
    );
  });

  it('keeps the text after a ::: that is never closed', () => {
    expect(saved('::: center\n\nfirst\n\nsecond')).toBe('::: center\n\nfirst\n\nsecond');
  });

  it('keeps the extra cells of a table row', () => {
    const out = saved('| a | b |\n|---|---|\n| 1 | 2 | 3 |');
    expect(out).toContain('| 1 | 2 | 3 |');
  });
});

describe('a mark written with its backslash (gh-428)', () => {
  const both = (md: string) => {
    const root = document.createElement('div');
    root.innerHTML = markdownToHtml(md);
    return { shown: root.textContent ?? '', saved: htmlToMarkdown(root) };
  };

  it.each([
    ['typed brackets', 'see \\[ext\\] and \\[tk\\]', 'see [ext] and [tk]'],
    ['brackets before an address in round ones', '\\[ext\\](link)', '[ext](link)'],
    ['a star and an underscore', 'a \\*b\\* c\\_d\\_', 'a *b* c_d_'],
    ['a backslash itself', 'C:\\\\temp', 'C:\\temp'],
    ['round brackets', 'area \\(x\\) here', 'area (x) here'],
  ])('shows %s and saves what was written', (_what, md, shown) => {
    expect(both(md)).toEqual({ shown, saved: md });
  });

  it('leaves code and a table cell as they are', () => {
    expect(both('`a\\[0\\]`').saved).toBe('`a\\[0\\]`');
    const table = '| a \\| b | c |\n| --- | --- |\n| 1 | 2 |';
    expect(both(table).saved).toBe(table);
  });

  it('keeps the backslash when words are typed in front of the mark, and an address with one', () => {
    const root = document.createElement('div');
    root.innerHTML = markdownToHtml('\\*not italic*');
    root.querySelector('[data-md-esc]')!.textContent = 'a *';
    expect(htmlToMarkdown(root)).toBe('a \\*not italic*');
    expect(both('[a](b\\)c)').saved).toBe('[a](b\\)c)');
    const linked = 'see [a](/x\\(1\\)) and https://example.com/\\(y\\)';
    expect(both(linked).saved).toBe(linked);
  });
});

describe('a code block inside a list item (gh-428)', () => {
  const trip = (md: string) => {
    const root = document.createElement('div');
    root.innerHTML = markdownToHtml(md);
    return htmlToMarkdown(root);
  };
  const code = (md: string) => {
    const root = document.createElement('div');
    root.innerHTML = markdownToHtml(md);
    return Array.from(root.querySelectorAll('li pre'), (p) => p.textContent);
  };
  const F = '```';
  const js = 'function f() {\n    return 1;\n}';
  const block = (inset: number) =>
    js
      .split('\n')
      .map((l) => ' '.repeat(inset) + l)
      .join('\n');

  it.each([
    ['on a numbered task, set to the item', `1. [ ] ${F}js\n${block(3)}\n   ${F}\n2. [ ] next`],
    ['on a numbered task, set to the fence', `1. [ ] ${F}js\n${block(7)}\n       ${F}\n2. [ ] next`],
    ['on a bulleted task', `- [ ] ${F}js\n${block(2)}\n  ${F}\n- [ ] next`],
    ['on a plain item', `- ${F}js\n${block(2)}\n  ${F}\n- next`],
    ['under the words of an item', `- [x] step\n  ${F}js\n${block(2)}\n  ${F}\n- [ ] next`],
  ])('stays in its item %s', (_, md) => {
    const source = `${md}\n\ntail`;
    expect(code(source)).toEqual([js]);
    const saved = trip(source);
    expect(code(saved)).toEqual([js]);
    expect(saved).toContain('next\n\ntail');
    expect(trip(saved)).toBe(saved);
  });

  it('keeps the words after a code block after it', () => {
    const md = `1. Run this:\n   ${F}sh\n   make\n   ${F}\n   Then check the log.\n2. Stop`;
    const saved = trip(md);
    expect(saved.indexOf('make')).toBeLessThan(saved.indexOf('Then check the log.'));
    expect(saved.indexOf('Then check the log.')).toBeLessThan(saved.indexOf('Stop'));
    expect(trip(saved)).toBe(saved);
  });

  it('keeps the tabs of code in an item', () => {
    const md = `- a\n  ${F}\n  all:\n  \tcc x\n  ${F}`;
    expect(trip(md)).toContain('\tcc x');
  });

  it('keeps a box over code a box for the read view', () => {
    const md = `- [ ] ${F}\n  x\n  ${F}\n- [ ] next`;
    const saved = trip(md);
    expect(saved).toBe(`- [ ] &nbsp;\n  ${F}\n  x\n  ${F}\n- [ ] next`);
    expect(trip(saved)).toBe(saved);
    expect(markdownToHtml(saved)).not.toContain('nbsp');
  });
});

describe('code under a numbered item after a blank line', () => {
  it('stays in the item, with the indentation it was written with', () => {
    const div = document.createElement('div');
    div.innerHTML = markdownToHtml('1. step\n\n   ```\n   a\n       b\n   ```\n2. next');
    expect(div.querySelector('li > pre')?.textContent).toBe('a\n    b');
    expect(htmlToMarkdown(div)).toBe('1. step\n   ```\n   a\n       b\n   ```\n2. next');
  });
});

it('a ~~~ block that shows backtick fences stays one block, with what follows it', () => {
  const d = document.createElement('div');
  d.innerHTML = markdownToHtml('~~~\n```\n~~~\n\nafter');
  expect(d.querySelectorAll('pre')).toHaveLength(1);
  expect(htmlToMarkdown(d)).toBe('````\n```\n````\n\nafter');
});

describe('text somebody else wrote never becomes markup (gh-428)', () => {
  const HOSTILE = [
    '<img src=x onerror="a()">',
    '<script>a()</script>',
    '<svg onload=a()>',
    '[x](javascript:a())',
    '[x](JaVaScRiPt:a())',
    '[x](data:text/html,<script>a()</script>)',
    '![x](x" onerror="a())',
    '[x](" onmouseover="a())',
    '![<img src=x onerror=a()>](/uploads/a.png)',
    '```"><img src=x onerror=a()>\ncode\n```',
    '> [!NOTE] <img src=x onerror=a()>\n> x',
    '<!--><img src=x onerror=a()>-->',
    '<<!-- -->img src=x onerror=a()>',
    '\\(<img src=x onerror=a()>\\)',
    '| <img src=x onerror=a()> |\n| --- |\n| [y](javascript:a()) |',
    '- [ ] <img src=x onerror=a()>',
    '[[<img src=x onerror=a()>]]',
  ];
  it.each(HOSTILE)('%j', (md) => {
    const root = document.createElement('div');
    root.innerHTML = markdownToHtml(md);
    expect(root.querySelector('script, svg[onload]')).toBeNull();
    for (const el of root.querySelectorAll('*'))
      for (const { name, value } of el.attributes) {
        expect(name).not.toMatch(/^on/i);
        if (name === 'href' || name === 'src') expect(value).not.toMatch(/^\s*(javascript|data):/i);
      }
  });
});

describe('bullets written inside bullets on one line (gh-390, K4)', () => {
  const save = (md: string) => {
    const d = document.createElement('div');
    d.innerHTML = markdownToHtml(md);
    return { md: htmlToMarkdown(d), root: d };
  };
  /** Saved once, and again from what was saved: the same text and the same page. */
  const stable = (md: string) => {
    const first = save(md);
    const second = save(first.md);
    expect(second.md).toBe(first.md);
    expect(second.root.innerHTML).toBe(first.root.innerHTML);
    return first;
  };

  it.each(['- - a', '- - - a', '1. - a', '10. - a', '- - a\n- b', '1. -\n   $$\n   $$'])(
    'shows them nested: %j',
    (md) => {
      expect(stable(md).root.querySelector('li ul li')?.textContent).toBeTruthy();
    },
  );

  it.each(['- a\n  - - b\n    - c', '- x\n  - - - y\n- z', '1. x\n   - - a', '- a\n  - - ```\n      x\n      ```'])(
    'keeps a bullet in a bullet under words: %j',
    (md) => {
      expect(stable(md).md).toBe(md);
    },
  );

  it.each(['1. - a\n   - b\n2. c', '10. - a\n    - b\n11. c'])('keeps siblings under a number: %j', (md) => {
    const { root } = stable(md);
    expect(root.querySelectorAll(':scope > ol > li')).toHaveLength(2);
    expect(root.querySelectorAll('ol > li > ul > li')).toHaveLength(2);
  });

  it.each(['- - ```\n    x\n    ```\n  - b', '- \n  - ```\n    x\n    ```\n  - b'])(
    'keeps code in the inner bullet: %j',
    (md) => {
      const { root } = stable(md);
      expect(root.querySelector('li li pre')?.textContent).toBe('x');
      expect(root.querySelectorAll('li li')).toHaveLength(2);
    },
  );

  it('keeps words above the code of the inner bullet', () => {
    const { root } = stable('- \n  - a\n    ```\n    x\n    ```\n  - b');
    expect(root.querySelector('li li')?.textContent).toBe('ax');
  });

  it('leaves a rule inside a bullet as it was typed', () => {
    expect(stable('- * * *').md).toBe('- * * *');
  });

  it('keeps empty bullets inside each other, never a rule', () => {
    const { md, root } = save('- \n  -\n    -\n\n```\ncode\n```\n');
    expect(root.querySelector('li li li')).not.toBeNull();
    expect(save(md).root.querySelector('hr')).toBeNull();
    expect(save(save(md).md).md).toBe(md);
  });
});

describe('a pasted picture keeps its site', () => {
  const save = (src: string) => {
    const root = document.createElement('div');
    root.innerHTML = `<p>x <img src="${src}" alt="a"> y</p>`;
    return htmlToMarkdown(root);
  };

  it('keeps the whole address of another site', () => {
    expect(save('https://other.example/uploads/a.png')).toBe('x ![a](https://other.example/uploads/a.png) y');
  });

  it('leaves out this board and this computer, whatever the port', () => {
    for (const host of [window.location.origin, 'http://127.0.0.1:49152', 'http://localhost:8000', 'http://[::1]:9']) {
      expect(save(`${host}/uploads/a-0123456789ab.png`)).toBe('x ![a](/uploads/a-0123456789ab.png) y');
    }
    // another program on this computer: its address is kept
    expect(save('http://localhost:3999/uploads/a.png')).toBe('x ![a](http://localhost:3999/uploads/a.png) y');
  });
});

describe('what is read in one pass', () => {
  it.each([
    '[[Kế hoạch]] và [[中文#节|看这里]]',
    '[[a [b#c|d|e#f]]',
    '[[#x [[a]] [[|y]] [[a#]] [[a|]] [[a#b|]] [[a]',
    '- \n  - a\n- \n  - * * *\n- x - y',
    '- [ ] &nbsp;\n  ```js\n  code\n  ```\n- b\n  ```\n  Việt 中文\n  ```',
    '![a](/uploads/a.png "A title") [b](http://a.co/x_y). http://a.co/z**!',
    '```js\n~~~\n```',
  ])('keeps %j', (md) => {
    expect(saved(md)).toBe(md);
  });

  it('takes only a whole reference as one', () => {
    const chips = (md: string) =>
      [...markdownToHtml(md).matchAll(/data-ref="([^"]*)"/g)].map(([, inner]) => inner).join(' / ');
    expect(chips('[[#x]] [[a#]] [[a|]] [[a#|b]] [[]] [[a]')).toBe('');
    expect(chips('[[[x]] [[#[[y]] [[a#b|c|d]]')).toBe('[x / y / a#b|c|d');
  });

  it.each([
    ['open references', '[['.repeat(60_000)],
    ['open headings', `${'[[a#'.repeat(30_000)}|]]`],
    ['spaces after a bullet', `- ${' '.repeat(100_000)}\r`],
    ['spaces before no title', `![a](/u.png${' '.repeat(100_000)}x)`],
    ['dots inside an address', `http://a.co/${'.'.repeat(100_000)}a`],
    ['spaces after a fence in an item', `- \`\`\`${' '.repeat(100_000)}!`],
  ])('does not stall on a long run of %s', (_name, md) => {
    const start = performance.now();
    markdownToHtml(md);
    expect(performance.now() - start).toBeLessThan(2000);
  });
});

describe("the size in a picture's alt text", () => {
  it.each([
    ['a cat|120', 'a cat', '120'],
    ['a cat | width=50%', 'a cat', '50%'],
    ['a|b|120x80', 'a|b', '120'],
    ['|64px', '', '64'],
    ['a cat|wide', 'a cat|wide', null],
    ['a cat|120 ', 'a cat|120 ', null],
  ])('reads %j', (alt, words, width) => {
    const box = document.createElement('div');
    box.innerHTML = markdownToHtml(`![${alt}](/uploads/a.png)`);
    const picture = box.querySelector('img')!;
    expect(picture.getAttribute('alt')).toBe(words);
    expect(picture.getAttribute('width')).toBe(width);
  });
});

describe('the box of a task item', () => {
  it.each([
    ['- [ ] buy milk', false, 'buy milk'],
    ['- [X]   spaced  words', true, 'spaced  words'],
  ])('reads %j', (md, checked, words) => {
    const box = document.createElement('div');
    box.innerHTML = markdownToHtml(md);
    expect(box.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(checked);
    expect(box.querySelector('li')!.textContent!.trim()).toBe(words);
  });

  it('is plain words with nothing after it but the bracket', () => {
    expect(markdownToHtml('- [x]')).not.toContain('checkbox');
    expect(markdownToHtml('- [x]done')).not.toContain('checkbox');
  });
});
