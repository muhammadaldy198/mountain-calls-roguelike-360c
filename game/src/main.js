// Boot + loop (turn-based: render on each action).
import { createRun, step } from './engine.js';
import { draw, sidebarText, LOG_LINES } from './render.js';
import { actionForKey } from './input.js';
import { stage } from './shots.js';

const canvas = document.getElementById('map');
const ctx = canvas.getContext('2d');
const sidebar = document.getElementById('sidebar');
const headEl = document.getElementById('head');
const logEl = document.getElementById('log');
const footerEl = document.getElementById('footer');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7) || 7;
let run = createRun(seed);
const shot = params.get('shot');
if (shot) run = stage(shot, seed) || run;

function render() {
  draw(ctx, run, canvas.width, canvas.height);
  const sideLines = sidebarText(run).split('\n');
  if (headEl) headEl.textContent = sideLines[0];
  sidebar.textContent = sideLines.slice(1).join('\n');
  logEl.textContent = LOG_LINES(run, 3).join('\n');
  if (footerEl) footerEl.textContent = run.over && !run.won
    ? 'Original ASCII art in code — no asset pack. RUN OVER: only r restarts.'
    : 'Original ASCII art in code — no asset pack. WASD/arrows move, . wait, f flare, x knit, r restart.';
  window.__run = run;
}
addEventListener('keydown', (e) => {
  if (e.key === 'r' || e.key === 'R') { run = createRun(seed); render(); return; }
  const a = actionForKey(e.key);
  if (a) { e.preventDefault(); step(run, a); render(); }
});
render();
if (shot) window.__shotReady = true;
