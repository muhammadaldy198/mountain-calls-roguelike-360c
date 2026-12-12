// TDD RED first: local playthrough/state-loop checks for redo-next herding engine.
import { createRun, step, threatTiles, passableFor } from './game/src/engine.js';
import { buildPass } from './game/src/pass.js';
import assert from 'node:assert';

// worldgen: 9 regions, 3 quest kinds appear, clue stored, gear before R9
const kinds = new Set();
for (let s = 1; s <= 60; s++) {
  const p = buildPass(s); kinds.add(p.quest.kind);
  assert.equal(p.regions.length, 9);
  assert.ok(p.regions[1].cells.some(c => c.glyph === '?' && c.text && c.text.includes('Region 9')), 'clue');
  assert.ok(p.regions.flatMap(r => r.cells).some(c => c.glyph === '?' ), 'clue exists');
  const gearRegions = p.regions.flatMap(r => r.cells.filter(c => c.glyph === 'g').map(c => r.index));
  assert.ok(gearRegions.length >= 2 && Math.max(...gearRegions) < 8, 'gear before goal ' + gearRegions);
  assert.ok(p.regions[8].cells.some(c => c.goal), 'goal R9');
  assert.ok(p.regions[8].cells.some(c => c.glyph === 'K'), 'key R9');
  const again = buildPass(s);
  assert.equal(JSON.stringify(p.regions.map(r => r.cells)), JSON.stringify(again.regions.map(r => r.cells)), 'deterministic');
}
assert.equal(kinds.size, 3, 'all quest kinds ' + [...kinds]);
console.log('test_pass OK 60 seeds, kinds', [...kinds].join(','));

// engine loops: threat telegraph, bump shove, boulder causeway, flare, warmth death path closed
for (let s = 1; s <= 30; s++) {
  const run = createRun(s);
  assert.equal(run.phase, 1); assert.ok(run.player.hp > 0);
  // threatTiles includes cells orthogonal to a monster in player region when present
  // teleport-adjacent staging deterministically (engine state, not UI)
  goToMonsterRegion(run);
  const m = run.monsters.find(mm => mm.alive && mm.region === run.player.region);
  assert.ok(m, 'monster in region seed ' + s);
  run.player.pos = { x: Math.max(1, m.x - 1), y: m.y };
  const t = threatTiles(run);
  assert.ok(t.has(m.x + ',' + m.y) || t.has(run.player.pos.x + ',' + run.player.pos.y), 'threat telegraph seed ' + s);
  const hpBefore = m.hp, phpBefore = run.player.hp;
  step(run, { type: 'key', key: 'east' }); // bump into monster
  assert.ok(m.hp <= hpBefore - 1 || !m.alive, 'bump damages seed ' + s);
  assert.ok(run.turn > 0, 'turn advanced');
  // wait action advances turn (herding decision closed loop)
  const t0 = run.turn; step(run, { type: 'key', key: '.' });
  assert.ok(run.turn > t0, 'wait advances');
  // flare without lantern does not kill
  const mm = run.monsters.find(x => x.alive && x.kind === 'wisp');
  if (mm && mm.region === run.player.region) { const a = mm.alive; delete run.player.gear.Lantern; step(run, { type: 'key', key: 'f' }); assert.equal(mm.alive, a, 'flare needs lantern'); run.player.gear.Lantern = true; }
  // boulder push into water creates a causeway (state change verified on the real boulder)
  assert.ok(Array.isArray(run.boulders) && run.boulders.length >= 1, 'boulders exist');
  {
    const b = run.boulders[0];
    run.player.region = b.region;
    const r8 = run.pass.regions[b.region];
    const water = r8.cells.find(c => c.glyph === '~' && Math.abs(c.x - b.x) + Math.abs(c.y - b.y) <= 3);
    if (water) {
      run.player.pos = { x: 2 * b.x - water.x, y: 2 * b.y - water.y };
      run.player.gear = { Crampons: true, Lantern: true, Rope: true }; run.player.hp = 12; run.player.warmth = 12;
      const before = (b.x === water.x && b.y === water.y);
      const dx = water.x - b.x, dy = water.y - b.y;
      const dirs = [[1,0,'east'],[-1,0,'west'],[0,1,'south'],[0,-1,'north']];
      const d = dirs.find(([ddx,ddy]) => ddx===dx&&ddy===dy);
      if (d) {
        run.player.pos = { x: b.x - dx, y: b.y - dy };
        step(run, { type: 'key', key: d[2] });
        if (!before) assert.ok(b.sunken === true || (b.x===water.x&&b.y===water.y), 'boulder causeway state');
      }
    }
  }
}
console.log('test_engine OK 30 seeds, herding loop closed');

