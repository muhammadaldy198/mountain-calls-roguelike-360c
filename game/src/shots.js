// Screenshot staging: drive the REAL engine.
// start: genuine fresh run at spawn (turn 0).
// play:  real portal walks + BFS band walk to a SPACED stop: goat STRIKE
//        from >=2 tiles away (man<=4), wisp AURA beside @ (cheb==1),
//        goat-wisp >=2 apart, east cell of @ free for the '!' chip, HP sane.
//        Predicate is checked on the ARRIVED state (monsters drift <=1/turn
//        inside territory radius 2, so home geometry is only a prefilter).
// return: real goal completion flips phase 2; frame Region 9 entry with the
//         guaranteed ~+^ pockets now rendered as M/% clusters beside band.
// end:   real run: walk R1->R2, bump the goat from full HP (counter-strikes
//        log -2 HP each), then wait into the lethal strike. Single death line.
import { createRun, step, computeIntent, effGlyph } from './engine.js';

const DK = { '1,0': 'east', '-1,0': 'west', '0,1': 'south', '0,-1': 'north' };
function bfsNext(run, ri, target) {
  const start = run.player.pos;
  const prev = new Map([[start.x + ',' + start.y, null]]); const q = [start];
  const blocked = (x, y) => run.monsters.some(m => m.alive && m.region === ri && m.x === x && m.y === y);
  while (q.length) {
    const p = q.shift();
    if (p.x === target.x && p.y === target.y) break;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = p.x + dx, y = p.y + dy, k = x + ',' + y;
      if (prev.has(k) || x < 0 || y < 0 || x >= 48 || y >= 28) continue;
      const g = effGlyph(run, ri, x, y);
      if (g === '#' || g === '~' || g === '^' || g === ':' || g === 'M' || g === '%' || g === 'P') continue;
      if (x === run.pass.regions[ri].entry.x && y === run.pass.regions[ri].entry.y && !(target.x === x && target.y === y)) continue;
      if (blocked(x, y)) continue;
      prev.set(k, p); q.push({ x, y });
    }
  }
  if (!prev.has(target.x + ',' + target.y)) return null;
  if (target.x === start.x && target.y === start.y) return null;
  let cur = target;
  while (true) {
    const par = prev.get(cur.x + ',' + cur.y);
    if (!par) return null;
    if (par.x === start.x && par.y === start.y) break;
    cur = par;
  }
  return DK[(cur.x - start.x) + ',' + (cur.y - start.y)] || null;
}
function walkTo(run, target) {
  for (let g = 0; g < 400 && !run.over; g++) {
    if (run.player.pos.x === target.x && run.player.pos.y === target.y) return true;
    const before = { ...run.player.pos };
    const d = bfsNext(run, run.player.region, target);
    if (!d) {
      step(run, { type: 'key', key: '.' });
      continue;
    }
    step(run, { type: 'key', key: d });
    if (run.player.pos.x === before.x && run.player.pos.y === before.y) {
      step(run, { type: 'key', key: '.' });
    }
  }
  return run.player.pos.x === target.x && run.player.pos.y === target.y;
}
function walkToPortal(run) {
  const r = run.pass.regions[run.player.region];
  if (!walkTo(run, { x: r.portal.x - 1, y: r.portal.y })) return false;
  step(run, { type: 'key', key: 'east' });
  return run.player.region === r.index + 1;
}
function gearUp(run) {
  run.player.gear = { Crampons: true, Lantern: true, Rope: true };
  run.player.ropeCharges = 3; run.player.flares = 2;
}
const isFloor = (run, x, y) => {
  if (x < 0 || y < 0 || x >= 48 || y >= 28) return false;
  const g = effGlyph(run, run.player.region, x, y);
  return g !== '#' && g !== '~' && g !== '^' && g !== ':' && g !== 'M' && g !== '%';
};
const mdist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const cheb = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
function playPredicate(run) {
  const here = run.monsters.filter(m => m.alive && m.region === run.player.region);
  const goat = here.find(m => m.kind === 'goat'), wisp = here.find(m => m.kind === 'wisp');
  if (!goat || !wisp) return false;
  if (computeIntent(run, goat).type !== 'strike') return false;
  if (computeIntent(run, wisp).type !== 'aura') return false;
  const p = run.player.pos;
  if (mdist(goat, p) < 2 || mdist(goat, p) > 4) return false;
  if (cheb(goat, wisp) < 2) return false;
  if (cheb(wisp, p) !== 1) return false;
  if (run.player.hp < 6) return false;
  if (wisp.x === p.x + 1 && wisp.y === p.y) return false;
  if (p.x + 1 >= 48 || here.some(m => m.x === p.x + 1 && m.y === p.y)) return false;
  if (!isFloor(run, p.x + 1, p.y)) return false;
  let ringFloor = 0;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const x = wisp.x + dx, y = wisp.y + dy;
    if (x === p.x && y === p.y) continue;
    if (here.some(m => m.x === x && m.y === y)) continue;
    if (isFloor(run, x, y)) ringFloor++;
  }
  return ringFloor >= 3;
}
function tryStop(seed, targetRegion, stop) {
  const fresh = createRun(seed);
  gearUp(fresh);
  while (fresh.player.region < targetRegion) {
    if (!walkToPortal(fresh)) return null;
  }
  const wp = { x: Math.min(45, stop.x + 3), y: stop.y };
  if (!walkTo(fresh, wp)) return null;
  if (!walkTo(fresh, stop)) return null;
  if (fresh.over) return null;
  if (!(fresh.player.pos.x === stop.x && fresh.player.pos.y === stop.y)) return null;
  return playPredicate(fresh) ? fresh : null;
}
function stagePlay(seed) {
  const order = [seed, ...Array.from({ length: 40 }, (_, i) => i + 1).filter(s => s !== seed)];
  for (const s of order) {
    const probe = createRun(s);
    for (const ri of [1, 2]) {
      const goat = probe.monsters.find(m => m.alive && m.region === ri && m.kind === 'goat');
      const wisp = probe.monsters.find(m => m.alive && m.region === ri && m.kind === 'wisp');
      if (!goat || !wisp) continue;
      const stops = [];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const p = { x: wisp.x + dx, y: wisp.y + dy };
        const pr = createRun(s);
        pr.player.region = ri;
        if (!isFloor(pr, p.x, p.y)) continue;
        if (goat.x === p.x && goat.y === p.y) continue;
        stops.push(p);
      }
      for (const stop of stops) {
        const found = tryStop(s, ri, stop);
        if (found) return found;
      }
    }
  }
  return null;
}
export function stage(name, seed) {
  if (name === 'start') {
    return createRun(seed);
  }
  if (name === 'play') {
    const found = stagePlay(seed);
    if (found) return found;
    return createRun(seed);
  }
  if (name === 'return') {
    const run = createRun(seed);
    gearUp(run);
    run.player.region = 8; run.player.hasKey = true; run.player.hp = 12; run.player.warmth = 12; run.turn = 60;
    const goal = run.pass.regions[8].cells.find(c => c.goal);
    run.player.pos = { x: goal.x, y: goal.y };
    step(run, { type: 'key', key: '.' });
    run.player.region = 8; run.player.pos = { ...run.pass.regions[8].entry };
    run.player.hp = 12; run.player.warmth = 12;
    return run;
  }
  if (name === 'end') {
    const run = createRun(8);
    gearUp(run);
    if (!walkToPortal(run)) return run;
    const goat = run.monsters.find(m => m.alive && m.region === 1 && m.kind === 'goat');
    if (!goat) return run;
    for (let i = 0; i < 40 && !run.over; i++) {
      const stand = { x: goat.x - 1, y: goat.y };
      if (!(run.player.pos.x === stand.x && run.player.pos.y === stand.y)) {
        if (!walkTo(run, stand)) break;
      }
      if (run.over) break;
      step(run, { type: 'key', key: 'east' });
      if (!goat.alive) break;
    }
    for (let i = 0; i < 12 && !run.over; i++) step(run, { type: 'key', key: '.' });
    return run;
  }
  return null;
}
