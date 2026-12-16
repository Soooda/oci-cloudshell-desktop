'use strict';

function buildMenuTemplate({ platform = process.platform, terminalOnly = true, actions }) {
  const withWin = (fn) => () => {
    const win = actions.getFocusedWindow();
    if (win) fn(win);
  };

  const applicationMenus = platform === 'darwin'
    ? [{ role: 'appMenu' }]
    : [
        {
          label: 'File',
          submenu: [
            { role: 'about' },
            { type: 'separator' },
            { label: 'Quit', click: actions.quit },
          ],
        },
      ];

  return [
    ...applicationMenus,
    { role: 'editMenu' },
    {
      label: 'Settings',
      submenu: [
        { label: 'Open Config…', accelerator: 'CmdOrCtrl+,', click: withWin(actions.openConfig) },
        { label: 'Reload Config', click: withWin(actions.reloadConfig) },
        { label: 'Reset Config…', click: withWin(actions.resetConfig) },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { label: 'Dump Layout Info', accelerator: 'CmdOrCtrl+Shift+D', click: withWin(actions.dumpLayout) },
        { type: 'separator' },
        { label: 'Default Size', accelerator: 'CmdOrCtrl+0', click: withWin((win) => actions.zoomBy(win, 0)) },
        { label: 'Zoom In', accelerator: 'CmdOrCtrl+=', click: withWin((win) => actions.zoomBy(win, 0.5)) },
        { label: 'Zoom Out', accelerator: 'CmdOrCtrl+-', click: withWin((win) => actions.zoomBy(win, -0.5)) },
        { type: 'separator' },
        {
          id: 'terminal-only',
          label: 'Terminal Only',
          type: 'checkbox',
          checked: terminalOnly,
          accelerator: 'CmdOrCtrl+Shift+Enter',
          click: withWin(actions.toggleTerminalOnly),
        },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Go',
      submenu: [
        { label: 'Console Home', accelerator: 'CmdOrCtrl+Shift+H', click: withWin(actions.goHome) },
      ],
    },
    { role: 'windowMenu' },
  ];
}

module.exports = {
  buildMenuTemplate,
};
