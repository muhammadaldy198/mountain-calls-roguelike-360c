// Render: every glyph class is DISJOINT — no letter means two things.
// Terrain: # wall rock · . carved floor · * gear · ? clue · K key · h cache
// ^ scree (amber) · ~ tarn water (bright cyan) · : gap · = knit bridge
// < west entry · P portal · § return pad (Region 1 phase 2) · R/C/B goal
// Phase2: M mud (orange) · % rubble (yellow).
// Paint order: beds first, intent frames/rings + '!' chip next, actor glyphs
// LAST and centred — no bed fill or frame stroke ever paints over a glyph.
// Goat strike = red frame around BOTH the player tile and the goat tile + a
// white '!' on a red chip in the FREE cell east of @; wisp aura = a cyan ring
// strictly INSIDE the wisp cell only; chough dive = amber fill + '>' chevrons.
// Layout (Paidgate4 D1): the grid sits inside a padded viewport — a clear
// dark gutter separates the outermost glyph column from the canvas border
// on every side, so no glyph column can touch/collide with the edge, and the
// body gap to the sidebar is wide (see index.html). Off-grid rows draw rock.
import { W, H } from './pass.js';
import { viewGrid, intentsInRegion, computeIntent, intentLine } from './engine.js';

export const GLYPH_COLORS = {
  '#': '#66788f', '~': '#29b6f6', 'M': '#ff9100', '.': '#ffffff',
  '^': '#ffcc33', '%': '#ffea00', ':': '#ffd54f', '=': '#69f0ae',
  '<': '#ffd75e', 'P': '#69f0ae', '§': '#ea80fc',
  '?': '#ffff8d', '*': '#ffea00', 'K': '#ffe082', 'h': '#ffab91',
  'R': '#ff9d5c', 'C': '#c792ea', 'B': '#ff7a7a',
};
const MON_COLOR = { g: '#ff5252', c: '#ffb74d', w: '#29b6f6' };
const DEAD_GREY = '#9aa3ad';
// HOLD2 (parent, exact Paidgate3-proven cluster): actor styles restored to
// the incumbent's proven values. Pixel proof: P3 @ at bold 1.18xthe face-in-cell
// (fs~19.8) leaves CREAM gaps between strokes; P4 first HOLD at 900-weight
// 1.08x+double-strike in a smaller cell (fs~18.8) inked the gaps dark and read
// as a dark square. Bold (not 900) + single strike + face-relative scale is
// the proven combination — do not "thicken" further without pixel evidence.
export const PLAYER_SCALE = 1.18;
export const PLAYER_WEIGHT = 'bold';
// H2 (parent HOLD): striking goat = light cream 'g' bold/centred on a SOLID
// red cell (was red-on-dark, read as a dark blob). Cream on #ff1744 is high
// contrast at 1:1; the red strike frame+chip elsewhere stay unchanged.
const GOAT_STRIKE_INK = '#fff8e1';
const GOAT_STRIKE_BED = '#ff1744';
// H3 (parent HOLD): tarn '~' bold, larger, near-black ink centred per cyan
// cell (was thin dark squiggle merging into the cyan bar). Scree '^' keeps
// its bold face-size pass; tarn is now visibly heavier/darker than scree.
export const TARN_SCALE = 1.25;
export const TARN_INK = '#05080d';

// Cell geometry: face width-capped by the padded width; band centred in the
// padded viewport; padX/padY reserve a visible gutter inside the canvas border.
export function layout(cw, ch, phase, over, focusY = 3) {
  const bottomH = phase === 2 ? 54 : 28;
  const padX = Math.max(10, Math.round(cw * 0.011));
  const padY = Math.max(8, Math.round(ch * 0.011));
  const availW = cw - 2 * padX;
  const availH = ch - bottomH - padY;
  const fs = availW / W;
  const rowH = fs * 1.18;
  const centred = padY + availH / 2 - (focusY + 0.5) * rowH;
  const oy = Math.max(padY, Math.min(padY + availH - 8 * rowH, centred));
  return { fs, rowH, ox: padX, oy, bottomH, padX, padY };
}

