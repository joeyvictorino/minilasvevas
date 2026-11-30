// What the page says about itself: who it is for, how it works, and whose work it stands on.
// The same credits are in CREDITS.md; keep the two in step.

export const SITE = {
  title: 'Mini Las Vegas',
  subtitle: 'A living diorama',
  /** Shown while the table is being drawn. */
  blurb: 'Las Vegas as isometric pixel art, lit by the real sky over the city right now.',
  version: '1.0',
  checked: 'November 2026',
} as const;

export const COUNCIL = {
  name: 'World Affairs Council of Las Vegas',
  short: 'WACLV',
  url: 'https://www.waclv.org/',
  motto: 'What Happens in Vegas Can Change the World.',
  about:
    'The World Affairs Council of Las Vegas is an independent, nonpartisan nonprofit, established in 2004. It brings Southern Nevada into the global conversation through international exchange, public programs and citizen diplomacy, and is the local host for visitors of the U.S. Department of State’s International Visitor Leadership Program.',
  mission: 'Its mission: to strengthen Southern Nevada’s global perspective through exchange programs, speaker events and educational experiences.',
} as const;

export interface AboutSection {
  id: string;
  title: string;
  paragraphs: string[];
}

export const ABOUT: AboutSection[] = [
  {
    id: 'what',
    title: 'What you are looking at',
    paragraphs: [
      'Mini Las Vegas is a model of the Las Vegas Valley, drawn as isometric pixel art in the manner of the city-building games of the late 1990s, made for the World Affairs Council of Las Vegas to introduce the city to visitors from around the world, and to show it afresh to the people who live here.',
      'It is laid out on the real map. One unit of the table is 100 meters of ground, and every street, runway and building stands where it really is: some 28,000 buildings, each raised from its true outline, along the city’s real streets. The Strip corridor is a 3D city model supplied by the Council; beyond its edges, and where the city has changed since it was made, the table continues from today’s OpenStreetMap. Heights are drawn about 1.3 times taller than the map’s scale, as the city model has them. A few famous shapes that an outline cannot give (the pyramid, the Sphere, the great wheel) are drawn as they are, and the Welcome sign is drawn much larger than life so that it can be read. The mountains, which in life stand 10 to 30 miles away, are drawn in to the rim.',
      'Nothing here can be built, moved or removed. Like a museum model, it is there to be looked at: drag to move across it, scroll or pinch to come closer, and choose any landmark to read about it.',
    ],
  },
  {
    id: 'time',
    title: 'It keeps Las Vegas time',
    paragraphs: [
      'The light on the table is the light over Las Vegas at this moment. The sun’s place in the sky is worked out for the city’s latitude and longitude and its own clock (Pacific Time), wherever in the world you are looking from. As the real sun sets, the shadows lengthen, the sky turns, and the neon, the windows and the street lights come on. The moon is drawn in its real phase.',
      'With the time control you can look at any other hour of today, and then return to now.',
    ],
  },
  {
    id: 'aircraft',
    title: 'The aircraft are real',
    paragraphs: [
      'Aircraft broadcast their position several times a second (a system called ADS‑B). Volunteers around the world run receivers that pick up those broadcasts and share them through the OpenSky Network, a non-profit association that makes the data available for research and education. The aircraft on this table are drawn from those reports, about half a minute behind real time, in the colors of the airline that flies them.',
      'Over the city an aircraft is drawn exactly where it is, so an arrival comes down the real approach onto the runway that is drawn. Farther out, distance and height are squeezed so that aircraft still 25 miles away can be seen arriving at the table’s edge.',
      'When the live feed cannot be reached, the table shows a simulated pattern of typical traffic instead, and says so.',
    ],
  },
  {
    id: 'purpose',
    title: 'A non-commercial, educational exhibit',
    paragraphs: [
      'This exhibit is strictly non-commercial and educational. It carries no advertising and sells nothing. It is not affiliated with, sponsored by or endorsed by any of the places shown; their names are used as a map uses them, and no logos are reproduced.',
      'The facts in the panels were checked against public sources in November 2026. A city that rebuilds itself this often will outdate some of them; corrections are welcome.',
    ],
  },
];

export interface Credit {
  what: string;
  who: string;
  url: string;
  note: string;
}

export const CREDITS: Credit[] = [
  {
    what: 'City model of the Las Vegas Strip corridor',
    who: 'supplied by the World Affairs Council of Las Vegas',
    url: 'https://www.openstreetmap.org/copyright',
    note: 'The buildings of the Strip corridor come from a 3D city model (“Las Vegas, Nevada, USA”, an OpenStreetMap export made with Blender and the BlenderGIS add-on in July 2021). Its author and license are to be confirmed and credited here.',
  },
  {
    what: 'littlecity.io',
    who: 'Derek Yao and contributors',
    url: 'https://github.com/yaoderek/littlecity.io',
    note: 'The rendering system and the feel of the camera are adapted from littlecity.io (MIT License). This exhibit would not work the way it does without it.',
  },
  {
    what: 'Isometric NYC',
    who: 'Andy Coenen',
    url: 'https://github.com/cannoneyed/isometric-nyc',
    note: 'The art style follows Isometric NYC: a whole real city, laid out from map data, shown as one continuous piece of isometric pixel art (MIT License). No code or imagery from it is included; this page draws its own, live.',
  },
  {
    what: 'The OpenSky Network',
    who: 'OpenSky Network association and its volunteer receiver operators',
    url: 'https://opensky-network.org',
    note: 'Live aircraft positions. M. Schäfer, M. Strohmeier, V. Lenders, I. Martinovic and M. Wilhelm, “Bringing Up OpenSky: A Large-scale ADS-B Sensor Network for Research,” Proc. 13th IEEE/ACM IPSN, pp. 83–94, April 2014.',
  },
  {
    what: 'OpenStreetMap',
    who: '© OpenStreetMap contributors',
    url: 'https://www.openstreetmap.org/copyright',
    note: 'Streets, building outlines and heights, the airport’s layout, parks and water are drawn from OpenStreetMap data, available under the Open Database License.',
  },
  {
    what: 'OurAirports',
    who: 'David Megginson and contributors',
    url: 'https://ourairports.com/data/',
    note: 'Runway positions for Harry Reid International (public domain).',
  },
  {
    what: 'Natural Earth',
    who: 'naturalearthdata.com',
    url: 'https://www.naturalearthdata.com/',
    note: 'The outline of the continents shown on the model of Sphere (public domain).',
  },
  {
    what: 'three.js',
    who: 'three.js authors',
    url: 'https://threejs.org/',
    note: 'The WebGL library the renderer is built on (MIT License).',
  },
];

/** A line for places where the credits must be short. */
export const CREDIT_LINE = 'Drawing style adapted from littlecity.io by Derek Yao · inspired by Isometric NYC by Andy Coenen · aircraft: The OpenSky Network · map data © OpenStreetMap contributors';
