/* Treat Engine: one player for every silent clip on the site (Home, /ads, /sales).
 *   var stop = TELoops.watch(videoElement)
 * - The clip on screen always comes first. The next one only starts loading once the
 *   on-screen clip can play, so clips don't fight over a phone's connection.
 * - iOS ignores preload="auto", so the next clip is readied with a muted play + pause.
 * - play() can be refused or interrupted (Low Power Mode, fast swipes, a dropped connection,
 *   coming back to the tab), so while a clip is on screen we keep checking that it's running.
 * Callers skip watch() for reduced motion, which leaves the poster up. */
(function () {
  var items = [], timer = 0, IO = window.IntersectionObserver;
  var STALL_MS = 8000;

  function find(v) { for (var i = 0; i < items.length; i++) if (items[i].v === v) return items[i]; }
  function ready(v) { return v.readyState >= 3; }
  function buffered(v) { try { return v.buffered.length ? v.buffered.end(v.buffered.length - 1) : 0; } catch (e) { return 0; } }

  function play(it) {
    if (!it.v.paused || document.hidden) return;
    var p = it.v.play();
    if (p && p.catch) p.catch(function () {}); // refused: the next check or touch tries again
  }

  // Loading that has died (failed request, or no new data for a while) needs a fresh load().
  function unstick(it) {
    var v = it.v, now = Date.now(), b = buffered(v);
    if (ready(v) || b !== it.buf || !it.since) { it.buf = b; it.since = now; return; }
    if (now - it.since < (v.networkState === 3 ? 2000 : STALL_MS)) return;
    it.since = now; it.primed = false;
    v.load();
  }

  function readyNext() {
    var next = null, best = Infinity, i, it;
    for (i = 0; i < items.length; i++) {
      it = items[i];
      if (it.priming || (it.on && !ready(it.v))) return; // one download at a time
    }
    for (i = 0; i < items.length; i++) {
      it = items[i];
      if (it.on || it.primed || !it.near) continue;
      var r = it.v.getBoundingClientRect();
      // Below the screen beats above it: that's where the visitor is heading.
      var d = r.top >= 0 ? r.top : 5000 - r.bottom;
      if (d < best) { best = d; next = it; }
    }
    if (!next || document.hidden) return;
    next.primed = next.priming = true;
    next.v.preload = 'auto';
    var done = function () { next.priming = false; if (!next.on) next.v.pause(); readyNext(); };
    var p = next.v.play();
    if (p && p.then) p.then(done, done); else done();
  }

  function check() {
    var any = false;
    items.forEach(function (it) { if (it.on) { any = true; if (!document.hidden) { unstick(it); play(it); } } });
    readyNext();
    if (!any) { clearInterval(timer); timer = 0; }
  }
  function kick() { check(); if (!timer && items.some(function (it) { return it.on; })) timer = setInterval(check, 700); }

  // Fast swipes deliver several entries per clip in one batch; the last one is the truth.
  var seen = IO && new IO(function (es) {
    es.forEach(function (e) {
      var it = find(e.target); if (!it) return;
      var on = e.isIntersecting && e.intersectionRatio >= 0.2;
      if (on === it.on) return;
      it.on = on; it.since = 0;
      if (on) it.primed = true; else it.v.pause();
    });
    kick();
  }, { threshold: [0, 0.2] });
  var near = IO && new IO(function (es) {
    es.forEach(function (e) { var it = find(e.target); if (it) it.near = e.isIntersecting; });
    readyNext();
  }, { rootMargin: '1200px 0px' });

  // Low Power Mode only allows play() from a tap; the others cover returning to the page.
  ['touchend', 'click'].forEach(function (n) { window.addEventListener(n, kick, { passive: true, capture: true }); });
  ['pageshow', 'online'].forEach(function (n) { window.addEventListener(n, kick); });
  document.addEventListener('visibilitychange', kick);

  window.TELoops = {
    watch: function (v) {
      // iOS checks the muted ATTRIBUTE, and React only sets the property.
      v.muted = v.defaultMuted = true;
      v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
      var it = { v: v, on: false, near: false, primed: false, priming: false, buf: 0, since: 0 };
      items.push(it);
      v.addEventListener('canplay', kick);
      if (IO) { seen.observe(v); near.observe(v); } else { it.on = true; kick(); }
      return function () {
        items = items.filter(function (x) { return x !== it; });
        v.removeEventListener('canplay', kick);
        if (IO) { seen.unobserve(v); near.unobserve(v); }
        v.pause();
      };
    }
  };
})();
