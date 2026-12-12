// Render: canvas ASCII map (full region, no FOV wall) + sidebar + threat tiles.
import { W, H } from './pass.js';
import { threatTiles, regionView } from './engine.js';

export const GLYPH_COLORS = {
  '#': '#8a93a6', '~': '#3fa7d6', ':': '#e8b44a', '=': '#c98a4b', '>': '#7CFC98', '<': '#ffd75e',
  '§': '#b388ff', '?': '#ffe27a', 'g': '#9be15d', 'K': '#ffdf6b', 'R': '#ff9d5c', 'C': '#c792ea', 'B': '#ff7a7a',
  'o': '#b0bec5', 'O': '#90a4ae', '.': '#5b6b82', ',': '#66788f', 'w': '#9ad1ff', 'c': '#ffb74d', 'goat': '#ef9a9a',
};
const MON_GLYPH_COLOR = { g: '#ef9a9a', c: '#ffb74d', w: '#9ad1ff' };

export function draw(ctx, run, cw, ch) {
  const { grid } = regionView(run);
  const threat = threatTiles(run);
  const fs = Math.max(10, Math.min(cw / W, ch / H) * 0.92);
  const ox = (cw - W * fs) / 2, oy = Math.max(8, (ch - H * fs * 1.18) / 2);
  ctx.fillStyle = '#10141c'; ctx.fillRect(0, 0, cw, ch);
  ctx.font = `${fs}px monospace`; ctx.textBaseline = 'top';
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let chG = grid[y][x];
    const isPlayer = run.player.pos.x === x && run.player.pos.y === y;
    const endangered = threat.has(x + ',' + y);
    if (endangered) { ctx.fillStyle = 'rgba(255,60,60,0.22)'; ctx.fillRect(ox + x * fs, oy + y * fs, fs, fs * 1.18); }
    if (isPlayer) {
      ctx.fillStyle = '#f5f0dc';
      ctx.fillRect(ox + x * fs - 1, oy + y * fs - 1, fs + 2, fs * 1.18 + 2);
      ctx.fillStyle = '#10141c';
      ctx.fillText('@', ox + x * fs, oy + y * fs);
    } else if (MON_GLYPH_COLOR[chG] && !(chG === 'g' && grid[y][x] === 'g' && false)) {
      // monster glyphs g/c/w colored; gear g is same glyph — monsters drawn only from monster list already, gear 'g' cells colored below take precedence when no monster there
      const monHere = run.monsters.some(m => m.alive && m.region === run.player.region && m.x === x && m.y === y);
      ctx.fillStyle = monHere ? (MON_GLYPH_COLOR[chG] || '#fff') : (GLYPH_COLORS[chG] || '#dfe7f3');
      if (monHere) { ctx.fillStyle = '#3a1408'; ctx.fillRect(ox + x * fs - 1, oy + y * fs - 1, fs + 2, fs * 1.18 + 2); ctx.fillStyle = MON_GLYPH_COLOR[chG] || '#fff'; }
      ctx.fillText(chG, ox + x * fs, oy + y * fs);
    } else {
      ctx.fillStyle = GLYPH_COLORS[chG] || '#dfe7f3';
      if (chG !== ' ' && chG !== '#') ctx.fillText(chG, ox + x * fs, oy + y * fs);
      else if (chG === '#') ctx.fillText('#', ox + x * fs, oy + y * fs);
    }
  }
  // phase-2 banner strip when transformed
  if (run.phase === 2) {
    ctx.fillStyle = '#2a1a3a'; ctx.fillRect(0, ch - 26, cw, 26);
    ctx.fillStyle = '#d9b8ff'; ctx.font = '13px monospace';
    ctx.fillText(`PHASE 2 — tarn drained to mud, scree slid to scars (=). ${run.changedTiles} tiles changed. Return west to the § pad in Region 1.`, 10, ch - 20);
  }
}

export function sidebarText(run) {
  const p = run.player, r = run.pass.regions[p.region];
  const gear = ['Crampons', 'Lantern', 'Rope'].map(g => `${g}:${p.gear[g] ? 'YES' : 'no'}`).join(' ');
  const threatsAhead = threatTiles(run).size;
  const rn = run.pass.regions[p.region].name;
  return [
    `SEED ${run.seed} · REGION ${p.region + 1}/9 ${rn}`,
    `PHASE ${run.phase} · TURN ${run.turn}`,
    `QUEST: ${run.pass.quest.title} (Region 9)`,
    p.readClue ? `CLUE: true — goal Region 9` : `CLUE: find ? in Region 2`,
    `HP ${p.hp}/${p.maxHp} · Warmth ${p.warmth} · Flares ${p.flares}`,
    `GEAR ${gear}`,
    `KEY ${p.hasKey ? 'YES' : 'no'} · Ropes used ${p.ropesUsed}`,
    `Threat tiles next turn: ${threatsAhead} (red = step there and you get hit)`,
    `Move WASD/arrows · wait . · flare f (Lantern) · bump = shove`,
    `Push o boulders into ~ water. Phase2 return pad § Region 1.`,
    `ASCII original — no asset pack used. Built in-session.`,
  ].join('\n');
}