// Strict aura ring: ONLY the wisp cell, stroked strictly inside (inset).
export function auraGeometry(run, m) {
  if (!m || !run || run.over) return [];
  if (computeIntent(run, m).type !== 'aura') return [];
  return [{ x: m.x, y: m.y, edge: false, center: true }];
}
// Ring + glyph EXACT Paidgate3: cyan ring box 0.62x0.68, glyph bold 0.72x
// in DARK ink (#10141c) on the cyan-tinted bed — P3 pixel proof: the w reads
// as dark peaks inside the cyan ring. HOLD2 first takes (white ink, then
// cyan-on-cyan) both merged at 1:1 in P4's smaller cell; P3's contrast pair
// (dark glyph / cyan ring+bed) is the proven one. ponytail: 0.72 glyph size
// is P3-proven at its cell size; see evidence pixel maps.
export function auraRingStyle(run, m) {
  if (!auraGeometry(run, m).length) return null;
  return { inset: 6, lineWidth: 2, fontScale: 0.72, ringW: 0.62, ringH: 0.68, ink: '#10141c' };
}

// Distinct newest log lines for the panel (D3): repeated events that differ
// only in numbers (e.g. the same wisp-aura drain 3 turns running, warmth
// 9->7->5) collapse to their newest entry, so the panel shows the last 3
// DISTINCT events instead of the same wisp line three times. Order preserved
// (newest first); the death line is never collapsed away.
const normLog = t => t.replace(/\d+/g, '#');
export function LOG_LINES(run, n = 3) {
  const out = [], seen = new Set();
  for (const line of run.log) {
    const k = normLog(line);
    if (seen.has(k)) continue;
    seen.add(k); out.push(line);
    if (out.length >= n) break;
  }
  return out;
}

// Single colour source for every glyph (dead frame = frozen grey family).
export function charColor(ch, dead) {
  if (dead) return DEAD_GREY;
  const lower = ch.toLowerCase();
  if (MON_COLOR[lower] && (lower === ch)) return MON_COLOR[lower];
  return GLYPH_COLORS[ch] || '#dfe7f3';
}

