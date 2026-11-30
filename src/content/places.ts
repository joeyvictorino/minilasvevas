// What the diorama says about each place: the words in the panel that opens when a landmark or a
// district is chosen. One entry for every model in src/vegas/models (the same id), and entries with
// no model for districts, the airport and the mountains round the rim.
//
// The audience is the World Affairs Council of Las Vegas's: international visitors and the local
// community. So each entry says plainly what the place is, gives two or three things worth knowing,
// and, where there is a true one, a note on how the place ties Las Vegas to the rest of the world.
// Measures are given both ways (feet and metres). Figures were checked against public sources in
// November 2026 (docs/SOURCES.md); a city that rebuilds itself this often will outdate some of them.

import { CITY } from '@/vegas/geo';

export type Kind = 'icon' | 'resort' | 'venue' | 'culture' | 'campus' | 'construction' | 'district' | 'airport' | 'nature';

export const KIND_LABEL: Record<Kind, string> = {
  icon: 'Landmark',
  resort: 'Resort',
  venue: 'Arena & stadium',
  culture: 'Arts & history',
  campus: 'Meeting & learning',
  construction: 'Under construction',
  district: 'District',
  airport: 'Airport',
  nature: 'Mountains & desert',
};

export type AreaId = 'arriving' | 'south' | 'centre' | 'north' | 'east' | 'downtown' | 'valley';

/** The parts of town the list of places is grouped by, in the order a visitor coming up from the south meets them. */
export const AREAS: { id: AreaId; name: string }[] = [
  { id: 'arriving', name: 'Arriving' },
  { id: 'south', name: 'South Strip' },
  { id: 'centre', name: 'Center Strip' },
  { id: 'north', name: 'North Strip' },
  { id: 'east', name: 'East of the Strip' },
  { id: 'downtown', name: 'Downtown' },
  { id: 'valley', name: 'The valley and beyond' },
];

export interface PlaceSite {
  /** Where its label stands: a latitude and longitude, or a point of the table in world units. */
  lat?: number;
  lon?: number;
  world?: [number, number];
  /** How high above the ground the label floats (world units). */
  height?: number;
  /** How much of the table to show when it is chosen (world units across the smaller side of the view). */
  span: number;
  /** Where to look when it is chosen, if not at the label's own place. */
  look?: { lat: number; lon: number };
  /** The ground that belongs to it, for a click that lands on no landmark. */
  region?: 'airfield' | 'west' | 'north' | 'east' | 'south' | { south: number; west: number; north: number; east: number };
}

export interface Place {
  /** A landmark's id is its model's (src/vegas/models/<id>.ts). */
  id: string;
  name: string;
  /** A shorter name for the map label, where the full one is long. */
  short?: string;
  kind: Kind;
  area: AreaId;
  /** One line under the name. */
  tagline: string;
  /** What it is: one or two short paragraphs. */
  about: string[];
  /** Things worth knowing. */
  facts: string[];
  /** Las Vegas as a place where the world meets: how this place is part of that. */
  world?: string;
  /** A few figures: [what, how much]. */
  stats?: [string, string][];
  /** A model-maker's confession, where the table departs from life. */
  note?: string;
  /** How readily its label shows: 1 from the widest view, 2 from nearer, 3 only close by. */
  rank: 1 | 2 | 3;
  /** For a place with no model of its own. */
  site?: PlaceSite;
  /** The best way to look at it, where the usual framing is not: camera yaw and pitch in degrees, world units across. */
  view?: { yaw?: number; pitch?: number; span?: number };
}

