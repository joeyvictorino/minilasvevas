// The time control. A small plate says what time it is in Las Vegas and that the light on the table
// is live; opened, it lets a visitor look at any other hour of today and come back to now.

import { momentAt, vegasSunTimes, type SkyMoment } from '@/sky/clock';
import { vegasAtHours, vegasDateText, vegasTimeText } from '@/sky/vegasTime';
import { h, icon, type IconName } from './dom';

export interface TimeHandlers {
  /** Look at this hour of today in Las Vegas (0 to 24), or with null return to now. */
  preview(hours: number | null): void;
}

export interface TimeControl {
  /** Call a few times a second with the moment being drawn. */
  update(moment: SkyMoment, previewing: number | null): void;
  toggle(): void;
  close(): void;
  isOpen(): boolean;
  readonly element: HTMLElement;
}

/** The colour of the sky for a height of the sun, for the strip the slider runs along. */
function skyColor(elevation: number): string {
  if (elevation > 14) return '#a5d3ef';
  if (elevation > 5) return '#f2cf93';
  if (elevation > -1) return '#ee9a68';
  if (elevation > -6) return '#6d6fa9';
  if (elevation > -13) return '#2c3a67';
  return '#152137';
}

const PART_ICON: Record<string, IconName> = { night: 'moon', dawn: 'horizon', sunrise: 'horizon', morning: 'sun', day: 'sun', 'golden hour': 'sun', sunset: 'horizon', dusk: 'horizon' };
const title = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export function createTimeControl(root: HTMLElement, on: TimeHandlers): TimeControl {
  const glyph = h('span', { class: 'time-glyph' });
  const clock = h('span', { class: 'time-clock' });
  const zone = h('span', { class: 'time-zone' });
  const part = h('span', { class: 'time-part' });
  const badge = h('span', { class: 'badge live', text: 'Live' });
  const chip = h(
    'button',
    { class: 'time-chip card', attrs: { type: 'button', 'aria-expanded': 'false', 'aria-controls': 'time-panel', title: 'The time in Las Vegas (T)' } },
    glyph,
    h('span', { class: 'time-text' }, h('span', { class: 'time-line' }, clock, zone), h('span', { class: 'time-sub' }, part, badge)),
  );

  const date = h('span', { class: 'time-date' });
  const slider = h('input', { class: 'time-slider', attrs: { type: 'range', min: 0, max: 24, step: 0.05, value: 12, 'aria-label': 'Hour of the day in Las Vegas' } });
  const sun = h('p', { class: 'time-sun' });
  const back = h('button', { class: 'btn primary', attrs: { type: 'button' }, on: { click: () => on.preview(null) } }, icon('live', 15), 'Back to now');
  const presets = h('div', { class: 'time-presets' });
  const panel = h(
    'div',
    { class: 'time-panel card', attrs: { id: 'time-panel', hidden: true } },
    h('div', { class: 'time-head' }, h('strong', { text: 'Time in Las Vegas' }), date),
    h('p', { class: 'time-help', text: 'The light on the table is the real light over the city. Slide to look at another hour of today.' }),
    h('div', { class: 'time-track' }, slider, h('div', { class: 'time-ticks', attrs: { 'aria-hidden': 'true' } }, ...['12 AM', '6 AM', 'Noon', '6 PM', '12 AM'].map((t) => h('span', { text: t })))),
    presets,
    h('div', { class: 'time-foot' }, sun, back),
  );
  const element = h('div', { class: 'time' }, panel, chip);
  root.append(element);

  let open = false, paintedFor = '', lastPart = '', dragging = false;
  const setOpen = (v: boolean): void => {
    open = v;
    panel.hidden = !v;
    chip.setAttribute('aria-expanded', String(v));
    element.classList.toggle('open', v);
  };
  chip.addEventListener('click', () => setOpen(!open));
  slider.addEventListener('input', () => on.preview(Number(slider.value)));
  slider.addEventListener('pointerdown', () => (dragging = true));
  window.addEventListener('pointerup', () => (dragging = false));

  /** Paints the strip under the slider for the day shown, and the day's sunrise and sunset. */
  const paintDay = (instant: Date): void => {
    const stops: string[] = [];
    for (let i = 0; i <= 48; i++) stops.push(`${skyColor(momentAt(vegasAtHours(instant, i / 2), false).sun.elevation)} ${((i / 48) * 100).toFixed(1)}%`);
    slider.style.setProperty('--day', `linear-gradient(90deg, ${stops.join(', ')})`);
    const times = vegasSunTimes(instant);
    sun.textContent = times.sunrise && times.sunset ? `Sunrise ${vegasTimeText(times.sunrise)} · Sunset ${vegasTimeText(times.sunset)}` : '';
    const hoursOf = (d: Date | null, fallback: number): number => (d ? momentAt(d, false).clock.hours : fallback);
    const rise = hoursOf(times.sunrise, 6.5), set = hoursOf(times.sunset, 18);
    const marks: [string, number][] = [['Sunrise', rise + 0.25], ['Midday', (rise + set) / 2], ['Sunset', set - 0.3], ['Night', Math.min(23.5, set + 3.5)]];
    presets.replaceChildren(...marks.map(([name, at]) => h('button', { class: 'btn', text: name, attrs: { type: 'button' }, on: { click: () => on.preview(at) } })));
  };

  return {
    element,
    update(moment, previewing) {
      const day = `${moment.clock.year}-${moment.clock.month}-${moment.clock.day}`;
      if (day !== paintedFor) {
        paintedFor = day;
        paintDay(moment.instant);
        date.textContent = vegasDateText(moment.instant);
      }
      const text = vegasTimeText(moment.instant);
      if (clock.textContent !== text) clock.textContent = text;
      if (zone.textContent !== moment.clock.zone) zone.textContent = moment.clock.zone;
      if (moment.part !== lastPart) {
        lastPart = moment.part;
        part.textContent = title(moment.part);
        glyph.replaceChildren(icon(PART_ICON[moment.part] ?? 'sun', 20));
      }
      const live = previewing === null;
      badge.textContent = live ? 'Live' : 'Preview';
      badge.className = `badge ${live ? 'live' : 'preview'}`;
      back.disabled = live;
      element.classList.toggle('previewing', !live);
      // The slider follows the hour shown, unless a hand is on it.
      if (!dragging) slider.value = String(moment.clock.hours);
    },
    toggle: () => setOpen(!open),
    close: () => setOpen(false),
    isOpen: () => open,
  };
}
