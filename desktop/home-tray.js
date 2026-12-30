// The tray (menu bar) icon of the app while Home is on. The system draws the menu.
const path = require('node:path');

/** Open board, Home settings, Pause Home (or Resume Home), Home off, Quit. */
function trayTemplate({ paused, actions }) {
  return [
    { id: 'open-board', label: 'Open board', click: actions.openBoard },
    { id: 'settings', label: 'Home settings', click: actions.settings },
    { id: 'pause', label: paused ? 'Resume Home' : 'Pause Home', click: paused ? actions.resume : actions.pause },
    { id: 'off', label: 'Home off', click: actions.off },
    { id: 'quit', label: 'Quit', click: actions.quit },
  ];
}

/** Shows the icon, keeps its menu up to date and takes it away. */
function createHomeTray({ Tray, Menu, nativeImage, actions, iconPath = path.join(__dirname, 'tray.png') }) {
  let tray = null;
  return {
    show(paused) {
      if (!tray) {
        tray = new Tray(nativeImage.createFromPath(iconPath).resize({ width: 22, height: 22 }));
        tray.setToolTip('Kanban Board');
        // Windows opens the menu at a right click; a plain click opens the board there and on macOS
        tray.on('click', actions.openBoard);
      }
      tray.setContextMenu(Menu.buildFromTemplate(trayTemplate({ paused, actions })));
    },
    hide() {
      tray?.destroy();
      tray = null;
    },
  };
}

module.exports = { trayTemplate, createHomeTray };
