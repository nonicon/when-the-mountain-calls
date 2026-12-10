// The mountain's foes. Every ordinary encounter is built around a readable
// telegraph: the enemy shows what it is about to do, and the player chooses
// how to answer — step aside, strike while it winds up, break line of sight,
// or spend a resource. That choice, not the damage number, is the fight.

export const FOE_TYPES = {
  wolf: {
    glyph: 'w', name: 'Wolf', hp: 6, dmg: 2, speed: 1,
    desc: 'A grey wolf. It circles, crouches, then lunges — step aside and it overshoots, winded.',
    fearsTorch: true,
  },
  troll: {
    glyph: 't', name: 'Rock Troll', hp: 16, dmg: 3, speed: 0.5,
    desc: 'A slow troll. It raises its club high before it smashes — move off the marked tile.',
    telegraph: true,
  },
  harpy: {
    glyph: 'h', name: 'Snow Harpy', hp: 8, dmg: 2, speed: 1,
    desc: 'A harpy that keeps its distance and throws ice. It takes aim first — break its line of sight.',
    ranged: true,
  },
  sprite: {
    glyph: 's', name: 'Snow Sprite', hp: 4, dmg: 1, speed: 2,
    desc: 'A quick sprite. Weak alone, dangerous in a swarm — never let two flank you.',
  },
  beast: {
    glyph: 'B', name: 'Frostmaw Beast', hp: 30, dmg: 5, speed: 1,
    desc: 'The beast of the Summit. Only an iron pike pierces its hide. It rears up before it slams.',
    boss: true,
  },
};

export function makeFoe(spec, id) {
  const type = FOE_TYPES[spec.type];
  return {
    id, type: spec.type, x: spec.x, y: spec.y,
    hp: type.hp, maxHp: type.hp,
    state: 'idle', // idle | chase | windup | lunge | winded | aim
    stateTurns: 0, moveTick: 0,
    targetX: spec.x, targetY: spec.y, // the tile a telegraphed attack will hit
    aimX: spec.x, aimY: spec.y,
  };
}

// Chebyshev distance, the roguelike ruler.
export function dist(ax, ay, bx, by) {
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by));
}

// Line of sight on the grid: straight lines only (orthogonal or diagonal),
// blocked by walls, trees, boulders and cliffs.
export function los(grid, x0, y0, x1, y1) {
  const dx = Math.sign(x1 - x0);
  const dy = Math.sign(y1 - y0);
  let x = x0;
  let y = y0;
  const blocks = new Set(['#', 'T', 'O', 'C', 'D']);
  while (x !== x1 || y !== y1) {
    x += dx;
    y += dy;
    if (x === x1 && y === y1) return true;
    if (blocks.has(grid[y][x])) return false;
  }
  return true;
}

// What this foe intends to do next, in words the HUD can show.
export function foeIntent(foe) {
  const type = FOE_TYPES[foe.type];
  if (foe.state === 'windup') return `${type.name} raises its attack — it will strike ${foe.type === 'troll' ? 'the marked tile' : 'hard'} next turn!`;
  if (foe.state === 'aim') return `${type.name} takes aim — break line of sight!`;
  if (foe.state === 'lunge') return `${type.name} is about to lunge!`;
  if (foe.state === 'winded') return `${type.name} is winded — strike now!`;
  if (foe.state === 'chase') return `${type.name} is closing in.`;
  return `${type.name} watches you.`;
}
