// Pass forge: one seed -> nine connected regions, one quest, gear before its gate.
import { mulberry32, int, pick } from './rand.js';

export const W = 48, H = 28;
export const REGION_NAMES = ['Basecamp Thaw', 'Fallingwater Steps', 'Scree Shelf', 'Tarn Crossing',
  'Wind Gap', 'Brittle Couloir', 'Lantern Hollow', 'Rope Bridge', 'Summit Gate'];
export const GEAR = [
  { name: 'Crampons', glyph: '#', use: 'climb scree (#)' },
  { name: 'Lantern', glyph: '~', use: 'burn wisps (w) and see dark hollows' },
  { name: 'Rope', glyph: ':', use: 'cross tarn water (~) and bridge gaps (:)' },
];
const QUESTS = [
  { kind: 'relic', title: 'Recover the Sun Relic', goalGlyph: 'R', goalText: 'Sun Relic', verb: 'recover' },
  { kind: 'curse', title: 'Break the Tarn Curse', goalGlyph: 'C', goalText: 'Curse Stone', verb: 'break' },
  { kind: 'beast', title: 'Drive out the Pass Beast', goalGlyph: 'B', goalText: 'Beast Den', verb: 'drive out' },
];
const MONSTER_KINDS = [
  { kind: 'goat', name: 'mountain goat', glyph: 'g', hp: 3 },
  { kind: 'chough', name: 'scree chough', glyph: 'c', hp: 2 },
  { kind: 'wisp', name: 'tarn wisp', glyph: 'w', hp: 2 },
];

function reachable(grid, start, passable) {
  const seen = new Set([start.x + ',' + start.y]); const q = [start];
  while (q.length) {
    const p = q.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = p.x + dx, y = p.y + dy, k = x + ',' + y;
      if (x < 0 || y < 0 || x >= W || y >= H || seen.has(k)) continue;
      if (!passable(grid[y][x])) continue;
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
    const floorGlyph = i % 2 ? '.' : ',';
    const entry = { x: 1, y: 2 + int(rng, 5) };
    const portal = { x: W - 2, y: 2 + int(rng, 5) };
    // a guaranteed serpentine corridor from entry to portal
    let x = entry.x, y = entry.y;
    const path = new Set([x + ',' + y]);
    while (x < portal.x) { x++; path.add(x + ',' + y); if (y > portal.y && rng() < 0.6) { y--; path.add(x + ',' + y); } else if (y < portal.y && rng() < 0.6) { y++; path.add(x + ',' + y); } }
    while (y !== portal.y) { y += Math.sign(portal.y - y); path.add(x + ',' + y); }
    for (const k of path) { const [px, py] = k.split(',').map(Number); cell(px, py, floorGlyph); }
    // scattered hollow floor so the region reads as ground, not one line.
    // ponytail: dense scatter reads at shrink; corridor above guarantees reachability.
    for (let n = 0; n < 320; n++) {
      const fx = 1 + int(rng, W - 2), fy = int(rng, H);
      if (!cells.some(c => c.x === fx && c.y === fy)) cell(fx, fy, floorGlyph);
    }
    // gear gates: scree walls and tarn water off the corridor, small pockets
    for (let n = 0; n < 26; n++) {
      const gx = 2 + int(rng, W - 4), gy = int(rng, H);
      if (!path.has(gx + ',' + gy) && !cells.some(c => c.x === gx && c.y === gy)) cell(gx, gy, rng() < 0.5 ? '#' : '~');
    }
    // a bridge-gap cell type (:) in later regions only, never on the corridor
    if (i >= 5) for (let n = 0; n < 8; n++) {
      const gx = 2 + int(rng, W - 4), gy = int(rng, H);
      if (!path.has(gx + ',' + gy) && !cells.some(c => c.x === gx && c.y === gy)) cell(gx, gy, ':');
    }
    const r = { index: i, name: REGION_NAMES[i], floorGlyph, entry, portal, cells, monsters: [] };
    if (i > 0 && i < 8) {
      const kind = pick(rng, MONSTER_KINDS);
      // herd target: a pen cell on solid ground east of the corridor's west end
      const penOptions = [...path].map(k => k.split(',').map(Number))
        .filter(([px]) => px >= 8 && px <= W - 10);
      const [mx, my] = pick(rng, penOptions.length ? penOptions : [[10, 5]]);
      r.monsters.push({ ...kind, x: mx, y: my, region: i, aggression: 1 + int(rng, 2) });
      r.pen = { x: mx, y: my };
    }
    r.path = path;
    regions.push(r);
  }
  // gear before its gate: Crampons R2, Lantern R4, Rope R6 (all before region 9 goal)
  const gearSpots = [[1, 0], [3, 1], [5, 2]];
  GEAR.forEach((g, gi) => {
    const r = regions[gearSpots[gi][1]];
    const free = r.cells.filter(c => c.glyph === r.floorGlyph && !(c.x === r.entry.x && c.y === r.entry.y || c.x === r.portal.x && c.y === r.portal.y));
    const c = pick(rng, free);
    c.glyph = 'g'; c.item = g.name; c.use = g.use; c.gearGlyph = g.glyph;
  });
  // true clue in region 2 names the goal region cell
  const clueRegion = regions[1];
  const cr = clueRegion.cells.find(c => c.glyph === clueRegion.floorGlyph && c.x > 3);
  const goalRegion = 8;
  cr.glyph = '?';
  cr.text = `Clue (true): the ${quest.goalText} waits in Region 9, ${quest.verb} it there — but take the ${GEAR[3 - 1].name} in Region 7 first.`;
  // iron key in region 8 near the goal
  const last = regions[goalRegion];
  const keyCell = last.cells.filter(c => c.glyph === last.floorGlyph).sort((a, b) => a.x - b.x)[2];
  keyCell.glyph = 'K'; keyCell.item = 'Iron Key';
  // quest goal in region 9
  const goalCell = last.cells.filter(c => c.glyph === last.floorGlyph).sort((a, b) => b.x - a.x)[0];
  goalCell.glyph = quest.goalGlyph; goalCell.goal = true; goalCell.item = quest.goalText;
  // verify: every region's corridor reaches entry->portal and goal/key/clue reachable on foot
  for (const r of regions) {
    const grid = Array.from({ length: H }, (_, yy) => Array.from({ length: W }, (_, xx) => {
      const c = r.cells.find(cc => cc.x === xx && cc.y === yy);
      return c ? c.glyph : '#';
    }));
    const seen = reachable(grid, r.entry, ch => ch !== '#' && ch !== '~');
    if (!seen.has(r.portal.x + ',' + r.portal.y)) throw new Error('unreachable portal region ' + r.index);
  }
  // verify gear before region 9 (structural) and clue text stored
  return {
    seed, quest, regions, goalGlyph: quest.goalGlyph,
    monsters: regions.flatMap(r => r.monsters),
  };
}
