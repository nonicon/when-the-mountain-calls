// The game state and the turn engine: one keyboard turn at a time. The
// player acts, then every foe answers, then the mountain answers. Combat,
// gear gates, the quest, the changing pass and the run's end all live here.

import { COLS, ROWS, T, generatePass, changePass, regionAt } from './pass.js';
import { questForSeed, CLUES, RUMORS, GEAR } from './quest.js';
import { FOE_TYPES, makeFoe, dist, los } from './foes.js';
import { makeRng } from './rng.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_OVER = 'over';
export const SCREEN_WIN = 'win';
export const SCREEN_HELP = 'help';

const GEAR_BY_REGION = { torch: 2, crampons: 3, salt: 4, lantern: 4, rope: 6, pike: 7 };

// Tiles the player can never enter, and tiles that need gear.
export function tileBlocked(grid, x, y, gear, foeAt) {
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return 'the edge of the world';
  const t = grid[y][x];
  if (foeAt(x, y)) return 'foe';
  switch (t) {
    case T.WALL: return 'solid rock';
    case T.TREE: return 'a pine';
    case T.BOULDER: return 'a boulder';
    case T.CLIFF: return 'a sheer cliff';
    case T.RUBBLE: return 'fallen rubble';
    case T.STREAM: return gear.crampons ? null : 'the ice is too slick — you need crampons';
    case T.DESCENT: return gear.rope ? null : 'the cliff drop needs a rope to climb down';
    case T.ALTAR: return 'the altar';
    default: return null;
  }
}

export class Game {
  constructor(seedText) {
    this.seed = seedText;
    this.rng = makeRng(seedText);
    this.quest = questForSeed(this.rng);
    this.pass = generatePass(this.rng, this.quest.kind);
    this.grid = this.pass.grid;
    this.player = {
      x: this.pass.trailhead.x, y: this.pass.trailhead.y,
      hp: 20, maxHp: 20,
    };
    this.gear = { torch: false, crampons: false, lantern: false, rope: false, pike: false, salt: false };
    this.torchLit = false;
    this.herbs = 1;
    this.stones = 3;
    this.foes = this.pass.foes.map((f, i) => makeFoe(f, i));
    this.turn = 0;
    this.kills = 0;
    this.visited = new Set([1]);
    this.clueFound = false;
    this.objectiveDone = false;
    this.passChanged = false;
    this.changedTiles = [];
    this.screen = SCREEN_TITLE;
    this.over = null; // {won, cause, stats}
    this.log = [];
    this.lastHint = '';
    this.tell(`Seed ${seedText} — ${this.quest.title}: ${this.quest.objective}`);
    this.tell(`Rumor: ${RUMORS[this.quest.kind]}`);
    this.tell('Find the weathered signpost in the Pinewood (Region 2) for the true clue.');
  }

  tell(text) {
    this.log.push(text);
    if (this.log.length > 40) this.log.shift();
  }

  region() {
    return regionAt(this.player.x, this.player.y);
  }

  foeAt(x, y) {
    return this.foes.find((f) => f.hp > 0 && f.x === x && f.y === y) ?? null;
  }

  cacheAt(x, y) {
    return this.pass.caches.find((c) => c.x === x && c.y === y) ?? null;
  }

  itemAt(x, y) {
    return this.pass.items.find((i) => i.x === x && i.y === y) ?? null;
  }

  // --- Player actions ------------------------------------------------------
  // Returns true when the action spent a turn.
  move(dx, dy) {
    if (this.screen !== SCREEN_PLAY) return false;
    const nx = this.player.x + dx;
    const ny = this.player.y + dy;
    const foe = this.foeAt(nx, ny);
    if (foe) {
      this.attack(foe);
      this.endTurn();
      return true;
    }
    const blocked = tileBlocked(this.grid, nx, ny, this.gear, () => null);
    if (blocked) {
      if (blocked !== 'foe') this.tell(`Blocked: ${blocked}.`);
      return false;
    }
    this.player.x = nx;
    this.player.y = ny;
    this.afterStep();
    this.endTurn();
    return true;
  }

