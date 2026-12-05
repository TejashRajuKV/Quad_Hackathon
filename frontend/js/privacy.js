import { h } from './ui.js';

const sensitivePatterns = [
  /\b((?:otp|one[\s-]time (?:code|password)|(?:upi |card |atm )?pin)\b[\s:=-]*(?:(?:is|code is)\s+)?)(\d{4,8})(?!\d)/gi,
  /\b((?:password|passcode)\b\s*(?:(?:is\s+)|[:=]\s*))([^\s,;]{4,80})/gi,
  /\b((?:account|a\/c)\s*(?:number|no\.?|#)\s*[:=-]?\s*)(\d(?:[ -]?\d){7,17})(?!\d)/gi,
  /\b((?:cvv|cvc)\b[\s:=-]*(?:is\s+)?)(\d{3,4})(?!\d)/gi,
  /\b((?:aadhaar|aadhar)(?:\s*(?:number|no\.?))?\s*[:=-]?\s*)(\d{4}[ -]?\d{4}[ -]?\d{4})\b/gi,
  /\b((?:pan)\s*(?:card|number|no\.?)?\s*[:=-]?\s*)([A-Z]{5}\d{4}[A-Z])\b/gi,
  /\b((?:card)\s*(?:number|no\.?|#)\s*[:=-]?\s*)(\d(?:[ -]?\d){12,18})(?!\d)/gi
];

export function redactText(text) {
  let count = 0;
  for (const pattern of sensitivePatterns) {
    text = text.replace(pattern, (_match, label) => {
      count++;
      return label + '[redacted]';
    });
  }
  return { text, count };
}

export function maskScreenshot(image, replace) {
  const rows = [['Left', '0'], ['Top', '0'], ['Width', '20'], ['Height', '20']];
  const fields = rows.map(([name, initial]) =>
    h('input', { type: 'number', min: '0', max: '100', value: initial, 'aria-label': name + ' percentage' }));
  const mask = h('div', { class: 'redaction-mask', 'aria-hidden': 'true', hidden: '' });
  const stage = h('div', { class: 'redaction-stage' }, image, mask);
  const summary = h('p', { class: 'muted', role: 'status' });
  const add = h('button', { type: 'button', class: 'button small secondary' }, 'Add mask');
  const apply = h('button', { type: 'button', class: 'button small primary', disabled: '' }, 'Save masked copy');
  const undo = h('button', { type: 'button', class: 'button small secondary', disabled: '' }, 'Undo last mask');
  const masks = [];
  function box() {
    if (fields.some((field) => !field.value || !field.validity.valid)) return null;
    const [x, y, w, height] = fields.map((field) => field.valueAsNumber);
    return w > 0 && height > 0 && x + w <= 100 && y + height <= 100 ? { x, y, w, height } : null;
  }
  function position(node, { x, y, w, height }) {
    Object.assign(node.style, { left: x + '%', top: y + '%', width: w + '%', height: height + '%' });
  }
  function update() {
    const current = box();
    mask.hidden = !current;
    if (current) position(mask, current);
    add.disabled = !current;
  }
  for (const field of fields) field.addEventListener('input', update);
  let start;
  const point = (event) => {
    const bounds = stage.getBoundingClientRect();
    return [((event.clientX - bounds.left) / bounds.width) * 100, ((event.clientY - bounds.top) / bounds.height) * 100]
      .map((value) => Math.round(Math.min(100, Math.max(0, value))));
  };
  stage.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    stage.setPointerCapture(event.pointerId);
    start = point(event);
  });
  stage.addEventListener('pointermove', (event) => {
    if (!start) return;
    const [x, y] = point(event);
    const [x0, y0] = start;
    [Math.min(x, x0), Math.min(y, y0), Math.abs(x - x0), Math.abs(y - y0)]
      .forEach((value, index) => { fields[index].value = value; });
    update();
  });
  for (const event of ['pointerup', 'pointercancel']) stage.addEventListener(event, () => { start = null; });
  add.addEventListener('click', () => {
    const current = box();
    if (!current) return;
    const node = h('div', { class: 'redaction-mask saved', 'aria-hidden': 'true' });
    position(node, current);
    stage.append(node);
    masks.push({ ...current, node });
    apply.disabled = undo.disabled = false;
    summary.textContent = masks.length + ' mask(s) added. Save the copy to replace the upload.';
  });
  undo.addEventListener('click', () => {
    masks.pop()?.node.remove();
    apply.disabled = undo.disabled = !masks.length;
    summary.textContent = masks.length ? masks.length + ' mask(s) remain.' : 'No masks added.';
  });
  apply.addEventListener('click', async () => {
    apply.disabled = true;
    try {
      await image.decode();
      const { naturalWidth: width, naturalHeight: height } = image;
      if (!width || !height || width * height > 16_000_000) throw new Error('This image is too large to mask here. Upload a smaller redacted copy.');
      const canvas = h('canvas', { width, height });
      const context = canvas.getContext('2d', { alpha: false });
      context.drawImage(image, 0, 0);
      context.fillStyle = '#000';
      for (const area of masks) {
        const x = Math.floor(width * area.x / 100);
        const y = Math.floor(height * area.y / 100);
        context.fillRect(x, y, Math.ceil(width * (area.x + area.w) / 100) - x,
          Math.ceil(height * (area.y + area.height) / 100) - y);
      }
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('Could not create a masked copy.');
      if (!stage.isConnected) return;
      replace(blob);
    } catch (error) {
      summary.textContent = error.message;
    } finally {
      apply.disabled = !masks.length;
    }
  });
  update();
  return h('div', { class: 'stack' }, h('p', { class: 'muted' },
    'Drag a mask over private information or set its position and size as percentages. Add each mask, then save the copy.'),
  stage, h('div', { class: 'redaction-controls' }, fields.map((field, index) => h('label', {}, rows[index][0] + ' %', field))),
  h('div', { class: 'actions' }, add, undo, apply), summary);
}
