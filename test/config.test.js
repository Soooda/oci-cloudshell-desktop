'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { DEFAULT_CONFIG, normalizeConfig, validateConfig, buildStartUrl } = require('../src/config.js');

test('blank region leaves the start URL unpinned', () => {
  assert.equal(buildStartUrl({ region: '' }), 'https://cloud.oracle.com/?cloudshell=true');
  assert.equal(buildStartUrl({ region: '   ' }), 'https://cloud.oracle.com/?cloudshell=true');
});

test('region is trimmed and added to the start URL', () => {
  assert.equal(
    buildStartUrl({ region: ' ap-tokyo-1 ' }),
    'https://cloud.oracle.com/?cloudshell=true&region=ap-tokyo-1',
  );
});

test('legacy startUrl is ignored', () => {
  const config = normalizeConfig({
    startUrl: 'https://example.com/',
    region: 'eu-frankfurt-1',
  });
  assert.equal(config.startUrl, undefined);
  assert.equal(config.region, 'eu-frankfurt-1');
  assert.equal(buildStartUrl(config), 'https://cloud.oracle.com/?cloudshell=true&region=eu-frankfurt-1');
});

test('invalid values fall back to safe defaults', () => {
  const config = normalizeConfig({
    region: 'not a region',
    allowedHostSuffixes: ['oracle.com', 'bad host'],
    fontFamily: '',
    autoClick: ['#valid', 42],
    autoClickTimeoutMs: -1,
    defaultZoomLevel: Number.NaN,
  });

  assert.deepEqual(config, {
    region: '',
    allowedHostSuffixes: ['oracle.com'],
    fontFamily: DEFAULT_CONFIG.fontFamily,
    autoClick: ['#valid'],
    autoClickTimeoutMs: DEFAULT_CONFIG.autoClickTimeoutMs,
    defaultZoomLevel: DEFAULT_CONFIG.defaultZoomLevel,
  });
});

test('strict validation rejects malformed settings', () => {
  assert.throws(() => validateConfig([]), /JSON object/);
  assert.throws(() => validateConfig({ region: 'tokyo' }), /region/);
  assert.throws(() => validateConfig({ allowedHostSuffixes: [] }), /allowedHostSuffixes/);
  assert.throws(() => validateConfig({ autoClickTimeoutMs: 0 }), /autoClickTimeoutMs/);
  assert.throws(() => validateConfig({ defaultZoomLevel: 'large' }), /defaultZoomLevel/);
});

test('strict validation accepts a partial user config', () => {
  assert.deepEqual(validateConfig({ region: 'us-ashburn-1' }), {
    ...normalizeConfig(DEFAULT_CONFIG),
    region: 'us-ashburn-1',
  });
});
