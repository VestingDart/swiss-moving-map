# Math Reference

How the simulation computes what the displays show, and why every formula looks the way it does.

This is not a textbook. It's a record of the design decisions: why we chose Haversine over alternatives, why `atan2` instead of `atan`, why `NaN` instead of `0` for an undefined bearing, what a great circle actually looks like on a flat map, why the cockpit's airspeed needs compressible flow, and how a cabin schedule follows from a flight plan.

---

## 1. Introduction

### Why a moving map needs math

Every frame on the cabin display answers three questions:

1. **How far apart are origin and destination?** → distance
2. **Which way is the plane pointing right now?** → bearing
3. **Where exactly do I draw the route line on the map?** → points along the route

Three questions, three formulas — and all three operate on a sphere. None of them work if you forget that. Most "obvious" formulas (Pythagoras, linear interpolation, plain `atan`) silently forget it and produce results that look right at small scales and lie at large ones.

The rest of the simulation builds on them: a flight profile in time, the standard atmosphere, the sun, and the schedules the crew and cockpit views derive from the plan.

| Topic | Code | Section |
|---|---|---|
| Distance: Haversine | `lib/flight/route.ts` — `haversineKm` | §2 |
| Initial bearing: forward azimuth via `atan2` | `lib/flight/route.ts` — `initialBearing` | §3 |
| Points along the route: Slerp | `lib/flight/route.ts` — `greatCirclePoints` | §4 |
| Cruise altitude | `lib/flight/route.ts` — `cruiseAltitudeForDistance` | §5 |
| Sanity-bench for §2–§5 | tests in `lib/flight/route.test.ts` | §6 |
| Flight profile, wind, block time | `lib/flight/performance.ts`, `lib/flight/plan.ts` | §7 |
| Standard atmosphere, airspeeds, temperatures | `lib/flight/atmosphere.ts` | §8 |
| Sun position, day and night, sunrise from altitude | `lib/flight/sun.ts`, `lib/flight/sun-events.ts`, `components/map/day-night.worker.ts` | §9 |
| Route line on the map | `lib/map/route-geometry.ts` | §10 |
| Cabin schedule for the crew panel | `lib/flight/cabin-schedule.ts` | §11 |
| Nav log and vertical profile for the cockpit companion | `lib/flight/nav-log.ts` | §12 |

---

## 2. Haversine — distance on a sphere

### Why Pythagoras isn't good enough

The naive idea: treat lat/lng as `(x, y)` and use `√(Δx² + Δy²)`. This works on a flat plane. On a sphere it doesn't, because **lines of longitude converge at the poles**:

```
                  N pole
                    *
                   /|\
                  / | \
                 /  |  \         ← longitude lines bunch together
                /   |   \
               /    |    \
              /     |     \
        *----+------+------+----*    60°N: 1° lng = ~56 km
        |    |      |      |    |
        *----+------+------+----*    equator: 1° lng = ~111 km
```

At the equator, 1° of longitude is about 111 km. At 60° latitude, the same 1° is only about 56 km — half the distance. Pythagoras has no way to know this. Haversine does.

### The formula

For two points `(φ₁, λ₁)` and `(φ₂, λ₂)`, where φ is latitude and λ is longitude (both in radians):

```
h = sin²(Δφ/2) + cos(φ₁)·cos(φ₂)·sin²(Δλ/2)
c = 2·atan2(√h, √(1−h))
d = R·c
```

Step by step:

| Step | What it does |
|---|---|
| `sin²(Δφ/2)` | The latitude part. Equivalent to a Pythagoras-style north-south term, but expressed as a half-angle so it composes cleanly with the longitude term. |
| `cos(φ₁)·cos(φ₂)·sin²(Δλ/2)` | The longitude part, scaled by `cos(φ₁)·cos(φ₂)`. This is the magic factor — it shrinks the contribution of longitude differences as you move toward the poles, exactly accounting for the convergence shown above. |
| `h` | A dimensionless intermediate. Geometrically: half the squared chord length between the two points on a unit sphere. |
| `2·atan2(√h, √(1−h))` | Recovers the central angle `c` (in radians) — the angle subtended at the centre of the Earth by the arc from A to B. |
| `R·c` | Arc length = radius × angle. We get kilometres back out. |

### Why `atan2`, not `asin`

A textbook variant uses `c = 2·asin(√h)`. Mathematically equivalent for sane inputs, but **numerically unstable** when the two points are nearly antipodal: `h` approaches 1, `√h` approaches 1, and `asin(1)` sits at the edge of its domain where small floating-point errors blow up. `atan2(√h, √(1−h))` stays well-behaved across the whole sphere, including the antipode case. There's no downside, so we use it everywhere.

### Earth radius: 6371 km

The Earth is not a sphere. It's an oblate spheroid — squished at the poles by about 21 km. Different reference radii exist:

| Source | Value | Use |
|---|---|---|
| Equatorial radius | 6378.137 km | GPS/WGS84 |
| Polar radius | 6356.752 km | GPS/WGS84 |
| **IUGG mean radius R₁** | **6371.0088 km** | Geodesy |
| Authalic radius (equal-area sphere) | 6371.0072 km | Map projections |

We use **6371 km**, the rounded IUGG mean. The error vs. the "true" geodesic distance on the WGS84 ellipsoid is **~0.5 % worst-case**. For a moving-map UI this is invisible — the route line on screen would not shift by a single pixel. We are not navigating; we are decorating. If we ever needed centimetre-grade accuracy, we'd use Vincenty's formula on the ellipsoid, not Haversine on a sphere.

### Why radians, not degrees

JavaScript's `Math.sin`, `Math.cos`, and friends all expect radians. So do almost all math libraries in almost all languages — radians come from calculus (`d/dx sin(x) = cos(x)` only when `x` is in radians). Lat/lng come in as degrees because that's how humans read maps. Convert once at the top of the function, work in radians throughout, never mix.

```ts
const toRad = (deg: number): number => (deg * Math.PI) / 180;
```

### Sanity-bench: actual values

Routes computed by our implementation (rounded to 2 decimals):

