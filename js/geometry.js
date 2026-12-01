// Earliest intersection of a segment with an axis-aligned rectangle.
export function segmentRect(x1, y1, x2, y2, rect) {
  let near = 0;
  let far = 1;
  for (const [start, delta, min, max] of [
    [x1, x2 - x1, rect.x, rect.x + rect.w],
    [y1, y2 - y1, rect.y, rect.y + rect.h],
  ]) {
    if (Math.abs(delta) < 1e-9) {
      if (start < min || start > max) return null;
      continue;
    }
    let a = (min - start) / delta;
    let b = (max - start) / delta;
    if (a > b) [a, b] = [b, a];
    near = Math.max(near, a);
    far = Math.min(far, b);
    if (near > far) return null;
  }
  return near;
}

export function lineOfSight(x1, y1, x2, y2, platforms) {
  return !platforms.some((p) => p.active !== false && !p.passable &&
    segmentRect(x1, y1, x2, y2, { ...p, x: p.x + (p.quakeX || 0), y: p.y + (p.quakeY || 0) }) != null);
}
