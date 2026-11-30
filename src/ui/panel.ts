// The information panel: what opens when a landmark, a district or an aircraft is chosen. On a wide
// screen it is a card down the right-hand side; on a phone, a sheet that comes up from the bottom.

import { AREAS, KIND_LABEL, type Place } from '@/content/places';
import { fill, h, icon } from './dom';

export interface AircraftCard {
  /** The callsign, or what to call it without one. */
  title: string;
  /** The airline or operator, and where it is based. */
  operator: string;
  /** 'Live' or 'Simulated'. */
  simulated: boolean;
  /** What it is doing, in a few words. */
  doing: string;
  rows: [string, string][];
  /** A sentence under the figures. */
  note: string;
  /** It is no longer on the table. */
  gone: boolean;
}

export interface PanelHandlers {
  close(): void;
  /** Step along the tour: −1 back, +1 on. */
  step(by: number): void;
  /** Look at it again (the camera may have wandered off). */
  locate(): void;
}

export interface Panel {
  showPlace(place: Place, tour: { index: number; total: number; prev: string; next: string }): void;
  showAircraft(card: AircraftCard): void;
  /** New figures for the aircraft already shown (nothing else is rebuilt, so the panel does not jump). */
  updateAircraft(card: AircraftCard): void;
  hide(): void;
  isOpen(): boolean;
  /** Where it is on the page (CSS pixels), for keeping what is chosen out from under it. */
  rect(): DOMRect | null;
  /** Puts the keyboard's focus on it (when it was opened from the keyboard). */
  focus(): void;
  /** A line about what the place shown is doing at this moment (the fountains' next show), or none. */
  setStatus(text: string | null): void;
  readonly element: HTMLElement;
}

export function createPanel(root: HTMLElement, on: PanelHandlers): Panel {
  const kicker = h('p', { class: 'panel-kicker' });
  const title = h('h2', { class: 'panel-title', attrs: { id: 'panel-title', tabindex: -1 } });
  const tagline = h('p', { class: 'panel-tagline' });
  const status = h('p', { class: 'panel-status', attrs: { hidden: true } });
  const body = h('div', { class: 'panel-body' });
  const prevName = h('span', { class: 'tour-name' });
  const nextName = h('span', { class: 'tour-name' });
  const count = h('span', { class: 'tour-count' });
  const prev = h('button', { class: 'tour-btn prev', attrs: { type: 'button', 'aria-label': 'Previous place' }, on: { click: () => on.step(-1) } }, icon('prev', 16), prevName);
  const next = h('button', { class: 'tour-btn next', attrs: { type: 'button', 'aria-label': 'Next place' }, on: { click: () => on.step(1) } }, nextName, icon('next', 16));
  const footer = h('footer', { class: 'panel-footer' }, prev, count, next);
  const element = h(
    'aside',
    { class: 'panel card', attrs: { role: 'region', 'aria-labelledby': 'panel-title', hidden: true } },
    h(
      'header',
      { class: 'panel-head' },
      h('div', { class: 'panel-tools' },
        h('button', { class: 'icon-btn', attrs: { type: 'button', 'aria-label': 'Show it on the map', title: 'Show it on the map' }, on: { click: () => on.locate() } }, icon('pin', 17)),
        h('button', { class: 'icon-btn', attrs: { type: 'button', 'aria-label': 'Close', title: 'Close (Esc)' }, on: { click: () => on.close() } }, icon('close', 17)),
      ),
      kicker,
      title,
      tagline,
      status,
    ),
    body,
    footer,
  );
  root.append(element);

  let open = false;
  let aircraftRows: HTMLElement | null = null, aircraftNote: HTMLElement | null = null, aircraftDoing: HTMLElement | null = null;

  const reveal = (): void => {
    if (!open) {
      element.hidden = false;
      // The next frame, so that the slide-in runs from its starting place.
      requestAnimationFrame(() => element.classList.add('open'));
      open = true;
    }
    body.scrollTop = 0;
  };

  const statsList = (rows: readonly (readonly [string, string])[]): HTMLElement =>
    h('dl', { class: 'stats' }, ...rows.map(([k, v]) => h('div', {}, h('dt', { text: k }), h('dd', { text: v }))));

  return {
    element,
    showPlace(place, tour) {
      aircraftRows = aircraftNote = aircraftDoing = null;
      element.classList.remove('is-aircraft');
      const area = AREAS.find((a) => a.id === place.area)?.name ?? '';
      fill(kicker, h('span', { class: `kind kind-${place.kind}`, text: KIND_LABEL[place.kind] }), area ? h('span', { class: 'area', text: area }) : null);
      title.textContent = place.name;
      tagline.textContent = place.tagline;
      status.hidden = true;
      fill(
        body,
        ...place.about.map((p) => h('p', { text: p })),
        place.stats?.length ? statsList(place.stats) : null,
        place.facts.length ? h('section', { class: 'facts' }, h('h3', { text: 'Worth knowing' }), h('ul', {}, ...place.facts.map((f) => h('li', { text: f })))) : null,
        place.world ? h('section', { class: 'world' }, h('h3', {}, icon('globe', 15), 'Las Vegas and the world'), h('p', { text: place.world })) : null,
        place.note ? h('p', { class: 'panel-note', text: place.note }) : null,
      );
      prevName.textContent = tour.prev;
      nextName.textContent = tour.next;
      count.textContent = `${tour.index + 1} of ${tour.total}`;
      footer.hidden = false;
      reveal();
    },
    setStatus(text) {
      if (text === null) {
        status.hidden = true;
        return;
      }
      if (status.textContent !== text) status.textContent = text;
      status.hidden = false;
    },
    showAircraft(card) {
      status.hidden = true;
      element.classList.add('is-aircraft');
      fill(kicker, h('span', { class: `kind ${card.simulated ? 'kind-sim' : 'kind-live'}`, text: card.simulated ? 'Simulated aircraft' : 'Live aircraft' }));
      title.textContent = card.title;
      tagline.textContent = card.operator;
      aircraftDoing = h('p', { class: 'doing', text: card.doing });
      aircraftRows = statsList(card.rows);
      aircraftRows.classList.add('wide');
      aircraftNote = h('p', { class: 'panel-note', text: card.note });
      fill(body, aircraftDoing, aircraftRows, aircraftNote);
      footer.hidden = true;
      reveal();
    },
    updateAircraft(card) {
      if (!aircraftRows || !aircraftNote || !aircraftDoing) return;
      aircraftDoing.textContent = card.doing;
      const cells = aircraftRows.querySelectorAll('dd');
      if (cells.length === card.rows.length) card.rows.forEach(([, v], i) => {
        if (cells[i]!.textContent !== v) cells[i]!.textContent = v;
      });
      else fill(aircraftRows, ...card.rows.map(([k, v]) => h('div', {}, h('dt', { text: k }), h('dd', { text: v }))));
      aircraftNote.textContent = card.note;
      element.classList.toggle('is-gone', card.gone);
    },
    hide() {
      if (!open) return;
      open = false;
      element.classList.remove('open', 'is-gone');
      // Out of the way of the keyboard and of screen readers once it has slid off.
      window.setTimeout(() => {
        if (!open) element.hidden = true;
      }, 260);
    },
    isOpen: () => open,
    rect: () => (open ? element.getBoundingClientRect() : null),
    focus: () => title.focus({ preventScroll: true }),
  };
}
