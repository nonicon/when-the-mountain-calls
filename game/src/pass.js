// The mountain pass: nine connected regions carved from rock, one seed at a time.
// Layout is a winding snake: 1 Valley Gate -> 2 Pinewood -> 3 Scree Slope ->
// 4 Old Shrine -> 5 Frozen Stream -> 6 Goat Trail -> 7 Ice Field -> 8 Wind Gap
// -> 9 the Summit. Corridors join each region to the next; the dangers that
// gate the way (frozen stream, dark cave, cliff) sit on that single path, so
// the gear the pass hides is never optional — it is the way through.

export const COLS = 62;
export const ROWS = 30;

// Tile glyphs. Everything the game draws is one of these ASCII marks.
export const T = {
  WALL: '#', FLOOR: '.', GRASS: ',', TREE: 'T', SCREE: '%', BOULDER: 'O',
  SNOW: '^', STREAM: '~', CLIFF: 'C', DESCENT: 'v', DARK: 'D', ALTAR: 'A',
  SIGNPOST: '?', CACHE: '$', HERB: '+', STONE: 'o', RUBBLE: 'X', TRAILHEAD: '=',
};

export const REGION_NAMES = [
  'Valley Gate', 'Pinewood', 'Scree Slope', 'Old Shrine', 'Frozen Stream',
  'Goat Trail', 'Ice Field', 'Wind Gap', 'The Summit',
];

// Region rectangles in the snake's path order (region number = index + 1).
// Grid of 3 columns x 3 rows; each region 20 wide, 9 tall, 1-tile wall gaps.
const RECT = [
  { x: 0, y: 0 }, { x: 21, y: 0 }, { x: 42, y: 0 },
  { x: 42, y: 10 }, { x: 21, y: 10 }, { x: 0, y: 10 },
  { x: 0, y: 20 }, { x: 21, y: 20 }, { x: 42, y: 20 },
];
const RW = 20;
const RH = 9;

function regionRect(n) {
  const r = RECT[n - 1];
  return { x: r.x, y: r.y, w: RW, h: RH, cx: r.x + 10, cy: r.y + 4 };
}

export function regionAt(x, y) {
  for (let n = 1; n <= 9; n += 1) {
    const r = regionRect(n);
    if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) return n;
  }
  return 0;
}

function scatter(rng, grid, n, glyph, place, keepClear) {
  let placed = 0;
  let guard = 0;
  while (placed < n && guard < 400) {
    guard += 1;
    const x = place.x + 1 + rng.int(0, place.w - 3);
    const y = place.y + 1 + rng.int(0, place.h - 3);
    if (keepClear && !keepClear(x, y)) continue;
    if (grid[y][x] === T.FLOOR) {
      grid[y][x] = glyph;
      placed += 1;
    }
  }
}

function scatterInRegion(rng, grid, region, n, glyph) {
  // Keep the region's trail clear: nothing spawns on its centre row or
  // column, so the corridor mouths can never be sealed by a stray tree or
  // boulder — the pass must always stay walkable.
  const r = regionRect(region);
  scatter(rng, grid, n, glyph, r, (x, y) => x !== r.cx && y !== r.cy);
}

// Carve a straight corridor between two points, one tile wide.
function carveH(grid, x0, x1, y) {
  for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x += 1) grid[y][x] = T.FLOOR;
}
function carveV(grid, y0, y1, x) {
  for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y += 1) grid[y][x] = T.FLOOR;
}

