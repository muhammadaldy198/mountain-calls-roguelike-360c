// Turn engine: monsters HOLD territory (never chase) and declare next-turn intent
// from the position the player currently sees:
//  goat    -> strike the tile you stand on NOW (step off, bait it, or tank it)
//  chough  -> dive down your row/column lane (sidestep the lane)
//  wisp    -> aura ring 3x3 drains warmth (route around, dazzle, or rush)
// Player verbs: move / bump-shove (direction matters, hazard bonus) /
// flare f (dazzle one staggered turn, never kills) / knit x (permanent bridge).
// Rope is a charged resource spent on tarn crossings and knits.
// Phase 2 after the goal: tarn ~ -> mud M, scree ^ -> rubble % (both still blocked).
// Death freezes everything: intents {dead}, step() no-op, single death line newest.
import { buildPass, W, H } from './pass.js';

const DIRS = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };
const cap = s => s[0].toUpperCase() + s.slice(1);
const key2 = (x, y) => x + ',' + y;

export function createRun(seed) {
  const pass = buildPass(seed);
  const run = {
    pass, seed, turn: 0, over: false, won: false, banner: '',
    phase: 1, changedTiles: 0,
    player: { hp: 12, maxHp: 12, warmth: 12, maxWarmth: 12,
      pos: { ...pass.regions[0].entry }, region: 0,
      gear: {}, flares: 2, flareMax: 2, ropeCharges: 0, ropeMax: 3,
      hasKey: false, readClue: false, ropesUsed: 0, knits: 0 },
    monsters: pass.monsters.map(m => ({ ...m, alive: true, stagger: 0 })),
    cachesUsed: new Set(), log: [],
  };
  say(run, `Seed ${seed}. Quest: ${pass.quest.title}. Cross 9 regions east.`);
  say(run, `Monsters hold their ground. Read the intent line, then move.`);
  return run;
}
function say(run, text) { run.log.unshift(text); run.log = run.log.slice(0, 6); }
const cellAt = (r, x, y) => r.cells.find(c => c.x === x && c.y === y);

export function effGlyph(run, ri, x, y) {
  const r = run.pass.regions[ri];
  const c = cellAt(r, x, y);
  if (x === r.portal.x && y === r.portal.y) return 'P';
  if (x === r.entry.x && y === r.entry.y) return (ri === 0 && run.phase === 2) ? '§' : '<';
  if (!c) return '#';
  if (run.pass.knit.has(key2(x, y))) return '=';
  if (run.phase === 2) {
    if (c.glyph === '~') return 'M';
    if (c.glyph === '^') return '%';
  }
  return c.glyph;
}
function basePassable(run, ri, x, y) {
  const g = effGlyph(run, ri, x, y);
  return g !== '#' && g !== '^' && g !== '~' && g !== ':' && g !== 'M' && g !== '%';
}
export function passableFor(run, ri, x, y, gear = null) {
  if (x < 0 || y < 0 || x >= W || y >= H) return false;
  const g = effGlyph(run, ri, x, y);
  const gr = gear || run.player.gear;
  if (g === '#') return false;
  if (g === '^' || g === '%') return !!gr.Crampons;
  if (g === '~' || g === 'M') return !!gr.Rope && run.player.ropeCharges > 0;
  if (g === ':') return !!gr.Rope && run.player.ropeCharges > 0;
  return true;
}
const monsterAt = (run, x, y) =>
  run.monsters.find(m => m.alive && m.region === run.player.region && m.x === x && m.y === y) || null;

export function computeIntent(run, m) {
  if (!m.alive || m.stagger > 0) return { type: 'stunned', m };
  if (run.over) return { type: 'dead', m };
  const p = run.player.pos;
  const man = Math.abs(m.x - p.x) + Math.abs(m.y - p.y);
  if (m.kind === 'goat') {
    return man <= 4
      ? { type: 'strike', tile: { x: p.x, y: p.y }, m }
      : { type: 'idle', m };
  }
  if (m.kind === 'chough') {
    if (m.y === p.y && p.x > m.x && p.x - m.x <= 4) {
      const lane = []; for (let x = m.x + 1; x <= p.x; x++) lane.push({ x, y: m.y });
      return { type: 'dive', lane, m };
    }
    if (m.x === p.x && p.y > m.y && p.y - m.y <= 4) {
      const lane = []; for (let y = m.y + 1; y <= p.y; y++) lane.push({ x: m.x, y });
      return { type: 'dive', lane, m };
    }
    return { type: 'idle', m };
  }
  return (Math.abs(m.x - p.x) <= 1 && Math.abs(m.y - p.y) <= 1)
    ? { type: 'aura', m } : { type: 'idle', m };
}
export function intentsInRegion(run) {
  return run.monsters.filter(m => m.alive && m.region === run.player.region).map(m => computeIntent(run, m));
}

