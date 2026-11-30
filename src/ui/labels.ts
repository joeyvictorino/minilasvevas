// The lettering on the map: a name over each landmark, and wide-set names for districts and
// mountains, as on an atlas. They are laid out afresh as the camera moves: the more important a name,
// the wider the view it is shown from, and where two would overlap the less important one waits.
//
// The labels take no pointer events themselves (a drag or a pinch that starts on one must still
// move the map): the page asks `hit()` what is under a click.

import type { Vec3 } from '@/engine/mat4';
import { h } from './dom';

export interface LabelSpec {
  id: string;
  text: string;
  rank: 1 | 2 | 3;
  /** 'place': a small tag over a landmark. 'area': wide-set lettering for a district or a range of mountains. */
  style: 'place' | 'area';
  /** Where it points to on the table (world units). */
  anchor: Vec3;
}

export interface LabelState {
  selected: string | null;
  hovered: string | null;
  /** Parts of the page that are covered (the open panel): no label is shown there. */
  avoid: readonly { left: number; top: number; right: number; bottom: number }[];
}

export interface Labels {
  layout(project: (p: Vec3) => [number, number], pixelsPerUnit: number, width: number, height: number, state: LabelState): void;
  /** The label under a point of the page, if any. */
  hit(x: number, y: number): string | null;
  setVisible(on: boolean): void;
  visible(): boolean;
  /** Call when the fonts or the window change: the labels are measured again. */
  measure(): void;
}

/** The scale (CSS pixels to a world unit) from which a landmark's tag is shown, by rank. */
const PLACE_FROM = { 1: 0, 2: 11.5, 3: 19 } as const;
/** The range of scales over which an area's name is shown, by rank: areas belong to the wide view. */
const AREA_RANGE = { 1: [0, 36], 2: [0, 30], 3: [13, 64] } as const;

interface Item extends LabelSpec {
  el: HTMLElement;
  w: number;
  h: number;
  shown: boolean;
  x: number;
  y: number;
  order: number;
}

export function createLabels(root: HTMLElement, specs: readonly LabelSpec[]): Labels {
  const layer = h('div', { class: 'labels', attrs: { 'aria-hidden': 'true' } });
  root.append(layer);
  const items: Item[] = specs.map((s, i) => {
    const el = h('div', { class: `label label-${s.style} rank-${s.rank}` }, h('span', { text: s.text }));
    layer.append(el);
    // Tags first within a rank, then areas; the order given breaks ties, so the same label always wins.
    return { ...s, el, w: 0, h: 0, shown: false, x: 0, y: 0, order: s.rank * 2 + (s.style === 'area' ? 1 : 0) + i / 1000 };
  });
  let on = true;
  const measure = (): void => {
    for (const it of items) {
      it.w = it.el.offsetWidth;
      it.h = it.el.offsetHeight;
    }
  };
  measure();

  return {
    layout(project, scale, width, height, state) {
      const placed: { l: number; t: number; r: number; b: number }[] = [];
      const queue = [...items].sort((a, b) => {
        const pa = a.id === state.selected ? -2 : a.id === state.hovered ? -1 : a.order;
        const pb = b.id === state.selected ? -2 : b.id === state.hovered ? -1 : b.order;
        return pa - pb;
      });
      for (const it of queue) {
        const chosen = it.id === state.selected || it.id === state.hovered;
        let show = on || chosen;
        if (show && !chosen) {
          if (it.style === 'place') show = scale >= PLACE_FROM[it.rank];
          else show = scale >= AREA_RANGE[it.rank][0] && scale <= AREA_RANGE[it.rank][1];
        }
        let x = 0, y = 0;
        if (show) {
          if (!it.w) {
            it.w = it.el.offsetWidth;
            it.h = it.el.offsetHeight;
          }
          const [sx, sy] = project(it.anchor);
          // A tag sits above its point on a short stem; an area's name is centred on it.
          x = Math.round(sx - it.w / 2);
          y = Math.round(it.style === 'place' ? sy - it.h - 9 : sy - it.h / 2);
          const l = x - 3, t = y - 2, r = x + it.w + 3, b = y + it.h + (it.style === 'place' ? 9 : 2);
          if (r < 0 || l > width || b < 0 || t > height) show = false;
          else if (state.avoid.some((a) => l < a.right && r > a.left && t < a.bottom && b > a.top)) show = false;
          else if (!chosen && placed.some((p) => l < p.r && r > p.l && t < p.b && b > p.t)) show = false;
          if (show) placed.push({ l, t, r, b });
        }
        if (show) {
          if (x !== it.x || y !== it.y) {
            it.el.style.transform = `translate(${x}px, ${y}px)`;
            it.x = x;
            it.y = y;
          }
        }
        if (show !== it.shown) {
          it.el.classList.toggle('on', show);
          it.shown = show;
        }
        const state_ = it.id === state.selected ? 'selected' : it.id === state.hovered ? 'hovered' : '';
        if (it.el.dataset.state !== state_) it.el.dataset.state = state_;
      }
    },
    hit(x, y) {
      // The last one found wins: later in the list is drawn on top.
      let found: string | null = null;
      for (const it of items) if (it.shown && x >= it.x - 2 && x <= it.x + it.w + 2 && y >= it.y - 2 && y <= it.y + it.h + (it.style === 'place' ? 9 : 2)) found = it.id;
      return found;
    },
    setVisible(v) {
      on = v;
      layer.classList.toggle('off', !v);
    },
    visible: () => on,
    measure,
  };
}
