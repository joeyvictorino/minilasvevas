// What the table is made of, and that it stays within what a phone can draw.
import { describe, expect, it } from 'vitest';
import { triangleCount } from '@/engine/mesh';
import { buildAirfield, buildParkedAircraft } from '@/vegas/airport';
import { buildCityTiles, gatherBuildings, isHome } from '@/vegas/buildings';
import { CITY_MODEL } from '@/vegas/data/citymodel';
import { buildGreen } from '@/vegas/green';
import { createOccupancy } from '@/vegas/kit/occupancy';
import { buildRoads } from '@/vegas/roads';
import { PLACED_SITES } from '@/vegas/sites';
import { buildGround, buildMountains } from '@/vegas/terrain';

describe('the table', () => {
  const all = gatherBuildings();

  it('is the supplied city model, all of it that stands on the table and still stands in the city', () => {
    const fromModel = all.filter((b) => b.source === 'model').length;
    expect(CITY_MODEL.buildings.length).toBe(3644);
    // (A handful are left out: the Tropicana's, pulled down in 2024.)
    expect(fromModel).toBeGreaterThan(3600);
    expect(fromModel).toBeLessThanOrEqual(3644);
  });

  it('is filled in from today\'s map where the model has nothing, and not doubled where it has', () => {
    const fill = all.filter((b) => b.source === 'map');
    expect(fill.length).toBeGreaterThan(15_000);
    // Downtown is outside the model: its towers come from the map.
    expect(fill.some((b) => /Golden Nugget/i.test(b.name))).toBe(true);
    // The Wynn is in the model: the map must not raise it a second time.
    expect(fill.some((b) => /^Wynn Las Vegas$/i.test(b.name) && b.metres > 100)).toBe(false);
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