  wait() {
    if (this.screen !== SCREEN_PLAY) return false;
    this.tell('You hold your ground and watch the mountain.');
    this.endTurn();
    return true;
  }

  throwStone() {
    if (this.screen !== SCREEN_PLAY) return false;
    if (this.stones <= 0) {
      this.tell('No stones left to throw. Gather them from loose piles (o).');
      return false;
    }
    // Nearest foe in a straight line within 5 tiles, with line of sight.
    let best = null;
    let bestD = 99;
    for (const f of this.foes) {
      if (f.hp <= 0) continue;
      const d = dist(this.player.x, this.player.y, f.x, f.y);
      if (d > 5 || d === 0) continue;
      const dx = f.x - this.player.x;
      const dy = f.y - this.player.y;
      if (dx !== 0 && dy !== 0 && Math.abs(dx) !== Math.abs(dy)) continue;
      if (!los(this.grid, this.player.x, this.player.y, f.x, f.y)) continue;
      if (d < bestD) { best = f; bestD = d; }
    }
    if (!best) {
      this.tell('No foe in a clear throwing line. Stones fly straight — line one up.');
      return false;
    }
    this.stones -= 1;
    const dmg = 2;
    best.hp -= dmg;
    this.tell(`You throw a stone at the ${FOE_TYPES[best.type].name} (${dmg} damage).`);
    if (best.hp <= 0) this.killFoe(best, 'a well-thrown stone');
    else if (best.state === 'idle') { best.state = 'chase'; }
    this.endTurn();
    return true;
  }

  useHerb() {
    if (this.screen !== SCREEN_PLAY) return false;
    if (this.herbs <= 0) {
      this.tell('No healing herbs left. Look for green shoots (+).');
      return false;
    }
    if (this.player.hp >= this.player.maxHp) {
      this.tell('You are already hale — save the herb for a worse hour.');
      return false;
    }
    this.herbs -= 1;
    const healed = Math.min(6, this.player.maxHp - this.player.hp);
    this.player.hp += healed;
    this.tell(`You chew a bitter herb and recover ${healed} health.`);
    this.endTurn();
    return true;
  }

  toggleTorch() {
    if (this.screen !== SCREEN_PLAY) return false;
    if (!this.gear.torch) {
      this.tell('You have no torch yet. One waits by the signpost in the Pinewood.');
      return false;
    }
    this.torchLit = !this.torchLit;
    this.tell(this.torchLit ? 'You light the torch. Its flame pushes the dark back — wolves keep their distance.' : 'You douse the torch. The dark closes in again.');
    this.endTurn();
    return true;
  }

  attack(foe) {
    const type = FOE_TYPES[foe.type];
    let dmg = this.rng.int(3, 5);
    if (foe.type === 'beast' && !this.gear.pike) {
      dmg = 1;
      this.tell('Your blade skitters off the beast’s hide — only an iron pike can pierce it!');
    } else if (foe.type === 'beast' && this.gear.pike) {
      dmg = this.rng.int(5, 8);
    }
    if (foe.state === 'winded') dmg += 2;
    foe.hp -= dmg;
    this.tell(`You strike the ${type.name} for ${dmg} damage${foe.state === 'winded' ? ' — it is winded!' : ''}.`);
    if (foe.hp <= 0) this.killFoe(foe, 'your blade');
  }

  killFoe(foe, how) {
    this.kills += 1;
    this.tell(`The ${FOE_TYPES[foe.type].name} falls to ${how}.`);
    if (foe.type === 'beast') {
      this.completeObjective('The Frostmaw Beast is slain.');
    }
  }

