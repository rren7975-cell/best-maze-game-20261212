// Deterministic seeded random number generation (mulberry32) plus small
// helpers. Pure logic, no browser APIs, so Node tests can import this file.

export function hashSeed(value) {
  // Accept numbers or strings; fold into a 32-bit unsigned integer.
  if (typeof value === 'number' && Number.isFinite(value)) {
    return (Math.floor(Math.abs(value)) * 2654435761) >>> 0 || 1;
  }
  const text = String(value ?? 'emberwick');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0 || 1;
}

export class Rng {
  constructor(seed) {
    this.state = hashSeed(seed);
  }

  // Next float in [0, 1).
  next() {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(min, max) {
    return min + this.next() * (max - min);
  }

  int(min, maxInclusive) {
    return min + Math.floor(this.next() * (maxInclusive - min + 1));
  }

  chance(p) {
    return this.next() < p;
  }

  pick(list) {
    return list[Math.floor(this.next() * list.length)];
  }

  shuffle(list) {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  // A stable per-tile value in [0,1) for decoration: same tile, same look,
  // regardless of the order tiles happen to be drawn in.
  static tileValue(seed, x, y, salt = 0) {
    let h = hashSeed(seed) ^ Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(salt + 7, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}
