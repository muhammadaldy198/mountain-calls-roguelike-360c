// Pass forge: one seed -> nine connected regions, one quest, gear before its gate.
// Each region: ONE carved 3-row corridor band entry(<) -> portal(P) on the entry
// row, short branch spurs, hazard pockets ON band rows (entry+-1) as clusters.
// Phase 2 maps ~ -> M mud, ^ -> % rubble glyph-for-glyph (return counts hold).
// Glyphs (disjoint, see render legend): # wall, . floor, * gear, ? clue, K key,
// h cache, ^ scree, ~ tarn, : gap, = knit bridge, < entry, P portal, § return
// pad, R/C/B quest goal. Phase2: ~->M, ^->%.
import { mulberry32, int, pick } from './rand.js';

export const W = 48, H = 28;
export const REGION_NAMES = ['Basecamp Thaw', 'Clue Stones', 'Scree Shelf', 'Tarn Crossing',
  'Wind Gap', 'Brittle Couloir', 'Lantern Hollow', 'Rope Bridge', 'Summit Gate'];
export const GEAR = [
  { name: 'Crampons', use: 'climb scree (^)' },
  { name: 'Lantern', use: 'dazzle wisps with flare (f)' },
  { name: 'Rope', use: 'charges: cross tarn (~), knit gaps (:) with x' },
];
const QUESTS = [
  { kind: 'relic', title: 'Recover the Sun Relic', goalGlyph: 'R', goalText: 'Sun Relic', verb: 'recover' },
  { kind: 'curse', title: 'Break the Tarn Curse', goalGlyph: 'C', goalText: 'Curse Stone', verb: 'break' },
  { kind: 'beast', title: 'Drive out the Pass Beast', goalGlyph: 'B', goalText: 'Beast Den', verb: 'drive out' },
];
const MONSTER_KINDS = [
  { kind: 'goat', name: 'mountain goat', glyph: 'g', hp: 4, dmg: 2 },
  { kind: 'chough', name: 'scree chough', glyph: 'c', hp: 3, dmg: 2 },
  { kind: 'wisp', name: 'tarn wisp', glyph: 'w', hp: 3, dmg: 1 },
];

function reachable(grid, start, ok) {
  const seen = new Set([start.x + ',' + start.y]); const q = [start];
  while (q.length) {
    const p = q.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = p.x + dx, y = p.y + dy, k = x + ',' + y;
      if (x < 0 || y < 0 || x >= W || y >= H || seen.has(k) || !ok(grid[y][x])) continue;
      seen.add(k); q.push({ x, y });
    }
  }
  return seen;
}

