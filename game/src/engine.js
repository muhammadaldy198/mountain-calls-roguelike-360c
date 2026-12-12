// Turn engine v2: NO modal encounter pause (the rank-7340 signature is gone).
// Movement is terrain steering in real time: monsters move every turn toward
// telegraphed threat tiles; gear changes which verbs work (Climb/Lantern-flare/
// Rope-grapple/Boulder-push). Ordinary encounters are herding decisions:
// step into a threat to lure, push a boulder into water to cross, flare a wisp.
// Phase two (after the quest goal): the pass transforms — water drains to
// mud, scree slides, pens open, scars = — visibly different on the way back.
import { buildPass, W, H } from './pass.js';

const DIRS = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
const cap = s => s[0].toUpperCase() + s.slice(1);

export function createRun(seed) {
  const pass = buildPass(seed);
  const run = {
    pass, seed, turn: 0, over: false, won: false, banner: '',
    phase: 1, changedTiles: 0,
    player: { hp: 12, maxHp: 12, warmth: 12, maxWarmth: 12, pos: { ...pass.regions[0].entry }, region: 0,
      gear: {}, carries: [], flares: 1, ropesUsed: 0, hasKey: false, readClue: false },
    monsters: pass.monsters.map(m => ({ ...m, alive: true, phase: 'idle' })),
    boulders: [], // {x,y,region} pushable into ~ to make a causeway
    log: [], lastThreat: [], damagedThisTurn: false,
  };
  // one boulder near tarn water in region 4 (idx3) and one in region 6
  for (const ri of [3, 5]) {
    const r = pass.regions[ri];
    const spot = r.cells.find(c => c.glyph === r.floorGlyph && c.x >= 6 && c.x <= 12);
    if (spot) run.boulders.push({ x: spot.x, y: spot.y, region: ri });
  }
  enterRegion(run, 0, true);
  say(run, `Seed ${seed}. Quest: ${pass.quest.title}. Cross 9 regions; mind the red tiles — they will hurt.`);
  say(run, `Clue in Region 2 is true. Gear found along the pass changes your verbs.`);
  return run;
}
function say(run, text) { run.log.unshift(text); run.log = run.log.slice(0, 6); }
function enterRegion(run, i, first = false) {
  run.player.region = i;
  run.player.pos = { ...run.pass.regions[i].entry };
  if (!first) say(run, `Region ${i + 1}/9 — ${run.pass.regions[i].name}.${run.phase === 2 ? ' The pass has changed behind the goal.' : ''}`);
}
const key2 = (x, y) => x + ',' + y;

// Effective glyph at a cell in phase p (phase 2 transforms are deterministic).
function effGlyph(run, ri, x, y) {
  const r = run.pass.regions[ri];
  if (run.phase === 2) {
    // drained tarn: ~ -> . mud; scree # slides to = scar pockets (deterministic hash)
    const h = (x * 31 + y * 17 + ri * 7) % 5;
    const c = r.cells.find(cc => cc.x === x && cc.y === y);
    if (c && c.glyph === '~' && h !== 0) return '.';
    if (c && c.glyph === '#' && h === 0) return '=';
  }
  const c = r.cells.find(cc => cc.x === x && cc.y === y);
  if (c && c.goal) return c.glyph;
  if (c && c.glyph === 'K') return c.glyph;
  if (x === r.portal.x && y === r.portal.y) return '>';
  if (x === r.entry.x && y === r.entry.y) return (ri === 0 && run.phase === 2) ? '§' : '<';
  if (c) return c.glyph;
  return '#';
}
function spentCell(run, ri, x, y) { // gear/clue/key cells consumed on pickup
  const r = run.pass.regions[ri];
  return r.cells.find(c => c.x === x && c.y === y);
}
export function passableFor(run, ri, x, y, withGear = null) {
  if (x < 0 || y < 0 || x >= W || y >= H) return false;
  if (run.boulders.some(b => b.region === ri && b.x === x && b.y === y)) return false;
  const g = effGlyph(run, ri, x, y);
  const gear = withGear || run.player.gear;
  if (g === '#') return !!gear.Crampons;
  if (g === '~') return !!gear.Rope;
  if (g === ':') return !!gear.Rope;
  return true;
}
function walkableBase(run, ri, x, y) { // no gear needed (floor/goal/portal/pickups)
  if (x < 0 || y < 0 || x >= W || y >= H) return false;
  const g = effGlyph(run, ri, x, y);
  return g !== '#' && g !== '~' && g !== ':';
}

