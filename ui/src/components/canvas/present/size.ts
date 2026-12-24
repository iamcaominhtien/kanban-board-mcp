/** The sizes a frame can be drawn at in Present, and how large it is shown in the window. */
import { VIEWPORT_PRESETS } from '../ViewportControls';

export type Device = 'desktop' | 'tablet' | 'phone';
/** `frame`: the frame's own size; `custom`: typed by the person; otherwise the id of a preset. */
export interface Size {
  id: string;
  w: number;
  h: number;
  rotated: boolean;
}
export const FRAME_SIZE: Size = { id: 'frame', w: 0, h: 0, rotated: false };

/** What the three device buttons pick. */
export const DEVICE_PRESET: Record<Device, string> = {
  desktop: 'desktop-1280',
  tablet: 'tablet-air',
  phone: 'phone-15',
};

/** The size of a preset, or the frame's own size for an unknown id. */
export const presetSize = (id: string): Size => {
  const p = VIEWPORT_PRESETS.find((x) => x.id === id);
  return p ? { id, w: p.w, h: p.h, rotated: false } : FRAME_SIZE;
};

/** Which kind of device a width belongs to. */
export const deviceOfWidth = (w: number): Device => (w <= 480 ? 'phone' : w <= 920 ? 'tablet' : 'desktop');

/** Which device button is on. */
export function deviceOf(size: Size, frameW: number): Device {
  const preset = VIEWPORT_PRESETS.find((x) => x.id === size.id);
  if (preset) return preset.category;
  return deviceOfWidth(size.id === 'custom' ? size.w : frameW);
}

/**
 * The pixel size a frame is drawn at.
 * @param room - What "Full (100%)" fills.
 */
export function drawnSize(
  size: Size,
  frame: { w: number; h: number },
  room: { w: number; h: number },
): { w: number; h: number } {
  if (size.id === 'frame') return { w: frame.w, h: frame.h };
  if (size.w <= 0) return { w: Math.round(room.w), h: Math.round(room.h) };
  return size.rotated ? { w: size.h, h: size.w } : { w: size.w, h: size.h };
}

/** `auto` picks the whole frame, or its width for a tall page. */
export type Zoom = 'auto' | 'fit' | 'width' | number;

/** Keeps a zoom between 10% and 300%. */
export const clampZoom = (z: number): number => Math.min(3, Math.max(0.1, z));

/**
 * How large to show a frame.
 * @param drawn - Its size with the device outline, if one is drawn.
 * @param tall - A page taller than 1.4 times its width starts fitted to width; a device is always shown whole.
 * @returns The factor, and which of the two fit buttons is on (none after zooming by hand).
 */
export function scaleFor(
  zoom: Zoom,
  drawn: { w: number; h: number },
  room: { w: number; h: number },
  tall: boolean,
): { scale: number; on: 'fit' | 'width' | null } {
  const fit = Math.max(0.05, Math.min(room.w / drawn.w, room.h / drawn.h, 1.6));
  const width = Math.max(0.05, Math.min(room.w / drawn.w, 1.25));
  if (typeof zoom === 'number') return { scale: clampZoom(zoom), on: null };
  const mode = zoom !== 'auto' ? zoom : tall && (drawn.h > drawn.w * 1.4 || fit < 0.5) ? 'width' : 'fit';
  return { scale: mode === 'width' ? width : fit, on: mode };
}
