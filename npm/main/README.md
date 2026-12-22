# Kanban Board MCP

A personal Kanban board with a web UI and an MCP server for AI agents. This package ships the prebuilt Rust server
and the built UI, so you do not need Rust or a build step. Everything stays on your computer (SQLite by default).

Supported: macOS (Apple silicon and Intel), Windows x64 and Linux x64 (glibc 2.35 or newer, such as Ubuntu 22.04). Needs Node.js 18 or newer.

## Open the board

```bash
npx @iamcaominhtien1905/kanban-board-mcp --open
```

It prints the address (for example `http://127.0.0.1:10001`) and opens it in your browser. Install it once with
`npm install -g @iamcaominhtien1905/kanban-board-mcp` to get the `kanban-board-mcp` command.

## Connect an AI client (MCP over stdio)

```bash
claude mcp add kanban -- npx -y @iamcaominhtien1905/kanban-board-mcp mcp-stdio
```

For other clients, `npx @iamcaominhtien1905/kanban-board-mcp mcp-config` prints the JSON entry to paste into their
configuration.

## Other commands

| Command | What it does |
|---|---|
| `kanban-board-mcp serve --port N` | Start the board on a fixed port |
| `kanban-board-mcp db <words>` | The `kanban-db` command: copy the board between SQLite, PostgreSQL and MySQL/MariaDB |

Source, docs and the desktop app: https://github.com/iamcaominhtien/kanban-board-mcp
