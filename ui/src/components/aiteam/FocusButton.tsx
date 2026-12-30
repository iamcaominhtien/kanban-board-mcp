import { useEffect, useRef } from 'react';

/** A button that takes the focus when it appears: the "Try again" of something that could not be loaded. */
export function FocusButton({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  return (
    <button ref={ref} type="button" {...props}>
      {children}
    </button>
  );
}
