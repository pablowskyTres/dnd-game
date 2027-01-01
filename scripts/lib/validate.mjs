// Validación de datos del juego: referencias cruzadas, vocabulario de efectos y requisitos,
// banderas, retratos e i18n. Devuelve una lista de errores legibles.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { EFFECT_TYPES, EVENT_KEYS } from '../../src/engine/effects.js';
import { REQUIREMENT_TYPES } from '../../src/engine/requirements.js';
import { COMBAT_EVENT_KEYS } from '../../src/engine/combat.js';
import { DRAFT_ERROR_CODES, validateAppearance } from '../../src/engine/character.js';
import { isValidDice } from '../../src/engine/dice.js';
import { parseCost } from '../../src/engine/economy.js';
import { ABILITIES } from '../../src/engine/rules.js';
import { ROOT } from './node-data.mjs';

const ABILITY_KINDS = ['attack', 'weaponStrike', 'heal', 'buff'];
const ITEM_KINDS = ['weapon', 'armor', 'shield', 'gear', 'consumable', 'quest', 'trinket'];
const ANIMALS = ['wolf', 'hawk', 'mastiff', 'cat'];

export function validateData(raw, { root = ROOT } = {}) {
  const errors = [];
  const err = (msg) => errors.push(msg);
  const list = (key) => (Array.isArray(raw[key]) ? raw[key] : []);
  for (const key of Object.keys(raw)) if (key !== 'progression' && key !== 'i18n' && !Array.isArray(raw[key])) err(`${key}: se esperaba una lista`);

  const idSet = (key) => {
    const set = new Set();
    for (const o of list(key)) {
      if (!o || typeof o.id !== 'string' || !o.id) err(`${key}: entrada sin id`);
      else if (set.has(o.id)) err(`${key}: id duplicado "${o.id}"`);
      else set.add(o.id);
    }
    return set;
  };
  const skills = idSet('skills');
  const classes = idSet('classes');
  const species = idSet('species');
  const backgrounds = idSet('backgrounds');
  const weapons = idSet('weapons');
  const armor = idSet('armor');
  const gear = idSet('gear');
  const locations = idSet('locations');
  const npcs = idSet('npcs');
  const dialogues = idSet('dialogues');
  const quests = idSet('quests');
  const enemies = idSet('enemies');
  const worldItems = idSet('items');
  const companions = idSet('companions');
  const items = new Set([...weapons, ...armor, ...gear, ...worldItems]);
  const questById = Object.fromEntries(list('quests').map((q) => [q.id, q]));

  const setFlags = new Set();
  const usedFlags = new Map();
  const damageTypes = new Set();

  const needItem = (id, where) => { if (!items.has(id)) err(`${where}: objeto inexistente "${id}"`); };
  const needDice = (expr, where) => { if (typeof expr !== 'string' || !isValidDice(expr)) err(`${where}: expresión de dados inválida "${expr}"`); };
  const needSkill = (s, where) => { if (!skills.has(s) && !ABILITIES.includes(s)) err(`${where}: habilidad inexistente "${s}"`); };

  function walkRequirements(reqs, where) {
    if (reqs === undefined) return;
    if (!Array.isArray(reqs)) { err(`${where}: los requisitos deben ser una lista`); return; }
    for (const r of reqs) {
      if (!REQUIREMENT_TYPES.includes(r?.type)) { err(`${where}: requisito desconocido "${r?.type}"`); continue; }
      switch (r.type) {
        case 'hasFlag': case 'notFlag':
          if (typeof r.flag !== 'string') err(`${where}: ${r.type} sin flag`);
          else if (!usedFlags.has(r.flag)) usedFlags.set(r.flag, where);
          break;
        case 'hasItem': needItem(r.id, where); break;
        case 'minLevel': if (!Number.isInteger(r.level)) err(`${where}: minLevel sin nivel`); break;
        case 'questStage':
          if (!questById[r.quest]) err(`${where}: misión inexistente "${r.quest}"`);
          else if (!Number.isInteger(r.stage) || r.stage < 0 || r.stage >= questById[r.quest].stages.length) err(`${where}: etapa fuera de rango (${r.quest}:${r.stage})`);
          break;
        case 'questStatus':
          if (!questById[r.quest]) err(`${where}: misión inexistente "${r.quest}"`);
          if (!['notStarted', 'active', 'completed'].includes(r.status)) err(`${where}: estado de misión inválido "${r.status}"`);
          break;
        case 'abilityCheck': needSkill(r.skill, where); if (!Number.isInteger(r.dc)) err(`${where}: abilityCheck sin dc`); break;
        default: break;
      }
    }
  }

  function walkEffects(effects, where) {
    if (effects === undefined) return;
    if (!Array.isArray(effects)) { err(`${where}: los efectos deben ser una lista`); return; }
    for (const e of effects) {
      if (!EFFECT_TYPES.includes(e?.type)) { err(`${where}: efecto desconocido "${e?.type}"`); continue; }
      switch (e.type) {
        case 'setFlag': if (typeof e.flag !== 'string') err(`${where}: setFlag sin flag`); else setFlags.add(e.flag); break;
        case 'giveItem': case 'removeItem': needItem(e.id, where); break;
        case 'giveXp': if (!Number.isInteger(e.amount)) err(`${where}: giveXp sin amount`); break;
        case 'startQuest': case 'advanceQuest': case 'completeQuest':
          if (!questById[e.id]) err(`${where}: misión inexistente "${e.id}"`);
          break;
        case 'startCombat':
          if (!Array.isArray(e.enemies) || e.enemies.length === 0) err(`${where}: startCombat sin enemigos`);
          else for (const id of e.enemies) if (!enemies.has(id)) err(`${where}: enemigo inexistente "${id}"`);
          walkEffects(e.onVictory, `${where}.onVictory`);
          walkEffects(e.onDefeat, `${where}.onDefeat`);
          walkEffects(e.onFlee, `${where}.onFlee`);
          break;
        case 'moveTo': if (!locations.has(e.location)) err(`${where}: ubicación inexistente "${e.location}"`); break;
        case 'recruitCompanion': if (!companions.has(e.id)) err(`${where}: compañero inexistente "${e.id}"`); break;
        case 'if': walkRequirements(e.requires, where); walkEffects(e.then, where); walkEffects(e.else, where); break;
        case 'say': if (typeof e.text !== 'string') err(`${where}: say sin text`); break;
        default: break;
      }
    }
  }

  // --- SRD ---
  for (const w of list('weapons')) {
    needDice(w.damage, `weapons.${w.id}`);
    damageTypes.add(w.damageType);
    try { parseCost(w.cost); } catch { err(`weapons.${w.id}: coste inválido`); }
  }
  for (const a of list('armor')) { try { parseCost(a.cost); } catch { err(`armor.${a.id}: coste inválido`); } }
  for (const g of list('gear')) { try { parseCost(g.cost); } catch { err(`gear.${g.id}: coste inválido`); } }
  for (const s of list('skills')) if (!ABILITIES.includes(s.ability)) err(`skills.${s.id}: característica inválida`);
  for (const c of list('classes')) {
    const where = `classes.${c.id}`;
    for (const s of c.skillChoices?.options ?? []) if (!skills.has(s)) err(`${where}: habilidad inexistente "${s}"`);
    for (const o of c.equipmentOptions ?? []) for (const it of o.items) needItem(it.id, `${where}.equipo.${o.id}`);
    const seen = new Set();
    for (const ab of c.abilities ?? []) {
      if (seen.has(ab.id)) err(`${where}: habilidad duplicada "${ab.id}"`);
      seen.add(ab.id);
      if (!ABILITY_KINDS.includes(ab.kind)) err(`${where}.${ab.id}: tipo inválido "${ab.kind}"`);
      if (ab.damage) needDice(ab.damage, `${where}.${ab.id}`);
      if (ab.dice) needDice(ab.dice, `${where}.${ab.id}`);
      if (ab.bonusDice) needDice(ab.bonusDice, `${where}.${ab.id}`);
      if (ab.damageType) damageTypes.add(ab.damageType);
      if (ab.bonusDamageType) damageTypes.add(ab.bonusDamageType);
    }
    for (const lv of ['1', '2', '3', '4', '5']) if (!c.features?.[lv]) err(`${where}: faltan rasgos del nivel ${lv}`);
  }
  for (const b of list('backgrounds')) {
    for (const g of b.gear ?? []) needItem(g.id, `backgrounds.${b.id}`);
    for (const s of b.skills ?? []) if (!skills.has(s)) err(`backgrounds.${b.id}: habilidad inexistente "${s}"`);
  }
  for (const s of list('species')) for (const t of s.traits ?? []) if (t.effect?.resistance) damageTypes.add(t.effect.resistance);

  // --- Mundo ---
  const startCount = list('locations').filter((l) => l.start).length;
  if (startCount !== 1) err(`locations: debe haber exactamente una ubicación inicial (hay ${startCount})`);
  const placedNpcs = new Set();
  for (const loc of list('locations')) {
    const where = `locations.${loc.id}`;
    for (const x of loc.exits ?? []) {
      if (!locations.has(x.to)) err(`${where}: salida a ubicación inexistente "${x.to}"`);
      walkRequirements(x.requires, `${where}.salida.${x.to}`);
    }
    for (const n of loc.npcs ?? []) {
      const id = typeof n === 'string' ? n : n.id;
      if (!npcs.has(id)) err(`${where}: PNJ inexistente "${id}"`);
      placedNpcs.add(id);
      if (typeof n !== 'string') walkRequirements(n.requires, `${where}.pnj.${id}`);
    }
    if (loc.shop) {
      for (const s of loc.shop.stock ?? []) {
        needItem(s.id, `${where}.tienda`);
        if (s.price !== undefined && typeof s.price === 'string') { try { parseCost(s.price); } catch { err(`${where}.tienda: precio inválido`); } }
      }
      if (loc.shop.keeper && !npcs.has(loc.shop.keeper)) err(`${where}.tienda: vendedor inexistente "${loc.shop.keeper}"`);
    }
    if (loc.encounter) {
      if (!(loc.encounter.chance >= 0 && loc.encounter.chance <= 100)) err(`${where}: probabilidad de encuentro fuera de 0-100`);
      for (const t of loc.encounter.table ?? []) {
        for (const id of t.enemies) if (!enemies.has(id)) err(`${where}: enemigo inexistente "${id}"`);
        walkEffects(t.onVictory, `${where}.encuentro`);
      }
    }
    walkEffects(loc.onEnter, `${where}.onEnter`);
    walkEffects(loc.onFirstVisit, `${where}.onFirstVisit`);
    const pointIds = new Set();
    for (const p of loc.points ?? []) {
      const pw = `${where}.punto.${p.id}`;
      if (pointIds.has(p.id)) err(`${pw}: id duplicado`);
      pointIds.add(p.id);
      walkRequirements(p.requires, pw);
      walkEffects(p.effects, pw);
      if (p.check) {
        needSkill(p.check.skill, pw);
        if (!Number.isInteger(p.check.dc)) err(`${pw}: check sin dc`);
        walkEffects(p.check.success, `${pw}.success`);
        walkEffects(p.check.failure, `${pw}.failure`);
      }
    }
  }
  for (const n of list('npcs')) {
    const where = `npcs.${n.id}`;
    if (!dialogues.has(n.dialogue)) err(`${where}: diálogo raíz inexistente "${n.dialogue}"`);
    if (n.portrait !== null && n.portrait !== undefined) {
      if (typeof n.portrait !== 'string' || !existsSync(join(root, 'assets', 'portraits', n.portrait))) err(`${where}: el retrato "${n.portrait}" no existe en assets/portraits`);
    }
    if (!validateAppearance(n.appearance)) err(`${where}: apariencia inválida`);
    if (!n.description) err(`${where}: falta la descripción`);
    if (!placedNpcs.has(n.id)) err(`${where}: no aparece en ninguna ubicación`);
  }
  for (const d of list('dialogues')) {
    const where = `dialogues.${d.id}`;
    if (typeof d.text !== 'string' || !d.text) err(`${where}: sin texto`);
    for (const b of d.branches ?? []) {
      if (!dialogues.has(b.next)) err(`${where}: rama a nodo inexistente "${b.next}"`);
      walkRequirements(b.requires, `${where}.rama`);
    }
    walkEffects(d.onEnter, `${where}.onEnter`);
    (d.choices ?? []).forEach((c, i) => {
      const cw = `${where}.opcion${i}`;
      if (typeof c.text !== 'string') err(`${cw}: sin texto`);
      walkRequirements(c.requires, cw);
      walkEffects(c.effects, cw);
      if (c.next !== undefined && !dialogues.has(c.next)) err(`${cw}: nodo inexistente "${c.next}"`);
      if (c.check) {
        needSkill(c.check.skill, cw);
        if (!Number.isInteger(c.check.dc)) err(`${cw}: check sin dc`);
        for (const k of ['success', 'failure']) {
          const br = c.check[k];
          if (!br) { err(`${cw}: check sin ${k}`); continue; }
          walkEffects(br.effects, `${cw}.${k}`);
          if (br.next !== undefined && !dialogues.has(br.next)) err(`${cw}.${k}: nodo inexistente "${br.next}"`);
        }
      }
    });
  }
  if (!list('quests').some((q) => q.type === 'main')) err('quests: falta una misión principal');
  for (const q of list('quests')) {
    const where = `quests.${q.id}`;
    if (!['main', 'side'].includes(q.type)) err(`${where}: tipo inválido "${q.type}"`);
    if (!q.stages?.length) err(`${where}: sin etapas`);
    (q.stages ?? []).forEach((s, i) => {
      if (typeof s.objective !== 'string') err(`${where}.etapa${i}: sin objetivo`);
      walkRequirements(s.complete, `${where}.etapa${i}`);
      walkEffects(s.onEnter, `${where}.etapa${i}.onEnter`);
    });
    for (const it of q.rewards?.items ?? []) needItem(it.id, `${where}.recompensa`);
    walkEffects(q.onComplete, `${where}.onComplete`);
  }
  for (const e of list('enemies')) {
    const where = `enemies.${e.id}`;
    needDice(e.attack?.damage, `${where}.ataque`);
    if (e.attack?.damageType) damageTypes.add(e.attack.damageType);
    if (e.special) { needDice(e.special.damage, `${where}.especial`); damageTypes.add(e.special.damageType); }
    for (const r of e.resistances ?? []) damageTypes.add(r);
    for (const l of e.loot ?? []) needItem(l.id, `${where}.botin`);
    if (!Number.isInteger(e.hp) || !Number.isInteger(e.ac)) err(`${where}: hp o ac inválidos`);
    if (e.appearance && !validateAppearance(e.appearance)) err(`${where}: apariencia inválida`);
    if (e.portraitKind === 'animal' && !ANIMALS.includes(e.animal)) err(`${where}: animal desconocido "${e.animal}"`);
  }
  for (const c of list('companions')) {
    const where = `companions.${c.id}`;
    if (!['person', 'animal'].includes(c.kind)) err(`${where}: kind inválido`);
    if (c.kind === 'animal' && !ANIMALS.includes(c.animal)) err(`${where}: animal desconocido "${c.animal}"`);
    if (c.kind === 'person' && !validateAppearance(c.appearance)) err(`${where}: apariencia inválida`);
    needDice(c.attack?.damage, `${where}.ataque`);
    if (c.attack?.damageType) damageTypes.add(c.attack.damageType);
    if (c.special) {
      if (!['attack', 'heal'].includes(c.special.kind)) err(`${where}.especial: tipo inválido`);
      needDice(c.special.damage ?? c.special.dice, `${where}.especial`);
      if (c.special.damageType) damageTypes.add(c.special.damageType);
    }
  }
  for (const it of list('items')) {
    const where = `items.${it.id}`;
    if (it.base && !weapons.has(it.base) && !armor.has(it.base)) err(`${where}: base inexistente "${it.base}"`);
    if (it.kind && !ITEM_KINDS.includes(it.kind)) err(`${where}: kind inválido "${it.kind}"`);
    if (it.cost) { try { parseCost(it.cost); } catch { err(`${where}: coste inválido`); } }
    for (const e of it.effects ?? []) if (e.type === 'heal') needDice(e.dice, where);
  }

  // --- Banderas ---
  for (const [flag, where] of usedFlags) if (!setFlags.has(flag)) err(`bandera "${flag}" usada en ${where} pero nunca asignada con setFlag`);

  // --- Retratos ---
  const manifestPath = join(root, 'assets', 'portraits', 'index.json');
  if (existsSync(manifestPath)) {
    try {
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
      for (const f of manifest.images ?? []) if (!existsSync(join(root, 'assets', 'portraits', f))) err(`assets/portraits/index.json: falta el archivo "${f}"`);
    } catch { err('assets/portraits/index.json: JSON inválido'); }
  } else err('assets/portraits/index.json: no existe');

  // --- i18n ---
  const i18n = raw.i18n ?? {};
  const needKey = (k) => { if (typeof i18n[k] !== 'string') err(`i18n: falta la clave "${k}"`); };
  for (const k of [...EVENT_KEYS, ...COMBAT_EVENT_KEYS]) needKey(k);
  for (const code of DRAFT_ERROR_CODES) needKey(`error.${code}`);
  for (const ab of ABILITIES) { needKey(`ability.${ab}`); needKey(`ability.short.${ab}`); }
  for (const t of damageTypes) needKey(`damage.${t}`);
  for (const k of ['money.gp', 'money.sp', 'money.cp', 'ui.atribucion_srd']) needKey(k);
  return errors;
}
