// The exhibit. It builds the table, then does a handful of things for as long as the page is open:
// keeps Las Vegas time, lets a visitor move over the model and choose a place to read about, and
// draws the aircraft that are really in the valley's sky. Nothing on the table can be built, moved or
// removed: it is there to be looked at.

import { SITE } from '@/content/about';
import { PLACE, PLACES, TOUR, type Place } from '@/content/places';
import { AIRLINES, airlineOf } from '@/air/airlines';
import { createFeed, type Feed } from '@/air/opensky';
import { simulate } from '@/air/simulate';
import { createTracks } from '@/air/tracks';
import { createTraffic, type Shown } from '@/air/traffic';
import type { CameraPose } from '@/engine/camera';
import { panPose, turnBetween, ZOOM_SPAN } from '@/engine/camera';
import { INPUT } from '@/engine/gestures';
import { LOOK } from '@/engine/look';
import type { Vec3 } from '@/engine/mat4';
import { createPicker } from '@/engine/pick';
import { attachPointer } from '@/engine/pointer';
import { createGovernor, deviceLevel, startLevel } from '@/engine/quality';
import { createStage } from '@/engine/stage';
import { createView } from '@/engine/view';
import { createSkyClock } from '@/sky/clock';
import { vegasClock, vegasTimeText } from '@/sky/vegasTime';
import { statusOf, type TableTime } from '@/vegas/shows';
import { MAP, inRing } from '@/vegas/data/map';
import { CITY, toWorld } from '@/vegas/geo';
import type { Landmark, Landmarks } from '@/vegas/landmarks';
import { buildDiorama, CAMERA_LIMITS, TABLE } from '@/vegas/scene';
import { createChrome } from '@/ui/chrome';
import { createLabels, type LabelSpec } from '@/ui/labels';
import { createPanel, type AircraftCard } from '@/ui/panel';
import { createAbout, createPlacesList } from '@/ui/sheets';
import { createTimeControl } from '@/ui/timebar';
import { CONFIG, KIOSK_RESET, PREVIEW_RETURN } from './config';

/**
 * The view is isometric, as a city game's is: 45 degrees down, with the streets running corner to
 * corner of the page. It turns, but only by quarter turns, so that at rest it is always one of four
 * such views (a drag may turn it freely; let go, it settles on the nearest).
 */
const ISO = { yaw: 45, pitch: 45 } as const;
/** The nearest of the four views to a bearing. */
const quarter = (yaw: number): number => ISO.yaw + Math.round((yaw - ISO.yaw) / 90) * 90;
/** The opening view: the Strip from the south-east. */
const HERO: CameraPose = { yaw: ISO.yaw, pitch: ISO.pitch, zoom: ZOOM_SPAN / 14, target: [-15.6, 0.6, 5.2] };
/** Where the opening glide starts: the whole valley from high up. */
const AERIAL: CameraPose = { yaw: ISO.yaw, pitch: ISO.pitch, zoom: ZOOM_SPAN / 150, target: [-4, 0, 2] };

