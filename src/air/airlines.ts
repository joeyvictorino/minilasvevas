// Airlines: who a callsign belongs to, and the two or three colours their aircraft wear.
//
// A flight's callsign begins with its operator's three-letter ICAO code ("SWA1234" is Southwest).
// This is the short list of operators seen at Harry Reid International; a callsign that matches none
// of them is shown as it is, in plain white. The colours are each airline's own livery colours,
// simplified: there are no logos on the table.

import { PLAIN, type Livery } from './models';

export interface Airline {
  name: string;
  /** Where it is based, for a visitor wondering how far that aircraft has come. */
  country: string;
  livery: Livery;
  /** A freight carrier, a charter or private operator, rather than a scheduled passenger airline. */
  kind?: 'cargo' | 'private' | 'regional';
}

const a = (name: string, country: string, body: string, tail: string, trim: string, kind?: Airline['kind']): Airline => ({ name, country, livery: { body, tail, trim }, ...(kind ? { kind } : {}) });
const WHITE = '#f4f4f1';

export const AIRLINES: Record<string, Airline> = {
  // ── United States ──
  SWA: a('Southwest Airlines', 'United States', '#304cb2', '#e51d23', '#ffbf27'),
  AAL: a('American Airlines', 'United States', '#e4e7ea', '#0078d2', '#b61f23'),
  DAL: a('Delta Air Lines', 'United States', WHITE, '#0b2a5b', '#c8102e'),
  UAL: a('United Airlines', 'United States', WHITE, '#005daa', '#6cace4'),
  NKS: a('Spirit Airlines', 'United States', '#ffe600', '#ffe600', '#1a1a1a'),
  FFT: a('Frontier Airlines', 'United States', WHITE, '#0a8a3f', '#0a8a3f'),
  AAY: a('Allegiant Air', 'United States', WHITE, '#02569b', '#f48120'),
  JBU: a('JetBlue', 'United States', WHITE, '#003876', '#0033a0'),
  ASA: a('Alaska Airlines', 'United States', WHITE, '#01426a', '#00a2e0'),
  HAL: a('Hawaiian Airlines', 'United States', WHITE, '#413691', '#ce0c88'),
  SCX: a('Sun Country Airlines', 'United States', WHITE, '#f58232', '#003c71'),
  MXY: a('Breeze Airways', 'United States', '#dbe9f6', '#2a6ebb', '#2a6ebb'),
  VXP: a('Avelo Airlines', 'United States', WHITE, '#6f2c91', '#ffc72c'),
  JSX: a('JSX', 'United States', WHITE, '#c8102e', '#1a1a1a', 'regional'),
  SKW: a('SkyWest Airlines', 'United States', WHITE, '#3a5a8c', '#c9ced6', 'regional'),
  ENY: a('Envoy Air', 'United States', '#e4e7ea', '#0078d2', '#b61f23', 'regional'),
  RPA: a('Republic Airways', 'United States', WHITE, '#3a5a8c', '#c9ced6', 'regional'),
  EDV: a('Endeavor Air', 'United States', WHITE, '#0b2a5b', '#c8102e', 'regional'),
  ASH: a('Mesa Airlines', 'United States', WHITE, '#3a5a8c', '#c9ced6', 'regional'),
  QXE: a('Horizon Air', 'United States', WHITE, '#01426a', '#00a2e0', 'regional'),
  // ── Canada ──
  ACA: a('Air Canada', 'Canada', WHITE, '#1a1a1a', '#d22630'),
  ROU: a('Air Canada Rouge', 'Canada', WHITE, '#b0202a', '#d22630'),
  WJA: a('WestJet', 'Canada', WHITE, '#00a9a5', '#0d2c6c'),
  FLE: a('Flair Airlines', 'Canada', WHITE, '#1a1a1a', '#b5d334'),
  POE: a('Porter Airlines', 'Canada', WHITE, '#0e2a47', '#0e2a47'),
  // ── Mexico, Central and South America ──
  AMX: a('Aeroméxico', 'Mexico', '#e9ecef', '#0b2343', '#c8102e'),
  VOI: a('Volaris', 'Mexico', WHITE, '#a6228c', '#63b32e'),
  VIV: a('Viva', 'Mexico', WHITE, '#00a850', '#00a850'),
  CMP: a('Copa Airlines', 'Panama', WHITE, '#0033a0', '#c8a45a'),
  // ── Europe ──
  BAW: a('British Airways', 'United Kingdom', WHITE, '#01295c', '#c8102e'),
  VIR: a('Virgin Atlantic', 'United Kingdom', WHITE, '#e10a0a', '#6c1d5f'),
  DLH: a('Lufthansa', 'Germany', WHITE, '#05164d', '#05164d'),
  OCN: a('Discover Airlines', 'Germany', WHITE, '#0a2a66', '#ffb300'),
  CFG: a('Condor', 'Germany', WHITE, '#ffc726', '#1a1a1a'),
  KLM: a('KLM Royal Dutch Airlines', 'Netherlands', '#5ec1ee', '#00a1de', '#00a1de'),
  EDW: a('Edelweiss Air', 'Switzerland', WHITE, '#d81e05', '#d81e05'),
  EIN: a('Aer Lingus', 'Ireland', WHITE, '#008374', '#008374'),
  AFR: a('Air France', 'France', WHITE, '#002157', '#c8102e'),
  // ── Asia ──
  KAL: a('Korean Air', 'South Korea', '#9fd3ee', '#6fb7e0', '#c8102e'),
  // ── freight ──
  FDX: a('FedEx Express', 'United States', WHITE, '#4d148c', '#ff6600', 'cargo'),
  UPS: a('UPS Airlines', 'United States', WHITE, '#351c15', '#ffb500', 'cargo'),
  GTI: a('Atlas Air', 'United States', WHITE, '#0b2a5b', '#c8a45a', 'cargo'),
  // ── private ──
  EJA: a('NetJets', 'United States', WHITE, '#1f2a44', '#8a8f99', 'private'),
  LXJ: a('Flexjet', 'United States', WHITE, '#8b1a1a', '#1a1a1a', 'private'),
  // (No real code: the tour helicopters on the airport's west side, for the parked ones on the table.)
  MVK: a('Tour helicopter', 'United States', '#c8102e', '#1a1a1a', '#f4f4f1', 'private'),
};

/** The three letters a callsign starts with, if it starts with three letters and goes on with a flight number. */
export function operatorCode(callsign: string | null | undefined): string | null {
  const m = (callsign ?? '').trim().toUpperCase().match(/^([A-Z]{3})\d/);
  return m ? m[1]! : null;
}

export function airlineOf(callsign: string | null | undefined): Airline | null {
  const code = operatorCode(callsign);
  return code ? (AIRLINES[code] ?? null) : null;
}

/** The colours for an operator's code (plain white if it is not one of ours). */
export function liveryOf(code: string | null | undefined): Livery {
  return (code && AIRLINES[code]?.livery) || PLAIN;
}