function hurt(run, n, why) {
  run.player.hp = Math.max(0, run.player.hp - n);
  if (run.player.hp <= 0 && !run.over) {
    // single death line: cause + damage in ONE newest log entry (no duplicate)
    run.over = true; run.won = false;
    run.banner = `DEAD — Region ${run.player.region + 1}/9 ${run.pass.regions[run.player.region].name}, turn ${run.turn}. The mountain keeps the pass.`;
    say(run, `${why} -${n} HP (now 0/${run.player.maxHp}) — you die here. RUN OVER.`);
  } else {
    say(run, `${why}: -${n} HP (now ${run.player.hp}/${run.player.maxHp}).`);
  }
}
function drainWarmth(run) {
  if (run.over) return;
  run.player.warmth -= 1;
  if (run.player.warmth <= 0) {
    hurt(run, 1, 'Cold bites (warmth 0/12)');
    if (!run.over) {
      run.player.warmth = run.player.maxWarmth;
      say(run, 'Warmth resets to 12/12 after the non-lethal cold bite.');
    }
  }
}

// Resolve intents declared BEFORE the player move. Then monsters step <=1
// toward the player, never farther than 2 from home, never into hazard/wall/player.
function monsterTurn(run) {
  const p = run.player.pos;
  const pending = run._pending || null;
  run._pending = null;
  for (const m of run.monsters) {
    if (!m.alive || m.region !== run.player.region) continue;
    if (m.stagger > 0) { m.stagger--; continue; }
    const it = (pending && pending.get(m)) || computeIntent(run, m);
    if (it.type === 'strike' && p.x === it.tile.x && p.y === it.tile.y) {
      hurt(run, m.dmg, `${cap(m.name)} strikes the tile you stood on`);
    } else if (it.type === 'dive' && it.lane.some(t => t.x === p.x && t.y === p.y)) {
      hurt(run, m.dmg, `${cap(m.name)} dives your lane`);
      m.x = p.x; m.y = p.y;
    } else if (it.type === 'aura') {
      run.player.warmth = Math.max(0, run.player.warmth - 1);
      say(run, `${cap(m.name)} aura drains warmth (warmth ${run.player.warmth}/${run.player.maxWarmth}).`);
    }
    if (run.over) break;
    const opts = [[m.x + 1, m.y], [m.x - 1, m.y], [m.x, m.y + 1], [m.x, m.y - 1]]
      .filter(([x, y]) => {
        if (x < 0 || y < 0 || x >= W || y >= H) return false;
        const g = effGlyph(run, m.region, x, y);
        if (g === '#' || g === '~' || g === ':' || g === 'M' || g === '%') return false;
        if (Math.abs(x - m.homeX) + Math.abs(y - m.homeY) > 2) return false;
        if (x === p.x && y === p.y) return false;
        if (monsterAt(run, x, y)) return false;
        return true;
      })
      .sort((a, b) => (Math.abs(a[0] - p.x) + Math.abs(a[1] - p.y)) - (Math.abs(b[0] - p.x) + Math.abs(b[1] - p.y)));
    const cur = Math.abs(m.x - p.x) + Math.abs(m.y - p.y);
    if (opts.length && (Math.abs(opts[0][0] - p.x) + Math.abs(opts[0][1] - p.y)) < cur) {
      m.x = opts[0][0]; m.y = opts[0][1];
    }
  }
}

function togglePhase2(run) {
  run.phase = 2; run.changedTiles = 0;
  for (const r of run.pass.regions) for (const c of r.cells) {
    if (c.glyph === '~') run.changedTiles++;
    if (c.glyph === '^') run.changedTiles++;
  }
  run.player.warmth = run.player.maxWarmth;
  const here = run.pass.regions[run.player.region].cells.filter(c => c.glyph === '~' || c.glyph === '^').length;
  say(run, `PHASE 2: tarn drained to mud (M), scree crumbled to rubble (%). ${here} tiles changed here. Return west through P to the § pad in Region 1.`);
}