| Route | Computed | Reference | Δ |
|---|---|---|---|
| ZRH → LHR | 787.58 km | ~780 km (atlas) | +7.58 km |
| ZRH → JFK | 6309.32 km | ~6320 km | −10.68 km |
| ZRH → SIN | 10304.25 km | ~10310 km | −5.75 km |
| ZRH → CPT | 9110.53 km | ~9100 km | +10.53 km |
| ZRH → antipode | 20015.09 km | π·R = 20015.09 km | 0.00 km |

The antipode case is a built-in sanity check — half the Earth's circumference along any great circle equals exactly `π · 6371 ≈ 20015.09 km`. Hitting it dead-on confirms the formula and the radius constant agree.

### Edge cases

| Input | Result | Why |
|---|---|---|
| `haversineKm(p, p)` | `0` | Δφ = Δλ = 0 → h = 0 → c = 0 → d = 0. Falls out of the formula naturally, no special-case needed. |
| Antipodes | `~20015.09 km` | `atan2` handles `h ≈ 1` cleanly, unlike `asin`. |
| Negative lat/lng | Works as-is | All trig functions are happy with negative angles in radians. |

### Code

```ts
// lib/flight/route.ts
const EARTH_RADIUS_KM = 6371;
const toRad = (deg: number): number => (deg * Math.PI) / 180;

export function haversineKm(a: LatLng, b: LatLng): number {
  const phi1 = toRad(a.lat);
  const phi2 = toRad(b.lat);
  const dPhi = toRad(b.lat - a.lat);
  const dLambda = toRad(b.lng - a.lng);

  const h =
    Math.sin(dPhi / 2) ** 2 +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2) ** 2;

  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return EARTH_RADIUS_KM * c;
}
```

---

## 3. Initial Bearing — compass heading

### Why "initial"

Take a globe, draw a great-circle arc from Zürich to New York, and follow it with your finger. Your finger starts pointing roughly **northwest** (bearing ~296°). Halfway across the Atlantic, near southern Greenland, your finger points roughly **west** (~270°). By the time you reach JFK, you're pointing almost **southwest** (~245°).

The bearing changes continuously along the route. There is no single "the bearing of this flight." We pick the **initial bearing** — the heading at the start — because that's what the cockpit and the moving map need at any given moment: "which way am I pointing right now, given my current position and the destination?"

The only routes where the bearing stays constant are:
- **Along the equator** (always exactly east or west)
- **Along a meridian** (always exactly north or south)

Every other flight is a curve when you watch the heading.

There is a different kind of route — the **rhumb line** (or loxodrome) — where the bearing is constant by construction. Pilots used these in the age of magnetic compasses because they were easier to fly. Rhumb lines are longer than great circles, and visibly so on long-haul: the great-circle route ZRH → JFK passes near Iceland; the rhumb line takes you straight across at ~44°N, several hundred kilometres further.

### The formula

```
y = sin(Δλ)·cos(φ₂)
x = cos(φ₁)·sin(φ₂) − sin(φ₁)·cos(φ₂)·cos(Δλ)
θ = atan2(y, x)
```

Then convert `θ` from radians `(−π, π]` to degrees, and shift to compass range `[0, 360)`:

```ts
const bearingDeg = (θ * 180 / Math.PI + 360) % 360;
```

You can think of `y` as the "east-west pull" of the destination relative to the origin (positive y = east), and `x` as the "north-south pull" (positive x = roughly north, accounting for latitude curvature). `atan2(y, x)` turns those two pulls into a single compass angle.

### Why `atan2`, not `atan`

`atan(y/x)` collapses a 2D direction into a single ratio, losing the sign information. It can't distinguish:

- 45° (NE) from 225° (SW) — both have `y/x = 1`
- 135° (SE) from 315° (NW) — both have `y/x = −1`

`atan2(y, x)` takes `y` and `x` separately, sees their signs, and returns the correct quadrant. Every quadrant of the compass is unambiguous. This isn't a corner-case detail — it's the difference between "your aircraft is pointing northeast" and "your aircraft is pointing southwest." Always use `atan2` for direction-from-coordinates.

### The 0–360 compass scale

| Degrees | Direction |
|---|---|
| 0° | North |
| 90° | East |
| 180° | South |
| 270° | West |
| 360° = 0° | (wraps) |

This is the convention used in aviation and navigation. Mathematicians sometimes use the opposite convention (counter-clockwise from east), but compass north-up is universal in cockpits, so we use it throughout.

### Edge case: bearing of a point to itself

When `a === b`, both `x` and `y` are exactly zero. JavaScript's `Math.atan2(0, 0)` returns `0`. That would mean "true north" — but there's no direction at all when you haven't moved.

We had three options:

| Choice | Trade-off |
|---|---|
| Return `0` | Silent and pragmatic. Crash-free. But **lies** about direction — an aircraft sitting at the gate would suddenly point north. |
| Return `NaN` | Honest. Propagates through arithmetic so any downstream calculation that uses it becomes `NaN` and fails fast in tests. Callers can detect with `Number.isNaN()`. |
| `throw` | Maximally loud. But aggressive for a UI: if the simulation briefly evaluates `bearing(pos, pos)` while the aircraft is parked, the entire renderer crashes. |

**We chose `NaN`.** Rationale: in a moving-map context, the most likely caller of `bearing(a, a)` is a render loop pulling the current position and the destination at a moment when they happen to coincide (taxiing onto the gate, simulator at idle). Crashing is too harsh. Returning `0` silently shows a wrong arrow on screen, which is worse than no arrow. `NaN` lets the consumer say `if (Number.isNaN(b)) showLastValid()` cleanly.

### Sanity-bench: actual values

| Route | Computed | Expected direction |
|---|---|---|
| ZRH → JFK | 295.93° | West-northwest (transatlantic westbound) |
| ZRH → SIN | 85.06° | Almost due east (great circle goes high north over Russia) |
| ZRH → CPT | 171.59° | Just east of due south |
| ZRH → LHR | 307.76° | Northwest |

