/** "5 minutes ago", "yesterday", "19 Dec": when something was deleted. */
export function deletedWhen(iso: string, now = Date.now()): string {
  const minutes = Math.floor((now - new Date(iso).getTime()) / 60_000);
  if (!(minutes >= 1)) return 'just now';
  if (minutes < 60) return minutes === 1 ? '1 minute ago' : `${minutes} minutes ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'yesterday';
  if (days < 4) return `${days} days ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/** The name shown for who did something: "You" for yourself. */
export function byWhom(actor: string, me: string): string {
  if (actor === me) return 'You';
  return actor === 'agent' ? 'AI' : actor;
}