  afterStep() {
    const { x, y } = this.player;
    const region = regionAt(x, y);
    if (region >= 1 && !this.visited.has(region)) {
      this.visited.add(region);
      this.tell(`Region ${region} of 9 — ${this.passName(region)}.`);
    }
    const tile = this.grid[y][x];
    if (tile === T.SIGNPOST && !this.clueFound) {
      this.clueFound = true;
      this.tell(`You read the weathered signpost. ${CLUES[this.quest.kind]}`);
    }
    const cache = this.cacheAt(x, y);
    if (cache) {
      this.gear[cache.gear] = true;
      this.pass.caches = this.pass.caches.filter((c) => c !== cache);
      this.grid[y][x] = T.FLOOR;
      this.tell(`You open the cache: ${GEAR[cache.gear].name} — ${GEAR[cache.gear].hint}.`);
    }
    const item = this.itemAt(x, y);
    if (item) {
      if (item.kind === 'herb' && this.herbs < 5) {
        this.herbs += 1;
        this.tell('You gather a healing herb (+1).');
      } else if (item.kind === 'stone' && this.stones < 9) {
        this.stones += 3;
        this.tell('You pocket three loose stones (+3).');
      } else {
        this.tell(item.kind === 'herb' ? 'Your herb pouch is full.' : 'Your pockets are full of stones.');
        return;
      }
      this.pass.items = this.pass.items.filter((i) => i !== item);
      this.grid[y][x] = T.FLOOR;
    }
    // The quest's target on the Summit.
    if (this.quest.kind === 'relic' && tile === 'I') {
      this.grid[y][x] = T.FLOOR;
      this.completeObjective('You lift the Ember Idol from the altar. It is warm as a coal.');
    }
    if (this.quest.kind === 'curse' && tile === 'E') {
      if (this.gear.salt) {
        this.gear.salt = false;
        this.grid[y][x] = T.FLOOR;
        this.completeObjective('You cast salt on the Cursed Effigy. It cracks, blackens, and falls silent.');
      } else {
        this.tell('The Cursed Effigy resists your touch — salt from the Old Shrine would break it.');
      }
    }
    // Home again: the trailhead, quest done, run won.
    if (this.objectiveDone && x === this.pass.trailhead.x && y === this.pass.trailhead.y) {
      this.winRun();
    }
  }

  completeObjective(text) {
    if (this.objectiveDone) return;
    this.objectiveDone = true;
    this.tell(text);
    this.tell(this.quest.doneText);
    this.changeThePass();
  }

  changeThePass() {
    this.passChanged = true;
    this.changedTiles = changePass(this.grid, this.rng, this.pass.foes);
    // New foes from the changed pass join the fight.
    const nextId = this.foes.length;
    const fresh = this.pass.foes.slice(nextId).map((f, i) => makeFoe(f, nextId + i));
    this.foes.push(...fresh);
    this.tell('THE MOUNTAIN STIRS. Behind you, rockfall chokes the trail — a slope collapses open elsewhere, a storm rolls in, and hungry shapes move into the pass. The way back is not the way up.');
  }

  passName(n) {
    const names = ['Valley Gate', 'Pinewood', 'Scree Slope', 'Old Shrine', 'Frozen Stream', 'Goat Trail', 'Ice Field', 'Wind Gap', 'The Summit'];
    return names[n - 1] ?? 'the pass';
  }

  // --- The turn ------------------------------------------------------------
  endTurn() {
    if (this.screen !== SCREEN_PLAY) return;
    this.turn += 1;
    this.foesAct();
    if (this.screen !== SCREEN_PLAY) return; // a foe may have ended the run
    this.updateHint();
  }

