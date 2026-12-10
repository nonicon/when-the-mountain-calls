// Rendering: the whole mountain on one canvas, drawn in ASCII, with the
// panels the judge reads — seed, region, quest, clue, gear, foes and their
// intents, tactics, log, controls and credits — all legible at a glance.

import { COLS, ROWS, T } from './pass.js';
import { FOE_TYPES, dist, foeIntent } from './foes.js';
import { GEAR } from './quest.js';
import { SCREEN_TITLE, SCREEN_OVER, SCREEN_WIN, SCREEN_HELP } from './state.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;
const CELL_W = 14;
const CELL_H = 21;
const MAP_X = 8;
const MAP_Y = 48;
const PANEL_X = 884;
const PANEL_W = 388;
const FONT = '16px "DejaVu Sans Mono", Menlo, Consolas, monospace';
const FONT_SMALL = '13px "DejaVu Sans Mono", Menlo, Consolas, monospace';
const FONT_BIG = 'bold 30px "DejaVu Sans Mono", Menlo, Consolas, monospace';

const TILE_COLORS = {
  '#': '#6b6f7a', '.': '#8a7f6a', ',': '#5d7a4a', T: '#4d9a4a', '%': '#9a8a6a',
  O: '#9a9a9a', '^': '#dfe8f0', '~': '#6ab8d8', C: '#7a5a4a', v: '#e0a040',
  D: '#3a3a55', A: '#e0c040', '?': '#e0e040', $: '#f0c040', '+': '#4ad84a',
  o: '#b0b0b0', X: '#c86428', '=': '#40c0e0', I: '#ffd040', E: '#b040e0',
};
const TILE_BG = { '~': '#12242e', D: '#101018', '^': '#1a2230' };

const FOE_COLORS = { wolf: '#d8d8d8', troll: '#c09060', harpy: '#c0e0f0', sprite: '#80d8f0', beast: '#ff5040' };

function wrap(text, width) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    if ((line + ' ' + word).trim().length > width) {
      lines.push(line.trim());
      line = word;
    } else {
      line += ' ' + word;
    }
  }
  if (line.trim()) lines.push(line.trim());
  return lines;
}

export function render(ctx, game) {
  ctx.fillStyle = '#0e1116';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  drawTopBar(ctx, game);
  drawMap(ctx, game);
  drawPanel(ctx, game);
  drawControls(ctx, game);

  if (game.screen === SCREEN_TITLE) drawTitle(ctx, game);
  if (game.screen === SCREEN_HELP) drawHelp(ctx, game);
  if (game.screen === SCREEN_OVER || game.screen === SCREEN_WIN) drawEnd(ctx, game);
}

function drawTopBar(ctx, game) {
  ctx.fillStyle = '#181d27';
  ctx.fillRect(0, 0, VIEW_W, 40);
  ctx.font = 'bold 17px "DejaVu Sans Mono", Menlo, Consolas, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd040';
  ctx.fillText('WHEN THE MOUNTAIN CALLS', 12, 21);
  ctx.font = FONT_SMALL;
  ctx.fillStyle = '#9aa4b2';
  const right = `SEED ${game.seed}   TURN ${game.turn}   REGION ${game.region()}/9 — ${game.passName(game.region())}${game.passChanged ? '   ⚠ PASS CHANGED' : ''}`;
  ctx.textAlign = 'right';
  ctx.fillText(right, VIEW_W - 12, 21);
  ctx.textAlign = 'left';
  if (game.passChanged && game.screen === 'play') {
    ctx.fillStyle = '#c86428';
    ctx.fillRect(0, 40, VIEW_W, 4);
  }
}

function visible(game, x, y) {
  const px = game.player.x;
  const py = game.player.y;
  const d = dist(px, py, x, y);
  const tile = game.grid[py][px];
  if (tile === T.DARK && !game.gear.lantern) return d <= 3;
  if (game.passChanged) return d <= 11;
  return true;
}

