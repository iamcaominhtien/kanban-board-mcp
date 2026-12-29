/** Opens the Board AI dock for a click on Home, once the app shows the project Home asked for. */
import { useEffect, useState } from 'react';
import { useAppCommand } from '../../utils/appCommands';
import { useAssist } from './AssistContext';

interface Asked {
  project: string;
  /** The question to send in a new chat; without it the dock only opens. */
  text?: string;
}

/** Renders nothing. It stands inside the `AssistProvider`. */
export function HomeBoardAi() {
  const assist = useAssist();
  const [asked, setAsked] = useState<Asked | null>(null);
  useAppCommand('home-board-ai', ({ project, text }) =>
    setAsked({ project: String(project), text: typeof text === 'string' ? text : undefined }),
  );
  const ask = assist?.ask;
  const shown = assist?.projectId;
  useEffect(() => {
    if (!asked || !ask || shown !== asked.project) return undefined;
    // after the provider has started the project's conversation afresh, which it does in this same turn
    const timer = setTimeout(() => {
      setAsked(null);
      ask(asked.text ? { scope: 'project', text: asked.text, fresh: true } : undefined);
    });
    return () => clearTimeout(timer);
  }, [asked, ask, shown]);
  return null;
}
