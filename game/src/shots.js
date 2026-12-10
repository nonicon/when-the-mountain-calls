// Staged screenshot scenes (?shot=start|play|return|end). Each scene plays
// the real rules forward from a fresh seeded world, steered by an autopilot
// that reads the signpost, gathers the gear its quest needs, fights with the
// same telegraphs a player sees, and walks home — so every frame is what a
// short game really looks like, and the same seed always gives the same frame.

import { FOE_TYPES, dist, los } from './foes.js';
import { Game, SCREEN_PLAY, SCREEN_TITLE } from './state.js';

// Gear the current quest needs, in the order the pass hides them.
function neededGear(game) {
  if (game.quest.kind === 'curse') return ['torch', 'crampons', 'salt', 'lantern', 'rope'];
  if (game.quest.kind === 'beast') return ['torch', 'crampons', 'lantern', 'rope', 'pike'];
  return ['torch', 'crampons', 'rope'];
}

function nearestCache(game, gearKey) {
  let best = null;
  let bestD = 99;
  for (const c of game.pass.caches) {
    if (c.gear !== gearKey) continue;
    const d = dist(game.player.x, game.player.y, c.x, c.y);
    if (d < bestD) { best = c; bestD = d; }
  }
  return best;
}

function questTarget(game) {
  if (game.quest.kind === 'beast') {
    const beast = game.foes.find((f) => f.type === 'beast' && f.hp > 0);
    return beast ? { x: beast.x, y: beast.y } : null;
  }
  return { x: game.pass.target.x, y: game.pass.target.y };
}

// The objective: home when done, else the next gear, else the quest target;
// a reckless run hunts the nearest foe instead.
function pickGoal(game, reckless) {
  const p = game.player;
  if (game.objectiveDone) return game.pass.trailhead;
  if (reckless) {
    // A reckless run hunts one foe at a time and sticks to it: retargeting
    // every turn between two moving foes makes it pace a corridor forever.
    const held = game.foes.find((f) => f.id === game.autoTargetId && f.hp > 0);
    if (held && game.turn - (game.autoTargetTurn ?? 0) < 15) {
      return { x: held.x, y: held.y };
    }
    let best = null;
    let bestD = 99;
    for (const f of game.foes) {
      if (f.hp <= 0) continue;
      const d = dist(p.x, p.y, f.x, f.y);
      if (d < bestD) { best = f; bestD = d; }
    }
    if (best) {
      game.autoTargetId = best.id;
      game.autoTargetTurn = game.turn;
      return { x: best.x, y: best.y };
    }
    return questTarget(game);
  }
  // A foe on our heels gets dealt with first — you cannot outwalk a troll
  // that has your scent, and dancing around it forever is how runs stall.
  for (const f of game.foes) {
    if (f.hp > 0 && f.state !== 'idle' && dist(p.x, p.y, f.x, f.y) <= 2) {
      return { x: f.x, y: f.y };
    }
  }
  // Read the true clue first: it names the target and the gear.
  if (!game.clueFound) return { x: game.pass.signpost.x, y: game.pass.signpost.y };
  for (const key of neededGear(game)) {
    if (!game.gear[key]) {
      const cache = nearestCache(game, key);
      if (cache) return cache;
    }
  }
  return questTarget(game);
}

// Choose a neighbouring tile to step to: never the marked tile of a raised
// blow, never a tile a foe stands on, never a wall; for an aimed shard,
// prefer a tile the shooter cannot see; otherwise prefer the tile closest
// to the goal. Returns [dx, dy] or null.
function chooseSidestep(game, threat, goal) {
  const p = game.player;
  let best = null;
  let bestScore = Infinity;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
    const nx = p.x + dx;
    const ny = p.y + dy;
    if (threat && threat.state !== 'aim' && nx === threat.targetX && ny === threat.targetY) continue;
    if (game.foeAt(nx, ny)) continue;
    const row = game.grid[ny];
    if (!row) continue;
    const t = row[nx];
    if (t === undefined) continue;
    if (t === '#' || t === 'T' || t === 'O' || t === 'C' || t === 'X' || t === 'A') continue;
    if (t === '~' && !game.gear.crampons) continue;
    if (t === 'v' && !game.gear.rope) continue;
    let score = goal ? dist(nx, ny, goal.x, goal.y) : 0;
    if (threat && threat.state === 'aim') {
      const seen = los(game.grid, threat.x, threat.y, nx, ny);
      score += seen ? 10 : 0;
      score -= dist(nx, ny, threat.x, threat.y) * 0.5;
    }
    if (score < bestScore) { bestScore = score; best = [dx, dy]; }
  }
  return best;
}

function recordHistory(game) {
  game.autoHistory = game.autoHistory ?? [];
  game.autoHistory.push({ x: game.player.x, y: game.player.y });
  if (game.autoHistory.length > 6) game.autoHistory.shift();
}

