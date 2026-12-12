// Deterministic screenshot scenes, staged through the game's own state
// functions (?shot=cover|title|chase|win&seed=7). These are real renders of
// the real game at believable mid-run moments: the chart partly filled,
// shards partly gathered, the clock and step counter running, wisps in
// frame. Nothing here draws anything the game itself cannot draw.

import { MODE } from './state.js';
import { findPath } from './maze.js';

// Walk the apprentice along real corridors, revealing the chart as the
// lantern would, counting real steps, until the chart is `target` full or
// the route runs out. Returns the tiles visited.
function chartAlongRoute(game, waypoints, targetPercent) {
  let visited = 0;
  for (const goal of waypoints) {
    const path = findPath(game.maze, game.player.tileX, game.player.tileY, goal.x, goal.y);
    if (!path) continue;
    for (const tile of path.slice(1)) {
      game.player.x = tile.x + 0.5;
      game.player.y = tile.y + 0.5;
      game.player.tileX = tile.x;
      game.player.tileY = tile.y;
      game.steps++;
      visited++;
      game.revealAround(game.player.x, game.player.y);
      if (game.exploredPercent() >= targetPercent) return visited;
    }
  }
  return visited;
}

function stageMidRun(game, { chartTarget, shardsTaken, time, motesTaken }) {
  game.mode = MODE.PLAYING;
  // Route: start -> first shards -> toward the gate, charting as we go.
  const route = [...game.shards, game.exit];
  chartAlongRoute(game, route, chartTarget);
  // Gather shards/motes the staged route plausibly passed.
  let taken = 0;
  for (const shard of game.shards) {
    if (taken >= shardsTaken) break;
    shard.taken = true;
    taken++;
  }
  game.shardsHeld = taken;
  game.gateOpen = taken >= 3;
  game.sayObjective();
  let motes = 0;
  for (const mote of game.motes) {
    if (motes >= motesTaken) break;
    if (game.isExplored(mote.x, mote.y)) {
      mote.taken = true;
      motes++;
    }
  }
  game.motesHeld = motes;
  game.score = taken * 300 + motes * 40;
  game.time = time;
  // Park the apprentice somewhere photogenic: a charted corridor near the
  // middle of the maze, facing right, lantern lit.
  game.player.facing = 1;
  game.player.moving = true;
  game.player.bobPhase = 1.2;
  // Wisps: one drifting nearby (visible, not touching), others at spawns.
  const p = game.player;
  if (game.wisps.length > 0) {
    const near = findPath(game.maze, p.tileX, p.tileY, game.exit.x, game.exit.y);
    const spot = near && near.length > 6 ? near[5] : null;
    if (spot) {
      game.wisps[0].x = spot.x + 0.5;
      game.wisps[0].y = spot.y + 0.5;
      game.wisps[0].tileX = spot.x;
      game.wisps[0].tileY = spot.y;
      game.wisps[0].chasing = true;
      game.wisps[0].trail = Array.from({ length: 10 }, (_, i) => ({
        x: spot.x + 0.5 - i * 0.12, y: spot.y + 0.5 + Math.sin(i) * 0.08,
      }));
    }
  }
  game.flash = null;
  game.invulnerable = 0;
}

export function applyShot(game, shot) {
  switch (shot) {
    case 'cover': {
      // The money shot: mid-run on Depth I, chart ~62% filled, 2 of 3
      // shards held, a wisp giving chase, hint path lit toward shard three.
      game.newRun(0);
      stageMidRun(game, { chartTarget: 62, shardsTaken: 2, time: 83.4, motesTaken: 6 });
      const remaining = game.shards.find((s) => !s.taken);
      if (remaining) {
        game.hintPath = findPath(
          game.maze, game.player.tileX, game.player.tileY, remaining.x, remaining.y,
        );
        game.hintTimer = 2.5;
      }
      game.flash = { text: 'Atlas Shard 2 of 3', color: '#8ef2ff', timer: 2 };
      break;
    }
    case 'title': {
      game.newRun(0);
      stageMidRun(game, { chartTarget: 30, shardsTaken: 1, time: 41.2, motesTaken: 3 });
      game.mode = MODE.TITLE;
      break;
    }
    case 'chase': {
      // Depth II, deeper in: chart ~70%, gate open, sprinting for the exit
      // with the auto-walk path dotted ahead and wisps closing in.
      game.newRun(1);
      stageMidRun(game, { chartTarget: 70, shardsTaken: 3, time: 132.7, motesTaken: 9 });
      game.hearts = 2;
      const toGate = findPath(game.maze, game.player.tileX, game.player.tileY, game.exit.x, game.exit.y);
      if (toGate && toGate.length > 2) game.autoPath = toGate.slice(1);
      game.flash = { text: 'The Sun Gate is open!', color: '#ffd98a', timer: 2.4 };
      break;
    }
    case 'win': {
      // Depth cleared: a genuinely finished Depth I run's results card.
      game.newRun(0);
      stageMidRun(game, { chartTarget: 78, shardsTaken: 3, time: 96.3, motesTaken: 11 });
      game.player.x = game.exit.x + 0.5;
      game.player.y = game.exit.y + 0.5;
      game.player.tileX = game.exit.x;
      game.player.tileY = game.exit.y;
      game.revealAround(game.player.x, game.player.y);
      game.finishDepth();
      game.events = [];
      break;
    }
    default:
      break;
  }
}
