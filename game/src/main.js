import { createRun, step } from './engine.js';
import { draw, sidebarText } from './render.js';
import { actionForKey } from './input.js';
import { stage } from './shots.js';

const canvas = document.getElementById('map');
const ctx = canvas.getContext('2d');
const sidebar = document.getElementById('sidebar');
const logEl = document.getElementById('log');
const bannerEl = document.getElementById('banner');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7) || 7;
let run = createRun(seed);
const shot = params.get('shot');
if (shot) run = stage(shot, seed) || run;

function render() {
  draw(ctx, run, canvas.width, canvas.height);
  sidebar.textContent = sidebarText(run);
  logEl.textContent = run.log.join('\n');
  bannerEl.textContent = run.banner || '';
  bannerEl.style.display = run.banner ? 'block' : 'none';
  window.__run = run;
}
addEventListener('keydown', (e) => {
  if (e.key === 'r' || e.key === 'R') { run = createRun(seed); render(); return; }
  const a = actionForKey(e.key);
  if (a) { e.preventDefault(); step(run, a); render(); }
});
addEventListener('click', () => { /* mouse look only; keyboard plays (brief: keyboard turns) */ });
render();