  foesAct() {
    for (const foe of this.foes) {
      if (foe.hp <= 0) continue;
      const type = FOE_TYPES[foe.type];
      const d = dist(foe.x, foe.y, this.player.x, this.player.y);
      // Dormant until the player comes close, or the foe is already engaged.
      if (foe.state === 'idle' && d > 8) continue;
      if (foe.state === 'idle') foe.state = 'chase';

      // Resolve a telegraphed attack first.
      if (foe.state === 'windup') {
        foe.state = 'chase';
        const hit = this.player.x === foe.targetX && this.player.y === foe.targetY;
        if (hit) this.hurtPlayer(foe.type === 'beast' ? 8 : 6, `${type.name}’s crushing blow`);
        else this.tell(`The ${type.name} smashes empty ground where you stood a breath ago.`);
        if (this.screen !== SCREEN_PLAY) return;
        continue;
      }
      if (foe.state === 'aim') {
        foe.state = 'chase';
        if (los(this.grid, foe.x, foe.y, this.player.x, this.player.y) && dist(foe.x, foe.y, this.player.x, this.player.y) <= 4) {
          this.hurtPlayer(2, `the ${type.name}’s ice shard`);
        } else {
          this.tell(`The ${type.name}’s shard whistles past — you broke its line of sight.`);
        }
        if (this.screen !== SCREEN_PLAY) return;
        continue;
      }
      if (foe.state === 'lunge') {
        foe.state = 'chase';
        if (this.player.x === foe.targetX && this.player.y === foe.targetY) {
          this.hurtPlayer(4, `the ${type.name}’s lunge`);
        } else {
          foe.x = foe.targetX;
          foe.y = foe.targetY;
          foe.state = 'winded';
          this.tell(`The ${type.name} lunges past you and lands winded — strike now!`);
        }
        if (this.screen !== SCREEN_PLAY) return;
        continue;
      }
      if (foe.state === 'winded') {
        foe.state = 'chase'; // catches its breath, acts next turn
        continue;
      }

      // Slow foes move every other turn.
      if (type.speed < 1) {
        foe.moveTick += 1;
        if (foe.moveTick % 2 === 0) continue;
      }
      // Fast foes move twice.
      const steps = type.speed >= 2 ? 2 : 1;
      for (let s = 0; s < steps; s += 1) {
        if (foe.hp <= 0) break;
        if (dist(foe.x, foe.y, this.player.x, this.player.y) <= 1) {
          // Adjacent: choose the attack.
          if (foe.type === 'wolf') {
            // Every third close turn it crouches to lunge instead of biting.
            foe.stateTurns += 1;
            if (foe.stateTurns % 3 === 0) {
              foe.state = 'lunge';
              foe.targetX = this.player.x;
              foe.targetY = this.player.y;
              this.tell('The wolf crouches low — it will lunge next turn! Step aside!');
              break;
            }
          }
          if (foe.type === 'troll' || foe.type === 'beast') {
            foe.state = 'windup';
            foe.targetX = this.player.x;
            foe.targetY = this.player.y;
            this.tell(`The ${type.name} raises ${foe.type === 'beast' ? 'a great paw' : 'its club'} — it will strike this spot next turn!`);
            break;
          }
          this.hurtPlayer(type.dmg, `the ${type.name}’s attack`);
          if (this.screen !== SCREEN_PLAY) return;
          break;
        }
        // Ranged foe: aim when in range and sight, else close in.
        if (foe.type === 'harpy' && d >= 2 && d <= 4 && los(this.grid, foe.x, foe.y, this.player.x, this.player.y)) {
          foe.state = 'aim';
          this.tell('The harpy takes aim — break its line of sight!');
          break;
        }
        // Wolves keep their distance from a lit torch.
        if (type.fearsTorch && this.torchLit && d <= 3) {
          this.foeStep(foe, -1, 0);
          break;
        }
        this.foeStep(foe, 0, 0);
      }
    }
  }

  // One step toward (or, with dir -1, away from) the player, through open tiles.
  foeStep(foe, away) {
    const dx = Math.sign(this.player.x - foe.x) * (away ? -1 : 1);
    const dy = Math.sign(this.player.y - foe.y) * (away ? -1 : 1);
    const options = [];
    if (dx !== 0) options.push([dx, 0]);
    if (dy !== 0) options.push([0, dy]);
    if (dx !== 0 && dy !== 0) options.push([dx, dy]);
    // Prefer the step that closes (or opens) the distance most.
    options.sort((a, b) => {
      const da = dist(foe.x + a[0], foe.y + a[1], this.player.x, this.player.y);
      const db = dist(foe.x + b[0], foe.y + b[1], this.player.x, this.player.y);
      return away ? db - da : da - db;
    });
    for (const [sx, sy] of options) {
      const nx = foe.x + sx;
      const ny = foe.y + sy;
      if (nx === this.player.x && ny === this.player.y) continue;
      if (this.foeAt(nx, ny)) continue;
      const blocked = tileBlocked(this.grid, nx, ny, { crampons: true, rope: true }, () => null);
      if (blocked) continue;
      foe.x = nx;
      foe.y = ny;
      return;
    }
  }

  hurtPlayer(dmg, cause) {
    this.player.hp -= dmg;
    this.tell(`You take ${dmg} damage from ${cause}. (${Math.max(0, this.player.hp)}/${this.player.maxHp} HP)`);
    if (this.player.hp <= 0) this.die(cause);
  }