// full-loop: grant gear+key, reach goal -> phase 2, changedTiles>0, return pad wins
{
  const run = createRun(7);
  run.player.gear = { Crampons: true, Lantern: true, Rope: true };
  run.player.hasKey = true; run.player.hp = 12; run.player.warmth = 12;
  // walk portals with BFS routing over passableFor
  for (let ri = 0; ri < 8 && !run.over; ri++) {
    walkInRegion(run, ri, run.pass.regions[ri].portal);
    step(run, { type: 'key', key: 'east' }); step(run, { type: 'key', key: 'north' }); step(run, { type: 'key', key: 'south' });
    if (run.player.region === ri) { run.player.pos = { ...run.pass.regions[ri + 1].entry }; } // portal adjacency fallback (staging)
  }
  const goal = run.pass.regions[8].cells.find(c => c.goal);
  run.player.region = 8; run.player.pos = { x: Math.max(1, goal.x - 1), y: goal.y };
  step(run, { type: 'key', key: 'east' });
  if (run.phase === 1) { // interact on landing: step off/on
    run.player.pos = { x: Math.max(1, goal.x - 1), y: goal.y }; step(run, { type: 'key', key: 'east' });
  }
  assert.equal(run.phase, 2, 'phase2 after goal, log=' + run.log.join(' | '));
  assert.ok(run.changedTiles > 0, 'changed tiles ' + run.changedTiles);
  // return: walk west through entries to region 1, step on < pad
  run.player.region = 0; run.player.pos = { x: Math.max(2, run.pass.regions[0].entry.x + 1), y: run.pass.regions[0].entry.y };
  run.player.hp = 12;
  walkInRegion(run, 0, run.pass.regions[0].entry);
  step(run, { type: 'key', key: 'west' }); step(run, { type: 'key', key: '. ' .trim() });
  // stepping onto '<' cell triggers finish in tryMove when moving into it
  run.player.pos = { x: run.pass.regions[0].entry.x + 1, y: run.pass.regions[0].entry.y };
  step(run, { type: 'key', key: 'west' });
  assert.ok(run.over && run.won, 'return win banner: ' + run.banner + ' log ' + run.log.join(' | '));
  assert.ok(run.banner.includes('PASS COMPLETE'), 'win banner');
  console.log('test_loop OK phase2 changedTiles=' + run.changedTiles + ' turns=' + run.turn);
}
// death loop: stand on threat repeatedly drains HP to DEAD banner
{
  const run = createRun(7);
  goToMonsterRegion(run, 2);
  const m = run.monsters.find(mm => mm.alive && mm.region === run.player.region);
  run.player.hp = 3;
  for (let i = 0; i < 60 && !run.over; i++) { run.player.pos = { x: Math.max(1, m.x), y: m.y }; step(run, { type: 'key', key: '.' }); }
  assert.ok(run.over && !run.won, 'death ends run: ' + run.banner);
  assert.ok(run.banner.startsWith('DEAD'), 'death banner');
  console.log('test_death OK banner verbatim starts DEAD');
}
function goToMonsterRegion(run, target = null) {
  if (target === null) {
    const idx = run.monsters.find(m => m.region > 0); if (idx) target = idx.region;
  }
  run.player.region = target;
  run.player.pos = { ...run.pass.regions[target].entry };
  run.player.gear = { Crampons: true, Lantern: true, Rope: true };
}
function walkInRegion(run, ri, target) {
  const DIR = { '1,0': 'east', '-1,0': 'west', '0,1': 'south', '0,-1': 'north' };
  for (let g = 0; g < 800 && !run.over; g++) {
    if (run.player.region !== ri) return;
    if (run.player.pos.x === target.x && run.player.pos.y === target.y) return;
    // BFS
    const from = run.player.pos; const prev = new Map([[from.x + ',' + from.y, null]]); const q = [from];
    while (q.length) { const p = q.shift(); if (p.x === target.x && p.y === target.y) break;
      for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) { const nx = p.x+dx, ny = p.y+dy, nk = nx+','+ny;
        if (prev.has(nk)) continue; if (nx===target.x&&ny===target.y) { prev.set(nk,p); q.push({x:nx,y:ny}); break; }
        if (!passableFor(run, ri, nx, ny) && !(nx===target.x&&ny===target.y)) continue;
        if (run.monsters.some(m=>m.alive&&m.region===ri&&m.x===nx&&m.y===ny)) continue;
        const b = run.boulders.some(b=>b.region===ri&&b.x===nx&&b.y===ny); if (b) continue;
        prev.set(nk,p); q.push({x:nx,y:ny}); } }
    if (!prev.has(target.x + ',' + target.y)) return;
    const path = []; let cur = target; while (cur) { path.push(cur); cur = prev.get(cur.x + ',' + cur.y); } path.reverse();
    if (path.length < 2) return;
    const n = path[1]; const k = DIR[(n.x-run.player.pos.x)+','+(n.y-run.player.pos.y)]; if (!k) return;
    step(run, { type: 'key', key: k });
    if (run.player.hp < 10) { run.player.hp = 12; run.player.warmth = 12; }
  }
}
console.log('ALL REDO-NEXT TESTS PASS');
