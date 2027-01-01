// Muestra retratos en el DOM: imagen del usuario o SVG generado (ver src/portraits/provider.js).

import { h, clear } from './dom.js';
import { getData } from '../engine/data.js';
import { createRng, hashSeed } from '../engine/rng.js';
import { randomAppearance } from '../portraits/generator.js';
import { resolvePortrait, resolvePortraitAsync, listProviders } from '../portraits/provider.js';

/** Dibuja `result` ({type:'image', src} o {type:'svg', markup}) dentro de `container`. */
export function renderPortrait(container, result, { alt = '' } = {}) {
  clear(container);
  if (result.type === 'image') container.appendChild(h('img', { src: result.src, alt, width: 128, height: 128, loading: 'lazy' }));
  else container.innerHTML = result.markup;
  return container;
}

/**
 * Nodo de retrato de una entidad (jugador, compañero, PNJ, enemigo). Si hay proveedores
 * asíncronos registrados, sustituye el retrato cuando llegue su resultado.
 */
export function portraitNode(entity, manifest, { cls = '', extra = {} } = {}) {
  const box = h('div', { class: `portrait ${cls}`.trim() });
  renderPortrait(box, resolvePortrait(entity, manifest, extra), { alt: entity?.name ?? '' });
  if (listProviders().length) {
    resolvePortraitAsync(entity, manifest, extra).then((r) => renderPortrait(box, r, { alt: entity?.name ?? '' }), () => {});
  }
  return box;
}

/** Entidad de retrato de un combatiente (jugador, compañero o enemigo). */
export function combatantEntity(c, player, state) {
  if (c.kind === 'player') return { id: 'player', name: c.name, appearance: c.appearance ?? player.appearance, speciesId: player.speciesId, classId: player.classId, portrait: player.portrait };
  if (c.kind === 'companion') {
    return { id: `companion:${c.companionId}`, name: c.name, appearance: c.appearance, animal: c.animal, portraitKind: c.animal ? 'animal' : 'humanoid', portraitSeed: c.portraitSeed };
  }
  const def = getData().enemies[c.enemyId] ?? {};
  const stored = state?.portraits?.[c.id];
  return {
    id: `enemy:${c.id}`, name: c.name, appearance: stored?.appearance ?? def.appearance ?? null, portrait: def.portrait ?? null,
    portraitSeed: stored?.seed ?? def.portraitSeed, animal: def.animal, portraitKind: def.portraitKind ?? 'humanoid',
    speciesId: stored?.speciesId ?? def.speciesId,
  };
}

/**
 * Garantiza un aspecto estable para los enemigos humanoides sin aspecto propio o repetidos
 * (trasgo 2, trasgo 3...). La semilla sale del RNG de la partida y se guarda en `state.portraits`,
 * así el retrato es el mismo al recargar la partida. Devuelve el mismo estado si no hay nada que añadir.
 */
export function ensureCombatPortraits(state) {
  if (!state.combat) return state;
  const defs = getData().enemies;
  let next = state;
  for (const c of state.combat.combatants) {
    if (c.kind !== 'enemy' || state.portraits?.[c.id]) continue;
    const def = defs[c.enemyId];
    if (!def || def.portraitKind === 'animal') continue;
    const instance = Number(/_(\d+)$/.exec(c.id)?.[1] ?? 1);
    if (def.appearance && instance === 1) continue;
    const rng = createRng(hashSeed(`${c.id}:${state.rng}`));
    const seed = `${c.enemyId}-${rng.int(1, 999999)}`;
    const speciesId = def.speciesId ?? 'human';
    if (next === state) next = { ...state, portraits: { ...(state.portraits ?? {}) } };
    next.portraits[c.id] = { seed, speciesId, appearance: randomAppearance(seed, speciesId) };
  }
  return next;
}
