// Generador pseudoaleatorio mulberry32. El estado es un entero de 32 bits
// que se guarda en la partida para que las tiradas sean reproducibles.

export function hashSeed(text) {
  let h = 2166136261 >>> 0;
  const s = String(text);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function normalizeSeed(seed) {
  if (typeof seed === 'string') return hashSeed(seed);
  if (typeof seed === 'number' && Number.isFinite(seed)) return Math.floor(seed) >>> 0;
  return 1;
}

export function createRng(seed = 1) {
  let s = normalizeSeed(seed);
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    /** Entero uniforme en [min, max], ambos incluidos. */
    int(min, max) {
      if (max < min) [min, max] = [max, min];
      return min + Math.floor(next() * (max - min + 1));
    },
    pick(array) {
      if (!array || array.length === 0) return undefined;
      return array[Math.floor(next() * array.length)];
    },
    getState() {
      return s;
    },
    setState(value) {
      s = normalizeSeed(value);
    },
  };
}

/** Crea un generador a partir de `state.rng` (estado guardado en la partida). */
export function rngFromState(state) {
  const rng = createRng(1);
  rng.setState(state.rng ?? 1);
  return rng;
}