Notice ZRH → SIN: Singapore is far to the south of Zürich (1°N vs. 47°N), so naïvely you'd expect a southeast bearing (~120°). But the great circle from Zürich to Singapore arcs north over Russia and Kazakhstan before bending south — the **initial** heading is almost due east. This is the great-circle effect at work: the shortest path between two points on a sphere is rarely the path that "looks" straight on a Mercator map.

### Code

```ts
export function initialBearing(a: LatLng, b: LatLng): number {
  if (a.lat === b.lat && a.lng === b.lng) return NaN;

  const phi1 = toRad(a.lat);
  const phi2 = toRad(b.lat);
  const dLambda = toRad(b.lng - a.lng);

  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);

  const bearingRad = Math.atan2(y, x);
  return ((bearingRad * 180) / Math.PI + 360) % 360;
}
```

---

## 4. Great Circle Points — Slerp

### What we need

To draw the route on the map, we need a polyline — an array of points that, connected with line segments, looks smooth and follows the actual great-circle path. For a Zürich → New York leg with 100 segments, we want 100 points, evenly distributed along the arc.

### Why linear lat/lng interpolation is wrong

The "obvious" approach: midpoint = ((lat₁+lat₂)/2, (lng₁+lng₂)/2). Repeat at each fraction. This produces a line that's straight in lat/lng space — which on a Mercator-projection map looks like a straight line, but on the actual sphere is a **rhumb line**, not a great circle.

The two diverge dramatically on long-haul:

```
                         great circle ZRH→JFK
                        ↓
     ZRH ___                                ___ JFK
            \___                       ___/
                \___               ___/        ← arcs through ~52°N
                    \___       ___/
                        \_____/
                        
     ZRH ----------- linear lat/lng line ---------- JFK
                                                    ↑ stays at ~44°N
```

For ZRH (47.46°N, 8.55°E) → JFK (40.64°N, −73.78°W):

| Method | Midpoint latitude |
|---|---|
| Linear lat average | **44.05°N** |
| **Great-circle midpoint (Slerp)** | **52.08°N** |

That's an 8-degree difference in latitude — about **890 km** further north. On a real map, the great-circle route hugs southern Greenland and Iceland; the linear interpolation cuts straight across the open Atlantic. Drawing the wrong line is a visible cosmetic bug *and* a misrepresentation of how aircraft actually fly.

### What Slerp is

**Slerp = Spherical Linear Interpolation.** Given two points on a sphere and a fraction `f ∈ [0, 1]`, Slerp returns the point that lies a fraction `f` of the way along the **arc** between them — not along the chord that would tunnel through the sphere.

The trick: instead of interpolating **positions** linearly, interpolate the **angle** linearly. Going from `f = 0` to `f = 1` sweeps the full central angle `δ` from start to finish, with intermediate points sitting on the great circle by construction.

### The formula

For two points represented as 3D unit vectors `P` and `Q` on a sphere, separated by central angle `δ`:

```
Slerp(P, Q, f) = (sin((1−f)·δ) / sin(δ)) · P + (sin(f·δ) / sin(δ)) · Q
```

The two coefficients `A = sin((1−f)·δ) / sin(δ)` and `B = sin(f·δ) / sin(δ)` are sine-weighted, not linear. Sine-weighting is what keeps the result on the sphere — a plain linear blend `(1−f)·P + f·Q` gives a point inside the sphere, slightly closer to the centre than the surface.

For implementation we:
1. Convert each lat/lng endpoint to 3D Cartesian on the unit sphere.
2. Compute the central angle `δ` (same expression as inside Haversine, without the radius factor).
3. For each fraction `f`, compute `A` and `B`, blend the two 3D vectors, and convert back to lat/lng.

Edge cases:
- **`δ = 0`** (identical points): `sin(δ) = 0`, the formula divides by zero. We special-case this and return `n` copies of the start point.
- **`δ = π`** (exact antipodes): `sin(π) = 0`, same problem, but mathematically there are infinitely many great circles between antipodes. Real flights never go between antipodes, so we don't special-case this — if you somehow hit it, you'll get `NaN`s and a fast-failing test.

### Endpoints are exact

At `f = 0`: `A = sin(δ)/sin(δ) = 1`, `B = 0`. The blend is exactly `P`, which converts back to exactly `(φ₁, λ₁)`.
At `f = 1`: `A = 0`, `B = 1`. The blend is exactly `Q`, which converts back to exactly `(φ₂, λ₂)`.

In practice floating-point introduces sub-millimetre noise, but the test tolerance of 1 km is over six orders of magnitude looser than the actual error. The first and last points are, for any practical purpose, exactly `a` and `b`.

### Application: drawing route polylines

For the cabin map's flown/remaining route lines, we sample the great circle with `n = 100` points and feed the result to MapLibre as a `LineString` GeoJSON feature. 100 points is overkill for accuracy but cheap, and gives a perfectly smooth curve at any zoom level we care about.

```ts
const arc = greatCirclePoints(origin.position, destination.position, 100);
const lineString = {
  type: "LineString",
  coordinates: arc.map(p => [p.lng, p.lat]),  // GeoJSON wants [lng, lat]
};
```

Note the lng/lat order in GeoJSON — that catches everyone the first time.

### Code

```ts
export function greatCirclePoints(a: LatLng, b: LatLng, n: number): LatLng[] {
  if (n <= 0) return [];
  if (n === 1) return [{ lat: a.lat, lng: a.lng }];

  const phi1 = toRad(a.lat);
  const phi2 = toRad(b.lat);
  const lambda1 = toRad(a.lng);
  const lambda2 = toRad(b.lng);

  const h =
    Math.sin((phi2 - phi1) / 2) ** 2 +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin((lambda2 - lambda1) / 2) ** 2;
  const delta = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));

  if (delta === 0) {
    return Array.from({ length: n }, () => ({ lat: a.lat, lng: a.lng }));
  }

  const sinDelta = Math.sin(delta);
  const result: LatLng[] = [];

  for (let i = 0; i < n; i++) {
    const f = i / (n - 1);
    const A = Math.sin((1 - f) * delta) / sinDelta;
    const B = Math.sin(f * delta) / sinDelta;

    const x =
      A * Math.cos(phi1) * Math.cos(lambda1) +
      B * Math.cos(phi2) * Math.cos(lambda2);
    const y =
      A * Math.cos(phi1) * Math.sin(lambda1) +
      B * Math.cos(phi2) * Math.sin(lambda2);
    const z = A * Math.sin(phi1) + B * Math.sin(phi2);

    const lat = (Math.atan2(z, Math.sqrt(x * x + y * y)) * 180) / Math.PI;
    const lng = (Math.atan2(y, x) * 180) / Math.PI;

    result.push({ lat, lng });
  }

  return result;
}
```