export function generatePass(rng, questKind) {
  const grid = [];
  for (let y = 0; y < ROWS; y += 1) grid.push(new Array(COLS).fill(T.WALL));

  // Carve the nine region interiors.
  for (let n = 1; n <= 9; n += 1) {
    const r = regionRect(n);
    for (let y = r.y + 1; y < r.y + r.h - 1; y += 1) {
      for (let x = r.x + 1; x < r.x + r.w - 1; x += 1) grid[y][x] = T.FLOOR;
    }
  }
  // Join consecutive regions with corridors through the wall gaps.
  const path = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  for (let i = 0; i < path.length - 1; i += 1) {
    const a = regionRect(path[i]);
    const b = regionRect(path[i + 1]);
    if (a.y === b.y) carveH(grid, a.cx, b.cx, a.cy);
    else carveV(grid, a.cy, b.cy, a.cx);
  }

  const caches = []; // {x, y, gear}
  const items = []; // {x, y, kind: 'herb'|'stone'}
  const foes = []; // {x, y, type}
  const put = (x, y, glyph) => { grid[y][x] = glyph; };
  const freeSpot = (region, avoid) => {
    const r = regionRect(region);
    for (let guard = 0; guard < 200; guard += 1) {
      const x = r.x + 1 + rng.int(0, r.w - 3);
      const y = r.y + 1 + rng.int(0, r.h - 3);
      if (grid[y][x] !== T.FLOOR) continue;
      if (avoid && avoid.some((p) => Math.abs(p.x - x) + Math.abs(p.y - y) < 3)) continue;
      return { x, y };
    }
    return { x: r.cx, y: r.cy };
  };

  // --- Region themes -------------------------------------------------------
  // 1 Valley Gate: grass and a couple of pines, the trailhead at its heart.
  scatterInRegion(rng, grid, 1, 10, T.GRASS);
  scatterInRegion(rng, grid, 1, 3, T.TREE);
  const r1 = regionRect(1);
  const trailhead = { x: r1.cx, y: r1.cy };
  put(trailhead.x, trailhead.y, T.TRAILHEAD);

  // 2 Pinewood: thick pines, the weathered signpost, a torch cache beside it.
  scatterInRegion(rng, grid, 2, 14, T.TREE);
  scatterInRegion(rng, grid, 2, 4, T.GRASS);
  const sign = freeSpot(2);
  put(sign.x, sign.y, T.SIGNPOST);
  const torchSpot = freeSpot(2, [sign]);
  put(torchSpot.x, torchSpot.y, T.CACHE);
  caches.push({ x: torchSpot.x, y: torchSpot.y, gear: 'torch' });

  // 3 Scree Slope: loose scree and boulders, crampons cache.
  scatterInRegion(rng, grid, 3, 10, T.SCREE);
  scatterInRegion(rng, grid, 3, 4, T.BOULDER);
  const crampons = freeSpot(3);
  put(crampons.x, crampons.y, T.CACHE);
  caches.push({ x: crampons.x, y: crampons.y, gear: 'crampons' });

  // 4 Old Shrine: the altar, a salt cache and a lantern cache.
  const r4 = regionRect(4);
  put(r4.cx, r4.cy, T.ALTAR);
  const salt = freeSpot(4, [{ x: r4.cx, y: r4.cy }]);
  put(salt.x, salt.y, T.CACHE);
  caches.push({ x: salt.x, y: salt.y, gear: 'salt' });
  const lantern = freeSpot(4, [{ x: r4.cx, y: r4.cy }, salt]);
  put(lantern.x, lantern.y, T.CACHE);
  caches.push({ x: lantern.x, y: lantern.y, gear: 'lantern' });

  // 5 Frozen Stream: a band of ice across the region. Without crampons the
  // ice will not hold you — with them, you walk straight over.
  const r5 = regionRect(5);
  for (let x = r5.x + 1; x < r5.x + r5.w - 1; x += 1) {
    grid[r5.y + 5][x] = T.STREAM;
    grid[r5.y + 6][x] = T.STREAM;
  }
  scatterInRegion(rng, grid, 5, 3, T.SNOW);

  // 6 Goat Trail: boulders wind the path, a rope cache.
  scatterInRegion(rng, grid, 6, 6, T.BOULDER);
  const rope = freeSpot(6);
  put(rope.x, rope.y, T.CACHE);
  caches.push({ x: rope.x, y: rope.y, gear: 'rope' });

  // 7 Ice Field: snow everywhere and a dark cave in the corner, holding the pike.
  scatterInRegion(rng, grid, 7, 12, T.SNOW);
  const r7 = regionRect(7);
  const cave = { x0: r7.x + 12, y0: r7.y + 1, x1: r7.x + 18, y1: r7.y + 5 };
  for (let y = cave.y0; y <= cave.y1; y += 1) {
    for (let x = cave.x0; x <= cave.x1; x += 1) grid[y][x] = T.DARK;
  }
  grid[cave.y1][cave.x0 + 2] = T.FLOOR; // the cave mouth
  const pike = { x: cave.x0 + 4, y: cave.y0 + 2, gear: 'pike' };
  put(pike.x, pike.y, T.CACHE);
  caches.push(pike);

  // 8 Wind Gap: a cliff band with a single rope descent on the corridor line.
  const r8 = regionRect(8);
  for (let y = r8.y + 1; y < r8.y + r8.h - 1; y += 1) grid[y][r8.x + 10] = T.CLIFF;
  put(r8.cx, r8.cy, T.DESCENT); // the gap in the cliff, on the corridor row
  scatterInRegion(rng, grid, 8, 4, T.SNOW);

  // 9 The Summit: snow, the altar, and the quest's target.
  scatterInRegion(rng, grid, 9, 8, T.SNOW);
  const r9 = regionRect(9);
  put(r9.cx, r9.cy, T.ALTAR);
  const target = { x: r9.cx, y: r9.cy - 1 };
  if (questKind === 'relic') put(target.x, target.y, 'I');
  if (questKind === 'curse') put(target.x, target.y, 'E');
  // The beast is a foe, placed below.

  // --- Pickups -------------------------------------------------------------
  const herbSpots = [1, 2, 4, 6, 8];
  for (const region of herbSpots) {
    const p = freeSpot(region);
    put(p.x, p.y, T.HERB);
    items.push({ x: p.x, y: p.y, kind: 'herb' });
  }
  for (const region of [3, 5, 7]) {
    const p = freeSpot(region);
    put(p.x, p.y, T.STONE);
    items.push({ x: p.x, y: p.y, kind: 'stone' });
  }

  // --- Foes ----------------------------------------------------------------
  const foeSpot = (region) => freeSpot(region, [trailhead]);
  const addFoe = (region, type) => {
    const p = foeSpot(region);
    foes.push({ x: p.x, y: p.y, type });
  };
  addFoe(2, 'wolf');
  addFoe(3, 'wolf');
  addFoe(3, 'wolf');
  addFoe(5, 'harpy');
  addFoe(6, 'troll');
  addFoe(7, 'harpy');
  addFoe(7, 'sprite');
  addFoe(8, 'wolf');
  addFoe(8, 'troll');
  if (questKind === 'beast') {
    foes.push({ x: r9.cx, y: r9.cy + 1, type: 'beast' });
  } else {
    addFoe(9, 'sprite');
  }

  // --- Reachability: nothing the run needs may sit in a sealed pocket. -----
  // Walk the whole pass with every piece of gear assumed, and move anything
  // unreachable to the nearest reachable floor tile in its own region.
  const reachable = (() => {
    const seen = new Set([`${trailhead.x},${trailhead.y}`]);
    const queue = [trailhead];
    const solid = new Set([T.WALL, T.TREE, T.BOULDER, T.CLIFF, T.RUBBLE, T.ALTAR]);
    while (queue.length > 0) {
      const cur = queue.shift();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
        const k = `${nx},${ny}`;
        if (seen.has(k) || solid.has(grid[ny][nx])) continue;
        seen.add(k);
        queue.push({ x: nx, y: ny });
      }
    }
    return seen;
  })();
  const nearestReachable = (p) => {
    for (let ring = 1; ring < 20; ring += 1) {
      for (let dy = -ring; dy <= ring; dy += 1) {
        for (let dx = -ring; dx <= ring; dx += 1) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
          const nx = p.x + dx;
          const ny = p.y + dy;
          if (nx < 1 || ny < 1 || nx >= COLS - 1 || ny >= ROWS - 1) continue;
          if (grid[ny][nx] === T.FLOOR && reachable.has(`${nx},${ny}`)) return { x: nx, y: ny };
        }
      }
    }
    return { x: trailhead.x + 1, y: trailhead.y };
  };
  const fixPoint = (p, glyph) => {
    if (reachable.has(`${p.x},${p.y}`)) return p;
    const spot = nearestReachable(p);
    if (glyph) {
      grid[p.y][p.x] = T.FLOOR;
      grid[spot.y][spot.x] = glyph;
    }
    p.x = spot.x;
    p.y = spot.y;
    return p;
  };
  fixPoint(sign, T.SIGNPOST);
  for (const c of caches) fixPoint(c, T.CACHE);
  for (const it of items) fixPoint(it, it.kind === 'herb' ? T.HERB : T.STONE);
  for (const f of foes) fixPoint(f, null);
  if (questKind !== 'beast') fixPoint(target, grid[target.y][target.x]);

  return { grid, caches, items, foes, trailhead, signpost: sign, target, cave };
}

