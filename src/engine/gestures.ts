// Adapted from littlecity.io by Derek Yao and contributors (MIT licence).
// https://github.com/yaoderek/littlecity.io  ·  original file: src/ui/gestures.ts
// Changes for Mini Las Vegas: the builder's gestures are gone (erase, painting a run, picking things
// up), a plain drag slides the map instead of turning it (the diorama is a map, long and thin), and
// two fingers can turn and tilt it as well as zoom it.
//
// Reading the pointer.
//
//   Action          Mouse / trackpad                       Touch
//   look at it      click (within 5 px)                    tap (within 10 px, 300 ms)
//   slide the map   left drag                              one-finger drag
//   turn and tilt   right drag, or Shift / Alt + drag      two fingers: twist to turn, drag up or down to tilt
//   zoom            scroll or pinch                        pinch
//
// createGestures() is the recogniser: it is fed plain pointer samples and calls a sink with what they
// mean. It knows nothing about the DOM or the diorama, so it can be tested with made-up samples.
// attachPointer() (./pointer.ts) feeds it from real pointer events.

export const INPUT = {
  /** Mouse: press and release within this many pixels is a click; further is a drag. */
  clickSlop: 5,
  /** Touch: a tap stays within this many pixels… */
  tapSlop: 10,
  /** …and lasts at most this long. */
  tapMs: 300,
  /** Degrees of orbit per pixel dragged. */
  orbitYaw: 0.32,
  orbitPitch: 0.24,
  /** Zoom per wheel pixel (exponent), for a plain scroll and for a trackpad pinch. */
  wheelZoom: 0.0015,
  pinchZoom: 0.01,
  /** Two fingers: a twist smaller than this many degrees is a wobbling pinch, not a turn. */
  twistSlop: 7,
  /** Two fingers side by side moving up or down together by this many pixels is a tilt. */
  tiltSlop: 12,
} as const;

export interface PointerSample {
  /** Pointer id: one per finger; the mouse always has the same one. */
  id: number;
  type: 'mouse' | 'touch';
  /** CSS pixels from the canvas's top-left. */
  x: number;
  y: number;
  /** Which button went down or up: 0 left, 1 middle, 2 right. Ignored for touch. */
  button: number;
  /** Shift, Alt or Control is held: a left drag turns the view instead of sliding it. */
  modifier: boolean;
  /** Milliseconds, from any steady clock (event.timeStamp). */
  t: number;
}

/** What the gestures mean. Positions are CSS pixels from the canvas's top-left. */
export interface GestureSink {
  /** A click or a tap. */
  tap(x: number, y: number, type: 'mouse' | 'touch'): void;
  /** Dragged by this many pixels: turn (dx) and tilt (dy) the camera. */
  orbit(dx: number, dy: number): void;
  /** Dragged by this many pixels: slide the picture. */
  pan(dx: number, dy: number): void;
  /** Zoom by a factor about a point. */
  zoom(factor: number, x: number, y: number): void;
  /** Two fingers twisted by this many degrees (clockwise positive) about a point. */
  twist(degrees: number, x: number, y: number): void;
  /** The mouse rests here with no button down (never called for touch). */
  hover(x: number, y: number): void;
  /** The mouse left, or started doing something else. */
  hoverEnd(): void;
  /** A drag began or ended; for the cursor, and to stop the camera's own drifting. */
  dragging?(on: boolean): void;
}

export interface Gestures {
  down(p: PointerSample): void;
  move(p: PointerSample): void;
  up(p: PointerSample): void;
  /** The system took the pointer away (a call came in, the page scrolled). */
  cancel(p: PointerSample): void;
  /** The mouse left the canvas. */
  leave(): void;
  /** Lets go of everything (the window lost focus). */
  reset(): void;
}

type MouseMode = 'idle' | 'press' | 'orbit' | 'pan';
type TouchMode = 'idle' | 'press' | 'pan' | 'two' | 'tilt' | 'spent';

interface Finger {
  x: number;
  y: number;
}