function interact(run) {
  const { x, y } = run.player.pos;
  const r = run.pass.regions[run.player.region];
  if (run.player.region === 0 && run.phase === 2 && x === r.entry.x && y === r.entry.y) {
    run.over = true; run.won = true;
    run.banner = `PASS COMPLETE — quest done and returned through the changed pass at turn ${run.turn}.`;
    say(run, run.banner); return;
  }
  const c = cellAt(r, x, y);
  if (!c) return;
  if (c.glyph === '*' && c.item) {
    const item = c.item, use = c.use;
    run.player.gear[item] = true; c.glyph = r.floorGlyph; c.item = null;
    if (item === 'Lantern') run.player.flares = run.player.flareMax;
    if (item === 'Rope') run.player.ropeCharges = run.player.ropeMax;
    say(run, `Gear: ${item} — ${use}.`);
  } else if (c.glyph === '?') {
    run.player.readClue = true; say(run, c.text);
  } else if (c.glyph === 'h' && !run.cachesUsed.has(key2(x, y))) {
    run.cachesUsed.add(key2(x, y));
    run.player.warmth = run.player.maxWarmth; run.player.hp = Math.min(run.player.maxHp, run.player.hp + 2);
    say(run, 'Warmth cache: warmth restored, +2 HP.');
  } else if (c.glyph === 'K') {
    run.player.hasKey = true; c.glyph = r.floorGlyph;
    say(run, 'Iron Key taken. Region 9 goal unlocked.');
  } else if (c.goal && run.phase === 1) {
    if (!run.player.hasKey) { say(run, `${c.item} is sealed by the Iron Key lock. Take K in this region first.`); return; }
    run.banner = `QUEST COMPLETE — ${run.pass.quest.title} at turn ${run.turn}. PHASE 2: the pass changed. Return to Region 1.`;
    togglePhase2(run); say(run, run.banner);
  } else if (c.goal) {
    say(run, `${c.item} already settled. Head back west to the Region 1 return pad.`);
  }
}

function endTurn(run) {
  if (run.over) return;
  run.turn++;
  monsterTurn(run);
  if (run.over) return;
  drainWarmth(run);
}

function tryMove(run, dir) {
  const [dx, dy] = DIRS[dir];
  const { x, y } = run.player.pos;
  const nx = x + dx, ny = y + dy;
  const m = monsterAt(run, nx, ny);
  if (m) {
    const bx = m.x + dx, by = m.y + dy;
    const bg = (bx >= 0 && by >= 0 && bx < W && by < H) ? effGlyph(run, m.region, bx, by) : '#';
    const hazard = (bg === '~' || bg === ':' || bg === '^' || bg === 'M' || bg === '%');
    let dmg = 1 + (hazard ? 1 : 0);
    m.hp -= dmg;
    say(run, `Bump ${m.name} ${dir}: -${dmg} HP${hazard ? ' (into hazard!)' : ''}. Left ${Math.max(0, m.hp)}.`);
    if (m.hp <= 0) { m.alive = false; say(run, `${cap(m.name)} goes down. The way is open.`); }
    else if (bx >= 0 && by >= 0 && bx < W && by < H && basePassable(run, m.region, bx, by) && !monsterAt(run, bx, by)) { m.x = bx; m.y = by; }
    else if (hazard) { m.stagger = Math.max(m.stagger, 1); say(run, `${cap(m.name)} is staggered at the edge.`); }
    endTurn(run); return;
  }
  const g = effGlyph(run, run.player.region, nx, ny);
  if (g === '#') { say(run, `Rock wall (#) blocks.`); endTurn(run); return; }
  if (g === '^' || g === '%') {
    if (!run.player.gear.Crampons) { say(run, `Scree (^) blocks. Crampons in Region 2 climb it.`); endTurn(run); return; }
    say(run, `Crampons bite the scree (^) shortcut.`);
  } else if (g === '~' || g === 'M') {
    if (!run.player.gear.Rope || run.player.ropeCharges <= 0) { say(run, `Tarn water (~) needs a Rope charge (Region 6). Charges left ${run.player.ropeCharges}.`); endTurn(run); return; }
    run.player.ropeCharges--; run.player.ropesUsed++;
    say(run, `Rope charge spent crossing tarn (~). Charges left ${run.player.ropeCharges}.`);
  } else if (g === ':') {
    if (run.pass.knit.has(key2(nx, ny))) {
      say(run, `Knit bridge (=) holds.`);
    } else if (!run.player.gear.Rope || run.player.ropeCharges <= 0) {
      say(run, `Bridge gap (:) needs a Rope charge. Knit it permanently with x from beside it.`); endTurn(run); return;
    } else {
      run.player.ropeCharges--; run.player.ropesUsed++;
      say(run, `Rope charge spent crossing the gap (:). Knit with x to make it permanent.`);
    }
  }
  if (g === 'P') {
    const next = run.player.region + 1;
    if (next > 8) { say(run, `Summit Gate: the goal is in this region.`); endTurn(run); return; }
    endTurn(run);
    if (!run.over) { run.player.region = next; run.player.pos = { ...run.pass.regions[next].entry }; say(run, `Region ${next + 1}/9 — ${run.pass.regions[next].name}.`); }
    return;
  }
  if (g === '<' || g === '§') {
    if (run.player.region === 0 && run.phase === 2) {
      endTurn(run);
      if (!run.over) { run.over = true; run.won = true; run.banner = `PASS COMPLETE — quest done and returned through the changed pass at turn ${run.turn}.`; say(run, run.banner); }
      return;
    }
    const prev = run.player.region - 1;
    if (prev < 0) { say(run, `Basecamp. The pass runs east.`); endTurn(run); return; }
    endTurn(run);
    if (!run.over) { run.player.region = prev; run.player.pos = { ...run.pass.regions[prev].entry }; say(run, `Region ${prev + 1}/9 — ${run.pass.regions[prev].name}.`); }
    return;
  }
  run.player.pos = { x: nx, y: ny };
  endTurn(run);
  if (!run.over) interact(run);
}

