export function setRefreshScanning(scanning) {
  const refreshed = document.getElementById('refreshed');
  if (!refreshed) {
    return;
  }
  if (scanning) {
    refreshed.innerHTML =
      'Scanning<span class="scan-dots" aria-hidden="true"><span>.</span><span>.</span><span>.</span></span>';
    return;
  }
  if (refreshed.textContent.startsWith('Scanning')) {
    refreshed.textContent = '';
  }
}
