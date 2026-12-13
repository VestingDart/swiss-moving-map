// Douglas–Peucker line simplification for GeoJSON geometries, in planar
// lng/lat degrees. Good enough for lookup polygons, where a few kilometres of
// generalisation do not matter.

function sqSegDist(p, a, b) {
  let [x, y] = a;
  let dx = b[0] - x;
  let dy = b[1] - y;
  if (dx !== 0 || dy !== 0) {
    const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy);
    if (t > 1) {
      x = b[0];
      y = b[1];
    } else if (t > 0) {
      x += dx * t;
      y += dy * t;
    }
  }
  dx = p[0] - x;
  dy = p[1] - y;
  return dx * dx + dy * dy;
}

function simplifyLine(points, sqTolerance) {
  if (points.length <= 2) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop();
    let maxSq = 0;
    let index = -1;
    for (let i = first + 1; i < last; i++) {
      const d = sqSegDist(points[i], points[first], points[last]);
      if (d > maxSq) {
        maxSq = d;
        index = i;
      }
    }
    if (maxSq > sqTolerance) {
      keep[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** Shoelace area of a ring in square degrees (absolute). */
function ringArea(ring) {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    sum += (ring[j][0] - ring[i][0]) * (ring[j][1] + ring[i][1]);
  }
  return Math.abs(sum / 2);
}

/**
 * Simplifies polygons (and multipolygons) with the given tolerance in
 * degrees. Rings that collapse, or whose area falls below `minArea` square
 * degrees, are dropped; a polygon whose outer ring is dropped disappears.
 * Returns null if nothing is left.
 */
export function simplifyPolygonGeometry(geometry, tolerance, minArea = 0) {
  const sq = tolerance * tolerance;
  const simplifyPolygon = (rings) => {
    const out = [];
    for (const [i, ring] of rings.entries()) {
      const simplified = simplifyLine(ring, sq);
      const valid = simplified.length >= 4 && ringArea(simplified) >= minArea;
      if (!valid) {
        if (i === 0) return null;
        continue;
      }
      out.push(simplified);
    }
    return out;
  };
  if (geometry.type === "Polygon") {
    const p = simplifyPolygon(geometry.coordinates);
    return p ? { type: "Polygon", coordinates: p } : null;
  }
  if (geometry.type === "MultiPolygon") {
    const polys = geometry.coordinates.map(simplifyPolygon).filter(Boolean);
    if (!polys.length) return null;
    return polys.length === 1
      ? { type: "Polygon", coordinates: polys[0] }
      : { type: "MultiPolygon", coordinates: polys };
  }
  return geometry;
}
