// Creación de personajes (SRD 5.2). El personaje es un objeto JSON plano.

import { getData } from './data.js';
import { createRng, hashSeed } from './rng.js';
import {
  ABILITIES, STANDARD_ARRAY, POINT_BUY_BUDGET, POINT_BUY_MIN, POINT_BUY_MAX, POINT_BUY_COSTS,
  abilityModifier, validatePointBuy, validateStandardArray, skillBonus,
} from './rules.js';
import { equip, recomputeDerived, getItemDef, getAttackProfile } from './inventory.js';

export const CREATION_STEPS = ['name', 'species', 'class', 'background', 'abilities', 'skills', 'equipment', 'companion', 'appearance', 'confirm'];
export const ABILITY_METHODS = ['pointbuy', 'standard', 'roll'];
export const NAME_MAX_LENGTH = 30;

/** Valores permitidos del objeto `appearance` (lo usan el asistente y el generador de retratos). */
export const APPEARANCE_SCHEMA = {
  skin: ['pale', 'fair', 'tan', 'brown', 'dark', 'deep'],
  hair: ['short', 'long', 'bald', 'curly', 'braid', 'mohawk', 'ponytail'],
  hairColor: ['black', 'brown', 'blonde', 'red', 'white', 'gray', 'blue'],
  eyes: ['brown', 'blue', 'green', 'gray', 'amber', 'violet'],
  accessory: ['none', 'hood', 'helmet', 'circlet', 'hat', 'earring', 'scarf'],
  build: ['slim', 'average', 'stocky'],
  beard: ['none', 'stubble', 'short', 'long'],
  scar: ['none', 'cheek', 'eye'],
};

/** Códigos de error de validateCharacterDraft (cada uno tiene `error.<código>` en i18n). */
export const DRAFT_ERROR_CODES = [
  'nombre_requerido', 'nombre_demasiado_largo', 'especie_invalida', 'clase_invalida', 'trasfondo_invalido',
  'metodo_invalido', 'puntuaciones_invalidas', 'bonificacion_invalida', 'habilidades_invalidas', 'habilidad_duplicada',
  'equipo_invalido', 'companero_invalido', 'apariencia_invalida',
];

export function randomAppearance(seed) {
  const rng = createRng(typeof seed === 'string' ? hashSeed(seed) : seed);
  const out = {};
  for (const key of Object.keys(APPEARANCE_SCHEMA)) out[key] = rng.pick(APPEARANCE_SCHEMA[key]);
  return out;
}

export function validateAppearance(appearance) {
  if (!appearance || typeof appearance !== 'object') return false;
  return Object.entries(APPEARANCE_SCHEMA).every(([k, list]) => list.includes(appearance[k]));
}

function defaultBonus(bg) {
  return { plus2: bg.abilityOptions[0], plus1: bg.abilityOptions[1] };
}

function validateBackgroundBonus(bg, bonus) {
  if (bonus === undefined || bonus === null) return true;
  if (bonus.all === true) return true;
  return bg.abilityOptions.includes(bonus.plus2) && bg.abilityOptions.includes(bonus.plus1) && bonus.plus1 !== bonus.plus2;
}

/** Devuelve la lista de códigos de error del borrador (vacía si es válido). */
export function validateCharacterDraft(draft) {
  const data = getData();
  const errors = [];
  const name = typeof draft?.name === 'string' ? draft.name.trim() : '';
  if (!name) errors.push('nombre_requerido');
  else if (name.length > NAME_MAX_LENGTH) errors.push('nombre_demasiado_largo');
  const cls = data.classes[draft?.classId];
  const bg = data.backgrounds[draft?.backgroundId];
  if (!data.species[draft?.speciesId]) errors.push('especie_invalida');
  if (!cls) errors.push('clase_invalida');
  if (!bg) errors.push('trasfondo_invalido');

  const method = draft?.abilityMethod;
  if (!ABILITY_METHODS.includes(method)) errors.push('metodo_invalido');
  else {
    const scores = draft.abilityScores;
    let ok = !!scores;
    if (ok && method === 'pointbuy') ok = validatePointBuy(scores).valid;
    else if (ok && method === 'standard') ok = validateStandardArray(scores);
    else if (ok) ok = ABILITIES.every((ab) => Number.isInteger(scores[ab]) && scores[ab] >= 3 && scores[ab] <= 18);
    if (!ok) errors.push('puntuaciones_invalidas');
  }
  if (bg && !validateBackgroundBonus(bg, draft.backgroundBonus)) errors.push('bonificacion_invalida');

  if (cls) {
    const choices = draft.skillChoices ?? [];
    const { count, options } = cls.skillChoices;
    if (!Array.isArray(choices) || choices.length !== count || new Set(choices).size !== count || !choices.every((s) => options.includes(s))) {
      errors.push('habilidades_invalidas');
    } else if (bg && choices.some((s) => bg.skills.includes(s))) {
      errors.push('habilidad_duplicada');
    }
    if (!cls.equipmentOptions.some((o) => o.id === draft.equipmentChoice)) errors.push('equipo_invalido');
  }
  if (draft?.companionId && !data.companions[draft.companionId]) errors.push('companero_invalido');
  if (draft?.appearance !== undefined && draft.appearance !== null && !validateAppearance(draft.appearance)) errors.push('apariencia_invalida');
  return errors;
}

