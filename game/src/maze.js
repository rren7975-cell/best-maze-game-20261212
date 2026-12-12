// Maze generation and pathfinding. Pure logic (no DOM), importable from Node
// for the solvability test-suite.
//
// The maze is a tile grid: 1 = wall (hedge/stone), 0 = open floor. Odd
// coordinates are cells, even coordinates are the walls between them — the
// classic recursive-backtracker layout — then a braiding pass knocks out a
// fraction of dead-end walls so the maze has loops worth routing through
// instead of one forced corridor.

import { Rng } from './rng.js';

export const WALL = 1;
export const FLOOR = 0;

export function key(x, y) {
  return `${x},${y}`;
}

export function generateMaze(cols, rows, seed, braid = 0.14) {
  if (cols % 2 === 0) cols += 1;
  if (rows % 2 === 0) rows += 1;
  const rng = new Rng(seed);
  const grid = Array.from({ length: rows }, () => new Array(cols).fill(WALL));

  // Recursive backtracker over the odd-coordinate cells.
  const stack = [[1, 1]];
  grid[1][1] = FLOOR;
  const dirs = [[2, 0], [-2, 0], [0, 2], [0, -2]];
  while (stack.length > 0) {
    const [cx, cy] = stack[stack.length - 1];
    const options = [];
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx > 0 && ny > 0 && nx < cols - 1 && ny < rows - 1 && grid[ny][nx] === WALL) {
        options.push([nx, ny, cx + dx / 2, cy + dy / 2]);
      }
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const [nx, ny, wx, wy] = rng.pick(options);
    grid[wy][wx] = FLOOR;
    grid[ny][nx] = FLOOR;
    stack.push([nx, ny]);
  }

  // Braiding: remove some walls at dead ends to create loops.
  for (let y = 1; y < rows - 1; y += 2) {
    for (let x = 1; x < cols - 1; x += 2) {
      if (grid[y][x] !== FLOOR) continue;
      const open = dirs.filter(([dx, dy]) => grid[y + dy / 2][x + dx / 2] === FLOOR);
      if (open.length !== 1) continue; // only dead ends
      if (!rng.chance(braid)) continue;
      const closed = dirs.filter(([dx, dy]) => {
        const nx = x + dx;
        const ny = y + dy;
        return nx > 0 && ny > 0 && nx < cols - 1 && ny < rows - 1 && grid[y + dy / 2][x + dx / 2] === WALL;
      });
      if (closed.length === 0) continue;
      const [dx, dy] = rng.pick(closed);
      grid[y + dy / 2][x + dx / 2] = FLOOR;
    }
  }

  return { grid, cols, rows, seed };
}

export function isOpen(maze, x, y) {
  return x >= 0 && y >= 0 && x < maze.cols && y < maze.rows && maze.grid[y][x] === FLOOR;
}

// Breadth-first search from (sx, sy). Returns distance + parent maps keyed
// "x,y", covering every reachable open tile.
export function bfs(maze, sx, sy) {
  const dist = new Map();
  const parent = new Map();
  if (!isOpen(maze, sx, sy)) return { dist, parent };
  const queue = [[sx, sy]];
  dist.set(key(sx, sy), 0);
  let head = 0;
  while (head < queue.length) {
    const [x, y] = queue[head++];
    const d = dist.get(key(x, y));
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (!isOpen(maze, nx, ny)) continue;
      const k = key(nx, ny);
      if (dist.has(k)) continue;
      dist.set(k, d + 1);
      parent.set(k, key(x, y));
      queue.push([nx, ny]);
    }
  }
  return { dist, parent };
}

// Shortest open-tile path from start to goal, inclusive, or null.
export function findPath(maze, sx, sy, gx, gy) {
  if (!isOpen(maze, gx, gy)) return null;
  const { dist, parent } = bfs(maze, sx, sy);
  const goalKey = key(gx, gy);
  if (!dist.has(goalKey)) return null;
  const path = [];
  let cur = goalKey;
  while (cur) {
    const [x, y] = cur.split(',').map(Number);
    path.push({ x, y });
    if (x === sx && y === sy) break;
    cur = parent.get(cur);
  }
  path.reverse();
  return path;
}

export function openTiles(maze) {
  const tiles = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (maze.grid[y][x] === FLOOR) tiles.push({ x, y });
    }
  }
  return tiles;
}

