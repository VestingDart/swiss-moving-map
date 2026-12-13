// Colour of the sky outside the aircraft, for timelines and profiles.

/** Colour of the sky outside for the sun's height above the horizon (degrees). */
const SKY_STOPS: [number, [number, number, number]][] = [
  [-18, [9, 14, 34]],
  [-10, [27, 33, 84]],
  [-4, [86, 60, 130]],
  [0, [214, 128, 92]],
  [5, [240, 186, 104]],
  [12, [110, 172, 230]],
  [40, [148, 200, 242]],
];

export function skyColor(sunDeg: number): string {
  if (sunDeg <= SKY_STOPS[0][0]) return `rgb(${SKY_STOPS[0][1].join(" ")})`;
  for (let i = 1; i < SKY_STOPS.length; i++) {
    const [d1, c1] = SKY_STOPS[i];
    if (sunDeg <= d1) {
      const [d0, c0] = SKY_STOPS[i - 1];
      const f = (sunDeg - d0) / (d1 - d0);
      const mix = c0.map((v, k) => Math.round(v + (c1[k] - v) * f));
      return `rgb(${mix.join(" ")})`;
    }
  }
  return `rgb(${SKY_STOPS.at(-1)![1].join(" ")})`;
}
