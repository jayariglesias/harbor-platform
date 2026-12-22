import { escapeHtml } from '../../../lib/html.js';

export function Stat(label, value, mono) {
  return `<article class="stat"><span>${escapeHtml(label)}</span><strong class="${mono ? 'mono' : ''}">${escapeHtml(value)}</strong></article>`;
}
