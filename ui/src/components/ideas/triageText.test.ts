import { describe, expect, it } from 'vitest';
import { hasMarks, isFormatted } from './triageText';

describe('isFormatted', () => {
  it.each([
    ['an empty paragraph mark', '&nbsp;'],
    ['the mark with spaces after it', 'a\n&nbsp;  \t\nb'],
    ['the mark before a Windows line end', '&nbsp;\r\nmore'],
    ['a callout kind', '> [!NOTE]'],
    ['a callout kind with a title', '> [!tip] Read this  '],
    ['a formula block', '$$'],
    ['a formula block with text', 'x\n$$ a + b $$'],
    ['a formula of one character', 'Let $x$ be it'],
    ['a formula with spaces inside', '$a + b$.'],
    ['a formula before punctuation', 'so $E=mc^2$, then'],
    ['a second pair when the first does not close', 'cost $ 5 and $n$'],
  ])('reads %s', (_, text) => expect(isFormatted(text)).toBe(true));

  it.each([
    ['plain text', 'Just an idea'],
    ['the mark with words after it', '&nbsp; and more'],
    ['the mark inside a line', 'a &nbsp;'],
    ['a callout kind inside a line', 'see > [!NOTE]'],
    ['two shell variables', '$HOME/$USER'],
    ['money', 'from $5 to $10'],
    ['a space after the opening dollar', '$ x$'],
    ['a space before the closing dollar', '$x $'],
    ['dollars on two lines', '$a\nb$'],
    ['two dollars in the middle of a line', 'the $$ sign'],
  ])('leaves %s', (_, text) => expect(isFormatted(text)).toBe(false));
});

describe('hasMarks', () => {
  it.each([
    '# Title',
    '###### Small',
    '- item',
    '* item',
    '+ item',
    '12. item',
    '> quote',
    '```js',
    '| a | b |',
    '||',
    'a **bold** word',
    'a `code` word',
    'first\n- second',
  ])('finds the mark in %j', (text) => expect(hasMarks(text)).toBe(true));

  it.each(['plain', '####### seven', '#tag', '-no space', 'a - b', '| open', '|', '**bold\n**', '`open', 'a\n`b\nc`'])(
    'finds none in %j',
    (text) => expect(hasMarks(text)).toBe(false),
  );
});