/** A place as it stands on the table. */
interface Spot {
  place: Place;
  landmark: Landmark | null;
  /** Where its name points. */
  anchor: Vec3;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const nextFrame = (): Promise<void> =>
  new Promise((resolve) => {
    // (A hidden tab is given no frames: the build must not wait for one for ever.)
    const timer = window.setTimeout(resolve, 80);
    requestAnimationFrame(() => {
      window.clearTimeout(timer);
      resolve();
    });
  });

const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const KIND_NAME: Record<string, string> = { airliner: 'Airliner', widebody: 'Wide-body airliner', regional: 'Regional jet', bizjet: 'Business jet', light: 'Light aircraft', helicopter: 'Helicopter' };
const round = (v: number, to: number): string => (Math.round(v / to) * to).toLocaleString('en-US');

/** What the panel says about an aircraft. */
function aircraftCard(a: Shown, lagSeconds: number, gone: boolean): AircraftCard {
  const s = a.state;
  const airline = s.operator ? AIRLINES[s.operator] : airlineOf(s.callsign);
  const feet = a.heightM * 3.28084, knots = a.speed * 1.94384, fpm = a.climb * 196.85;
  const dir = COMPASS[Math.round((((a.heading % 360) + 360) % 360) / 22.5) % 16]!;
  const doing = gone
    ? 'It has left the picture.'
    : s.role
      ? s.role
      : a.onGround
        ? 'On the ground at Harry Reid International'
        : a.climb < -2 && a.heightM < 3200
          ? 'Descending toward Las Vegas'
          : a.climb > 2
            ? 'Climbing away from the valley'
            : 'Passing over the valley';
  const rows: [string, string][] = [
    ['Height above the airport', a.onGround ? 'On the ground' : `${round(feet, 25)} ft · ${round(a.heightM, 5)} m`],
    ['Speed over the ground', `${round(knots, 1)} kt · ${round(a.speed * 3.6, 1)} km/h`],
    ['Heading', `${Math.round(((a.heading % 360) + 360) % 360)}° ${dir}`],
    ['Climb', a.onGround || Math.abs(fpm) < 100 ? 'Level' : `${fpm > 0 ? '+' : '−'}${round(Math.abs(fpm), 50)} ft/min`],
    ['Kind', KIND_NAME[a.kind] ?? 'Aircraft'],
    [s.simulated ? 'Source' : 'Registered in', s.simulated ? 'Simulation' : (s.country ?? 'Unknown')],
  ];
  return {
    title: s.callsign ?? (s.simulated ? (airline?.name ?? 'Aircraft') : 'Unidentified aircraft'),
    operator: s.simulated ? 'An illustrative flight, not a real one' : airline ? `${airline.name} · ${airline.country}` : s.callsign ? 'Operator not on the exhibit’s list' : 'No callsign broadcast',
    simulated: !!s.simulated,
    doing,
    rows,
    note: s.simulated
      ? 'The live feed cannot be reached at the moment, so the table is showing a pattern of typical traffic instead. No real flight is shown.'
      : `This position was broadcast by the aircraft itself (ADS‑B) and gathered by the volunteers of the OpenSky Network. The table draws it about ${Math.max(5, Math.round(lagSeconds / 5) * 5)} seconds behind real time.`,
    gone,
  };
}

/** Shows that the page cannot run here, in place of the progress line. */
function fail(message: string): void {
  const what = document.getElementById('veil-what');
  if (what) {
    what.textContent = message;
    what.classList.add('veil-fail');
  }
  document.querySelector('.veil-bar')?.setAttribute('hidden', '');
}

export async function start(): Promise<void> {
  const canvas = document.getElementById('stage') as HTMLCanvasElement;
  const ui = document.getElementById('ui') as HTMLElement;
  const veil = document.getElementById('veil') as HTMLElement;
  const veilBar = document.getElementById('veil-bar') as HTMLElement;
  const veilWhat = document.getElementById('veil-what') as HTMLElement;
  const root = document.documentElement;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const touch = window.matchMedia('(pointer: coarse)').matches;
  const phone = (): boolean => window.matchMedia('(max-width: 720px)').matches;

  // The page wears the hour from its first moment, before anything is drawn.
  const clock = createSkyClock();
  if (CONFIG.hour !== null) clock.preview(CONFIG.hour);
  let moment = clock.update(Date.now());
  const wear = (): void => {
    const theme = moment.sky.night > 0.45 ? 'night' : 'day';
    if (root.dataset.theme !== theme) root.dataset.theme = theme;
  };
  wear();

  // ── the view
  const given = CONFIG.camera;
  const custom = given.span !== null || given.x !== null || given.yaw !== null;
  // (Held upright, a phone shows a tall slice of the table: the opening view comes a little closer.)
  const hero: CameraPose = window.innerHeight > window.innerWidth * 1.2 ? { ...HERO, zoom: ZOOM_SPAN / 13, target: [-17, 0.6, 6.4] } : HERO;
  const wanted: CameraPose = custom
    ? { yaw: given.yaw ?? HERO.yaw, pitch: given.pitch ?? HERO.pitch, zoom: given.span ? ZOOM_SPAN / given.span : HERO.zoom, target: [given.x ?? HERO.target[0], 0.6, given.z ?? HERO.target[2]] }
    : hero;
  const intro = CONFIG.intro && !reduced && !custom && !CONFIG.place;
  let view: ReturnType<typeof createView>;
  try {
    // One pixel of the drawing is as many screen pixels as make the page about seven hundred of them
    // across: one on a phone, two on a laptop, three on a very wide screen.
    LOOK.pixel = CONFIG.pixel ?? Math.min(3, Math.max(1, Math.round((window.innerWidth / 700) * 2) / 2));
    view = createView(canvas, { ...TABLE, pose: intro ? AERIAL : wanted, ...(CONFIG.pixelRatio !== null ? { pixelRatio: CONFIG.pixelRatio } : { pixel: LOOK.pixel }) });
  } catch (e) {
    console.error(e);
    fail('This exhibit needs WebGL 2, which this browser or device does not offer. Please try a current version of Chrome, Edge, Firefox or Safari.');
    return;
  }
  const resize = (): void => view.resize(window.innerWidth, window.innerHeight);
  window.addEventListener('resize', resize);
  resize();

  // ── the table, built a piece at a time so the line on the opening page moves
  const stage = createStage(view, TABLE.ground, touch ? 512 : 640);
  const month = moment.clock.month;
  const steps = buildDiorama(stage, {
    snow: month >= 11 || month <= 4,
    progress(done, what) {
      veilBar.style.width = `${Math.round(done * 100)}%`;
      veilWhat.textContent = done >= 1 ? '' : `Drawing ${what}…`;
    },
  });
  let landmarks: Landmarks;
  for (;;) {
    const s = steps.next();
    if (s.done) {
      landmarks = s.value;
      break;
    }
    await nextFrame();
  }
  await view.ready;

  // ── the places
  const spots = new Map<string, Spot>();
  for (const place of PLACES) {
    const landmark = landmarks.byId.get(place.id) ?? null;
    let anchor: Vec3;
    if (landmark) anchor = [landmark.crown[0], landmark.crown[1] + 0.1, landmark.crown[2]];
    else if (place.site) {
      const [x, z] = place.site.world ?? toWorld(place.site.lat ?? 0, place.site.lon ?? 0);
      anchor = [x, place.site.height ?? 0.5, z];
    } else continue;
    spots.set(place.id, { place, landmark, anchor });
  }
  const tour = TOUR.filter((id) => spots.has(id));
  const specs: LabelSpec[] = [...spots.values()].map((s) => ({ id: s.place.id, text: s.place.short ?? s.place.name, rank: s.place.rank, style: s.landmark ? 'place' : 'area', anchor: s.anchor }));
  const picker = createPicker(landmarks.list.filter((l) => spots.has(l.id)).map((l) => ({ what: l.id, pieces: l.pick })));

  /** The ground that belongs to a district, the airport or a range of mountains, for a click that lands on no landmark. */
  const regions: { id: string; has(x: number, z: number): boolean }[] = [];
  for (const s of spots.values()) {
    const r = s.place.site?.region;
    if (!r) continue;
    if (r === 'airfield') regions.push({ id: s.place.id, has: (x, z) => inRing(MAP.airport.field, x, z) });
    else if (r === 'west') regions.push({ id: s.place.id, has: (x) => x < CITY.minX });
    else if (r === 'east') regions.push({ id: s.place.id, has: (x) => x > CITY.maxX });
    else if (r === 'north') regions.push({ id: s.place.id, has: (_x, z) => z < CITY.minZ });
    else if (r === 'south') regions.push({ id: s.place.id, has: (_x, z) => z > CITY.maxZ });
    else {
      const [x0, z0] = toWorld(r.north, r.west), [x1, z1] = toWorld(r.south, r.east);
      regions.push({ id: s.place.id, has: (x, z) => x >= x0 && x <= x1 && z >= z0 && z <= z1 });
    }
  }
  // (The airport before the districts, the small districts before the Strip, the mountains last.)
  const order = (id: string): number => (id === 'airport' ? 0 : id === 'the-strip' ? 2 : PLACE.get(id)?.kind === 'nature' ? 3 : 1);
  regions.sort((a, b) => order(a.id) - order(b.id));

  // ── the interface
  let chosen: { kind: 'place' | 'aircraft'; id: string } | null = null;
  let hovered: { kind: 'place' | 'aircraft'; id: string } | null = null;
  let lastTouch = performance.now();
  let previewTouched = 0;
  /** The aircraft the camera is keeping in view (it lets go when the visitor slides the map). */
  let following: string | null = null;

  const labels = createLabels(ui, specs);
  labels.setVisible(CONFIG.labels);
  const about = createAbout(document.body, { kiosk: CONFIG.kiosk });
  const places = createPlacesList(ui, [...spots.values()].map((s) => s.place), (id) => {
    places.close();
    choosePlace(id, true);
  });
  const chrome = createChrome(ui, {
    places: () => places.toggle(),
    about: () => about.open(),
    labels() {
      labels.setVisible(!labels.visible());
      chrome.setLabels(labels.visible());
    },
    zoom: (f) => view.zoomBy(f),
    home: () => goHome(),
    turn: () => turnBy(90),
    aircraft: () => about.open('aircraft'),
    share: () => void copyLink(),
    picture() {
      pictureWanted = true;
    },
  }, { kiosk: CONFIG.kiosk, touch });
  chrome.setLabels(labels.visible());
  const panel = createPanel(ui, {
    close: () => clearChoice(),
    step(by) {
      if (chosen?.kind !== 'place') return;
      const i = tour.indexOf(chosen.id);
      choosePlace(tour[(i + by + tour.length) % tour.length]!, true);
    },
    locate() {
      if (chosen?.kind === 'place') flyTo(chosen.id);
      else if (chosen?.kind === 'aircraft') following = chosen.id;
    },
  });
  const time = createTimeControl(ui, {
    preview(hours) {
      clock.preview(hours);
      previewTouched = performance.now();
    },
  });

  // ── choosing
  /** How much of the page the open panel covers: what is chosen is framed in the rest. */
  const insets = (): { left: number; top: number; right: number; bottom: number } => {
    if (phone()) return { left: 0, top: 60, right: 0, bottom: window.innerHeight * 0.58 };
    return { left: 0, top: 64, right: Math.min(392, window.innerWidth - 28) + 28, bottom: 0 };
  };
  const poseFor = (spot: Spot): CameraPose => {
    const w = window.innerWidth, h = window.innerHeight, small = Math.min(w, h);
    const inset = insets();
    const freeW = Math.max(160, w - inset.left - inset.right), freeH = Math.max(160, h - inset.top - inset.bottom);
    const now = view.getCamera();
    const v = spot.place.view ?? {};
    let pose: CameraPose;
    if (spot.landmark) {
      const b = spot.landmark.bounds;
      const cx = (b.min[0] + b.max[0]) / 2, cz = (b.min[2] + b.max[2]) / 2, top = b.max[1];
      const r = Math.hypot(b.max[0] - b.min[0], b.max[2] - b.min[2]) / 2;
      const pitch = ISO.pitch, rad = (pitch * Math.PI) / 180;
      const need = Math.max((2.5 * r * small) / freeW, ((top * Math.cos(rad) + 2 * r * Math.sin(rad)) * 1.35 * small) / freeH);
      // Of the four views, the one that looks most squarely at its front; or, if that is the one
      // behind it, the view already on the page.
      const front = quarter(180 - bearingOf(spot.landmark));
      const yaw = Math.abs(turnBetween(now.yaw, front)) > 135 ? quarter(now.yaw) : front;
      pose = { yaw, pitch, zoom: ZOOM_SPAN / clamp(v.span ?? need, 5.5, 36), target: [cx, top * 0.34, cz] };
    } else {
      const site = spot.place.site!;
      const [x, z] = site.look ? toWorld(site.look.lat, site.look.lon) : [spot.anchor[0], spot.anchor[2]];
      const span = clamp(((v.span ?? site.span) * small) / Math.min(freeW, freeH), 6, CAMERA_LIMITS.maxSpan);
      pose = { yaw: quarter(now.yaw), pitch: ISO.pitch, zoom: ZOOM_SPAN / span, target: [x, 0.5, z] };
    }
    // Slide it into the middle of what the panel leaves free.
    return panPose(pose, (inset.left - inset.right) / 2, (inset.top - inset.bottom) / 2, w, h, CAMERA_LIMITS);
  };
  const flyTo = (id: string): void => {
    const spot = spots.get(id);
    if (!spot) return;
    const pose = poseFor(spot);
    // (A page whose own time stands still, for a photograph, cannot glide: it cuts.)
    if (reduced || CONFIG.still !== null) view.setCamera(pose);
    else view.glideTo(pose);
  };
  const setHash = (id: string | null): void => {
    try {
      history.replaceState(null, '', id ? `#${encodeURIComponent(id)}` : location.pathname + location.search);
    } catch {
      // (Some embedded browsers forbid it; the address simply stays as it was.)
    }
  };
  function choosePlace(id: string, fly: boolean, fromKeyboard = false): void {
    const spot = spots.get(id);
    if (!spot) return;
    chosen = { kind: 'place', id };
    following = null;
    traffic.highlight(null);
    chrome.hideTag();
    const i = tour.indexOf(id);
    const name = (k: number): string => {
      const p = spots.get(tour[(i + k + tour.length) % tour.length]!)!.place;
      return p.short ?? p.name;
    };
    panel.showPlace(spot.place, { index: Math.max(0, i), total: tour.length, prev: name(-1), next: name(1) });
    root.classList.add('panel-open');
    places.setCurrent(id);
    setHash(id);
    time.close();
    if (fly) flyTo(id);
    if (fromKeyboard) panel.focus();
  }
  function chooseAircraft(id: string): void {
    const a = traffic.get(id);
    if (!a) return;
    chosen = { kind: 'aircraft', id };
    following = id;
    traffic.highlight(id);
    panel.showAircraft(aircraftCard(a, tracks.lag(), false));
    root.classList.add('panel-open');
    places.setCurrent(null);
    setHash(null);
    time.close();
  }
  function clearChoice(): void {
    if (!chosen) return;
    chosen = null;
    following = null;
    traffic.highlight(null);
    chrome.hideTag();
    panel.hide();
    root.classList.remove('panel-open');
    places.setCurrent(null);
    setHash(null);
  }
  /** Turns the view by a quarter turn (or back to the nearest of the four views, with 0). */
  function turnBy(degrees: number): void {
    const to = quarter(view.getCamera().yaw) + degrees;
    if (reduced) view.setCamera({ yaw: to, pitch: ISO.pitch });
    else view.glideTo({ yaw: to, pitch: ISO.pitch }, 0.7);
  }
  function goHome(): void {
    clearChoice();
    if (reduced) view.setCamera(hero);
    else view.glideTo(hero, 2.2);
  }

  // ── the pointer
  /** What is under a point of the page: an aircraft, a name, a landmark, or a district's ground. */
  const under = (x: number, y: number, slop: number): { kind: 'place' | 'aircraft'; id: string } | null => {
    let best: Shown | null = null, near = Infinity;
    const scale = view.scale();
    for (const a of traffic.shown()) {
      const [sx, sy] = view.worldToScreen([a.x, a.y, a.z]);
      const d = Math.hypot(sx - x, sy - y);
      if (d < Math.max(slop + 8, (a.size * scale) / 2 + slop) && d < near) {
        near = d;
        best = a;
      }
    }
    if (best) return { kind: 'aircraft', id: best.id };
    const named = labels.hit(x, y);
    if (named) return { kind: 'place', id: named };
    const ray = view.screenToRay(x, y);
    const hit = picker.pick(ray.origin, ray.dir);
    if (hit) return { kind: 'place', id: hit.what };
    return null;
  };
  const groundUnder = (x: number, y: number): string | null => {
    const ray = view.screenToRay(x, y);
    if (ray.dir[1] >= -1e-4) return null;
    const t = -ray.origin[1] / ray.dir[1];
    const gx = ray.origin[0] + ray.dir[0] * t, gz = ray.origin[2] + ray.dir[2] * t;
    return regions.find((r) => r.has(gx, gz))?.id ?? null;
  };
  const touched = (): void => {
    lastTouch = performance.now();
    feed?.touched(Date.now());
    chrome.dismissHint();
  };
  let pointer: { x: number; y: number } | null = null, pointerMoved = false;
  attachPointer(canvas, {
    tap(x, y, type) {
      touched();
      if (places.isOpen()) places.close();
      const what = under(x, y, type === 'touch' ? 14 : 3);
      if (what?.kind === 'aircraft') return chooseAircraft(what.id);
      if (what) return choosePlace(what.id, true);
      const region = groundUnder(x, y);
      // On open ground: a district's own ground chooses the district, unless something is already
      // open, when a click on nothing simply closes it.
      if (chosen) clearChoice();
      else if (region && view.scale() < 26) choosePlace(region, true);
      time.close();
    },
    orbit: (dx) => {
      // (Round, but not up or down: the view keeps its 45 degrees.)
      touched();
      view.orbit(-dx * INPUT.orbitYaw, 0);
    },
    pan: (dx, dy) => {
      touched();
      following = null;
      view.pan(dx, dy);
    },
    zoom: (f, x, y) => {
      touched();
      view.zoomBy(f, x, y);
    },
    twist: (deg, x, y) => {
      touched();
      view.twist(deg, x, y);
    },
    hover(x, y) {
      pointer = { x, y };
      pointerMoved = true;
    },
    hoverEnd() {
      pointer = null;
      pointerMoved = true;
    },
    dragging(on) {
      canvas.classList.toggle('dragging', on);
      // Let go of a turn, and the view settles on the nearest of its four.
      if (!on && Math.abs(turnBetween(view.getCamera().yaw, quarter(view.getCamera().yaw))) > 0.01) turnBy(0);
    },
  });

  // ── the keyboard
  window.addEventListener('keydown', (e) => {
    const el = e.target as HTMLElement | null;
    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') && e.key !== 'Escape') return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const step = 90;
    let used = true;
    switch (e.key) {
      case 'Escape':
        if (ui.classList.contains('bare')) setBare(false);
        else if (places.isOpen()) places.close();
        else if (time.isOpen()) time.close();
        else clearChoice();
        break;
      case 'ArrowLeft': view.pan(step, 0); break;
      case 'ArrowRight': view.pan(-step, 0); break;
      case 'ArrowUp': view.pan(0, step); break;
      case 'ArrowDown': view.pan(0, -step); break;
      case '+': case '=': view.zoomBy(1.35); break;
      case '-': case '_': view.zoomBy(1 / 1.35); break;
      case 'q': case 'Q': case '[': turnBy(-90); break;
      case 'e': case 'E': case ']': turnBy(90); break;
      case 'Home': case 'h': case 'H': goHome(); break;
      case 'n': case 'N': view.glideTo({ yaw: ISO.yaw, pitch: ISO.pitch }, 0.9); break;
      case 'l': case 'L':
        labels.setVisible(!labels.visible());
        chrome.setLabels(labels.visible());
        break;
      case 'p': case 'P': case '/': places.toggle(); break;
      case 't': case 'T': time.toggle(); break;
      case 'f': case 'F': setBare(!ui.classList.contains('bare')); break;
      case 'c': case 'C':
        if (CONFIG.kiosk) used = false;
        else void copyLink();
        break;
      case 's': case 'S':
        if (CONFIG.kiosk) used = false;
        else pictureWanted = true;
        break;
      case '.': case '>':
        if (chosen?.kind === 'place') choosePlace(tour[(tour.indexOf(chosen.id) + 1) % tour.length]!, true, true);
        else choosePlace(tour[0]!, true, true);
        break;
      case ',': case '<':
        if (chosen?.kind === 'place') choosePlace(tour[(tour.indexOf(chosen.id) - 1 + tour.length) % tour.length]!, true, true);
        break;
      default: used = false;
    }
    if (used) {
      e.preventDefault();
      touched();
    }
  });
  window.addEventListener('hashchange', () => {
    const id = decodeURIComponent(location.hash.replace(/^#/, ''));
    if (id && spots.has(id) && !(chosen?.kind === 'place' && chosen.id === id)) choosePlace(id, true);
  });

  if (CONFIG.bare) ui.classList.add('bare');

  // ── sharing
  // The address keeps up with the view: where the camera is, which way it looks, and the hour if it
  // is not now. Copying it (or pressing C) shares exactly what is on the page.
  const sharing = !CONFIG.kiosk && CONFIG.still === null;
  const addressOf = (): string => {
    const p = view.getCamera();
    const q = new URLSearchParams(location.search);
    for (const k of ['x', 'z', 'span', 'yaw', 'pitch', 't']) q.delete(k);
    const span = ZOOM_SPAN / p.zoom, yaw = ((Math.round(quarter(p.yaw)) % 360) + 360) % 360;
    const home = Math.abs(p.target[0] - hero.target[0]) < 0.05 && Math.abs(p.target[2] - hero.target[2]) < 0.05 && Math.abs(span - ZOOM_SPAN / hero.zoom) < 0.1 && yaw === ISO.yaw;
    if (!home) {
      q.set('x', p.target[0].toFixed(2));
      q.set('z', p.target[2].toFixed(2));
      q.set('span', span.toFixed(1));
      if (yaw !== ISO.yaw) q.set('yaw', String(yaw));
    }
    const hour = clock.previewing();
    if (hour !== null) q.set('t', String(Math.round(hour * 100) / 100));
    const s = q.toString();
    return location.pathname + (s ? `?${s}` : '') + location.hash;
  };
  let addressed = '', restedAt = 0, addressedAt = 0;
  const syncAddress = (): void => {
    const a = addressOf();
    if (a === addressed) return;
    addressed = a;
    try {
      history.replaceState(null, '', a);
    } catch {
      // (Some embedded browsers forbid it; the address simply stays as it was.)
    }
  };
  async function copyLink(): Promise<void> {
    syncAddress();
    try {
      // A phone has a share sheet of its own; anything else gets the link on its clipboard.
      if (touch && typeof navigator.share === 'function') await navigator.share({ title: SITE.title, url: location.href });
      else {
        await navigator.clipboard.writeText(location.href);
        chrome.toast('A link to this view is on your clipboard');
      }
    } catch (e) {
      if ((e as { name?: string }).name !== 'AbortError') chrome.toast('The link is in the address bar: copy it from there');
    }
  }
  // The interface out of the way, for looking and for photographs (F; Escape brings it back).
  const setBare = (on: boolean): void => {
    ui.classList.toggle('bare', on);
    if (on) chrome.toast('Interface hidden. Press F or Esc to bring it back.');
  };
  // A picture of the page as it is drawn: every pixel of the drawing enlarged whole, with a line
  // saying what and when. (Taken in the same turn as the frame is drawn, while the picture is there.)
  let pictureWanted = false;
  const savePicture = (when: Date): void => {
    const k = Math.max(1, Math.min(4, Math.round(1920 / canvas.width)));
    const out = document.createElement('canvas');
    out.width = canvas.width * k;
    out.height = canvas.height * k;
    const g = out.getContext('2d');
    if (!g) return;
    g.imageSmoothingEnabled = false;
    g.drawImage(canvas, 0, 0, out.width, out.height);
    const u = Math.max(1, out.width / 1440);
    const host = /^(localhost|127\.|\[?::1)/.test(location.host) ? '' : ` · ${location.host}${location.pathname.replace(/\/(index\.html)?$/, '')}`;
    const text = `${SITE.title} · ${vegasTimeText(when)} in Las Vegas${host}`;
    g.font = `600 ${Math.round(15 * u)}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
    const w = g.measureText(text).width, pad = Math.round(11 * u), hgt = Math.round(32 * u), m = Math.round(14 * u);
    g.fillStyle = 'rgba(13, 21, 34, 0.74)';
    g.fillRect(m, out.height - m - hgt, w + pad * 2, hgt);
    g.fillStyle = '#f4efe5';
    g.textBaseline = 'middle';
    g.fillText(text, m + pad, out.height - m - hgt / 2 + u);
    const c = vegasClock(when), two = (n: number): string => String(n).padStart(2, '0');
    out.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `mini-las-vegas-${c.year}${two(c.month)}${two(c.day)}-${two(c.hour)}${two(c.minute)}.png`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      chrome.toast('Picture saved');
    }, 'image/png');
  };

  // ── the aircraft
  const tracks = createTracks();
  const traffic = createTraffic(view);
  let airMode: 'connecting' | 'live' | 'simulated' | 'off' = CONFIG.air === 'off' ? 'off' : CONFIG.air === 'sim' ? 'simulated' : 'connecting';
  let source: 'opensky' | 'simulated' | null = null;
  let lastLive = 0, lastSim = 0;
  const began = performance.now();
  let feed: Feed | null = null;
  if (CONFIG.air === 'live') {
    feed = createFeed({
      ...(CONFIG.airUrl ? { url: CONFIG.airUrl } : {}),
      onSnapshot(snapshot, at) {
        if (source !== 'opensky') tracks.clear();
        source = 'opensky';
        airMode = 'live';
        lastLive = performance.now();
        tracks.ingest(snapshot, at);
      },
    });
    feed.start();
  }
  /** The stand-in takes over when the feed has not answered: at once if it is refused, after a short wait at the start, after a longer one if it was live. */
  const airTick = (now: number): void => {
    if (airMode === 'off') return;
    if (CONFIG.air === 'live') {
      const state = feed?.status().state;
      const quiet = lastLive ? now - lastLive > 80_000 : now - began > 7_000 || state === 'down';
      if (state !== 'live' && quiet && airMode !== 'simulated') {
        airMode = 'simulated';
        tracks.clear();
        source = 'simulated';
        lastSim = 0;
      }
    }
    if (airMode === 'simulated' && now - lastSim > 4000) {
      if (source !== 'simulated') {
        tracks.clear();
        source = 'simulated';
      }
      lastSim = now;
      tracks.ingest(simulate(Date.now() / 1000), Date.now());
    }
  };

  // ── the loop
  const levels = view.quality().levels;
  if (CONFIG.quality !== null) view.setQuality(CONFIG.quality);
  else if (CONFIG.pixelRatio === null) view.setQuality(Math.max(deviceLevel(levels, { gpu: view.gpu(), ...((navigator as { deviceMemory?: number }).deviceMemory !== undefined ? { memory: (navigator as { deviceMemory?: number }).deviceMemory! } : {}) }), startLevel(levels, window.innerWidth, window.innerHeight)));
  const governor = CONFIG.quality === null && CONFIG.pixelRatio === null ? createGovernor(levels.length, view.quality().level, (l) => !!levels[l]?.rough) : null;

  const lifts = new Map<string, number>();
  let last = performance.now(), lastUi = 0, lastPose = view.shownCamera(), frames = 0;
  const t0 = performance.now();

  function frame(): void {
    const now = performance.now();
    const gap = now - last;
    const dt = Math.min(0.1, gap / 1000);
    last = now;
    const seconds = CONFIG.still ?? (now - t0) / 1000;

    // The hour: now, unless a visitor is looking at another one (and then not for ever).
    if (clock.previewing() !== null && previewTouched && now - previewTouched > PREVIEW_RETURN * 1000 && !time.isOpen()) clock.preview(null);
    moment = clock.update(Date.now());
    wear();

    const idle = (now - lastTouch) / 1000;
    // An unattended exhibit puts itself back as it was.
    if (CONFIG.kiosk && idle > KIOSK_RESET && (chosen || clock.previewing() !== null || places.isOpen())) {
      places.close();
      time.close();
      about.close();
      clock.preview(null);
      goHome();
      lastTouch = now;
    }

    // Aircraft.
    airTick(now);
    if (airMode !== 'off') traffic.update(tracks.sample(Date.now()), dt, moment.sky, view.scale());

    // The camera keeps the chosen aircraft in the part of the page the panel leaves free.
    if (following) {
      const a = traffic.get(following);
      if (!a) following = null;
      else if (!view.gliding()) {
        const cam = view.getCamera(), inset = insets();
        const want = panPose({ ...cam, target: [a.x, Math.min(6, a.y * 0.6), a.z] }, (inset.left - inset.right) / 2, (inset.top - inset.bottom) / 2, window.innerWidth, window.innerHeight, CAMERA_LIMITS).target;
        const k = 1 - Math.exp(-2.2 * dt);
        view.setCamera({ target: [cam.target[0] + (want[0] - cam.target[0]) * k, cam.target[1] + (want[1] - cam.target[1]) * k, cam.target[2] + (want[2] - cam.target[2]) * k] });
      }
    }

    // What the pointer rests on.
    if (pointerMoved) {
      pointerMoved = false;
      const what = pointer ? under(pointer.x, pointer.y, 3) : null;
      hovered = what;
      canvas.classList.toggle('pointing', !!what);
      if (what && pointer) {
        if (what.kind === 'aircraft') {
          const a = traffic.get(what.id);
          const card = a ? aircraftCard(a, tracks.lag(), false) : null;
          if (card) chrome.tooltip(pointer.x, pointer.y, card.title, card.simulated ? 'Simulated aircraft' : card.operator);
        } else {
          const p = spots.get(what.id)!.place;
          chrome.tooltip(pointer.x, pointer.y, p.short ?? p.name, p.tagline);
        }
      } else chrome.hideTooltip();
    }
    // Landmarks light up under the pointer and while they are chosen.
    for (const l of landmarks.list) {
      const want = (chosen?.kind === 'place' && chosen.id === l.id) || (hovered?.kind === 'place' && hovered.id === l.id) ? 1 : 0;
      const have = lifts.get(l.id) ?? 0;
      if (have === want) continue;
      const next = Math.abs(want - have) < 0.02 ? want : have + (want - have) * (1 - Math.exp(-12 * dt));
      lifts.set(l.id, next);
      l.highlight(next);
    }
    traffic.highlight(chosen?.kind === 'aircraft' ? chosen.id : hovered?.kind === 'aircraft' ? hovered.id : null);

    const tableTime: TableTime = { ms: moment.instant.getTime(), clock: moment.clock, live: moment.live };
    landmarks.animate(seconds, moment.sky, tableTime);
    view.render(seconds, moment.sky);
    if (pictureWanted) {
      pictureWanted = false;
      savePicture(moment.instant);
    }

    // The lettering, and what follows the chosen aircraft.
    const pose = view.shownCamera();
    const moving = pose.yaw !== lastPose.yaw || pose.pitch !== lastPose.pitch || pose.zoom !== lastPose.zoom || pose.target[0] !== lastPose.target[0] || pose.target[2] !== lastPose.target[2];
    lastPose = pose;
    if (moving || view.gliding()) restedAt = now;
    else if (sharing && now - restedAt > 400 && now - addressedAt > 400) {
      addressedAt = now;
      syncAddress();
    }
    const cover = panel.rect();
    labels.layout((p) => view.worldToScreen(p), view.scale(), window.innerWidth, window.innerHeight, {
      selected: chosen?.kind === 'place' ? chosen.id : null,
      hovered: hovered?.kind === 'place' ? hovered.id : null,
      avoid: cover ? [cover] : [],
    });
    if (chosen?.kind === 'aircraft') {
      const a = traffic.get(chosen.id);
      if (a) {
        const [sx, sy] = view.worldToScreen([a.x, a.y + a.size * 0.5, a.z]);
        chrome.tag(sx, sy, a.state.callsign ?? (a.state.simulated ? 'Simulated' : 'Aircraft'));
      } else chrome.hideTag();
    }

    // A few times a second: the clock, the compass, the aircraft's figures.
    if (now - lastUi > 250) {
      lastUi = now;
      time.update(moment, clock.previewing());
      chrome.setBearing(pose.yaw);
      chrome.setAir({ mode: airMode, count: traffic.shown().length });
      if (chosen?.kind === 'place') panel.setStatus(statusOf(chosen.id, tableTime));
      if (chosen?.kind === 'aircraft') {
        const a = traffic.get(chosen.id);
        if (a) panel.updateAircraft(aircraftCard(a, tracks.lag(), false));
        else panel.updateAircraft({ title: '', operator: '', simulated: false, doing: 'It has left the picture.', rows: [], note: 'Choose another aircraft, or any place on the table.', gone: true });
      }
    }

    if (governor) {
      const to = governor.frame(gap, moving || view.gliding());
      if (to !== null) view.setQuality(to);
    }
    frames++;
    requestAnimationFrame(frame);
  }

  // ── open
  requestAnimationFrame(frame);
  // (Two frames, so that the first thing seen is the finished table and not its making.)
  await nextFrame();
  await nextFrame();
  veil.classList.add('done');
  document.title = `${SITE.title} · ${moment.sky.night > 0.45 ? 'tonight' : 'today'} in Las Vegas`;
  if (CONFIG.place && spots.has(CONFIG.place)) choosePlace(CONFIG.place, true);
  else if (intro) window.setTimeout(() => view.glideTo(hero, 7.5), 500);

  // For the workbench and the photographs.
  Object.assign(globalThis, {
    __frames: () => frames,
    __choose: (id: string) => choosePlace(id, true),
    __air: () => traffic.shown().map((c) => ({ id: c.id, x: c.x, y: c.y, z: c.z, size: c.size, h: c.heightM, ground: c.onGround, screen: view.worldToScreen([c.x, c.y, c.z]) })),
    __pickAircraft: () => {
      const a = traffic.shown().find((c) => !c.onGround) ?? traffic.shown()[0];
      if (a) {
        chooseAircraft(a.id);
        view.setCamera({ zoom: ZOOM_SPAN / 18 });
      }
      return a?.id ?? null;
    },
  });
}

/** The compass bearing a landmark's ground is written for (src/vegas/sites.ts). */
function bearingOf(l: Landmark): number {
  // The frame's +z on the table, as a compass bearing: the way its front looks.
  const [ax, az] = l.site.toTable(0, 0), [bx, bz] = l.site.toTable(0, 1);
  return ((Math.atan2(bx - ax, -(bz - az)) * 180) / Math.PI + 360) % 360;
}