export function draw(ctx, run, cw, ch) {
  const dead = run.over && !run.won;
  const grid = viewGrid(run);
  const { fs, rowH, ox, oy } = layout(cw, ch, run.phase, run.over, run.pass.regions[run.player.region].entry.y);
  const cellX = x => ox + x * fs, cellY = y => oy + y * rowH;
  const monAt = (x, y) => run.monsters.some(m => m.alive && m.region === run.player.region && m.x === x && m.y === y);
  const playerAt = (x, y) => run.player.pos.x === x && run.player.pos.y === y;
  const strikeTiles = new Set(), laneTiles = new Set(), auraCentres = [];
  if (!run.over) {
    for (const it of intentsInRegion(run)) {
      if (it.type === 'strike') strikeTiles.add(it.tile.x + ',' + it.tile.y);
      if (it.type === 'dive') for (const t of it.lane) laneTiles.add(t.x + ',' + t.y);
      if (it.type === 'aura') auraCentres.push(it.m);
    }
  }
  ctx.fillStyle = '#05080d'; ctx.fillRect(0, 0, cw, ch);
  ctx.font = `${fs}px monospace`; ctx.textBaseline = 'top';

  // pass 1: intent groundwork — lane fill (floor only). Aura ring records cells.
  // H2: striking goat cells get a SOLID red bed (pass 2) under the cream glyph.
  const auraCells = new Set();
  const goatStrikeCells = new Set();
  if (!run.over) {
    for (const m of run.monsters) {
      if (m.alive && m.region === run.player.region && m.kind === 'goat' && computeIntent(run, m).type === 'strike')
        goatStrikeCells.add(m.x + ',' + m.y);
    }
  }
  if (!run.over) {
    for (const k of laneTiles) {
      const [x, y] = k.split(',').map(Number);
      if (x < 0 || y < 0 || x >= W || y >= H || monAt(x, y) || playerAt(x, y)) continue;
      ctx.fillStyle = 'rgba(255,183,77,0.38)';
      ctx.fillRect(cellX(x), cellY(y), fs, rowH);
    }
    for (const m of auraCentres) {
      const style = auraRingStyle(run, m);
      if (!style) continue;
      auraCells.add(m.x + ',' + m.y);
    }
  }

  // pass 2: terrain glyphs + beds. Actor cells paint BED only; glyphs wait
  // for pass 4. Rows outside the grid draw as rock '#'.
  for (let y = -14; y < H + 14; y++) for (let x = 0; x < W; x++) {
    const px = cellX(x), py = cellY(y);
    const chG = (y < 0 || y >= H) ? '#' : grid[y][x];
    if (monAt(x, y)) {
      // H2: striking goat sits on solid red (glyph painted cream in pass 4).
      // HOLD2 wisp bed: cyan-tinted (exact P3 pixel proof — glyph dark peaks
      // read ON cyan inside the ring; dark bed hid the dark glyph entirely).
      const striking = !dead && goatStrikeCells.has(x + ',' + y);
      const ringed = !dead && auraCells.has(x + ',' + y);
      ctx.fillStyle = dead ? '#39424e' : striking ? GOAT_STRIKE_BED : ringed ? '#29b6f6' : '#0d1526'; ctx.fillRect(px, py, fs, rowH);
      continue;
    }
    if (playerAt(x, y)) {
      if (dead) { ctx.fillStyle = '#0d1526'; ctx.fillRect(px, py, fs, rowH); }
      // H1: cream bed ALWAYS under @ (even when a goat strike targets this
      // tile, the red frame drawn in pass 3 stays the warning — a red fill
      // behind @ read as the pre-HOLD blob in strict vision).
      else { ctx.fillStyle = '#fff8e1'; ctx.fillRect(px + 1, py + 1, fs - 2, rowH - 2); }
      continue;
    }
    ctx.fillStyle = charColor(chG, dead);
    const haz = !dead && (chG === '^' || chG === '~' || chG === 'M' || chG === '%');
    if (haz) ctx.fillRect(px, py, fs, rowH);
    // H3: tarn glyph bold/larger/near-black centred in its cyan cell; other
    // hazards keep bold face-size dark ink on their tinted beds.
    if (chG === '~' && !dead) {
      ctx.fillStyle = TARN_INK;
      ctx.font = `900 ${fs * TARN_SCALE}px monospace`;
      const tw = ctx.measureText('~').width;
      ctx.fillText('~', px + (fs - tw) / 2, py);
      ctx.fillText('~', px + (fs - tw) / 2 + 1, py);
      ctx.font = `${fs}px monospace`;
      continue;
    }
    if (haz) ctx.fillStyle = '#10141c';
    if (haz) ctx.font = `900 ${fs}px monospace`;
    ctx.fillText(chG, px, py);
    if (haz) ctx.font = `${fs}px monospace`;
  }

  // pass 3: intent marks over beds — lane chevrons, aura ring, strike frames,
  // '!' chip. All strokes/fills sit strictly inside their own cell.
  if (!run.over) {
    for (const k of laneTiles) {
      const [x, y] = k.split(',').map(Number);
      if (x < 0 || y < 0 || x >= W || y >= H || monAt(x, y) || playerAt(x, y)) continue;
      ctx.fillStyle = '#ffd54f'; ctx.fillText('>', cellX(x), cellY(y));
    }
    ctx.strokeStyle = '#4fc3f7';
    for (const m of auraCentres) {
      const style = auraRingStyle(run, m);
      if (!style) continue;
      ctx.lineWidth = style.lineWidth;
      const rw = fs * (style.ringW ?? 1), rh = rowH * (style.ringH ?? 1);
      ctx.strokeRect(cellX(m.x) + (fs - rw) / 2, cellY(m.y) + (rowH - rh) / 2, rw, rh);
    }
    if (strikeTiles.has(run.player.pos.x + ',' + run.player.pos.y)) {
      const px = cellX(run.player.pos.x), py = cellY(run.player.pos.y);
      ctx.strokeStyle = '#ff1744'; ctx.lineWidth = 3;
      ctx.strokeRect(px + 3, py + 3, fs - 6, rowH - 6);
      for (const it of intentsInRegion(run)) {
        if (it.type !== 'strike') continue;
        ctx.strokeRect(cellX(it.m.x) + 3, cellY(it.m.y) + 3, fs - 6, rowH - 6);
      }
      const eastFree = run.player.pos.x + 1 < W && !monAt(run.player.pos.x + 1, run.player.pos.y);
      const bx = eastFree ? px + fs + 1 : px + fs * 0.45, by = eastFree ? py + 1 : py - rowH * 0.22;
      const bw = eastFree ? fs - 2 : fs * 0.62, bh = eastFree ? rowH - 2 : rowH;
      ctx.fillStyle = '#ff1744'; ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.strokeRect(bx, by, bw, bh);
      ctx.fillStyle = '#ffffff'; ctx.font = `bold ${fs * 1.05}px monospace`;
      const tw = ctx.measureText('!').width;
      ctx.fillText('!', bx + (bw - tw) / 2, by + bh * 0.06);
      ctx.font = `${fs}px monospace`;
    }
  }

  // pass 4: actor glyphs LAST, bold + centred in-cell — nothing paints over
  // them. @ at PLAYER_SCALE (fits the cell); ringed wisp reduced lowercase.
  const centredText = (ch, gx0, gy0, dy = 0) => {
    const tw = ctx.measureText(ch).width;
    ctx.fillText(ch, cellX(gx0) + (fs - tw) / 2, cellY(gy0) + dy);
  };
  for (const m of run.monsters) {
    if (!m.alive || m.region !== run.player.region) continue;
    let chG = m.kind === 'goat' ? 'g' : m.kind === 'chough' ? 'c' : 'w';
    if (dead) chG = chG.toUpperCase();
    const striking = !dead && chG === 'g' && computeIntent(run, m).type === 'strike';
    let mc = charColor(chG.toLowerCase(), dead);
    if (!dead && chG === 'g') mc = striking ? GOAT_STRIKE_INK : '#b2ff59';
    ctx.fillStyle = dead ? '#cfd6de' : mc;
    const style = !dead && auraCells.has(m.x + ',' + m.y) ? auraRingStyle(run, m) : null;
    if (style) {
      // HOLD2 exact Paidgate3 wisp: dark bold glyph (ring ink) inside the
      // tight cyan ring on its bed; vertical offset per P3 (rowH*0.16).
      ctx.fillStyle = style.ink || mc;
      ctx.font = `bold ${fs * style.fontScale}px monospace`;
      centredText(chG, m.x, m.y, rowH * 0.16);
      ctx.font = `${fs}px monospace`;
    } else if (striking) {
      // H2 (PASS-kept): cream bold 'g' centred fully inside the solid red cell.
      ctx.font = `bold ${fs * 1.05}px monospace`;
      centredText(chG, m.x, m.y);
      ctx.font = `${fs}px monospace`;
    } else {
      ctx.font = `bold ${fs}px monospace`;
      centredText(chG, m.x, m.y);
      ctx.font = `${fs}px monospace`;
    }
  }
  {
    if (dead) {
      ctx.fillStyle = '#e8eef4'; ctx.font = `bold ${fs}px monospace`;
      centredText('x', run.player.pos.x, run.player.pos.y);
      ctx.font = `${fs}px monospace`;
    } else {
      // HOLD2 exact Paidgate3: bold @ at PLAYER_SCALE (1.18x face), single
      // strike, measureText-centred, dark ink on cream bed (pass 2), red
      // strike frame already stroked in pass 3 — glyph paints LAST over it.
      ctx.fillStyle = '#10141c'; ctx.font = `bold ${fs * PLAYER_SCALE}px monospace`;
      centredText('@', run.player.pos.x, run.player.pos.y);
      ctx.font = `${fs}px monospace`;
    }
  }

  // bottom bars inside canvas; dead frame uses the log's single death line.
  ctx.fillStyle = dead ? '#141a22' : '#1a1226'; ctx.fillRect(0, ch - 26, cw, 26);
  ctx.fillStyle = dead ? '#aeb9c6' : '#ffd75e'; ctx.font = '13px monospace';
  ctx.fillText(dead ? 'RUN OVER — the last log line names the cause. Press r for a new run.' : 'NEXT: ' + intentLine(run), 10, ch - 18);
  if (run.phase === 2 && !dead) {
    ctx.fillStyle = '#2a1a3a'; ctx.fillRect(0, ch - 50, cw, 22);
    ctx.fillStyle = '#e1bee7'; ctx.font = '12px monospace';
    ctx.fillText(`PHASE 2 — tarn drained to mud (M), scree crumbled to rubble (%). ${visibleChanged(run)} tiles changed in this region. Return west through P to the § pad in Region 1.`, 10, ch - 43);
  }
}

