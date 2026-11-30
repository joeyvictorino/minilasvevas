// What the table is made of, and that it stays within what a phone can draw.
import { describe, expect, it } from 'vitest';
import { triangleCount } from '@/engine/mesh';
import { buildAirfield, buildParkedAircraft } from '@/vegas/airport';
import { buildCityTiles, gatherBuildings, isHome } from '@/vegas/buildings';
import { buildGreen } from '@/vegas/green';
import { createOccupancy } from '@/vegas/kit/occupancy';
import { buildRoads } from '@/vegas/roads';
import { PLACED_SITES } from '@/vegas/sites';
import { buildGround, buildMountains } from '@/vegas/terrain';

describe('the table', () => {
  const all = gatherBuildings();

  it('is today\'s map, with the towers the map gives as parts', () => {
    expect(all.length).toBeGreaterThan(25_000);
    expect(all.some((b) => /Golden Nugget/i.test(b.name))).toBe(true);
    // The resorts' towers are the map's building parts, at their own heights; the wheel is the map's too.
    const tallest = (id: string): number => Math.max(0, ...all.filter((b) => b.place === id).map((b) => b.metres));
    expect(tallest('resorts-world')).toBeGreaterThan(190);
    expect(tallest('new-york-new-york')).toBeGreaterThan(140);
    expect(tallest('treasure-island')).toBeGreaterThan(100);
    expect(tallest('westgate')).toBeGreaterThan(100);
    expect(tallest('high-roller')).toBeGreaterThan(150);
    expect(tallest('hard-rock')).toBeGreaterThan(90);
  });

  it('does not raise a resort\'s whole ground to the height of its towers', () => {
    // (An outline with parts is the floor they stand on.)
    for (const id of ['new-york-new-york', 'mgm-grand', 'bellagio', 'circus-circus', 'treasure-island']) {
      const mine = all.filter((b) => b.place === id);
      const top = Math.max(...mine.map((b) => b.metres));
      expect(mine.filter((b) => b.area > 2 && b.metres > top * 0.8).length, id).toBe(0);
    }
  });

  it('leaves out what is not built yet', () => {
    expect(all.some((b) => /Guitar Tower|New Las Vegas Stadium/i.test(b.name))).toBe(false);
  });

  it('gives every landmark with buildings its buildings', () => {
    const counts = new Map<string, number>();
    for (const b of all) if (b.place) counts.set(b.place, (counts.get(b.place) ?? 0) + 1);
    for (const id of ['bellagio', 'caesars-palace', 'wynn', 'mgm-grand', 'luxor', 'strat', 'fremont-street', 'convention-center']) expect(counts.get(id) ?? 0, id).toBeGreaterThan(0);
    expect(PLACED_SITES.length).toBe(38);
  });

  it('leaves no face without a colour', () => {
    // (No colour of the palette is pure white: a face that is, was given none. A roof picked by a
    // negative index once was, on every other building.)
    let bare = 0;
    for (const m of buildCityTiles().values()) for (let i = 0; i < m.color.length; i += 3) if (m.color[i] === 255 && m.color[i + 1] === 255 && m.color[i + 2] === 255) bare++;
    expect(bare).toBe(0);
  });

  it('stays within a budget of triangles', () => {
    const occ = createOccupancy();
    const rows: [string, number][] = [
      ['ground', triangleCount(buildGround())],
      ['mountains', triangleCount(buildMountains(true))],
      ['roads', triangleCount(buildRoads())],
      ['airfield', triangleCount(buildAirfield(occ))],
      ['green', triangleCount(buildGreen(occ))],
      ['parked aircraft', triangleCount(buildParkedAircraft())],
    ];
    let tiles = 0;
    for (const m of buildCityTiles().values()) tiles += triangleCount(m);
    rows.push(['city tiles', tiles]);
    const total = rows.reduce((s, r) => s + r[1], 0);
    console.log(rows.map(([k, v]) => `${k} ${v}`).join(' · '), '· total', total, '· buildings', all.length, '· homes', all.filter((b) => isHome(b.kind, b.area, b.metres) && !b.name).length);
    expect(total).toBeLessThan(900_000);
  });
});
