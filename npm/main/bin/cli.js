#!/usr/bin/env node
'use strict';
/**
 * `kanban-board-mcp`: starts the board (web UI + REST + MCP over HTTP), the stdio MCP server for AI clients, or
 * hands over to the `kanban-db` command. All of them are prebuilt programs from the platform package.
 */
const { spawn } = require('node:child_process');
const { locate, ensureExecutable } = require('../lib/platform');
const pkg = require('../package.json');

const HELP = `kanban-board-mcp ${pkg.version}

Usage:
  kanban-board-mcp [serve] [--port N] [--open]   Start the board and print its address (default)
  kanban-board-mcp mcp-stdio                      Run the MCP server on stdin/stdout (what AI clients start)
  kanban-board-mcp mcp-config                     Print the JSON to add the MCP server to a client
  kanban-board-mcp desktop                        How to open the desktop app from npm
  kanban-board-mcp db <words>                     The kanban-db command (copy the board between databases)
  kanban-board-mcp --version | --help

Your data stays on this computer (~/.kanban-board by default; KANBAN_DB_PATH and KANBAN_CONFIG_DIR change it).`;

const MCP_CONFIG = {
  mcpServers: {
    kanban: { command: 'npx', args: ['-y', pkg.name, 'mcp-stdio'] },
  },
};

/** Opens a page in the default browser; failure is silent (the address is printed anyway). */
function openBrowser(url) {
  const [cmd, args] =
    process.platform === 'darwin'
      ? ['open', [url]]
      : process.platform === 'win32'
        ? ['cmd', ['/c', 'start', '', url]]
        : ['xdg-open', [url]];
  try {
    spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  } catch {
    // ignore
  }
}

/** Runs a program, passes the stop signals on, and exits with its code. */
function run(command, args, { env, onStdout } = {}) {
  ensureExecutable(command);
  const child = spawn(command, args, {
    stdio: ['inherit', onStdout ? 'pipe' : 'inherit', 'inherit'],
    env,
  });
  if (onStdout) {
    let pending = '';
    child.stdout.on('data', (chunk) => {
      process.stdout.write(chunk);
      pending += chunk.toString('utf8');
      let at;
      while ((at = pending.indexOf('\n')) >= 0) {
        onStdout(pending.slice(0, at));
        pending = pending.slice(at + 1);
      }
    });
  }
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.on(signal, () => child.kill(signal));
  }
  child.on('error', (err) => {
    console.error(`Cannot start ${command}: ${err.message}`);
    process.exit(1);
  });
  child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
}

function main(argv) {
  const [first, ...rest] = argv;
  if (first === '--version' || first === '-v') return console.log(pkg.version);
  if (first === '--help' || first === '-h' || first === 'help') return console.log(HELP);
  if (first === 'desktop') {
    console.log(`The desktop app is its own package (it downloads Electron):\n\n  npx ${pkg.name.replace('kanban-board-mcp', 'kanban-board-desktop')}`);
    return;
  }
  if (first === 'mcp-config') return console.log(JSON.stringify(MCP_CONFIG, null, 2));

  let programs;
  try {
    programs = locate();
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
  const env = { ...process.env };
  env.KANBAN_UI_DIST = env.KANBAN_UI_DIST || programs.uiDist;
  env.KANBAN_DRAWIO_DIR = env.KANBAN_DRAWIO_DIR || programs.drawio;

  if (first === 'mcp-stdio') return run(programs.stdio, rest, { env });
  if (first === 'db') return run(programs.server, ['db', ...rest], { env });

  const serveArgs = first === 'serve' ? rest : argv;
  const open = serveArgs.includes('--open');
  const forwarded = serveArgs.filter((a) => a !== '--open');
  run(programs.server, forwarded, {
    env,
    onStdout: (line) => {
      const ready = /^READY port=(\d+)/.exec(line);
      if (!ready) return;
      const url = `http://127.0.0.1:${ready[1]}`;
      console.log(`Kanban Board is running at ${url} (Ctrl+C to stop)`);
      if (open) openBrowser(url);
    },
  });
}

main(process.argv.slice(2));
