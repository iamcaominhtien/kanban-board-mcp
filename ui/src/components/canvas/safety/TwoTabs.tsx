import { AskDialog } from './AskDialog';
import styles from './safety.module.css';

export interface Side {
  /** The page as the preview draws it. */
  srcDoc: string;
  /** "Here, 10:42" or "Other tab, 10:41". */
  when: string;
}

interface Props {
  name: string;
  /** The frame's size, so both pictures are drawn as it is. */
  width: number;
  height: number;
  here: Side;
  other: Side;
  busy: boolean;
  onKeep: () => void;
  onUseOther: () => void;
  /** Escape: decide later. Nothing is saved over anything meanwhile. */
  onLater: () => void;
}

const PICTURE = 200;

/** "You also changed this in another tab": both versions side by side, and the person picks one. */
export function TwoTabs({ name, width, height, here, other, busy, onKeep, onUseOther, onLater }: Props) {
  const scale = PICTURE / Math.max(1, width);
  const side = (label: string, s: Side) => (
    <div>
      <b>{label}</b>
      <div className={styles.when}>{s.when}</div>
      <div className={styles.picture} style={{ height: Math.min(240, height * scale) }}>
        <iframe
          title={label}
          sandbox=""
          tabIndex={-1}
          srcDoc={s.srcDoc}
          style={{ width, height, transform: `scale(${scale})` }}
        />
      </div>
    </div>
  );
  return (
    <AskDialog
      wide
      testId="canvas-two-tabs"
      title="You also changed this in another tab"
      onDismiss={onLater}
      choices={[
        { label: 'Keep this one', tone: 'primary', focus: true, run: onKeep, disabled: busy },
        { label: 'Use the other', run: onUseOther, disabled: busy },
      ]}
    >
      <div className={styles.both}>
        {side('This one', here)}
        {side('The other', other)}
      </div>
      <p>
        The one you do not pick is taken out of “{name}”. You can still bring it back from History, which brings back
        the whole canvas as it was.
      </p>
    </AskDialog>
  );
}

/** "10:42". */
export const clock = (at: number | string) =>
  new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
