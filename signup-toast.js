/* Social proof on Home and the TreatLeads pages: one real ClearDeals dealer at a time, bottom-left.
   /sales has its own copy (SignupToast in src/water-sales.jsx); same feed, timing and .sp-toast styles.
   Every line names ClearDeals, because the feed is ClearDeals dealers and not TreatLeads customers.
   Never show totals or dates. */
(function () {
  var FEED = 'https://ykplghimbbnakdojrpfm.supabase.co/functions/v1/signup-feed';
  var FIRST = 3000, SHOW = 6500, GAP = 9000, MAX = 6;
  var OFF_KEY = 'te-signup-toast-off';       // shared with /sales: closing it once hides it everywhere
  var COUNT_KEY = 'te-signup-toast-count';   // MAX is per visit, not per page
  var JOINED = ['Recently joined ClearDeals', 'Just signed up for ClearDeals', 'Started closing with ClearDeals'];
  var UPGRADED = ['Just upgraded their ClearDeals plan', 'Recently upgraded their ClearDeals plan', 'Upgraded to a paid ClearDeals plan'];

  function get(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }
  function pick(list) { return list[Math.floor(Math.random() * list.length)]; }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }

  var count = Number(get(COUNT_KEY)) || 0;
  if (get(OFF_KEY) === '1' || count >= MAX) return;

  var box = el('aside', 'sp-toast'), logo = el('span', 'sp-logo'), body = el('div', 'sp-body');
  var eyebrow = el('span', 'sp-eyebrow'), title = el('b', 'sp-title'), meta = el('span', 'sp-meta');
  var dot = el('i', 'sp-dot'), line = el('span'), close = el('button', 'sp-close');
  var hover = false, timer, dealers = [], i = 0;

  box.setAttribute('aria-label', 'Dealers using ClearDeals');
  dot.setAttribute('aria-hidden', 'true');
  close.type = 'button';
  close.setAttribute('aria-label', 'Hide signup notifications');
  close.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
  meta.append(dot, line);
  body.append(eyebrow, title, meta);
  box.append(logo, body, close);
  box.addEventListener('mouseenter', function () { hover = true; });
  box.addEventListener('mouseleave', function () { hover = false; });
  close.addEventListener('click', function () { clearTimeout(timer); set(OFF_KEY, '1'); toggle(false); });

  function toggle(open) {
    box.classList.toggle('is-open', open);
    box.setAttribute('aria-hidden', String(!open));
    close.tabIndex = open ? 0 : -1;
  }
  function initial(name) {
    var b = el('b', '', name.trim().charAt(0).toUpperCase());
    b.setAttribute('aria-hidden', 'true');
    logo.replaceChildren(b);
  }
  function next() {
    if (i >= dealers.length || count >= MAX) return;
    var d = dealers[i++], name = d.name || '?';
    set(COUNT_KEY, String(++count));
    eyebrow.textContent = 'Water dealer' + (d.state ? ' · ' + d.state : '');
    title.textContent = name;
    line.textContent = pick(d.upgraded ? UPGRADED : JOINED);
    if (d.logo) {
      var img = el('img');
      img.alt = '';
      img.onerror = function () { if (img.parentNode === logo) initial(name); };
      img.src = d.logo;
      logo.replaceChildren(img);
    } else initial(name);
    toggle(true);
    timer = setTimeout(hide, SHOW);
  }
  function hide() {
    if (hover) { timer = setTimeout(hide, 800); return; }
    toggle(false);
    timer = setTimeout(next, GAP);
  }

  var started = performance.now();
  fetch(FEED).then(function (r) { return r.ok ? r.json() : null; }).then(function (data) {
    dealers = (data && data.dealers) || [];
    if (!dealers.length) return;
    toggle(false);
    document.body.appendChild(box);
    timer = setTimeout(next, Math.max(0, FIRST - (performance.now() - started)));
  }).catch(function () {});   // decoration only: no feed, no toast
})();