/**
 * Opciones de cada paso del asistente de creación por texto.
 * `draft` permite adaptar las opciones (por ejemplo, las habilidades dependen de clase y trasfondo).
 */
export function describeChoices(stepId, draft = {}) {
  const data = getData();
  const list = (key) => data.lists[key].map((o) => ({ id: o.id, name: o.name, description: o.description }));
  switch (stepId) {
    case 'name':
      return { id: 'name', type: 'text', maxLength: NAME_MAX_LENGTH };
    case 'species':
      return { id: 'species', type: 'single', options: list('species') };
    case 'class':
      return { id: 'class', type: 'single', options: data.lists.classes.map((c) => ({ id: c.id, name: c.name, description: c.description, hitDie: c.hitDie, primaryAbility: c.primaryAbility })) };
    case 'background':
      return { id: 'background', type: 'single', options: data.lists.backgrounds.map((b) => ({ id: b.id, name: b.name, description: b.description, abilityOptions: b.abilityOptions, skills: b.skills, feat: b.feat })) };
    case 'abilities':
      return {
        id: 'abilities', type: 'abilities', abilities: ABILITIES,
        methods: [
          { id: 'pointbuy', budget: POINT_BUY_BUDGET, min: POINT_BUY_MIN, max: POINT_BUY_MAX, costs: POINT_BUY_COSTS },
          { id: 'standard', values: STANDARD_ARRAY },
          { id: 'roll', dice: '4d6', dropLowest: true },
        ],
        backgroundBonus: draft.backgroundId && data.backgrounds[draft.backgroundId]
          ? { options: data.backgrounds[draft.backgroundId].abilityOptions, default: defaultBonus(data.backgrounds[draft.backgroundId]) }
          : null,
      };
    case 'skills': {
      const cls = data.classes[draft.classId];
      const bg = data.backgrounds[draft.backgroundId];
      if (!cls) return { id: 'skills', type: 'multi', count: 0, options: [], fixed: [] };
      const fixed = bg ? bg.skills : [];
      return {
        id: 'skills', type: 'multi', count: cls.skillChoices.count, fixed,
        options: cls.skillChoices.options.filter((s) => !fixed.includes(s)).map((s) => ({ id: s, name: data.skills[s].name, ability: data.skills[s].ability })),
      };
    }
    case 'equipment': {
      const cls = data.classes[draft.classId];
      return {
        id: 'equipment', type: 'single',
        options: cls ? cls.equipmentOptions.map((o) => ({ id: o.id, items: o.items, gp: o.gp })) : [],
      };
    }
    case 'companion': {
      const opts = data.lists.companions.map((c) => ({ id: c.id, name: c.name, kind: c.kind, description: c.description }));
      return { id: 'companion', type: 'single', optional: true, options: opts };
    }
    case 'appearance':
      return { id: 'appearance', type: 'appearance', schema: APPEARANCE_SCHEMA };
    case 'confirm':
      return { id: 'confirm', type: 'confirm' };
    default:
      throw new Error(`Paso de creación desconocido: ${stepId}`);
  }
}

function pushItem(inventory, id, qty) {
  const e = inventory.find((i) => i.id === id);
  if (e) e.qty += qty;
  else inventory.push({ id, qty });
}

function expectedDamage(expr) {
  const m = /^(\d+)d(\d+)(?:([+-])(\d+))?$/.exec(expr);
  if (!m) return parseInt(expr, 10) || 0;
  return parseInt(m[1], 10) * (parseInt(m[2], 10) + 1) / 2 + (m[3] ? (m[3] === '-' ? -1 : 1) * parseInt(m[4], 10) : 0);
}

