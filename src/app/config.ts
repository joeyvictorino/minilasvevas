// What can be set from outside: the page's address, and the build.
//
//   ?t=21.5        open looking at that hour of today in Las Vegas (the visitor can still return to now)
//   ?air=sim       never call the live feed: the stand-in aircraft only.  ?air=off: no aircraft.
//   ?intro=0       no opening glide
//   ?labels=0      start with the map's lettering off
//   ?ui=0          start with the interface out of the way: just the picture (F brings it back). For a
//                  spare screen, a wall, a stream's background.
//   ?kiosk=1       an unattended screen: no links that lead away, and after two idle minutes the
//                  exhibit closes its panels and goes back to its opening view
//   ?px=3          how many CSS pixels one pixel of the drawing is across (2 unless said; 1 is fine, 4 is chunky)
//   ?pr=1.5        no pixel art: the page drawn smooth at that pixel ratio (for comparison)
//   #bellagio      open with that place chosen
//
// At build time, VITE_AIR_URL may name a relay to ask for aircraft instead of the OpenSky Network
// directly (tools/relay; README.md).

const query = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
const number = (name: string): number | null => {
  const v = query.get(name);
  return v === null || v === '' || Number.isNaN(Number(v)) ? null : Number(v);
};

const air = query.get('air');

export const CONFIG = {
  /** The hour to open at, or null for now. */
  hour: number('t'),
  air: (air === 'sim' || air === 'off' ? air : 'live') as 'live' | 'sim' | 'off',
  airUrl: (import.meta.env.VITE_AIR_URL as string | undefined) || undefined,
  intro: query.get('intro') !== '0',
  labels: query.get('labels') !== '0',
  kiosk: query.get('kiosk') === '1',
  /** Start with the interface hidden. */
  bare: query.get('ui') === '0',
  quality: number('q'),
  pixelRatio: number('pr'),
  /** The size of one pixel of the drawing in CSS pixels, if the address says. */
  pixel: number('px'),
  /** For photographs of the page: the page's own running time stands still at this many seconds. */
  still: number('still'),
  /** For photographs: a camera given outright (degrees, degrees, world units across, world x and z). */
  camera: { yaw: number('yaw'), pitch: number('pitch'), span: number('span'), x: number('x'), z: number('z') },
  /** The place named after the #, if any. */
  place: typeof location === 'undefined' ? '' : decodeURIComponent(location.hash.replace(/^#/, '')),
};

/** Seconds without a touch before an unattended exhibit (kiosk) puts itself back as it was. */
export const KIOSK_RESET = 120;
/** Seconds after the time control was last touched before a look at another hour returns to now. */
export const PREVIEW_RETURN = 150;
