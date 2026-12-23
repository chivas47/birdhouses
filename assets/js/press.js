/* =========================================================
   press.js — a long press counts as a tap.
   Phones treat a finger held on a button as "select text" or "open a menu"
   and never send the click. Here, a finger that stays more or less in place
   presses the button when it is lifted, however long it was down.
   Quick taps are left to the browser.
   ========================================================= */
(function () {
  'use strict';

  var PRESSABLE = 'button, summary, label.btn, .photo-thumb img, .hero-photo, .gal-photo';
  var HOLD_MS = 300;     /* below this the browser's own click is reliable */
  var WOBBLE = 30;       /* px a trembling finger may wander */
  var TAP_SLOP = 8;      /* px beyond which the browser may drop its click */

  var press = null, lastScroll = 0;

  function drop() {
    if (press) press.node.classList.remove('is-pressed');
    press = null;
  }

  document.addEventListener('touchstart', function (e) {
    drop();
    if (e.touches.length !== 1 || !e.target.closest) return;
    var node = e.target.closest(PRESSABLE);
    /* a finger that stops a moving page is not pressing what is under it */
    if (!node || Date.now() - lastScroll < 80) return;
    var p = e.touches[0];
    press = { node: node, x: p.clientX, y: p.clientY, at: Date.now(), moved: 0 };
    node.classList.add('is-pressed');
  }, { passive: true });

  document.addEventListener('touchmove', function (e) {
    if (!press) return;
    var p = e.touches[0];
    press.moved = Math.max(press.moved, Math.hypot(p.clientX - press.x, p.clientY - press.y));
    if (press.moved > WOBBLE) drop();
  }, { passive: true });

  document.addEventListener('touchcancel', drop, { passive: true });
  document.addEventListener('scroll', function () { lastScroll = Date.now(); drop(); }, { passive: true, capture: true });

  document.addEventListener('touchend', function (e) {
    var p = press;
    drop();
    if (!p || !p.node.isConnected) return;
    if (Date.now() - p.at < HOLD_MS && p.moved <= TAP_SLOP) return;
    /* After a wobble the browser has given up on the click by itself and the
       event can no longer be cancelled. A real scroll was dropped above. */
    if (e.cancelable) e.preventDefault();     /* or it would click a second time */
    else if (p.moved <= TAP_SLOP) return;
    p.node.click();
  }, { passive: false });

  /* no "save image" / "copy" menu on anything that can be pressed */
  document.addEventListener('contextmenu', function (e) {
    if (e.target.closest && e.target.closest(PRESSABLE)) e.preventDefault();
  });
})();