// Tiles a living monster will strike NEXT turn if the player stands there now.
// Goat/chough: their cell + orthogonally adjacent. Wisp: orthogonals only.
export function threatTiles(run) {
  const out = new Set();
  for (const m of run.monsters) {
    if (!m.alive || m.region !== run.player.region) continue;
    if (m.kind !== 'wisp') out.add(key2(m.x, m.y));
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) out.add(key2(m.x + dx, m.y + dy));
  }
  return out;
}
function monsterAt(run, x, y) {
  return run.monsters.find(m => m.alive && m.region === run.player.region && m.x === x && m.y === y) || null;
}
function boulderAt(run, x, y) {
  return run.boulders.find(b => b.region === run.player.region && b.x === x && b.y === y) || null;
}

// Monster turn: step toward the player (BFS, monsters ignore gear gates),
// then strike if now adjacent. Herding happens because the player chooses
// which lure tile to stand on; the monster commits to that tile.
function monsterTurn(run) {
  run.damagedThisTurn = false;
  for (const m of run.monsters) {
    if (!m.alive || m.region !== run.player.region) continue;
    const p = run.player.pos;
    const dist = Math.abs(m.x - p.x) + Math.abs(m.y - p.y);
    if (dist > 9) { m.phase = 'idle'; continue; }
    m.phase = 'hunting';
    // one greedy step reducing Manhattan distance, preferring non-water
    const options = [[m.x + 1, m.y], [m.x - 1, m.y], [m.x, m.y + 1], [m.x, m.y - 1]]
      .filter(([x, y]) => {
        if (x === p.x && y === p.y) return false;
        if (monsterAt(run, x, y)) return false;
        if (boulderAt(run, x, y)) return false;
        const g = effGlyph(run, m.region, x, y);
        return g !== '#' && g !== '~' && g !== ':';
      })
      .sort((a, b) => (Math.abs(a[0] - p.x) + Math.abs(a[1] - p.y)) - (Math.abs(b[0] - p.x) + Math.abs(b[1] - p.y)));
    if (options.length && (Math.abs(options[0][0] - p.x) + Math.abs(options[0][1] - p.y)) < dist) { m.x = options[0][0]; m.y = options[0][1]; }
    const nd = Math.abs(m.x - p.x) + Math.abs(m.y - p.y);
    if (nd <= 1) {
      const dmg = m.aggression + (m.kind === 'goat' ? 1 : 0);
      hurt(run, dmg, `${cap(m.name)} strikes from ${nd === 0 ? 'your tile' : 'beside you'}`);
      run.damagedThisTurn = true;
      // knockback: the strike shoves the player one tile away if free
      const dx = Math.sign(p.x - m.x) || (Math.random() < 0.5 ? 1 : -1), dy = Math.sign(p.y - m.y);
      const perps = [[p.x + dx, p.y + dy], [p.x + (dy ? 1 : 0), p.y + (dx ? 1 : 0)], [p.x - (dy ? 1 : 0), p.y - (dx ? 1 : 0)]];
      for (const [nx, ny] of perps) {
        if (nx >= 0 && ny >= 0 && nx < W && ny < H && walkableBase(run, run.player.region, nx, ny) && !monsterAt(run, nx, ny) && !boulderAt(run, nx, ny)) {
          run.player.pos = { x: nx, y: ny }; break;
        }
      }
    }
  }
}
function hurt(run, n, why) {
  run.player.hp -= n;
  say(run, `${why}: -${n} HP (now ${run.player.hp}).`);
  if (run.player.hp <= 0 && !run.over) {
    run.over = true; run.won = false;
    run.banner = `DEAD — Region ${run.player.region + 1}/9 ${run.pass.regions[run.player.region].name}, turn ${run.turn}. The mountain keeps the pass.`;
  }
}
function drainWarmth(run) {
  run.player.warmth -= 1;
  if (run.player.warmth <= 0) { run.player.warmth = run.player.maxWarmth; hurt(run, 1, 'Cold bites (warmth spent)'); }
}

