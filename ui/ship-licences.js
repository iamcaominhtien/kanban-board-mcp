// The fonts of Home are under the SIL Open Font License, which asks for the licence to travel with them, and a
// bundler does not copy it by itself. The build puts each licence and the project's NOTICE into `dist/licences/`,
// which the server, the desktop app and the Docker image all ship. In its own module because `vite.config.js`,
// which the build loads, and `vite.config.ts` both use it.
import { readdirSync, readFileSync } from 'node:fs';

export const shipLicences = {
  name: 'ship-licences',
  apply: 'build',
  generateBundle() {
    const fonts = new URL('./src/home/assets/fonts/', import.meta.url);
    const files = readdirSync(fonts)
      .filter((name) => name.startsWith('LICENSE-'))
      .map((name) => [name, new URL(name, fonts)]);
    files.push(['NOTICE.txt', new URL('../NOTICE', import.meta.url)]);
    for (const [name, from] of files) {
      this.emitFile({ type: 'asset', fileName: `licences/${name}`, source: readFileSync(from, 'utf8') });
    }
  },
};