export const PLACES: Place[] = [
  // ───────────────────────────────────────── arriving ─────────────────────────────────────────
  {
    id: 'welcome-sign',
    name: '“Welcome to Fabulous Las Vegas” Sign',
    short: 'Welcome Sign',
    kind: 'icon',
    area: 'arriving',
    rank: 1,
    tagline: 'The city’s handshake since 1959',
    about: [
      'Designed by Betty Willis and switched on in 1959, the sign has greeted travelers arriving from the south ever since. Its stretched diamond, starburst and seven silver dollars spelling W‑E‑L‑C‑O‑M‑E are pure mid-century “Googie” design. The back reads “Drive Carefully – Come Back Soon.”',
    ],
    facts: [
      'Willis never copyrighted the design. She called it her gift to the city, which is why it appears on souvenirs all over the world.',
      'The sign does not stand in the City of Las Vegas at all, but about four miles south of the city limits, in the unincorporated town of Paradise.',
      'It was listed on the National Register of Historic Places in 2009 and has run on solar power since 2014.',
    ],
    world: 'A photograph beneath the sign is a ritual for visitors from every continent. So many came that a parking lot was built in the middle of the boulevard in 2008 to make the pilgrimage safer.',
    stats: [['Lit', '1959'], ['Designer', 'Betty Willis'], ['Height', '25 ft (7.6 m)']],
    note: 'The sign is drawn about six times larger than life, so that it can be found and read.',
  },
  {
    id: 'airport',
    name: 'Harry Reid International Airport',
    short: 'Harry Reid Intl (LAS)',
    kind: 'airport',
    area: 'arriving',
    rank: 1,
    tagline: 'Where the world lands, a mile from the Strip',
    about: [
      'Few major airports sit this close to the heart of their city: aircraft on final approach pass within sight of the resort towers, and the runways end barely a mile from Mandalay Bay. A private airfield of the 1940s became McCarran Field in 1948, when the airlines moved in, and was renamed in December 2021 for Harry Reid, Nevada’s longtime U.S. senator.',
      'The aircraft moving over this table are real: their positions come from live ADS‑B reports gathered by the OpenSky Network.',
    ],
    facts: [
      'A record 58.4 million passengers passed through in 2024, and about 55 million in 2025.',
      'Passengers can play slot machines at the gates: there are more than a thousand in the terminals.',
      'The longest runway is about 2.8 miles (4.5 km) long. In the thin, hot air of a desert summer, aircraft need the extra room to take off.',
    ],
    world: 'Nonstop flights link Las Vegas with cities across North America, Europe, Latin America and Asia, among them London, Paris, Frankfurt, Amsterdam, Seoul, Mexico City, Panama City and Toronto.',
    stats: [['Airline service since', '1948'], ['Code', 'LAS'], ['Runways', '4'], ['Elevation', '2,181 ft (665 m)']],
    site: { lat: 36.0846, lon: -115.1502, height: 0.9, span: 44, region: 'airfield' },
    view: { pitch: 38 },
  },

  // ───────────────────────────────────────── south Strip ───────────────────────────────────────
  {
    id: 'allegiant-stadium',
    name: 'Allegiant Stadium',
    kind: 'venue',
    area: 'south',
    rank: 1,
    tagline: 'The black-glass home of the Las Vegas Raiders',
    about: [
      'Opened in 2020, this 65,000-seat domed stadium is home to the NFL’s Las Vegas Raiders and to UNLV football. Its sleek black skin earned it the nickname “the Death Star.” Giant doors at the north end slide open to frame a view of the Strip.',
    ],
    facts: [
      'The natural-grass field lives outside in the sun on a tray weighing about 9,500 tons, and rolls into the building on rails for game day.',
      'Inside stands the Al Davis Memorial Torch, more than 85 feet (26 m) tall and billed as the largest 3D-printed structure in the world.',
      'Super Bowl LVIII was played here in February 2024, the first Super Bowl held in Nevada.',
    ],
    world: 'The stadium is a stage for world football too: it hosted the 2021 CONCACAF Gold Cup final and matches of the 2024 Copa América, including a quarter-final between Uruguay and Brazil.',
    stats: [['Opened', '2020'], ['Seats', 'about 65,000'], ['Cost', 'about $1.9 billion']],
  },
  {
    id: 'mandalay-bay',
    name: 'Mandalay Bay',
    kind: 'resort',
    area: 'south',
    rank: 2,
    tagline: 'A gold tower, a sand beach and a shark reef in the desert',
    about: [
      'The gold-glass tower at the south end of the Strip opened in 1999 on the site of the old Hacienda. Behind it lies an 11-acre beach with real sand and a wave pool; inside, the Shark Reef Aquarium holds well over a million gallons of seawater.',
    ],
    facts: [
      'Its convention center is one of the largest in the United States, and its roof carries one of the country’s largest rooftop solar arrays.',
      'A free tram links Mandalay Bay with its neighbors Luxor and Excalibur.',
    ],
    world: 'With about two million square feet of meeting space, this is one of the places where trade shows bring delegates from around the world to the south end of the Strip.',
    stats: [['Opened', '1999'], ['Tower', '480 ft (146 m)'], ['Rooms', 'about 3,200']],
  },
  {
    id: 'luxor',
    name: 'Luxor',
    kind: 'resort',
    area: 'south',
    rank: 1,
    tagline: 'A black glass pyramid under the brightest beam on Earth',
    about: [
      'A 30-story pyramid of dark glass, opened in 1993, with a sphinx at its door and an obelisk at the curb. Guests ride “inclinators,” elevators that climb the pyramid’s edges at 39 degrees, to rooms that line its sloping walls around one of the largest atriums in the world.',
    ],
    facts: [
      'The Sky Beam at its tip is made by 39 xenon lamps of 7,000 watts each, and is billed as the strongest beam of light in the world. On a clear night it is said to be visible to airline pilots as far away as Los Angeles.',
      'The beam draws clouds of moths and other insects, and with them the bats and owls that feed on them.',
      'Its sphinx, more than 100 feet (30 m) high, is taller than the Great Sphinx of Giza.',
    ],
    stats: [['Opened', '1993'], ['Height', 'about 350 ft (107 m)'], ['Stories', '30']],
  },
  {
    id: 'excalibur',
    name: 'Excalibur',
    kind: 'resort',
    area: 'south',
    rank: 3,
    tagline: 'A storybook castle from the age of themed Las Vegas',
    about: [
      'When it opened in 1990 with more than 4,000 rooms, Excalibur was the largest hotel in the world. Its bright turrets belong to the early 1990s, when Las Vegas reinvented itself as a destination for families and built castles, pyramids and pirate ships.',
    ],
    facts: [
      'A jousting dinner show has been performed in its arena since 1990; the present one, “Tournament of Kings,” since 1999.',
      'Castles of this kind owe a debt to Neuschwanstein in Bavaria, the nineteenth-century fantasy that also inspired Disney.',
    ],
    stats: [['Opened', '1990'], ['Rooms', 'about 4,000']],
  },
  {
    id: 'ballpark',
    name: 'Athletics Ballpark',
    short: 'A’s Ballpark',
    kind: 'construction',
    area: 'south',
    rank: 3,
    tagline: 'Major League Baseball’s future home, rising where the Tropicana stood',
    about: [
      'Here stood the Tropicana, “the Tiffany of the Strip,” from 1957 until it was imploded in October 2024. In its place a 33,000-seat ballpark is being built for Major League Baseball’s Athletics, planned to open for the 2028 season.',
    ],
    facts: [
      'The design, by the Danish firm Bjarke Ingels Group with HNTB, has five overlapping roof shells and a great glass wall that looks up the Strip.',
      'The Athletics began in Philadelphia in 1901 and moved to Kansas City and then to Oakland before choosing Las Vegas.',
      'The park is roofed against the desert summer, when afternoon temperatures pass 104°F (40°C).',
    ],
    world: 'Its architects are based in Copenhagen: one more example of the international design talent that Las Vegas draws.',
    stats: [['Planned opening', '2028'], ['Seats', 'about 33,000']],
    note: 'The Tropicana’s buildings have been taken off the table. The ballpark is not drawn until it is built.',
  },
  {
    id: 'new-york-new-york',
    name: 'New York‑New York',
    kind: 'resort',
    area: 'south',
    rank: 2,
    tagline: 'The Manhattan skyline with a roller coaster through it',
    about: [
      'Opened in 1997, the hotel’s towers are scaled-down New York skyscrapers, led by an Empire State Building of 47 stories. Out front stand a 150-foot (46 m) Statue of Liberty and a Brooklyn Bridge; the Big Apple Coaster loops around the skyline.',
    ],
    facts: [
      'In 2010 the U.S. Postal Service put this replica, not the real Statue of Liberty, on a “forever” stamp by mistake. The sculptor of the Las Vegas statue was later awarded $3.5 million.',
      'After September 11, 2001, visitors spontaneously left flowers, flags and T‑shirts along the fence in front of the replica harbor. Thousands of those tributes are now kept in the library of UNLV.',
    ],
    stats: [['Opened', '1997'], ['Tallest tower', '529 ft (161 m)']],
  },
  {
    id: 'mgm-grand',
    name: 'MGM Grand',
    kind: 'resort',
    area: 'south',
    rank: 2,
    tagline: 'The emerald giant behind the bronze lion',
    about: [
      'The green-glass MGM Grand opened in 1993 with just over 5,000 rooms, then the most of any hotel in the world, and it is still among the largest. A 45-foot (14 m) bronze lion guards the corner of Tropicana Avenue, and the Grand Garden Arena behind it has staged many of boxing’s most-watched fights.',
    ],
    facts: [
      'The lion is billed as the largest bronze statue in the United States; it weighs about 50 tons.',
      'With the neighboring Excalibur, New York‑New York and the ballpark site, this crossroads is joined by footbridges, so that people never have to cross the traffic.',
    ],
    world: 'A lesson in cultural awareness: guests originally entered through a giant lion’s mouth. Many visitors from Asia considered that unlucky, and the entrance was rebuilt in the late 1990s.',
    stats: [['Opened', '1993'], ['Rooms', 'about 4,800'], ['Tower', '293 ft (89 m)']],
  },
  {
    id: 't-mobile-arena',
    name: 'T‑Mobile Arena',
    kind: 'venue',
    area: 'south',
    rank: 2,
    tagline: 'Home ice in the desert',
    about: [
      'This 20,000-seat arena opened in 2016, and a year later became home to the city’s first major-league team: the Vegas Golden Knights of the National Hockey League. They reached the Stanley Cup Final in their very first season, and won the Cup on this ice in 2023.',
    ],
    facts: [
      'Park MGM, the resort next door, reopened in 2020 as the Strip’s first smoke-free casino resort.',
      'The arena is one of the world’s busiest venues for championship boxing and mixed martial arts.',
    ],
    world: 'Hockey in the Mojave Desert, played by a roster drawn from Canada, the United States and across Europe: few things show better how international a city’s home team can be.',
    stats: [['Opened', '2016'], ['Seats', 'up to 20,000']],
  },

  // ───────────────────────────────────────── centre Strip ──────────────────────────────────────
  {
    id: 'aria',
    name: 'Aria & CityCenter',
    short: 'CityCenter',
    kind: 'resort',
    area: 'centre',
    rank: 2,
    tagline: 'A city within the city, by some of the world’s leading architects',
    about: [
      'CityCenter opened in December 2009 as the largest privately financed development in U.S. history. Instead of a theme it offered architecture: Aria’s two curving glass towers by Pelli Clarke Pelli, the crescent of Vdara by Rafael Viñoly, Helmut Jahn’s leaning Veer Towers and Daniel Libeskind’s jagged Shops at Crystals.',
    ],
    facts: [
      'The two yellow Veer Towers lean five degrees in opposite directions.',
      'Behind Aria’s front desk hangs “Silver River” by Maya Lin: the course of the Colorado River, more than 80 feet (24 m) long, cast in reclaimed silver.',
      'A sixth tower, designed by Norman Foster, was found to have construction defects, never opened, and was taken down floor by floor.',
    ],
    world: 'Its designers were born in Argentina, Uruguay, Germany, Poland, Britain and the United States: an international cast for a single city block.',
    stats: [['Opened', '2009'], ['Aria towers', 'about 600 ft (183 m)'], ['Cost', 'about $8.5 billion']],
  },
  {
    id: 'cosmopolitan',
    name: 'The Cosmopolitan',
    short: 'Cosmopolitan',
    kind: 'resort',
    area: 'centre',
    rank: 3,
    tagline: 'Two slim towers on what was once a parking lot',
    about: [
      'Opened in December 2010 on a site of less than nine acres, The Cosmopolitan is built upward: casino, theaters and pools are stacked on top of one another. Unusually for the Strip, most of its rooms have open-air terraces.',
    ],
    facts: [
      'Its three-story Chandelier bar is draped in about two million crystal beads.',
      'From its terraces guests look straight down on the Fountains of Bellagio next door.',
    ],
    world: 'A story of global finance: when the developer defaulted in the 2008 crisis, Germany’s Deutsche Bank took over the half-built towers and finished the resort itself.',
    stats: [['Opened', '2010'], ['Height', '603 ft (184 m)']],
  },
  {
    id: 'planet-hollywood',
    name: 'Planet Hollywood',
    kind: 'resort',
    area: 'centre',
    rank: 3,
    tagline: 'Where the Aladdin stood, and Elvis married Priscilla',
    about: [
      'This was the site of the Aladdin, where Elvis Presley married Priscilla Beaulieu on May 1, 1967. The old hotel was imploded in 1998, a new Aladdin opened in 2000, and it became Planet Hollywood in 2007. The Miracle Mile Shops wrap around the casino.',
    ],
    facts: [
      'Britney Spears’s residency in its theater (2013–2017) is credited with making Las Vegas residencies fashionable for pop stars at the height of their careers.',
    ],
    world: 'Its theater has hosted the Miss Universe pageant several times, with contestants from more than 80 countries.',
    stats: [['Opened', '2000 (as the Aladdin)'], ['Renamed', '2007']],
  },
  {
    id: 'bellagio',
    name: 'Bellagio',
    kind: 'resort',
    area: 'centre',
    rank: 1,
    tagline: 'Fountains that dance on an eight-acre lake',
    about: [
      'Named for the village on Italy’s Lake Como, Bellagio opened in 1998 on the site of the Dunes, and brought a new elegance to the Strip. On the lake in front of it, more than 1,200 nozzles and nearly 4,800 lights are choreographed to music, throwing water as high as 460 feet (140 m).',
    ],
    facts: [
      'The lobby ceiling holds “Fiori di Como”: about 2,000 hand-blown glass flowers by the artist Dale Chihuly.',
      'The lake is filled from wells that once watered the Dunes golf course, not from the city’s drinking supply.',
      'At $1.6 billion, it was the most expensive hotel ever built when it opened.',
      'On this table the fountains keep the real timetable: a show every half hour from 3 p.m. (from noon at weekends) and every 15 minutes from 8 p.m. to midnight.',
    ],
    world: 'Its glass-roofed Conservatory is replanted five times a year. One of the five displays celebrates the Lunar New Year, a welcome to the many visitors who come from Asia each winter.',
    stats: [['Opened', '1998'], ['Rooms', 'about 3,900'], ['Fountain height', 'up to 460 ft (140 m)']],
  },
  {
    id: 'paris',
    name: 'Paris Las Vegas',
    short: 'Paris',
    kind: 'resort',
    area: 'centre',
    rank: 1,
    tagline: 'A half-scale Eiffel Tower over the Strip',
    about: [
      'Opened in 1999, the resort gathers Paris into a few acres: an Eiffel Tower 540 feet (165 m) tall, half the height of the original, an Arc de Triomphe at two-thirds scale, the fronts of the Opéra and the Louvre, and a Montgolfier balloon for a sign. Three of the tower’s four legs come down through the casino’s roof.',
    ],
    facts: [
      'The tower was first planned at full size. With the airport’s flight paths so near, it was built at half the height.',
      'Its builders worked from Gustave Eiffel’s original drawings.',
      'At night the tower sparkles with a show of lights, as the one in Paris does on the hour.',
    ],
    world: 'The French actress Catherine Deneuve was the guest of honor when the tower’s lights were first switched on in 1999.',
    stats: [['Opened', '1999'], ['Tower', '540 ft (165 m)']],
  },
  {
    id: 'caesars-palace',
    name: 'Caesars Palace',
    kind: 'resort',
    area: 'centre',
    rank: 1,
    tagline: 'An empire of columns, fountains and champions since 1966',
    about: [
      'Jay Sarno opened Caesars Palace in 1966 and with it invented the themed resort. There is no apostrophe in the name: every guest was to feel like a Caesar. Six towers now surround its pools and temples, and its Colosseum, built in 2003 for Céline Dion, reinvented the Las Vegas residency.',
    ],
    facts: [
      'On New Year’s Eve 1967 the stunt rider Evel Knievel tried to jump the fountains on a motorcycle. He crashed, and was famous overnight.',
      'Its outdoor arenas staged some of boxing’s greatest nights, from Muhammad Ali to “Sugar” Ray Leonard.',
    ],
    world: 'Formula 1 raced here first. In 1981 and 1982 the world championship was decided on a circuit laid out in the hotel’s parking lot, four decades before the Las Vegas Grand Prix.',
    stats: [['Opened', '1966'], ['Rooms', 'about 4,000'], ['Colosseum', '4,300 seats']],
  },
  {
    id: 'flamingo',
    name: 'Flamingo',
    kind: 'resort',
    area: 'centre',
    rank: 2,
    tagline: 'The oldest resort on the Strip, pink since 1946',
    about: [
      'The Flamingo opened the day after Christmas 1946, backed by the mobster Benjamin “Bugsy” Siegel, and is the oldest resort still in business on the Strip. Nothing of the original buildings survives, but real Chilean flamingos live in the gardens behind the towers.',
    ],
    facts: [
      'Siegel was shot dead in Beverly Hills six months after the opening. The murder has never been solved.',
      'Its plumes of pink and orange neon are among the best-known signs on the boulevard.',
    ],
    stats: [['Opened', '1946']],
  },
  {
    id: 'linq',
    name: 'The LINQ & Harrah’s',
    short: 'The LINQ',
    kind: 'resort',
    area: 'centre',
    rank: 3,
    tagline: 'A street made for strolling, leading to the big wheel',
    about: [
      'The LINQ Promenade, opened in 2014, is an open-air street of shops and restaurants that runs from the Strip to the High Roller: a rare place on the boulevard designed for walking. The LINQ hotel beside it was the Imperial Palace from 1979 to 2012; Harrah’s, to the north, opened in 1973 as the Holiday Casino.',
    ],
    facts: [
      'A zip line carries riders the length of the promenade, from a launch tower more than 100 feet (30 m) high.',
    ],
    stats: [['Promenade opened', '2014']],
  },
  {
    id: 'high-roller',
    name: 'High Roller',
    kind: 'icon',
    area: 'centre',
    rank: 1,
    tagline: 'A 550-foot observation wheel above the Strip',
    about: [
      'At 550 feet (167.6 m), the High Roller was the tallest observation wheel in the world when it opened in 2014, and it is still the tallest in the Americas. Each of its 28 glass cabins holds up to 40 people, and one turn takes half an hour.',
    ],
    facts: [
      'The wheel does not stop for boarding: it turns at about one foot a second, slowly enough to step on and off.',
      'About 2,000 LED lights can turn the rim any color.',
      'The wheel on this table turns at the same pace: once round in half an hour. Watch a cabin for a minute.',
    ],
    world: 'Giant wheels are a friendly contest between cities: the London Eye (2000), the Singapore Flyer (2008), the High Roller (2014), and since 2021 Ain Dubai, which took the record at 820 feet (250 m).',
    stats: [['Opened', '2014'], ['Height', '550 ft (167.6 m)'], ['Cabins', '28']],
  },
  {
    id: 'hard-rock',
    name: 'Hard Rock Las Vegas',
    short: 'Hard Rock (The Mirage)',
    kind: 'construction',
    area: 'centre',
    rank: 3,
    tagline: 'Where The Mirage began the age of the megaresort, a guitar is rising',
    about: [
      'The Mirage opened here in 1989 with a volcano that erupted every evening, an indoor rainforest and the white tigers of Siegfried & Roy. It was the first new resort on the Strip in sixteen years, and the model for everything that followed. It closed in July 2024.',
      'Its new owner, Hard Rock International, is rebuilding it as Hard Rock Las Vegas, with a hotel tower in the shape of a guitar about 660 feet (200 m) tall, planned to open in late 2027.',
    ],
    facts: [
      'Hard Rock International is owned by the Seminole Tribe of Florida, the first Native American tribe to run a casino resort on the Strip.',
      'Cirque du Soleil’s “The Beatles LOVE” played at The Mirage for eighteen years.',
    ],
    stats: [['The Mirage', '1989–2024'], ['Planned reopening', 'late 2027']],
    note: 'The table shows the hotel tower of The Mirage, which is being kept. The guitar tower is not drawn until it is finished.',
  },
  {
    id: 'venetian',
    name: 'The Venetian & The Palazzo',
    short: 'The Venetian',
    kind: 'resort',
    area: 'centre',
    rank: 2,
    tagline: 'Venice rebuilt, canals and gondoliers included',
    about: [
      'On the site of the Sands, where the Rat Pack played, The Venetian opened in 1999 with its own Campanile, Rialto Bridge and Doge’s Palace, and gondoliers who sing along indoor and outdoor canals. With The Palazzo next door, it forms one of the largest hotels in the world, with more than 7,000 suites.',
    ],
    facts: [
      'The Palazzo tower rises 642 feet (196 m), among the tallest buildings in Nevada.',
      'The exhibition halls behind it made a discovery that changed Las Vegas: convention visitors fill hotel rooms in the middle of the week, when tourists do not.',
    ],
    world: 'The resort-and-convention model perfected here was carried across the Pacific: its founders went on to build The Venetian Macao and Singapore’s Marina Bay Sands.',
    stats: [['Opened', '1999'], ['Suites', 'more than 7,000'], ['Palazzo tower', '642 ft (196 m)']],
  },
  {
    id: 'sphere',
    name: 'Sphere',
    kind: 'icon',
    area: 'centre',
    rank: 1,
    tagline: 'The largest spherical building in the world, and its biggest screen',
    about: [
      'Sphere opened in September 2023 with a residency by the Irish band U2. It is 366 feet (112 m) tall and 516 feet (157 m) wide. Its skin is a screen of about 1.2 million LED “pucks” that can turn the whole building into an eye, a basketball, the Moon, or the Earth.',
      'Inside, the world’s highest-resolution LED screen wraps over and around about 17,600 seats.',
    ],
    facts: [
      'At about $2.3 billion it is the most expensive entertainment venue ever built in Las Vegas.',
      'Its sound system, by a company from Berlin, aims sound through the screen so precisely that different sections of the audience can hear different things.',
    ],
    world: 'A second Sphere is planned for Abu Dhabi. On this table, the building shows the Earth turning.',
    stats: [['Opened', '2023'], ['Height', '366 ft (112 m)'], ['Width', '516 ft (157 m)']],
  },
  {
    id: 'treasure-island',
    name: 'Treasure Island',
    short: 'Treasure Island (TI)',
    kind: 'resort',
    area: 'centre',
    rank: 3,
    tagline: 'Pirate ships on the Strip',
    about: [
      'Opened in 1993, Treasure Island staged free pirate battles in the cove at its door for twenty years, with full-size ships, cannon fire and a sinking, and crowds that stopped traffic on the boulevard. The shows ended in 2013; the ships are still moored there.',
    ],
    facts: [
      'It was built by the developer of The Mirage next door, and the two were once joined by a tram.',
    ],
    world: '“Mystère” has played here since 1993. It was the first permanent show anywhere by Cirque du Soleil of Montreal, whose international casts became as much a part of Las Vegas as the casinos.',
    stats: [['Opened', '1993']],
  },

  // ───────────────────────────────────────── north Strip ───────────────────────────────────────
  {
    id: 'wynn',
    name: 'Wynn & Encore',
    short: 'Wynn',
    kind: 'resort',
    area: 'north',
    rank: 2,
    tagline: 'Twin bronze arcs where the Desert Inn stood',
    about: [
      'Wynn Las Vegas (2005) and Encore (2008) stand where the Desert Inn stood for fifty years. Their curving bronze towers hide behind a man-made hill of pines and waterfalls, which turns the usual Las Vegas idea around: the spectacle faces the guests, not the street.',
    ],
    facts: [
      'In 1966 the reclusive billionaire Howard Hughes moved into the top floors of the Desert Inn. Asked to leave, he bought the hotel instead.',
      'Behind the towers lies the only golf course on the Strip.',
    ],
    world: 'Like several of its neighbors, the company behind it also built resorts in Macau, linking the fortunes of the Strip to those of the Pearl River Delta.',
    stats: [['Opened', '2005 (Encore 2008)'], ['Wynn tower', '613 ft (187 m)'], ['Encore tower', '631 ft (192 m)']],
  },
  {
    id: 'convention-center',
    name: 'Las Vegas Convention Center',
    short: 'Convention Center',
    kind: 'campus',
    area: 'east',
    rank: 1,
    tagline: 'Where the world’s industries meet',
    about: [
      'Since 1959 the Convention Center has driven the city’s other economy: meetings. With the West Hall, added in 2021, it offers about 2.5 million square feet of exhibition space, among the most of any convention center in the country. Each January the technology show CES fills it with well over 100,000 people.',
    ],
    facts: [
      'The Beatles played two shows here on August 20, 1964.',
      'Beneath the campus, tunnels dug by The Boring Company carry visitors between the halls in electric cars.',
      'For some three decades Las Vegas has hosted more of the country’s largest trade shows than any other city.',
    ],
    world: 'A delegate from Seoul, São Paulo or Stuttgart is as typical a Las Vegas visitor as a weekend tourist. About six million people a year come to the city for a meeting. At CES in 2026, more than a third of the 148,000 who attended came from outside the United States, from some 140 countries.',
    stats: [['Opened', '1959'], ['Exhibit space', 'about 2.5 million sq ft'], ['West Hall', '2021']],
  },
  {
    id: 'westgate',
    name: 'Westgate Las Vegas',
    short: 'Westgate',
    kind: 'resort',
    area: 'east',
    rank: 3,
    tagline: 'The house that Elvis filled 636 times',
    about: [
      'Kirk Kerkorian opened it in 1969 as the International, billed as the largest hotel in the world, with Barbra Streisand on its stage. Weeks later Elvis Presley began the engagement that defined Las Vegas entertainment: 636 sold-out shows between 1969 and 1976. For four decades it was the Las Vegas Hilton.',
    ],
    facts: [
      'A bronze statue of Elvis stands in the lobby.',
      'It played the “Whyte House” casino in the James Bond film “Diamonds Are Forever” (1971).',
      'Three-winged towers became a familiar shape on the Strip: look for them at Treasure Island, Mandalay Bay and Bellagio.',
    ],
    world: 'Its three-winged “Y” tower, by the architect Martin Stern Jr., was inspired by a building made for international cooperation: UNESCO’s headquarters in Paris.',
    stats: [['Opened', '1969'], ['Elvis’s shows', '636']],
  },
  {
    id: 'resorts-world',
    name: 'Resorts World Las Vegas',
    short: 'Resorts World',
    kind: 'resort',
    area: 'north',
    rank: 2,
    tagline: 'A Malaysian company’s $4.3 billion wager on the north Strip',
    about: [
      'Opened in June 2021 on the site of the Stardust, Resorts World was the first resort built from the ground up on the Strip in more than a decade and, at $4.3 billion, the most expensive single resort the city had seen. Its three red towers hold about 3,500 rooms.',
    ],
    facts: [
      'The LED screen on its west tower covers about 100,000 square feet, one of the largest on any building in the world.',
      'The site stood half-built for years after an earlier project was halted by the 2008 financial crisis.',
    ],
    world: 'The resort belongs to the Genting Group of Malaysia, whose first resort opened in the cool highlands above Kuala Lumpur in 1971.',
    stats: [['Opened', '2021'], ['Rooms', 'about 3,500'], ['Cost', '$4.3 billion']],
  },
  {
    id: 'fontainebleau',
    name: 'Fontainebleau Las Vegas',
    short: 'Fontainebleau',
    kind: 'resort',
    area: 'north',
    rank: 2,
    tagline: 'Nevada’s tallest hotel, sixteen years in the making',
    about: [
      'Work began in 2007 and stopped, about 70 percent done, in the financial crisis of 2009. The blue tower then stood empty for more than a decade, changing owners and names, until its original developer bought it back and opened it in December 2023.',
    ],
    facts: [
      'At 737 feet (225 m) and 67 stories it is the tallest habitable building in Nevada. Only the STRAT’s tower stands higher.',
      'It is the sister of the Fontainebleau in Miami Beach, a landmark of 1950s resort architecture.',
    ],
    stats: [['Opened', '2023'], ['Height', '737 ft (225 m)'], ['Rooms', 'about 3,600']],
  },
  {
    id: 'circus-circus',
    name: 'Circus Circus',
    kind: 'resort',
    area: 'north',
    rank: 2,
    tagline: 'The big top that brought families to the Strip',
    about: [
      'Jay Sarno, who created Caesars Palace, opened Circus Circus in 1968 as a casino under a pink-and-white big top, with trapeze artists flying above the gamblers and, at first, no hotel rooms at all. Free circus acts still perform on its midway. Behind the hotel, the Adventuredome is a five-acre theme park under a dome of pink glass.',
    ],
    facts: [
      'Lucky the Clown, its 123-foot (37 m) neon sign, has waved at the boulevard since 1976.',
      'The casino appears in the James Bond film “Diamonds Are Forever” (1971).',
    ],
    world: 'Its ring has long been a stage for circus families and acrobats from around the world.',
    stats: [['Opened', '1968'], ['Adventuredome', '1993']],
  },
  {
    id: 'sahara',
    name: 'Sahara Las Vegas',
    short: 'Sahara',
    kind: 'resort',
    area: 'north',
    rank: 3,
    tagline: 'A survivor of the Rat Pack years at the top of the Strip',
    about: [
      'The Sahara opened in 1952 as “the jewel of the desert” and was a second home to the entertainers of the Rat Pack era. It closed in 2011, reopened under another name in 2014, and took back its historic name in 2019. The Las Vegas Monorail ends at its door.',
    ],
    facts: [
      'The Beatles stayed here in 1964, when they played the Convention Center down the road.',
      'Scenes of the original “Ocean’s 11” (1960) were filmed in its casino.',
    ],
    stats: [['Opened', '1952']],
  },
  {
    id: 'strat',
    name: 'The STRAT',
    kind: 'icon',
    area: 'north',
    rank: 1,
    tagline: 'The tallest observation tower in the United States',
    about: [
      'At 1,149 feet (350 m), the tower that opened in 1996 as the Stratosphere is the tallest freestanding observation tower in the country and the tallest structure in Nevada. The pod at its top holds an observation deck, a revolving restaurant, and thrill rides that swing their riders out over the edge.',
    ],
    facts: [
      'The tower marks a border. It stands inside the City of Las Vegas; most of the Strip to its south lies outside the city limits.',
      'Its builder wanted it taller still: more than 1,800 feet. The city capped its height, and aviation authorities objected even so, with the airport only a few miles away.',
      'SkyJump, a controlled descent of about 829 feet (253 m) from the pod, is among the highest of its kind in the world.',
    ],
    world: 'In the Western Hemisphere only one freestanding tower is taller: the CN Tower in Toronto.',
    stats: [['Opened', '1996'], ['Height', '1,149 ft (350 m)']],
  },

  // ───────────────────────────────────────── east of the Strip ─────────────────────────────────
  {
    id: 'unlv',
    name: 'University of Nevada, Las Vegas',
    short: 'UNLV',
    kind: 'campus',
    area: 'east',
    rank: 2,
    tagline: 'The city’s university, and a stage for national debate',
    about: [
      'Founded in 1957 on open desert east of the Strip, UNLV now teaches about 33,000 students and holds the top research ranking given to American universities. Its college of hospitality, with the Strip for a classroom, is counted among the best in the world. The round Thomas & Mack Center is home to Runnin’ Rebels basketball.',
    ],
    facts: [
      'UNLV has repeatedly been ranked among the most ethnically diverse campuses in the United States.',
      'Rodeo’s National Finals have been held in the Thomas & Mack Center every December since 1985, with a single exception in 2020.',
    ],
    world: 'The final debate of the 2016 U.S. presidential campaign was held here on October 19, 2016, and watched around the world.',
    stats: [['Founded', '1957'], ['Students', 'about 33,000'], ['Thomas & Mack Center', '1983']],
  },
  {
    id: 'grand-prix-plaza',
    name: 'Grand Prix Plaza',
    kind: 'venue',
    area: 'east',
    rank: 2,
    tagline: 'Formula 1’s permanent home in Las Vegas',
    about: [
      'Formula 1 bought this 39-acre site and built a four-level pit building of about 300,000 square feet for the Las Vegas Grand Prix, first run in November 2023. The 3.8-mile (6.2 km) street circuit starts here, sweeps around Sphere, and runs flat out down the Strip at more than 200 mph (320 km/h), on a Saturday night under the lights.',
    ],
    facts: [
      'The race is 50 laps, and the straight along the Strip is 1.2 miles (1.9 km) long.',
      'Unusually, Formula 1 is its own promoter here: it bought the land and stages the race itself.',
    ],
    world: 'The world’s best drivers, teams based mostly in Europe, and a television audience on every continent: for one weekend a year the Strip is a stage for a truly global sport.',
    stats: [['First race', '2023'], ['Circuit', '3.8 mi (6.2 km)'], ['Laps', '50']],
  },

  // ───────────────────────────────────────── downtown ──────────────────────────────────────────
  {
    id: 'wedding-chapel',
    name: 'A Little White Wedding Chapel',
    short: 'Little White Chapel',
    kind: 'icon',
    area: 'downtown',
    rank: 3,
    tagline: 'The wedding capital of the world, drive-through included',
    about: [
      'Nevada has long made marrying easy: no waiting period and no blood test. This chapel has been at it since the 1950s, and has married film stars, athletes and hundreds of thousands of others. In 1991 it added the “Tunnel of Love,” a drive-through window for couples who would rather not leave the car.',
    ],
    facts: [
      'Among those married here: Michael Jordan, Bruce Willis and Demi Moore, Britney Spears, and Jennifer Lopez and Ben Affleck.',
      'The county’s Marriage License Bureau is open until midnight every day of the year.',
    ],
    world: 'Clark County issues about 80,000 marriage licenses a year, to couples who come from all over the world.',
    stats: [['Founded', '1950s'], ['Drive-through', '1991']],
  },
  {
    id: 'arts-district',
    name: 'The Arts District',
    short: 'Arts District',
    kind: 'district',
    area: 'downtown',
    rank: 3,
    tagline: 'Murals, galleries and breweries between Downtown and the Strip',
    about: [
      'Called “18b” after the eighteen blocks first set aside for it in 1998, this neighborhood of low warehouses along Main Street is where the city’s own people go: studios, antique shops, small theaters, coffee roasters and craft breweries, with murals on most of the walls.',
    ],
    facts: [
      'First Friday, a monthly art walk and street festival, has filled its streets since 2002.',
    ],
    site: { lat: 36.1588, lon: -115.1532, height: 0.5, span: 16, region: { south: 36.1535, west: -115.1585, north: 36.1632, east: -115.1487 } },
  },
  {
    id: 'smith-center',
    name: 'The Smith Center for the Performing Arts',
    short: 'The Smith Center',
    kind: 'culture',
    area: 'downtown',
    rank: 2,
    tagline: 'The city’s concert hall, in the spirit of Hoover Dam',
    about: [
      'Opened in 2012 on former railroad yards, The Smith Center gave Las Vegas the home for music, dance and theater that a region of two million people had lacked. Its limestone Art Deco design borrows from Hoover Dam, and its bell tower holds a carillon of 47 bells. The 2,050-seat Reynolds Hall is home to the Las Vegas Philharmonic and Nevada Ballet Theatre.',
    ],
    facts: [
      'It was built with a gift of $150 million from the Donald W. Reynolds Foundation, one of the largest ever made to the performing arts in the United States.',
      'A few steps away stands the Lou Ruvo Center for Brain Health, whose rippling steel roof was designed by Frank Gehry.',
    ],
    stats: [['Opened', '2012'], ['Reynolds Hall', '2,050 seats'], ['Carillon', '47 bells']],
  },
  {
    id: 'fremont-street',
    name: 'Fremont Street Experience',
    short: 'Fremont Street',
    kind: 'icon',
    area: 'downtown',
    rank: 1,
    tagline: 'Glitter Gulch: where Las Vegas began',
    about: [
      'Las Vegas was born here in May 1905, when a railroad auctioned off lots beside its new depot. Fremont Street had the town’s first paved road and, when Nevada legalized gambling in 1931, its first gaming license; its wall of neon earned it the name “Glitter Gulch.”',
      'Since 1995 four blocks have been a pedestrian mall under a canopy 1,375 feet (419 m) long. Its underside is one enormous video screen of more than 16 million pixels.',
    ],
    facts: [
      'Vegas Vic, the 40-foot (12 m) neon cowboy, has stood over the street since 1951.',
      'The Plaza hotel at the head of the street stands where the railroad depot was: the spot where the town was auctioned.',
    ],
    world: 'The Golden Nugget lives up to its name: in 1981 it bought the “Hand of Faith,” the largest gold nugget ever found with a metal detector, about 60 pounds (27 kg), unearthed in Australia the year before.',
    stats: [['Canopy opened', '1995'], ['Length', '1,375 ft (419 m)'], ['Town founded', '1905']],
  },
  {
    id: 'downtown',
    name: 'Downtown Las Vegas',
    short: 'Downtown',
    kind: 'district',
    area: 'downtown',
    rank: 1,
    tagline: 'The original townsite of 1905',
    about: [
      'Before the Strip there was Downtown: the grid of streets laid out by the railroad in 1905. It still runs parallel to the tracks rather than to the compass, and you can see it turn against the rest of the valley on this table. City Hall, the courts and the old casinos of Fremont Street are all here.',
    ],
    facts: [
      '“Las Vegas” is Spanish for “the meadows”: springs made this spot a green stopping place in the desert.',
      'About 680,000 people live in the City of Las Vegas itself; the whole valley is home to about 2.4 million.',
    ],
    world: 'The meadows got their name in 1829 from traders on the Old Spanish Trail, the caravan route that linked Santa Fe with Los Angeles when both were part of Mexico.',
    site: { lat: 36.1672, lon: -115.1462, height: 1.6, span: 30, look: { lat: 36.169, lon: -115.1435 }, region: { south: 36.1632, west: -115.158, north: 36.178, east: -115.132 } },
  },
  {
    id: 'mob-museum',
    name: 'The Mob Museum',
    kind: 'culture',
    area: 'downtown',
    rank: 3,
    tagline: 'Organized crime on trial, in the courtroom where it happened',
    about: [
      'The National Museum of Organized Crime and Law Enforcement fills the federal courthouse and post office of 1933, one of the oldest buildings Downtown. In its second-floor courtroom, in 1950, a U.S. Senate committee held one of the hearings that first exposed the Mob to the American public.',
    ],
    facts: [
      'The museum opened on February 14, 2012: the anniversary of Chicago’s St. Valentine’s Day Massacre of 1929, whose bullet-marked brick wall is on display inside.',
      'The basement holds a working distillery and a speakeasy.',
    ],
    world: 'Its galleries follow organized crime to the present day, as a business that crosses borders as easily as any other.',
    stats: [['Museum opened', '2012'], ['Courthouse built', '1933']],
  },
  {
    id: 'container-park',
    name: 'Downtown Container Park',
    short: 'Container Park',
    kind: 'culture',
    area: 'downtown',
    rank: 3,
    tagline: 'A village of shipping containers, guarded by a fire-breathing mantis',
    about: [
      'Opened in 2013 as part of a technology entrepreneur’s plan to revive Downtown, this open-air market of small shops and restaurants is built from stacked shipping containers around a playground with a giant treehouse. At its gate a huge steel praying mantis, first built for the Burning Man festival, shoots flames from its antennae after dark.',
    ],
    facts: [
      'The streets around it, known as Fremont East, are lined with restored neon signs from vanished motels.',
    ],
    world: 'Its building blocks are the standard steel boxes that carry most of the world’s traded goods: globalization, turned into a neighborhood.',
    stats: [['Opened', '2013']],
  },
  {
    id: 'neon-museum',
    name: 'The Neon Museum',
    short: 'Neon Museum',
    kind: 'culture',
    area: 'downtown',
    rank: 2,
    tagline: 'Where old Las Vegas signs go to shine again',
    about: [
      'Founded in 1996, the Neon Museum rescues the city’s signs and stands them in an outdoor “Neon Boneyard”: more than two hundred of them, from vanished casinos, motels and wedding chapels. Its visitor center is the shell-shaped lobby of the La Concha Motel of 1961, designed by the pioneering African American architect Paul Revere Williams and moved here in pieces.',
    ],
    facts: [
      'Some of the signs have been restored and are lit at night; others are brought back to life with projected light.',
      'Many old signs survive because casinos leased them from sign companies rather than owning them, and the companies kept them.',
    ],
    world: 'Neon itself came from Paris, where the engineer Georges Claude first showed his glowing tubes to the public in 1910.',
    stats: [['Founded', '1996'], ['Signs', 'more than 200']],
  },

  // ───────────────────────────────────────── the valley and beyond ─────────────────────────────
  {
    id: 'the-strip',
    name: 'The Las Vegas Strip',
    short: 'The Strip',
    kind: 'district',
    area: 'valley',
    rank: 1,
    tagline: 'Four miles of Las Vegas Boulevard, and not in Las Vegas at all',
    about: [
      'The Strip is a 4.2-mile (6.8 km) stretch of Las Vegas Boulevard, from the STRAT in the north to Mandalay Bay and the Welcome sign in the south. Almost all of it lies outside the city limits, in the unincorporated towns of Paradise and Winchester. It began in 1941 with El Rancho Vegas, a motor-court resort on the highway to Los Angeles.',
    ],
    facts: [
      'The town of Paradise was created in 1950 at the casino owners’ request, to keep the Strip from being annexed, and taxed, by the city.',
      'The boulevard is an All-American Road, the highest rank of scenic byway in the United States, and one best seen after dark.',
      'Las Vegas has about 150,000 hotel rooms, more than any other city in the country, and welcomed 38.5 million visitors in 2025.',
    ],
    world: 'About 4.7 million of those visitors came from outside the United States, most of all from Canada and Mexico.',
    stats: [['Length', '4.2 mi (6.8 km)'], ['First resort', '1941']],
    site: { lat: 36.1088, lon: -115.1727, height: 4.6, span: 74, look: { lat: 36.1175, lon: -115.168 }, region: { south: 36.088, west: -115.1775, north: 36.1475, east: -115.1655 } },
    view: { yaw: 38, pitch: 34 },
  },
  {
    id: 'spring-mountains',
    name: 'Spring Mountains & Red Rock Canyon',
    short: 'Spring Mountains',
    kind: 'nature',
    area: 'valley',
    rank: 1,
    tagline: 'The valley’s western wall, with snow on it in winter',
    about: [
      'The range that closes the valley to the west rises to Charleston Peak, 11,916 feet (3,632 m): high enough to hold snow into spring and a ski area an hour from the Strip. At its foot, the red and cream sandstone cliffs of Red Rock Canyon National Conservation Area draw more than three million visitors a year.',
    ],
    facts: [
      'Bristlecone pines thousands of years old grow near the summits.',
      'The valley floor gets only about four inches (10 cm) of rain a year, making Las Vegas one of the driest large cities in North America.',
    ],
    world: 'To the Nuwuvi, the Southern Paiute people, these mountains are Nuvagantu, “where snow sits”: the place of their creation, and sacred ground long before there was a city below.',
    stats: [['Highest point', '11,916 ft (3,632 m)'], ['Red Rock Canyon', 'about 17 mi (27 km) west of the Strip']],
    note: 'On the table the mountains are drawn in to the rim. In life they stand 10 to 30 miles off.',
    site: { world: [CITY.minX - 6.2, -20], height: 6.4, span: 110, region: 'west' },
    view: { yaw: 78, pitch: 26 },
  },
  {
    id: 'sheep-range',
    name: 'Sheep Range & the Desert National Wildlife Refuge',
    short: 'Sheep Range',
    kind: 'nature',
    area: 'valley',
    rank: 2,
    tagline: 'Bighorn country on the northern horizon',
    about: [
      'North of the city the land climbs to the Sheep Range, inside the Desert National Wildlife Refuge: 1.6 million acres, the largest wildlife refuge in the United States outside Alaska. It was set aside in 1936 to protect the desert bighorn sheep, Nevada’s state animal.',
    ],
    facts: [
      'From the valley floor to the highest ridges, the refuge passes through life zones from creosote desert to pine forest.',
      'To the north-east lies Nellis Air Force Base, home of the U.S. Air Force’s Thunderbirds display team.',
    ],
    stats: [['Refuge', '1.6 million acres'], ['Established', '1936']],
    site: { world: [-4, CITY.minZ - 5.4], height: 5.2, span: 110, region: 'north' },
    view: { yaw: 8, pitch: 26 },
  },
  {
    id: 'frenchman-mountain',
    name: 'Frenchman Mountain, Lake Mead & Hoover Dam',
    short: 'Frenchman Mountain',
    kind: 'nature',
    area: 'valley',
    rank: 2,
    tagline: 'The eastern ridge, and beyond it the river that made the city possible',
    about: [
      'The dark ridge on the valley’s east side is Frenchman Mountain. Beyond it, 30 miles (48 km) from the Strip, Hoover Dam holds back the Colorado River to form Lake Mead, the largest reservoir in the United States by capacity, though after two decades of drought it is far from full. Building the dam, from 1931 to 1936, turned a railroad town into a city.',
    ],
    facts: [
      'About 90 percent of Southern Nevada’s water comes from the Colorado River through Lake Mead.',
      'Nearly all the water used indoors in Las Vegas, including in its hotels, is cleaned and returned to the lake.',
      'The rocks at the mountain’s foot are the same ancient layers found at the bottom of the Grand Canyon.',
    ],
    world: 'The Colorado is shared by seven U.S. states and Mexico, under a compact of 1922 and a treaty of 1944. How to divide a shrinking river is one of the great questions of water diplomacy, and Las Vegas has become a place the world’s desert cities study.',
    stats: [['Hoover Dam', '726 ft (221 m) high'], ['Built', '1931–1936'], ['Frenchman Mountain', 'about 4,050 ft (1,235 m)']],
    site: { world: [CITY.maxX + 4.6, -6], height: 4.6, span: 110, region: 'east' },
    view: { yaw: -82, pitch: 26 },
  },
  {
    id: 'mccullough-range',
    name: 'McCullough Range & the road to California',
    short: 'McCullough Range',
    kind: 'nature',
    area: 'valley',
    rank: 2,
    tagline: 'Dark volcanic hills to the south, and the gap the highway goes through',
    about: [
      'South of the airport the valley is closed by the low, dark McCullough Range, with the city of Henderson, Nevada’s second largest, at its foot. Through the gap to the south-west runs Interstate 15, the 270-mile (435 km) road to Los Angeles that has brought visitors to Las Vegas since it was a two-lane desert highway.',
    ],
    facts: [
      'Sloan Canyon, in these hills, holds more than 300 panels of rock art, some of it thousands of years old.',
      'A high-speed railway, Brightline West, is planned beside the interstate to link Las Vegas with Southern California, with opening targeted for 2029.',
    ],
    stats: [['Los Angeles', '270 mi (435 km) by road']],
    site: { world: [-2, CITY.maxZ + 3.4], height: 2.8, span: 110, region: 'south' },
    view: { yaw: 172, pitch: 30 },
  },
];

/** Every place by its id. */
export const PLACE: ReadonlyMap<string, Place> = new Map(PLACES.map((p) => [p.id, p]));

/**
 * The order of the tour (the panel's "next" and "previous"): up the Strip from the Welcome sign as a
 * traveler arriving from the south would see it, across to the east side, then Downtown, then out to the rim.
 */
export const TOUR: string[] = [
  'welcome-sign', 'airport', 'allegiant-stadium', 'mandalay-bay', 'luxor', 'excalibur', 'ballpark', 'new-york-new-york', 'mgm-grand', 't-mobile-arena',
  'aria', 'cosmopolitan', 'planet-hollywood', 'bellagio', 'paris', 'caesars-palace', 'flamingo', 'linq', 'high-roller', 'hard-rock', 'venetian', 'sphere', 'treasure-island',
  'wynn', 'resorts-world', 'fontainebleau', 'circus-circus', 'sahara', 'strat',
  'convention-center', 'westgate', 'unlv', 'grand-prix-plaza',
  'wedding-chapel', 'arts-district', 'smith-center', 'fremont-street', 'downtown', 'mob-museum', 'container-park', 'neon-museum',
  'the-strip', 'spring-mountains', 'sheep-range', 'frenchman-mountain', 'mccullough-range',
];