export function buildPass(seed) {
  const rng = mulberry32(seed);
  const quest = pick(rng, QUESTS);
  const regions = [];
  for (let i = 0; i < 9; i++) {
    const cells = [];
    const cell = (x, y, glyph, extra = {}) => cells.push({ x, y, glyph, ...extra });
    const floorGlyph = '.';
    const entry = { x: 1, y: 2 + int(rng, 5) };
    const portal = { x: W - 2, y: entry.y };
    const path = new Set();
    for (let x = entry.x; x <= portal.x; x++) {
      for (const dy of [-1, 0, 1]) {
        const yy = entry.y + dy;
        if (yy >= 1 && yy < H - 1) path.add(x + ',' + yy);
      }
    }
    const bx = Math.min(W - 10, entry.x + 14);
    for (let s = 1; s <= 3; s++) path.add(bx + ',' + Math.min(H - 2, entry.y + 1 + s));
    for (const k of path) { const [px, py] = k.split(',').map(Number); cell(px, py, floorGlyph); }
    for (let n = 0; n < 3; n++) {
      const onPath = [...path].map(k => k.split(',').map(Number)).filter(([px]) => px >= 6 && px <= W - 10);
      if (!onPath.length) break;
      const [sx, sy] = pick(rng, onPath);
      const vert = rng() < 0.5, dirx = rng() < 0.5 ? 1 : -1, diry = rng() < 0.5 ? 1 : -1;
      let cx = sx, cy = sy;
      for (let s = 0; s < 3 + int(rng, 3); s++) {
        if (vert) cy = Math.max(1, Math.min(H - 2, cy + diry)); else cx = Math.max(1, Math.min(W - 2, cx + dirx));
        if (!cells.some(c => c.x === cx && c.y === cy)) cell(cx, cy, floorGlyph);
      }
    }
    // One scree shortcut cluster + one tarn cluster ON a band row (never the
    // main row, never a wall row) so hazards render as floor-level patches.
    {
      const dy = rng() < 0.5 ? 1 : -1;
      const y = entry.y + dy;
      if (y >= 1 && y <= H - 2) {
        const gx = 10 + int(rng, 20);
        for (let s = 0; s < 3; s++) {
          const x = gx + s;
          if (x < W - 2) {
            const old = cells.find(c => c.x === x && c.y === y);
            if (old) old.glyph = '^'; else cell(x, y, '^');
          }
        }
      }
    }
    {
      const dy = rng() < 0.5 ? 1 : -1;
      const y = entry.y + dy;
      if (y >= 1 && y <= H - 2) {
        const gx = 18 + int(rng, 16);
        for (let s = 0; s < 3; s++) {
          const x = gx + s;
          if (x < W - 1) {
            const old = cells.find(c => c.x === x && c.y === y);
            if (old) old.glyph = '~'; else cell(x, y, '~');
          }
        }
      }
    }
    if (i >= 5) for (let n = 0; n < 5; n++) {
      const gx = 3 + int(rng, W - 6), gy = int(rng, H);
      if (path.has(gx + ',' + gy) || cells.some(c => c.x === gx && c.y === gy)) continue;
      if (!cells.some(c => c.x === gx + 1 && c.y === gy)) continue;
      cell(gx, gy, ':', { gap: true });
    }
    if (i === 5 && !cells.some(c => c.gap)) {
      for (const k of path) {
        const [px, py] = k.split(',').map(Number);
        if (px < 6 || px > W - 6) continue;
        const gy = Math.max(1, Math.min(H - 2, py + 1));
        if (cells.some(c => c.x === px && c.y === gy)) continue;
        cell(px, gy, ':', { gap: true });
        if (!cells.some(c => c.x === px + 1 && c.y === gy)) cell(px + 1, gy, floorGlyph);
        break;
      }
    }
    // Guaranteed band-row pockets (clusters, so phase-2 counts are legible).
    const pocket = (g, dy, x0, n = 3) => {
      for (let s = 0; s < n; s++) {
        const x = x0 + s, y = entry.y + dy;
        if (x < 1 || x >= W - 1 || y < 1 || y > H - 2) continue;
        const old = cells.find(c => c.x === x && c.y === y);
        if (old) { if (old.glyph === floorGlyph) old.glyph = g; continue; }
        cell(x, y, g);
      }
    };
    if (i === 2) { pocket('^', 1, 12, 4); pocket('^', 1, 30, 3); }
    if (i === 2) pocket('~', -1, 20, 3);
    if (i === 2 && !cells.some(c => c.glyph === '~')) pocket('~', 1, 20, 3);
    if (i === 3) pocket('~', -1, 14, 4);
    if (i === 8) { pocket('~', -1, 10, 3); pocket('~', -1, 24, 2); pocket('^', 1, 18, 3); pocket('^', 1, 34, 2); }
    const r = { index: i, name: REGION_NAMES[i], floorGlyph, entry, portal, cells, path, monsters: [] };
    if (i > 0 && i < 8) {
      const rowCells = (dy) => [...path].map(k => k.split(',').map(Number))
        .filter(([px, py]) => py === entry.y + dy && px >= 9 && px <= W - 11);
      if (i === 1 || i === 2) {
        const [gx, gy] = pick(rng, rowCells(0));
        r.monsters.push({ ...MONSTER_KINDS[0], x: gx, y: gy, homeX: gx, homeY: gy, region: i });
        const wdy = rng() < 0.5 ? -1 : 1;
        const wopts = rowCells(wdy).filter(([px]) => Math.abs(px - gx) >= 3 && Math.abs(px - gx) <= 6);
        if (wopts.length) {
          const [wx, wy] = pick(rng, wopts);
          r.monsters.push({ ...MONSTER_KINDS[2], x: wx, y: wy, homeX: wx, homeY: wy, region: i });
        }
      } else {
        const kind = pick(rng, MONSTER_KINDS);
        const opts = rowCells(int(rng, 3) - 1);
        const [mx, my] = pick(rng, opts.length ? opts : rowCells(0));
        r.monsters.push({ ...kind, x: mx, y: my, homeX: mx, homeY: my, region: i });
      }
    }
    regions.push(r);
  }
  // Gear before its gate: Crampons R2, Lantern R4, Rope R6 (glyph '*').
  const gearSpots = [[1, 0], [3, 1], [5, 2]];
  GEAR.forEach((g, gi) => {
    const r = regions[gearSpots[gi][1]];
    const besidePath = (c) => [...r.path].some(k => { const [px, py] = k.split(',').map(Number); return Math.abs(px - c.x) + Math.abs(py - c.y) === 1; });
    const free = r.cells.filter(c => c.glyph === r.floorGlyph && c.y !== r.portal.y && besidePath(c));
    const c = pick(rng, free.length ? free : r.cells.filter(c => c.glyph === r.floorGlyph));
    c.glyph = '*'; c.item = g.name; c.use = g.use;
  });
  const clueRegion = regions[1];
  const cr = clueRegion.cells.find(c => c.glyph === clueRegion.floorGlyph && c.x > 4);
  cr.glyph = '?';
  cr.text = `Clue (true): the ${quest.goalText} waits in Region 9, ${quest.verb} it there — take the Lantern in Region 4 before the Hollow.`;
  for (const ri of [2, 4, 6]) {
    const r = regions[ri];
    const c = r.cells.find(cc => cc.glyph === r.floorGlyph && cc.x > 10);
    if (c) { c.glyph = 'h'; c.cache = true; }
  }
  const last = regions[8];
  const keyCell = last.cells.filter(c => c.glyph === last.floorGlyph).sort((a, b) => a.x - b.x)[2];
  keyCell.glyph = 'K'; keyCell.item = 'Iron Key';
  const goalCell = last.cells.filter(c => c.glyph === last.floorGlyph).sort((a, b) => b.x - a.x)[0];
  goalCell.glyph = quest.goalGlyph; goalCell.goal = true; goalCell.item = quest.goalText;
  for (const r of regions) {
    const grid = Array.from({ length: H }, () => Array(W).fill('#'));
    for (const c of r.cells) grid[c.y][c.x] = c.glyph;
    const seen = reachable(grid, r.entry, ch => ch === r.floorGlyph || ch === '*' || ch === '?' || ch === 'K' || ch === 'h' || ch === 'R' || ch === 'C' || ch === 'B');
    if (!seen.has(r.portal.x + ',' + r.portal.y)) throw new Error('unreachable portal region ' + r.index);
  }
  return { seed, quest, regions, knit: new Set(), monsters: regions.flatMap(r => r.monsters) };
}