  die(cause) {
    this.player.hp = 0;
    this.screen = SCREEN_OVER;
    this.over = {
      won: false,
      cause,
      title: 'THE MOUNTAIN CLAIMS YOU',
      lines: [
        `Slain by ${cause}.`,
        `Quest: ${this.quest.title} — ${this.objectiveDone ? 'objective done, but the mountain kept you' : 'unfinished'}.`,
        `Turns: ${this.turn} · Foes felled: ${this.kills} · Regions seen: ${this.visited.size} of 9.`,
        `Seed ${this.seed} — press N for a new mountain.`,
      ],
    };
    this.tell(`You die — ${cause}. The mountain keeps its silence.`);
  }

  winRun() {
    this.screen = SCREEN_WIN;
    this.over = {
      won: true,
      cause: '',
      title: 'YOU CAME DOWN THE MOUNTAIN',
      lines: [
        `${this.quest.title} — done. ${this.quest.name} is settled.`,
        `Turns: ${this.turn} · Foes felled: ${this.kills} · Regions seen: ${this.visited.size} of 9.`,
        `Gear found: ${Object.keys(GEAR).filter((g) => this.gear[g]).map((g) => GEAR[g].name).join(', ') || 'none'}.`,
        `Seed ${this.seed} — press N for a new mountain.`,
      ],
    };
    this.tell('You reach the Trailhead. The quest is done. The mountain lets you go.');
  }

  updateHint() {
    const near = this.foes.filter((f) => f.hp > 0 && dist(f.x, f.y, this.player.x, this.player.y) <= 4);
    const telegraph = near.find((f) => f.state === 'windup' || f.state === 'aim' || f.state === 'lunge');
    if (telegraph) {
      this.lastHint = telegraph.state === 'aim'
        ? 'TACTICS: break line of sight — step behind rock, pine or boulder.'
        : 'TACTICS: step aside — the blow lands where you stand, not where you go.';
      return;
    }
    const wolf = near.find((f) => f.type === 'wolf');
    if (wolf && !this.torchLit && this.gear.torch) {
      this.lastHint = 'TACTICS: light your torch (T) — wolves keep their distance from flame.';
      return;
    }
    const harpy = near.find((f) => f.type === 'harpy');
    if (harpy) {
      this.lastHint = 'TACTICS: throw a stone (X) to pull the harpy in, or close the distance fast.';
      return;
    }
    const troll = near.find((f) => f.type === 'troll');
    if (troll) {
      this.lastHint = 'TACTICS: a narrow pass lets only one foe reach you — fight it there.';
      return;
    }
    if (this.stones > 0 && near.length > 0) {
      this.lastHint = 'TACTICS: throw a stone (X) to wound a foe before it reaches you.';
      return;
    }
    this.lastHint = this.passChanged
      ? 'The pass has changed — watch for rubble, and take the new shortcut home.'
      : 'Move with the arrow keys or WASD. Bump a foe to strike it. (.) waits a turn.';
  }

  // --- Pathfinding (for the screenshot autopilot) ---------------------------
  // Breadth-first search over tiles the player can enter with current gear.
  findPath(tx, ty) {
    const key = (x, y) => `${x},${y}`;
    const prev = new Map();
    const queue = [{ x: this.player.x, y: this.player.y }];
    prev.set(key(this.player.x, this.player.y), null);
    while (queue.length > 0) {
      const cur = queue.shift();
      if (cur.x === tx && cur.y === ty) {
        const path = [];
        let node = cur;
        while (node) {
          path.unshift(node);
          node = prev.get(key(node.x, node.y));
        }
        return path.slice(1);
      }
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        if (prev.has(key(nx, ny))) continue;
        const foe = this.foeAt(nx, ny);
        if (foe && !(nx === tx && ny === ty)) continue;
        const blocked = tileBlocked(this.grid, nx, ny, this.gear, () => null);
        if (blocked) continue;
        prev.set(key(nx, ny), cur);
        queue.push({ x: nx, y: ny });
      }
    }
    return null;
  }
}
