/* The "Learn" menu: one list, used by every Treat Engine menu (static pages, /sales, /ads,
 * /pricing, /resources and the phone drawer). Edit ITEMS here and it changes everywhere.
 *   <span data-te-learn><a href="/resources">Learn</a></span>   dropdown (the link is the no-JS fallback)
 *   <div data-te-learn="list"></div>                            flat list for phone menus
 * React pages call TELearn.mount(el) from a ref. Styles: learn-menu.css.
 * The webinar card reads its next date and topic from webinars.js. */
(function () {
  if (window.TELearn) return;
  var ICONS = {
    blog: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><path d="M8 7h8M8 11h5"/>',
    video: '<circle cx="12" cy="12" r="10"/><path d="m10 8 6 4-6 4z"/>',
    help: '<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
    updates: '<path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3z"/>',
    dev: '<path d="m18 16 4-4-4-4M6 8l-4 4 4 4M14.5 4l-5 16"/>',
    cal: '<path d="M8 2v4M16 2v4M3 10h18"/><rect width="18" height="18" x="3" y="4" rx="2"/>'
  };
  var ITEMS = [
    { href: '/blog', icon: 'blog', title: 'Blog', sub: 'Marketing and sales tips for water dealers' },
    { href: '/resources#videos', icon: 'video', title: 'Video Tutorials', sub: 'Short walkthroughs of setup and selling' },
    { href: '/resources#help', icon: 'help', title: 'Help Articles', sub: 'Step-by-step answers for every screen' },
    { href: '/resources#updates', icon: 'updates', title: 'Product Updates', sub: 'What’s new in TreatLeads and ClearDeals' },
    { href: '/resources#developers', icon: 'dev', title: 'MCP & API Docs', sub: 'Connect ChatGPT, Claude or your own tools' }
  ];
  var path = location.pathname.replace(/\/+$/, '');
  var here = /^\/(webinars|blog|resources)(\/|$)/.test(path);
  var n = 0;

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function svg(k, size) { return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[k] + '</svg>'; }
  function isOn(href) {
    var p = href.split('#');
    return p[0] === path && (!p[1] || (location.hash.slice(1).split('/')[0] || 'videos') === p[1]);
  }
  function row(m) {
    return '<a class="te-li" href="' + m.href + '"><span class="te-li-ic">' + svg(m.icon, 18) + '</span><span><b>' + esc(m.title) + '</b><small>' + esc(m.sub) + '</small></span></a>';
  }
  function html() {
    return '<a class="te-li te-li-web" href="/webinars"><span class="te-li-day" data-day>' + svg('cal', 20) + '</span>' +
      '<span class="te-web-copy"><span class="te-live"><i aria-hidden="true"></i><em data-live>Live every Thursday</em></span><b>The Water Profit Hour</b>' +
      '<small class="te-li-next" data-next>Free sales and marketing webinar</small><small data-when>2 PM Eastern · Free</small></span>' +
      '<span class="te-web-go" data-go>Save my seat</span></a>' +
      '<div class="te-li-grid">' + ITEMS.map(row).join('') + '</div>';
  }
  function markCurrent(root) {
    root.querySelectorAll('a.te-li').forEach(function (a) {
      if (isOn(a.getAttribute('href'))) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }

  /* Next webinar: date tile + topic */
  var waiting = null;
  function schedule(cb) {
    if (window.TEWebinars) return cb(window.TEWebinars);
    if (waiting) return waiting.push(cb);
    waiting = [cb];
    var s = document.createElement('script'); s.src = '/webinars.js'; s.async = true;
    s.onload = function () { waiting.forEach(function (f) { f(window.TEWebinars); }); };
    document.head.appendChild(s);
  }
  function fillWebinar(root) {
    schedule(function (W) {
      var s = W && W.next(); if (!s) return;
      var d = W.startOf(s.date), f = function (o) { o.timeZone = 'America/New_York'; return new Intl.DateTimeFormat('en-US', o).format(d); };
      root.querySelector('[data-day]').innerHTML = '<i>' + f({ month: 'short' }) + '</i><b>' + f({ day: 'numeric' }) + '</b>';
      var live = new Date() >= d && new Date() < W.endOf(s.date);
      root.querySelector('[data-next]').textContent = (live ? 'On now: ' : 'Next: ') + s.title;
      root.querySelector('[data-when]').textContent = f({ weekday: 'long', month: 'short', day: 'numeric' }) + ', 2 PM Eastern · Free';
      if (live) {
        root.querySelector('.te-li-web').classList.add('is-live');
        root.querySelector('[data-live]').textContent = 'Live now';
        root.querySelector('[data-go]').textContent = 'Sign up';
      }
    });
  }

  function dropdown(el) {
    var id = 'te-learn-' + (++n);
    el.classList.add('te-learn');
    el.innerHTML = '<button type="button" class="te-learn-btn' + (here ? ' on' : '') + '" aria-expanded="false" aria-controls="' + id + '">Learn<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button>' +
      '<div class="te-learn-panel" id="' + id + '">' + html() + '</div>';
    var btn = el.firstChild, panel = el.lastChild, open = false, hoverAt = 0, timer;

    function set(v) {
      clearTimeout(timer);
      if (v === open) return;
      open = v;
      if (v) {
        markCurrent(panel);
        // Centered under the button, nudged back in if it would leave the screen.
        panel.style.setProperty('--dx', '0px');
        if (innerWidth > 900) {
          var b = btn.getBoundingClientRect(), half = panel.offsetWidth / 2, mid = b.left + b.width / 2, max = document.documentElement.clientWidth - 16;
          panel.style.setProperty('--dx', Math.round(mid + half > max ? max - mid - half : mid - half < 16 ? 16 - mid + half : 0) + 'px');
        }
      }
      el.classList.toggle('open', v);
      btn.setAttribute('aria-expanded', String(v));
    }
    el.addEventListener('pointerenter', function (e) { if (e.pointerType !== 'mouse') return; if (!open) hoverAt = Date.now(); set(true); });
    el.addEventListener('pointerleave', function (e) { if (e.pointerType !== 'mouse') return; clearTimeout(timer); timer = setTimeout(function () { set(false); }, 160); });
    // Hover already opened it, so a click a moment later must not close it again.
    btn.addEventListener('click', function () { set(!open || Date.now() - hoverAt < 500); });
    panel.addEventListener('click', function (e) { if (e.target.closest('a')) set(false); });
    el.addEventListener('focusout', function (e) { if (open && e.relatedTarget && !el.contains(e.relatedTarget)) set(false); });
    document.addEventListener('pointerdown', function (e) { if (open && !el.contains(e.target)) set(false); });
    document.addEventListener('keydown', function (e) { if (open && e.key === 'Escape') { set(false); btn.focus(); } });
    fillWebinar(panel);
  }

  function mount(el) {
    if (!el || el.__teLearn) return;
    el.__teLearn = true;
    if (el.getAttribute('data-te-learn') === 'list') {
      el.classList.add('te-learn-list');
      el.innerHTML = '<div class="te-learn-label">Learn</div>' + html();
      markCurrent(el); fillWebinar(el);
    } else dropdown(el);
  }
  function scan() { document.querySelectorAll('[data-te-learn]').forEach(mount); }

  window.TELearn = { mount: mount };
  scan();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan);
})();
