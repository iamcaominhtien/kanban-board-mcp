import { describe, expect, it } from 'vitest';
import { noticeAt } from './noticeAt';

const plane = { w: 1000, h: 700 };

describe('noticeAt', () => {
  it('sits under its frame', () => {
    expect(noticeAt({ left: 100, top: 50, width: 400, height: 300 }, plane)).toEqual({ left: 100, top: 358 });
  });

  it('stays in the plane while most of a large frame is in view', () => {
    expect(noticeAt({ left: -200, top: 100, width: 900, height: 900 }, plane)).toEqual({ left: 8, top: 528 });
  });

  it('follows a frame that is mostly off the side, rather than covering the one next to it', () => {
    expect(noticeAt({ left: 900, top: 100, width: 400, height: 300 }, plane).left).toBe(900);
    expect(noticeAt({ left: -350, top: 100, width: 400, height: 300 }, plane).left).toBe(-350);
  });

  it('follows a frame that is mostly off the top', () => {
    expect(noticeAt({ left: 100, top: -250, width: 400, height: 300 }, plane).top).toBe(58);
  });
});
