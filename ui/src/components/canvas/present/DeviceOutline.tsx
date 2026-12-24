import type { ReactNode } from 'react';
import type { Device } from './size';
import styles from './Present.module.css';

/** The room a device outline takes around the frame, in the frame's pixels. */
export const OUTLINE: Record<Device, { w: number; h: number }> = {
  desktop: { w: 2, h: 40 },
  tablet: { w: 28, h: 44 },
  phone: { w: 20, h: 20 },
};

/** A browser window, a tablet or a phone drawn around a frame. */
export function DeviceOutline({
  device,
  rotated,
  scale,
  title,
  children,
}: {
  device: Device | null;
  rotated: boolean;
  scale: number;
  title: string;
  children: ReactNode;
}) {
  if (!device) return <div className={styles.paper}>{children}</div>;
  const side = device === 'phone' ? (rotated ? 'h' : 'v') : '';
  return (
    <div
      className={`${styles.device} ${styles[device]}`}
      data-testid={`present-device-${device}`}
      style={{ ['--s' as string]: scale }}
    >
      {device === 'desktop' && (
        <div className={styles.browser}>
          <i />
          <i />
          <i />
          <span>{title}</span>
        </div>
      )}
      <div className={styles.glass}>{children}</div>
      {device === 'phone' && <b className={side === 'h' ? styles.islandSide : styles.island} />}
      {device === 'tablet' && <b className={styles.homeBar} />}
    </div>
  );
}