// Choose the run layout: start bottom-left, Sun Gate at the farthest open
// tile, three Atlas Shards spread into far-apart corners of the maze, ember
// motes scattered, an optional heart, and wisp spawn points away from start.
// Deterministic for a given maze + seed.
export function placeFeatures(maze, seed, opts = {}) {
  const rng = new Rng(`features:${seed}`);
  const start = { x: 1, y: maze.rows - 2 };
  const { dist } = bfs(maze, start.x, start.y);

  // Exit: the reachable tile farthest (by corridor distance) from start,
  // biased toward the top of the conservatory.
  let exit = start;
  let bestScore = -1;
  for (const t of openTiles(maze)) {
    const d = dist.get(key(t.x, t.y));
    if (d === undefined) continue;
    const score = d + (maze.rows - t.y) * 0.6;
    if (score > bestScore) {
      bestScore = score;
      exit = t;
    }
  }

  // Shards: greedy max-min spread over corridor distance, seeded jitter so
  // different seeds scatter differently even on similar mazes.
  const candidates = openTiles(maze).filter((t) => {
    const d = dist.get(key(t.x, t.y));
    return d !== undefined && d >= 8 && !(t.x === exit.x && t.y === exit.y);
  });
  const shards = [];
  const fieldCache = new Map();
  const distFrom = (t) => {
    const k = key(t.x, t.y);
    if (!fieldCache.has(k)) fieldCache.set(k, bfs(maze, t.x, t.y).dist);
    return fieldCache.get(k);
  };
  while (shards.length < 3 && candidates.length > 0) {
    let best = null;
    let bestValue = -Infinity;
    for (const t of candidates) {
      if (shards.some((s) => s.x === t.x && s.y === t.y)) continue;
      let nearest = dist.get(key(t.x, t.y)) ?? 0;
      for (const s of shards) {
        nearest = Math.min(nearest, distFrom(s).get(key(t.x, t.y)) ?? 0);
      }
      const exitDist = distFrom(exit).get(key(t.x, t.y)) ?? 0;
      const value = nearest + exitDist * 0.35 + rng.next() * 6;
      if (value > bestValue) {
        bestValue = value;
        best = t;
      }
    }
    if (!best) break;
    shards.push({ x: best.x, y: best.y, taken: false });
  }

  const occupied = new Set([
    key(start.x, start.y), key(exit.x, exit.y),
    ...shards.map((s) => key(s.x, s.y)),
  ]);

  // Ember motes: optional score, prefer dead ends and far tiles.
  const motePool = rng.shuffle(openTiles(maze).filter((t) => {
    const d = dist.get(key(t.x, t.y));
    return d !== undefined && d >= 4 && !occupied.has(key(t.x, t.y));
  }));
  const motes = [];
  for (const t of motePool) {
    if (motes.length >= (opts.motes ?? 14)) break;
    if (motes.some((m) => Math.abs(m.x - t.x) + Math.abs(m.y - t.y) < 3)) continue;
    motes.push({ x: t.x, y: t.y, taken: false });
    occupied.add(key(t.x, t.y));
  }

  // Heart pickup (deeper depths), somewhere mid-maze.
  const hearts = [];
  if ((opts.hearts ?? 0) > 0) {
    const pool = rng.shuffle(openTiles(maze).filter((t) => {
      const d = dist.get(key(t.x, t.y));
      return d !== undefined && d >= 10 && !occupied.has(key(t.x, t.y));
    }));
    if (pool.length > 0) {
      hearts.push({ x: pool[0].x, y: pool[0].y, taken: false });
      occupied.add(key(pool[0].x, pool[0].y));
    }
  }

  // Wisp spawns: far from the start and from each other.
  const wispSpawns = [];
  const wispPool = rng.shuffle(openTiles(maze).filter((t) => {
    const d = dist.get(key(t.x, t.y));
    return d !== undefined && d >= 14 && !occupied.has(key(t.x, t.y));
  }));
  for (const t of wispPool) {
    if (wispSpawns.length >= (opts.wisps ?? 2)) break;
    if (wispSpawns.some((s) => Math.abs(s.x - t.x) + Math.abs(s.y - t.y) < 7)) continue;
    wispSpawns.push({ x: t.x, y: t.y });
  }
  while (wispSpawns.length < (opts.wisps ?? 2) && wispPool.length > 0) {
    wispSpawns.push(wispPool[wispSpawns.length % wispPool.length]);
  }

  // Par: optimal shard tour (try all orders) + leg to the gate, converted to
  // seconds at a brisk walking pace with the depth's slack factor.
  const tour = optimalTour(maze, start, shards, exit);
  const parSteps = tour.steps;
  const parSeconds = Math.max(30, Math.round((parSteps / 4.6) * (opts.parSlack ?? 1.8)));

  return { start, exit, shards, motes, hearts, wispSpawns, parSteps, parSeconds };
}

// Shortest route start -> every shard (any order) -> exit, by BFS distances.
export function optimalTour(maze, start, shards, exit) {
  const points = [start, ...shards, exit];
  const fields = points.map((p) => bfs(maze, p.x, p.y).dist);
  const leg = (i, j) => fields[i].get(key(points[j].x, points[j].y)) ?? Infinity;
  const orders = permutations(shards.map((_, i) => i + 1));
  let best = Infinity;
  let bestOrder = orders[0] ?? [];
  for (const order of orders) {
    let total = 0;
    let prev = 0;
    for (const idx of order) {
      total += leg(prev, idx);
      prev = idx;
    }
    total += leg(prev, points.length - 1);
    if (total < best) {
      best = total;
      bestOrder = order;
    }
  }
  return { steps: best, order: bestOrder };
}

function permutations(list) {
  if (list.length <= 1) return [list.slice()];
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const rest = list.slice(0, i).concat(list.slice(i + 1));
    for (const tail of permutations(rest)) out.push([list[i], ...tail]);
  }
  return out;
}
