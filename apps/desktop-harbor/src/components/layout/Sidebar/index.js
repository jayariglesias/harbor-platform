import { DistroItem } from '../../common/DistroItem/index.js';
import { hiddenDistroCount, visibleDistros } from '../../../core/display.js';
import { selectedTarget } from '../../../core/selection.js';
import { renderCache, state } from '../../../core/state.js';

function distroMeta(data, listed, distros, filtering) {
  if (!data) {
    return 'Reading…';
  }
  if (filtering) {
    return `${distros.length} of ${listed.length}`;
  }
  if (!listed.length) {
    return 'None';
  }
  const running = listed.filter((distro) => distro.state === 'Running').length;
  return running ? `${running} running` : 'none running';
}

export function renderSidebar() {
  const data = state.data;
  const listed = visibleDistros(data?.distros || [], '');
  const distros = visibleDistros(data?.distros || []);
  const hidden = hiddenDistroCount(data?.distros || []);
  const target = selectedTarget();
  const filtering = Boolean(String(state.distroFilter || '').trim());

  document
    .getElementById('windowsNav')
    .classList.toggle('active', target === 'windows');

  const meta = document.getElementById('sidebarDistroMeta');
  if (meta) {
    meta.textContent = distroMeta(data, listed, distros, filtering);
  }

  const hiddenNote = hidden
    ? `<button class="sidebar-note" data-open-settings type="button">${hidden} hidden · manage list</button>`
    : '';
  const addButton =
    '<button class="sidebar-add" data-add-distro type="button">Add distro</button>';
  const listHtml = distros.length
    ? distros.map((distro) => DistroItem(distro, target)).join('')
    : data
      ? filtering && listed.length
        ? '<p>No distros match this filter.</p>'
        : hidden
          ? '<p>All distros are hidden. Open Settings to show them.</p>'
          : '<p>No WSL distros found. Add one to get started.</p>'
      : '<p>Reading WSL environments…</p>';
  const footHtml = data ? `${hiddenNote}${addButton}` : '';
  const sidebar = `${listHtml}\n${footHtml}`;

  if (sidebar !== renderCache.sidebar) {
    document.getElementById('distroList').innerHTML = listHtml;
    document.getElementById('sidebarFoot').innerHTML = footHtml;
    renderCache.sidebar = sidebar;
  }
}
