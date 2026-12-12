// Canvas 2D rendering: the dusk conservatory, the hedge maze, the lantern
// apprentice, wisps, the Sun Gate, HUD, the filling chart (minimap) and all
// overlay screens. Pure drawing — it reads game state, never mutates it,
// except for recording button rectangles for the input module.

import {
  TITLE, SUBTITLE, PALETTE as P, FONT_SERIF, FONT_SANS, FONT_MONO,
  SHARDS_REQUIRED, formatTime, formatClock,
} from './config.js';
import { MODE } from './state.js';
import { Rng, clamp, lerp } from './rng.js';

const PANEL_W = 344;
const HEADER_H = 98;

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.buttons = [];
    this.fireflies = Array.from({ length: 42 }, (_, i) => ({
      seed: i * 37.7, speed: 0.12 + (i % 7) * 0.03, size: 1 + (i % 3) * 0.7,
    }));
  }

  layout(game, width, height) {
    const playW = width - PANEL_W;
    const availW = playW - 36;
    const availH = height - HEADER_H - 26;
    const tile = Math.max(14, Math.floor(Math.min(availW / game.maze.cols, availH / game.maze.rows)));
    const mazeW = tile * game.maze.cols;
    const mazeH = tile * game.maze.rows;
    return {
      width, height, playW, panelX: playW, tile, mazeW, mazeH,
      originX: Math.round((playW - mazeW) / 2),
      originY: HEADER_H + Math.round((height - HEADER_H - mazeH) / 2),
    };
  }

  tileAt(game, px, py, width, height) {
    const L = this.layout(game, width, height);
    const x = Math.floor((px - L.originX) / L.tile);
    const y = Math.floor((py - L.originY) / L.tile);
    if (x < 0 || y < 0 || x >= game.maze.cols || y >= game.maze.rows) return null;
    return { x, y };
  }

  draw(game, width, height, now) {
    const ctx = this.ctx;
    const L = this.layout(game, width, height);
    this.buttons = [];
    ctx.save();
    if (game.shake > 0) {
      const s = game.shake * 5;
      ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
    }
    this.drawBackdrop(L, now);
    this.drawMaze(game, L, now);
    this.drawPaths(game, L, now);
    this.drawPickups(game, L, now);
    this.drawGate(game, L, now);
    this.drawWisps(game, L, now);
    this.drawPlayer(game, L, now);
    this.drawAtmosphere(game, L, now);
    ctx.restore();

    this.drawHeader(game, L, now);
    this.drawPanel(game, L, now);
    if (game.flash) this.drawFlash(game, L);
    if (game.mode === MODE.TITLE) this.drawTitle(game, L, now);
    else if (game.mode === MODE.HELP) this.drawHelp(game, L);
    else if (game.mode === MODE.PAUSED) this.drawPaused(game, L);
    else if (game.mode === MODE.DEPTH_CLEAR) this.drawDepthClear(game, L, now);
    else if (game.mode === MODE.FAILED) this.drawFailed(game, L);
    else if (game.mode === MODE.VICTORY) this.drawVictory(game, L, now);
  }

  // ---- backdrop & maze --------------------------------------------------

  drawBackdrop(L, now) {
    const ctx = this.ctx;
    const grad = ctx.createLinearGradient(0, 0, 0, L.height);
    grad.addColorStop(0, '#16283f');
    grad.addColorStop(0.45, '#0e2033');
    grad.addColorStop(1, '#081826');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, L.playW, L.height);

    // Glasshouse arches silhouetted against the dusk.
    ctx.save();
    ctx.strokeStyle = 'rgba(127, 212, 232, 0.10)';
    ctx.lineWidth = 3;
    const archW = 150;
    for (let x = -40; x < L.playW + archW; x += archW) {
      ctx.beginPath();
      ctx.moveTo(x, L.height);
      ctx.lineTo(x, 190);
      ctx.quadraticCurveTo(x + archW / 2, 30, x + archW, 190);
      ctx.lineTo(x + archW, L.height);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(127, 212, 232, 0.05)';
    for (let y = 120; y < L.height; y += 130) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(L.playW, y);
      ctx.stroke();
    }
    // A low moon behind the glass.
    const moon = ctx.createRadialGradient(L.playW - 130, 74, 4, L.playW - 130, 74, 90);
    moon.addColorStop(0, 'rgba(242, 227, 194, 0.55)');
    moon.addColorStop(0.25, 'rgba(242, 227, 194, 0.16)');
    moon.addColorStop(1, 'rgba(242, 227, 194, 0)');
    ctx.fillStyle = moon;
    ctx.fillRect(L.playW - 240, -40, 220, 220);
    ctx.fillStyle = 'rgba(246, 236, 210, 0.9)';
    ctx.beginPath();
    ctx.arc(L.playW - 130, 74, 21, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(210, 196, 160, 0.5)';
    ctx.beginPath();
    ctx.arc(L.playW - 138, 68, 4, 0, Math.PI * 2);
    ctx.arc(L.playW - 122, 82, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    void now;
  }

  drawMaze(game, L, now) {
    const ctx = this.ctx;
    const { tile, originX: ox, originY: oy } = L;

    // Plinth shadow under the whole maze.
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    roundRect(ctx, ox - 10, oy - 6, L.mazeW + 20, L.mazeH + 22, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(247, 201, 72, 0.35)';
    ctx.lineWidth = 1.5;
    roundRect(ctx, ox - 10, oy - 6, L.mazeW + 20, L.mazeH + 22, 14);
    ctx.stroke();
    ctx.restore();

    for (let y = 0; y < game.maze.rows; y++) {
      for (let x = 0; x < game.maze.cols; x++) {
        const px = ox + x * tile;
        const py = oy + y * tile;
        const explored = game.isExplored(x, y);
        if (game.maze.grid[y][x] === 0) this.drawFloor(game, x, y, px, py, tile, explored, now);
        else this.drawWall(game, x, y, px, py, tile, explored);
      }
    }

    // Braziers on some hedge tops.
    for (const b of game.braziers) {
      const cx = ox + (b.x + 0.5) * tile;
      const cy = oy + (b.y + 0.5) * tile;
      const flicker = 0.85 + Math.sin(now * 9 + b.phase) * 0.15;
      const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, tile * 1.5 * flicker);
      glow.addColorStop(0, 'rgba(255, 184, 77, 0.34)');
      glow.addColorStop(1, 'rgba(255, 138, 61, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(cx - tile * 1.6, cy - tile * 1.6, tile * 3.2, tile * 3.2);
      ctx.fillStyle = '#3a2c1c';
      ctx.beginPath();
      ctx.moveTo(cx - tile * 0.22, cy + tile * 0.08);
      ctx.lineTo(cx + tile * 0.22, cy + tile * 0.08);
      ctx.lineTo(cx + tile * 0.12, cy + tile * 0.26);
      ctx.lineTo(cx - tile * 0.12, cy + tile * 0.26);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = P.amber;
      flame(ctx, cx, cy + tile * 0.1, tile * 0.16 * flicker, now * 7 + b.phase);
      ctx.fillStyle = P.amberHot;
      flame(ctx, cx, cy + tile * 0.1, tile * 0.09 * flicker, now * 9 + b.phase + 2);
    }
  }

  drawFloor(game, x, y, px, py, tile, explored, now) {
    const ctx = this.ctx;
    const v = Rng.tileValue(game.seed, x, y, 1);
    ctx.fillStyle = (x + y) % 2 === 0 ? P.floorA : P.floorB;
    ctx.fillRect(px, py, tile, tile);
    // Stone tile seams and speckle.
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 1;
    ctx.strokeRect(px + 0.5, py + 0.5, tile - 1, tile - 1);
    if (v > 0.55) {
      ctx.fillStyle = 'rgba(127, 212, 232, 0.07)';
      ctx.fillRect(px + tile * (0.15 + v * 0.5), py + tile * 0.7, tile * 0.22, 2);
    }
    // Flooded puddles with a moonlit sparkle.
    if (v < 0.20) {
      const cx = px + tile * (0.35 + v);
      const cy = py + tile * 0.58;
      ctx.fillStyle = 'rgba(27, 95, 122, 0.75)';
      ctx.beginPath();
      ctx.ellipse(cx, cy, tile * 0.34, tile * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
      const sparkle = 0.35 + 0.65 * Math.abs(Math.sin(now * 1.7 + v * 40));
      ctx.fillStyle = `rgba(190, 240, 255, ${0.5 * sparkle})`;
      ctx.fillRect(cx - tile * 0.16, cy - 1, tile * 0.2, 2);
      ctx.fillRect(cx + tile * 0.08, cy + tile * 0.05, tile * 0.1, 1.5);
    }
    // Fern sprigs creeping between stones.
    if (v > 0.82) {
      ctx.strokeStyle = 'rgba(47, 125, 79, 0.8)';
      ctx.lineWidth = 1.4;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(px + tile * 0.82, py + tile * 0.9);
        ctx.quadraticCurveTo(
          px + tile * (0.82 + i * 0.1), py + tile * 0.68,
          px + tile * (0.82 + i * 0.18), py + tile * 0.56,
        );
        ctx.stroke();
      }
    }
    if (!explored) {
      ctx.fillStyle = 'rgba(6, 14, 26, 0.52)';
      ctx.fillRect(px, py, tile, tile);
    }
  }

  drawWall(game, x, y, px, py, tile, explored) {
    const ctx = this.ctx;
    const v = Rng.tileValue(game.seed, x, y, 2);
    const border = x === 0 || y === 0 || x === game.maze.cols - 1 || y === game.maze.rows - 1;
    if (border) {
      // Outer conservatory stonework.
      ctx.fillStyle = v > 0.5 ? P.stone : '#2c4763';
      ctx.fillRect(px, py, tile, tile);
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.strokeRect(px + 0.5, py + 0.5, tile - 1, tile - 1);
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(px, py, tile, 3);
      if (v > 0.72) { // ivy on the stone
        ctx.fillStyle = 'rgba(47, 125, 79, 0.75)';
        ctx.beginPath();
        ctx.arc(px + tile * v, py + tile * 0.3, tile * 0.16, 0, Math.PI * 2);
        ctx.arc(px + tile * (1 - v), py + tile * 0.62, tile * 0.13, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Hedge wall: layered leaf blobs with per-tile variation.
      ctx.fillStyle = P.hedgeDark;
      ctx.fillRect(px, py, tile, tile);
      const blobs = 5;
      for (let i = 0; i < blobs; i++) {
        const bx = px + tile * (0.2 + Rng.tileValue(game.seed, x, y, 10 + i) * 0.6);
        const by = py + tile * (0.2 + Rng.tileValue(game.seed, x, y, 20 + i) * 0.6);
        const r = tile * (0.24 + Rng.tileValue(game.seed, x, y, 30 + i) * 0.16);
        ctx.fillStyle = i % 2 === 0 ? P.hedge : '#1a6338';
        ctx.beginPath();
        ctx.arc(bx, by, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(120, 220, 150, 0.20)';
      ctx.beginPath();
      ctx.arc(px + tile * (0.3 + v * 0.4), py + tile * 0.28, tile * 0.17, 0, Math.PI * 2);
      ctx.fill();
      if (v > 0.86) { // dusk orchids in the hedge
        ctx.fillStyle = '#e8a7d8';
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.arc(px + tile * (0.3 + i * 0.2), py + tile * (0.4 + (i % 2) * 0.22), 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // A lit rim where the hedge meets a corridor to the south.
      if (y + 1 < game.maze.rows && game.maze.grid[y + 1][x] === 0) {
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(px, py + tile - 4, tile, 4);
      }
    }
    if (!explored) {
      ctx.fillStyle = 'rgba(6, 14, 26, 0.45)';
      ctx.fillRect(px, py, tile, tile);
    }
  }

  // ---- paths, pickups, gate --------------------------------------------

  drawPaths(game, L, now) {
    const ctx = this.ctx;
    const dotPath = (path, color, radius, alpha) => {
      if (!path || path.length < 2) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      for (let i = 1; i < path.length; i++) {
        const cx = L.originX + (path[i].x + 0.5) * L.tile;
        const cy = L.originY + (path[i].y + 0.5) * L.tile;
        const pulse = 1 + Math.sin(now * 6 - i * 0.7) * 0.25;
        ctx.beginPath();
        ctx.arc(cx, cy, radius * pulse, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };
    dotPath(game.hoverPath, '#bfe9ff', Math.max(2.2, L.tile * 0.075), 0.75);
    if (game.autoPath) {
      dotPath([{ x: game.player.tileX, y: game.player.tileY }, ...game.autoPath],
        P.amberHot, Math.max(3, L.tile * 0.115), 0.98);
    }
    if (game.hintPath) {
      const fade = clamp(game.hintTimer / 0.6, 0, 1);
      dotPath(game.hintPath, P.gold, Math.max(3, L.tile * 0.105), 0.95 * fade);
    }
    if (game.hoverTile && game.hoverPath) {
      const cx = L.originX + (game.hoverTile.x + 0.5) * L.tile;
      const cy = L.originY + (game.hoverTile.y + 0.5) * L.tile;
      ctx.save();
      ctx.strokeStyle = 'rgba(191, 233, 255, 0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, L.tile * 0.34 + Math.sin(now * 5) * 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawPickups(game, L, now) {
    const ctx = this.ctx;
    const { tile, originX: ox, originY: oy } = L;

    for (const mote of game.motes) {
      if (mote.taken) continue;
      const cx = ox + (mote.x + 0.5) * tile;
      const cy = oy + (mote.y + 0.5) * tile + Math.sin(now * 2.4 + mote.x * 1.3 + mote.y) * 2.5;
      const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, tile * 0.3);
      glow.addColorStop(0, 'rgba(255, 184, 77, 0.38)');
      glow.addColorStop(1, 'rgba(255, 138, 61, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(cx - tile * 0.32, cy - tile * 0.32, tile * 0.64, tile * 0.64);
      ctx.fillStyle = P.amberHot;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(2.2, tile * 0.075), 0, Math.PI * 2);
      ctx.fill();
    }

    for (const heart of game.heartsPickups) {
      if (heart.taken) continue;
      const cx = ox + (heart.x + 0.5) * tile;
      const cy = oy + (heart.y + 0.5) * tile + Math.sin(now * 3) * 2;
      const s = tile * 0.3 * (1 + Math.sin(now * 4) * 0.08);
      ctx.save();
      ctx.shadowColor = 'rgba(255, 107, 139, 0.8)';
      ctx.shadowBlur = 14;
      drawHeart(ctx, cx, cy, s, '#ff6b8b');
      ctx.restore();
    }

    for (const shard of game.shards) {
      if (shard.taken) continue;
      const cx = ox + (shard.x + 0.5) * tile;
      const cy = oy + (shard.y + 0.5) * tile + Math.sin(now * 2 + shard.x) * 3;
      const s = tile * 0.34;
      const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, tile * 0.95);
      glow.addColorStop(0, 'rgba(142, 242, 255, 0.5)');
      glow.addColorStop(1, 'rgba(142, 242, 255, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(cx - tile, cy - tile, tile * 2, tile * 2);
      // Rotating crystal: a tall diamond with facet lines.
      const squash = 0.55 + Math.abs(Math.cos(now * 2.2 + shard.y)) * 0.45;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(squash, 1);
      ctx.fillStyle = P.shard;
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.lineTo(s * 0.62, 0);
      ctx.lineTo(0, s);
      ctx.lineTo(-s * 0.62, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = P.shardCore;
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.lineTo(s * 0.3, 0);
      ctx.lineTo(0, s * 0.55);
      ctx.lineTo(-s * 0.3, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.lineTo(0, s);
      ctx.stroke();
      ctx.restore();
      // Sparkles.
      ctx.fillStyle = 'rgba(232, 253, 255, 0.9)';
      for (let i = 0; i < 3; i++) {
        const a = now * 2.6 + i * 2.1 + shard.x;
        const sx = cx + Math.cos(a) * tile * 0.42;
        const sy = cy + Math.sin(a) * tile * 0.3;
        star(ctx, sx, sy, 3.4);
      }
      label(ctx, 'SHARD', cx, cy + tile * 0.62, 9, P.shard);
    }
  }

  drawGate(game, L, now) {
    const ctx = this.ctx;
    const { tile, originX: ox, originY: oy } = L;
    const cx = ox + (game.exit.x + 0.5) * tile;
    const cy = oy + (game.exit.y + 0.5) * tile;
    const open = game.gateOpen;

    // Beacon beam so the way out is never in doubt.
    const beamGrad = ctx.createLinearGradient(0, oy - 30, 0, cy);
    beamGrad.addColorStop(0, open ? 'rgba(255, 217, 138, 0)' : 'rgba(160, 190, 220, 0)');
    beamGrad.addColorStop(1, open ? 'rgba(255, 217, 138, 0.4)' : 'rgba(160, 190, 220, 0.22)');
    ctx.fillStyle = beamGrad;
    const beamW = tile * (open ? 0.62 : 0.4) * (1 + Math.sin(now * 3) * 0.12);
    ctx.fillRect(cx - beamW / 2, oy - 26, beamW, cy - oy + 26);

    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, tile * 1.5);
    glow.addColorStop(0, open ? 'rgba(255, 217, 138, 0.65)' : 'rgba(140, 170, 210, 0.35)');
    glow.addColorStop(1, 'rgba(255, 217, 138, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - tile * 1.6, cy - tile * 1.6, tile * 3.2, tile * 3.2);

    // Stone arch with a sun disc.
    const w = tile * 0.92;
    const h = tile * 1.06;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = open ? '#5a4632' : '#33475e';
    ctx.strokeStyle = open ? P.gold : '#7d97b5';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-w / 2, h / 2);
    ctx.lineTo(-w / 2, -h * 0.12);
    ctx.quadraticCurveTo(0, -h * 0.72, w / 2, -h * 0.12);
    ctx.lineTo(w / 2, h / 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Portal interior.
    const portal = ctx.createRadialGradient(0, 0, 1, 0, 0, w * 0.5);
    if (open) {
      portal.addColorStop(0, '#fff3cf');
      portal.addColorStop(0.55, '#ffb84d');
      portal.addColorStop(1, '#c96a1e');
    } else {
      portal.addColorStop(0, '#274058');
      portal.addColorStop(1, '#101f30');
    }
    ctx.fillStyle = portal;
    ctx.beginPath();
    ctx.moveTo(-w * 0.34, h / 2);
    ctx.lineTo(-w * 0.34, -h * 0.08);
    ctx.quadraticCurveTo(0, -h * 0.52, w * 0.34, -h * 0.08);
    ctx.lineTo(w * 0.34, h / 2);
    ctx.closePath();
    ctx.fill();
    if (open) {
      // Swirling light motes inside the portal.
      ctx.fillStyle = 'rgba(255, 246, 214, 0.9)';
      for (let i = 0; i < 7; i++) {
        const a = now * 2.4 + i * 0.9;
        const r = w * (0.1 + (i % 3) * 0.08);
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r, Math.sin(a) * r * 1.3, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Sealing chains and a lock.
      ctx.strokeStyle = '#aebfd2';
      ctx.lineWidth = 2.4;
      for (const flip of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(-w * 0.4, flip * h * 0.28);
        ctx.quadraticCurveTo(0, flip * h * 0.05, w * 0.4, -flip * h * 0.28);
        ctx.stroke();
      }
      ctx.fillStyle = '#c9b48a';
      roundRect(ctx, -7, -4, 14, 12, 3);
      ctx.fill();
      ctx.strokeStyle = '#c9b48a';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, -4, 5.5, Math.PI, 0);
      ctx.stroke();
      ctx.fillStyle = '#4a3a20';
      ctx.beginPath();
      ctx.arc(0, 2, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    // Sun disc crest.
    ctx.fillStyle = open ? P.gold : '#8fa6bd';
    ctx.beginPath();
    ctx.arc(0, -h * 0.58, tile * 0.13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = open ? P.gold : '#8fa6bd';
    ctx.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + (open ? now * 0.5 : 0);
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * tile * 0.17, -h * 0.58 + Math.sin(a) * tile * 0.17);
      ctx.lineTo(Math.cos(a) * tile * 0.24, -h * 0.58 + Math.sin(a) * tile * 0.24);
      ctx.stroke();
    }
    ctx.restore();
    label(ctx, open ? 'SUN GATE — OPEN' : 'SUN GATE', cx, cy + tile * 0.78, 10,
      open ? P.amberHot : '#aebfd2');
  }

  // ---- creatures --------------------------------------------------------

  drawWisps(game, L, now) {
    const ctx = this.ctx;
    for (const w of game.wisps) {
      // Fading trail.
      for (let i = 0; i < w.trail.length; i++) {
        const t = w.trail[i];
        const a = (i / w.trail.length) * 0.22;
        ctx.fillStyle = `rgba(201, 167, 255, ${a})`;
        ctx.beginPath();
        ctx.arc(L.originX + t.x * L.tile, L.originY + t.y * L.tile,
          L.tile * 0.2 * (i / w.trail.length), 0, Math.PI * 2);
        ctx.fill();
      }
      const cx = L.originX + w.x * L.tile;
      const cy = L.originY + w.y * L.tile + Math.sin(w.phase * 1.6) * 3;
      const r = L.tile * 0.3;
      const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 2.6);
      glow.addColorStop(0, w.chasing ? 'rgba(255, 140, 190, 0.55)' : 'rgba(201, 167, 255, 0.5)');
      glow.addColorStop(1, 'rgba(201, 167, 255, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(cx - r * 2.7, cy - r * 2.7, r * 5.4, r * 5.4);
      // Teardrop body with a wavy skirt.
      ctx.fillStyle = w.chasing ? '#e8a7ff' : P.wisp;
      ctx.beginPath();
      ctx.arc(cx, cy - r * 0.25, r * 0.78, Math.PI, 0);
      for (let i = 0; i <= 4; i++) {
        const x = cx + r * 0.78 - (i / 4) * r * 1.56;
        const y = cy + r * (0.55 + Math.sin(now * 8 + w.phase + i * 1.6) * 0.22);
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = P.wispCore;
      ctx.beginPath();
      ctx.arc(cx, cy - r * 0.3, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      // Eyes: sleepy when wandering, sharp when chasing.
      ctx.fillStyle = '#2a1a4a';
      const eyeY = cy - r * 0.32;
      if (w.chasing) {
        for (const s of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(cx + s * r * 0.42, eyeY - r * 0.16);
          ctx.lineTo(cx + s * r * 0.1, eyeY + r * 0.05);
          ctx.lineTo(cx + s * r * 0.42, eyeY + r * 0.14);
          ctx.closePath();
          ctx.fill();
        }
      } else {
        for (const s of [-1, 1]) {
          ctx.beginPath();
          ctx.arc(cx + s * r * 0.26, eyeY, r * 0.09, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (w.chasing) label(ctx, '!', cx, cy - r * 1.5, 15, '#ff9db0');
    }
  }

  drawPlayer(game, L, now) {
    const ctx = this.ctx;
    const p = game.player;
    const cx = L.originX + p.x * L.tile;
    const bob = p.moving ? Math.abs(Math.sin(p.bobPhase)) * L.tile * 0.07 : Math.sin(now * 2) * 1.2;
    const cy = L.originY + p.y * L.tile - bob;
    const s = L.tile * 1.14;

    // Lantern light pool.
    const light = ctx.createRadialGradient(cx, cy, 0, cx, cy, s * 2.5);
    light.addColorStop(0, 'rgba(255, 196, 96, 0.34)');
    light.addColorStop(0.6, 'rgba(255, 170, 70, 0.12)');
    light.addColorStop(1, 'rgba(255, 170, 70, 0)');
    ctx.fillStyle = light;
    ctx.fillRect(cx - s * 2.6, cy - s * 2.6, s * 5.2, s * 5.2);

    ctx.save();
    if (game.invulnerable > 0 && Math.floor(now * 12) % 2 === 0) ctx.globalAlpha = 0.45;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(cx, L.originY + p.y * s + s * 0.34, s * 0.26, s * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.translate(cx, cy);
    ctx.scale(p.facing, 1);
    // Cloak.
    ctx.fillStyle = '#7a4a21';
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.42);
    ctx.quadraticCurveTo(s * 0.34, -s * 0.1, s * 0.3, s * 0.36);
    ctx.quadraticCurveTo(0, s * 0.46, -s * 0.3, s * 0.36);
    ctx.quadraticCurveTo(-s * 0.34, -s * 0.1, 0, -s * 0.42);
    ctx.fill();
    ctx.fillStyle = '#96602e';
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.42);
    ctx.quadraticCurveTo(s * 0.2, -s * 0.05, s * 0.16, s * 0.36);
    ctx.quadraticCurveTo(0, s * 0.42, -s * 0.05, s * 0.36);
    ctx.quadraticCurveTo(-s * 0.12, -s * 0.05, 0, -s * 0.42);
    ctx.fill();
    // Scarf.
    ctx.fillStyle = '#c94f4f';
    ctx.fillRect(-s * 0.16, -s * 0.22, s * 0.32, s * 0.1);
    const scarfWave = Math.sin(now * 6 + p.bobPhase) * s * 0.05;
    ctx.beginPath();
    ctx.moveTo(-s * 0.16, -s * 0.18);
    ctx.quadraticCurveTo(-s * 0.42, -s * 0.1 + scarfWave, -s * 0.46, s * 0.08 + scarfWave);
    ctx.lineTo(-s * 0.3, s * 0.02);
    ctx.quadraticCurveTo(-s * 0.3, -s * 0.08, -s * 0.14, -s * 0.1);
    ctx.closePath();
    ctx.fill();
    // Hood and face.
    ctx.fillStyle = '#5d3a1a';
    ctx.beginPath();
    ctx.arc(0, -s * 0.34, s * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f2c9a0';
    ctx.beginPath();
    ctx.arc(s * 0.05, -s * 0.32, s * 0.155, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3a2a1a';
    ctx.beginPath();
    ctx.arc(s * 0.11, -s * 0.34, s * 0.032, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#b07a4a';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(s * 0.09, -s * 0.27, s * 0.05, 0.2, Math.PI * 0.8);
    ctx.stroke();
    // Arm + lantern, swinging as she walks.
    const swing = p.moving ? Math.sin(p.bobPhase) * 0.35 : Math.sin(now * 2) * 0.08;
    const lx = s * 0.36 + Math.sin(swing) * s * 0.1;
    const ly = s * 0.02 + Math.cos(swing) * s * 0.12;
    ctx.strokeStyle = '#7a4a21';
    ctx.lineWidth = s * 0.11;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(s * 0.14, -s * 0.12);
    ctx.lineTo(lx, ly - s * 0.14);
    ctx.stroke();
    ctx.strokeStyle = '#2c2c34';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(lx, ly - s * 0.14);
    ctx.lineTo(lx, ly - s * 0.05);
    ctx.stroke();
    ctx.fillStyle = '#2c2c34';
    roundRect(ctx, lx - s * 0.11, ly - s * 0.05, s * 0.22, s * 0.3, 3);
    ctx.fill();
    const flicker = 0.9 + Math.sin(now * 11) * 0.1;
    ctx.fillStyle = P.amberHot;
    roundRect(ctx, lx - s * 0.075, ly - s * 0.01, s * 0.15, s * 0.2 * flicker, 2);
    ctx.fill();
    ctx.fillStyle = '#fff6d6';
    ctx.beginPath();
    ctx.arc(lx, ly + s * 0.09, s * 0.045, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawAtmosphere(game, L, now) {
    const ctx = this.ctx;
    // Fireflies drifting over the hedges.
    for (const f of this.fireflies) {
      const fx = L.originX + ((f.seed * 13.7 + Math.sin(now * f.speed + f.seed) * 60 + now * 6) % L.mazeW);
      const fy = L.originY + ((f.seed * 29.3 + Math.cos(now * f.speed * 1.3 + f.seed) * 40) % L.mazeH);
      const a = 0.25 + 0.75 * Math.abs(Math.sin(now * 1.4 + f.seed));
      ctx.fillStyle = `rgba(255, 224, 150, ${0.75 * a})`;
      ctx.beginPath();
      ctx.arc(fx, fy, f.size, 0, Math.PI * 2);
      ctx.fill();
    }
    // Vignette over the play field.
    const vig = ctx.createRadialGradient(
      L.playW / 2, L.height / 2, L.height * 0.42,
      L.playW / 2, L.height / 2, L.height * 0.95,
    );
    vig.addColorStop(0, 'rgba(4, 10, 18, 0)');
    vig.addColorStop(1, 'rgba(4, 10, 18, 0.42)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, L.playW, L.height);
    void game;
  }

  // ---- header HUD -------------------------------------------------------

  drawHeader(game, L, now) {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = 'rgba(10, 22, 38, 0.92)';
    ctx.fillRect(0, 0, L.playW, HEADER_H);
    ctx.fillStyle = 'rgba(247, 201, 72, 0.5)';
    ctx.fillRect(0, HEADER_H - 2, L.playW, 2);

    ctx.textAlign = 'left';
    ctx.fillStyle = P.parchment;
    ctx.font = `700 25px ${FONT_SERIF}`;
    ctx.fillText(TITLE, 22, 33);
    ctx.fillStyle = P.parchmentDim;
    ctx.font = `italic 14px ${FONT_SERIF}`;
    ctx.fillText(`${SUBTITLE} · Depth ${['I', 'II', 'III'][game.depthIndex]} · seed ${game.seed}`, 23, 55);

    // Objective pill.
    ctx.font = `600 14.5px ${FONT_SANS}`;
    const objText = game.objective;
    const objW = ctx.measureText(objText).width + 34;
    const objX = 22;
    const objY = 80;
    ctx.fillStyle = game.gateOpen ? 'rgba(247, 201, 72, 0.2)' : 'rgba(46, 139, 122, 0.22)';
    roundRect(ctx, objX, objY - 14, objW, 21, 10);
    ctx.fill();
    ctx.strokeStyle = game.gateOpen ? P.gold : P.tealLight;
    ctx.lineWidth = 1;
    roundRect(ctx, objX, objY - 14, objW, 21, 10);
    ctx.stroke();
    ctx.fillStyle = game.gateOpen ? P.amberHot : '#a8e6cf';
    ctx.fillText(objText, objX + 17, objY + 1);

    // Stat chips on the right of the header.
    const chips = [
      { label: 'TIME', value: formatTime(game.time), color: P.parchment },
      { label: 'STEPS', value: String(game.steps), color: P.parchment },
      { label: 'SHARDS', value: `${game.shardsHeld}/${SHARDS_REQUIRED}`, color: P.shard },
      { label: 'SCORE', value: String(game.score + game.totalScore), color: P.gold },
    ];
    let chipX = L.playW - 18;
    ctx.textAlign = 'center';
    for (let i = chips.length - 1; i >= 0; i--) {
      const chip = chips[i];
      const w = 104;
      chipX -= w + 10;
      ctx.fillStyle = 'rgba(16, 35, 58, 0.95)';
      roundRect(ctx, chipX, 12, w, 74, 10);
      ctx.fill();
      ctx.strokeStyle = P.panelEdge;
      ctx.stroke();
      ctx.fillStyle = P.parchmentDim;
      ctx.font = `700 10.5px ${FONT_SANS}`;
      ctx.fillText(chip.label, chipX + w / 2, 34);
      ctx.fillStyle = chip.color;
      ctx.font = `700 24px ${FONT_MONO}`;
      ctx.fillText(chip.value, chipX + w / 2, 68);
    }
    // Hearts beside the chips.
    let heartX = chipX - 26;
    for (let i = game.hearts - 1; i >= 0; i--) {
      const pulse = 1 + Math.sin(now * 4 + i) * 0.06;
      drawHeart(ctx, heartX, 48, 13 * pulse, '#ff6b8b');
      heartX -= 30;
    }
    ctx.restore();
  }

  // ---- side panel: chart, stats, legend, controls ----------------------

  drawPanel(game, L, now) {
    const ctx = this.ctx;
    const x = L.panelX;
    ctx.save();
    const grad = ctx.createLinearGradient(x, 0, x + PANEL_W, 0);
    grad.addColorStop(0, '#0e2238');
    grad.addColorStop(1, '#0a1a2c');
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, PANEL_W, L.height);
    ctx.fillStyle = 'rgba(247, 201, 72, 0.5)';
    ctx.fillRect(x, 0, 2, L.height);

    const pad = 20;
    const innerW = PANEL_W - pad * 2;
    let y = 30;

    ctx.textAlign = 'left';
    ctx.fillStyle = P.parchment;
    ctx.font = `700 17px ${FONT_SERIF}`;
    ctx.fillText("Apprentice's Chart", x + pad, y);
    ctx.fillStyle = P.parchmentDim;
    ctx.font = `12.5px ${FONT_SANS}`;
    ctx.fillText('The map fills as your lantern explores.', x + pad, y + 19);
    y += 32;

    y = this.drawMinimap(game, x + pad, y, innerW, now);
    y += 14;

    // Explored progress bar.
    const pct = game.exploredPercent();
    ctx.fillStyle = P.parchmentDim;
    ctx.font = `700 11px ${FONT_SANS}`;
    ctx.fillText('CHARTED', x + pad, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = P.parchment;
    ctx.font = `700 13px ${FONT_MONO}`;
    ctx.fillText(`${pct}%`, x + pad + innerW, y);
    ctx.textAlign = 'left';
    y += 7;
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    roundRect(ctx, x + pad, y, innerW, 9, 4);
    ctx.fill();
    const barGrad = ctx.createLinearGradient(x + pad, 0, x + pad + innerW, 0);
    barGrad.addColorStop(0, P.tealLight);
    barGrad.addColorStop(1, P.gold);
    ctx.fillStyle = barGrad;
    if (pct > 0) {
      roundRect(ctx, x + pad, y, Math.max(9, (innerW * pct) / 100), 9, 4);
      ctx.fill();
    }
    y += 26;

    // Run ledger.
    const rows = [
      ['Depth', `${game.depthIndex + 1} of 3`],
      ['Par', `${game.parSteps} steps · ${formatClock(game.parSeconds)}`],
      ['Ember motes', `${game.motesHeld} / ${game.motes.length}`],
      ['Penalties', game.penaltyTime > 0 ? `+${game.penaltyTime}s` : 'none'],
      ['Hint', game.hintCooldown > 0 ? `ready in ${game.hintCooldown.toFixed(0)}s` : 'ready (H, +3s)'],
      ['Best score', game.best ? String(game.best.score) : '—'],
    ];
    ctx.font = `13px ${FONT_SANS}`;
    for (const [k, v] of rows) {
      ctx.fillStyle = P.parchmentDim;
      ctx.fillText(k, x + pad, y);
      ctx.textAlign = 'right';
      ctx.fillStyle = P.parchment;
      ctx.font = `600 13px ${FONT_MONO}`;
      ctx.fillText(v, x + pad + innerW, y);
      ctx.textAlign = 'left';
      ctx.font = `13px ${FONT_SANS}`;
      y += 19;
    }
    y += 6;
    ctx.strokeStyle = 'rgba(201, 180, 138, 0.25)';
    ctx.beginPath();
    ctx.moveTo(x + pad, y);
    ctx.lineTo(x + pad + innerW, y);
    ctx.stroke();
    y += 20;

    // Legend.
    ctx.fillStyle = P.parchment;
    ctx.font = `700 14px ${FONT_SERIF}`;
    ctx.fillText('Legend', x + pad, y);
    y += 8;
    const legend = [
      ['player', 'You, with the lantern'],
      ['shard', 'Atlas Shard — collect 3'],
      ['gate', 'Sun Gate — the way out'],
      ['wisp', 'Wisp — avoid its sting'],
      ['mote', 'Ember mote — bonus score'],
    ];
    for (const [kind, text] of legend) {
      y += 18;
      this.legendIcon(kind, x + pad + 9, y - 4, now);
      ctx.fillStyle = P.parchmentDim;
      ctx.font = `13px ${FONT_SANS}`;
      ctx.fillText(text, x + pad + 28, y);
    }
    y += 14;
    ctx.strokeStyle = 'rgba(201, 180, 138, 0.25)';
    ctx.beginPath();
    ctx.moveTo(x + pad, y);
    ctx.lineTo(x + pad + innerW, y);
    ctx.stroke();
    y += 21;

    ctx.fillStyle = P.parchment;
    ctx.font = `700 14px ${FONT_SERIF}`;
    ctx.fillText('Controls', x + pad, y);
    y += 6;
    const controls = [
      'WASD / arrows — walk · Shift — sprint',
      'Mouse — preview path · click — walk there',
      'H — lantern hint (+3s) · P — pause',
      'R — retry depth · N — new seed · M — mute',
    ];
    ctx.fillStyle = P.parchmentDim;
    ctx.font = `12.5px ${FONT_SANS}`;
    for (const line of controls) {
      y += 17.5;
      ctx.fillText(line, x + pad, y);
    }
    ctx.restore();
  }

  legendIcon(kind, cx, cy, now) {
    const ctx = this.ctx;
    if (kind === 'player') {
      ctx.fillStyle = '#96602e';
      ctx.beginPath();
      ctx.arc(cx, cy, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = P.amberHot;
      ctx.beginPath();
      ctx.arc(cx + 7, cy + 3, 3.4, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 'shard') {
      ctx.fillStyle = P.shard;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 9);
      ctx.lineTo(cx + 5.5, cy);
      ctx.lineTo(cx, cy + 9);
      ctx.lineTo(cx - 5.5, cy);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = P.shardCore;
      ctx.beginPath();
      ctx.arc(cx, cy, 2, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 'gate') {
      ctx.strokeStyle = P.gold;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(cx - 7, cy + 8);
      ctx.lineTo(cx - 7, cy - 2);
      ctx.quadraticCurveTo(cx, cy - 11, cx + 7, cy - 2);
      ctx.lineTo(cx + 7, cy + 8);
      ctx.stroke();
      ctx.fillStyle = P.amber;
      ctx.beginPath();
      ctx.arc(cx, cy + 1, 3.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 'wisp') {
      ctx.fillStyle = P.wisp;
      ctx.beginPath();
      ctx.arc(cx, cy - 1, 7, Math.PI, 0);
      ctx.lineTo(cx + 7, cy + 7);
      ctx.lineTo(cx + 2, cy + 4);
      ctx.lineTo(cx - 2, cy + 7);
      ctx.lineTo(cx - 7, cy + 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#2a1a4a';
      ctx.beginPath();
      ctx.arc(cx - 2.4, cy - 1, 1.3, 0, Math.PI * 2);
      ctx.arc(cx + 2.4, cy - 1, 1.3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const a = 0.6 + Math.sin(now * 3) * 0.4;
      ctx.fillStyle = `rgba(255, 184, 77, ${a})`;
      ctx.beginPath();
      ctx.arc(cx, cy, 4.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = P.amberHot;
      ctx.beginPath();
      ctx.arc(cx, cy, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawMinimap(game, x, y, width, now) {
    const ctx = this.ctx;
    const cell = width / game.maze.cols;
    const height = cell * game.maze.rows;

    // Parchment frame.
    ctx.save();
    ctx.fillStyle = '#08131f';
    roundRect(ctx, x - 5, y - 5, width + 10, height + 10, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(201, 180, 138, 0.55)';
    ctx.lineWidth = 1.5;
    roundRect(ctx, x - 5, y - 5, width + 10, height + 10, 8);
    ctx.stroke();

    for (let ty = 0; ty < game.maze.rows; ty++) {
      for (let tx = 0; tx < game.maze.cols; tx++) {
        const px = x + tx * cell;
        const py = y + ty * cell;
        if (!game.isExplored(tx, ty)) {
          // Uncharted: dark glass with a faint diagonal hatch.
          ctx.fillStyle = '#0a1a2a';
          ctx.fillRect(px, py, cell + 0.5, cell + 0.5);
          continue;
        }
        if (game.maze.grid[ty][tx] === 1) {
          ctx.fillStyle = '#1e4d33';
          ctx.fillRect(px, py, cell + 0.5, cell + 0.5);
        } else {
          ctx.fillStyle = '#d9c69a';
          ctx.fillRect(px, py, cell + 0.5, cell + 0.5);
        }
      }
    }

    // Start marker.
    ctx.fillStyle = '#7a4a21';
    ctx.beginPath();
    ctx.arc(x + (game.start.x + 0.5) * cell, y + (game.start.y + 0.5) * cell, cell * 0.3, 0, Math.PI * 2);
    ctx.fill();

    // Shards and motes once charted.
    for (const mote of game.motes) {
      if (mote.taken || !game.isExplored(mote.x, mote.y)) continue;
      ctx.fillStyle = P.ember;
      ctx.beginPath();
      ctx.arc(x + (mote.x + 0.5) * cell, y + (mote.y + 0.5) * cell, Math.max(1.6, cell * 0.16), 0, Math.PI * 2);
      ctx.fill();
    }
    for (const shard of game.shards) {
      if (shard.taken) continue;
      const cx = x + (shard.x + 0.5) * cell;
      const cy = y + (shard.y + 0.5) * cell;
      ctx.fillStyle = P.shard;
      ctx.strokeStyle = '#0a3a44';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, cy - cell * 0.55);
      ctx.lineTo(cx + cell * 0.4, cy);
      ctx.lineTo(cx, cy + cell * 0.55);
      ctx.lineTo(cx - cell * 0.4, cy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // The Sun Gate is always charted as a beacon — the way out.
    const gx = x + (game.exit.x + 0.5) * cell;
    const gy = y + (game.exit.y + 0.5) * cell;
    const pulse = 1 + Math.sin(now * 4) * 0.18;
    ctx.strokeStyle = game.gateOpen ? P.gold : '#aebfd2';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(gx, gy, cell * 0.85 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = game.gateOpen ? P.gold : '#5a718c';
    ctx.beginPath();
    ctx.moveTo(gx - cell * 0.42, gy + cell * 0.5);
    ctx.lineTo(gx - cell * 0.42, gy - cell * 0.1);
    ctx.quadraticCurveTo(gx, gy - cell * 0.72, gx + cell * 0.42, gy - cell * 0.1);
    ctx.lineTo(gx + cell * 0.42, gy + cell * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = game.gateOpen ? '#fff3cf' : '#22364c';
    ctx.beginPath();
    ctx.arc(gx, gy + cell * 0.12, cell * 0.2, 0, Math.PI * 2);
    ctx.fill();
    label(ctx, 'EXIT', gx, gy - cell * 1.15 < y + 13 ? gy + cell * 1.55 : gy - cell * 1.15, 9.5, game.gateOpen ? P.amberHot : '#aebfd2');

    // Wisps show on the chart when near the lantern.
    for (const w of game.wisps) {
      if (!game.isExplored(w.tileX, w.tileY)) continue;
      ctx.fillStyle = P.wisp;
      ctx.beginPath();
      ctx.arc(x + w.x * cell, y + w.y * cell, Math.max(2.4, cell * 0.3), 0, Math.PI * 2);
      ctx.fill();
    }

    // Player arrow with a soft halo.
    const px = x + game.player.x * cell;
    const py = y + game.player.y * cell;
    const halo = ctx.createRadialGradient(px, py, 0, px, py, cell * 1.7);
    halo.addColorStop(0, 'rgba(255, 196, 96, 0.55)');
    halo.addColorStop(1, 'rgba(255, 196, 96, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(px - cell * 1.8, py - cell * 1.8, cell * 3.6, cell * 3.6);
    ctx.fillStyle = '#c94f4f';
    ctx.strokeStyle = '#fff3cf';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(px, py, Math.max(3.4, cell * 0.42), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return y + height + 5;
  }

  // ---- overlays ---------------------------------------------------------

  drawFlash(game, L) {
    const ctx = this.ctx;
    const alpha = clamp(game.flash.timer / 0.5, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `700 21px ${FONT_SERIF}`;
    const w = ctx.measureText(game.flash.text).width + 44;
    const x = (L.playW - w) / 2;
    const y = HEADER_H + 18;
    ctx.fillStyle = 'rgba(8, 18, 32, 0.88)';
    roundRect(ctx, x, y, w, 40, 12);
    ctx.fill();
    ctx.strokeStyle = game.flash.color;
    ctx.lineWidth = 1.5;
    roundRect(ctx, x, y, w, 40, 12);
    ctx.stroke();
    ctx.fillStyle = game.flash.color;
    ctx.textAlign = 'center';
    ctx.fillText(game.flash.text, L.playW / 2, y + 27);
    ctx.restore();
  }

  overlayCard(L, w, h) {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = 'rgba(4, 10, 18, 0.62)';
    ctx.fillRect(0, 0, L.playW, L.height);
    const x = (L.playW - w) / 2;
    const y = (L.height - h) / 2;
    const grad = ctx.createLinearGradient(0, y, 0, y + h);
    grad.addColorStop(0, '#14304e');
    grad.addColorStop(1, '#0c2036');
    ctx.fillStyle = grad;
    roundRect(ctx, x, y, w, h, 18);
    ctx.fill();
    ctx.strokeStyle = 'rgba(247, 201, 72, 0.65)';
    ctx.lineWidth = 2;
    roundRect(ctx, x, y, w, h, 18);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(201, 180, 138, 0.3)';
    ctx.lineWidth = 1;
    roundRect(ctx, x + 8, y + 8, w - 16, h - 16, 13);
    ctx.stroke();
    ctx.restore();
    return { x, y, w, h, cx: L.playW / 2 };
  }

  button(id, cx, y, w, h, text, primary = true) {
    const ctx = this.ctx;
    const x = cx - w / 2;
    ctx.save();
    const grad = ctx.createLinearGradient(0, y, 0, y + h);
    if (primary) {
      grad.addColorStop(0, '#f7c948');
      grad.addColorStop(1, '#d99a26');
    } else {
      grad.addColorStop(0, '#1d3d5c');
      grad.addColorStop(1, '#14304e');
    }
    ctx.fillStyle = grad;
    roundRect(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.strokeStyle = primary ? '#ffe1a0' : P.panelEdge;
    ctx.lineWidth = 1.5;
    roundRect(ctx, x, y, w, h, 12);
    ctx.stroke();
    ctx.fillStyle = primary ? '#3a2a08' : P.parchment;
    ctx.font = `700 17px ${FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText(text, cx, y + h / 2 + 6);
    ctx.restore();
    this.buttons.push({ id, x, y, w, h });
  }

  drawTitle(game, L, now) {
    const ctx = this.ctx;
    const card = this.overlayCard(L, 600, 520);
    let y = card.y + 74;
    ctx.save();
    ctx.textAlign = 'center';
    // Sun crest.
    ctx.fillStyle = P.gold;
    ctx.beginPath();
    ctx.arc(card.cx, y - 26, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = P.gold;
    ctx.lineWidth = 3;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + now * 0.25;
      ctx.beginPath();
      ctx.moveTo(card.cx + Math.cos(a) * 23, y - 26 + Math.sin(a) * 23);
      ctx.lineTo(card.cx + Math.cos(a) * 32, y - 26 + Math.sin(a) * 32);
      ctx.stroke();
    }
    ctx.fillStyle = P.parchment;
    ctx.font = `700 46px ${FONT_SERIF}`;
    ctx.fillText(TITLE, card.cx, y + 38);
    ctx.fillStyle = P.amberHot;
    ctx.font = `italic 20px ${FONT_SERIF}`;
    ctx.fillText(SUBTITLE, card.cx, y + 68);
    ctx.fillStyle = P.parchmentDim;
    ctx.font = `15.5px ${FONT_SANS}`;
    const lines = [
      'Dusk floods the old glasshouse, and its hedge-maze',
      'has forgotten the way out. You are the lantern-keeper\'s',
      'apprentice: chart the maze as you walk, gather the',
      '3 Atlas Shards, unseal the Sun Gate and escape —',
      'through three depths, against the clock,',
      'while the wisps drift between the hedges.',
    ];
    let ly = y + 104;
    for (const line of lines) {
      ctx.fillText(line, card.cx, ly);
      ly += 23;
    }
    ctx.fillStyle = P.parchment;
    ctx.font = `600 14.5px ${FONT_SANS}`;
    ctx.fillText('WASD / arrows walk · Shift sprints · click a tile to walk there', card.cx, ly + 12);
    ctx.fillStyle = P.parchmentDim;
    ctx.font = `13.5px ${FONT_SANS}`;
    ctx.fillText('H hint (+3s) · P pause · R retry · N new seed · M mute', card.cx, ly + 36);
    if (game.best) {
      ctx.fillStyle = P.gold;
      ctx.font = `600 14px ${FONT_MONO}`;
      ctx.fillText(`Best score ${game.best.score} · ${formatTime(game.best.time)}`, card.cx, ly + 62);
    }
    ctx.restore();
    this.button('start', card.cx, card.y + card.h - 82, 250, 52, 'Light the lantern  →');
  }

  drawHelp(game, L) {
    const ctx = this.ctx;
    const card = this.overlayCard(L, 560, 470);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = P.parchment;
    ctx.font = `700 32px ${FONT_SERIF}`;
    ctx.fillText('How to play', card.cx, card.y + 58);
    ctx.textAlign = 'left';
    const rows = [
      ['Goal', 'Collect 3 Atlas Shards, then escape through the Sun Gate.'],
      ['Chart', 'Your lantern charts the map (right) as you explore.'],
      ['Clock', 'Every run is timed and step-counted; beat par for bonus.'],
      ['Wisps', 'A sting costs a heart and +5s. Sprint (Shift) to slip past.'],
      ['Mouse', 'Hover previews the route; click walks there automatically.'],
      ['Hint', 'H lights the way to the next shard for 2.5s, costing +3s.'],
      ['Keys', 'P pause · R retry depth · N new seed · M mute · ? help'],
    ];
    let y = card.y + 102;
    for (const [k, v] of rows) {
      ctx.fillStyle = P.gold;
      ctx.font = `700 15px ${FONT_SANS}`;
      ctx.fillText(k, card.x + 42, y);
      ctx.fillStyle = P.parchmentDim;
      ctx.font = `14.5px ${FONT_SANS}`;
      ctx.fillText(v, card.x + 118, y);
      y += 38;
    }
    ctx.restore();
    this.button('close-help', card.cx, card.y + card.h - 76, 220, 48, 'Back to the maze');
    void game;
  }

  drawPaused(game, L) {
    const ctx = this.ctx;
    const card = this.overlayCard(L, 420, 320);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = P.parchment;
    ctx.font = `700 36px ${FONT_SERIF}`;
    ctx.fillText('Paused', card.cx, card.y + 76);
    ctx.fillStyle = P.parchmentDim;
    ctx.font = `15px ${FONT_SANS}`;
    ctx.fillText(`Time ${formatTime(game.time)} · Steps ${game.steps} · Shards ${game.shardsHeld}/${SHARDS_REQUIRED}`,
      card.cx, card.y + 110);
    ctx.restore();
    this.button('resume', card.cx, card.y + 140, 240, 50, 'Resume');
    this.button('restart', card.cx, card.y + 204, 240, 50, 'Retry this depth', false);
  }

  resultRows(game) {
    const r = game.result;
    if (!r) return [];
    return [
      ['Time', `${formatTime(r.time)}  (par ${formatClock(r.parSeconds)})`],
      ['Steps', `${r.steps}  (par ${r.parSteps})`],
      ['Ember motes', `${r.motes} / ${r.motesTotal}`],
      ['Charted', `${r.explored}%`],
      ['Hearts kept', String(r.hearts)],
      ['Pickup score', String(r.pickups)],
      ['Par bonus', `+${r.parBonus}`],
      ['Chart bonus', `+${r.exploredBonus}`],
      ['Depth score', String(r.depthScore)],
    ];
  }

  drawDepthClear(game, L, now) {
    const ctx = this.ctx;
    const card = this.overlayCard(L, 520, 540);
    const r = game.result;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = P.amberHot;
    ctx.font = `700 36px ${FONT_SERIF}`;
    ctx.fillText('Depth cleared!', card.cx, card.y + 62);
    ctx.fillStyle = P.parchmentDim;
    ctx.font = `italic 16px ${FONT_SERIF}`;
    ctx.fillText(game.depth.name, card.cx, card.y + 90);
    // Grade medallion.
    const gy = card.y + 138;
    ctx.fillStyle = 'rgba(247, 201, 72, 0.16)';
    ctx.beginPath();
    ctx.arc(card.cx, gy, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = P.gold;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = P.gold;
    ctx.font = `700 40px ${FONT_SERIF}`;
    ctx.fillText(r ? r.grade : '—', card.cx, gy + 14);
    ctx.textAlign = 'left';
    let y = card.y + 206;
    for (const [k, v] of this.resultRows(game)) {
      const strong = k === 'Depth score';
      ctx.fillStyle = strong ? P.gold : P.parchmentDim;
      ctx.font = `${strong ? '700' : '400'} 15px ${FONT_SANS}`;
      ctx.fillText(k, card.x + 70, y);
      ctx.textAlign = 'right';
      ctx.fillStyle = strong ? P.gold : P.parchment;
      ctx.font = `${strong ? '700' : '600'} 15px ${FONT_MONO}`;
      ctx.fillText(v, card.x + card.w - 70, y);
      ctx.textAlign = 'left';
      y += 27;
    }
    ctx.restore();
    void now;
    this.button('next-depth', card.cx, card.y + card.h - 76, 280, 52, 'Descend to the next depth  →');
  }

  drawFailed(game, L) {
    const ctx = this.ctx;
    const card = this.overlayCard(L, 500, 400);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff9db0';
    ctx.font = `700 36px ${FONT_SERIF}`;
    ctx.fillText('The lantern gutters out', card.cx, card.y + 74);
    ctx.fillStyle = P.parchmentDim;
    ctx.font = `15.5px ${FONT_SANS}`;
    const lines = [
      'The wisps have had their fun. The chart you drew',
      'is still good — the maze has not moved.',
      '',
      `Time ${formatTime(game.time)} · Steps ${game.steps} · ` +
        `Shards ${game.shardsHeld}/${SHARDS_REQUIRED} · Charted ${game.exploredPercent()}%`,
    ];
    let y = card.y + 118;
    for (const line of lines) {
      ctx.fillText(line, card.cx, y);
      y += 26;
    }
    ctx.restore();
    this.button('retry', card.cx, card.y + card.h - 150, 260, 52, 'Relight and retry');
    this.button('new-seed', card.cx, card.y + card.h - 84, 260, 52, 'New seed (N)', false);
  }

  drawVictory(game, L, now) {
    const ctx = this.ctx;
    const card = this.overlayCard(L, 560, 560);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = P.gold;
    ctx.font = `700 40px ${FONT_SERIF}`;
    ctx.fillText('The Atlas is complete', card.cx, card.y + 70);
    ctx.fillStyle = P.parchmentDim;
    ctx.font = `italic 16.5px ${FONT_SERIF}`;
    ctx.fillText('Three depths charted. The Sun Gate closes behind you', card.cx, card.y + 100);
    ctx.fillText('on a conservatory that finally knows its own shape.', card.cx, card.y + 124);
    // Confetti embers.
    for (let i = 0; i < 36; i++) {
      const fx = card.x + ((i * 137.5 + now * 24) % card.w);
      const fy = card.y + ((i * 89.3 + now * (18 + (i % 5) * 7)) % (card.h - 160));
      ctx.fillStyle = i % 3 === 0 ? P.shard : P.amber;
      ctx.globalAlpha = 0.5 + Math.sin(now * 3 + i) * 0.3;
      ctx.beginPath();
      ctx.arc(fx, fy, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    let y = card.y + 196;
    const rows = [
      ['Total time', formatTime(game.totalTime)],
      ['Final depth grade', game.result ? game.result.grade : '—'],
      ['Best score', game.best ? String(game.best.score) : String(game.totalScore)],
    ];
    ctx.textAlign = 'left';
    for (const [k, v] of rows) {
      ctx.fillStyle = P.parchmentDim;
      ctx.font = `15px ${FONT_SANS}`;
      ctx.fillText(k, card.x + 80, y);
      ctx.textAlign = 'right';
      ctx.fillStyle = P.parchment;
      ctx.font = `700 17px ${FONT_MONO}`;
      ctx.fillText(v, card.x + card.w - 80, y);
      ctx.textAlign = 'left';
      y += 34;
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = P.gold;
    ctx.font = `700 21px ${FONT_SANS}`;
    ctx.fillText('TOTAL SCORE', card.cx, y + 22);
    ctx.font = `700 54px ${FONT_MONO}`;
    ctx.fillText(String(game.totalScore), card.cx, y + 82);
    ctx.restore();
    this.button('play-again', card.cx, card.y + card.h - 80, 270, 52, 'Chart a new seed  →');
  }
}

// ---- small drawing helpers ----------------------------------------------

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function flame(ctx, cx, baseY, size, phase) {
  const sway = Math.sin(phase) * size * 0.35;
  ctx.beginPath();
  ctx.moveTo(cx - size * 0.7, baseY);
  ctx.quadraticCurveTo(cx - size * 0.75, baseY - size * 1.1, cx + sway, baseY - size * 2);
  ctx.quadraticCurveTo(cx + size * 0.75, baseY - size * 1.1, cx + size * 0.7, baseY);
  ctx.quadraticCurveTo(cx, baseY + size * 0.35, cx - size * 0.7, baseY);
  ctx.fill();
}

function star(ctx, cx, cy, r) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r * 0.28, cy - r * 0.28);
  ctx.lineTo(cx + r, cy);
  ctx.lineTo(cx + r * 0.28, cy + r * 0.28);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx - r * 0.28, cy + r * 0.28);
  ctx.lineTo(cx - r, cy);
  ctx.lineTo(cx - r * 0.28, cy - r * 0.28);
  ctx.closePath();
  ctx.fill();
}

function drawHeart(ctx, cx, cy, s, color) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx, cy + s * 0.85);
  ctx.bezierCurveTo(cx - s * 1.25, cy + s * 0.05, cx - s * 0.72, cy - s * 0.95, cx, cy - s * 0.32);
  ctx.bezierCurveTo(cx + s * 0.72, cy - s * 0.95, cx + s * 1.25, cy + s * 0.05, cx, cy + s * 0.85);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath();
  ctx.arc(cx - s * 0.38, cy - s * 0.34, s * 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function label(ctx, text, cx, cy, size, color) {
  ctx.save();
  ctx.font = `700 ${size}px ${FONT_SANS}`;
  ctx.textAlign = 'center';
  const w = ctx.measureText(text).width + 10;
  ctx.fillStyle = 'rgba(6, 14, 26, 0.72)';
  roundRect(ctx, cx - w / 2, cy - size - 3, w, size + 7, 5);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillText(text, cx, cy);
  ctx.restore();
}

export { lerp };