---

## 5. Cruise Altitude Modeling

### What are Flight Levels?

Altitude in commercial aviation above the transition altitude (~18,000 ft in most of the world) is expressed as a **Flight Level (FL)**: the pressure altitude in feet divided by 100, referenced to the ISA standard atmosphere (1013.25 hPa at sea level). FL240 means 24,000 ft barometric altitude, FL370 means 37,000 ft, and so on.

These are **barometric** altitudes, not geometric heights above sea level. On a warm day, FL370 is physically higher than on a cold day — but for a moving-map display that difference is irrelevant.

### The five-category model

`cruiseAltitudeForDistance(distanceKm)` maps a route's great-circle distance to one of five discrete altitude values:

| Distance range | FL | Altitude (ft) | Typical example |
|---|---|---|---|
| < 300 km | FL240 | 24,000 | ZRH → MUC (very short, barely any cruise phase) |
| < 800 km | FL330 | 33,000 | ZRH → LHR (intra-European short-haul) |
| < 2,500 km | FL370 | 37,000 | ZRH → CAI (longer European / North Africa) |
| < 8,000 km | FL380 | 38,000 | ZRH → JFK (intercontinental) |
| ≥ 8,000 km | FL400 | 40,000 | ZRH → SIN (ultra-long-haul) |

The thresholds are strict `<`: a route of exactly 300 km falls into the FL330 bucket.

### Real-world factors we don't model

Real cruise altitude is set by the FMS in coordination with ATC and depends on:

- **Aircraft type and performance ceiling** — a B737 MAX typically tops out around FL410, a B777 at FL430, while regional jets may be limited to FL350.
- **Current weight / fuel load** — aircraft can climb higher as fuel burns off. On a 14-hour flight the aircraft might cruise at FL360 at departure and FL400 near landing.
- **Step climbs** — ATC often clears an aircraft to climb in steps mid-flight (e.g. FL360 → FL380 → FL400 over the course of a transatlantic leg).
- **Wind aloft** — dispatchers and pilots actively request different levels to exploit tailwinds or avoid headwinds; a 50-knot tailwind at FL390 is worth more than the "ideal" altitude.
- **ATC traffic and airspace** — preferred altitudes may be blocked by other traffic, restricted airspace, or military exercises.
- **ETOPS and oceanic tracks** — transatlantic and transpacific routing uses pre-defined track systems with assigned levels and Mach numbers.

We have none of these inputs. Only the route distance is known at simulation time.

### Why distance is a useful proxy

Despite the simplifications above, distance correlates strongly with altitude in practice:

- **Very short hops** (< 300 km) spend most of their flight time in climb and descent. The cruise phase is brief — sometimes as short as 5–10 minutes — and ATC often limits altitude to FL250–FL280 to reduce workload for continuous climbs/descents.
- **European short-haul** (~500–800 km) typically cruise in the FL310–FL350 range. The numbers vary by carrier and aircraft, but the center of gravity is around FL330.
- **Medium haul** (800–2,500 km) has enough cruise time to justify climbing higher. FL370 is the most common cruise level for this segment on widebodies.
- **Intercontinental** flights usually file FL380–FL400, with step climbs during the flight. We use FL380 as the initial/representative level.
- **Ultra-long-haul** (ZRH → SIN, ZRH → LAX, etc.) typically end the flight at FL400–FL420 after burning off fuel. FL400 is a reasonable representative value.

> **Disclaimer — Simplified model for visualization purposes. Real-world flight planning is significantly more complex.** The altitude values returned by `cruiseAltitudeForDistance` are not derived from aircraft performance data, FMS calculations, or real flight plans. They are illustrative approximations chosen to give the moving-map display plausible numbers. Do not use them for any operational purpose.

---

## 6. Sanity-bench: actual numbers

All values produced by the current implementation, taken directly from a run.

### Distances

| Route | Computed | Reference (atlas / great-circle calc) | Δ | Test tolerance |
|---|---|---|---|---|
| ZRH → LHR | 787.58 km | ~780 km | +7.58 km | ±10 km |
| ZRH → JFK | 6309.32 km | ~6320 km | −10.68 km | ±20 km |
| ZRH → SIN | 10304.25 km | ~10310 km | −5.75 km | ±30 km |
| ZRH → CPT | 9110.53 km | ~9100 km | +10.53 km | (no test yet) |
| ZRH → antipode | 20015.09 km | π·R = 20015.09 km | 0.00 km | ±5 km |

### Bearings

| Route | Computed | Test range | Direction |
|---|---|---|---|
| ZRH → JFK | 295.93° | 285–310° | NW (transatlantic) |
| ZRH → SIN | 85.06° | 75–100° | almost due east (over Russia) |
| ZRH → CPT | 171.59° | 165–185° | just east of due south |

### Slerp midpoint comparison

| Method | Midpoint of ZRH → JFK |
|---|---|
| Linear lat/lng average | (44.05°N, −32.61°W) |
| Slerp (true great circle) | (52.08°N, −35.50°W) |
| Difference | ~890 km north |

### Why we use tolerances, not exact matches

Three sources of "noise" make exact matches inappropriate:

1. **Atlas reference values are rounded.** Sources publishing "ZRH → JFK = 6320 km" usually don't say which radius, which formula, or which airport coordinates they used. A few km of disagreement between sources is normal.
2. **The Earth is not a sphere.** Our 6371 km mean radius is off by ~21 km between the equator and the poles. Real great-circle distance on the WGS84 ellipsoid (computed via Vincenty) differs from our spherical Haversine by up to ~0.5 %. For ZRH → JFK that's ~30 km.
3. **Airport coordinates vary.** "ZRH" can mean the geographic center of the airport, the runway midpoint, the terminal, or the airport reference point (ARP). Different datasets choose differently. Our coordinates are the airport reference points, accurate to ~100 m.

