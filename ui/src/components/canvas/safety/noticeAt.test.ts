import { describe, expect, it } from 'vitest';
import { noticeAt } from './noticeAt';

const plane = { w: 1000, h: 700 };
const frame = (left: number, top = 100, width = 400, height = 300) => ({ left, top, width, height });

describe('noticeAt', () => {
  it('sits under its frame', () => {
    expect(noticeAt(frame(100, 50), plane)).toEqual({ left: 100, top: 358, width: 312 });
  });

  it('stays in the plane while most of a large frame is in view', () => {
    expect(noticeAt(frame(-200, 100, 900, 900), plane)).toEqual({ left: 8, top: 528, width: 312 });
  });

  it('narrows at the right edge instead of moving over the frame before it', () => {
    expect(noticeAt(frame(760), plane)).toMatchObject({ left: 760, width: 232 });
  });

  it('narrows at the left edge instead of moving over the frame after it', () => {
    expect(noticeAt(frame(-150), plane)).toMatchObject({ left: 8, width: 242 });
  });

  it('follows a frame that is mostly off a side', () => {
    expect(noticeAt(frame(900), plane)).toMatchObject({ left: 900, width: 312 });
    expect(noticeAt(frame(-350), plane)).toMatchObject({ left: -350, width: 312 });
  });

  it('keeps its width under a small frame that is in view', () => {
    expect(noticeAt(frame(100, 100, 120, 200), plane)).toMatchObject({ left: 100, width: 312 });
  });

  it('follows a frame that is mostly off the top', () => {
    expect(noticeAt(frame(100, -250), plane).top).toBe(58);
  });
});
