import type { Metadata } from "next";
import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  ArrowRight,
  Clock,
  FlaskConical,
  Gauge,
  Layers,
  Monitor,
  Route,
  SlidersHorizontal,
  Sun,
  TriangleAlert,
  Users,
  WifiOff,
} from "lucide-react";
import { Disclaimer, MAP_CREDITS } from "@/components/shared/disclaimer";
import { BrandMark } from "@/components/shared/icons";
import { BRAND } from "@/lib/brand";
import cabinShot from "@/public/screenshots/cabin.jpg";
import cabinGlobeShot from "@/public/screenshots/cabin-globe.jpg";
import crewShot from "@/public/screenshots/crew.jpg";
import cockpitShot from "@/public/screenshots/cockpit.jpg";
import controlShot from "@/public/screenshots/control.jpg";

export const metadata: Metadata = {
  title: "About",
  description: `What ${BRAND.productName} is, how its simulated flight works and where its map data comes from.`,
};

interface View {
  href: string;
  title: string;
  audience: string;
  Icon: LucideIcon;
  image: StaticImageData;
  imageAlt: string;
  text: string;
  points: string[];
  note?: string;
}

const VIEWS: View[] = [
  {
    href: "/",
    title: "Cabin display",
    audience: "Passengers",
    Icon: Monitor,
    image: cabinGlobeShot,
    imageAlt: "Cabin display in German: the globe camera over the Atlantic, with altitude, speed and outside temperature",
    text: "A full-screen 3D globe with the real day and night, city lights after dark and the route drawn as the aircraft flies it.",
    points: [
      "Six camera views and an automatic tour",
      "Flight facts in German, French, Italian and English",
      "Metric or imperial units",
      "Welcome, boarding and arrival screens",
    ],
  },
  {
    href: "/crew",
    title: "Crew panel",
    audience: "Cabin crew",
    Icon: Users,
    image: crewShot,
    imageAlt: "Crew panel: lunch service in progress, seat belts off, and the flight timeline with service, crew rest and cabin lighting",
    text: "The flight from the cabin's point of view: when the seat-belt sign goes off, when to serve, when to rest and when to prepare for landing.",
    points: [
      "Service plan matched to flight length and local time",
      "Crew rest, cabin lighting and PA reminders on one timeline",
      "Seat-belt sign, top-of-descent and landing countdowns",
      "Clocks at origin and destination",
    ],
  },
  {
    href: "/cockpit",
    title: "Cockpit companion",
    audience: "Flight deck · demonstration only",
    Icon: Gauge,
    image: cockpitShot,
    imageAlt: "Cockpit companion during the descent into New York: track-up 3D map, flight data and vertical profile",
    text: "An EFB-style companion screen in the B612 cockpit typeface, with a north-up or track-up map and the numbers pilots look for.",
    points: [
      "Nav log with checkpoints, top of climb and top of descent",
      "Vertical profile with daylight along the route",
      "IAS, Mach, SAT and TAT from the standard atmosphere",
      "OUT, OFF, ON and IN times with night time for the logbook",
    ],
    note: BRAND.cockpitDisclaimer,
  },
  {
    href: "/control",
    title: "Flight control",
    audience: "Demo operator",
    Icon: SlidersHorizontal,
    image: controlShot,
    imageAlt: "Flight control: airport pickers, featured routes, the live route on the globe and the flight timeline",
    text: "Plan a flight between any two of about 1,400 airports, preview the route and briefing, then start it. Every open display follows.",
    points: [
      "Departure now or at a chosen local time",
      "Aircraft type chosen by distance, from A220 to 777",
      "Simulation speed from 1× to 600×",
      "Pause, scrub or jump to any moment of the flight",
    ],
  },
];

