import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { createFlightEngine } from "./engine";
import { parseSession, startSession, type SimSession } from "./session";
import type { SessionTransport } from "./sync";
import { useFlightStore } from "@/lib/stores/flight-store";
import { JFK, ZRH } from "./test/fixtures";

function fakeTransport(initial: SimSession | null = null) {
  let stored = initial;
  const listeners = new Set<(s: SimSession | null) => void>();
  const published: (SimSession | null)[] = [];
  const transport: SessionTransport = {
    load: () => stored,
    publish: (s) => {
      stored = s;
      published.push(s);
    },
    subscribe: (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
  };
  return { transport, published, emit: (s: SimSession | null) => listeners.forEach((l) => l(s)) };
}

describe("flight engine", () => {
  const t0 = Date.parse("2026-12-12T10:00:00Z");

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(t0);
    useFlightStore.getState().reset();
  });
  afterEach(() => vi.useRealTimers());

  it("start() loads the plan into the store and publishes the session", () => {
    const { transport, published } = fakeTransport();
    const engine = createFlightEngine(transport);
    engine.start(ZRH, JFK, { speed: 60 });

    const state = useFlightStore.getState();
    expect(state.plan?.origin.iata).toBe("ZRH");
    expect(state.status).toBe("running");
    expect(state.phase).toBe("AT_GATE");
    expect(published).toHaveLength(1);
  });

  it("tick() advances with the wall clock times the speed", () => {
    const engine = createFlightEngine(fakeTransport().transport);
    engine.start(ZRH, JFK, { speed: 60 });
    vi.setSystemTime(t0 + 10_000);
    engine.tick();
    expect(useFlightStore.getState().elapsedSec).toBe(600);
  });

  it("pause, speed, seek and reset propagate to the store", () => {
    const engine = createFlightEngine(fakeTransport().transport);
    engine.start(ZRH, JFK, { speed: 10 });
    vi.setSystemTime(t0 + 1000);
    engine.pause();
    expect(useFlightStore.getState().status).toBe("paused");
    vi.setSystemTime(t0 + 50_000);
    engine.tick();
    expect(useFlightStore.getState().elapsedSec).toBe(10);

    engine.seek(4 * 3600);
    expect(useFlightStore.getState().phase).toBe("CRUISE");

    engine.resume();
    engine.setSpeed(120);
    expect(useFlightStore.getState().simSpeed).toBe(120);

    engine.reset();
    expect(useFlightStore.getState().status).toBe("idle");
    expect(useFlightStore.getState().plan).toBeNull();
  });

  it("follows sessions published by another tab and ignores stale ones", () => {
    const { transport, emit } = fakeTransport();
    const engine = createFlightEngine(transport);
    const cleanup = engine.mount();

    const remote = startSession(JFK, ZRH, t0, { speed: 1 });
    emit(remote);
    expect(useFlightStore.getState().plan?.origin.iata).toBe("JFK");

    emit({ ...startSession(ZRH, JFK, t0 - 5000), updatedAtMs: t0 - 5000 });
    expect(useFlightStore.getState().plan?.origin.iata).toBe("JFK");
    cleanup();
  });

  it("restores the stored session when mounted", () => {
    const stored = startSession(ZRH, JFK, t0 - 60_000, { speed: 60 });
    const engine = createFlightEngine(fakeTransport(stored).transport);
    const cleanup = engine.mount();
    expect(useFlightStore.getState().elapsedSec).toBe(3600);
    cleanup();
  });
});

describe("parseSession", () => {
  it("accepts a valid session and rejects garbage", () => {
    const s = startSession(ZRH, JFK, Date.now());
    expect(parseSession(JSON.parse(JSON.stringify(s)))).toEqual(s);
    expect(parseSession(null)).toBeNull();
    expect(parseSession({ ...s, v: 2 })).toBeNull();
    expect(parseSession({ ...s, origin: { iata: "ZRH" } })).toBeNull();
    expect(parseSession({ ...s, clock: { ...s.clock, speed: "fast" } })).toBeNull();
  });
});
