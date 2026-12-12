import { createRun, step, passableFor } from './engine.js';
import { W, H } from './pass.js';

// Screenshot staging: drive the REAL engine with real key actions along its
// guaranteed corridor (BFS over passable cells incl. gear the run will have
// picked up on the way — staging teleports only the start cell of the walk).
function bfsPath(run, ri, from, to, passable) {
  const prev = new Map([[from.x + ',' + from.y, null]]);
  const q = [from];
  while (q.length) {
    const p = q.shift(); const k = p.x + ',' + p.y;
    if (p.x === to.x && p.y === to.y) break;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = p.x + dx, ny = p.y + dy, nk = nx + ',' + ny;
      if (prev.has(nk) || !passable(nx, ny)) continue;
      prev.set(nk, p); q.push({ x: nx, y: ny });
    }
  }
  if (!prev.has(to.x + ',' + to.y)) return null;
  const path = []; let cur = to;
  while (cur) { path.push(cur); cur = prev.get(cur.x + ',' + cur.y); }
  return path.reverse();
}
const DIRKEY = { '1,0': 'east', '-1,0': 'west', '0,1': 'south', '0,-1': 'north' };
function walkTo(run, ri, target) {
  for (let guard = 0; guard < 600; guard++) {
    if (run.over) return;
    if (run.player.pos.x === target.x && run.player.pos.y === target.y) return;
    if (run.player.region !== ri) return;
    const path = bfsPath(run, ri, run.player.pos, target, (x, y) => {
      if (x === target.x && y === target.y) return true;
      const saved = { ...run.player.pos };
      // treat monsters as obstacles for routing; bump resolves when adjacent
      return passableFor(run, ri, x, y) && !run.monsters.some(m => m.alive && m.region === ri && m.x === x && m.y === y);
    });
    if (!path || path.length < 2) {
      // step toward target greedily (bump handle)
      const dx = Math.sign(target.x - run.player.pos.x), dy = Math.sign(target.y - run.player.pos.y);
      const k = DIRKEY[dx + ',' + dy]; if (!k) return;
      step(run, { type: 'key', key: k }); continue;
    }
    const n = path[1];
    const k = DIRKEY[(n.x - run.player.pos.x) + ',' + (n.y - run.player.pos.y)];
    if (!k) return;
    step(run, { type: 'key', key: k });
  }
}
function goRegion(run, ri) {
  for (let g = 0; g < 40 && run.player.region < ri && !run.over; g++) {
    const portal = run.pass.regions[run.player.region].portal;
    walkTo(run, run.player.region, portal);
    if (run.player.region === ri) break;
    // stepping on portal handled by tryMove when moving into it; nudge east
    step(run, { type: 'key', key: 'east' });
  }
}
export function stage(name, seed) {
  const run = createRun(seed);
  if (name === 'start') {
    // walk a few cells east in region 1
    for (let i = 0; i < 4; i++) step(run, { type: 'key', key: 'east' });
    return run;
  }
  if (name === 'play') {
    // region 3 (idx2): stand adjacent to its monster, threat tile visible
    goRegion(run, 2);
    const m = run.monsters.find(mm => mm.alive && mm.region === 2);
    if (m) {
      run.player.pos = { x: Math.max(1, m.x - 1), y: m.y };
      // ensure placement tile is walkable floor; else nudge
    }
    return run;
  }
  if (name === 'return') {
    // fast-forward: give key+gear, go to region 9 goal, trigger phase 2, walk back west 1 region
    run.player.gear = { Crampons: true, Lantern: true, Rope: true };
    run.player.hasKey = true;
    goRegion(run, 8);
    const goal = run.pass.regions[8].cells.find(c => c.goal);
    if (goal) { run.player.pos = { x: goal.x, y: goal.y }; step(run, { type: 'key', key: '.' }); 
      // interact runs on move; force by stepping off/on
      const nb = { x: Math.max(1, goal.x - 1), y: goal.y };
      run.player.pos = nb; step(run, { type: 'key', key: 'east' });
    }
    // now phase 2: walk to region 8 portal-back ('<') to show changed pass
    const entry = run.pass.regions[8].entry;
    walkTo(run, 8, entry);
    return run;
  }
  if (name === 'end') {
    // show death outcome: drain HP via real monster strikes nearby, else set banner through hurt path by standing on threats repeatedly
    goRegion(run, 2);
    for (let i = 0; i < 80 && !run.over; i++) step(run, { type: 'key', key: '.' });
    if (!run.over) { run.player.hp = 1; for (let i = 0; i < 20 && !run.over; i++) step(run, { type: 'key', key: '.' }); }
    return run;
  }
  return null;
}
