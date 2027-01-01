// Ayudantes mínimos para construir DOM. No toca el DOM al importarse: el documento
// se resuelve al usarlo (en el navegador, globalThis.document; en tests, setDocument).

let injected = null;

export function setDocument(doc) {
  injected = doc;
}

export function getDocument() {
  const doc = injected ?? globalThis.document;
  if (!doc) throw new Error('No hay documento: usa setDocument() fuera del navegador');
  return doc;
}

function appendChild(parent, child) {
  if (child === null || child === undefined || child === false) return;
  if (Array.isArray(child)) {
    for (const c of child) appendChild(parent, c);
    return;
  }
  if (typeof child === 'string' || typeof child === 'number') parent.appendChild(getDocument().createTextNode(String(child)));
  else parent.appendChild(child);
}

/**
 * h('button', {class: 'btn', onclick: fn, disabled: true}, 'Texto', otroNodo)
 * Propiedades: class, html (innerHTML, solo para SVG generado), style (objeto), onclick/oninput/onchange,
 * value, disabled; el resto se guarda como atributo.
 */
export function h(tag, props = {}, ...children) {
  const el = getDocument().createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'html') el.innerHTML = value;
    else if (key === 'style') Object.assign(el.style, value);
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value);
    else if (key === 'value') el.value = value;
    else if (key === 'disabled') {
      el.disabled = true;
      el.setAttribute('disabled', 'disabled');
    } else el.setAttribute(key, value === true ? '' : String(value));
  }
  appendChild(el, children);
  return el;
}

export function clear(el) {
  el.textContent = '';
  return el;
}

export function mount(container, ...nodes) {
  clear(container);
  appendChild(container, nodes);
  return container;
}

/** Botón de acción (objetivo táctil grande; el tamaño lo da el CSS). */
export function button(label, onclick, { class: cls = '', disabled = false, ...rest } = {}) {
  return h('button', { type: 'button', class: `btn ${cls}`.trim(), onclick, disabled, ...rest }, label);
}

/** Barra de progreso accesible. */
export function bar(value, max, cls = 'hp') {
  const pct = max > 0 ? Math.max(0, Math.min(100, Math.round((value / max) * 100))) : 0;
  return h('div', { class: `bar ${cls}`, role: 'progressbar', 'aria-valuenow': value, 'aria-valuemax': max },
    h('div', { class: 'bar-fill', style: { width: `${pct}%` } }));
}
