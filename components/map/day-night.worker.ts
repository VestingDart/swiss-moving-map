/// <reference lib="webworker" />
// Day/night tile renderer.
//
// Reprojects NASA's equirectangular Blue Marble (day) and Black Marble (night
// lights) images into Web-Mercator map tiles and blends them per pixel by the
// sun's elevation: full daylight, a warm golden band at the terminator, a
// smooth twilight, and city lights on the night side. A relief layer from a
// height map adds subtle hill shading to the day side.
//
// Runs in a worker so tile rendering never blocks the animation.

import type { DayNightRequest, DayNightResponse } from "./day-night-protocol";

interface Raster {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

let day: Raster | null = null;
let night: Raster | null = null;
/** Hill-shade factor per height-map pixel, 128 = neutral. */
let relief: Raster | null = null;

async function loadRaster(url: string): Promise<Raster> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  const bitmap = await createImageBitmap(await response.blob());
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("2D canvas unavailable in worker");
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return { width: canvas.width, height: canvas.height, data };
}

/**
 * Lambertian hill shading from a height map, lit from the north-west as
 * cartographers do. Stored in the red channel of a raster of the same size.
 */
function buildRelief(height: Raster): Raster {
  const { width: w, height: h, data: src } = height;
  const out = new Uint8ClampedArray(w * h * 4);
  const elev = (x: number, y: number) => src[(Math.min(h - 1, Math.max(0, y)) * w + ((x + w) % w)) * 4];
  // Light from azimuth 315°, 45° above the horizon.
  const lx = -Math.SQRT1_2 * Math.SQRT1_2;
  const ly = Math.SQRT1_2 * Math.SQRT1_2;
  const lz = Math.SQRT1_2;
  const flat = lz;
  const exaggeration = 1.8;
  for (let y = 0; y < h; y++) {
    const lat = 90 - ((y + 0.5) / h) * 180;
    const xScale = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
    for (let x = 0; x < w; x++) {
      const dzdx = ((elev(x + 1, y) - elev(x - 1, y)) / (2 * xScale)) * exaggeration * 0.02;
      const dzdy = ((elev(x, y - 1) - elev(x, y + 1)) / 2) * exaggeration * 0.02;
      const len = Math.hypot(dzdx, dzdy, 1);
      const shade = (-dzdx * lx - dzdy * ly + lz) / len;
      const i = (y * w + x) * 4;
      out[i] = Math.max(0, Math.min(255, 128 + (shade - flat) * 300));
    }
  }
  return { width: w, height: h, data: out };
}

/**
 * City-light intensity from the night image's red channel. In the Black
 * Marble picture the dim terrain is blue-cyan (red ≈ 0–20) while lit cities
 * are grey-white (red ≈ 80–120), so red separates the two cleanly.
 */
const LIGHTS_CURVE = new Float32Array(256).map((_, v) => {
  const t = Math.min(1, Math.max(0, (v - 16) / 100));
  return t * t * (3 - 2 * t);
});
/** Warm sodium-lamp colour of the city lights. */
const LIGHT_RGB = [255, 200, 128];

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

let canvas: OffscreenCanvas | null = null;
let ctx: OffscreenCanvasRenderingContext2D | null = null;
let pixels: ImageData | null = null;

// Scratch buffers per tile size.
let colU = new Float32Array(0);
let colCos = new Float32Array(0);
let colLng = new Float32Array(0);

/** Per-column bilinear sampling positions in one source raster: left/right pixel and weight. */
interface Columns {
  i0: Int32Array;
  i1: Int32Array;
  f: Float32Array;
}
const emptyColumns = (): Columns => ({ i0: new Int32Array(0), i1: new Int32Array(0), f: new Float32Array(0) });
let nightCols = emptyColumns();
let reliefCols = emptyColumns();

function fillColumns(cols: Columns, size: number, width: number): Columns {
  const out = cols.f.length === size ? cols : { i0: new Int32Array(size), i1: new Int32Array(size), f: new Float32Array(size) };
  for (let px = 0; px < size; px++) {
    const u = ((colLng[px] + 180) / 360) * width - 0.5;
    const u0 = Math.floor(u);
    out.f[px] = u - u0;
    out.i0[px] = ((u0 % width) + width) % width;
    out.i1[px] = (out.i0[px] + 1) % width;
  }
  return out;
}

