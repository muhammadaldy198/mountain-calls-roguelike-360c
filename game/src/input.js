// Keyboard mapping: event key -> engine action (single source so main/tests agree).
const MAP = {
  w: 'north', ArrowUp: 'north', s: 'south', ArrowDown: 'south',
  a: 'west', ArrowLeft: 'west', d: 'east', ArrowRight: 'east',
  '.': '.', ' ': '.', f: 'f', x: 'x',
};
export function actionForKey(key) {
  const k = MAP[key];
  return k ? { type: 'key', key: k } : null;
}
