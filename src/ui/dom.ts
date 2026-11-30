// The interface is plain DOM: a handful of elements laid over the canvas. This is the one helper it
// is built with, and the few line drawings used as icons (drawn here, not borrowed: no icon set, no font).

type Child = Node | string | null | undefined | false;

export interface Props {
  class?: string;
  text?: string;
  html?: never;
  title?: string;
  /** Any attribute, as it is written in HTML ('aria-label', 'role', 'type', 'href', …). */
  attrs?: Record<string, string | number | boolean | null | undefined>;
  on?: { [K in keyof HTMLElementEventMap]?: (e: HTMLElementEventMap[K]) => void };
}

/** Makes an element. Text is always set as text, never as markup. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props.class) el.className = props.class;
  if (props.text !== undefined) el.textContent = props.text;
  if (props.title) el.title = props.title;
  for (const [k, v] of Object.entries(props.attrs ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const [k, fn] of Object.entries(props.on ?? {})) el.addEventListener(k, fn as EventListener);
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

/** Replaces everything inside an element. */
export function fill(el: Element, ...children: Child[]): void {
  el.replaceChildren(...children.filter((c): c is Node | string => c !== null && c !== undefined && c !== false));
}

const SVG = 'http://www.w3.org/2000/svg';

const ICONS = {
  close: 'M6 6l12 12M18 6L6 18',
  list: 'M8 6h12M8 12h12M8 18h12M3.5 6h.01M3.5 12h.01M3.5 18h.01',
  info: 'M12 11v6M12 7.5v.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  next: 'M9 5l7 7-7 7',
  prev: 'M15 5l-7 7 7 7',
  north: 'M12 3l5 16-5-3.5L7 19z',
  home: 'M4 11l8-7 8 7M6.5 9.5V20h11V9.5',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z',
  horizon: 'M3 18h18M6.5 18a5.5 5.5 0 0 1 11 0M12 6.5v2.5M5 10.5l1.8 1.5M19 10.5l-1.8 1.5',
  plane: 'M21 12.5l-7.5-1.2L9.5 4H7.6l2 7.1-4.3.4L3.8 9.5H2.5l.9 3-.9 3h1.3l1.5-2 4.3.4-2 7.1h1.9l4-7.3 7.5-1.2c.9-.2.9-1.3 0-1.5z',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.6 2.4 3.9 5.4 3.9 9S14.6 18.6 12 21c-2.6-2.4-3.9-5.4-3.9-9S9.4 5.4 12 3z',
  tag: 'M4 7h16M4 12h10M4 17h13',
  pin: 'M12 21s6.5-5.8 6.5-11a6.5 6.5 0 1 0-13 0C5.5 15.2 12 21 12 21zM12 12.3a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6z',
  live: 'M12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM6.3 6.3a8 8 0 0 0 0 11.4M17.7 6.3a8 8 0 0 1 0 11.4',
  play: 'M8 5.5v13l10.5-6.5z',
  camera: 'M4 8h3.2l1.4-2h6.8l1.4 2H20v11H4zM12 16.8a3.3 3.3 0 1 0 0-6.6 3.3 3.3 0 0 0 0 6.6z',
  share: 'M10.2 13.8a3.8 3.8 0 0 0 5.4 0l3-3a3.8 3.8 0 0 0-5.4-5.4l-1.1 1.1M13.8 10.2a3.8 3.8 0 0 0-5.4 0l-3 3a3.8 3.8 0 0 0 5.4 5.4l1.1-1.1',
  link: 'M14 5h5v5M19 5l-8.5 8.5M11 6H6.5A1.5 1.5 0 0 0 5 7.5v10A1.5 1.5 0 0 0 6.5 19h10a1.5 1.5 0 0 0 1.5-1.5V13',
} as const;

export type IconName = keyof typeof ICONS;

/** A line drawing, 24 units square, in the text's colour. `fill`: solid instead of outlined. */
export function icon(name: IconName, size = 18, solid = false): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', ICONS[name]);
  path.setAttribute('fill', solid ? 'currentColor' : 'none');
  path.setAttribute('stroke', solid ? 'none' : 'currentColor');
  path.setAttribute('stroke-width', '1.7');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  return svg;
}

/** A link that opens outside the exhibit. In kiosk mode (no way back) it is plain text instead. */
export function outLink(text: string, href: string, kiosk: boolean, cls = ''): HTMLElement {
  if (kiosk) return h('span', { class: cls, text });
  return h('a', { class: cls, text, attrs: { href, target: '_blank', rel: 'noopener noreferrer' } });
}
