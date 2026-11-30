// Adapted from littlecity.io by Derek Yao and contributors (MIT licence).
// https://github.com/yaoderek/littlecity.io  ·  original file: src/ui/pointer.ts
// Changes: the sink's shape (./gestures.ts), and Safari's trackpad rotation is passed on as a twist.
//
// Real pointer events → the gesture recogniser (./gestures.ts).
//
// Pointer Events cover the mouse, the trackpad and fingers alike; the wheel covers scrolling and the
// trackpad pinch (which browsers report as a wheel with ctrlKey); Safari's own gesture events cover
// its trackpad pinch and twist.

import { createGestures, INPUT, type GestureSink, type PointerSample } from './gestures';

interface SafariGestureEvent extends Event {
  scale: number;
  rotation: number;
  clientX: number;
  clientY: number;
}

export function attachPointer(canvas: HTMLElement, sink: GestureSink): () => void {
  const gestures = createGestures(sink);
  const off: (() => void)[] = [];
  const on = <T extends Event>(target: EventTarget, type: string, fn: (e: T) => void, opts?: AddEventListenerOptions): void => {
    target.addEventListener(type, fn as EventListener, opts);
    off.push(() => target.removeEventListener(type, fn as EventListener, opts));
  };

  const sample = (e: PointerEvent): PointerSample => {
    const r = canvas.getBoundingClientRect();
    return {
      id: e.pointerId,
      type: e.pointerType === 'mouse' ? 'mouse' : 'touch', // a pen behaves like a finger
      x: e.clientX - r.left,
      y: e.clientY - r.top,
      button: e.button,
      modifier: e.shiftKey || e.altKey || e.ctrlKey || e.metaKey,
      t: e.timeStamp,
    };
  };

  on<PointerEvent>(canvas, 'pointerdown', (e) => {
    if (e.pointerType === 'mouse') e.preventDefault(); // no text selection, no middle-click scroll
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // The pointer is already gone; the gesture just ends early.
    }
    gestures.down(sample(e));
  });
  on<PointerEvent>(canvas, 'pointermove', (e) => gestures.move(sample(e)));
  on<PointerEvent>(canvas, 'pointerup', (e) => gestures.up(sample(e)));
  on<PointerEvent>(canvas, 'pointercancel', (e) => gestures.cancel(sample(e)));
  on<PointerEvent>(canvas, 'pointerleave', (e) => {
    if (e.pointerType === 'mouse') gestures.leave();
  });
  on(canvas, 'contextmenu', (e) => e.preventDefault());
  on(window, 'blur', () => gestures.reset());

  on<WheelEvent>(
    canvas,
    'wheel',
    (e) => {
      e.preventDefault();
      const r = canvas.getBoundingClientRect();
      const pixels = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * r.height : e.deltaY;
      const x = e.clientX - r.left, y = e.clientY - r.top;
      const rate = e.ctrlKey ? INPUT.pinchZoom : INPUT.wheelZoom;
      // One notch of a coarse wheel is a comfortable step, never a lurch.
      const bounded = Math.max(-240, Math.min(240, pixels));
      sink.zoom(Math.exp(-bounded * rate), x, y);
    },
    { passive: false },
  );

  // Safari on the Mac reports a trackpad pinch and twist as gesture events, not as a wheel.
  let lastScale = 1, lastRotation = 0;
  on<SafariGestureEvent>(canvas, 'gesturestart', (e) => {
    e.preventDefault();
    lastScale = e.scale;
    lastRotation = e.rotation;
  });
  on<SafariGestureEvent>(canvas, 'gesturechange', (e) => {
    e.preventDefault();
    if (!(e.scale > 0) || !(lastScale > 0)) return;
    const r = canvas.getBoundingClientRect();
    // On a phone the two fingers already arrive as pointers; this path is for the trackpad only.
    if (!('ontouchstart' in window)) {
      const x = e.clientX - r.left, y = e.clientY - r.top;
      sink.zoom(e.scale / lastScale, x, y);
      if (e.rotation !== lastRotation) sink.twist(-(e.rotation - lastRotation), x, y);
    }
    lastScale = e.scale;
    lastRotation = e.rotation;
  });
  on<SafariGestureEvent>(canvas, 'gestureend', (e) => e.preventDefault());

  return () => {
    gestures.reset();
    for (const fn of off) fn();
  };
}
