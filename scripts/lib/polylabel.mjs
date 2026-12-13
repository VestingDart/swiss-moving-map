// Pole of inaccessibility: the interior point of a polygon farthest from its
// edges — the best place for a label. Quadtree search with a priority queue
// (the "polylabel" algorithm by Vladimir Agafonkin, reimplemented here).
// Works in planar lng/lat space, which is fine for label placement.

function pointToSegmentDistSq(px, py, a, b) {
  let [x, y] = a;
  let dx = b[0] - x;
  let dy = b[1] - y;
  if (dx !== 0 || dy !== 0) {
    const t = ((px - x) * dx + (py - y) * dy) / (dx * dx + dy * dy);
    if (t > 1) {
      x = b[0];
      y = b[1];
    } else if (t > 0) {
      x += dx * t;
      y += dy * t;
    }
  }
  dx = px - x;
  dy = py - y;
  return dx * dx + dy * dy;
}

/** Signed distance from a point to the polygon outline (positive inside). */
function pointToPolygonDist(x, y, rings) {
  let inside = false;
  let minDistSq = Infinity;
  for (const ring of rings) {
    for (let i = 0, len = ring.length, j = len - 1; i < len; j = i++) {
      const a = ring[i];
      const b = ring[j];
      if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
      minDistSq = Math.min(minDistSq, pointToSegmentDistSq(x, y, a, b));
    }
  }
  return (inside ? 1 : -1) * Math.sqrt(minDistSq);
}

function cell(x, y, h, rings) {
  const d = pointToPolygonDist(x, y, rings);
  return { x, y, h, d, max: d + h * Math.SQRT2 };
}

/** Returns [lng, lat] of the pole of inaccessibility of polygon `rings`. */
export function polylabel(rings, precision = 0.25) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of rings[0]) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  const width = maxX - minX;
  const height = maxY - minY;
  const cellSize = Math.min(width, height);
  if (cellSize === 0) return [minX, minY];

  const queue = [];
  let h = cellSize / 2;
  for (let x = minX; x < maxX; x += cellSize) {
    for (let y = minY; y < maxY; y += cellSize) queue.push(cell(x + h, y + h, h, rings));
  }
  let best = cell(minX + width / 2, minY + height / 2, 0, rings);

  while (queue.length) {
    // Pop the cell with the highest potential (queues here are small).
    let idx = 0;
    for (let i = 1; i < queue.length; i++) if (queue[i].max > queue[idx].max) idx = i;
    const c = queue.splice(idx, 1)[0];
    if (c.d > best.d) best = c;
    if (c.max - best.d <= precision) continue;
    h = c.h / 2;
    queue.push(cell(c.x - h, c.y - h, h, rings));
    queue.push(cell(c.x + h, c.y - h, h, rings));
    queue.push(cell(c.x - h, c.y + h, h, rings));
    queue.push(cell(c.x + h, c.y + h, h, rings));
  }
  return [best.x, best.y];
}

/** polylabel of the largest part of a Polygon or MultiPolygon geometry. */
export function labelPoint(geometry) {
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  const area = (ring) => {
    let a = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      a += (ring[j][0] - ring[i][0]) * (ring[j][1] + ring[i][1]);
    }
    return Math.abs(a / 2);
  };
  const largest = polygons.reduce((best, p) => (area(p[0]) > area(best[0]) ? p : best));
  const precision = Math.max(0.05, Math.sqrt(area(largest[0])) / 50);
  return polylabel(largest, precision);
}
