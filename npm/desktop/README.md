# Kanban Board MCP: desktop app from npm

```bash
npx @iamcaominhtien1905/kanban-board-desktop
```

Opens the desktop app: the same window, menus and board as the installed app, with the same data folder
(`Kanban Board` in your application-data folder). Electron (about 100 MB) is downloaded the first time.

Differences from the installer: no automatic update (run with `@latest` or `npm i -g` again), the app is not signed, the
menu bar says "Electron" on macOS, and only one Kanban Board runs on a data folder at a time (a second launch from npm
shows the first). Settings > MCP integrations registers the programs of this install; with `npx` that path lives in the
npx cache, so use `npm i -g @iamcaominhtien1905/kanban-board-desktop` for a path that stays.

Supported: macOS, Windows x64, Linux x64 (glibc). Source: https://github.com/iamcaominhtien/kanban-board-mcp
