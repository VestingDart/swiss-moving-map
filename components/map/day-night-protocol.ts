// Main-thread side of the day/night tiles: a MapLibre custom protocol
// ("daynight://z/x/y?sun=lng,lat") whose tiles are rendered by
// day-night.worker.ts. The sun position is part of the tile URL, so every
// tile of one generation is lit by the same sun and MapLibre's tile cache
// stays correct.

import type { AddProtocolAction } from "maplibre-gl";

export type DayNightRequest =
  | { type: "init"; dayUrl: string; nightUrl: string; reliefUrl?: string }
  | { type: "tile"; id: number; z: number; x: number; y: number; sunLng: number; sunLat: number; size: number };

export type DayNightResponse =
  | { type: "ready" }
  | { type: "tile"; id: number; bitmap: ImageBitmap }
  | { type: "error"; id?: number; message: string };

export const DAY_NIGHT_PROTOCOL = "daynight";
export const DAY_NIGHT_TILE_SIZE = 256;
/** The imagery is 4096 px wide: zoom 4 tiles (16 × 256 px) hold all its detail. */
export const DAY_NIGHT_MAX_ZOOM = 4;

/** Tile URL template for a given sun position (subsolar point). */
export function dayNightTileUrl(sunLng: number, sunLat: number): string {
  return `${DAY_NIGHT_PROTOCOL}://{z}/{x}/{y}?sun=${sunLng.toFixed(2)},${sunLat.toFixed(2)}`;
}

const URL_PATTERN = /^daynight:\/\/(\d+)\/(\d+)\/(\d+)\?sun=(-?[\d.]+),(-?[\d.]+)$/;

interface Pending {
  resolve: (bitmap: ImageBitmap) => void;
  reject: (error: Error) => void;
}

/** One worker per page, shared by every map; created on first use. */
class DayNightRenderer {
  private worker: Worker;
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private ready: Promise<void>;

  constructor(images: { dayUrl: string; nightUrl: string; reliefUrl?: string }) {
    this.worker = new Worker(new URL("./day-night.worker.ts", import.meta.url), { type: "module" });
    let markReady: () => void = () => {};
    let markFailed: (e: Error) => void = () => {};
    this.ready = new Promise<void>((resolve, reject) => {
      markReady = resolve;
      markFailed = reject;
    });
    this.worker.onmessage = (event: MessageEvent<DayNightResponse>) => {
      const msg = event.data;
      if (msg.type === "ready") markReady();
      else if (msg.type === "tile") {
        this.pending.get(msg.id)?.resolve(msg.bitmap);
        this.pending.delete(msg.id);
      } else if (msg.id === undefined) markFailed(new Error(msg.message));
      else {
        this.pending.get(msg.id)?.reject(new Error(msg.message));
        this.pending.delete(msg.id);
      }
    };
    this.worker.postMessage({ type: "init", ...images } satisfies DayNightRequest);
  }

  async render(z: number, x: number, y: number, sunLng: number, sunLat: number): Promise<ImageBitmap> {
    await this.ready;
    const id = this.nextId++;
    return new Promise<ImageBitmap>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({
        type: "tile",
        id,
        z,
        x,
        y,
        sunLng,
        sunLat,
        size: DAY_NIGHT_TILE_SIZE,
      } satisfies DayNightRequest);
    });
  }
}

let renderer: DayNightRenderer | null = null;

export const DAY_NIGHT_IMAGES = {
  dayUrl: "/imagery/earth-day.jpg",
  nightUrl: "/imagery/earth-night.jpg",
  reliefUrl: "/imagery/earth-topology.png",
};

/** The protocol handler to pass to `maplibregl.addProtocol`. */
export const dayNightProtocol: AddProtocolAction = async (params, abortController) => {
  const match = URL_PATTERN.exec(params.url);
  if (!match) throw new Error(`Bad day/night tile URL: ${params.url}`);
  const [z, x, y] = [match[1], match[2], match[3]].map(Number);
  const sunLng = Number(match[4]);
  const sunLat = Number(match[5]);
  renderer ??= new DayNightRenderer({
    dayUrl: new URL(DAY_NIGHT_IMAGES.dayUrl, location.href).href,
    nightUrl: new URL(DAY_NIGHT_IMAGES.nightUrl, location.href).href,
    reliefUrl: new URL(DAY_NIGHT_IMAGES.reliefUrl, location.href).href,
  });
  const bitmap = await renderer.render(z, x, y, sunLng, sunLat);
  if (abortController?.signal?.aborted) {
    bitmap.close();
    throw new DOMException("Tile request aborted", "AbortError");
  }
  return { data: bitmap };
};
