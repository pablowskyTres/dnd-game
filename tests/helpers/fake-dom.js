// DOM falso mínimo para las pruebas de la interfaz: solo lo que usan src/ui/*.js.

export class FakeText {
  constructor(text) {
    this.nodeType = 3;
    this.data = String(text);
  }
  get textContent() {
    return this.data;
  }
}

export class FakeElement {
  constructor(tagName) {
    this.nodeType = 1;
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.attributes = {};
    this.listeners = {};
    this.style = {};
    this.className = '';
    this.value = '';
    this.disabled = false;
    this.files = [];
    this.html = null;
  }

  get classList() {
    const el = this;
    const list = () => el.className.split(/\s+/).filter(Boolean);
    return {
      add: (c) => { if (!list().includes(c)) el.className = [...list(), c].join(' '); },
      remove: (c) => { el.className = list().filter((x) => x !== c).join(' '); },
      contains: (c) => list().includes(c),
      toggle: (c) => (list().includes(c) ? this.remove(c) : this.add(c)),
    };
  }

  appendChild(child) {
    this.children.push(child);
    child.parent = this;
    return child;
  }

  removeChild(child) {
    this.children = this.children.filter((c) => c !== child);
    return child;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  getAttribute(name) {
    return name in this.attributes ? this.attributes[name] : null;
  }

  addEventListener(type, fn) {
    (this.listeners[type] ??= []).push(fn);
  }

  dispatch(type) {
    for (const fn of this.listeners[type] ?? []) fn({ type, target: this });
  }

  click() {
    if (!this.disabled) this.dispatch('click');
  }

  set textContent(value) {
    this.children = value ? [new FakeText(value)] : [];
    this.html = null;
  }

  get textContent() {
    return this.children.map((c) => c.textContent).join('');
  }

  set innerHTML(value) {
    this.children = [];
    this.html = String(value);
  }

  get innerHTML() {
    return this.html ?? '';
  }
}

export class FakeDocument {
  constructor() {
    this.body = new FakeElement('body');
  }
  createElement(tag) {
    return new FakeElement(tag);
  }
  createTextNode(text) {
    return new FakeText(text);
  }
}

export function walk(node, visit) {
  if (node.nodeType === 1) {
    visit(node);
    for (const c of node.children) walk(c, visit);
  }
}

export function findAll(root, pred) {
  const out = [];
  walk(root, (n) => { if (pred(n)) out.push(n); });
  return out;
}

export const buttons = (root) => findAll(root, (n) => n.tagName === 'BUTTON');
export const textOf = (root) => root.textContent;
export const svgCount = (root) => findAll(root, (n) => n.html && n.html.startsWith('<svg')).length;

const labels = (b) => [b.textContent, b.attributes['aria-label'] ?? ''];

/** Busca un botón por texto o aria-label. Las cadenas prefieren coincidencia exacta, luego por el principio, luego parcial. */
function locate(root, label) {
  const all = buttons(root);
  if (label instanceof RegExp) return all.find((b) => labels(b).some((l) => label.test(l)));
  return all.find((b) => labels(b).includes(label))
    ?? all.find((b) => labels(b).some((l) => l.startsWith(label)))
    ?? all.find((b) => labels(b).some((l) => l.includes(label)));
}

/** Primer botón que coincide (texto o RegExp). Lanza si no existe. */
export function findButton(root, label) {
  const found = locate(root, label);
  if (!found) throw new Error(`No hay botón "${label}". Botones: ${buttons(root).map((b) => b.textContent).join(' | ')}`);
  return found;
}

export const hasButton = (root, label) => !!locate(root, label);

export function click(root, label) {
  const b = findButton(root, label);
  if (b.disabled) throw new Error(`El botón "${label}" está desactivado`);
  b.click();
}

export function typeInto(input, text) {
  input.value = text;
  input.dispatch('input');
}

export const input = (root) => findAll(root, (n) => n.tagName === 'INPUT')[0];
