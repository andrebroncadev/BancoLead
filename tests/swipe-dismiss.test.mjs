import test from 'node:test';
import assert from 'node:assert/strict';
import { bindSwipeDismiss, isDismissDrag } from '../src/lib/swipe-dismiss.ts';

globalThis.matchMedia = () => ({ matches: true });
globalThis.Element = class {};

function panel() {
  return Object.assign(new EventTarget(), { style: { translate: '', transition: '' }, scrollTop: 0 });
}
function touch(target, type, x, y) {
  const event = new Event(type, { cancelable: true });
  Object.defineProperty(event, 'touches', { value: [{ clientX: x, clientY: y }] });
  target.dispatchEvent(event);
  return event;
}
test('only downward vertical drags qualify', () => {
  assert.equal(isDismissDrag(10, 40), true);
  assert.equal(isDismissDrag(50, 20), false);
  assert.equal(isDismissDrag(0, -40), false);
});
test('closes on a downward drag and detaches cleanly', () => {
  const p = panel();
  let closed = 0;
  const dispose = bindSwipeDismiss(p, () => closed++);
  touch(p, 'touchstart', 10, 20);
  const move = touch(p, 'touchmove', 12, 105);
  assert.equal(move.defaultPrevented, true);
  touch(p, 'touchend', 12, 105);
  assert.equal(closed, 1);
  dispose();
  touch(p, 'touchstart', 0, 0);
  touch(p, 'touchmove', 0, 100);
  touch(p, 'touchend', 0, 100);
  assert.equal(closed, 1);
});
test('scrolling, horizontal gestures and cancellation leave the panel open', () => {
  const p = panel();
  let closed = 0;
  const dispose = bindSwipeDismiss(p, () => closed++);
  p.scrollTop = 20;
  touch(p, 'touchstart', 0, 0);
  touch(p, 'touchmove', 0, 100);
  touch(p, 'touchend', 0, 100);
  p.scrollTop = 0;
  touch(p, 'touchstart', 0, 0);
  touch(p, 'touchmove', 70, 10);
  touch(p, 'touchend', 70, 10);
  touch(p, 'touchstart', 0, 0);
  touch(p, 'touchmove', 0, 100);
  touch(p, 'touchcancel', 0, 100);
  touch(p, 'touchend', 0, 100);
  assert.equal(closed, 0);
  dispose();
});