function autoEquip(character) {
  const data = getData();
  const cls = data.classes[character.classId];
  let c = character;
  const ids = c.inventory.map((e) => e.id);
  const defs = ids.map((id) => getItemDef(id));
  const allowed = (d) => (d.kind === 'armor' && cls.armorProf.includes(d.category)) || (d.kind === 'shield' && cls.armorProf.includes('shield'));

  // Armadura: la que dé mayor CA entre las que domina.
  let bestAc = c.ac;
  let bestArmor = null;
  for (const d of defs.filter((d) => d.kind === 'armor' && allowed(d))) {
    const r = equip(c, d.id, 'armor');
    if (r.ok && r.character.ac > bestAc) { bestAc = r.character.ac; bestArmor = d.id; }
  }
  if (bestArmor) c = equip(c, bestArmor, 'armor').character;

  const shield = defs.find((d) => d.kind === 'shield' && allowed(d));
  // Arma principal: mayor daño esperado; sin dos manos si hay escudo.
  let bestWeapon = null;
  let bestScore = -1;
  for (const d of defs.filter((d) => d.kind === 'weapon')) {
    if (shield && d.properties.includes('two-handed')) continue;
    const r = equip(c, d.id, 'mainHand');
    if (!r.ok) continue;
    const p = getAttackProfile(r.character);
    if (!p.proficient) continue;
    const score = expectedDamage(p.damage) + p.attackBonus * 0.5 + (p.ranged ? -0.25 : 0);
    if (score > bestScore) { bestScore = score; bestWeapon = d.id; }
  }
  if (bestWeapon) c = equip(c, bestWeapon, 'mainHand').character;
  if (shield) {
    const r = equip(c, shield.id, 'offHand');
    if (r.ok) c = r.character;
  }
  return c;
}

/** Crea un personaje de nivel 1. Lanza un Error con los códigos si el borrador es inválido. */
export function createCharacter(draft) {
  const data = getData();
  const errors = validateCharacterDraft(draft);
  if (errors.length) {
    const err = new Error(`Borrador de personaje inválido: ${errors.join(', ')}`);
    err.codes = errors;
    throw err;
  }
  const cls = data.classes[draft.classId];
  const species = data.species[draft.speciesId];
  const bg = data.backgrounds[draft.backgroundId];
  const name = draft.name.trim();

  const scores = {};
  for (const ab of ABILITIES) scores[ab] = draft.abilityScores[ab];
  const bonus = draft.backgroundBonus ?? defaultBonus(bg);
  if (bonus.all) for (const ab of bg.abilityOptions) scores[ab] += 1;
  else { scores[bonus.plus2] += 2; scores[bonus.plus1] += 1; }
  for (const ab of ABILITIES) scores[ab] = Math.min(20, scores[ab]);

  const traits = species.traits.map((t) => ({ id: t.id, name: t.name }));
  const effects = species.traits.map((t) => t.effect ?? {});
  const extraHp = effects.reduce((n, e) => n + (e.extraHpPerLevel ?? 0), 0);
  const conMod = abilityModifier(scores.con);
  const maxHp = Math.max(1, cls.hitDie + conMod + extraHp);

  const option = cls.equipmentOptions.find((o) => o.id === draft.equipmentChoice);
  const inventory = [];
  for (const it of option.items) pushItem(inventory, it.id, it.qty);
  for (const it of bg.gear) pushItem(inventory, it.id, it.qty);

  const portraitSeed = draft.portraitSeed ?? `${name}-${hashSeed(name + draft.classId + draft.speciesId)}`;
  const appearance = draft.appearance ? { ...draft.appearance } : randomAppearance(portraitSeed);

  let character = {
    name,
    classId: cls.id,
    speciesId: species.id,
    backgroundId: bg.id,
    level: 1,
    xp: 0,
    abilityScores: scores,
    hitDie: cls.hitDie,
    maxHp,
    hp: maxHp,
    ac: 10,
    proficiencyBonus: 2,
    speed: species.speed,
    size: species.size,
    saveProficiencies: [...cls.saves],
    skillProficiencies: [...new Set([...bg.skills, ...draft.skillChoices])],
    inventory,
    cp: (option.gp + bg.gp) * 100,
    equipped: { mainHand: null, offHand: null, armor: null },
    abilities: cls.abilities.filter((a) => a.minLevel <= 1).map((a) => ({ id: a.id, uses: a.uses, maxUses: a.uses })),
    features: [...(cls.features['1'] ?? []), ...traits.map((t) => t.name)],
    feat: bg.feat,
    traits,
    resistances: effects.map((e) => e.resistance).filter(Boolean),
    darkvision: Math.max(0, ...effects.map((e) => e.darkvision ?? 0)),
    pendingChoices: [],
    companionId: draft.companionId ?? null,
    appearance,
    portraitSeed,
    portrait: null,
  };
  recomputeDerived(character);
  character = autoEquip(character);
  return character;
}

/** Bonificadores de salvación: {str: {proficient, bonus}, ...}. */
export function getSaves(character) {
  const out = {};
  for (const ab of ABILITIES) out[ab] = { proficient: character.saveProficiencies.includes(ab), bonus: skillBonus(character, `save:${ab}`) };
  return out;
}

/** Bonificadores de las 18 habilidades: {id: {ability, proficient, bonus}}. */
export function getSkills(character) {
  const out = {};
  for (const s of getData().lists.skills) {
    out[s.id] = { ability: s.ability, proficient: character.skillProficiencies.includes(s.id), bonus: skillBonus(character, s.id) };
  }
  return out;
}
