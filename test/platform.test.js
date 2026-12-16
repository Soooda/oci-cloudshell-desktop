'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  primaryModifier,
  shortcutMatches,
  chromeUserAgent,
  hideApplication,
  hasNoSandboxSwitch,
} = require('../src/platform.js');

function input(overrides = {}) {
  return {
    code: 'Enter',
    meta: false,
    control: false,
    alt: false,
    shift: false,
    ...overrides,
  };
}

test('primary modifier is Command on macOS and Control elsewhere', () => {
  assert.equal(primaryModifier('darwin'), 'meta');
  assert.equal(primaryModifier('win32'), 'control');
  assert.equal(primaryModifier('linux'), 'control');
});

test('shortcut matching uses the platform primary modifier', () => {
  const spec = { code: 'Enter', primary: true, shift: true };
  assert.equal(shortcutMatches(spec, input({ meta: true, shift: true }), 'darwin'), true);
  assert.equal(shortcutMatches(spec, input({ control: true, shift: true }), 'darwin'), false);
  assert.equal(shortcutMatches(spec, input({ control: true, shift: true }), 'win32'), true);
  assert.equal(shortcutMatches(spec, input({ meta: true, shift: true }), 'win32'), false);
  assert.equal(shortcutMatches(spec, input({ control: true, shift: true }), 'linux'), true);
});

test('shortcut matching preserves exact secondary modifiers', () => {
  const spec = { code: 'KeyF', primary: true, control: true };
  assert.equal(shortcutMatches(spec, input({ code: 'KeyF', meta: true, control: true }), 'darwin'), true);
  assert.equal(shortcutMatches(spec, input({ code: 'KeyF', meta: true }), 'darwin'), false);
  assert.equal(shortcutMatches(spec, input({ code: 'KeyF', meta: true, control: true, alt: true }), 'darwin'), false);
  assert.equal(shortcutMatches(spec, input({ code: 'KeyF', meta: true, control: true, shift: true }), 'darwin'), false);
});

test('shortcut matching supports anyShift and platform-specific entries', () => {
  const zoom = { code: 'Equal', primary: true, anyShift: true };
  assert.equal(shortcutMatches(zoom, input({ code: 'Equal', meta: true }), 'darwin'), true);
  assert.equal(shortcutMatches(zoom, input({ code: 'Equal', meta: true, shift: true }), 'darwin'), true);

  const macFullscreen = { code: 'KeyF', primary: true, control: true, platforms: ['darwin'] };
  const otherFullscreen = { code: 'F11', platforms: ['win32', 'linux'] };
  assert.equal(shortcutMatches(macFullscreen, input({ code: 'KeyF', meta: true, control: true }), 'darwin'), true);
  assert.equal(shortcutMatches(macFullscreen, input({ code: 'KeyF', control: true }), 'win32'), false);
  assert.equal(shortcutMatches(otherFullscreen, input({ code: 'F11' }), 'win32'), true);
  assert.equal(shortcutMatches(otherFullscreen, input({ code: 'F11' }), 'linux'), true);
  assert.equal(shortcutMatches(otherFullscreen, input({ code: 'F11' }), 'darwin'), false);
});

test('Chrome user agent reports the current platform', () => {
  assert.match(chromeUserAgent('145', 'darwin'), /Macintosh; Intel Mac OS X 10_15_7/);
  assert.match(chromeUserAgent('145', 'win32'), /Windows NT 10\.0; Win64; x64/);
  assert.match(chromeUserAgent('145', 'linux'), /X11; Linux x86_64/);
  assert.match(chromeUserAgent('145', 'linux'), /Chrome\/145\.0\.0\.0/);
});

test('hide uses app.hide on macOS and minimizes elsewhere', () => {
  const calls = [];
  const app = { hide: () => calls.push('hide') };
  const win = { minimize: () => calls.push('minimize') };
  hideApplication(app, win, 'darwin');
  hideApplication(app, win, 'win32');
  hideApplication(app, win, 'linux');
  assert.deepEqual(calls, ['hide', 'minimize', 'minimize']);
});

test('no-sandbox switch detection is exact', () => {
  assert.equal(hasNoSandboxSwitch(['electron', '--no-sandbox']), true);
  assert.equal(hasNoSandboxSwitch(['electron', '--no-sandbox=true']), true);
  assert.equal(hasNoSandboxSwitch(['electron', '--no-sandboxish']), false);
  assert.equal(hasNoSandboxSwitch(['electron', '--sandbox']), false);
});
