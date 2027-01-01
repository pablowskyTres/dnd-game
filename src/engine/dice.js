// Dados con notación 'NdM+K'. Todas las funciones reciben un rng inyectado.

const DICE_RE = /^\s*(\d*)d(\d+)\s*(?:([+-])\s*(\d+))?\s*$/i;
const CONST_RE = /^\s*([+-]?)\s*(\d+)\s*$/;

/** Devuelve {count, sides, modifier}. Una constante ('3') tiene count 0. */
export function parseDice(expr) {
  const text = String(expr);
  const m = DICE_RE.exec(text);
  if (m) {
    const count = m[1] === '' ? 1 : parseInt(m[1], 10);
    const sides = parseInt(m[2], 10);
    const modifier = m[3] ? (m[3] === '-' ? -1 : 1) * parseInt(m[4], 10) : 0;
    if (count < 0 || count > 100 || sides < 1) throw new Error(`Expresión de dados inválida: ${text}`);
    return { count, sides, modifier };
  }
  const c = CONST_RE.exec(text);
  if (c) return { count: 0, sides: 0, modifier: (c[1] === '-' ? -1 : 1) * parseInt(c[2], 10) };
  throw new Error(`Expresión de dados inválida: ${text}`);
}

export function isValidDice(expr) {
  try {
    parseDice(expr);
    return true;
  } catch {
    return false;
  }
}

/** Suma `n` al modificador de una expresión y devuelve la nueva expresión. */
export function addToExpr(expr, n) {
  const { count, sides, modifier } = parseDice(expr);
  const mod = modifier + n;
  if (count === 0) return String(mod);
  const base = `${count}d${sides}`;
  if (mod === 0) return base;
  return `${base}${mod > 0 ? '+' : '-'}${Math.abs(mod)}`;
}

/**
 * Tira una expresión. Con `crit` se duplican los dados (no el modificador).
 * Devuelve {expr, rolls, modifier, total}.
 */
export function roll(expr, rng, { crit = false } = {}) {
  const { count, sides, modifier } = parseDice(expr);
  const n = crit ? count * 2 : count;
  const rolls = [];
  for (let i = 0; i < n; i++) rolls.push(rng.int(1, sides));
  const total = rolls.reduce((a, b) => a + b, 0) + modifier;
  return { expr: String(expr), rolls, modifier, total };
}

/**
 * Tira un d20, con ventaja o desventaja (si se dan ambas se anulan).
 * Devuelve {expr, rolls, natural, mode}.
 */
export function rollD20(rng, { advantage = false, disadvantage = false } = {}) {
  const mode = advantage === disadvantage ? 'normal' : advantage ? 'advantage' : 'disadvantage';
  const rolls = [rng.int(1, 20)];
  if (mode !== 'normal') rolls.push(rng.int(1, 20));
  let natural = rolls[0];
  if (mode === 'advantage') natural = Math.max(...rolls);
  if (mode === 'disadvantage') natural = Math.min(...rolls);
  return { expr: '1d20', rolls, natural, mode };
}