The test tolerances (±10 km for short-haul, ±30 km for long-haul) are calibrated against these real-world variances. Tighter tolerances would catch implementation bugs but fail on legitimate disagreement between data sources.

---


## 7. Flight profile — how the aircraft moves through time

`lib/flight/performance.ts` turns a route into a timeline: boarding, taxi, takeoff, climb, cruise, descent, approach, landing and taxi-in. Everything the displays show — position, altitude, speeds, the phase, the cabin schedule — is read from this timeline.

### 7.1 Legs with linearly changing speeds

A flight is a list of **legs**. Inside a leg, ground speed and vertical speed change *linearly with time*. For a leg of duration T in which the ground speed goes from v₀ to v₁ and the vertical speed from w₀ to w₁:

```
distance after τ seconds:   s(τ) = v₀·τ + (v₁ − v₀)·τ² / (2T)
altitude after τ seconds:   h(τ) = h₀ + w₀·τ + (w₁ − w₀)·τ² / (2T)
```

The leg's duration follows from its altitude change and the mean vertical speed, `T = Δh / ((w₀ + w₁) / 2)`, and its length from the mean ground speed, `d = T · (v₀ + v₁) / 2`.

**Why closed form instead of a physics loop?** A loop that integrates speed frame by frame drifts, depends on the frame rate, and has to replay the whole flight to reach 7 h 30 min. With closed-form legs, `sampleProfile(profile, t)` evaluates any instant directly: the dev controller can jump anywhere in the flight, and every screen — even one opened mid-flight in another window — computes exactly the same numbers.

### 7.2 The standard profile

| Leg | Phase | Altitude | Vertical speed | Speed |
|---|---|---|---|---|
| Boarding | `AT_GATE` | gate | — | parked, 6 min |
| Taxi-out | `TAXI_OUT` | gate | — | 14 kt shown, 12 min, no progress along the route |
| Takeoff roll | `TAKEOFF` | runway | — | 0 → 150 kt over 1.8 km |
| Initial climb | `TAKEOFF` | to 1,500 ft above the runway | 2,000 → 3,000 ft/min | 150 → 175 kt |
| Climb to FL100 | `CLIMB` | to 10,000 ft | 3,000 → 2,200 ft/min | → 250 kt IAS |
| Climb to cruise | `CLIMB` | to the cruise level | 2,200 → 500 ft/min | → cruise speed |
| Cruise | `CRUISE` | cruise level | 0 | cruise Mach, at most 300 kt IAS |
| Descent to FL100 | `DESCENT` | to 10,000 ft | −1,500 → −2,500 ft/min | → 250 kt IAS |
| Descent to approach | `DESCENT` | to 3,000 ft above the runway | −1,800 → −1,000 ft/min | → 210 kt IAS |
| Final approach | `APPROACH` | to 50 ft above the runway | −1,000 → −750 ft/min | 210 kt IAS → 145 kt |
| Flare | `LANDING` | touchdown | −600 → −100 ft/min | 145 → 135 kt |
| Rollout | `LANDING` | runway | — | 135 → 20 kt over 1.6 km |
| Taxi-in | `TAXI_IN` | gate | — | 14 kt shown, 6 min |

Speeds in the table are true airspeeds; the ground speed adds the wind (§7.4). IAS targets are converted with the standard atmosphere (§8). Cruise levels at or below 10,000 ft skip the FL100 split and use a single climb (3,000 → 600 ft/min) and descent leg.

The descent rates give the airline rule of thumb of about **3 NM per 1,000 ft**: from FL380 the top of descent lies about 214 km (116 NM) before the destination.

### 7.3 Aircraft, cruise speed and short routes

The aircraft type is chosen by distance — a plausible fleet, not any airline's actual assignment:

| Distance | Type | ICAO designator | Cruise Mach |
|---|---|---|---|
| < 1,500 km | Airbus A220-300 | BCS3 | 0.78 |
| < 3,500 km | Airbus A321neo | A21N | 0.78 |
| < 7,000 km | Airbus A330-300 | A333 | 0.82 |
| ≥ 7,000 km | Boeing 777-300ER | B77W | 0.84 |

Cruise true airspeed is the lower of the cruise Mach and 300 kt IAS at the cruise level, both converted to TAS with §8 — so low cruise levels on short hops are flown at a sensible indicated speed instead of a Mach number.

The cruise level comes from §5. On a short route, climb and descent may not leave room for any cruise. The profile then lowers the cruise level in 1,000 ft steps until at least `max(10 km, 4 % of the distance)` of cruise remains, but never below 5,000 ft above the higher of the two airports. If even that does not fit, every airborne leg is **compressed** by `k = distance / (climb distance + descent distance)`: durations and distances shrink by `k`, vertical speeds grow by `1/k`, so the altitudes still match. ZRH → MUC (261 km) asks for FL240 and flies FL220.

### 7.4 Wind: a climatological jet stream

`lib/flight/plan.ts` models the mid-latitude westerlies as a belt of wind blowing towards the east in both hemispheres:

```
W(φ) = 70 kt · exp(−((|φ| − 38°) / 18°)²)
```

The component along the track θ (true) is `W · sin θ`: full tailwind eastbound (θ = 90°), full headwind westbound (θ = 270°), none on a north–south track. It is averaged over 32 points of the great circle, giving one number per flight (positive = tailwind). Jet streams are a high-altitude phenomenon, so the profile scales the wind with `(altitude / 38,000 ft)²`, capped at full strength: climb and descent see less wind than the cruise. Ground speed is `TAS + wind`.

That one number is enough for the effect every long-haul passenger knows: **westbound takes longer**. ZRH → JFK gets 43 kt of headwind and a block time of 8 h 29 min, JFK → ZRH the same 43 kt as tailwind and 7 h 11 min.

### 7.5 Block time: `estimateFlightTimeMinutes(distanceKm)`

