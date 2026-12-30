/** The red line of the Board AI page while the log is not in order (design/detail/desk.md, `log_broken`). */
import { useEffect, useRef } from 'react';
import { useLogCare, type Fault } from '../../api/aiLog';
import { Icon } from '../notifications/notificationUi';
import { buildLogLink } from './logAddress';
import './aiLog.css';

const SAID: Record<Fault, string> = {
  changed: 'one entry was changed after it was written.',
  missing: 'one entry is missing.',
  swapped: 'two entries changed places.',
  end: 'the last entries are missing.',
};

const TYPING = 'input, textarea, select, [contenteditable="true"]';

interface Props {
  projectId: string;
  /** Where the page puts the line. */
  className?: string;
}

function Line({ projectId, className = '', fault }: Readonly<Props & { fault: Fault }>) {
  // `projectId` is the project of the wrong entry, where it can be opened
  const open = useRef<HTMLAnchorElement>(null);
  // the focus goes to the way out, but never away from what a person is writing
  useEffect(() => {
    if (!document.activeElement?.matches(TYPING)) open.current?.focus({ preventScroll: true });
  }, []);
  return (
    <p className={`lg-broken-line ${className}`.trim()} role="alert" data-testid="log-broken-line">
      <Icon name="triangle" />
      <span>The log is not in order: {SAID[fault]}</span>{' '}
      <a ref={open} href={buildLogLink(projectId, { filters: {}, entry: null })}>
        Open the log
      </a>
    </p>
  );
}

/** Nothing while the last check found the log in order. */
export function LogBrokenLine({ projectId, className }: Readonly<Props>) {
  const care = useLogCare(projectId).data;
  const broken = care?.state === 'broken' ? care.broken : null;
  if (!broken) return null;
  return <Line projectId={broken.projectId ?? projectId} className={className} fault={broken.fault} />;
}
