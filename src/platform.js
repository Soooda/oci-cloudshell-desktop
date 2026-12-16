'use strict';

function primaryModifier(platform = process.platform) {
  return platform === 'darwin' ? 'meta' : 'control';
}

function shortcutMatches(spec, input, platform = process.platform) {
  if (input.code !== spec.code) return false;
  if (spec.platforms && !spec.platforms.includes(platform)) return false;

  const primary = primaryModifier(platform);
  const secondary = platform === 'darwin' ? 'control' : 'meta';
  if (!!input[primary] !== !!spec.primary) return false;
  if (!!input[secondary] !== !!spec[secondary]) return false;
  if (!!input.alt !== !!spec.alt) return false;
  if (!spec.anyShift && !!input.shift !== !!spec.shift) return false;
  return true;
}

function chromeUserAgent(chromeMajor, platform = process.platform) {
  const osTokens = {
    darwin: 'Macintosh; Intel Mac OS X 10_15_7',
    win32: 'Windows NT 10.0; Win64; x64',
    linux: 'X11; Linux x86_64',
  };
  const token = osTokens[platform] || osTokens.linux;
  return `Mozilla/5.0 (${token}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeMajor}.0.0.0 Safari/537.36`;
}

function hideApplication(app, win, platform = process.platform) {
  if (platform === 'darwin') {
    app.hide();
  } else {
    win.minimize();
  }
}

function hasNoSandboxSwitch(argv = process.argv) {
  return argv.some((arg) => arg === '--no-sandbox' || arg.startsWith('--no-sandbox='));
}

module.exports = {
  primaryModifier,
  shortcutMatches,
  chromeUserAgent,
  hideApplication,
  hasNoSandboxSwitch,
};
