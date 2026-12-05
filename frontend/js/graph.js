import { array, badge, h, human } from './ui.js';

export function evidenceGraph(graph, evidence, entities) {
  const nodes = array(graph?.nodes).filter(node => node.id != null);
  if (!nodes.length) return h('p', { class: 'muted' }, 'No evidence relationships are available for this case.');

  const nodeMap = new Map(nodes.map(node => [node.id, node]));
  const evidenceMap = new Map(array(evidence).map(item => [item.id, item]));
  const entityMap = new Map(array(entities).map(item => [item.id, item]));
  const edges = array(graph?.edges).filter(edge => nodeMap.has(edge.source) && nodeMap.has(edge.target));
  const width = 690;
  const rows = Math.ceil(nodes.length / 3);
  const height = Math.max(160, rows * 105 + 38);
  const points = new Map(nodes.map((node, index) => [node.id, { x: 115 + (index % 3) * 230, y: 72 + Math.floor(index / 3) * 105 }]));
  const sheet = h('div', { class: 'graph-sheet', style: `width:${width}px;height:${height}px` });
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('aria-hidden', 'true');
  for (const edge of edges) {
    const start = points.get(edge.source);
    const end = points.get(edge.target);
    const curve = document.createElementNS(svg.namespaceURI, 'path');
    const arch = start.y === end.y ? Math.max(15, start.y - 75) : (start.y + end.y) / 2;
    curve.setAttribute('d', edge.source === edge.target
      ? `M${start.x - 60} ${start.y} C${start.x - 65} ${start.y - 65},${start.x + 65} ${start.y - 65},${start.x + 60} ${start.y}`
      : `M${start.x} ${start.y} C${start.x} ${arch},${end.x} ${arch},${end.x} ${end.y}`);
    curve.dataset.source = edge.source;
    curve.dataset.target = edge.target;
    svg.append(curve);
  }
  sheet.append(svg);
  const details = h('div', { class: 'graph-detail', 'aria-live': 'polite' });
  const buttons = new Map();

  function select(node) {
    for (const [id, button] of buttons) button.setAttribute('aria-pressed', String(id === node.id));
    for (const line of svg.children) {
      line.classList.toggle('active', [line.dataset.source, line.dataset.target].includes(String(node.id)));
    }
    const entity = entityMap.get(node.id);
    const ids = new Set([...array(node.evidenceIds), ...array(entity?.evidenceIds), node.evidenceId, node.id]);
    const linkedItems = [...ids].map(id => evidenceMap.get(id)).filter(Boolean);
    const related = edges.filter(edge => edge.source === node.id || edge.target === node.id);
    details.replaceChildren(h('h3', {}, node.label ?? human(node.type) ?? 'Evidence node'), badge(node.status ?? entity?.status ?? 'unverified'),
      linkedItems.length ? h('ul', { class: 'plain-list' }, linkedItems.map(item => h('li', {}, h('strong', {}, item.name ?? human(item.type)), item.extractedText ? h('p', {}, item.extractedText) : null))) : h('p', { class: 'muted' }, 'No supporting excerpt was provided for this node.'),
      related.length ? h('ul', { class: 'plain-list' }, related.map(edge => {
        const other = nodeMap.get(edge.source === node.id ? edge.target : edge.source);
        return h('li', {}, `${edge.label ?? (human(edge.type ?? edge.relationship) || 'Connected to')} · ${other.label ?? other.id}`);
      })) : null);
  }

  for (const node of nodes) {
    const { x, y } = points.get(node.id);
    const button = h('button', { class: 'graph-node', type: 'button', 'aria-pressed': 'false', style: `left:${x}px;top:${y}px` },
      h('strong', {}, node.label ?? node.id), h('small', {}, human(node.type) || 'Evidence'));
    button.addEventListener('click', () => select(node));
    buttons.set(node.id, button);
    sheet.append(button);
  }
  select(nodes[0]);
  return h('div', { class: 'graph' }, h('p', { class: 'muted' }, 'Select a node to inspect its evidence and connections.'), h('div', { class: 'graph-scroll', tabindex: '0', role: 'region', 'aria-label': 'Scrollable evidence graph' }, sheet), details);
}
