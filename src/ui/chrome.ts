// What frames the table: the Council's name and the exhibit's title, the few buttons, the plate that
// says where the aircraft come from, the tooltip that follows the pointer. Small things; they stay out
// of the way of the picture.

import { COUNCIL, SITE } from '@/content/about';
import { h, icon, outLink } from './dom';

export interface ChromeHandlers {
  places(): void;
  about(): void;
  /** Turns the map's lettering on or off. */
  labels(): void;
  zoom(factor: number): void;
  /** Back to the opening view. */
  home(): void;
  /** Turn the view a quarter turn. */
  turn(): void;
  /** What the aircraft plate opens: the part of About that explains the aircraft. */
  aircraft(): void;
  /** Copies a link to exactly what is on the page now. */
  share(): void;
  /** Saves the picture on the page now as an image. */
  picture(): void;
}

export interface AirNote {
  mode: 'connecting' | 'live' | 'simulated' | 'off';
  /** How many aircraft are on the table. */
  count: number;
}

export interface Chrome {
  setAir(note: AirNote): void;
  setLabels(on: boolean): void;
  /** Turns the compass needle: the camera's bearing in degrees (0 looks north). */
  setBearing(yaw: number): void;
  tooltip(x: number, y: number, title: string, sub?: string): void;
  hideTooltip(): void;
  /** A small tag pinned to something that moves (the chosen aircraft). */
  tag(x: number, y: number, text: string): void;
  hideTag(): void;
  /** The first time the visitor does anything, the line that says how to move goes away. */
  dismissHint(): void;
  /** A line of words for a moment (a link that could not be opened, a place not found). */
  toast(text: string): void;
}

export function createChrome(root: HTMLElement, on: ChromeHandlers, opts: { kiosk: boolean; touch: boolean }): Chrome {
  // ── the name plate
  const brand = h(
    'header',
    { class: 'brand card' },
    outLink(COUNCIL.name, COUNCIL.url, opts.kiosk, 'brand-council'),
    h('h1', { class: 'brand-title', text: SITE.title }),
    h('p', { class: 'brand-sub', text: SITE.subtitle }),
  );

  // ── the buttons
  const labelsBtn = h('button', { class: 'btn pill', attrs: { type: 'button', 'aria-pressed': 'true', title: 'Names on the map (L)' }, on: { click: () => on.labels() } }, icon('tag', 17), h('span', { text: 'Names' }));
  const bar = h(
    'nav',
    { class: 'topbar', attrs: { 'aria-label': 'Exhibit' } },
    h('button', { class: 'btn pill', attrs: { type: 'button', title: 'All the places (P)' }, on: { click: () => on.places() } }, icon('list', 17), h('span', { text: 'Places' })),
    labelsBtn,
    h('button', { class: 'btn pill', attrs: { type: 'button', title: 'About this exhibit' }, on: { click: () => on.about() } }, icon('info', 17), h('span', { text: 'About' })),
  );

  // ── zoom, and the way home
  const needle = icon('north', 18, true);
  const tools = h(
    'div',
    { class: 'tools card', attrs: { role: 'group', 'aria-label': 'View' } },
    h('button', { class: 'icon-btn', attrs: { type: 'button', 'aria-label': 'Closer', title: 'Closer (+)' }, on: { click: () => on.zoom(1.5) } }, icon('plus', 18)),
    h('button', { class: 'icon-btn', attrs: { type: 'button', 'aria-label': 'Farther', title: 'Farther (−)' }, on: { click: () => on.zoom(1 / 1.5) } }, icon('minus', 18)),
    h('button', { class: 'icon-btn compass', attrs: { type: 'button', 'aria-label': 'Turn the view a quarter turn', title: 'Turn the view (Q, E). The needle points north.' }, on: { click: () => on.turn() } }, needle),
    h('button', { class: 'icon-btn', attrs: { type: 'button', 'aria-label': 'The opening view', title: 'The opening view (Home)' }, on: { click: () => on.home() } }, icon('home', 18)),
    // (Not on an unattended screen: there is nowhere for a link or a picture to go.)
    opts.kiosk ? null : h('button', { class: 'icon-btn', attrs: { type: 'button', 'aria-label': 'Copy a link to this view', title: 'Copy a link to this view (C)' }, on: { click: () => on.share() } }, icon('share', 18)),
    opts.kiosk ? null : h('button', { class: 'icon-btn', attrs: { type: 'button', 'aria-label': 'Save this view as a picture', title: 'Save this view as a picture (S)' }, on: { click: () => on.picture() } }, icon('camera', 18)),
  );

  // ── where the aircraft come from
  const airDot = h('span', { class: 'dot' });
  const airMain = h('span', { class: 'air-main' });
  const airSub = h('span', { class: 'air-sub' });
  const air = h('button', { class: 'air card', attrs: { type: 'button', title: 'About the aircraft' }, on: { click: () => on.aircraft() } }, icon('plane', 18, true), h('span', { class: 'air-text' }, airMain, h('span', { class: 'air-line' }, airDot, airSub)));

  // ── how to move
  const hint = h('p', {
    class: 'hint',
    text: opts.touch ? 'Drag to move · pinch to zoom · twist to turn · tap a place' : 'Drag to move · scroll to zoom · Q and E to turn · click a place',
  });

  const tip = h('div', { class: 'tooltip card', attrs: { role: 'status', hidden: true } }, h('strong'), h('span'));
  const tagEl = h('div', { class: 'air-tag', attrs: { hidden: true } }, icon('plane', 13, true), h('span'));
  const toastEl = h('div', { class: 'toast card', attrs: { role: 'status', hidden: true } });
  root.append(brand, bar, tools, air, hint, tip, tagEl, toastEl);

  let hinted = false, toastTimer = 0;
  const hintTimer = window.setTimeout(() => hint.classList.add('gone'), 14_000);

  return {
    setAir(note) {
      air.hidden = note.mode === 'off';
      air.dataset.mode = note.mode;
      airMain.textContent = note.mode === 'connecting' ? 'Looking for aircraft…' : note.count === 0 ? 'No aircraft just now' : `${note.count} aircraft`;
      airSub.textContent = note.mode === 'live' ? 'Live · OpenSky Network' : note.mode === 'simulated' ? 'Simulated traffic' : 'Connecting';
    },
    setLabels(v) {
      labelsBtn.setAttribute('aria-pressed', String(v));
    },
    setBearing(yaw) {
      needle.style.transform = `rotate(${yaw}deg)`;
    },
    tooltip(x, y, title, sub) {
      (tip.firstChild as HTMLElement).textContent = title;
      (tip.lastChild as HTMLElement).textContent = sub ?? '';
      tip.hidden = false;
      // Beside the pointer, and turned back inside the page at its edges.
      const w = tip.offsetWidth, hgt = tip.offsetHeight;
      const left = x + 16 + w > window.innerWidth - 8 ? x - 16 - w : x + 16;
      const top = Math.min(window.innerHeight - hgt - 8, Math.max(8, y + 14));
      tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
    },
    hideTooltip() {
      tip.hidden = true;
    },
    tag(x, y, text) {
      (tagEl.lastChild as HTMLElement).textContent = text;
      tagEl.hidden = false;
      tagEl.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
    },
    hideTag() {
      tagEl.hidden = true;
    },
    dismissHint() {
      if (hinted) return;
      hinted = true;
      window.clearTimeout(hintTimer);
      hint.classList.add('gone');
    },
    toast(text) {
      toastEl.textContent = text;
      toastEl.hidden = false;
      window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => (toastEl.hidden = true), 3200);
    },
  };
}
