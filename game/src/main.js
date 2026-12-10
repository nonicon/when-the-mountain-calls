// Bootstrap for When the Mountain Calls: keyboard turns, screen flow, and
// the screenshot scenes (?shot=start|play|return|end with ?seed=). No network,
// no build step — the page is static files, and this module is all of it.

import { Game, SCREEN_TITLE, SCREEN_PLAY, SCREEN_OVER, SCREEN_WIN, SCREEN_HELP } from './state.js';
import { render, VIEW_W, VIEW_H } from './render.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(location.search);
const seedParam = params.get('seed');
const shotParam = params.get('shot');

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW_W;
canvas.height = VIEW_H;

let game = new Game(seedParam ?? randomSeed());
if (shotParam) {
  game = stageShot(shotParam, game.seed);
  document.title = `When the Mountain Calls — ${shotParam}`;
} else {
  game.screen = SCREEN_TITLE;
}
render(ctx, game);
updateStatus();

function randomSeed() {
  return String(Math.floor(Math.random() * 900000) + 100000);
}

function updateStatus() {
  const status = document.getElementById('status');
  if (!status) return;
  status.textContent = `Region ${game.region()} of 9, ${game.passName(game.region())}. ` +
    `${game.quest.title}. Health ${game.player.hp} of ${game.player.maxHp}. Turn ${game.turn}.`;
}

function newRun(seed) {
  game = new Game(seed ?? randomSeed());
  game.screen = SCREEN_TITLE;
  render(ctx, game);
  updateStatus();
}

const MOVES = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
  w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0],
  W: [0, -1], S: [0, 1], A: [-1, 0], D: [1, 0],
  k: [0, -1], j: [0, 1], h: [-1, 0], l: [1, 0],
  K: [0, -1], J: [0, 1], H: [-1, 0], L: [1, 0],
};

window.addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const key = event.key;
  let acted = false;

  if (key === 'Enter' && game.screen === SCREEN_TITLE) {
    game.screen = SCREEN_PLAY;
    game.tell('You set out from the Trailhead. The mountain waits.');
    game.updateHint();
    acted = true;
  } else if ((key === 'n' || key === 'N') && !shotParam) {
    newRun();
    acted = true;
  } else if ((key === 'r' || key === 'R') && game.screen === SCREEN_TITLE && !shotParam) {
    newRun();
    acted = true;
  } else if (key === '?') {
    if (game.screen === SCREEN_PLAY) game.screen = SCREEN_HELP;
    else if (game.screen === SCREEN_HELP) game.screen = SCREEN_PLAY;
    acted = true;
  } else if (game.screen === SCREEN_PLAY) {
    if (MOVES[key]) {
      const [dx, dy] = MOVES[key];
      game.move(dx, dy);
      acted = true;
    } else if (key === '.' || key === '5' || key === ' ') {
      game.wait();
      acted = true;
    } else if (key === 'x' || key === 'X') {
      game.throwStone();
      acted = true;
    } else if (key === 'e' || key === 'E') {
      game.useHerb();
      acted = true;
    } else if (key === 't' || key === 'T') {
      game.toggleTorch();
      acted = true;
    }
  } else if ((game.screen === SCREEN_OVER || game.screen === SCREEN_WIN) && (key === 'n' || key === 'N')) {
    newRun();
    acted = true;
  }

  if (acted) {
    event.preventDefault();
    render(ctx, game);
    updateStatus();
  }
});

// Keep the canvas fitted to the window; the game itself is always 1280x720.
function fit() {
  const scale = Math.min(window.innerWidth / VIEW_W, window.innerHeight / VIEW_H);
  canvas.style.width = `${Math.floor(VIEW_W * scale)}px`;
  canvas.style.height = `${Math.floor(VIEW_H * scale)}px`;
}
window.addEventListener('resize', fit);
fit();

// Exposed for the screenshot scenes and for debugging in the console.
window.__game = game;