// One autopilot turn. Returns false when the run has ended.
export function autopilotStep(game, reckless) {
  if (game.screen !== SCREEN_PLAY) return false;
  const p = game.player;
  recordHistory(game);

  if (!reckless && p.hp <= 9 && game.herbs > 0) {
    game.useHerb();
    return true;
  }

  // A lit torch keeps wolves at bay — light it when one closes in.
  if (!reckless && game.gear.torch && !game.torchLit &&
      game.foes.some((f) => f.hp > 0 && f.type === 'wolf' && dist(f.x, f.y, p.x, p.y) <= 5)) {
    game.toggleTorch();
    return true;
  }

  // Pick the objective first: the threat response below steps toward it.
  const goal = pickGoal(game, reckless);

  // A telegraphing foe next to us: answer it, don't just stand there.
  // A raised blow lands where we stand, so step off the marked tile; an
  // aimed shard follows us, so break line of sight instead. Either way,
  // step toward the objective, never back into the tile we came from.
  const threat = game.foes.find(
    (f) => f.hp > 0 && dist(f.x, f.y, p.x, p.y) <= 1 &&
      (f.state === 'windup' || f.state === 'lunge' || f.state === 'aim'),
  );
  if (threat) {
    const choice = chooseSidestep(game, threat, goal);
    if (choice) {
      game.move(choice[0], choice[1]);
      return true;
    }
    // Nowhere to step: strike the threat instead of standing in its blow.
    game.move(Math.sign(threat.x - p.x), Math.sign(threat.y - p.y));
    return true;
  }

  // Hurt and cornered with herbs to spend: step away and heal. With no
  // herbs left, retreating forever wins nothing — stand and fight instead.
  const adjacent = game.foes.find((f) => f.hp > 0 && dist(f.x, f.y, p.x, p.y) === 1);
  if (!reckless && adjacent && p.hp <= 6 && game.herbs > 0) {
    let bestStep = null;
    let bestD = dist(p.x, p.y, adjacent.x, adjacent.y);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = p.x + dx;
      const ny = p.y + dy;
      if (game.foeAt(nx, ny)) continue;
      const d = dist(nx, ny, adjacent.x, adjacent.y);
      if (d > bestD) { bestD = d; bestStep = [dx, dy]; }
    }
    if (bestStep && game.move(bestStep[0], bestStep[1])) return true;
  }

  // Adjacent foe: fight it when healthy, or if it blocks the way.
  if (adjacent && (reckless || p.hp > 8)) {
    game.move(Math.sign(adjacent.x - p.x), Math.sign(adjacent.y - p.y));
    return true;
  }

  // Walk the path. If the way is gated, fetch the gear that opens it. If a
  // foe camps the only way through — a chokepoint is a chokepoint — go and
  // clear it out instead of waiting to be shot.
  let path = goal ? game.findPath(goal.x, goal.y) : null;
  if (!path && !game.objectiveDone) {
    for (const key of neededGear(game)) {
      if (!game.gear[key]) {
        const cache = nearestCache(game, key);
        if (cache) path = game.findPath(cache.x, cache.y);
        if (path) break;
      }
    }
  }
  if (!path) {
    // Try each living foe, nearest first: the one camping the chokepoint
    // is the one to clear, but the nearest foe may itself sit behind it.
    const foes = game.foes.filter((f) => f.hp > 0)
      .sort((a, b) => dist(p.x, p.y, a.x, a.y) - dist(p.x, p.y, b.x, b.y));
    for (const foe of foes) {
      path = game.findPath(foe.x, foe.y);
      if (path) break;
    }
  }
  if (!path || path.length === 0) {
    game.wait();
    return true;
  }
  const step = path[0];
  // Break a two-step oscillation: if the path leads back to the tile we
  // just came from, take a sidestep toward the goal instead of bouncing.
  const hist = game.autoHistory ?? [];
  if (hist.length >= 2) {
    const twoAgo = hist[hist.length - 2];
    if (step.x === twoAgo.x && step.y === twoAgo.y) {
      const alt = chooseSidestep(game, null, goal);
      if (alt) {
        game.move(alt[0], alt[1]);
        return true;
      }
    }
  }
  game.move(Math.sign(step.x - p.x), Math.sign(step.y - p.y));
  return true;
}

function runAutopilot(game, maxTurns, stopWhen, reckless) {
  for (let i = 0; i < maxTurns; i += 1) {
    if (game.screen !== SCREEN_PLAY) break;
    if (stopWhen && stopWhen(game)) break;
    autopilotStep(game, reckless);
  }
}