export function visibleChanged(run) {
  // Count of M+% in the CURRENT region grid = what the return frame shows.
  if (run.phase !== 2) return 0;
  const g = viewGrid(run);
  let n = 0;
  for (const row of g) for (const c of row) if (c === 'M' || c === '%') n++;
  return n;
}
export function sidebarText(run) {
  const dead = run.over && !run.won;
  const won = run.over && run.won;
  const p = run.player, r = run.pass.regions[p.region];
  const gear = ['Crampons', 'Lantern', 'Rope'].map(g => `${g}:${p.gear[g] ? 'YES' : 'no'}`).join(' ');
  const hp = Math.max(0, p.hp);
  const status = dead ? 'DEAD' : won ? 'PASS COMPLETE' : 'ALIVE';
  const gearLine = dead ? `GEAR (at death): ${gear} · KEY ${p.hasKey ? 'YES' : 'no'}` : `GEAR ${gear} · KEY ${p.hasKey ? 'YES' : 'no'}`;
  // D2: legend split into short labelled lines (Terrain / Monsters / Intents
  // each start their own line) instead of one run-on text wall, so each row
  // wraps at a phrase boundary and scans at a glance.
  const legend = dead ? [
    `LEGEND (dead frame, all grey):`,
    `Terrain: # = rock wall · . = carved floor · ^ scree · ~ tarn · M mud · % rubble · P portal · < entry.`,
    `Dead marks: x = dead player · G/C/W = frozen goat/chough/wisp · * gear inert grey · ? clue.`,
    `Intents: none — RUN OVER, frozen.`,
  ].join('\n') : [
    `LEGEND:`,
    `Terrain: # = rock wall · . = carved floor · @ you · * = gear · ? clue · K key · h cache · P = portal east · < entry · § pad.`,
    `Ground: ^ scree (amber) · ~ tarn (cyan) · : gap · = knit bridge · M = phase-2 mud · % = phase-2 rubble · R/C/B Region 9 goal.`,
    `Monsters: g goat (red), c chough (orange), w wisp (blue).`,
    `Intents: red frame + ! = goat strikes your tile; amber + > = chough dive; blue ring = wisp aura.`,
  ].join('\n');
  return [
    `SEED ${run.seed} · REGION ${p.region + 1}/9 ${r.name} · TURN ${run.turn}`,
    `PHASE ${run.phase} · ${run.phase === 2 ? 'mud M = drained tarn, % = rubble' : dead ? 'tarn ~, scree ^ (frozen grey)' : 'tarn ~ (cyan), scree ^ (amber)'}`,
    dead ? `QUEST (unfinished at death): ${run.pass.quest.title} (Region 9)` : `QUEST: ${run.pass.quest.title} (Region 9)`,
    p.readClue ? `CLUE: true — goal Region 9, Lantern in Region 4` : `CLUE: find ? in Region 2`,
    dead ? `HP 0/${p.maxHp} · DEAD · Warmth ${p.warmth}/${p.maxWarmth} · Flares ${p.flares} · Rope charges ${p.ropeCharges} · Knits ${p.knits}`
         : won ? `HP ${hp}/${p.maxHp} · PASS COMPLETE · Warmth ${p.warmth}/${p.maxWarmth} · Flares ${p.flares} · Rope charges ${p.ropeCharges} · Knits ${p.knits}`
         : `HP ${hp}/${p.maxHp} · Warmth ${p.warmth}/${p.maxWarmth} · Flares ${p.flares} · Rope charges ${p.ropeCharges} · Knits ${p.knits}`,
    gearLine,
    dead ? `RUN OVER — frozen. The newest (top) log line is the single death line; it names the cause.`
         : won ? `RUN OVER — pass complete; no further intents.`
         : `NEXT: ${intentLine(run)}`,
    legend,
    dead ? `Frozen controls: WASD/arrows · . · f · x · bump — all disabled after death.` : `Move WASD/arrows · wait . · flare f (dazzle) · knit x (bridge) · bump = shove`,
    dead ? `Frozen ground: ^ scree · ~ tarn · h cache (at death, grey). Gear inert.` : `^ scree needs Crampons · ~ tarn / : gap spend Rope charges · h = warmth cache`,
    `ASCII original — no asset pack used. Built in-session. Status: ${status}.`,
  ].join('\n');
}
