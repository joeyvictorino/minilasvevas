// The two things that open over the table: the list of all the places, and the page about the
// exhibit (what it is, how it works, whose work it stands on).

import { ABOUT, COUNCIL, CREDITS, SITE } from '@/content/about';
import { AREAS, KIND_LABEL, type Place } from '@/content/places';
import { h, icon, outLink } from './dom';

export interface PlacesList {
  open(): void;
  close(): void;
  toggle(): void;
  isOpen(): boolean;
  /** Marks the place that is chosen now. */
  setCurrent(id: string | null): void;
}

/** The list of every place, grouped by part of town, with a box to narrow it by name. */
export function createPlacesList(root: HTMLElement, places: readonly Place[], pick: (id: string) => void): PlacesList {
  const search = h('input', { class: 'places-search', attrs: { type: 'search', placeholder: 'Find a place…', 'aria-label': 'Find a place', autocomplete: 'off', spellcheck: false } });
  const list = h('div', { class: 'places-list' });
  const items: { place: Place; el: HTMLElement }[] = [];
  const groups: { el: HTMLElement; items: HTMLElement[] }[] = [];
  for (const area of AREAS) {
    const mine = places.filter((p) => p.area === area.id);
    if (!mine.length) continue;
    const rows = mine.map((p) => {
      const el = h('button', { class: 'places-item', attrs: { type: 'button', 'data-id': p.id }, on: { click: () => pick(p.id) } }, h('span', { class: `swatch kind-${p.kind}` }), h('span', { class: 'places-name', text: p.short ?? p.name }), h('span', { class: 'places-kind', text: KIND_LABEL[p.kind] }));
      items.push({ place: p, el });
      return el;
    });
    const el = h('section', {}, h('h3', { text: area.name }), ...rows);
    groups.push({ el, items: rows });
    list.append(el);
  }
  const empty = h('p', { class: 'places-empty', text: 'No place of that name on the table.', attrs: { hidden: true } });
  list.append(empty);
  const element = h(
    'aside',
    { class: 'places card', attrs: { hidden: true, role: 'dialog', 'aria-label': 'Places' } },
    h('header', { class: 'places-head' }, h('strong', { text: 'Places' }), h('button', { class: 'icon-btn', attrs: { type: 'button', 'aria-label': 'Close' }, on: { click: () => api.close() } }, icon('close', 17))),
    search,
    list,
  );
  root.append(element);

  search.addEventListener('input', () => {
    const q = search.value.trim().toLowerCase();
    let any = false;
    for (const it of items) {
      const hit = !q || it.place.name.toLowerCase().includes(q) || (it.place.short ?? '').toLowerCase().includes(q) || KIND_LABEL[it.place.kind].toLowerCase().includes(q);
      it.el.hidden = !hit;
      any ||= hit;
    }
    for (const g of groups) g.el.hidden = g.items.every((i) => i.hidden);
    empty.hidden = any;
  });
  search.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const first = items.find((i) => !i.el.hidden);
    if (first) pick(first.place.id);
  });

  let open = false;
  const api: PlacesList = {
    open() {
      open = true;
      element.hidden = false;
      requestAnimationFrame(() => element.classList.add('open'));
      // (Not on a phone: the keyboard would cover the list it is there to narrow.)
      if (!window.matchMedia('(pointer: coarse)').matches) search.focus({ preventScroll: true });
    },
    close() {
      if (!open) return;
      open = false;
      element.classList.remove('open');
      window.setTimeout(() => {
        if (!open) element.hidden = true;
      }, 220);
    },
    toggle() {
      if (open) api.close();
      else api.open();
    },
    isOpen: () => open,
    setCurrent(id) {
      for (const it of items) it.el.classList.toggle('current', it.place.id === id);
    },
  };
  return api;
}

export interface AboutSheet {
  /** Opens it, at a section if one is named ('aircraft', 'time', …). */
  open(section?: string): void;
  close(): void;
}

/** The page about the exhibit. A <dialog>: the browser keeps the keyboard inside it and closes it on Escape. */
export function createAbout(root: HTMLElement, opts: { kiosk: boolean }): AboutSheet {
  const dialog = h('dialog', { class: 'about card', attrs: { 'aria-labelledby': 'about-title' } });
  const body = h(
    'div',
    { class: 'about-body' },
    h('p', { class: 'about-council', text: COUNCIL.name }),
    h('h2', { text: SITE.title, attrs: { id: 'about-title' } }),
    h('p', { class: 'about-lede', text: SITE.blurb }),
    ...ABOUT.flatMap((s) => [h('h3', { text: s.title, attrs: { id: `about-${s.id}` } }), ...s.paragraphs.map((p) => h('p', { text: p }))]),
    h('h3', { text: COUNCIL.name, attrs: { id: 'about-council' } }),
    h('p', { class: 'about-motto', text: `“${COUNCIL.motto}”` }),
    h('p', { text: COUNCIL.about }),
    h('p', { text: COUNCIL.mission }),
    h('p', {}, outLink('waclv.org', COUNCIL.url, opts.kiosk, 'out')),
    h('h3', { text: 'Credits', attrs: { id: 'about-credits' } }),
    h('p', { text: 'This exhibit stands on the work of others, with thanks:' }),
    h('ul', { class: 'credits' }, ...CREDITS.map((c) => h('li', {}, outLink(c.what, c.url, opts.kiosk, 'out'), h('span', { class: 'credit-who', text: ` · ${c.who}` }), h('p', { text: c.note })))),
    h('p', { class: 'about-small', text: `Version ${SITE.version} · facts checked ${SITE.checked}` }),
  );
  dialog.append(h('button', { class: 'icon-btn about-close', attrs: { type: 'button', 'aria-label': 'Close' }, on: { click: () => dialog.close() } }, icon('close', 18)), body);
  // A click on the darkened page round it closes it too.
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
  root.append(dialog);
  return {
    open(section) {
      if (!dialog.open) dialog.showModal();
      body.scrollTop = 0;
      if (section) document.getElementById(`about-${section}`)?.scrollIntoView({ block: 'start' });
    },
    close: () => dialog.close(),
  };
}