function togglePhase2(run) {
  run.phase = 2;
  run.changedTiles = 0;
  for (const r of run.pass.regions) {
    for (const c of r.cells) {
      const h = (c.x * 31 + c.y * 17 + r.index * 7) % 5;
      if (c.glyph === '~' && h !== 0) run.changedTiles++;
      if (c.glyph === '#' && h === 0) run.changedTiles++;
    }
  }
  run.player.warmth = run.player.maxWarmth;
  say(run, `PHASE 2: the tarn drains to mud, scree slides to scars (=). ${run.changedTiles} tiles changed — the way back is a different pass.`);
  say(run, `Return to Region 1 portal (<) to finish: press the return pad.`);
}

function interact(run) {
  const { x, y } = run.player.pos;
  const c = spentCell(run, run.player.region, x, y);
  const r = run.pass.regions[run.player.region];
  if (!c) return;
  if (c.glyph === 'g' && c.item) {
    run.player.gear[c.item] = true; run.player.carries.push(c.item);
    c.glyph = r.floorGlyph; c.item = null;
    say(run, `Gear: ${c.item || 'found'} — ${c.use}. New verb unlocked.`);
    // re-say cleanly (item was just consumed)
    run.log[0] = `Gear found — ${c.use}.`;
  } else if (c.glyph === '?') {
    run.player.readClue = true; say(run, c.text);
  } else if (c.glyph === 'K') {
    run.player.hasKey = true; c.glyph = r.floorGlyph;
    say(run, 'Iron Key taken. Region 9 goal unlocked.');
  } else if (c.goal) {
    if (run.phase === 1) {
      if (!run.player.hasKey) { say(run, `${c.item} is sealed by the Iron Key lock. Take K in this region first.`); return; }
      run.over = true; run.won = true;
      run.banner = `QUEST COMPLETE — ${run.pass.quest.title} at turn ${run.turn}. PHASE 2: the pass changed. Return to Region 1 to finish.`;
      togglePhase2(run); run.over = false; run.won = false; // phase 2 is playable, return finishes
      say(run, run.banner);
    } else {
      say(run, `${c.item} already settled. Head back west to the Region 1 return pad.`);
    }
  }
}

function tryMove(run, dir) {
  const [dx, dy] = DIRS[dir];
  const { x, y } = run.player.pos;
  const nx = x + dx, ny = y + dy;
  const m = monsterAt(run, nx, ny);
  if (m) { // bump: shove, not a modal duel. Monster loses 1 HP and steps back; you take its retaliation in monsterTurn.
    m.hp -= 1;
    say(run, `Bump ${m.name}: -1 HP (left ${Math.max(0, m.hp)}). It crowds you.`);
    if (m.hp <= 0) { m.alive = false; say(run, `${cap(m.name)} goes down. The way is open.`); }
    else { const bx = m.x + dx, by = m.y + dy; if (walkableBase(run, m.region, bx, by) && !monsterAt(run, bx, by)) { m.x = bx; m.y = by; } }
    endTurn(run); return;
  }
  const b = boulderAt(run, nx, ny);
  if (b) {
    const bx = nx + dx, by = ny + dy;
    const g = effGlyph(run, b.region, bx, by);
    if (g === '~') { // push into water: causeway
      b.x = bx; b.y = by; b.sunken = true;
      say(run, `Boulder pushed into the tarn — a causeway tile (O). Cross there.`);
    } else if (walkableBase(run, b.region, bx, by) && !monsterAt(run, bx, by)) {
      b.x = bx; b.y = by; say(run, `Boulder pushed. Heavy work.`);
    } else { say(run, `Boulder won't move that way.`); endTurn(run); return; }
    endTurn(run); return;
  }
  const g = effGlyph(run, run.player.region, nx, ny);
  const gear = run.player.gear;
  if (g === '#') {
    if (!gear.Crampons) { say(run, `Scree (#) blocks. Crampons would climb it — gear in Region 2.`); endTurn(run); return; }
    say(run, `Crampons bite the scree (#).`);
  } else if (g === '~') {
    if (!gear.Rope) { say(run, `Tarn water (~) blocks. Rope (Region 7) crosses — or push a boulder in (Region 4/6).`); endTurn(run); return; }
    run.player.ropesUsed++;
    say(run, `Rope across tarn water (~).`);
  } else if (g === ':') {
    if (!gear.Rope) { say(run, `Bridge gap (:) needs Rope.`); endTurn(run); return; }
    run.player.ropesUsed++;
    say(run, `Rope over the gap (:).`);
  }
  if (g === '>') {
    const next = run.player.region + 1;
    if (next > 8) { say(run, `Summit Gate: the goal is in this region.`); endTurn(run); return; }
    endTurn(run);
    if (!run.over) enterRegion(run, next);
    return;
  } else if (g === '<' || g === '§') {
    if (run.player.region === 0 && run.phase === 2) {
      endTurn(run);
      run.over = true; run.won = true;
      run.banner = `PASS COMPLETE — quest done and returned through the changed pass at turn ${run.turn}. Region 1 return pad reached.`;
      say(run, run.banner); return;
    }
    const prev = run.player.region - 1;
    if (prev < 0) { say(run, `Basecamp. The pass runs east.`); endTurn(run); return; }
    endTurn(run);
    if (!run.over) enterRegion(run, prev);
    return;
  }
  run.player.pos = { x: nx, y: ny };
  endTurn(run);
  if (!run.over) interact(run);
}

