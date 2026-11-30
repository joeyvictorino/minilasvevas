// Aircraft on the table: each one tracked (./tracks.ts) is given a small model in its airline's
// colours, a place in the air over the map (./projection.ts), a heading, a bank in its turns, and a
// soft shadow on the ground under it by day. They come and go as the feed says; nothing here knows
// whether the feed is live or the stand-in.

import type { DioramaView, Group, Sky, SlotHandle } from '@/engine/api';
import { compose, rotationX, rotationY, rotationZ, scaling, translation } from '@/engine/mat4';
import type { MeshData } from '@/engine/mesh';
import { hashString } from '@/engine/rand';
import { MAP, ringBounds } from '@/vegas/data/map';
import { AIRLINES, liveryOf } from './airlines';
import { aircraftMesh, FLYING_LENGTH, shadowMesh, type AircraftKind } from './models';
import { squeezeWorld, tableHeight } from './projection';
import type { Flying } from './tracks';
import type { AirState } from './types';

/** Which of the table's shapes an aircraft is drawn as: by what it says it is, then by who flies it, then by how fast it goes. */
export function shapeOf(s: AirState): AircraftKind {
  if (s.shape) return s.shape;
  const airline = s.operator ? AIRLINES[s.operator] : undefined;
  switch (s.category) {
    case 8:
      return 'helicopter';
    case 6:
      return 'widebody';
    case 4:
    case 5:
      return 'airliner';
    case 3:
      return airline && airline.kind !== 'private' ? 'regional' : 'bizjet';
    case 7:
      return 'bizjet';
    case 2:
    case 9:
    case 10:
    case 11:
    case 12:
    case 14:
      return 'light';
  }
  // It does not say. An airline's callsign is an airliner (or what that airline flies); a bare
  // registration is somebody's own aircraft, a jet if it is fast.
  if (airline) return airline.kind === 'cargo' ? 'widebody' : airline.kind === 'private' ? 'bizjet' : airline.kind === 'regional' ? 'regional' : 'airliner';
  if (s.operator) return 'airliner';
  return s.speed !== null && s.speed > 105 ? 'bizjet' : 'light';
}

export interface Shown {
  id: string;
  state: AirState;
  kind: AircraftKind;
  /** Where it is on the table (world units). */
  x: number;
  y: number;
  z: number;
  /** How long it is drawn (world units), for the pointer. */
  size: number;
  /** As it is now (between reports): metres above the field, metres a second over the ground and upward, compass degrees. */
  heightM: number;
  speed: number;
  climb: number;
  heading: number;
  onGround: boolean;
  /** Seconds since the report it is drawn from, when it is past the newest one. */
  coasting: number;
}

interface Craft extends Shown {
  body: SlotHandle;
  shade: SlotHandle;
  key: string;
  /** Radians about the vertical the model is turned (its nose down +z), and its bank. */
  turn: number;
  bank: number;
  seen: number;
  phase: number;
  lifted: number;
}

export const TRAFFIC = {
  /** Above this height over the field (metres) an aircraft is passing over, not coming or going: not drawn. */
  ceilingM: 5500,
  /** At most this many at once (the nearest to the airport). */
  most: 48,
  /** An aircraft is never drawn shorter than this on screen (CSS pixels), up to `grow` times its size. */
  minPixels: 15,
  grow: 2.2,
  /** On the ground it is drawn this much of its flying size (it must fit a taxiway), growing to full by `fullAt` units up. */
  groundSize: 0.55,
  fullAt: 2.2,
} as const;

