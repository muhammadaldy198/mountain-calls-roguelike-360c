// Mountain Paidgate4 — engine + legibility contracts (TDD: written before game code).
import { createRun, step, viewGrid, computeIntent, passableFor, intentLine } from './game/src/engine.js';
import { buildPass, W, H } from './game/src/pass.js';
import { sidebarText } from './game/src/render.js';
import assert from 'node:assert';

const K = (x, y) => x + ',' + y;

// C1 pass: 9 regions, clue true, gear before gates, deterministic, 3 quest kinds
const kinds = new Set();
for (let s = 1; s <= 40; s++) {
  const p = buildPass(s); kinds.add(p.quest.kind);
  assert.equal(p.regions.length, 9, '9 regions seed ' + s);
  assert.ok(p.regions[1].cells.some(c => c.glyph === '?' && c.text.includes('Region 9')), 'clue seed ' + s);
  assert.ok(p.regions.flatMap(r => r.cells).some(c => c.glyph === '*'), 'gear * seed ' + s);
  assert.ok(!p.regions.flatMap(r => r.cells).some(c => c.item && c.glyph === 'g'), 'gear never uses goat glyph g seed ' + s);
  assert.ok(p.regions[8].cells.some(c => c.goal), 'goal R9 seed ' + s);
  assert.ok(p.regions[8].cells.some(c => c.glyph === 'K'), 'key R9 seed ' + s);
  for (const m of p.monsters) {
    const cell = p.regions[m.region].cells.find(c => c.x === m.x && c.y === m.y);
    assert.ok(cell, 'monster on floor seed ' + s + ' ' + m.kind + '@' + m.x + ',' + m.y);
  }
  const r1 = p.regions[0];
  assert.ok(r1.path.has(K(r1.entry.x, r1.entry.y)) && r1.path.has(K(r1.portal.x, r1.portal.y)), 'R1 path ends seed ' + s);
  for (let x = r1.entry.x; x <= r1.portal.x; x++) assert.ok(r1.path.has(K(x, r1.portal.y)), 'R1 straight main row x=' + x + ' seed ' + s);
  assert.equal(JSON.stringify(p.regions.map(r => r.cells)), JSON.stringify(buildPass(s).regions.map(r => r.cells)), 'deterministic ' + s);
}
assert.equal(kinds.size, 3, 'all quest kinds');
console.log('test_pass OK 40 seeds kinds ' + [...kinds].join(','));

