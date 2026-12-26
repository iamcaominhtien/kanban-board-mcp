/**
 * A list the editor's own reader made in a quote (`> a) one`), with a line under it that has no quote mark: `marked`
 * reads the list again together with that line, cannot (it knows no letters), and threw, so the page could not be
 * pasted or imported.
 */
import { Tokenizer } from 'marked';
import { withoutEnd } from '../utils/trimChars';

const QUOTED = /^ {0,3}>/;

/** The quote's lines, each line without a mark given one, the first of a run after an empty quoted line. */
function quoteEveryLine(lines: string[]): string {
  return lines
    .flatMap((line, i) => {
      if (QUOTED.test(line)) return [line];
      return QUOTED.test(lines[i - 1] ?? '') ? ['>', `> ${line}`] : [`> ${line}`];
    })
    .join('\n');
}

/**
 * For `marked`: where its own reading of such a quote fails, the lines without a mark are read as the next paragraph
 * of the quote, as the server reads them.
 */
export const lazyLineAfterQuotedList = {
  tokenizer: {
    blockquote(this: Tokenizer, src: string) {
      try {
        return Tokenizer.prototype.blockquote.call(this, src);
      } catch (error) {
        const quote = withoutEnd(this.rules.block.blockquote.exec(src)?.[0] ?? '', '\n');
        if (!quote || !(error instanceof TypeError)) throw error;
        const token = Tokenizer.prototype.blockquote.call(this, quoteEveryLine(quote.split('\n')));
        // what was taken from the page is its own lines, not the ones read in their place
        return token && { ...token, raw: quote };
      }
    },
  },
};
