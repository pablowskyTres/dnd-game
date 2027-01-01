// Widget de dados: muestra las tiradas estructuradas del motor ({type, label, expr, rolls, ...})
// con una animación corta que respeta prefers-reduced-motion.

import { h } from './dom.js';
import { t } from './i18n.js';

export function prefersReducedMotion(scope = globalThis) {
  try {
    return typeof scope.matchMedia === 'function' && !!scope.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

const shortExpr = (expr) => String(expr ?? '1d20').replace(/^1d/, 'd');
const signed = (n) => (n >= 0 ? `+ ${n}` : `- ${Math.abs(n)}`);

/** Texto de una tirada: "d20 (14) + 5 = 19 vs CA 13: Impacto". */
export function formatRoll(entry) {
  const mod = entry.modifier ? ` ${signed(entry.modifier)}` : '';
  const shown = entry.natural !== undefined ? String(entry.natural) : (entry.rolls ?? []).join(', ');
  const extra = (entry.rolls?.length ?? 0) > 1 && entry.natural !== undefined ? ` [${entry.rolls.join(', ')}]` : '';
  const base = `${shortExpr(entry.expr)} (${shown})${extra}${mod} = ${entry.total}`;
  switch (entry.type) {
    case 'attack': {
      const result = entry.crit ? t('ui.critico') : entry.hit ? t('ui.impacto') : t('ui.fallo_ataque');
      const dmg = entry.hit ? ` · ${t('ui.dano')} ${entry.damage}` : '';
      return `${base} vs ${t('ui.ca', { ac: entry.ac })}: ${result}${dmg}`;
    }
    case 'check':
    case 'flee':
      return `${base} vs ${t('ui.cd')} ${entry.dc}: ${entry.success ? t('ui.exito') : t('ui.fallo')}`;
    case 'heal':
      return `${base} (${t('ui.cura')} ${entry.healed ?? entry.total})`;
    case 'initiative':
      return `${t('ui.iniciativa')}: ${base}`;
    case 'damage':
      return `${t('ui.dano')} ${entry.damage}`;
    default:
      return base;
  }
}

/** Clase CSS según el resultado de la tirada. */
export function rollOutcome(entry) {
  if (entry.type === 'attack') return entry.crit ? 'crit' : entry.hit ? 'ok' : 'bad';
  if (entry.type === 'check' || entry.type === 'flee') return entry.success ? 'ok' : 'bad';
  return 'neutral';
}

/**
 * Crea el nodo de una tirada. Con `animate` el dado recorre unos valores antes de mostrar el resultado
 * (solo si hay temporizador disponible y no se pidió reducir el movimiento).
 */
export function renderRoll(entry, { animate = false, schedule = globalThis.setTimeout, reduced = prefersReducedMotion() } = {}) {
  const sides = Number(/d(\d+)/.exec(entry.expr ?? '1d20')?.[1] ?? 20);
  const final = entry.natural ?? entry.rolls?.[0] ?? entry.total;
  const die = h('span', { class: `die d${sides}`, 'aria-hidden': 'true' }, final);
  const node = h('div', { class: `roll ${rollOutcome(entry)}`, role: 'listitem' },
    die,
    h('span', { class: 'roll-text' }, entry.label ? `${entry.label}: ${formatRoll(entry)}` : formatRoll(entry)));
  if (animate && !reduced && typeof schedule === 'function' && typeof entry.natural === 'number') {
    node.className += ' rolling';
    let face = (entry.total * 7) % sides;
    let step = 0;
    const tick = () => {
      step += 1;
      face = (face * 5 + 3) % sides;
      die.textContent = String(step >= 6 ? final : face + 1);
      if (step < 6) schedule(tick, 60);
      else node.className = node.className.replace(' rolling', '');
    };
    schedule(tick, 60);
  }
  return node;
}

/** Lista de tiradas. */
export function renderRolls(entries, opts = {}) {
  return h('div', { class: 'rolls', role: 'list' }, entries.filter((e) => e.rolls || e.type === 'damage').map((e) => renderRoll(e, opts)));
}

/** Fila de dados sueltos (p. ej. 4d6 de la creación): los dados descartados salen tachados. */
export function renderDiceRow(rolls, dropped = null, opts = {}) {
  const dropIndex = dropped === null ? -1 : rolls.indexOf(dropped);
  return h('span', { class: 'dice-row' }, rolls.map((n, i) => {
    const die = h('span', { class: `die d6${i === dropIndex ? ' dropped' : ''}${opts.animate && !prefersReducedMotion() ? ' rolling' : ''}` }, n);
    return die;
  }));
}
