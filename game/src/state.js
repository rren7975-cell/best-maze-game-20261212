// Game state and simulation: the run, the apprentice, the wisps, pickups,
// the explored chart, scoring and win/fail. Rendering reads this state;
// input writes intentions into it. No DOM access here.

import {
  DEPTHS, SHARDS_REQUIRED, START_HEARTS, MAX_HEARTS, WALK_SPEED,
  SPRINT_SPEED, AUTO_SPEED, PLAYER_RADIUS, WISP_TIME_PENALTY, HINT_TIME_COST,
  HINT_SECONDS, HINT_COOLDOWN, INVULNERABLE_SECONDS, SCORE, REVEAL_RADIUS,
} from './config.js';
import { generateMaze, placeFeatures, findPath, bfs, isOpen, key } from './maze.js';
import { Rng, clamp } from './rng.js';

export const MODE = {
  TITLE: 'title',
  PLAYING: 'playing',
  PAUSED: 'paused',
  HELP: 'help',
  DEPTH_CLEAR: 'depth-clear',
  FAILED: 'failed',
  VICTORY: 'victory',
};

export class Game {
  constructor(seed = 7) {
    this.baseSeed = seed;
    this.mode = MODE.TITLE;
    this.muted = false;
    this.totalScore = 0;
    this.totalTime = 0;
    this.depthIndex = 0;
    this.events = []; // sound / flash cues consumed by main.js each frame
    this.best = loadBest();
    this.newRun(0, seed);
    this.mode = MODE.TITLE;
  }

  get depth() {
    return DEPTHS[this.depthIndex];
  }

  get seed() {
    return this.baseSeed + this.depthIndex * 101;
  }

