'use strict';

const DEFAULT_CONFIG = Object.freeze({
  region: '',
  allowedHostSuffixes: Object.freeze(['oracle.com', 'oraclecloud.com']),
  fontFamily: 'SFMono-Regular',
  autoClick: Object.freeze([]),
  autoClickTimeoutMs: 60000,
  defaultZoomLevel: 1.5, // Chromium zoom level: 1.2^1.5 is about 131%
});

const REGION_PATTERN = /^[a-z]{2}-[a-z0-9-]+-\d+$/;
const HOST_LABEL_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isHostSuffix(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 253) return false;
  return value.split('.').every((label) => HOST_LABEL_PATTERN.test(label));
}

function normalizeConfig(input) {
  const source = isObject(input) ? input : {};
  const region = typeof source.region === 'string' ? source.region.trim() : '';
  const hosts = Array.isArray(source.allowedHostSuffixes)
    ? source.allowedHostSuffixes.filter(isHostSuffix)
    : [];
  const selectors = Array.isArray(source.autoClick)
    ? source.autoClick.filter((selector) => typeof selector === 'string' && selector.trim().length > 0)
    : [];
  const timeout = Number(source.autoClickTimeoutMs);
  const zoom = Number(source.defaultZoomLevel);

  return {
    region: REGION_PATTERN.test(region) ? region : '',
    allowedHostSuffixes: hosts.length ? hosts : [...DEFAULT_CONFIG.allowedHostSuffixes],
    fontFamily:
      typeof source.fontFamily === 'string' && source.fontFamily.trim()
        ? source.fontFamily.trim()
        : DEFAULT_CONFIG.fontFamily,
    autoClick: selectors,
    autoClickTimeoutMs: Number.isFinite(timeout) && timeout > 0 ? timeout : DEFAULT_CONFIG.autoClickTimeoutMs,
    defaultZoomLevel: Number.isFinite(zoom) ? zoom : DEFAULT_CONFIG.defaultZoomLevel,
  };
}

function validateConfig(input) {
  if (!isObject(input)) throw new Error('Configuration must be a JSON object.');

  if ('region' in input) {
    const region = input.region;
    if (typeof region !== 'string') throw new Error('region must be a string.');
    const trimmed = region.trim();
    if (trimmed && !REGION_PATTERN.test(trimmed)) {
      throw new Error('region must be blank or an OCI region identifier such as ap-tokyo-1.');
    }
  }

  if ('allowedHostSuffixes' in input) {
    if (!Array.isArray(input.allowedHostSuffixes) || input.allowedHostSuffixes.length === 0) {
      throw new Error('allowedHostSuffixes must be a non-empty array.');
    }
    if (!input.allowedHostSuffixes.every(isHostSuffix)) {
      throw new Error('allowedHostSuffixes contains an invalid hostname.');
    }
  }

  if ('fontFamily' in input) {
    if (typeof input.fontFamily !== 'string' || !input.fontFamily.trim()) {
      throw new Error('fontFamily must be a non-empty string.');
    }
  }

  if ('autoClick' in input) {
    if (!Array.isArray(input.autoClick) || !input.autoClick.every((selector) => typeof selector === 'string')) {
      throw new Error('autoClick must be an array of CSS selector strings.');
    }
  }

  if ('autoClickTimeoutMs' in input) {
    const timeout = Number(input.autoClickTimeoutMs);
    if (!Number.isFinite(timeout) || timeout <= 0) {
      throw new Error('autoClickTimeoutMs must be a positive number.');
    }
  }

  if ('defaultZoomLevel' in input) {
    if (!Number.isFinite(Number(input.defaultZoomLevel))) {
      throw new Error('defaultZoomLevel must be a finite number.');
    }
  }

  return normalizeConfig(input);
}

function buildStartUrl(config) {
  const normalized = normalizeConfig(config);
  const url = new URL('https://cloud.oracle.com/');
  url.searchParams.set('cloudshell', 'true');
  if (normalized.region) url.searchParams.set('region', normalized.region);
  return url.toString();
}

module.exports = {
  DEFAULT_CONFIG,
  normalizeConfig,
  validateConfig,
  buildStartUrl,
};
