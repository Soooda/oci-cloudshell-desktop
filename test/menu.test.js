'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildMenuTemplate } = require('../src/menu.js');

function fixture(overrides = {}) {
  const win = { name: 'focused-window' };
  const calls = [];
  const actions = {
    getFocusedWindow: () => win,
    openConfig: (value) => calls.push(['openConfig', value]),
    reloadConfig: (value) => calls.push(['reloadConfig', value]),
    resetConfig: (value) => calls.push(['resetConfig', value]),
    dumpLayout: (value) => calls.push(['dumpLayout', value]),
    zoomBy: (value, delta) => calls.push(['zoomBy', value, delta]),
    toggleTerminalOnly: (value) => calls.push(['toggleTerminalOnly', value]),
    goHome: (value) => calls.push(['goHome', value]),
    quit: () => calls.push(['quit']),
    ...overrides,
  };
  return { win, calls, actions };
}

function findItem(items, label) {
  return items.find((item) => item.label === label);
}

test('macOS keeps the application menu', () => {
  const { actions } = fixture();
  const template = buildMenuTemplate({ platform: 'darwin', terminalOnly: true, actions });
  assert.equal(template[0].role, 'appMenu');
  assert.equal(findItem(template, 'File'), undefined);
});

test('Windows and Linux get a conventional File menu', () => {
  for (const platform of ['win32', 'linux']) {
    const { actions, calls } = fixture();
    const template = buildMenuTemplate({ platform, terminalOnly: false, actions });
    const file = findItem(template, 'File');
    assert.ok(file);
    assert.equal(file.submenu[0].role, 'about');
    assert.equal(file.submenu[2].label, 'Quit');
    file.submenu[2].click();
    assert.deepEqual(calls, [['quit']]);
    assert.equal(template.some((item) => item.role === 'appMenu'), false);
    assert.equal(template.some((item) => item.role === 'hide'), false);
  }
});

test('Settings, View, Go, and Terminal Only entries are preserved', () => {
  const { actions } = fixture();
  const template = buildMenuTemplate({ platform: 'linux', terminalOnly: false, actions });
  const settings = findItem(template, 'Settings');
  assert.deepEqual(settings.submenu.map((item) => item.label), ['Open Config…', 'Reload Config', 'Reset Config…']);
  assert.equal(settings.submenu[0].accelerator, 'CmdOrCtrl+,');

  const view = findItem(template, 'View');
  const terminalOnly = findItem(view.submenu, 'Terminal Only');
  assert.equal(terminalOnly.type, 'checkbox');
  assert.equal(terminalOnly.checked, false);
  assert.equal(terminalOnly.accelerator, 'CmdOrCtrl+Shift+Enter');

  const go = findItem(template, 'Go');
  assert.equal(go.submenu[0].label, 'Console Home');
  assert.equal(go.submenu[0].accelerator, 'CmdOrCtrl+Shift+H');
});

test('menu actions receive the focused window', () => {
  const { actions, calls, win } = fixture();
  const template = buildMenuTemplate({ platform: 'win32', terminalOnly: true, actions });
  findItem(template, 'Settings').submenu[0].click();
  findItem(template, 'Settings').submenu[1].click();
  findItem(template, 'Settings').submenu[2].click();
  const view = findItem(template, 'View');
  findItem(view.submenu, 'Dump Layout Info').click();
  findItem(view.submenu, 'Default Size').click();
  findItem(view.submenu, 'Zoom In').click();
  findItem(view.submenu, 'Zoom Out').click();
  findItem(view.submenu, 'Terminal Only').click();
  findItem(template, 'Go').submenu[0].click();

  assert.deepEqual(calls, [
    ['openConfig', win],
    ['reloadConfig', win],
    ['resetConfig', win],
    ['dumpLayout', win],
    ['zoomBy', win, 0],
    ['zoomBy', win, 0.5],
    ['zoomBy', win, -0.5],
    ['toggleTerminalOnly', win],
    ['goHome', win],
  ]);
});
