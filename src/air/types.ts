// What the diorama knows about one aircraft at one moment, whoever told it: the live feed
// (./opensky.ts) or the stand-in pattern drawn when there is no feed (./simulate.ts).

export interface AirState {
  /** The airframe's 24-bit ICAO address in hex (live), or a made-up id that begins with 'sim' (simulated). */
  id: string;
  /** The flight's callsign as broadcast, trimmed; null if it sends none (or is simulated: no flight numbers are invented). */
  callsign: string | null;
  /** The operator's three-letter ICAO code, where one can be read from the callsign (or is given, for a simulated flight). */
  operator: string | null;
  /** The country the airframe is registered in, as the feed names it. */
  country: string | null;
  lat: number;
  lon: number;
  /** Metres above the airport (not above the sea); null if the aircraft reports no altitude. */
  heightM: number | null;
  onGround: boolean;
  /** Metres a second over the ground. */
  speed: number | null;
  /** Degrees clockwise from true north. */
  track: number | null;
  /** Metres a second, up positive. */
  climb: number | null;
  /** When this position was true: seconds since 1970 on the feed's clock. */
  time: number;
  /** The ADS-B emitter category (2 light … 6 heavy, 8 rotorcraft; 0 or 1 unknown). */
  category: number;
  /** A stand-in, not a real aircraft. */
  simulated?: boolean;
  /** For a stand-in: what it is doing, in words ("Arriving on runway 26L"). */
  role?: string;
  /** For a stand-in: which of the table's aircraft shapes to draw. */
  shape?: 'airliner' | 'widebody' | 'regional' | 'bizjet' | 'light' | 'helicopter';
}

export interface Snapshot {
  /** The moment the states describe: seconds since 1970 on the feed's clock. */
  time: number;
  states: AirState[];
  source: 'opensky' | 'simulated';
}

/** Harry Reid International's elevation: heights are counted from here, so an aircraft comes down onto the runway that is drawn. */
export const FIELD_ELEVATION_M = 665;
/**
 * The geoid at Las Vegas lies about 28 m below the ellipsoid that satellite heights are measured from:
 * a GNSS ("geometric") altitude reads that much lower than a height above sea level.
 */
export const GEOID_M = -28;