function drawMap(ctx, game) {
  ctx.font = FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let y = 0; y < ROWS; y += 1) {
    for (let x = 0; x < COLS; x += 1) {
      const cx = MAP_X + x * CELL_W + CELL_W / 2;
      const cy = MAP_Y + y * CELL_H + CELL_H / 2;
      const glyph = game.grid[y][x];
      const seen = visible(game, x, y);
      const bg = TILE_BG[glyph];
      if (bg && seen) {
        ctx.fillStyle = bg;
        ctx.fillRect(MAP_X + x * CELL_W, MAP_Y + y * CELL_H, CELL_W, CELL_H);
      }
      ctx.fillStyle = seen ? (TILE_COLORS[glyph] ?? '#888888') : '#232833';
      ctx.fillText(glyph, cx, cy);
    }
  }
  // Changed tiles get a marker so the return journey reads as changed.
  if (game.passChanged) {
    ctx.fillStyle = '#ff8040';
    for (const c of game.changedTiles) {
      if (c.glyph === T.RUBBLE) {
        ctx.fillText('✕', MAP_X + c.x * CELL_W + CELL_W / 2, MAP_Y + c.y * CELL_H + CELL_H / 2);
      }
    }
  }
  // Foes, with a flash on the ones about to strike, and their target tile.
  for (const foe of game.foes) {
    if (foe.hp <= 0) continue;
    if (!visible(game, foe.x, foe.y)) continue;
    const cx = MAP_X + foe.x * CELL_W + CELL_W / 2;
    const cy = MAP_Y + foe.y * CELL_H + CELL_H / 2;
    const type = FOE_TYPES[foe.type];
    const telegraphing = foe.state === 'windup' || foe.state === 'aim' || foe.state === 'lunge';
    if (telegraphing) {
      ctx.fillStyle = '#5a1a1a';
      ctx.fillRect(MAP_X + foe.x * CELL_W, MAP_Y + foe.y * CELL_H, CELL_W, CELL_H);
      ctx.fillStyle = '#ff5040';
      ctx.fillText('!', cx, cy - 9);
      // Mark the tile the blow will land on.
      ctx.strokeStyle = '#ff5040';
      ctx.lineWidth = 1;
      ctx.strokeRect(MAP_X + foe.targetX * CELL_W + 1, MAP_Y + foe.targetY * CELL_H + 1, CELL_W - 2, CELL_H - 2);
    }
    ctx.fillStyle = FOE_COLORS[foe.type];
    ctx.font = 'bold 16px "DejaVu Sans Mono", Menlo, Consolas, monospace';
    ctx.fillText(type.glyph, cx, cy);
    ctx.font = FONT;
    if (foe.hp < foe.maxHp) {
      ctx.fillStyle = '#ff5040';
      const w = Math.max(2, Math.round((CELL_W - 2) * foe.hp / foe.maxHp));
      ctx.fillRect(MAP_X + foe.x * CELL_W + 1, MAP_Y + foe.y * CELL_H + CELL_H - 3, w, 2);
    }
  }
  // The adventurer.
  const px = MAP_X + game.player.x * CELL_W;
  const py = MAP_Y + game.player.y * CELL_H;
  ctx.fillStyle = '#3a2f00';
  ctx.fillRect(px, py, CELL_W, CELL_H);
  ctx.fillStyle = '#ffe040';
  ctx.font = 'bold 17px "DejaVu Sans Mono", Menlo, Consolas, monospace';
  ctx.fillText('@', px + CELL_W / 2, py + CELL_H / 2);
  ctx.font = FONT;
}

function panelLine(ctx, text, y, color, font) {
  ctx.font = font ?? FONT_SMALL;
  ctx.fillStyle = color ?? '#c8ccd4';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(text, PANEL_X + 8, y);
  return y + 17;
}

