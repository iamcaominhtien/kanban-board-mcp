// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { toComponent } from './component';
import { freeze } from './freeze';
import { dropIndex, overlayBox, screenOrder } from './geometry';
import { importantOverride } from './important';
import { moveKbEdits } from './kbEdits';
import { kindOf, mustAsk, rearranged, written } from './rules';
import { applyEdits, History } from './source';
import { followTyping } from './textInput';
import { automaticName } from './tree';

const parsed = (html: string) => new DOMParser().parseFromString(html, 'text/html');

describe('importantOverride', () => {
  it('names the rule that would win over a new value', () => {
    document.head.innerHTML = '<style>@media all { .t { color: red !important } } p { margin: 0 }</style>';
    document.body.innerHTML = '<p class="t">x</p>';
    const p = document.querySelector('p')!;
    expect(importantOverride(p, 'color')).toBe('.t');
    expect(importantOverride(p, 'margin-top')).toBeNull();
    document.head.innerHTML = '<style>p { margin-left: 0 !important }</style>';
    expect(importantOverride(p, 'margin')).toBe('p');
  });
});

describe('moveKbEdits', () => {
  const source = `<head><style data-kb-edits>
p { color: red !important; }
p.a { color: blue !important; }
p:hover { outline: none !important; }
</style></head><body><p class="a">x</p><p>y</p></body>`;

  it('puts the winning rule on each element, keeps the :hover rule and undoes in one step', () => {
    const history = new History(source);
    history.push(moveKbEdits(source));
    expect(history.source).toBe(
      `<head><style data-kb-edits-kept>
  p:hover { outline: none !important; }
</style></head><body><p class="a" style="color: blue !important">x</p><p style="color: red !important">y</p></body>`,
    );
    history.undo();
    expect(history.source).toBe(source);
  });

  it('keeps in the block what a :hover rule changes, so hovering still works', () => {
    const page =
      '<style data-kb-edits>\nb { background: red !important; color: white !important; }\nb:hover { background: blue !important; }\n</style><b>x</b>';
    expect(applyEdits(page, moveKbEdits(page).edits)).toBe(
      '<style data-kb-edits-kept>\n  b { background: red !important; }\n  b:hover { background: blue !important; }\n</style><b style="color: white !important">x</b>',
    );
  });

  it('keeps a value with a ; inside url(), and leaves what it cannot read in the block', () => {
    const page =
      '<style data-kb-edits>\nb { background-image: url(data:image/png;base64,AAAA) !important; color: red !important; }\n@media (max-width: 1px) { b { display: none !important; } }\n</style><b>x</b>';
    expect(applyEdits(page, moveKbEdits(page).edits)).toBe(
      '<style data-kb-edits-kept>\n  @media (max-width: 1px) { b { display: none !important; } }\n</style><b style="background-image: url(data:image/png;base64,AAAA) !important; color: red !important">x</b>',
    );
  });

  it('keeps a value an @media rule changes, so that rule still wins', () => {
    const page =
      '<style data-kb-edits>\nb { width: 40px !important; }\n@media (min-width: 1px) { b { width: 20px !important; } }\n</style><b>x</b>';
    expect(applyEdits(page, moveKbEdits(page).edits)).not.toContain('<b style');
  });

  it('leaves a rule that was never closed as it is', () => {
    const page = '<style data-kb-edits>b{color:blue</style><b>x</b>';
    expect(applyEdits(page, moveKbEdits(page).edits)).toContain('color:blue');
  });

  it('drops an emptied block, and does nothing without one', () => {
    const plain = '<style data-kb-edits>\np { width: 1px !important; }\n</style><p>x</p>';
    expect(applyEdits(plain, moveKbEdits(plain).edits)).toBe('<p style="width: 1px !important">x</p>');
    expect(moveKbEdits('<p>x</p>').edits).toEqual([]);
  });
});

describe('geometry', () => {
  it('scales a box of the frame into the page that holds it', () => {
    expect(overlayBox({ x: 10, y: 20 }, { x: 4, y: 6, width: 8, height: 2 }, 2)).toEqual({
      x: 18,
      y: 32,
      width: 16,
      height: 4,
    });
  });

  it('says when moving in the page would not move on screen', () => {
    document.body.innerHTML =
      '<div style="display:flex;flex-direction:row-reverse"><i></i></div><div style="display:flex"><i style="order:2"></i></div>';
    const [reversed, ordered] = Array.from(document.body.children);
    expect(screenOrder(reversed)).toBe('reversed');
    expect(screenOrder(ordered)).toBeNull();
  });

  const box = (x: number, y: number) => ({ x, y, width: 100, height: 50 });
  it.each([
    ['row', [box(0, 0), box(110, 0)], { x: 170, y: 10 }, 2],
    ['row, first', [box(0, 0), box(110, 0)], { x: 10, y: 10 }, 0],
    ['column', [box(0, 0), box(0, 60)], { x: 90, y: 40 }, 1],
    ['wrapped, second line', [box(0, 0), box(110, 0), box(0, 60)], { x: 10, y: 80 }, 2],
    ['grid, end', [box(0, 0), box(110, 0), box(0, 60)], { x: 180, y: 80 }, 3],
  ])('drops into a %s', (_name, others, point, index) => {
    expect(dropIndex(others, point)).toBe(index);
  });
});

