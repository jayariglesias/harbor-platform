export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

export function row(label, value, mono) {
  const text = escapeHtml(value || '-');
  const shown = mono ? text.replace(/([\\/])/g, '$1<wbr>') : text;
  return `<span>${escapeHtml(label)}</span><div class="${mono ? 'mono' : ''}">${shown}</div>`;
}

export function portRows(ports) {
  if (!ports || !ports.length) {
    return '<tr><td colspan="3" class="muted">none</td></tr>';
  }
  return ports
    .map(
      (port) =>
        `<tr><td class="mono">${escapeHtml(port.port)}</td><td class="mono">${escapeHtml(port.address)}</td><td>${escapeHtml(port.process || '-')}</td></tr>`,
    )
    .join('');
}
