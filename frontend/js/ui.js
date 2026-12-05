const icons = {
  scan: 'M4 8V4h4m8 0h4v4m0 8v4h-4m-8 0H4v-4m4-4h8m-4-4v8', arrow: 'M4 12h15m-6-6 6 6-6 6',
  back: 'M20 12H5m6 6-6-6 6-6', play: 'M8 5v14l12-7z', pause: 'M9 5v14m6-14v14', shield: 'M12 22s7-3 7-9V5l-7-3-7 3v8c0 6 7 9 7 9zm-3-10 2 2 4-4',
  briefcase: 'M8 7V4h8v3M3 7h18v13H3zm0 6h18m-11 0v2h4v-2', alert: 'M12 3 2 20h20zm0 6v4m0 3v1',
  wallet: 'M3 6h16v14H3zm16 5h3v5h-7v-5zm-3 2h.01', compare: 'M4 7h14l-3-3m3 3-3 3m5 7H6l3-3m-3 3 3 3',
  message: 'M3 4h18v13H9l-6 4zm4 5h10m-10 4h7', mail: 'M3 5h18v14H3zm0 1 9 7 9-7',
  phone: 'M4 3h4l2 5-3 2c1 3 3 5 6 6l2-3 5 2v4c-8 4-20-8-16-16z',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0zm-20 0h20m-10-10c5 5 5 15 0 20-5-5-5-15 0-20z',
  megaphone: 'M3 10v5h4l3 5h3l-2-5h2l7 4V5l-7 5z', video: 'M3 5h12v14H3zm12 5 6-4v12l-6-4',
  upload: 'M12 16V4m-4 4 4-4 4 4M4 15v5h16v-5', lock: 'M5 10h14v11H5zm3 0V7a4 4 0 0 1 8 0v3m-4 5v2',
  layers: 'm12 3 9 5-9 5-9-5zm-9 9 9 5 9-5m-18 4 9 5 9-5', plus: 'M12 5v14M5 12h14',
  file: 'M5 3h9l5 5v13H5zm9 0v5h5M8 13h8m-8 4h8', external: 'M13 4h7v7m0-7-9 9m6 1v6H4V7h6',
  graph: 'M6 8h.01m12 0h.01m-6 12h.01M8 8h8m-9 2 4 8m6-8-4 8M8 8a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm12 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm-6 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
};

export function paintIcons(root = document) {
  for (const placeholder of root.querySelectorAll('[data-icon]:empty')) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    for (const [name, value] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.75', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) {
      svg.setAttribute(name, value);
    }
    const path = document.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('d', icons[placeholder.dataset.icon] ?? '');
    svg.append(path);
    placeholder.append(svg);
  }
}

export const $ = id => document.getElementById(id);
export const array = value => Array.isArray(value) ? value.filter(item => item != null) : [];
export const human = value => String(value ?? '').replaceAll('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase());

export function h(tag, options = {}, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(options)) {
    if (value != null) element.setAttribute(name, value);
  }
  for (const child of children.flat(Infinity)) {
    if (child != null) element.append(child);
  }
  return element;
}

const labels = {
  low_observed_risk: 'Low observed risk', low_risk: 'Low observed risk', high_risk: 'High observed risk',
  insufficient_evidence: 'Insufficient evidence', independently_supported: 'Independently supported',
  unverified: 'Unverified', unknown: 'Unknown', suspicious: 'Suspicious', contradicted: 'Contradicted',
  not_applicable: 'Not applicable', medium: 'Medium severity', high: 'High severity', low: 'Low severity',
};
export const label = key => labels[key] || human(key);

export function badge(key) {
  const tone = { high_risk: 'danger', high: 'danger', contradicted: 'danger', suspicious: 'warning', medium: 'warning', low_observed_risk: 'success', low_risk: 'success', independently_supported: 'success' }[key];
  return h('span', { class: `tag ${tone ?? ''}` }, label(key));
}

export function detail(item) {
  if (typeof item === 'string' || typeof item === 'number') return String(item);
  const name = item?.title ?? item?.label ?? item?.name ?? item?.request ?? item?.field ?? item?.value
    ?? (item?.type ? human(item.type) : null);
  const description = item?.explanation ?? item?.description ?? item?.risk ?? item?.reasoning ?? item?.finding
    ?? item?.text ?? item?.message ?? item?.detail ?? item?.action ?? item?.step ?? item?.excerpt;
  return [...new Set([name, description].filter(value => typeof value === 'string' && value.trim()))].join(' — ');
}

export function list(items, empty) {
  const lines = array(items).map(detail).filter(Boolean);
  if (!lines.length) return empty ? h('p', { class: 'muted' }, empty) : null;
  return h('ul', { class: 'plain-list' }, lines.map(line => h('li', {}, line)));
}

export function safeSource(value) {
  const url = typeof value === 'string' ? value : value?.url ?? value?.uri ?? value?.href;
  try {
    const link = new URL(url);
    if (['https:', 'http:'].includes(link.protocol) && !link.username && !link.password) return link;
  } catch { /* Skip malformed links. */ }
  return null;
}

export function sourceList(items) {
  const sources = array(items).flatMap(item => {
    const link = safeSource(item);
    return link ? [h('li', {}, h('a', { href: link.href, target: '_blank', rel: 'noopener noreferrer' }, item.title ?? item.label ?? link.hostname), ` (${link.hostname})`)] : [];
  });
  return sources.length ? h('ul', { class: 'plain-list' }, sources) : null;
}