/** Bilinear sampling rows for latitude `lat` in a raster of height `height`. */
function rowsFor(lat: number, height: number): [number, number, number] {
  const v = ((90 - lat) / 180) * height - 0.5;
  const v0 = Math.max(0, Math.min(height - 1, Math.floor(v)));
  const v1 = Math.min(height - 1, v0 + 1);
  return [v0, v1, Math.max(0, Math.min(1, v - v0))];
}

const DEG = Math.PI / 180;

function renderTile(z: number, x: number, y: number, sunLng: number, sunLat: number, size: number): ImageBitmap {
  if (!day || !night) throw new Error("imagery not loaded");
  if (!canvas || canvas.width !== size) {
    canvas = new OffscreenCanvas(size, size);
    ctx = canvas.getContext("2d");
    pixels = new ImageData(size, size);
    colU = new Float32Array(size);
    colCos = new Float32Array(size);
    colLng = new Float32Array(size);
  }
  if (!ctx || !pixels) throw new Error("2D canvas unavailable in worker");

  const n = 2 ** z;
  const out = pixels.data;
  const sinDec = Math.sin(sunLat * DEG);
  const cosDec = Math.cos(sunLat * DEG);
  const dW = day.width;
  const dH = day.height;
  const nW = night.width;
  const nH = night.height;

  // Longitude depends on the column only.
  for (let px = 0; px < size; px++) {
    const lng = ((x + (px + 0.5) / size) / n) * 360 - 180;
    colU[px] = ((lng + 180) / 360) * dW - 0.5;
    const hourAngle = (lng - sunLng) * DEG;
    colCos[px] = Math.cos(hourAngle);
    colLng[px] = lng;
  }
  nightCols = fillColumns(nightCols, size, nW);
  if (relief) reliefCols = fillColumns(reliefCols, size, relief.width);

  for (let py = 0; py < size; py++) {
    const mercY = Math.PI * (1 - (2 * (y + (py + 0.5) / size)) / n);
    const lat = Math.atan(Math.sinh(mercY)) / DEG;
    const sinLat = Math.sin(lat * DEG);
    const cosLat = Math.cos(lat * DEG);
    const vDay = ((90 - lat) / 180) * dH - 0.5;
    const v0 = Math.max(0, Math.min(dH - 1, Math.floor(vDay)));
    const v1 = Math.min(dH - 1, v0 + 1);
    const fv = Math.max(0, Math.min(1, vDay - v0));
    const [n0, n1, nf] = rowsFor(lat, nH);
    const nRow0 = n0 * nW;
    const nRow1 = n1 * nW;
    const [r0, r1, rf] = relief ? rowsFor(lat, relief.height) : [0, 0, 0];
    const rRow0 = relief ? r0 * relief.width : 0;
    const rRow1 = relief ? r1 * relief.width : 0;

    for (let px = 0; px < size; px++) {
      // ── Day: bilinear sample of the Blue Marble ──
      const u = colU[px];
      let u0 = Math.floor(u);
      const fu = u - u0;
      u0 = ((u0 % dW) + dW) % dW;
      const u1 = (u0 + 1) % dW;
      const i00 = (v0 * dW + u0) * 4;
      const i01 = (v0 * dW + u1) * 4;
      const i10 = (v1 * dW + u0) * 4;
      const i11 = (v1 * dW + u1) * 4;
      const w00 = (1 - fu) * (1 - fv);
      const w01 = fu * (1 - fv);
      const w10 = (1 - fu) * fv;
      const w11 = fu * fv;
      const d = day.data;
      let r = d[i00] * w00 + d[i01] * w01 + d[i10] * w10 + d[i11] * w11;
      let g = d[i00 + 1] * w00 + d[i01 + 1] * w01 + d[i10 + 1] * w10 + d[i11 + 1] * w11;
      let b = d[i00 + 2] * w00 + d[i01 + 2] * w01 + d[i10 + 2] * w10 + d[i11 + 2] * w11;

      // ── Relief shading (land only, height map is 0 at sea level) ──
      if (relief) {
        const rd = relief.data;
        const ra = reliefCols.i0[px];
        const rb = reliefCols.i1[px];
        const rw = reliefCols.f[px];
        const top = rd[(rRow0 + ra) * 4] * (1 - rw) + rd[(rRow0 + rb) * 4] * rw;
        const bottom = rd[(rRow1 + ra) * 4] * (1 - rw) + rd[(rRow1 + rb) * 4] * rw;
        const shade = (top * (1 - rf) + bottom * rf) / 128;
        r *= shade;
        g *= shade;
        b *= shade;
      }

      // ── Sun ──
      const sinEl = sinLat * sinDec + cosLat * cosDec * colCos[px];
      const dayW = smoothstep(-0.105, 0.12, sinEl); // −6° … +7°
      const lightsW = 1 - smoothstep(-0.2, -0.015, sinEl); // lights on below ≈ −1°, full at −12°
      const golden = Math.exp(-(((sinEl - 0.025) / 0.07) ** 2)) * 0.55;

      const dim = 0.05 + 0.95 * dayW;
      r *= dim * (1 + golden * 0.18);
      g *= dim * (1 - golden * 0.1);
      b *= dim * (1 - golden * 0.32);

      // ── Night lights: bilinear sample of the Black Marble, boosted ──
      if (lightsW > 0.001) {
        const nd = night.data;
        const a = nightCols.i0[px];
        const c = nightCols.i1[px];
        const w = nightCols.f[px];
        const j00 = (nRow0 + a) * 4;
        const j01 = (nRow0 + c) * 4;
        const j10 = (nRow1 + a) * 4;
        const j11 = (nRow1 + c) * 4;
        const k00 = (1 - w) * (1 - nf);
        const k01 = w * (1 - nf);
        const k10 = (1 - w) * nf;
        const k11 = w * nf;
        const nr = nd[j00] * k00 + nd[j01] * k01 + nd[j10] * k10 + nd[j11] * k11;
        const ng = nd[j00 + 1] * k00 + nd[j01 + 1] * k01 + nd[j10 + 1] * k10 + nd[j11 + 1] * k11;
        const nb = nd[j00 + 2] * k00 + nd[j01 + 2] * k01 + nd[j10 + 2] * k10 + nd[j11 + 2] * k11;
        const glow = LIGHTS_CURVE[Math.round(nr)] * 1.15;
        // Faint moonlit terrain from the image itself, a navy ambient, and the lights.
        r += (nr * 0.18 + 3 + LIGHT_RGB[0] * glow) * lightsW;
        g += (ng * 0.3 + 7 + LIGHT_RGB[1] * glow) * lightsW;
        b += (nb * 0.42 + 18 + LIGHT_RGB[2] * glow) * lightsW;
      }

      const o = (py * size + px) * 4;
      out[o] = r;
      out[o + 1] = g;
      out[o + 2] = b;
      out[o + 3] = 255;
    }
  }

  ctx.putImageData(pixels, 0, 0);
  return canvas.transferToImageBitmap();
}

let ready: Promise<void> | null = null;

const post = (message: DayNightResponse, transfer: Transferable[] = []) =>
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(message, transfer);

self.onmessage = async (event: MessageEvent<DayNightRequest>) => {
  const msg = event.data;
  if (msg.type === "init") {
    ready ??= (async () => {
      const [d, nl, h] = await Promise.all([
        loadRaster(msg.dayUrl),
        loadRaster(msg.nightUrl),
        msg.reliefUrl ? loadRaster(msg.reliefUrl).catch(() => null) : Promise.resolve(null),
      ]);
      day = d;
      night = nl;
      relief = h ? buildRelief(h) : null;
    })();
    try {
      await ready;
      post({ type: "ready" });
    } catch (error) {
      post({ type: "error", message: error instanceof Error ? error.message : String(error) });
    }
    return;
  }
  if (msg.type === "tile") {
    try {
      if (!ready) throw new Error("worker not initialised");
      await ready;
      const bitmap = renderTile(msg.z, msg.x, msg.y, msg.sunLng, msg.sunLat, msg.size);
      post({ type: "tile", id: msg.id, bitmap }, [bitmap]);
    } catch (error) {
      post({ type: "error", id: msg.id, message: error instanceof Error ? error.message : String(error) });
    }
  }
};