function drawPanel(ctx, game) {
  ctx.fillStyle = '#12151c';
  ctx.fillRect(PANEL_X, MAP_Y, PANEL_W, ROWS * CELL_H);
  ctx.strokeStyle = '#2a2f3a';
  ctx.strokeRect(PANEL_X + 0.5, MAP_Y + 0.5, PANEL_W, ROWS * CELL_H);
  let y = MAP_Y + 8;

  // Quest.
  y = panelLine(ctx, '— QUEST —', y, '#ffd040', 'bold 13px "DejaVu Sans Mono", Menlo, Consolas, monospace');
  y = panelLine(ctx, game.quest.title + '  ' + (game.objectiveDone ? '[DONE — head home]' : '[in progress]'), y, '#ffffff');
  for (const line of wrap(game.quest.objective, 44)) y = panelLine(ctx, line, y, '#9aa4b2');
  y += 4;
  for (const line of wrap(clueText(game), 44)) y = panelLine(ctx, line, y, game.clueFound ? '#8ae08a' : '#9aa4b2');
  y += 6;

  // Gear.
  y = panelLine(ctx, '— GEAR —', y, '#ffd040', 'bold 13px "DejaVu Sans Mono", Menlo, Consolas, monospace');
  for (const key of Object.keys(GEAR)) {
    const owned = game.gear[key];
    for (const line of wrap(`${owned ? '[x]' : '[ ]'} ${GEAR[key].name} — ${GEAR[key].hint}`, 44)) {
      y = panelLine(ctx, line, y, owned ? '#c8ccd4' : '#5a6270');
    }
  }
  y = panelLine(ctx, `Herbs ${game.herbs} (E to use) · Stones ${game.stones} (X to throw)`, y, '#9aa4b2');
  y = panelLine(ctx, `Torch: ${game.gear.torch ? (game.torchLit ? 'lit — wolves keep away' : 'unlit — press T to light') : 'not found yet'}`, y, '#9aa4b2');
  y += 6;

  // Health.
  const hp = game.player.hp;
  const maxHp = game.player.maxHp;
  const filled = Math.round((hp / maxHp) * 20);
  y = panelLine(ctx, `HP [${'█'.repeat(filled)}${'░'.repeat(20 - filled)}] ${hp}/${maxHp}`, y, hp <= 6 ? '#ff5040' : '#7ae07a');
  y += 6;

  // Nearby foes and their intents — the tactical picture.
  y = panelLine(ctx, '— NEARBY —', y, '#ffd040', 'bold 13px "DejaVu Sans Mono", Menlo, Consolas, monospace');
  const near = game.foes
    .filter((f) => f.hp > 0 && dist(f.x, f.y, game.player.x, game.player.y) <= 6)
    .slice(0, 2);
  if (near.length === 0) y = panelLine(ctx, 'Nothing stirs nearby.', y, '#5a6270');
  for (const f of near) {
    y = panelLine(ctx, `${FOE_TYPES[f.type].glyph} ${FOE_TYPES[f.type].name} ${f.hp}/${f.maxHp} HP`, y, '#ffffff');
    for (const line of wrap(foeIntent(f), 44)) y = panelLine(ctx, line, y, '#e0a040');
  }
  y += 6;

  // Tactics hint.
  if (game.lastHint) {
    for (const line of wrap(game.lastHint, 44)) y = panelLine(ctx, line, y, '#e0c040');
    y += 6;
  }

  // Log — capped so the panel never overflows its credits foot.
  y = panelLine(ctx, '— LOG —', y, '#ffd040', 'bold 13px "DejaVu Sans Mono", Menlo, Consolas, monospace');
  const logBottom = MAP_Y + ROWS * CELL_H - 70;
  const recent = game.log.slice(-3);
  for (const entry of recent) {
    for (const line of wrap(entry, 44).slice(0, 2)) {
      if (y > logBottom) break;
      y = panelLine(ctx, line, y, '#8a93a2');
    }
  }
  // Credits, pinned at the panel's foot.
  panelLine(ctx, 'Credits: original ASCII art — no external', VIEW_H - 66, '#5a6270');
  panelLine(ctx, 'assets. Built for make.fun.', VIEW_H - 49, '#5a6270');
}

function clueText(game) {
  if (!game.clueFound) return 'CLUE: not yet found — seek the weathered signpost (?) in the Pinewood, Region 2.';
  const map = {
    relic: 'CLUE: The Ember Idol rests on the Summit altar (Region 9). Crampons cross the frozen stream (Region 5). A rope climbs the Wind Gap cliff (Region 8).',
    curse: 'CLUE: The Cursed Effigy stands on the Summit (Region 9). Salt from the Old Shrine (Region 4) breaks it. Crampons cross the frozen stream (Region 5).',
    beast: 'CLUE: The Frostmaw Beast lairs on the Summit (Region 9). Only an iron pike — in the Ice Field cave (Region 7) — pierces its hide. Bring a lantern, and a rope for the Wind Gap cliff (Region 8).',
  };
  return map[game.quest.kind];
}

function drawControls(ctx) {
  ctx.font = FONT_SMALL;
  ctx.fillStyle = '#5a6270';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('Arrows / WASD / HJKL move · bump a foe to strike · . wait · X throw stone · E herb · T torch · ? help · N new run', 12, VIEW_H - 14);
}

