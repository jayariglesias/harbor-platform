import { visibleDistros } from './display.js';
import { state } from './state.js';

export function selectedTarget() {
  if (state.selected === 'windows') {
    return 'windows';
  }
  const distros = visibleDistros(state.data?.distros || [], '');
  if (!distros.length) {
    return 'windows';
  }
  if (
    state.selected &&
    !distros.some((distro) => distro.name === state.selected)
  ) {
    return (
      distros.find((distro) => distro.isDefault)?.name ||
      distros[0]?.name ||
      'windows'
    );
  }
  return (
    distros.find((distro) => distro.name === state.selected)?.name ||
    distros.find((distro) => distro.isDefault)?.name ||
    distros[0]?.name ||
    'windows'
  );
}

export function persistSelected() {
  if (state.selected) {
    localStorage.setItem('harbor.selected', state.selected);
  }
}

export function distroRunnable(distro) {
  return Boolean(distro && distro.state === 'Running' && !distro.isSystem);
}

export function selectedDistro() {
  const distros = state.data?.distros || [];
  const target = selectedTarget();
  if (target === 'windows') {
    return null;
  }
  return distros.find((distro) => distro.name === target) || null;
}