const STEPS: { Icon: LucideIcon; title: string; text: string }[] = [
  {
    Icon: Route,
    title: "A flight plan, not a data feed",
    text: "Origin, destination and departure time are all it takes. The planner picks a fitting aircraft, flies the great circle between the two airports and builds a climb, cruise and descent profile from that aircraft's performance. No live flight data is used.",
  },
  {
    Icon: Clock,
    title: "Deterministic simulation",
    text: "Position, altitude, speeds, the sun and the cabin schedule are pure functions of the plan and the elapsed time. Jump to any moment of the flight and every screen shows exactly the same picture.",
  },
  {
    Icon: Layers,
    title: "One source of truth",
    text: "A single simulation engine writes the shared flight state; the displays only read it. Screens in other tabs or windows stay in sync through the browser's BroadcastChannel.",
  },
  {
    Icon: Sun,
    title: "Physics where it shows",
    text: "The ISA standard atmosphere gives outside temperature and airspeeds. The solar position lights the globe and times sunrise and sunset as seen from cruising altitude, and IANA time zones give every local time.",
  },
  {
    Icon: WifiOff,
    title: "Fully offline",
    text: "Imagery, geodata, airports and fonts ship with the app. There is no tile server, no API key and nothing to download, so a cabin without internet still gets a complete map.",
  },
  {
    Icon: FlaskConical,
    title: "Checked against known values",
    text: "Over 200 unit tests check distances, bearings, the standard atmosphere, the sun, time zones and the cabin schedule against known values. The formulas are documented in docs/math.md.",
  },
];

const FACTS: { value: string; label: string }[] = [
  { value: "≈1,400", label: "airports to fly between" },
  { value: "3", label: "audiences, one flight" },
  { value: "4", label: "cabin languages" },
  { value: "0", label: "external services" },
];

const CREDITS: { what: string; who: string; license: string }[] = [
  {
    what: "Day and night imagery",
    who: "NASA Visible Earth and NASA Earth Observatory (Blue Marble, Black Marble)",
    license: "Public domain",
  },
  { what: "Land, borders, lakes, places, labels", who: "Natural Earth", license: "Public domain" },
  { what: "Airports", who: "OurAirports", license: "Public domain" },
  { what: "Airport time zones", who: "mwgg/Airports", license: "MIT" },
  { what: "Map rendering", who: "MapLibre GL JS", license: "BSD 3-Clause" },
  { what: "Typefaces", who: "Inter; B612 by Airbus and Intactile", license: "SIL Open Font License 1.1" },
];

const NAV: { href: string; label: string }[] = [
  { href: "/", label: "Cabin" },
  { href: "/crew", label: "Crew" },
  { href: "/cockpit", label: "Cockpit" },
  { href: "/control", label: "Control" },
];

function SectionTitle({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <div className="mb-6">
      <div className="text-[11px] font-semibold tracking-[0.2em] text-accent uppercase">{eyebrow}</div>
      <h2 className="mt-2 text-2xl font-light sm:text-3xl">{title}</h2>
    </div>
  );
}

function ViewCard({ view }: { view: View }) {
  const { Icon } = view;
  return (
    <Link
      href={view.href}
      className="group flex flex-col overflow-hidden rounded-2xl bg-white/[0.04] ring-1 ring-white/10 transition hover:bg-white/[0.07] hover:ring-white/20"
    >
      <div className="relative aspect-[16/9] overflow-hidden border-b border-white/10 bg-black">
        <Image
          src={view.image}
          alt={view.imageAlt}
          placeholder="blur"
          sizes="(min-width: 1152px) 560px, (min-width: 768px) 50vw, 100vw"
          className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.02]"
        />
      </div>
      <div className="flex flex-1 flex-col p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-white/[0.06] ring-1 ring-white/10">
              <Icon className="size-5 text-white/80" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-lg leading-tight">{view.title}</h3>
              <div className="text-xs text-white/50">{view.audience}</div>
            </div>
          </div>
          <span className="flex items-center gap-1 font-mono text-xs text-white/40 transition group-hover:text-white/80">
            {view.href}
            <ArrowRight className="size-3.5 transition group-hover:translate-x-0.5" aria-hidden="true" />
          </span>
        </div>
        <p className="mt-4 text-sm leading-relaxed text-white/70">{view.text}</p>
        <ul className="mt-4 space-y-1.5 text-sm text-white/60">
          {view.points.map((point) => (
            <li key={point} className="flex gap-2.5">
              <span className="mt-2 size-1 shrink-0 rounded-full bg-accent" aria-hidden="true" />
              {point}
            </li>
          ))}
        </ul>
        {view.note && (
          <p className="mt-5 flex gap-2 rounded-lg bg-avionics-amber/10 px-3 py-2 text-xs leading-relaxed text-avionics-amber ring-1 ring-avionics-amber/25">
            <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
            {view.note}
          </p>
        )}
      </div>
    </Link>
  );
}