The function the old version of this document listed as a TODO. It is **not** `distance / cruise speed`: it runs the same profile as the simulation, for the aircraft that would fly the distance, from a sea-level airport to a sea-level airport with no wind, and returns off-block to on-block in minutes. Short hops are dominated by taxi, climb and descent, long hauls by the cruise.

Sanity-bench, taken from a run (12 December, real airport elevations, modelled wind):

| Route | Distance | Type | Cruise | Wind at cruise | Air time | Block time | No-wind estimate |
|---|---|---|---|---|---|---|---|
| ZRH → MUC | 261 km | BCS3 | FL220 | +16 kt | 0:28 | 0:46 | 0:48 |
| GVA → LHR | 754 km | BCS3 | FL330 | −23 kt | 1:08 | 1:26 | 1:25 |
| ZRH → TLV | 2,809 km | A21N | FL380 | +51 kt | 3:17 | 3:36 | 3:55 |
| ZRH → JFK | 6,310 km | A333 | FL380 | −43 kt | 8:11 | 8:29 | 7:47 |
| JFK → ZRH | 6,310 km | A333 | FL380 | +43 kt | 6:53 | 7:11 | 7:47 |
| ZRH → SIN | 10,306 km | B77W | FL400 | +38 kt | 10:58 | 11:16 | 12:06 |
| NRT → SFO | 8,227 km | B77W | FL400 | +56 kt | 8:32 | 8:51 | 9:47 |

Air time runs from the start of the takeoff roll to touchdown; block time adds 12 min of taxi-out and 6 min of taxi-in.

> **Disclaimer — simplified model for visualization.** These are representative numbers chosen to look right on a moving map. They are not performance data of any aircraft type, and the wind is a climatological sketch, not a forecast. Do not use them for any operational purpose.

---

## 8. The standard atmosphere — temperatures and airspeeds

`lib/flight/atmosphere.ts` implements the ICAO Standard Atmosphere (ISA, Doc 7488) up to the lower stratosphere. The cabin display's outside temperature and the cockpit companion's SAT, TAT, TAS, IAS and Mach all come from here.

### 8.1 Temperature, pressure, density

```
T(h) = 15 °C − 1.9812 °C per 1,000 ft · h        up to the tropopause, 36,089 ft (11,000 m)
T(h) = −56.5 °C                                    above it

δ = p/p₀ = (T/T₀)^5.2559                           troposphere
δ = 0.2234 · e^(−(h − 36,089 ft) / 20,806 ft)       lower stratosphere (isothermal)

σ = ρ/ρ₀ = (T/T₀)^4.2559                           troposphere
σ = 0.2971 · e^(−(h − 36,089 ft) / 20,806 ft)       lower stratosphere
```

with T₀ = 288.15 K. The exponent 5.2559 is `g / (R · L)` for the standard lapse rate L; density has one less because `ρ ∝ p / T`. In the isothermal stratosphere pressure and density fall off with the same scale height, `R · T / g` = 20,806 ft.

### 8.2 Speed of sound and Mach

```
a = 38.967854 · √T   kt   (T in kelvin)   → 661.5 kt at sea level, 573.6 kt in the stratosphere
TAS = M · a
```

### 8.3 Indicated airspeed: why not `TAS · √σ`?

The textbook shortcut `IAS ≈ TAS · √σ` is the **equivalent airspeed** (EAS). It ignores that air is compressed in the pitot tube, which matters at airliner speeds: at Mach 0.82 and FL380 it gives 245 kt, while an airliner's airspeed indicator shows about **261 kt**. Pilots know the second number, so the cockpit companion computes the calibrated airspeed with the compressible (subsonic, isentropic) pitot relations:

```
impact pressure:      q_c = p · ((1 + 0.2 M²)^3.5 − 1)
calibrated airspeed:  CAS = a₀ · √(5 · ((q_c / p₀ + 1)^(2/7) − 1))
```

where a₀ = 661.47 kt is the sea-level speed of sound. Going from IAS to TAS runs the same two steps backwards (`machFromCas`). The simulation has no instrument or position error, so IAS = CAS. Below 10,000 ft and 250 kt the two methods differ by less than 1 %; 250 kt IAS at FL100 is about 289 kt TAS, the classic rule of thumb.

### 8.4 Total air temperature

A probe in the airflow is heated by compression. With a recovery factor of 1:

```
TAT = SAT · (1 + 0.2 M²)     (in kelvin)
```

At Mach 0.82 that is 29 °C warmer than the static air temperature.

### 8.5 Sanity-bench

Mach 0.82 at various levels:

| Altitude | SAT | a | δ | σ | TAS | IAS (CAS) | EAS, for comparison | TAT |
|---|---|---|---|---|---|---|---|---|
| 10,000 ft | −4.8 °C | 638.3 kt | 0.6877 | 0.7385 | 523 kt | 460 kt | 450 kt | +31.3 °C |
| 30,000 ft | −44.4 °C | 589.3 kt | 0.2970 | 0.3741 | 483 kt | 312 kt | 296 kt | −13.7 °C |
| 36,089 ft | −56.5 °C | 573.6 kt | 0.2234 | 0.2971 | 470 kt | 273 kt | 256 kt | −27.4 °C |
| 38,000 ft | −56.5 °C | 573.6 kt | 0.2038 | 0.2710 | 470 kt | 261 kt | 245 kt | −27.4 °C |
| 41,000 ft | −56.5 °C | 573.6 kt | 0.1764 | 0.2346 | 470 kt | 243 kt | 228 kt | −27.4 °C |

Cross-checks in the tests: δ matches the ISA table (696.8 hPa at 10,000 ft, 226.3 hPa at the tropopause), M0.80 at FL350 gives 272 kt CAS.

> Real air deviates from ISA by ±20 °C and more. The displays show the ISA value for the current altitude — a model, not a weather report.

---

## 9. The sun — day, night, sunrise and sunset

### 9.1 The subsolar point

`lib/flight/sun.ts` finds the point on Earth where the sun stands at the zenith, using the low-precision solar coordinates of the Astronomical Almanac. With `n` = days since J2000.0 (2000-01-01 12:00 UTC):

