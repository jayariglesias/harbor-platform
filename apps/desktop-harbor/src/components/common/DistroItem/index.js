import { distroLabel } from '../../../core/display.js';
import { escapeHtml } from '../../../lib/html.js';

export function DistroItem(distro, activeName) {
  const isActive = distro.name === activeName ? 'active' : '';
  const label = distroLabel(distro);
  const flags = [
    distro.isDefault ? 'default' : '',
    distro.isSystem ? 'system' : '',
    label !== distro.name ? distro.name : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const tone =
    distro.state === 'Running'
      ? 'on'
      : distro.state === 'Installing' || distro.state === 'Uninstalling'
        ? 'wait'
        : '';
  return `<button class="distro ${isActive}" data-select="${escapeHtml(distro.name)}" type="button"><span class="name"><span class="dot ${tone}"></span>${escapeHtml(label)}</span><small>${escapeHtml(distro.state)}${flags ? ' · ' + escapeHtml(flags) : ''}</small></button>`;
}
