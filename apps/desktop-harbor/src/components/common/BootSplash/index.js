import { state } from '../../../core/state.js';
import { escapeHtml } from '../../../lib/html.js';

const BOOT_DOTS =
  '<span class="scan-dots" aria-hidden="true"><span>.</span><span>.</span><span>.</span></span>';

function setBootText(text) {
  const bootText = document.getElementById('bootText');
  if (!bootText) {
    return;
  }
  const value = String(text || '');
  if (!/(?:…|\.\.\.)$/.test(value)) {
    bootText.textContent = value;
    return;
  }
  bootText.innerHTML = `${escapeHtml(value.replace(/(?:…|\.\.\.)$/, ''))}${BOOT_DOTS}`;
}

function showBootError(message) {
  setBootText(message || 'Harbor could not read this machine.');
  const retry = document.getElementById('bootRetryBtn');
  if (retry) {
    retry.hidden = false;
  }
}

function setCaptionBackground(color) {
  window.harborPlatform?.titleBar?.setOverlay(color);
}

function showBoot() {
  const retry = document.getElementById('bootRetryBtn');
  if (retry) {
    retry.hidden = true;
  }
  document.body.classList.add('booting');
  const boot = document.getElementById('boot');
  if (boot) {
    boot.hidden = false;
    boot.classList.remove('leaving');
  }
  state.booting = true;
  setCaptionBackground('#0f141c');
}

async function hideBoot() {
  if (!state.booting) {
    return;
  }
  state.booting = false;
  const boot = document.getElementById('boot');
  document.body.classList.remove('booting');
  setCaptionBackground('#121822');
  if (!boot) {
    return;
  }
  boot.classList.add('leaving');
  await new Promise((resolve) => setTimeout(resolve, 220));
  boot.hidden = true;
}

export const BootSplash = {
  hideBoot,
  setBootText,
  showBoot,
  showBootError,
};