export default function AboutPage() {
  return (
    <main className="min-h-screen overflow-x-clip bg-[radial-gradient(ellipse_at_top,#0d1a33_0%,#03050a_60%)] text-white">
      <header className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-5 lg:px-10">
        <Link href="/" className="flex items-center gap-3">
          <BrandMark className="size-9" />
          <div>
            <div className="text-lg leading-tight font-light">{BRAND.productName}</div>
            <div className="text-[11px] tracking-[0.2em] text-white/45 uppercase">About</div>
          </div>
        </Link>
        <nav className="flex flex-wrap items-center gap-1 text-sm" aria-label="Displays">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} className="rounded-full px-3 py-1.5 text-white/60 transition hover:bg-white/10 hover:text-white">
              {item.label}
            </Link>
          ))}
        </nav>
      </header>

      <div className="mx-auto max-w-6xl space-y-20 px-6 pt-10 pb-16 lg:px-10">
        <section>
          <div className="text-[11px] font-semibold tracking-[0.2em] text-white/45 uppercase">
            {BRAND.productTagline} · conceptual prototype
          </div>
          <h1 className="mt-4 max-w-3xl text-4xl leading-[1.1] font-light text-balance sm:text-5xl">
            One flight. Every screen on board.
          </h1>
          <p className="mt-6 max-w-2xl text-lg leading-relaxed text-white/70">
            A modern moving map for the whole aircraft: a 3D globe with real day and night for passengers, a service
            and cabin timeline for the crew, and an EFB-style companion for the flight deck. All of them show the same
            simulated flight, run in the browser and work without an internet connection.
          </p>
          <div className="mt-8 flex flex-wrap gap-3 text-sm">
            <Link
              href="/control"
              className="rounded-full bg-accent px-5 py-2.5 font-semibold text-white shadow-lg shadow-accent/30 transition hover:bg-accent-soft"
            >
              Plan a flight
            </Link>
            <Link
              href="/"
              className="rounded-full bg-white/10 px-5 py-2.5 text-white/85 ring-1 ring-white/15 transition hover:bg-white/15"
            >
              Open the cabin display
            </Link>
          </div>
          <figure className="mt-12">
            <div className="relative">
              <div
                className="pointer-events-none absolute -inset-x-10 -top-10 bottom-0 bg-[radial-gradient(ellipse_at_center,rgba(229,32,46,0.16),transparent_65%)] blur-2xl"
                aria-hidden="true"
              />
              <Image
                src={cabinShot}
                alt="Cabin display in German: flight LX 184 from Zurich to New York over the North Atlantic, with Europe already at night"
                placeholder="blur"
                loading="eager"
                fetchPriority="high"
                sizes="(min-width: 1152px) 1072px, 100vw"
                className="relative w-full rounded-2xl shadow-2xl shadow-black/60 ring-1 ring-white/15"
              />
            </div>
            <figcaption className="mt-3 text-xs text-white/45">
              Cabin display, simulated flight Zurich → New York: Europe is already dark while the aircraft still flies in
              daylight over the North Atlantic.
            </figcaption>
          </figure>
          <dl className="mt-10 grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-white/10 ring-1 ring-white/10 sm:grid-cols-4">
            {FACTS.map((fact) => (
              <div key={fact.label} className="bg-[#060b16] px-5 py-4">
                <dt className="sr-only">{fact.label}</dt>
                <dd>
                  <div className="text-3xl font-light tabular-nums">{fact.value}</div>
                  <div className="mt-1 text-xs text-white/50">{fact.label}</div>
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section>
          <SectionTitle eyebrow="The displays" title="Three audiences, one source of truth" />
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {VIEWS.map((view) => (
              <ViewCard key={view.href} view={view} />
            ))}
          </div>
          <p className="mt-5 text-sm text-white/50">
            Tip: open the flight control and one or more displays in separate windows. Start a flight and they all
            move together.
          </p>
        </section>

        <section>
          <SectionTitle eyebrow="Under the hood" title="How the simulated flight works" />
          <ol className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {STEPS.map(({ Icon, title, text }, index) => (
              <li key={title} className="rounded-2xl bg-white/[0.03] p-6 ring-1 ring-white/10">
                <div className="flex items-center gap-3">
                  <span className="font-mono text-xs text-white/35">{String(index + 1).padStart(2, "0")}</span>
                  <Icon className="size-4 text-accent" aria-hidden="true" />
                </div>
                <h3 className="mt-3 text-base">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-white/60">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section>
          <SectionTitle eyebrow="Data and credits" title="Open data, shipped with the app" />
          <div className="overflow-hidden rounded-2xl ring-1 ring-white/10">
            <table className="w-full text-left text-sm">
              <thead className="bg-white/[0.04] text-[11px] tracking-[0.14em] text-white/45 uppercase">
                <tr>
                  <th scope="col" className="px-5 py-3 font-semibold">
                    What
                  </th>
                  <th scope="col" className="px-5 py-3 font-semibold">
                    Source
                  </th>
                  <th scope="col" className="hidden px-5 py-3 font-semibold sm:table-cell">
                    License
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {CREDITS.map((credit) => (
                  <tr key={credit.what}>
                    <td className="px-5 py-3 align-top text-white/80">{credit.what}</td>
                    <td className="px-5 py-3 align-top text-white/60">
                      {credit.who}
                      <div className="mt-0.5 text-xs text-white/40 sm:hidden">{credit.license}</div>
                    </td>
                    <td className="hidden px-5 py-3 align-top text-white/50 sm:table-cell">{credit.license}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-4 text-sm text-white/50">
            Built with Next.js, React, TypeScript, Tailwind CSS, Zustand and Framer Motion. The full list of sources,
            with download and rebuild instructions, is in <span className="font-mono text-white/70">docs/data-sources.md</span>.
          </p>
        </section>

        <section aria-labelledby="disclaimer-title" className="rounded-2xl bg-white/[0.03] p-6 ring-1 ring-white/10 sm:p-8">
          <h2 id="disclaimer-title" className="text-xl font-light">
            Disclaimer
          </h2>
          <div className="mt-4 space-y-3 text-sm leading-relaxed text-white/70">
            <p className="text-white">{BRAND.disclaimer}</p>
            <p>
              It is a non-commercial design study. It uses no logos, trademarks or livery of any airline — only a red
              accent and clean typography. Flight numbers, schedules, service plans and every figure shown are simulated
              and must not be used for navigation or any operational purpose.
            </p>
            <p className="flex gap-2 text-avionics-amber">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>Cockpit companion: {BRAND.cockpitDisclaimer}</span>
            </p>
          </div>
        </section>
      </div>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 pb-6 text-[11px] text-white/35 lg:px-10">
        <Disclaimer />
        <span>{MAP_CREDITS}</span>
      </footer>
    </main>
  );
}