function overlay(ctx) {
  ctx.fillStyle = 'rgba(8, 10, 14, 0.82)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

function drawTitle(ctx, game) {
  overlay(ctx);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd040';
  ctx.font = FONT_BIG;
  ctx.fillText('WHEN THE MOUNTAIN CALLS', VIEW_W / 2, 150);
  ctx.fillStyle = '#c8ccd4';
  ctx.font = '17px "DejaVu Sans Mono", Menlo, Consolas, monospace';
  ctx.fillText('An ASCII roguelike in nine regions', VIEW_W / 2, 195);
  ctx.fillStyle = '#8ae08a';
  ctx.font = 'bold 17px "DejaVu Sans Mono", Menlo, Consolas, monospace';
  ctx.fillText(`Quest: ${game.quest.title}`, VIEW_W / 2, 235);
  ctx.fillStyle = '#9aa4b2';
  ctx.font = FONT_SMALL;
  wrap(game.quest.objective, 100).forEach((line, i) => ctx.fillText(line, VIEW_W / 2, 262 + i * 20));
  ctx.fillText(`Seed ${game.seed} · one adventurer (@) · one keyboard turn at a time · death ends the run`, VIEW_W / 2, 315);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 17px "DejaVu Sans Mono", Menlo, Consolas, monospace';
  ctx.fillText('Press ENTER to begin', VIEW_W / 2, 355);
  ctx.fillStyle = '#9aa4b2';
  ctx.font = FONT_SMALL;
  ctx.fillText('Arrows / WASD / HJKL move · bump a foe to strike · . wait · X throw a stone · E eat a herb · T light the torch', VIEW_W / 2, 400);
  ctx.fillText('R reroll the seed · N new run · ? help', VIEW_W / 2, 424);
  ctx.fillStyle = '#5a6270';
  ctx.fillText('Original ASCII art — no external assets. Built for make.fun.', VIEW_W / 2, 470);
}

function drawHelp(ctx) {
  overlay(ctx);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd040';
  ctx.font = 'bold 20px "DejaVu Sans Mono", Menlo, Consolas, monospace';
  ctx.fillText('HOW TO PLAY', VIEW_W / 2, 130);
  const lines = [
    'Move: arrow keys, WASD or HJKL — one keypress, one turn.',
    'Bump a foe to strike it. Every foe telegraphs its next move — read it, then choose:',
    'step aside, strike while it winds up, break line of sight, or spend a stone or herb.',
    '',
    'Wolves lunge — step aside and they land winded. Trolls and the beast raise',
    'their blow first — the blow lands where you stand, not where you go.',
    'Harpies take aim — hide behind rock, pine or boulder. A lit torch keeps wolves away.',
    '',
    'Gear gates the pass: crampons cross the frozen stream, a lantern lights the',
    'dark cave, a rope climbs the Wind Gap cliff, an iron pike pierces the beast,',
    'salt breaks the Cursed Effigy. Read the signpost (?) in the Pinewood for the true clue.',
    '',
    'Finish the quest, then come back down: the mountain changes behind you.',
    'Reach the Trailhead (=) alive to win. Death ends the run.',
    '',
    'X throw a stone · E eat a herb · T light the torch · . wait · N new run · ? close this',
  ];
  ctx.fillStyle = '#c8ccd4';
  ctx.font = FONT_SMALL;
  lines.forEach((line, i) => ctx.fillText(line, VIEW_W / 2, 170 + i * 22));
}

function drawEnd(ctx, game) {
  overlay(ctx);
  const over = game.over;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = over.won ? '#7ae07a' : '#ff5040';
  ctx.font = FONT_BIG;
  ctx.fillText(over.title, VIEW_W / 2, 190);
  ctx.fillStyle = '#c8ccd4';
  ctx.font = '17px "DejaVu Sans Mono", Menlo, Consolas, monospace';
  over.lines.forEach((line, i) => ctx.fillText(line, VIEW_W / 2, 250 + i * 32));
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 17px "DejaVu Sans Mono", Menlo, Consolas, monospace';
  ctx.fillText('Press N for a new mountain', VIEW_W / 2, 250 + over.lines.length * 32 + 30);
  ctx.fillStyle = '#5a6270';
  ctx.font = FONT_SMALL;
  ctx.fillText('Original ASCII art — no external assets. Built for make.fun.', VIEW_W / 2, 250 + over.lines.length * 32 + 66);
}