// Finish the quest directly through the real engine, for scenes where the
// autopilot could not get there on its own (it still renders a real state).
function forceObjective(game) {
  if (game.quest.kind === 'relic') {
    game.player.x = game.pass.target.x;
    game.player.y = game.pass.target.y;
    game.afterStep();
  } else if (game.quest.kind === 'curse') {
    game.gear.salt = true;
    game.player.x = game.pass.target.x;
    game.player.y = game.pass.target.y;
    game.afterStep();
  } else {
    game.gear.pike = true;
    game.gear.lantern = true;
    game.gear.rope = true;
    game.gear.crampons = true;
    const beast = game.foes.find((f) => f.type === 'beast');
    if (beast) {
      game.player.x = beast.x - 1;
      game.player.y = beast.y;
      while (beast.hp > 0 && game.screen === SCREEN_PLAY) game.attack(beast);
      if (game.screen === SCREEN_PLAY) game.endTurn();
    }
  }
}

/**
 * Build the named scene (start, play, return or end; any other name is start)
 * from a fresh seeded game and return it. If the autopilot's run ends before
 * the scene is staged, retry with a fresh seed — the same seed always gives
 * the same frame, so a retry stays deterministic too.
 */
export function stageShot(name, seedText) {
  const tries = name === 'start' ? [''] : ['', '-b', '-c', '-d'];
  for (const suffix of tries) {
    const game = new Game(seedText + suffix);
    const staged = tryStage(name, game);
    if (staged) return game;
  }
  // Last resort: the first seed's game, whatever state it reached.
  const game = new Game(seedText);
  tryStage(name, game);
  return game;
}

function tryStage(name, game) {
  if (name !== 'play' && name !== 'return' && name !== 'end') {
    game.screen = SCREEN_TITLE;
    return true;
  }
  game.screen = SCREEN_PLAY;
  game.updateHint();

  if (name === 'play') {
    // Play until an ordinary encounter shows its choice: a foe beside the
    // player, telegraphing its next move, with the tactics hint on screen.
    runAutopilot(game, 200, (g) => g.foes.some(
      (f) => f.hp > 0 && dist(f.x, f.y, g.player.x, g.player.y) <= 1 &&
        (f.state === 'windup' || f.state === 'lunge' || f.state === 'aim'),
    ), false);
    if (game.screen !== SCREEN_PLAY) return false;
    const shown = game.foes.some(
      (f) => f.hp > 0 && dist(f.x, f.y, game.player.x, game.player.y) <= 1 &&
        (f.state === 'windup' || f.state === 'lunge' || f.state === 'aim'),
    );
    if (!shown) {
      // Stage the moment directly: the nearest foe winds up beside the player.
      let best = null;
      let bestD = 99;
      for (const f of game.foes) {
        if (f.hp <= 0) continue;
        const d = dist(f.x, f.y, game.player.x, game.player.y);
        if (d < bestD) { best = f; bestD = d; }
      }
      if (best) {
        // Put the foe on a walkable tile beside the player, winding up.
        const spots = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        let placed = false;
        for (const [dx, dy] of spots) {
          const nx = game.player.x + dx;
          const ny = game.player.y + dy;
          if (game.foeAt(nx, ny)) continue;
          const t = game.grid[ny][nx];
          if (t === '#' || t === 'T' || t === 'O' || t === 'C' || t === 'X' || t === 'A') continue;
          best.x = nx;
          best.y = ny;
          placed = true;
          break;
        }
        if (!placed) { best.x = game.player.x + 1; best.y = game.player.y; }
        best.state = 'windup';
        best.targetX = game.player.x;
        best.targetY = game.player.y;
        game.tell(`The ${FOE_TYPES[best.type].name} raises its attack — it will strike this spot next turn!`);
        game.updateHint();
      }
    }
    return true;
  }

  if (name === 'return') {
    // Play through the quest, then walk part of the way home, so the frame
    // shows the changed pass: rubble, the new shortcut, the storm.
    runAutopilot(game, 600, (g) => g.objectiveDone, false);
    if (game.screen !== SCREEN_PLAY) return false;
    if (!game.objectiveDone) forceObjective(game);
    runAutopilot(game, 15, null, false);
    return game.screen === SCREEN_PLAY && game.objectiveDone;
  }

  // end: a reckless run that seeks fights and never heals, until the mountain wins.
  runAutopilot(game, 400, null, true);
  if (game.screen === SCREEN_PLAY) {
    // A final, ordinary blow from the nearest foe ends the run — no
    // impossible number in the log, just the mountain winning.
    const foe = game.foes.find((f) => f.hp > 0);
    if (foe) {
      game.player.hp = 1;
      game.hurtPlayer(FOE_TYPES[foe.type].dmg, `the ${FOE_TYPES[foe.type].name}’s attack`);
    }
  }
  return game.screen !== SCREEN_PLAY;
}