export function createGestures(sink: GestureSink): Gestures {
  // ── mouse ──
  let mouse: MouseMode = 'idle';
  let mouseButton = 0;
  let mouseTurns = false;
  let startX = 0, startY = 0, lastX = 0, lastY = 0;

  // ── touch ──
  let touch: TouchMode = 'idle';
  const fingers = new Map<number, Finger>();
  let pressT = 0;
  let lastCx = 0, lastCy = 0, lastSpread = 0, lastAngle = 0;
  /** Since two fingers went down: how far they have twisted, spread and travelled, to tell a turn from a tilt from a pinch. */
  let twisted = 0, turning = false, startSpread = 0, startCy = 0, decided = false;

  const setDragging = (on: boolean): void => sink.dragging?.(on);

  const twoFingers = (): { cx: number; cy: number; spread: number; angle: number; level: boolean } => {
    const [a, b] = [...fingers.values()] as [Finger, Finger];
    return {
      cx: (a.x + b.x) / 2,
      cy: (a.y + b.y) / 2,
      spread: Math.hypot(a.x - b.x, a.y - b.y),
      angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
      // Side by side, more or less: the hand that tilts a map.
      level: Math.abs(a.x - b.x) > Math.abs(a.y - b.y) * 1.2,
    };
  };

  const touchDown = (p: PointerSample): void => {
    fingers.set(p.id, { x: p.x, y: p.y });
    if (fingers.size === 1 && touch === 'idle') {
      touch = 'press';
      startX = lastX = p.x;
      startY = lastY = p.y;
      pressT = p.t;
      return;
    }
    if (fingers.size === 2 && touch !== 'spent') {
      if (touch === 'pan') setDragging(false);
      touch = 'two';
      const g = twoFingers();
      lastCx = g.cx;
      lastCy = startCy = g.cy;
      lastSpread = startSpread = g.spread;
      lastAngle = g.angle;
      twisted = 0;
      turning = false;
      decided = false;
      setDragging(true);
      return;
    }
    // A third finger, or a finger added after the gesture was used up: wait for all of them to lift.
    if (touch === 'two' || touch === 'tilt' || touch === 'pan') setDragging(false);
    touch = 'spent';
  };

  const touchMove = (p: PointerSample): void => {
    const finger = fingers.get(p.id);
    if (!finger) return;
    finger.x = p.x;
    finger.y = p.y;
    if (touch === 'press') {
      if (Math.hypot(p.x - startX, p.y - startY) <= INPUT.tapSlop) return;
      touch = 'pan';
      lastX = p.x;
      lastY = p.y;
      setDragging(true);
      return;
    }
    if (touch === 'pan') {
      sink.pan(p.x - lastX, p.y - lastY);
      lastX = p.x;
      lastY = p.y;
      return;
    }
    if ((touch === 'two' || touch === 'tilt') && fingers.size === 2) {
      const g = twoFingers();
      let dAngle = g.angle - lastAngle;
      if (dAngle > 180) dAngle -= 360;
      if (dAngle < -180) dAngle += 360;
      if (touch === 'two' && !decided) {
        // Two fingers side by side going up or down together, neither spreading nor twisting: a tilt.
        const travelled = Math.abs(g.cy - startCy);
        const spreadBy = Math.abs(g.spread - startSpread);
        if (travelled > INPUT.tiltSlop || spreadBy > INPUT.tiltSlop || Math.abs(twisted + dAngle) > INPUT.twistSlop) {
          decided = true;
          if (g.level && travelled > INPUT.tiltSlop && spreadBy < travelled * 0.6 && Math.abs(twisted + dAngle) < INPUT.twistSlop) touch = 'tilt';
        }
      }
      if (touch === 'tilt') {
        if (g.cy !== lastCy) sink.orbit(0, g.cy - lastCy);
      } else {
        if (g.cx !== lastCx || g.cy !== lastCy) sink.pan(g.cx - lastCx, g.cy - lastCy);
        if (lastSpread > 0 && g.spread > 0 && g.spread !== lastSpread) sink.zoom(g.spread / lastSpread, g.cx, g.cy);
        twisted += dAngle;
        if (!turning && Math.abs(twisted) > INPUT.twistSlop) {
          turning = true;
          dAngle = twisted - Math.sign(twisted) * INPUT.twistSlop;
        }
        if (turning && dAngle !== 0) sink.twist(dAngle, g.cx, g.cy);
      }
      lastCx = g.cx;
      lastCy = g.cy;
      lastSpread = g.spread;
      lastAngle = g.angle;
    }
  };

  const touchUp = (p: PointerSample, cancelled: boolean): void => {
    if (!fingers.delete(p.id)) return;
    if (touch === 'press') {
      touch = 'idle';
      const quick = p.t - pressT <= INPUT.tapMs;
      const still = Math.hypot(p.x - startX, p.y - startY) <= INPUT.tapSlop;
      if (!cancelled && quick && still) sink.tap(startX, startY, 'touch');
      return;
    }
    if (touch === 'pan' || touch === 'two' || touch === 'tilt') setDragging(false);
    // After a two-finger gesture the finger that stays down does nothing: no sudden slide.
    touch = fingers.size === 0 ? 'idle' : 'spent';
  };

  const mouseEnd = (): void => {
    if (mouse === 'orbit' || mouse === 'pan') setDragging(false);
    mouse = 'idle';
  };

  return {
    down(p) {
      if (p.type === 'touch') return touchDown(p);
      if (mouse !== 'idle') return; // a second button during a drag changes nothing
      sink.hoverEnd();
      mouseButton = p.button;
      mouseTurns = p.button !== 0 || p.modifier;
      startX = lastX = p.x;
      startY = lastY = p.y;
      mouse = 'press';
    },

    move(p) {
      if (p.type === 'touch') return touchMove(p);
      if (mouse === 'idle') return sink.hover(p.x, p.y);
      if (mouse === 'press') {
        if (Math.hypot(p.x - startX, p.y - startY) <= INPUT.clickSlop) return;
        mouse = mouseTurns ? 'orbit' : 'pan';
        setDragging(true);
      }
      const dx = p.x - lastX, dy = p.y - lastY;
      lastX = p.x;
      lastY = p.y;
      if (mouse === 'orbit') sink.orbit(dx, dy);
      else sink.pan(dx, dy);
    },

    up(p) {
      if (p.type === 'touch') return touchUp(p, false);
      if (mouse === 'idle' || p.button !== mouseButton) return;
      const clicked = mouse === 'press';
      mouseEnd();
      if (clicked && mouseButton === 0) sink.tap(startX, startY, 'mouse');
      sink.hover(p.x, p.y);
    },

    cancel(p) {
      if (p.type === 'touch') return touchUp(p, true);
      mouseEnd();
    },

    leave() {
      if (mouse === 'idle') sink.hoverEnd();
    },

    reset() {
      if (touch === 'pan' || touch === 'two' || touch === 'tilt') setDragging(false);
      fingers.clear();
      touch = 'idle';
      mouseEnd();
      sink.hoverEnd();
    },
  };
}
