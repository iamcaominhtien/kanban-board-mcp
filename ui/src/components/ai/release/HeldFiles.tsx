/** What a window that accepts says about held files, with every one of them to be seen. */
import { acceptingSaysFine, NAMED_FILES } from './releaseLogic';
import './release.css';

/** `files`: every held file; the list shows only where the sentence of the board did not name them all. */
export function AcceptingFiles({ files = [] }: Readonly<{ files?: string[] }>) {
  return (
    <>
      {files.length > NAMED_FILES && (
        <details className="rl-held">
          <summary>See all {files.length} files</summary>
          <ul>
            {files.map((file) => (
              <li key={file}>
                <code>{file}</code>
              </li>
            ))}
          </ul>
        </details>
      )}
      <p>{acceptingSaysFine(files)}</p>
    </>
  );
}
