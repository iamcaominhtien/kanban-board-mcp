/** A part of the board that is pressed on Home and only looked at on the lock screen. */
import type { ButtonHTMLAttributes } from 'react';

type TileProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** The lock screen: a plain block with no name, no click and no place in the Tab order. */
  locked?: boolean;
};

/** A button on Home; on the lock screen the same box without a button, a label or a click. */
export function Tile({ locked, onClick, disabled, 'aria-label': label, ...rest }: TileProps) {
  if (locked) return <div {...(rest as object)} />;
  return <button type="button" aria-label={label} disabled={disabled} onClick={onClick} {...rest} />;
}