  newRun(depthIndex, seed) {
    this.depthIndex = clamp(depthIndex, 0, DEPTHS.length - 1);
    if (seed !== undefined) this.baseSeed = seed;
    const cfg = this.depth;
    this.maze = generateMaze(cfg.cols, cfg.rows, this.seed, cfg.braid);
    const f = placeFeatures(this.maze, this.seed, cfg);
    this.start = f.start;
    this.exit = f.exit;
    this.shards = f.shards;
    this.motes = f.motes;
    this.heartsPickups = f.hearts;
    this.parSteps = f.parSteps;
    this.parSeconds = f.parSeconds;

    this.player = {
      x: this.start.x + 0.5, y: this.start.y + 0.5,
      vx: 0, vy: 0, facing: 1, moving: false, bobPhase: 0,
      tileX: this.start.x, tileY: this.start.y,
    };
    this.wisps = f.wispSpawns.map((s, i) => ({
      x: s.x + 0.5, y: s.y + 0.5, tileX: s.x, tileY: s.y,
      path: [], repath: i * 0.4, phase: i * 1.7, trail: [], chasing: false,
    }));

    this.hearts = START_HEARTS;
    this.shardsHeld = 0;
    this.motesHeld = 0;
    this.steps = 0;
    this.time = 0;
    this.penaltyTime = 0;
    this.score = 0;
    this.invulnerable = 0;
    this.hintPath = null;
    this.hintTimer = 0;
    this.hintCooldown = 0;
    this.autoPath = null;
    this.hoverPath = null;
    this.hoverTile = null;
    this.flash = null; // { text, color, timer }
    this.shake = 0;
    this.gateOpen = false;
    this.result = null;
    this.rng = new Rng(`run:${this.seed}`);

    // Explored chart: one byte per tile; open tiles count toward the %.
    this.explored = new Uint8Array(this.maze.cols * this.maze.rows);
    this.openTileCount = 0;
    for (let y = 0; y < this.maze.rows; y++) {
      for (let x = 0; x < this.maze.cols; x++) {
        if (this.maze.grid[y][x] === 0) this.openTileCount++;
      }
    }
    this.exploredCount = 0;
    this.revealAround(this.player.x, this.player.y);

    // Braziers: decorative flame bowls on some wall tiles beside corridors.
    this.braziers = [];
    const deco = new Rng(`deco:${this.seed}`);
    for (let y = 1; y < this.maze.rows - 1; y++) {
      for (let x = 1; x < this.maze.cols - 1; x++) {
        if (this.maze.grid[y][x] !== 1) continue;
        const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]]
          .some(([dx, dy]) => this.maze.grid[y + dy][x + dx] === 0);
        if (beside && deco.chance(0.055)) this.braziers.push({ x, y, phase: deco.next() * 6.28 });
      }
    }

    this.mode = MODE.PLAYING;
    this.sayObjective();
  }

  sayObjective() {
    this.objective = this.gateOpen
      ? 'The Sun Gate is open — escape!'
      : `Find ${SHARDS_REQUIRED} Atlas Shards to unseal the Sun Gate`;
  }

  exploredPercent() {
    return Math.round((this.exploredCount / Math.max(1, this.openTileCount)) * 100);
  }

  revealAround(px, py) {
    const r = REVEAL_RADIUS;
    const x0 = Math.max(0, Math.floor(px - r - 1));
    const x1 = Math.min(this.maze.cols - 1, Math.ceil(px + r + 1));
    const y0 = Math.max(0, Math.floor(py - r - 1));
    const y1 = Math.min(this.maze.rows - 1, Math.ceil(py + r + 1));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - px;
        const dy = y + 0.5 - py;
        if (dx * dx + dy * dy > r * r) continue;
        const idx = y * this.maze.cols + x;
        if (!this.explored[idx]) {
          this.explored[idx] = 1;
          if (this.maze.grid[y][x] === 0) this.exploredCount++;
        }
      }
    }
  }

  isExplored(x, y) {
    if (x < 0 || y < 0 || x >= this.maze.cols || y >= this.maze.rows) return false;
    return this.explored[y * this.maze.cols + x] === 1;
  }

  // ---- per-frame update -------------------------------------------------

  update(dt, input) {
    if (this.mode !== MODE.PLAYING) return;
    this.time += dt;
    if (this.invulnerable > 0) this.invulnerable -= dt;
    if (this.hintTimer > 0) {
      this.hintTimer -= dt;
      if (this.hintTimer <= 0) this.hintPath = null;
    }
    if (this.hintCooldown > 0) this.hintCooldown -= dt;
    if (this.flash) {
      this.flash.timer -= dt;
      if (this.flash.timer <= 0) this.flash = null;
    }
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 2.2);

    this.movePlayer(dt, input);
    this.updateWisps(dt);
    this.checkPickups();
    this.checkWispTouch();
    this.checkExit();
  }

  movePlayer(dt, input) {
    const p = this.player;
    let dx = input.axisX;
    let dy = input.axisY;
    let speed = input.sprint ? SPRINT_SPEED : WALK_SPEED;

    if (dx !== 0 || dy !== 0) {
      this.autoPath = null; // manual control cancels auto-walk
    } else if (this.autoPath && this.autoPath.length > 0) {
      const target = this.autoPath[0];
      const tx = target.x + 0.5 - p.x;
      const ty = target.y + 0.5 - p.y;
      const dist = Math.hypot(tx, ty);
      if (dist < 0.08) {
        this.autoPath.shift();
      } else {
        dx = tx / dist;
        dy = ty / dist;
        speed = AUTO_SPEED;
      }
    }

    const len = Math.hypot(dx, dy);
    p.moving = len > 0.01;
    if (p.moving) {
      dx /= len;
      dy /= len;
      if (Math.abs(dx) > 0.2) p.facing = dx > 0 ? 1 : -1;
      p.bobPhase += dt * (input.sprint ? 13 : 10);
      this.slideMove(p, dx * speed * dt, dy * speed * dt);
      if (input.sprint) this.events.push('sprint-step');
    }
    p.vx = dx * speed;
    p.vy = dy * speed;

    const tileX = Math.floor(p.x);
    const tileY = Math.floor(p.y);
    if (tileX !== p.tileX || tileY !== p.tileY) {
      p.tileX = tileX;
      p.tileY = tileY;
      this.steps++;
      this.events.push('step');
      this.revealAround(p.x, p.y);
    }
  }

  // Axis-separated circle-vs-wall sliding so corners feel forgiving.
  slideMove(p, mx, my) {
    const r = PLAYER_RADIUS;
    const tryMove = (nx, ny) => {
      const corners = [
        [nx - r, ny - r], [nx + r, ny - r], [nx - r, ny + r], [nx + r, ny + r],
        [nx, ny - r], [nx, ny + r], [nx - r, ny], [nx + r, ny],
      ];
      return corners.every(([cx, cy]) => isOpen(this.maze, Math.floor(cx), Math.floor(cy)));
    };
    if (tryMove(p.x + mx, p.y)) p.x += mx;
    if (tryMove(p.x, p.y + my)) p.y += my;
  }

  updateWisps(dt) {
    const p = this.player;
    for (const w of this.wisps) {
      w.phase += dt * 3;
      w.repath -= dt;
      const distToPlayer = Math.hypot(w.x - p.x, w.y - p.y);
      w.chasing = distToPlayer < 5.5;

      if (w.path.length === 0 || w.repath <= 0) {
        w.repath = w.chasing ? 0.45 : 1.4;
        let goal = null;
        if (w.chasing) {
          goal = { x: p.tileX, y: p.tileY };
        } else {
          // Wander: pick a reachable tile a few corridors away.
          const { dist } = bfs(this.maze, w.tileX, w.tileY);
          const options = [];
          for (const [k, d] of dist) {
            if (d >= 4 && d <= 9) options.push(k);
          }
          if (options.length > 0) {
            const [gx, gy] = this.rng.pick(options).split(',').map(Number);
            goal = { x: gx, y: gy };
          }
        }
        if (goal) {
          const path = findPath(this.maze, w.tileX, w.tileY, goal.x, goal.y);
          if (path && path.length > 1) w.path = path.slice(1);
        }
      }

      if (w.path.length > 0) {
        const target = w.path[0];
        const tx = target.x + 0.5 - w.x;
        const ty = target.y + 0.5 - w.y;
        const dist = Math.hypot(tx, ty);
        const speed = this.depth.wispSpeed * (w.chasing ? 1.12 : 0.8);
        if (dist < 0.06) {
          w.path.shift();
        } else {
          w.x += (tx / dist) * Math.min(dist, speed * dt);
          w.y += (ty / dist) * Math.min(dist, speed * dt);
        }
        w.tileX = Math.floor(w.x);
        w.tileY = Math.floor(w.y);
      }

      w.trail.push({ x: w.x, y: w.y });
      if (w.trail.length > 14) w.trail.shift();
    }
  }

  checkPickups() {
    const p = this.player;
    const near = (t) => Math.hypot(p.x - (t.x + 0.5), p.y - (t.y + 0.5)) < 0.55;

    for (const shard of this.shards) {
      if (shard.taken || !near(shard)) continue;
      shard.taken = true;
      this.shardsHeld++;
      this.score += SCORE.shard;
      this.events.push('shard');
      if (this.shardsHeld >= SHARDS_REQUIRED) {
        this.gateOpen = true;
        this.sayObjective();
        this.flash = { text: 'The Sun Gate is open!', color: '#ffd98a', timer: 2.4 };
        this.events.push('unlock');
      } else {
        this.flash = {
          text: `Atlas Shard ${this.shardsHeld} of ${SHARDS_REQUIRED}`,
          color: '#8ef2ff', timer: 1.8,
        };
      }
    }
    for (const mote of this.motes) {
      if (mote.taken || !near(mote)) continue;
      mote.taken = true;
      this.motesHeld++;
      this.score += SCORE.mote;
      this.events.push('mote');
    }
    for (const heart of this.heartsPickups) {
      if (heart.taken || !near(heart)) continue;
      heart.taken = true;
      this.hearts = Math.min(MAX_HEARTS, this.hearts + 1);
      this.score += SCORE.heart;
      this.flash = { text: '+1 heart', color: '#ff9db0', timer: 1.6 };
      this.events.push('heart');
    }
  }

  checkWispTouch() {
    if (this.invulnerable > 0) return;
    const p = this.player;
    for (const w of this.wisps) {
      if (Math.hypot(w.x - p.x, w.y - p.y) > 0.55) continue;
      this.hearts--;
      this.time += WISP_TIME_PENALTY;
      this.penaltyTime += WISP_TIME_PENALTY;
      this.invulnerable = INVULNERABLE_SECONDS;
      this.shake = 1;
      this.autoPath = null;
      this.events.push('hurt');
      // Knockback away from the wisp, respecting walls.
      const dx = p.x - w.x;
      const dy = p.y - w.y;
      const len = Math.hypot(dx, dy) || 1;
      this.slideMove(p, (dx / len) * 0.9, (dy / len) * 0.9);
      p.tileX = Math.floor(p.x);
      p.tileY = Math.floor(p.y);
      this.revealAround(p.x, p.y);
      if (this.hearts <= 0) {
        this.mode = MODE.FAILED;
        this.events.push('fail');
      } else {
        this.flash = {
          text: `A wisp stings! +${WISP_TIME_PENALTY}s`,
          color: '#ff6b6b', timer: 1.8,
        };
      }
      return;
    }
  }

  checkExit() {
    const p = this.player;
    if (p.tileX !== this.exit.x || p.tileY !== this.exit.y) return;
    if (!this.gateOpen) {
      if (!this.sealedWarned || this.time - this.sealedWarned > 3) {
        this.sealedWarned = this.time;
        this.flash = {
          text: `Sealed — ${SHARDS_REQUIRED - this.shardsHeld} shard(s) still missing`,
          color: '#c9b48a', timer: 1.8,
        };
        this.events.push('sealed');
      }
      return;
    }
    this.finishDepth();
  }

  finishDepth() {
    const explored = this.exploredPercent();
    const parBonus = Math.max(0, Math.round(this.parSeconds - this.time)) * SCORE.parBonusPerSecond;
    const exploredBonus = explored * SCORE.exploredPerPercent;
    const heartBonus = this.hearts * SCORE.heartKept;
    const depthScore = this.score + SCORE.depthClear + parBonus + exploredBonus + heartBonus;
    const ratio = this.time / Math.max(1, this.parSeconds);
    const grade = ratio <= 0.85 ? 'S' : ratio <= 1.15 ? 'A' : ratio <= 1.6 ? 'B' : 'C';
    this.result = {
      depthIndex: this.depthIndex,
      time: this.time, steps: this.steps, parSteps: this.parSteps,
      parSeconds: this.parSeconds, motes: this.motesHeld,
      motesTotal: this.motes.length, explored, hearts: this.hearts,
      pickups: this.score, parBonus, exploredBonus, heartBonus,
      depthScore, grade,
    };
    this.totalScore += depthScore;
    this.totalTime += this.time;
    this.score = 0; // folded into totalScore; header shows the sum
    this.events.push('win');
    if (this.depthIndex >= DEPTHS.length - 1) {
      this.mode = MODE.VICTORY;
      saveBest(this.totalScore, this.totalTime);
      this.best = loadBest();
    } else {
      this.mode = MODE.DEPTH_CLEAR;
    }
  }

  // ---- player actions ---------------------------------------------------

  useHint() {
    if (this.mode !== MODE.PLAYING || this.hintCooldown > 0) return false;
    const p = this.player;
    let goal = this.exit;
    if (!this.gateOpen) {
      let bestDist = Infinity;
      for (const shard of this.shards) {
        if (shard.taken) continue;
        const path = findPath(this.maze, p.tileX, p.tileY, shard.x, shard.y);
        if (path && path.length < bestDist) {
          bestDist = path.length;
          goal = shard;
        }
      }
    }
    const path = findPath(this.maze, p.tileX, p.tileY, goal.x, goal.y);
    if (!path) return false;
    this.hintPath = path;
    this.hintTimer = HINT_SECONDS;
    this.hintCooldown = HINT_COOLDOWN;
    this.time += HINT_TIME_COST;
    this.penaltyTime += HINT_TIME_COST;
    this.flash = { text: `Lantern hint +${HINT_TIME_COST}s`, color: '#f7c948', timer: 1.4 };
    this.events.push('hint');
    return true;
  }

  setHover(tile) {
    this.hoverTile = tile;
    if (!tile || this.mode !== MODE.PLAYING || !isOpen(this.maze, tile.x, tile.y)) {
      this.hoverPath = null;
      return;
    }
    const p = this.player;
    if (tile.x === p.tileX && tile.y === p.tileY) {
      this.hoverPath = null;
      return;
    }
    this.hoverPath = findPath(this.maze, p.tileX, p.tileY, tile.x, tile.y);
  }

  clickTile(tile) {
    if (this.mode !== MODE.PLAYING || !tile) return false;
    if (!isOpen(this.maze, tile.x, tile.y)) {
      this.autoPath = null;
      return false;
    }
    const p = this.player;
    const path = findPath(this.maze, p.tileX, p.tileY, tile.x, tile.y);
    if (!path || path.length < 2) return false;
    this.autoPath = path.slice(1);
    this.events.push('click-path');
    return true;
  }

  nextDepth() {
    if (this.depthIndex < DEPTHS.length - 1) {
      this.newRun(this.depthIndex + 1);
    }
  }

  restartSameDepth() {
    this.newRun(this.depthIndex);
  }

  nextSeed() {
    this.baseSeed += 1;
    this.totalScore = 0;
    this.totalTime = 0;
    this.newRun(0);
  }

  startGame() {
    this.totalScore = 0;
    this.totalTime = 0;
    this.newRun(0);
  }

  drainEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }
}

const BEST_KEY = 'emberwick-atlas-best';

export function loadBest() {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(BEST_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveBest(score, time) {
  try {
    if (typeof localStorage === 'undefined') return;
    const prev = loadBest();
    if (!prev || score > prev.score) {
      localStorage.setItem(BEST_KEY, JSON.stringify({ score, time }));
    }
  } catch {
    // Storage may be unavailable (private mode); the run still counts.
  }
}

export { key };
