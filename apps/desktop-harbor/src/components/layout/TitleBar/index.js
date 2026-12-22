import { escapeHtml } from '../../../lib/html.js';

let openMenuId = '';
let lastModel = '';

function menusRoot() {
  return document.getElementById('titlebarMenus');
}

function closeMenus() {
  openMenuId = '';
  const root = menusRoot();
  if (!root) {
    return;
  }
  root.querySelectorAll('.titlebar-menu').forEach((menu) => {
    menu.classList.remove('open');
  });
}

function renderItems(items) {
  return items
    .map((entry) => {
      if (entry.type === 'separator') {
        return '<div class="titlebar-separator" role="separator"></div>';
      }
      return `
        <button
          class="titlebar-item"
          type="button"
          data-menu-command="${escapeHtml(entry.command)}"
          ${entry.enabled === false ? 'disabled' : ''}
        >
          <span>${escapeHtml(entry.label)}</span>
          <small>${escapeHtml(entry.accelerator || '')}</small>
        </button>
      `;
    })
    .join('');
}

function renderTitleBar(model) {
  const root = menusRoot();
  if (!root || !Array.isArray(model)) {
    return;
  }
  const serialized = JSON.stringify(model);
  if (serialized === lastModel && root.childElementCount) {
    renderTitleBarOpenState();
    return;
  }
  lastModel = serialized;
  root.innerHTML = model
    .map(
      (menu) => `
        <div class="titlebar-menu ${menu.id === openMenuId ? 'open' : ''}" data-menu-id="${escapeHtml(menu.id)}">
          <button class="titlebar-label" type="button" data-menu-label="${escapeHtml(menu.id)}">${escapeHtml(menu.label)}</button>
          <div class="titlebar-dropdown" role="menu">${renderItems(menu.items || [])}</div>
        </div>
      `,
    )
    .join('');
}

export function bindTitleBar() {
  const bar = document.getElementById('titlebar');
  if (!bar || bar.dataset.bound === 'true') {
    return;
  }
  bar.dataset.bound = 'true';

  bar.addEventListener('click', (event) => {
    const label = event.target.closest('[data-menu-label]');
    if (label) {
      const id = label.dataset.menuLabel;
      openMenuId = openMenuId === id ? '' : id;
      renderTitleBarOpenState();
      return;
    }
    const item = event.target.closest('[data-menu-command]');
    if (!item || item.disabled) {
      return;
    }
    closeMenus();
    window.harborPlatform.menu.run(item.dataset.menuCommand);
  });

  bar.addEventListener('mouseover', (event) => {
    if (!openMenuId) {
      return;
    }
    const label = event.target.closest('[data-menu-label]');
    if (!label) {
      return;
    }
    openMenuId = label.dataset.menuLabel;
    renderTitleBarOpenState();
  });

  document.addEventListener('click', (event) => {
    if (!event.target.closest('#titlebar')) {
      closeMenus();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeMenus();
    }
  });

  window.harborPlatform.menu.onModel((model) => {
    renderTitleBar(model);
  });
  window.harborPlatform.menu.getModel().then((model) => {
    renderTitleBar(model);
  });
}

function renderTitleBarOpenState() {
  const root = menusRoot();
  if (!root) {
    return;
  }
  root.querySelectorAll('.titlebar-menu').forEach((menu) => {
    menu.classList.toggle('open', menu.dataset.menuId === openMenuId);
  });
}
