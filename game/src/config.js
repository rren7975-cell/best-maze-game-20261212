// Emberwick Atlas — The Sunken Conservatory
// Central tuning: depths, palette, scoring and timing constants.
// Everything gameplay-shaped lives here so the other modules stay readable.

export const TITLE = 'Emberwick Atlas';
export const SUBTITLE = 'The Sunken Conservatory';

// Three depths of the flooded glasshouse. The maze grows, the wisps multiply
// and quicken, and the par tightens as the apprentice descends.
export const DEPTHS = [
  {
    name: 'Depth I — The Fern Court',
    cols: 23, rows: 17, wisps: 2, wispSpeed: 2.05, braid: 0.16,
    motes: 14, hearts: 0, parSlack: 1.9,
  },
  {
    name: 'Depth II — The Orchid Vaults',
    cols: 27, rows: 19, wisps: 3, wispSpeed: 2.45, braid: 0.13,
    motes: 18, hearts: 1, parSlack: 1.75,
  },
  {
    name: 'Depth III — The Drowned Nave',
    cols: 31, rows: 21, wisps: 4, wispSpeed: 2.85, braid: 0.11,
    motes: 22, hearts: 1, parSlack: 1.6,
  },
];

export const SHARDS_REQUIRED = 3;
export const START_HEARTS = 3;
export const MAX_HEARTS = 5;

// Movement, in tiles per second.
export const WALK_SPEED = 5.4;
export const SPRINT_SPEED = 8.2;
export const AUTO_SPEED = 7.4;
export const PLAYER_RADIUS = 0.30;

// Penalties and costs, in seconds added to the run clock.
export const WISP_TIME_PENALTY = 5;
export const HINT_TIME_COST = 3;
export const HINT_SECONDS = 2.5;
export const HINT_COOLDOWN = 6;
export const INVULNERABLE_SECONDS = 1.6;

// Scoring.
export const SCORE = {
  shard: 300,
  mote: 40,
  heart: 120,
  exploredPerPercent: 6,
  depthClear: 500,
  parBonusPerSecond: 12,
  heartKept: 150,
};

// How far the lantern reveals the chart (in tiles, Chebyshev-ish falloff).
export const REVEAL_RADIUS = 3.4;

// Dusk conservatory palette: deep teal/indigo glasshouse, amber lantern light.
export const PALETTE = {
  ink: '#0a1420',
  deep: '#0d1b2a',
  panel: '#10233a',
  panelEdge: '#2a4a6b',
  parchment: '#f2e3c2',
  parchmentDim: '#c9b48a',
  amber: '#ffb84d',
  amberHot: '#ffd98a',
  ember: '#ff8a3d',
  teal: '#1d5c57',
  tealLight: '#2e8b7a',
  hedge: '#14532d',
  hedgeLight: '#2f7d4f',
  hedgeDark: '#0b3520',
  stone: '#33506e',
  stoneLight: '#4a6f92',
  floorA: '#17384a',
  floorB: '#14303f',
  water: '#1b5f7a',
  waterLight: '#7fd4e8',
  shard: '#8ef2ff',
  shardCore: '#e8fdff',
  wisp: '#c9a7ff',
  wispCore: '#f3eaff',
  danger: '#ff6b6b',
  gold: '#f7c948',
  good: '#7be0a3',
};

export const FONT_SERIF = 'Georgia, "Times New Roman", serif';
export const FONT_SANS = '"Segoe UI", system-ui, -apple-system, Arial, sans-serif';
export const FONT_MONO = '"SF Mono", Consolas, "Liberation Mono", monospace';

export function formatTime(seconds) {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const rest = s - m * 60;
  const whole = Math.floor(rest);
  const tenth = Math.floor((rest - whole) * 10);
  return `${String(m).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${tenth}`;
}

export function formatClock(seconds) {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
