/** Every screen but Home: the board, its second windows and a public page. */
import App from './App.tsx';
import { PublicPageApp } from './components/docs/PublicPageApp';
import { DocsWindowApp } from './components/docs/DocsWindowApp';
import { isDocsWindow } from './components/docs/docsWindow';
import { DatabaseDown } from './components/settings/database/DatabaseDown';
import { WorkspaceWindowApp } from './components/workspace/WorkspaceWindowApp';
import { isWorkspaceWindow } from './components/workspace/workspaceWindow';

/** The app, or one of its second windows. */
function AppWindow() {
  if (isWorkspaceWindow()) return <WorkspaceWindowApp />;
  return isDocsWindow() ? <DocsWindowApp /> : <App />;
}

/** `publicToken`: the address asks for a public page, which needs no sign-in and nothing else of the app. */
export default function BoardScreen({ publicToken }: Readonly<{ publicToken: string | null }>) {
  if (publicToken) return <PublicPageApp token={publicToken} />;
  return (
    <>
      <AppWindow />
      <DatabaseDown />
    </>
  );
}