export function step(run, action) {
  if (run.over) return run;
  // Declare intents from the position the player SEEKS to leave, so resolution
  // uses this declaration, not a recomputation after the player has moved.
  run._pending = new Map(run.monsters
    .filter(m => m.alive && m.region === run.player.region)
    .map(m => [m, computeIntent(run, m)]));
  const k = action.key;
  if (DIRS[k]) tryMove(run, k);
  else if (k === '.') { say(run, 'You hold a turn. Read the intent line before you move.'); endTurn(run); if (!run.over) interact(run); }
  else if (k === 'f') {
    const near = run.monsters
      .filter(m => m.alive && m.region === run.player.region && Math.abs(m.x - run.player.pos.x) + Math.abs(m.y - run.player.pos.y) <= 3)
      .sort((a, b) => (Math.abs(a.x - run.player.pos.x) + Math.abs(a.y - run.player.pos.y)) - (Math.abs(b.x - run.player.pos.x) + Math.abs(b.y - run.player.pos.y)))[0];
    if (run.player.gear.Lantern && run.player.flares > 0 && near) {
      run.player.flares--; near.stagger = Math.max(near.stagger, 2);
      say(run, `Lantern flare dazzles ${near.name} (staggered 1 turn). Flares left ${run.player.flares}.`);
    } else say(run, `Flare (f) needs Lantern + a charge + a monster within 3.`);
    endTurn(run);
  } else if (k === 'x') {
    const { x, y } = run.player.pos;
    const adj = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]
      .find(([gx, gy]) => {
        const c = cellAt(run.pass.regions[run.player.region], gx, gy);
        return c && c.glyph === ':' && !run.pass.knit.has(key2(gx, gy));
      });
    if (run.player.gear.Rope && run.player.ropeCharges > 0 && adj) {
      run.player.ropeCharges--; run.player.knits++;
      run.pass.knit.add(key2(adj[0], adj[1]));
      say(run, `Knit a permanent bridge (=) at ${adj[0]},${adj[1]}. Charges left ${run.player.ropeCharges}.`);
    } else if (run.pass.knit.has(key2(x, y))) {
      say(run, `You stand on your knit bridge (=).`);
    } else say(run, `Knit (x) needs Rope + a charge + an adjacent gap (:).`);
    endTurn(run);
  }
  return run;
}

export function viewGrid(run) {
  const i = run.player.region, r = run.pass.regions[i];
  const grid = Array.from({ length: H }, () => Array(W).fill('#'));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) grid[y][x] = effGlyph(run, i, x, y);
  for (const m of run.monsters) if (m.alive && m.region === i) grid[m.y][m.x] = m.glyph;
  return grid;
}
export function intentLine(run) {
  if (run.over) return 'RUN OVER — no actions or intents remain.';
  const parts = [];
  for (const it of intentsInRegion(run)) {
    const n = cap(it.m.name);
    if (it.type === 'strike') parts.push(`${n} STRIKES tile ${it.tile.x},${it.tile.y} next turn`);
    else if (it.type === 'dive') parts.push(`${n} DIVES lane (${it.lane[0].x},${it.lane[0].y})->(${it.lane[it.lane.length - 1].x},${it.lane[it.lane.length - 1].y})`);
    else if (it.type === 'aura') parts.push(`${n} AURA drains warmth beside it`);
    else if (it.type === 'stunned') parts.push(`${n} DAZZLED this turn`);
  }
  return parts.length ? parts.join(' | ') : 'No monster intent here — move freely.';
}