```
L = 280.46° + 0.9856474° · n                       mean longitude
g = 357.528° + 0.9856003° · n                      mean anomaly
λ = L + 1.915° · sin g + 0.020° · sin 2g           ecliptic longitude
ε = 23.439° − 0.0000004° · n                       obliquity of the ecliptic

δ = asin(sin ε · sin λ)                            declination  = subsolar latitude
α = atan2(cos ε · sin λ, cos λ)                    right ascension
GMST = 280.46061837° + 360.98564736629° · n        Greenwich mean sidereal time
subsolar longitude = α − GMST                      (wrapped to ±180°)
```

Accuracy is about 0.01° in declination between 1950 and 2050 — roughly a kilometre, far below one pixel.

### 9.2 Solar elevation anywhere

The sun's elevation `e` at a point (φ, λ) is 90° minus its angular distance from the subsolar point (φₛ, λₛ) — the spherical law of cosines once more (compare §2):

```
sin e = sin φ · sin φₛ + cos φ · cos φₛ · cos(λ − λₛ)
```

### 9.3 Day and night on the globe

`components/map/day-night.worker.ts` renders the globe's map tiles in a web worker. Per pixel, it blends NASA's day and night images by `sin e`:

| Element | Rule |
|---|---|
| Daylight | smoothstep from `sin e` = −0.105 (−6°) to 0.12 (+7°); the night side keeps 5 % of the day image |
| City lights | `1 − smoothstep(−0.2, −0.015)`: they appear at about −1° and are at full strength below about −11.5° |
| Golden band | a Gaussian around `sin e` = 0.025 (+1.4°), width 0.07, warming the colours along the terminator |
| Relief | hill shading from a height map, lit from the north-west at 45°, on the day side |

### 9.4 Sunrise and sunset seen from the aircraft

At cruising altitude the visible horizon lies below the astronomical one. The geometric dip of the horizon for an observer at height `h` above a sphere of radius R:

```
dip = acos(R / (R + h))
```

| Altitude | 0 ft | 10,000 ft | 20,000 ft | 38,000 ft | 41,000 ft |
|---|---|---|---|---|---|
| Horizon dip | 0° | 1.77° | 2.51° | 3.45° | 3.59° |

The sun's upper rim touches the visible horizon when its elevation is `−(dip + 0.833°)`; the 0.833° are atmospheric refraction (~0.57°) plus the sun's semi-diameter (~0.27°). At FL380 that is −4.3°: at mid-latitudes the sun rises for the passengers roughly 15 to 25 minutes earlier than for the people on the ground below, and sets as much later.

Because the aircraft moves, sunrise and sunset are found along the planned trajectory (`sunEventsForFlight` in `lib/flight/sun-events.ts`): the margin "sun above the visible horizon" is sampled every 5 minutes of the timeline, and every sign change is refined by bisection to 5 seconds. An eastbound night flight thus "runs into" the sunrise. Examples from a run on 12 December:

- ZRH → JFK, off-block 13:40Z: one event — sunset seen from the aircraft at 21:31Z, half an hour before touchdown.
- ZRH → SIN, off-block 21:45Z: sunrise at 02:39Z, 4 h 42 min after takeoff, near the border of Iran and Turkmenistan.

### 9.5 Night time for the logbook

ICAO defines night as the time between the end of evening civil twilight and the beginning of morning civil twilight — while the centre of the sun is more than 6° below the horizon. `nightFlightSec` integrates that condition at the aircraft's position in 1-minute steps from takeoff to touchdown (using the geometric elevation, without the horizon dip). ZRH → JFK at 13:40Z logs 6 minutes of night, ZRH → SIN at 21:45Z 4 h 37 min.

---

## 10. Drawing the route — unwrapped longitudes and `line-progress`

### 10.1 Across the date line

`greatCirclePoints` (§4) returns longitudes in −180°…180°. On a Tokyo → San Francisco route, two consecutive points can be 179.5° and −179.5°; a map draws that segment the long way round the globe. `unwrapLongitudes` adds or subtracts whole turns so that consecutive longitudes never differ by more than 180° (… 179.5°, 180.5°, …). MapLibre draws coordinates beyond ±180° correctly. Markers and the camera use `nearestLongitude` to stay on the same copy of the world as the unwrapped line.

### 10.2 `line-progress` is not distance

The route is coloured with a MapLibre `line-gradient`: flown part, then remaining part. The gradient is driven by `line-progress`, the fraction of the line's length — but measured in **projected Web Mercator units**, not in kilometres. Mercator stretches lengths by `1 / cos φ`, so a kilometre at 52°N counts 1.6 times as much as a kilometre at the equator.

`lib/map/route-geometry.ts` therefore stores, for every vertex of the route, both the cumulative great-circle distance and the cumulative Mercator length:

```
x = λ / 360°
y = (1 − ln(tan(π/4 + φ/2)) / π) / 2
segment length = √(Δx² + Δy²)
```

`lineProgressAtKm` finds the segment containing a distance by binary search and interpolates linearly inside it.

| Share of the distance flown | 25 % | 50 % | 75 % |
|---|---|---|---|
| ZRH → JFK `line-progress` | 0.252 | 0.518 | 0.772 |
| ZRH → SIN `line-progress` | 0.298 | 0.564 | 0.792 |

Halfway to Singapore, a gradient stop at 0.5 would end the flown line several hundred kilometres behind the aircraft.

### 10.3 The gradient expression

```
["interpolate", ["linear"], ["line-progress"],
  0, start colour,  p, end colour,  p + 0.0005, transparent,  1, transparent]
```

MapLibre requires strictly increasing stops, hence the tiny step after `p`. The remaining route is a separate line layer underneath.

---

## 11. Cabin schedule — seat belts, service, rest and lighting

`lib/flight/cabin-schedule.ts` derives the crew panel's plan from the flight plan alone, so every crew panel shows the same schedule and seeking the simulation never changes it. The rules are plausible airline practice for a demonstration, not any operator's procedures.

### 11.1 The seat-belt sign

On during taxi, takeoff, approach and landing, and in the climb and descent below 10,000 ft above the higher of the two airports; off in between. The switching times are found by scanning the timeline in 20-second steps and refining every change by bisection to one second. The sign goes **off** at the first switch after takeoff and comes back **on** at the next one, in the descent.