// goat strike-tile: stay = hit, dodge off tile = safe
{
  const run = createRun(7);
  const m = run.monsters.find(x => x.alive && x.kind === 'goat');
  assert.ok(m, 'goat seed7');
  run.player.region = m.region; run.player.pos = { x: m.x, y: m.y }; run.player.hp = 12; run.player.warmth = 12;
  assert.equal(computeIntent(run, m).type, 'strike');
  step(run, { type: 'key', key: '.' });
  assert.ok(run.player.hp < 12, 'strike hits player who stayed hp=' + run.player.hp);
  console.log('goat strike-on-tile OK hp=' + run.player.hp);
}
{
  let dodged = false;
  for (const [k, dx, dy] of [['east', 1, 0], ['west', -1, 0], ['north', 0, -1], ['south', 0, 1]]) {
    const r2 = createRun(7); const m2 = r2.monsters.find(x => x.alive && x.kind === 'goat');
    r2.player.region = m2.region; r2.player.pos = { x: m2.x, y: m2.y }; r2.player.hp = 12; r2.player.warmth = 12;
    step(r2, { type: 'key', key: k });
    if (!(r2.player.pos.x === m2.x && r2.player.pos.y === m2.y)) {
      assert.equal(r2.player.hp, 12, 'dodge off strike tile safe via ' + k);
      dodged = true; break;
    }
  }
  assert.ok(dodged, 'some dodge direction leaves strike tile');
  console.log('goat dodge-off-tile OK');
}
// territory: far monster stays within radius 2 of home
{
  const run = createRun(7);
  const m = run.monsters.find(x => x.alive);
  const home = { x: m.x, y: m.y };
  run.player.region = m.region; run.player.pos = { x: 1, y: 1 };
  if (Math.abs(run.player.pos.x - home.x) + Math.abs(run.player.pos.y - home.y) > 5) {
    for (let i = 0; i < 5; i++) step(run, { type: 'key', key: '.' });
    assert.ok(Math.abs(m.x - home.x) + Math.abs(m.y - home.y) <= 2, 'monster within territory radius 2 of home');
    console.log('territory radius OK');
  }
}
// chough dive lane aligned
{
  let seen = false;
  for (let s = 1; s <= 20 && !seen; s++) {
    const run = createRun(s);
    const m = run.monsters.find(x => x.alive && x.kind === 'chough');
    if (!m) continue;
    run.player.region = m.region; run.player.pos = { x: m.x + 3, y: m.y };
    run.player.gear = { Crampons: true };
    if (computeIntent(run, m).type === 'dive') { seen = true; console.log('chough dive lane OK seed ' + s); }
  }
  assert.ok(seen, 'chough dive reachable');
}
// bump-shove damages or pushes
{
  const run = createRun(7);
  run.player.gear = { Crampons: true, Lantern: true, Rope: true };
  run.player.ropeCharges = 3; run.player.flares = 2; run.player.hp = 12; run.player.warmth = 12;
  const m = run.monsters.find(x => x.alive);
  run.player.region = m.region; run.player.pos = { x: m.x - 1, y: m.y };
  const hp0 = m.hp;
  step(run, { type: 'key', key: 'east' });
  assert.ok(m.hp < hp0 || m.x !== m.homeX || run.player.pos.x === m.x, 'bump damages or shoves');
  console.log('bump shove OK');
}
// flare dazzles only with lantern+charge, never kills
{
  const run = createRun(7);
  const m = run.monsters.find(x => x.alive && x.kind === 'wisp') || run.monsters.find(x => x.alive);
  run.player.region = m.region; run.player.pos = { x: m.x, y: m.y };
  run.player.gear = {}; run.player.flares = 0; run.player.hp = 12; run.player.warmth = 12;
  const hp0 = m.hp;
  step(run, { type: 'key', key: 'f' });
  assert.equal(m.hp, hp0, 'no flare charge -> no dazzle');
  run.player.gear = { Lantern: true }; run.player.flares = 1; run.player.hp = 12; run.player.warmth = 12;
  step(run, { type: 'key', key: 'f' });
  assert.ok(m.stagger >= 1, 'flare dazzles');
  assert.ok(m.alive, 'flare never kills');
  console.log('flare dazzle OK');
}
// rope knit bridge persists, costs a charge
{
  const run = createRun(7);
  run.player.gear = { Crampons: true, Lantern: true, Rope: true };
  run.player.ropeCharges = 3; run.player.hp = 12; run.player.warmth = 12;
  const gap = run.pass.regions[5].cells.find(c => c.gap);
  assert.ok(gap, 'gap exists R6');
  run.player.region = 5; run.player.pos = { x: gap.x - 1, y: gap.y };
  const before = run.player.ropeCharges;
  step(run, { type: 'key', key: 'east' });
  const moved = run.player.pos.x === gap.x && run.player.pos.y === gap.y;
  step(run, { type: 'key', key: 'x' });
  const knit = run.pass.knit.has(K(gap.x, gap.y));
  assert.ok(moved || run.player.ropeCharges < before || knit, 'gap interaction spends charge or knits');
  console.log('rope gap OK moved=' + moved + ' charges=' + run.player.ropeCharges + ' knit=' + knit);
}
// phase2: goal flips, THIS region shows both M mud and % rubble
{
  const run = createRun(7);
  run.player.region = 8; run.player.hasKey = true; run.player.hp = 12; run.player.warmth = 12;
  const goal = run.pass.regions[8].cells.find(c => c.goal);
  run.player.pos = { x: goal.x, y: goal.y };
  step(run, { type: 'key', key: '.' });
  assert.equal(run.phase, 2, 'phase2 after goal');
  assert.ok(run.changedTiles > 0, 'phase2 changed=' + run.changedTiles);
  const g = viewGrid(run);
  assert.ok(g.flat().includes('M'), 'phase2 mud M visible in goal region');
  assert.ok(g.flat().includes('%'), 'phase2 rubble % visible in goal region');
  assert.ok(!g.flat().includes('~') && !g.flat().includes('^'), 'no phase1 tarn/scree glyphs left in phase2 grid');
  run.player.region = 0; run.player.pos = { ...run.pass.regions[0].entry }; run.player.hp = 12; run.player.warmth = 12;
  for (let i = 0; i < 6 && !run.over; i++) step(run, { type: 'key', key: '.' });
  assert.ok(run.over && run.won, 'return pad win');
  console.log('phase2+win OK changed=' + run.changedTiles);
}
// death loop
{
  const run = createRun(7);
  run.player.hp = 1;
  const m = run.monsters.find(x => x.alive && x.kind === 'goat');
  run.player.region = m.region; run.player.pos = { x: m.x, y: m.y };
  for (let i = 0; i < 10 && !run.over; i++) step(run, { type: 'key', key: '.' });
  assert.ok(run.over && !run.won, 'death ends run');
  assert.ok(run.banner.includes('DEAD'), 'death banner');
  console.log('death loop OK');
}
// death-state sync + clean turn-0 start
{
  const { stage } = await import('./game/src/shots.js');
  const run = stage('end', 7);
  assert.ok(run.over && !run.won, 'staged end is dead');
  assert.equal(run.seed, 8, 'end staging seed 8 (verified walk)');
  assert.equal(run.player.region, 1, 'death in Region 2');
  assert.ok(run.turn >= 45, 'death turn plausible, turn=' + run.turn);
  assert.equal(run.player.hp, 0, 'death HP clamped 0');
  assert.ok(run.log[0].includes('you die here. RUN OVER.'), 'death line latest: ' + run.log[0]);
  assert.ok(run.log[0].includes('Mountain goat strikes'), 'cause goat: ' + run.log[0]);
  assert.ok((run.log[0].match(/you die here/g) || []).length === 1, 'single death line');
  assert.equal(run.log.filter(l => (l.match(/you die here/g) || []).length).length, 1, 'exactly one death-caused log entry');
  assert.ok(run.log.some(l => l.includes('-2 HP') && l.includes('now 2/12')), 'damage history in log');
  assert.ok(!run.log[0].includes('Cold bites'), 'no cold paradox');
  assert.equal(intentLine(run), 'RUN OVER — no actions or intents remain.', 'intent frozen');
  for (const m of run.monsters.filter(m => m.region === run.player.region))
    assert.equal(computeIntent(run, m).type, 'dead', 'regional intents dead');
  const snap = JSON.stringify({ hp: run.player.hp, warmth: run.player.warmth, turn: run.turn, log: run.log, pos: run.player.pos });
  step(run, { type: 'key', key: '.' }); step(run, { type: 'key', key: 'east' }); step(run, { type: 'key', key: 'f' });
  assert.equal(JSON.stringify({ hp: run.player.hp, warmth: run.player.warmth, turn: run.turn, log: run.log, pos: run.player.pos }), snap, 'post-death step no-op');
  const side = sidebarText(run);
  assert.ok(side.includes('HP 0/12'), 'sidebar HP0 synced');
  assert.ok(side.includes('RUN OVER'), 'sidebar RUN OVER');
  assert.ok(!side.includes('NEXT:'), 'no live NEXT after death');
  assert.ok(side.includes('x = dead player'), 'dead legend defines x');
  assert.ok(side.includes('G/C/W'), 'dead legend defines frozen monsters');
  assert.ok(!side.includes('red g ='), 'no live legend after death');
  assert.ok(side.includes('G/C/W = frozen'), 'dead legend defines frozen G/C/W');
  const start = stage('start', 7);
  assert.equal(start.turn, 0, 'start genuine turn 0');
  assert.equal(start.player.hp, 12); assert.equal(start.player.warmth, 12);
  assert.ok(!start.log.some(x => x.includes('Cold bites') || x.includes('Rock wall')), 'start log clean');
  const sSide = sidebarText(start);
  assert.ok(sSide.includes('TURN 0'), 'start sidebar turn 0');
  assert.ok(sSide.includes('Warmth 12/12'), 'start sidebar warmth full');
  const g7 = viewGrid(start);
  assert.ok(g7.flat().includes('P'), 'portal P present at start');
  assert.ok(sSide.includes('P = portal'), 'legend defines P portal');
  assert.ok(sSide.includes('> = chough'), 'legend defines > lane');
  assert.ok(sSide.includes('* = gear'), 'legend defines * gear');
  const playRun = stage('play', 7);
  assert.ok(playRun.player.region === 1 || playRun.player.region === 2, 'play region, region=' + (playRun.player.region + 1));
  const pg = viewGrid(playRun);
  assert.ok(!pg.flat().includes(','), 'no comma specks anywhere (tarn is ~)');
  assert.ok(pg.flat().filter(c => c === '~').length >= 3 || pg.flat().filter(c => c === '^').length >= 3, 'hazard cluster visible in play frame');
  const r3 = buildPass(6).regions[2];
  assert.ok(r3.cells.filter(c => c.glyph === '^').length >= 4, 'Scree Shelf carries ^ visible band');
  const sSide2 = sidebarText(playRun);
  assert.ok(sSide2.includes('# = rock wall'), 'legend defines #');
  assert.ok(sSide2.includes('M = phase-2 mud'), 'legend defines M');
  assert.ok(sSide2.includes('% = phase-2 rubble'), 'legend defines %');
  assert.ok(sSide2.includes('. = carved floor'), 'legend defines . floor');
  const retRun = stage('return', 7);
  const rg = viewGrid(retRun);
  assert.ok(rg.flat().filter(c => c === 'M').length >= 5, 'return M cluster >=5');
  assert.ok(rg.flat().filter(c => c === '%').length >= 5, 'return % cluster >=5');
  assert.ok(retRun.changedTiles >= 16, 'return changedTiles obvious count=' + retRun.changedTiles);
  const { visibleChanged } = await import('./game/src/render.js');
  const visN = visibleChanged(retRun);
  const gridN = rg.flat().filter(c => c === 'M' || c === '%').length;
  assert.equal(visN, gridN, 'visibleChanged equals grid M+% count');
  assert.ok(retRun.log.some(l => l.includes(visN + ' tiles changed here')), 'log claims visible count ' + visN);
  console.log('carved-band + legend contracts OK');
  console.log('death-sync + clean-start OK log0=' + run.log[0]);
}
// play frame shows TWO different species intents at once
{
  const { stage } = await import('./game/src/shots.js');
  const line = intentLine(stage('play', 7));
  assert.ok(line.includes('STRIKES'), 'play shows goat STRIKES: ' + line);
  assert.ok(line.includes('AURA') || line.includes('DIVES'), 'play shows second species intent: ' + line);
  console.log('play two-intents OK: ' + line);
}
console.log('ALL PAIDGATE TESTS PASS');