// The mountain stirs once the quest is done: rockfall chokes two corridors,
// a new shortcut splits open, a storm closes in, and hungry things move into
// the regions you already cleared. The way back is never the way up.
export function changePass(grid, rng, foes) {
  const changed = [];
  // Rockfall: choke the corridors between regions 6-7 and 7-8 with rubble.
  // Safe to close, because the new shortcut below keeps the way home open.
  const falls = [
    { x: 10, y: 19 }, // corridor 6-7
    { x: 20, y: 24 }, // corridor 7-8
    { x: 5, y: 15 }, { x: 14, y: 12 }, // rubble narrowing the Goat Trail
    { x: 26, y: 23 }, // rubble in the Wind Gap
  ];
  for (const f of falls) {
    if (grid[f.y][f.x] === T.FLOOR) {
      grid[f.y][f.x] = T.RUBBLE;
      changed.push({ x: f.x, y: f.y, glyph: T.RUBBLE });
    }
  }
  // A slope collapses between the Frozen Stream (Region 5) and the Wind Gap
  // (Region 8), opening a shortcut the way up never had: the return trip can
  // drop straight from Region 5 into Region 8, skipping Regions 6 and 7.
  // The gap sits west of the cliff band, so both sides open onto open floor.
  for (const [x, y] of [[25, 18], [25, 19], [25, 20]]) {
    grid[y][x] = T.FLOOR;
    changed.push({ x, y, glyph: T.FLOOR });
  }
  // Fresh foes move into the cleared regions.
  const spawn = (region, type) => {
    const r = regionRect(region);
    for (let guard = 0; guard < 100; guard += 1) {
      const x = r.x + 1 + rng.int(0, r.w - 3);
      const y = r.y + 1 + rng.int(0, r.h - 3);
      if (grid[y][x] === T.FLOOR) {
        foes.push({ x, y, type });
        return;
      }
    }
  };
  spawn(3, 'wolf');
  spawn(4, 'wolf');
  spawn(5, 'wolf');
  spawn(6, 'troll');
  return changed;
}
