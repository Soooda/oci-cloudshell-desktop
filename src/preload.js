'use strict';

// Sandboxed preload. Runs in the top document AND every iframe
// (nodeIntegrationInSubFrames), in an isolated world. Exposes nothing to the page.

const { ipcRenderer, webFrame } = require('electron');

let cfg = null;
try {
  cfg = ipcRenderer.sendSync('oci-app:frame-config');
} catch (err) {
  console.warn('[oci-app] no frame config:', err);
}

if (cfg) {
  injectCss(cfg);
  warmFonts(cfg.fontFamily);
  if (cfg.terminalOnly) setTerminalOnlyFlag();
  trackTerminalBackground();
  document.addEventListener('DOMContentLoaded', () => {
    // Fallback in case the early injection did not take (no faces registered).
    if (cfg.fontFamily && countFaces(cfg.fontFamily) === 0) injectCss(cfg);
    warmFonts(cfg.fontFamily);
    document.fonts.ready.then(() => {
      const faces = [...document.fonts]
        .filter((f) => f.family.replace(/["']/g, '') === cfg.fontFamily)
        .map((f) => `${f.weight}/${f.style}:${f.status}`);
      // origin + path only: sign-in URLs carry tokens in the query/hash.
      console.debug(`[oci-app] ${location.origin}${location.pathname} font faces: ${faces.join(' ') || 'none'}`);
    });
    if (cfg.autoClick.length) autoClick(cfg.autoClick, cfg.autoClickTimeoutMs);
  });
}

function injectCss({ fontCss, customCss }) {
  for (const css of [fontCss, customCss]) {
    if (!css || !css.trim()) continue;
    try {
      webFrame.insertCSS(css);
    } catch (err) {
      console.warn('[oci-app] insertCSS failed:', err);
    }
  }
}

function countFaces(family) {
  try {
    return [...document.fonts].filter((f) => f.family.replace(/["']/g, '') === family).length;
  } catch {
    return 0;
  }
}

// Load every face before xterm draws: glyphs drawn with the fallback font stay
// cached in xterm's texture atlas until the terminal is recreated.
function warmFonts(family) {
  if (!family || !document.fonts) return;
  for (const spec of ['400 normal', '700 normal', '400 italic', '700 italic']) {
    const [weight, style] = spec.split(' ');
    document.fonts.load(`${style} ${weight} 16px "${family}"`).catch(() => {});
  }
}

// Click each configured selector once, in whichever frame it shows up.
function autoClick(selectors, timeoutMs) {
  const pending = new Set(selectors);
  let scheduled = false;

  const run = () => {
    scheduled = false;
    for (const sel of pending) {
      let el = null;
      try {
        el = document.querySelector(sel);
      } catch {
        console.warn('[oci-app] invalid selector, skipping:', sel);
        pending.delete(sel);
        continue;
      }
      if (el) {
        pending.delete(sel);
        el.click();
      }
    }
    if (pending.size === 0) stop();
  };

  const observer = new MutationObserver(() => {
    if (!scheduled) {
      scheduled = true;
      requestAnimationFrame(run);
    }
  });
  const timer = setTimeout(stop, timeoutMs);
  function stop() {
    observer.disconnect();
    clearTimeout(timer);
  }

  observer.observe(document.documentElement, { childList: true, subtree: true });
  run();
}

function setTerminalOnlyFlag() {
  const apply = () => document.documentElement.setAttribute('data-oci-app-terminal-only', '');
  if (document.documentElement) apply();
  else document.addEventListener('DOMContentLoaded', apply, { once: true });
}

// Terminal Only stretches #embedded-terminal; paint the leftover strip (less
// than one cell) in the terminal's own background colour instead of the UI's.
function trackTerminalBackground() {
  let tries = 0;
  const timer = setInterval(() => {
    const viewport = document.querySelector('#embedded-terminal .xterm-viewport');
    if (viewport) {
      const bg = getComputedStyle(viewport).backgroundColor;
      if (bg && bg !== 'rgba(0, 0, 0, 0)') {
        document.documentElement.style.setProperty('--oci-app-term-bg', bg);
        clearInterval(timer);
      }
    }
    if (++tries > 240) clearInterval(timer); // give up after ~2 minutes
  }, 500);
}