describe('rules', () => {
  const source = '<body><h1>Title</h1><div id="c"></div></body>';
  const running = parsed(
    '<body><h1 data-kb-id="0">Title</h1><div id="c" data-kb-id="1"><i>bar</i></div></body>'.replace(
      /data-kb-id="(\d)"/g,
      (_m, n) => `data-kb-id="${Number(n) + 1}"`,
    ),
  );
  const doc = written(source);
  // Ids of the running page are those of the written one
  const sync = () => {
    for (const sel of ['h1', '#c']) {
      running.querySelector(sel)!.setAttribute('data-kb-id', doc.querySelector(sel)!.getAttribute('data-kb-id')!);
    }
  };

  it('asks for what a script made or filled, not for what is written', () => {
    sync();
    expect(mustAsk(running.querySelector('h1')!, doc)).toBe(false);
    expect(mustAsk(running.querySelector('#c')!, doc)).toBe(true);
    expect(mustAsk(running.querySelector('i')!, doc)).toBe(true);
  });

  it('does not ask because a script gave a written element a class or an attribute', () => {
    const page = '<body><h1 class="reveal">T</h1></body>';
    const run = written(page);
    run.querySelector('h1')!.setAttribute('class', 'reveal visible');
    run.querySelector('h1')!.setAttribute('aria-current', 'page');
    expect(mustAsk(run.querySelector('h1')!, written(page))).toBe(false);
  });

  it('asks about bars without words, in a box or a drawing, and about a redrawn path', () => {
    const page = '<body><div id="c"></div><svg><path d="M0"></path></svg></body>';
    const was = written(page);
    const run = written(page);
    run.querySelector('#c')!.innerHTML = '<div style="height: 9px"></div>';
    run.querySelector('path')!.setAttribute('d', 'M1');
    for (const sel of ['#c', '#c > div', 'path']) expect(mustAsk(run.querySelector(sel)!, was), sel).toBe(true);
    expect(mustAsk(run.querySelector('svg')!, was)).toBe(false);
  });

  it('does not ask about the copy the parser makes while mending bad nesting', () => {
    const bad = '<body><p><b>one <i>two</b> three</i></p></body>';
    const page = written(bad);
    for (const el of Array.from(page.querySelectorAll('i'))) expect(mustAsk(el, written(bad))).toBe(false);
  });

  it('sees that a script put a list in another order, or something in it', () => {
    const page = parsed('<ul data-kb-id="1"><li data-kb-id="2">a</li><li data-kb-id="3">b</li></ul>');
    const live = parsed('<ul data-kb-id="1"><li data-kb-id="2">a</li><i>x</i><li data-kb-id="3">b</li></ul>');
    const ul = live.querySelector('ul')!;
    expect(rearranged(ul, page)).toBe(false);
    ul.append(ul.firstElementChild!);
    expect(rearranged(ul, page)).toBe(true);
  });

  it('asks when a script rewrote written words', () => {
    sync();
    running.querySelector('h1')!.textContent = 'Changed';
    expect(mustAsk(running.querySelector('h1')!, doc)).toBe(true);
  });

  it('calls a frame that looks the same without scripts static', () => {
    expect(kindOf(true, running, doc)).toBe('static');
  });
});

describe('freeze', () => {
  it('makes scripts inert in the edit copy and leaves them out of a converted frame', () => {
    document.body.innerHTML =
      '<button onclick="x()">b</button><a href="javascript:x()">l</a><input><script src="a.js"></script>';
    document.querySelector('input')!.value = 'typed';
    const edit = freeze(document, { mode: 'edit' });
    expect(edit).not.toMatch(/onclick|javascript:|src="a\.js"/);
    expect(edit).toContain('type="text/kb-off"');
    expect(edit).toContain('value="typed"');
    expect(freeze(document, { mode: 'convert' })).not.toContain('<script');
    document.body.innerHTML = '<noscript>Turn it on</noscript>';
    expect(freeze(document, { mode: 'edit' })).toContain('<noscript></noscript>');
  });
});

describe('a drawing nobody may read', () => {
  it('leaves an empty picture in its place, marked, so the frame can still be opened', () => {
    document.body.innerHTML = '<canvas width="30" height="20"></canvas>';
    const canvas = document.querySelector('canvas')!;
    canvas.toDataURL = () => {
      throw new DOMException('tainted', 'SecurityError');
    };
    const img = parsed(freeze(document, { mode: 'edit' })).querySelector('img')!;
    expect(img.hasAttribute('data-kb-unread')).toBe(true);
    expect(img.src).toMatch(/^data:image\/gif/);
  });
});

describe('followTyping', () => {
  it('waits for an input method to finish a word', () => {
    const input = document.createElement('input');
    const seen: string[] = [];
    const stop = followTyping(input, (t) => seen.push(t));
    input.dispatchEvent(new CompositionEvent('compositionstart'));
    for (const value of ['V', 'Vie', 'Việt']) {
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    expect(seen).toEqual([]);
    input.dispatchEvent(new CompositionEvent('compositionend'));
    input.dispatchEvent(new Event('input'));
    expect(seen).toEqual(['Việt']);
    stop();
  });
});

describe('toComponent', () => {
  it('turns each run of text into a slot a copy can fill', () => {
    const el = parsed('<div data-kb-id="3" style="padding: 8px"><b>Title</b><p>Body</p></div>').body.firstElementChild!;
    const { component, instance } = toComponent(el, 'ds-note', 'b { color: green }');
    expect(component.html).toBe(
      '<div style="padding: 8px"><b><slot name="t1">Title</slot></b><p><slot name="t2">Body</slot></p></div>',
    );
    expect(instance).toBe('<ds-note><span slot="t1">Title</span><span slot="t2">Body</span></ds-note>');
  });
});

describe('the name of a part made of blocks', () => {
  it('does not run the words of one block into the next', () => {
    // in the page on screen, where a block is known to be one
    document.body.innerHTML = '<div><div>Kiểm thử</div>3 ngày</div>';
    expect(automaticName(document.body.firstElementChild!)).toBe('Kiểm thử 3 ngày');
    document.body.innerHTML = '';
  });
});
