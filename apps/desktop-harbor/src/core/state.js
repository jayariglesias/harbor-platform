export const state = {
  data: null,
  selected: localStorage.getItem('harbor.selected') || '',
  busy: false,
  loading: false,
  booting: true,
  liveLoading: false,
  inspecting: new Set(),
  settings: null,
  lastError: '',
  actionText: '',
  liveGeneration: 0,
  distroFilter: '',
  settingsPage: 'general',
  renderedTarget: '',
};

export const renderCache = {
  sidebar: '',
  inspector: '',
  panelActions: '',
};
