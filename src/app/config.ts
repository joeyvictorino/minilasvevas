// What can be set from outside: the page's address, and the build.
//
//   ?t=21.5        open looking at that hour of today in Las Vegas (the visitor can still return to now)
//   ?air=sim       never call the live feed: the stand-in aircraft only.  ?air=off: no aircraft.
//   ?intro=0       no opening glide
//   ?labels=0      start with the map's lettering off
//   ?kiosk=1       an unattended screen: no links that lead away, and after two idle minutes the
//                  exhibit closes its panels and goes back to its opening view
//   ?q=2  ?pr=1.5  a fixed quality level; a fixed pixel ratio (otherwise the page chooses by how fast frames come)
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
  quality: number('q'),
  pixelRatio: number('pr'),
  /** For photographs of the page: the page's own running time stands still at this many seconds. */
  still: number('still'),
  /** For photographs: a camera given outright (degrees, degrees, world units across, world x and z). */
  camera: { yaw: number('yaw'), pitch: number('pitch'), span: number('span'), x: number('x'), z: number('z') },
  /** The place named after the #, if any. */
  place: typeof location === 'undefined' ? '' : decodeURIComponent(location.hash.replace(/^#/, '')),
};

/** Seconds without a touch before an unattended exhibit (kiosk) puts itself back as it was. */
export const KIOSK_RESET = 120;
/** Seconds without a touch before the camera begins to drift, and how far it sways either way (degrees). */
export const DRIFT = { after: 25, sway: 7, period: 90 } as const;
/** Seconds after the time control was last touched before a look at another hour returns to now. */
export const PREVIEW_RETURN = 150;
