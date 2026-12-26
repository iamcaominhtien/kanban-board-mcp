// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { textAttachments } from './ticketAttachments';

describe('attachments stored with the port of an earlier run', () => {
  it('are read from the address the board answers on now', () => {
    const text = [
      '![shot](http://127.0.0.1:1/uploads/shot-0123456789ab.png)',
      '[notes](http://localhost:2/uploads/notes-0123456789ab.txt)',
      '![theirs](https://example.com/uploads/theirs-0123456789ab.png)',
    ].join('\n');
    expect(textAttachments(text, 'in Description').map((a) => a.src)).toEqual([
      '/uploads/shot-0123456789ab.png',
      'https://example.com/uploads/theirs-0123456789ab.png',
      '/uploads/notes-0123456789ab.txt',
    ]);
  });
});
