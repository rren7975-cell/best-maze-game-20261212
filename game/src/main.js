// Emberwick Atlas — The Sunken Conservatory
// Entry point: wires state, input, audio and rendering into the frame loop,
// handles overlay buttons and keyboard actions, and applies deterministic
// screenshot scenes when the URL asks for one (?shot=cover&seed=7).

import { Game, MODE } from './state.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { SoundBank } from './audio.js';
import { applyShot } from './shots.js';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const params = new URLSearchParams(location.search);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const game = new Game(Number.isFinite(seedParam) ? seedParam : 7);
const renderer = new Renderer(canvas);
const sound = new SoundBank();

const shot = params.get('shot');
if (shot) applyShot(game, shot);

let cssWidth = window.innerWidth;
let cssHeight = window.innerHeight;

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cssWidth = window.innerWidth;
  cssHeight = window.innerHeight;
  canvas.width = Math.round(cssWidth * dpr);
  canvas.height = Math.round(cssHeight * dpr);
  canvas.style.width = `${cssWidth}px`;
  canvas.style.height = `${cssHeight}px`;
  renderer.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

function announce() {
  if (!status) return;
  status.textContent = `${game.objective}. Time ${Math.floor(game.time)} seconds, `
    + `${game.steps} steps, ${game.shardsHeld} of 3 shards, `
    + `${game.exploredPercent()} percent charted.`;
}

function doAction(action) {
  sound.ensure();
  switch (action) {
    case 'hint':
      game.useHint();
      break;
    case 'pause':
      if (game.mode === MODE.PLAYING) game.mode = MODE.PAUSED;
      else if (game.mode === MODE.PAUSED) game.mode = MODE.PLAYING;
      else if (game.mode === MODE.HELP) game.mode = MODE.PLAYING;
      break;
    case 'help':
      if (game.mode === MODE.PLAYING || game.mode === MODE.PAUSED) game.mode = MODE.HELP;
      else if (game.mode === MODE.HELP) game.mode = MODE.PLAYING;
      break;
    case 'restart':
      if (game.mode !== MODE.TITLE) game.restartSameDepth();
      break;
    case 'new-seed':
      game.nextSeed();
      break;
    case 'mute':
      game.muted = !game.muted;
      sound.setMuted(game.muted);
      game.flash = {
        text: game.muted ? 'Sound off' : 'Sound on',
        color: '#c9b48a', timer: 1.2,
      };
      break;
    case 'confirm':
      if (game.mode === MODE.TITLE) game.startGame();
      else if (game.mode === MODE.DEPTH_CLEAR) game.nextDepth();
      else if (game.mode === MODE.FAILED) game.restartSameDepth();
      else if (game.mode === MODE.VICTORY) game.nextSeed();
      else if (game.mode === MODE.HELP) game.mode = MODE.PLAYING;
      break;
    default:
      break;
  }
  announce();
}

function doButton(id) {
  sound.ensure();
  switch (id) {
    case 'start': game.startGame(); break;
    case 'resume': game.mode = MODE.PLAYING; break;
    case 'restart': game.restartSameDepth(); break;
    case 'retry': game.restartSameDepth(); break;
    case 'new-seed': game.nextSeed(); break;
    case 'next-depth': game.nextDepth(); break;
    case 'play-again': game.nextSeed(); break;
    case 'close-help': game.mode = MODE.PLAYING; break;
    default: break;
  }
  announce();
}

const input = new Input(canvas, {
  tileFromPoint: (x, y) => renderer.tileAt(game, x, y, cssWidth, cssHeight),
  onAction: doAction,
  onHover: (tile) => game.setHover(tile),
  onClick: (x, y, tile) => {
    sound.ensure();
    const hit = renderer.buttons.find(
      (b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h,
    );
    if (hit) {
      doButton(hit.id);
      return;
    }
    if (game.mode === MODE.PLAYING) game.clickTile(tile);
  },
});
void input;

let last = performance.now();
let dripTimer = 4;
let announceTimer = 0;

function frame(nowMs) {
  const dt = Math.min(0.05, (nowMs - last) / 1000);
  last = nowMs;
  const now = nowMs / 1000;

  // Screenshot scenes hold their staged moment still (rendering and
  // animation continue; the simulation does not drift away from it).
  if (!shot) game.update(dt, input.axes());
  for (const event of game.drainEvents()) sound.play(event);

  // Occasional water drips in the flooded glasshouse.
  dripTimer -= dt;
  if (dripTimer <= 0) {
    dripTimer = 3 + Math.random() * 6;
    if (game.mode === MODE.PLAYING) sound.drip();
  }

  announceTimer -= dt;
  if (announceTimer <= 0) {
    announceTimer = 2;
    announce();
  }

  renderer.draw(game, cssWidth, cssHeight, now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
announce();
