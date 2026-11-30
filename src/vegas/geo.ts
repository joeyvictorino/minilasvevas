// The map: how a place on the Earth becomes a place on the table.
//
// The diorama is laid out on the real geography of the Las Vegas Valley. One world unit is 100
// metres on the ground; x runs east, z runs south, y is up. Everything that has a real position
// (landmarks, roads, runways, and the live aircraft overhead) goes through `toWorld`, so an aircraft
// on final approach lines up with the runway that is drawn, and the Sphere is as far from the
// Venetian as it really is.
//
// What is NOT to scale is height (buildings stand `HEIGHT_SCALE` times taller than life, as the
// supplied city model has them), the width of roads, and the ring of mountains round the edge, which
// in life stand ten to thirty kilometres off and here are drawn in to the table's rim.

/** The middle of the table: a point a little east of the Strip, between Flamingo Road and Sands Avenue. */
export const ORIGIN = { lat: 36.122, lon: -115.154 } as const;
/** Metres to a world unit. */
export const METRES_PER_UNIT = 100;
/**
 * World units to a metre of real height: buildings are drawn this much taller than the map's scale.
 * It is the supplied city model's own proportion (src/vegas/data/citymodel.ts): that file's heights
 * are 1.6 times life, against a ground plan in Web Mercator metres, which at this latitude is 1.238
 * times life. 1.6 / 1.238 keeps every building exactly the shape the model gives it.
 */
export const HEIGHT_SCALE = 1.6 / 1.2377;

const M_PER_DEG_LAT = 110_950;
const M_PER_DEG_LON = 111_320 * Math.cos((ORIGIN.lat * Math.PI) / 180);

/** A latitude and longitude as world x (east) and z (south). */
export function toWorld(lat: number, lon: number): [number, number] {
  return [((lon - ORIGIN.lon) * M_PER_DEG_LON) / METRES_PER_UNIT, (-(lat - ORIGIN.lat) * M_PER_DEG_LAT) / METRES_PER_UNIT];
}

/** World x and z back to latitude and longitude. */
export function toGeo(x: number, z: number): { lat: number; lon: number } {
  return { lat: ORIGIN.lat - (z * METRES_PER_UNIT) / M_PER_DEG_LAT, lon: ORIGIN.lon + (x * METRES_PER_UNIT) / M_PER_DEG_LON };
}

/** A real height in metres as a height on the table. */
export function tall(metres: number): number {
  return (metres / METRES_PER_UNIT) * HEIGHT_SCALE;
}

/** The part of the valley the diorama shows, in degrees. */
export const CITY_GEO = { south: 36.064, north: 36.18, west: -115.1995, east: -115.116 } as const;

/** The same rectangle in world units: the city itself, to scale. */
export const CITY = (() => {
  const [x0, z0] = toWorld(CITY_GEO.north, CITY_GEO.west);
  const [x1, z1] = toWorld(CITY_GEO.south, CITY_GEO.east);
  return { minX: x0, maxX: x1, minZ: z0, maxZ: z1 } as const;
})();

/** How far the table reaches beyond the city on each side, for the desert and the mountains. */
export const RIM = { west: 11, east: 9, north: 10, south: 6 } as const;

/** The whole table. */
export const SLAB = {
  minX: CITY.minX - RIM.west,
  maxX: CITY.maxX + RIM.east,
  minZ: CITY.minZ - RIM.north,
  maxZ: CITY.maxZ + RIM.south,
} as const;

/** The square the grounding picture and the city's light map cover: the table and a margin. */
export const GROUND = (() => {
  const cx = (SLAB.minX + SLAB.maxX) / 2, cz = (SLAB.minZ + SLAB.maxZ) / 2;
  const size = Math.max(SLAB.maxX - SLAB.minX, SLAB.maxZ - SLAB.minZ) + 6;
  return { x0: cx - size / 2, z0: cz - size / 2, size, top: 40, range: 46 } as const;
})();

/** A compass bearing (degrees clockwise from north) as a turn about the vertical for things modelled facing +z (south). */
export function facing(bearing: number): number {
  // A model's front looks down +z, which is south (bearing 180). Turning it by +θ about +Y carries +z toward +x (east).
  return ((180 - bearing) * Math.PI) / 180;
}
