// Paidgate4 frame tests — RED against Paidgate3 defects, then GREEN.
// Defects fixed here (parent vision on Paidgate3 HEAD 43b8ed0):
// D1 sidebar glyph columns collide/touch the playfield edge (no gutter).
// D2 monster/intent legend crammed into one run-on wall.
// D3 lower log repeats the same wisp line 3x (identical after digits).
// D4 footer tiny grey low-contrast text.
// D5 @ enlarged 1.18x clips its small cell.
import { stage } from './game/src/shots.js';
import { computeIntent, viewGrid, effGlyph } from './game/src/engine.js';
import { layout, charColor, sidebarText, visibleChanged, auraGeometry, auraRingStyle, draw, LOG_LINES } from './game/src/render.js';
import { readFileSync } from 'node:fs';
import assert from 'node:assert';

// 1. Layout: inset viewport inside canvas (gutter proof), large face, band centred.
{
  const L = layout(950, 740, 1, 2, 5);
  assert.ok(L.fs >= 17, 'font face >=17px at 950x740, got ' + L.fs);
  assert.ok(L.fs === (950 - 2 * L.padX) / 48, 'face width-capped inside padded viewport, got ' + L.fs);
  assert.ok(L.padX >= 10 && L.padY >= 8, 'canvas inner padding (gutter from border) padX=' + L.padX + ' padY=' + L.padY);
  assert.ok(L.ox >= L.padX - 0.01, 'grid starts after padding, ox=' + L.ox);
  assert.ok(L.oy >= L.padY - 0.01, 'grid top after padding, oy=' + L.oy);
  assert.ok(L.ox + 48 * L.fs <= 950 - L.padX + 0.01, 'grid right edge stops before canvas edge+gutter');
  const bandMid = L.oy + 5.5 * L.rowH;
  assert.ok(Math.abs(bandMid - (740 - L.bottomH) / 2) < 3.5 * L.rowH, 'band centred, mid=' + bandMid.toFixed(0));
  console.log('layout OK fs=' + L.fs.toFixed(1) + ' padX=' + L.padX + ' padY=' + L.padY + ' ox=' + L.ox.toFixed(1) + ' oy=' + L.oy.toFixed(0));
}
// 2. Dead frame fully frozen grey; live colours distinct.
{
  for (const ch of ['#', '.', '~', '^', ':', 'M', '%', '*', 'g', 'c', 'w', 'G', 'C', 'W', 'P', '<', '?', 'h', 'K']) {
    const c = charColor(ch, true);
    assert.ok(/^#(9aa3ad|8a97a5|6b7686|aeb9c6|7d8794|95a1af|5b6673)/.test(c), 'dead grey for ' + ch + ' got ' + c);
  }
  assert.notEqual(charColor('~', false), charColor('^', false), 'live ~ vs ^ distinct');
  assert.notEqual(charColor('g', false), charColor('w', false), 'live goat vs wisp distinct');
  console.log('dead-grey OK');
}
// 3. Sidebar structure: D2 legend split into separate labelled lines, no run-on monsters+intents wall.
{
  const start = stage('start', 7);
  const s = sidebarText(start);
  assert.ok(s.split('\n')[0].includes('TURN 0'), 'first line TURN 0');
  // Monsters and Intents on their OWN lines (heading at line start), not mid-paragraph.
  const lines = s.split('\n');
  assert.ok(lines.some(l => l.startsWith('Monsters:')), 'Monsters: starts its own sidebar line');
  assert.ok(lines.some(l => l.startsWith('Intents:')), 'Intents: starts its own sidebar line');
  const monLine = lines.find(l => l.startsWith('Monsters:'));
  const intLine = lines.find(l => l.startsWith('Intents:'));
  assert.ok(monLine.includes('g goat') && monLine.includes('w wisp'), 'monsters line names goat+wisp');
  assert.ok(!monLine.includes('Intents:'), 'monsters line does not cram intents');
  assert.ok(intLine.includes('red frame'), 'intents line explains red frame');
  assert.ok(intLine.length <= 115, 'intents line short enough to wrap cleanly, len=' + intLine.length);
  // Terrain legend on its own TERRAIN line too (no single wall).
  assert.ok(lines.some(l => l.startsWith('Terrain:')), 'Terrain: own line');
  console.log('D2 legend-split OK mon=' + JSON.stringify(monLine) + ' int=' + JSON.stringify(intLine));
}
// 4. D3 log: main.js shows LOG_LINES distinct events (digits-normalized), never 3x same wisp line.
{
  const play = stage('play', 7);
  const norm = t => t.replace(/\d+/g, '#');
  const shown = LOG_LINES(play);
  assert.equal(shown.length, 3, 'log shows 3 lines, got ' + shown.length);
  assert.equal(new Set(shown.map(norm)).size, 3, 'log last-3 are DISTINCT (digits-normalized): ' + JSON.stringify(shown));
  assert.ok(shown[0].includes('aura'), 'newest log line is the aura event: ' + shown[0]);
  // repeated aura drains collapse to one newest entry; older distinct events surface.
  const end = stage('end', 7);
  const endShown = LOG_LINES(end);
  assert.equal(new Set(endShown.map(norm)).size, endShown.length, 'end log lines distinct: ' + JSON.stringify(endShown));
  assert.ok(endShown[0].includes('you die here'), 'end newest is single death line');
  assert.equal(endShown.filter(l => l.includes('you die here')).length, 1, 'exactly one death line in shown log');
  // start log (2 entries) shows both, distinct.
  const startShown = LOG_LINES(stage('start', 7));
  assert.ok(startShown.length >= 2 && new Set(startShown.map(norm)).size === startShown.length, 'start log distinct');
  console.log('D3 distinct-log OK play=' + JSON.stringify(shown));
}
// 5. D4/D1/D5 source contracts in index.html + main.js + render.js.
{
  const html = readFileSync(new URL('./game/index.html', import.meta.url), 'utf8');
  // D1: clear body gap between canvas and sidebar (was 12px, glyphs touched).
  const gapM = html.match(/body\{[^}]*gap:(\d+)px/);
  assert.ok(gapM && Number(gapM[1]) >= 28, 'body gap >=28px between canvas and sidebar, got ' + (gapM && gapM[1]));
  // D4: footer readable contrast + size (was 11px #8fa3bd).
  assert.ok(html.includes('#d7e6ff') || html.includes('#cfe0ff'), 'footer uses bright text colour');
  assert.ok(/font-size:13px/.test(html), 'footer text 13px (was 11px)');
  const footM = html.match(/#footer\{([^}]*)\}/);
  assert.ok(footM && !footM[1].includes('#8fa3bd'), 'footer rule no longer tiny grey #8fa3bd: ' + (footM && footM[1]));
  // footer wrapped in a panel like the others (boxed, not stray grey text).
  assert.ok(/<div id="footer"[^>]*>(?!<\/div>)/.test(html) || html.includes('id="footer"'), 'footer element present');

  const mainJs = readFileSync(new URL('./game/src/main.js', import.meta.url), 'utf8');
  assert.ok(mainJs.includes('LOG_LINES'), 'main.js renders distinct log via LOG_LINES (not raw slice)');
  assert.ok(!/run\.log\.slice\(0,\s*3\)/.test(mainJs), 'main.js no longer slices raw log (repeats)');

  const renderJs = readFileSync(new URL('./game/src/render.js', import.meta.url), 'utf8');
  // D5: @ scale fits the cell (was 1.18x for the player glyph; rowH factor is fine).
  assert.ok(!/fs \* 1\.18\}px/.test(renderJs) && !renderJs.includes('fs * 1.18}px monospace'), 'no 1.18x @ font scale (clip risk)');
  assert.ok(renderJs.includes('PLAYER_SCALE'), 'player scale is a named contract');
  const psM = renderJs.match(/PLAYER_SCALE\s*=\s*([\d.]+)/);
  assert.ok(psM && Number(psM[1]) <= 1.02, 'PLAYER_SCALE <=1.02 so @ fits its cell, got ' + (psM && psM[1]));
  console.log('D4/D1/D5 source contracts OK gap=' + gapM[1]);
}
// 6. Play staging + HOLD2 paint order (regression from Paidgate3 must hold) + D5 @ fits cell.
{
  const r = stage('play', 7);
  assert.ok(r && !r.over, 'play staged alive');
  const p = r.player.pos;
  const goat = r.monsters.find(m => m.alive && m.region === r.player.region && m.kind === 'goat');
  const wisp = r.monsters.find(m => m.alive && m.region === r.player.region && m.kind === 'wisp');
  assert.ok(goat && wisp, 'play region has goat+wisp');
  assert.equal(computeIntent(r, goat).type, 'strike', 'goat striking');
  assert.equal(computeIntent(r, wisp).type, 'aura', 'wisp aura active');
  const man = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  const cheb = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  assert.ok(man(goat, p) >= 2, 'goat not edge-adjacent');
  assert.ok(cheb(goat, wisp) >= 2, 'goat outside wisp 3x3');
  assert.ok(cheb(wisp, p) === 1, 'wisp cheb 1');
  assert.ok(r.player.hp >= 6, 'play hp sane');
  assert.ok(!(wisp.x === p.x + 1 && wisp.y === p.y), 'wisp not in badge cell');
  const cells = auraGeometry(r, wisp);
  assert.equal(cells.length, 1, 'aura ring wisp-cell only');
  const ringStyle = auraRingStyle(r, wisp);
  assert.ok(ringStyle && ringStyle.inset > 0 && ringStyle.fontScale < 1, 'ring inset + lowercase w');
  assert.equal(viewGrid(r)[wisp.y][wisp.x], 'w', 'live wisp lowercase');
  assert.ok(sidebarText(r).includes('w wisp'), 'legend names w wisp');
  {
    const ev = [];
    const st = { fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textBaseline: '' };
    const ctx = {
      get fillStyle() { return st.fillStyle; }, set fillStyle(v) { st.fillStyle = v; },
      get strokeStyle() { return st.strokeStyle; }, set strokeStyle(v) { st.strokeStyle = v; },
      get lineWidth() { return st.lineWidth; }, set lineWidth(v) { st.lineWidth = v; },
      get font() { return st.font; }, set font(v) { st.font = v; },
      get textBaseline() { return st.textBaseline; }, set textBaseline(v) { st.textBaseline = v; },
      fillRect(x, y, w, h) { ev.push({ t: 'fill', s: st.fillStyle, x, y, w, h }); },
      strokeRect(x, y, w, h) { ev.push({ t: 'stroke', s: st.strokeStyle, x, y, w, h }); },
      fillText(txt, x, y) { ev.push({ t: 'text', s: st.fillStyle, txt, x, y, font: st.font, w: (st.font.match(/([\d.]+)px/)?.[1] ? parseFloat(st.font.match(/([\d.]+)px/)[1]) * 0.6 : 0) }); },
      measureText(txt) { const m = st.font.match(/([\d.]+)px/); return { width: m ? parseFloat(m[1]) * 0.6 : 0 }; },
    };
    draw(ctx, r, 950, 740);
    const L = layout(950, 740, r.phase, false, r.pass.regions[r.player.region].entry.y);
    const cx = gx0 => L.ox + gx0 * L.fs, cy = gy0 => L.oy + gy0 * L.rowH;
    const inCell = (e, gx0, gy0) => e.x >= cx(gx0) - 0.6 && e.y >= cy(gy0) - 0.6
      && e.x < cx(gx0 + 1) + 0.6 && e.y < cy(gy0 + 1) + 0.6;
    const textsAt = (ch, gx0, gy0) => ev.map((e, i) => [e, i]).filter(([e]) => e.t === 'text' && e.txt === ch && inCell(e, gx0, gy0));
    const strokesAt = (gx0, gy0) => ev.map((e, i) => [e, i]).filter(([e]) => e.t === 'stroke' && inCell(e, gx0, gy0));
    const fillsAt = (gx0, gy0) => ev.map((e, i) => [e, i]).filter(([e]) => e.t === 'fill' && inCell(e, gx0, gy0));
    const centred = (ch, gx0, gy0) => {
      const hit = textsAt(ch, gx0, gy0);
      assert.ok(hit.length, `glyph ${ch} painted in cell ${gx0},${gy0}`);
      const e = hit[hit.length - 1][0];
      const tw = e.w;
      assert.ok(Math.abs(e.x + tw / 2 - (cx(gx0) + L.fs / 2)) < 1.5, `${ch} centred, x=${e.x.toFixed(1)}`);
      assert.ok(e.font.includes('bold'), `${ch} glyph bold`);
      // D5: glyph box strictly inside its cell (no clip past cell edges).
      assert.ok(e.x >= cx(gx0) - 0.6 && e.x + tw <= cx(gx0 + 1) + 0.6, `${ch} fits cell width (x..x+w=${(e.x + tw).toFixed(1)} cellRight=${cx(gx0 + 1).toFixed(1)})`);
      return e;
    };
    const atEv = centred('@', p.x, p.y);
    const atSize = parseFloat(atEv.font.match(/([\d.]+)px/)[1]);
    assert.ok(atSize <= L.fs * 1.02, '@ font size <= cell face (was 1.18x clip), got ' + atSize + ' vs fs ' + L.fs);
    centred('g', goat.x, goat.y);
    centred('w', wisp.x, wisp.y);
    centred('!', p.x + 1, p.y);
    assert.equal(textsAt('!', p.x, p.y).length, 0, "'!' never in @ cell");
    assert.equal(textsAt('@', p.x + 1, p.y).length, 0, "'@' never in badge cell");
    for (const [gx0, gy0, ch] of [[p.x, p.y, '@'], [goat.x, goat.y, 'g'], [wisp.x, wisp.y, 'w'], [p.x + 1, p.y, '!']]) {
      const gi = textsAt(ch, gx0, gy0).at(-1)[1];
      for (const [, bi] of fillsAt(gx0, gy0)) assert.ok(gi > bi, `${ch} glyph after beds`);
      for (const [, si] of strokesAt(gx0, gy0)) assert.ok(gi > si, `${ch} glyph after frames`);
    }
    console.log('HOLD2 glyph order/centering + D5 @-fits OK @size=' + atSize.toFixed(1) + ' fs=' + L.fs.toFixed(1));
  }
  const rr = r.pass.regions[r.player.region];
  const bandRows = new Set([rr.entry.y - 1, rr.entry.y, rr.entry.y + 1]);
  const hz = rr.cells.filter(c => (c.glyph === '^' || c.glyph === '~') && bandRows.has(c.y));
  assert.ok(hz.length >= 3, 'hazards on band >=3, got ' + hz.length);
  const eg = effGlyph(r, r.player.region, p.x + 1, p.y);
  assert.ok(!['g', 'c', 'w'].includes(eg), 'cell east of @ free for badge');
  console.log('play spacing OK hp=' + r.player.hp + ' turn=' + r.turn + ' bandHazards=' + hz.length);
}
// 7. Return: claimed == visible, end: single death line.
{
  const r = stage('return', 7);
  assert.equal(r.phase, 2, 'return phase2');
  const g = viewGrid(r);
  const vis = g.flat().filter(c => c === 'M' || c === '%').length;
  assert.equal(visibleChanged(r), vis, 'visibleChanged matches grid');
  const m = r.log.join('\n').match(/(\d+) tiles changed here/);
  assert.ok(m, 'log claims count');
  assert.equal(Number(m[1]), vis, 'log claim == visible ' + vis);
  assert.ok(vis >= 10, 'return cluster real, got ' + vis);
  const end = stage('end', 7);
  assert.ok(end.over && !end.won, 'end dead');
  assert.equal(end.log.filter(l => l.includes('you die here')).length, 1, 'one death line');
  assert.ok(!sidebarText(end).includes('The mountain keeps the pass'), 'no duplicate DEAD banner in sidebar');
  console.log('return claim OK visible=' + vis);
}
console.log('ALL VISUAL TESTS PASS');
