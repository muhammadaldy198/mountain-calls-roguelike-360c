export function actionForKey(k) {
  const map = {
    w: 'north', ArrowUp: 'north', s: 'south', ArrowDown: 'south',
    a: 'west', ArrowLeft: 'west', d: 'east', ArrowRight: 'east',
  };
  if (map[k]) return { type: 'key', key: map[k] };
  if (k === '.' || k === 'f' || k === 'g') return { type: 'key', key: k };
  return null;
}