### 11.2 The service window

```
from:  seat belts off + 5 min
to:    min(top of descent − 5 min,  seat belts on − 10 min)
```

### 11.3 What fits into the window

| Window W | Service |
|---|---|
| < 12 min | none |
| 12–70 min | one service (snack), up to 45 min |
| 70 min – 4 h | main meal for `min(75 min, 0.55 · W)`; duty-free for 15 min, 5 min after the meal, if W ≥ 2 h; a drinks round in the last 25 min if W ≥ 2.5 h |
| ≥ 4 h | main meal (105 min); duty-free from 5 to 30 min after the meal; a rest period from 10 min after the duty-free until 20 min before the pre-landing service, if it lasts at least an hour — split into two crew-rest shifts if it lasts two; a pre-landing meal in the last 60 min of the window |

The main meal suits the local time at the origin when the service starts: 04:00–10:30 breakfast, 10:30–15:30 lunch, from 17:30 dinner, otherwise a light meal. The pre-landing meal is breakfast if it starts between 04:00 and 10:30 at the destination, otherwise a light meal.

### 11.4 Checks and announcements

| Milestone | Time |
|---|---|
| Doors armed, cross-check | off-block − 1 min |
| Safety demonstration | off-block + 1 min |
| Cabin secure for takeoff | takeoff − 5 min |
| Seat belts off / on | as in §11.1 |
| Descent announcement | top of descent + 1 min |
| Cabin secure for landing | touchdown − 12 min, but not before top of descent + 2 min and not after touchdown − 3 min |
| Arrival announcement | touchdown + 1 min |
| Doors disarmed | on-block |

### 11.5 Cabin lighting

Boarding until off-block, *takeoff* until the seat belts go off, then *dining* during meals and the drinks round, *night* during the rest period, *wake-up* in the 20 minutes before the pre-landing meal and *cruise* otherwise; *landing* from the moment the seat belts come back on, *arrival* after touchdown.

### 11.6 Example: ZRH → JFK, off-block 13:40Z on 12 December

Times after the start of boarding (13:34Z):

| Time | Event |
|---|---|
| 0:05 | doors armed |
| 0:07 | safety demonstration |
| 0:13 | cabin secure for takeoff |
| 0:18 | takeoff |
| 0:23 | seat belts off |
| 0:28 – 2:13 | lunch |
| 2:18 – 2:43 | duty-free |
| 2:53 – 6:41 | rest, cabin dimmed; crew rest in two shifts (2:53 – 4:47, 4:47 – 6:41) |
| 7:01 – 8:01 | light meal before landing |
| 8:06 | top of descent, descent announcement a minute later |
| 8:17 | cabin secure for landing |
| 8:19 | seat belts on |
| 8:29 | touchdown |
| 8:35 | on-block, doors disarmed |

---

## 12. Navigation log — checkpoints on a great circle

### 12.1 Why every 10th meridian

Real flight plans follow airways and named waypoints. The simulation flies a pure great circle, so it has none. Its nav log (`lib/flight/nav-log.ts`) uses what long-haul flights over the oceans use in place of waypoints: **positions where the route crosses whole multiples of 10° of longitude** — or of latitude, on routes that run mainly north–south — plus the top of climb and the top of descent.

### 12.2 Meridians or parallels

```
east–west route  ⇔  |Δλ| · cos(φ_mid) ≥ |Δφ|
```

`Δλ` is the unwrapped longitude difference (§10.1), and the cosine converts it to degrees of arc at the route's mid-latitude, so the two extents are comparable. ZRH → JFK crosses meridians (0°, 10°W, …, 70°W); ZRH → JNB crosses parallels (40°N … 20°S); NRT → SFO crosses the antimeridian, and its log reads 150°E … 180° … 130°W.

### 12.3 Finding the crossings

The route is sampled at 720 points with unwrapped longitudes. Between two consecutive samples, every multiple of 10° in between is a crossing; its route fraction `f` is refined by 40 bisection steps on `interpolateGreatCircle`. A line that falls exactly on a sample is counted once. Checkpoints closer than 150 km to either airport are left out: they would only clutter departure and arrival.

### 12.4 When the aircraft gets there

Distance along the route only grows once the takeoff roll starts, so the time at a fix is a bisection over the airborne part of the timeline (`timeAtDistance`, to 0.5 s). The fix's altitude is then read from the profile (§7).

### 12.5 Names

Positions are named in degrees and minutes, the way latitude/longitude points are written in ICAO flight plans (there without the space): 52°27′N 20°00′W becomes `5227N 02000W`.

### 12.6 Example: ZRH → JFK

| Fix | Distance | Time after boarding start | Altitude |
|---|---|---|---|
| LSZH | 0 km | 0:18 | 1,417 ft |
| T/C | 252 km | 0:43 | FL380 |
| 4950N 00000E | 681 km | 1:15 | FL380 |
| 5136N 01000W | 1,411 km | 2:11 | FL380 |
| 5227N 02000W | 2,101 km | 3:03 | FL380 |
| 5226N 03000W | 2,778 km | 3:54 | FL380 |
| 5134N 04000W | 3,469 km | 4:47 | FL380 |
| 4946N 05000W | 4,201 km | 5:42 | FL380 |
| 4653N 06000W | 5,006 km | 6:43 | FL380 |
| 4239N 07000W | 5,924 km | 7:53 | FL380 |
| T/D | 6,096 km | 8:06 | FL380 |
| KJFK | 6,310 km | 8:29 | 13 ft |

The latitudes show the great circle's northward bulge from §4: the route peaks at about 52.5°N between 20°W and 30°W, although both airports lie further south.

### 12.7 Vertical profile

`verticalProfile` samples every leg of the profile at eight points from the takeoff roll to touchdown, giving altitude over distance for the cockpit companion's vertical situation display. Because every leg boundary is a sample, the corners at the top of climb and the top of descent stay sharp.

> **Disclaimer — demonstration only.** The nav log, the profile and every number in §7–§12 are simulated for a moving-map prototype. They are not flight-planning or navigation data and must not be used for any operational purpose.