const FIELD = (() => {
  const b = ringBounds(MAP.airport.field);
  return { minX: b.minX - 1.5, maxX: b.maxX + 1.5, minZ: b.minZ - 1.5, maxZ: b.maxZ + 1.5, cx: (b.minX + b.maxX) / 2, cz: (b.minZ + b.maxZ) / 2 };
})();

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** The short way round from one angle to another, in radians. */
const turnTo = (from: number, to: number): number => {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

export interface Traffic {
  /**
   * Draws what is flying now. `dt` in seconds since the last call; `pixelsPerUnit` is the view's scale
   * (CSS pixels to a world unit).
   */
  update(flying: readonly Flying[], dt: number, sky: Sky, pixelsPerUnit: number): void;
  shown(): readonly Shown[];
  get(id: string): Shown | undefined;
  /** Lights one up as under the pointer (or none). */
  highlight(id: string | null): void;
  clear(): void;
}

export function createTraffic(view: DioramaView): Traffic {
  const group: Group = view.group('air', { cull: false, ground: false });
  const crafts = new Map<string, Craft>();
  const meshes = new Map<string, MeshData>();
  const shade = shadowMesh('air-shadow');
  let list: Shown[] = [];
  let lit: string | null = null;
  let tick = 0;

  const meshFor = (kind: AircraftKind, operator: string | null): MeshData => {
    const key = `${kind}:${operator ?? ''}`;
    let m = meshes.get(key);
    if (!m) meshes.set(key, (m = aircraftMesh(kind, liveryOf(operator), FLYING_LENGTH[kind], `air:${key}`, true)));
    return m;
  };
  const drop = (c: Craft): void => {
    group.remove(c.key);
    group.remove(`${c.key}:shade`);
    c.body.release();
    c.shade.release();
    crafts.delete(c.id);
  };

  return {
    update(flying, dt, sky, pixelsPerUnit) {
      tick++;
      // Which of them belong on the table: those coming and going, not those passing far overhead;
      // and on the ground only what is on this airfield.
      const wanted = flying.filter((f) => {
        if (f.presence <= 0) return false;
        if (f.onGround) return f.x > FIELD.minX && f.x < FIELD.maxX && f.z > FIELD.minZ && f.z < FIELD.maxZ;
        return f.heightM <= TRAFFIC.ceilingM;
      });
      if (wanted.length > TRAFFIC.most) {
        wanted.sort((a, b) => Math.hypot(a.x - FIELD.cx, a.z - FIELD.cz) - Math.hypot(b.x - FIELD.cx, b.z - FIELD.cz));
        wanted.length = TRAFFIC.most;
      }
      for (const f of wanted) {
        let c = crafts.get(f.id);
        const kind = c?.kind ?? shapeOf(f.state);
        const at = squeezeWorld(f.x, f.z);
        const y = f.onGround ? 0.024 : Math.max(0.024, tableHeight(f.heightM));
        // Which way it is going on the page: its real course, bent as the map is bent out here.
        const px = f.vx * at.rx, pz = f.vz * at.rz;
        const moving = Math.hypot(f.vx, f.vz) > 0.02;
        const reported = f.state.track !== null ? Math.atan2(Math.sin((f.state.track * Math.PI) / 180), -Math.cos((f.state.track * Math.PI) / 180)) : null;
        const want = moving ? Math.atan2(px, pz) : reported;
        if (!c) {
          const key = `air:${f.id}`;
          const body = view.slot({ air: true }), shadeSlot = view.slot({ air: true });
          group.put(key, meshFor(kind, f.state.operator), body.slot);
          group.put(`${key}:shade`, shade, shadeSlot.slot);
          c = { id: f.id, state: f.state, kind, x: at.x, y, z: at.z, size: FLYING_LENGTH[kind], heightM: f.heightM, speed: 0, climb: 0, heading: 0, onGround: f.onGround, coasting: 0, body, shade: shadeSlot, key, turn: want ?? 0, bank: 0, seen: tick, phase: (hashString(f.id) % 1000) / 1000, lifted: 0 };
          crafts.set(f.id, c);
        }
        // The nose swings round to the course; the wings go down into the turn and come back level.
        const before = c.turn;
        if (want !== null) c.turn += turnTo(c.turn, want) * (dt > 0 ? 1 - Math.exp(-5 * dt) : 1);
        const rate = dt > 0 ? turnTo(before, c.turn) / dt : 0;
        const banked = f.onGround || kind === 'helicopter' ? 0 : Math.max(-0.5, Math.min(0.5, -rate * 7));
        c.bank += (banked - c.bank) * (dt > 0 ? 1 - Math.exp(-3 * dt) : 1);
        const speed = Math.hypot(f.vx, f.vz) * 100;
        // Nose up in the climb and down in the descent, a little more than life; a helicopter leans into its speed.
        const slope = f.onGround || speed < 5 ? 0 : Math.atan2(f.climb, speed);
        const pitch = kind === 'helicopter' ? -0.14 * Math.min(1, speed / 45) : Math.max(-0.17, Math.min(0.28, slope * 1.6 + (f.onGround ? 0 : 0.03)));
        // Its size: smaller far out and on the ground, and never too small to see.
        const near = 0.42 + 0.58 * Math.pow(at.near, 0.4);
        const grounded = TRAFFIC.groundSize + (1 - TRAFFIC.groundSize) * smooth(0, TRAFFIC.fullAt, y);
        let size = near * grounded;
        const pixels = FLYING_LENGTH[kind] * size * pixelsPerUnit;
        if (pixels < TRAFFIC.minPixels) size *= Math.min(TRAFFIC.grow, TRAFFIC.minPixels / Math.max(1, pixels));
        const grown = size * (0.02 + 0.98 * f.presence);

        c.state = f.state;
        c.x = at.x;
        c.y = y;
        c.z = at.z;
        c.size = FLYING_LENGTH[kind] * size;
        c.heightM = f.heightM;
        c.speed = speed;
        c.climb = f.climb;
        c.heading = ((Math.atan2(f.vx, -f.vz) * 180) / Math.PI + 360) % 360;
        if (!moving && f.state.track !== null) c.heading = f.state.track;
        c.onGround = f.onGround;
        c.coasting = f.coasting;
        c.seen = tick;

        c.body.setMatrix(compose(translation(at.x, y, at.z), rotationY(c.turn), rotationX(-pitch), rotationZ(c.bank), scaling(grown)));
        c.lifted += ((lit === c.id ? 1 : 0) - c.lifted) * (dt > 0 ? 1 - Math.exp(-10 * dt) : 1);
        c.body.setParams(1, c.phase, c.lifted, 0);
        // Its shadow: under it, wider and fainter the higher it flies, and gone at night.
        const radius = FLYING_LENGTH[kind] * size * 0.5 * (1 + y * 0.07);
        const dark = 0.4 * Math.pow(1 - sky.night, 1.5) * (1 - 0.8 * smooth(3, 15, y)) * f.presence * (f.onGround ? 0.6 : 1);
        c.shade.setMatrix(compose(translation(at.x, 0.03, at.z), scaling(radius)));
        c.shade.setParams(dark, c.phase, 0, radius);
        c.shade.setVisible(dark > 0.01);
      }
      for (const c of [...crafts.values()]) if (c.seen !== tick) drop(c);
      list = [...crafts.values()];
    },
    shown: () => list,
    get: (id) => crafts.get(id),
    highlight(id) {
      lit = id;
    },
    clear() {
      for (const c of [...crafts.values()]) drop(c);
      list = [];
    },
  };
}
