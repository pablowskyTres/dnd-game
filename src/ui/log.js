// Registro narrativo desplazable.

import { h } from './dom.js';
import { renderRoll } from './dice.js';

/** Registro narrativo desplazable (últimas `limit` líneas). */
export function renderLog(app, limit = 12) {
  // Las tiradas nuevas (aún no mostradas) se animan; el resto se dibuja quieto.
  const seen = app.seenLogId;
  const items = app.log.slice(-limit).map((l) => (l.kind === 'roll'
    ? renderRoll(l.entry, { animate: l.id > seen, schedule: app.schedule })
    : h('p', { class: `log-line ${l.kind}` }, l.text)));
  app.seenLogId = app.logId;
  return h('section', { class: 'log', 'aria-live': 'polite' }, items);
}
