/** The way straight back to the Ask panel, after one of the sources of an answer was opened. */
export function BackToAsk({ onBack }: { onBack: () => void }) {
  return (
    <button
      type="button"
      className="is-root is-btn is-btn-md is-btn-primary"
      // above the ticket it may sit over
      style={{ position: 'fixed', left: 16, bottom: 16, zIndex: 1200 }}
      onClick={onBack}
    >
      ← Back to Ask
    </button>
  );
}