function endTurn(run) {
  if (run.over) return;
  run.turn++;
  monsterTurn(run);
  if (!run.over) drainWarmth(run);
  run.lastThreat = [...threatTiles(run)].filter(k => {
    const [tx, ty] = k.split(',').map(Number); return tx === run.player.pos.x && ty === run.player.pos.y;
  });
}

export function step(run, action) {
  if (run.over) return run;
  if (action.type === 'key') {
    const k = action.key;
    if (DIRS[k]) tryMove(run, k);
    else if (action.dir && DIRS[action.dir]) tryMove(run, action.dir);
    else if (k === '.') { say(run, 'You hold your ground a turn. Monsters commit to their tiles.'); endTurn(run); }
    else if (k === 'f') { // Lantern flare: ends a wisp in range 3, costs the flare charge
      const near = run.monsters.find(m => m.alive && m.region === run.player.region && m.kind === 'wisp' &&
        Math.abs(m.x - run.player.pos.x) + Math.abs(m.y - run.player.pos.y) <= 3);
      if (run.player.gear.Lantern && run.player.flares > 0 && near) {
        run.player.flares--; near.alive = false;
        say(run, `Lantern flare (f) takes the wisp apart at range. Flares left ${run.player.flares}.`);
      } else say(run, `Flare (f) needs Lantern + a wisp within 3. Range or gear missing.`);
      endTurn(run);
    } else if (k === 'g') { // grapple: pull toward the Rope-anchor tiles ':' nearby (flavor verb, moves 1 toward nearest : if adjacent water)
      say(run, `Grapple reads the rope line: gear ${Object.keys(run.player.gear).join(', ') || 'none'}. Move into ~ or : to rope across.`); endTurn(run);
    }
    return run;
  }
  return run;
}

export function regionView(run) {
  const i = run.player.region, r = run.pass.regions[i];
  const grid = Array.from({ length: H }, () => Array(W).fill('#'));
  for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) grid[yy][xx] = effGlyph(run, i, xx, yy);
  for (const c of r.cells) {
    // spent pickups already consumed in-place; keep live glyphs
  }
  for (const b of run.boulders) if (b.region === i) grid[b.y][b.x] = b.sunken ? 'O' : 'o';
  grid[r.portal.y][r.portal.x] = '>';
  grid[r.entry.y][r.entry.x] = i === 0 && run.phase === 2 ? '§' : '<';
  for (const m of run.monsters) if (m.alive && m.region === i) grid[m.y][m.x] = m.glyph;
  return { grid, region: r, index: i };
}

