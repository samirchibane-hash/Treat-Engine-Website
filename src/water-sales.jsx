
const {useState, useEffect} = React;


// ── Trial CTAs ───────────────────────────────────────────────────────────────
// Every trial button reads "Try ClearDeals Free" or "Start for Free" and goes
// straight to Stripe Checkout: 7 days free with a card on file (Samir, 2026-12-23;
// it used to be the app's no-card 14-day /signup). Plan buttons pick their plan;
// every other button starts Starter monthly. The app builds the workspace off
// checkout.session.completed and /sales/welcome takes it from there.
// Clarity groups clicks by element text, so identical labels can't be told apart
// by text alone: each button carries a `cta` name instead, sent as the Clarity
// event `cta_<name>` and as `?cta=` on the signup link (stored on the workspace
// as signup attribution). Filter Clarity on those events, not on button text.
const CTA = {
  try:   'Try ClearDeals Free',
  start: 'Start for Free',
  login: 'Log in',
  watch: 'See it in action',
};
const TRIAL_DAYS = 7;   // keep equal to trialDays in api/checkout.js
const TRIAL_LINE = `First ${TRIAL_DAYS} days free`;

// Production always sends people to the live app. On a Vercel preview or
// localhost, `?app=https://<app-preview>.vercel.app` points every signup button
// at an app preview instead (remembered for the tab), so the whole flow can be
// tested before either side ships. Only *.vercel.app / localhost are accepted.
const PROD_APP_ORIGIN = 'https://cleardeals.treatengine.com';
const IS_PROD_SITE = /(^|\.)treatengine\.com$/i.test(location.hostname);
const APP_ORIGIN = (() => {
  if (IS_PROD_SITE) return PROD_APP_ORIGIN;
  try {
    const fromUrl = new URLSearchParams(location.search).get('app');
    if (fromUrl) sessionStorage.setItem('cd_app_origin', fromUrl);
    const o = new URL(fromUrl || sessionStorage.getItem('cd_app_origin') || PROD_APP_ORIGIN).origin;
    return /^https:\/\/[a-z0-9-]+\.vercel\.app$|^http:\/\/localhost(:\d+)?$/.test(o) ? o : PROD_APP_ORIGIN;
  } catch (e) { return PROD_APP_ORIGIN; }
})();
const ATTRIBUTION_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id', 'fbclid', 'gclid'];


// Same ad signals the pricing buttons used to send (Google Ads "CD | Opt-in" is
// the YouTube campaign's primary conversion), now on every trial click — once
// per page view so a double click isn't two conversions.
let trialSignalSent = false;
function onTrialClick(cta) {
  try { if (window.clarity) window.clarity('event', 'cta_' + cta); } catch (e) {}
  if (trialSignalSent) return;
  trialSignalSent = true;
  try { if (window.fbq) fbq('track', 'AddToCart', {content_name: 'ClearDeals trial', content_ids: ['cleardeals-trial'], content_type: 'product', value: 97, currency: 'USD'}); } catch (e) {}
  try { if (window.gtag) gtag('event', 'conversion', {send_to: 'AW-16631843401/zwjCCIOq9YkdEMmU1_o9', value: 97, currency: 'USD'}); } catch (e) {}
}

// Straight to Stripe. The server picks the price; the page sends plan, interval,
// the ad attribution, which button, and where Stripe's back link should return.
// One checkout at a time per page; a failed request frees the buttons again.
let checkoutPending = false;
async function goCheckout({plan = 'starter', interval = 'month', cta, el, product}) {
  if (checkoutPending) return false;
  checkoutPending = true;
  const q = new URLSearchParams(location.search);
  const attribution = {};
  ATTRIBUTION_KEYS.forEach(k => { if (q.get(k)) attribution[k] = q.get(k); });
  if (el) { el.classList.add('is-loading'); el.setAttribute('aria-busy', 'true'); }
  try {
    const res = await fetch('/api/checkout', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({service: 'sales', plan, interval, attribution, cta, product,
        return_path: location.pathname.replace(/\/+$/, '') || '/sales'}),
    });
    const {url, error} = await res.json();
    if (error || !url) throw new Error(error || 'No checkout URL returned');
    try { if (window.fbq) fbq('track', 'InitiateCheckout', {content_name: 'ClearDeals ' + plan}); } catch (e) {}
    location.href = url;
    return true;
  } catch (err) {
    checkoutPending = false;
    if (el) { el.classList.remove('is-loading'); el.removeAttribute('aria-busy'); }
    alert('Something went wrong starting checkout. Please try again, or contact us at Info@TreatEngine.com');
    return false;
  }
}
// Back from Stripe restores the page from the back-forward cache mid-redirect: free the buttons.
window.addEventListener('pageshow', e => {
  if (!e.persisted) return;
  checkoutPending = false;
  document.querySelectorAll('.is-loading').forEach(b => { b.classList.remove('is-loading'); b.removeAttribute('aria-busy'); });
});
// Link props for any trial button: /pricing without JS, Stripe with it.
function trialProps(cta, plan = 'starter') {
  return {
    href: '/pricing', 'data-cta': cta,
    onClick: e => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
      e.preventDefault();
      onTrialClick(cta);
      goCheckout({plan, cta, el: e.currentTarget});
    },
  };
}

function TrialButton({cta, label = CTA.try, className = 'v2-btn primary', extra, arrow = true}) {
  return <a {...trialProps(cta, (extra && extra.plan) || 'starter')} className={className}>{label}{arrow ? ' →' : ''}</a>;
}

// The mobile sticky bar is static HTML in "Water Sales.html"; send it to Stripe.
(() => {
  const a = document.querySelector('.mobile-sticky-cta .scta-primary');
  if (!a) return;
  a.href = '/pricing';
  if (/^\/pricing\/?$/.test(location.pathname)) {
    const t = a.querySelector('span'); if (t) t.textContent = 'Start free trial →';
    const sub = a.querySelector('.scta-sub'); if (sub) sub.textContent = 'First 7 days free · then from $97/mo';
  }
  a.addEventListener('click', e => { e.preventDefault(); onTrialClick('sticky'); goCheckout({cta: 'sticky', el: a}); });
})();

// Phones: the sticky bar stays hidden until the whole hero (incl. the demo clip) has
// scrolled off the top. Pages with no hero show it once the page has rendered.
(() => {
  const root = document.getElementById('root');
  let queued = false;
  const update = () => {
    queued = false;
    const hero = document.querySelector('.v2-hero, .cd-hero');
    const on = hero ? hero.getBoundingClientRect().bottom <= 0 : !!(root && root.firstElementChild);
    document.body.classList.toggle('sticky-cta-on', on);
  };
  const schedule = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
  ['scroll', 'resize', 'popstate'].forEach(e => window.addEventListener(e, schedule, {passive: true}));
  if (root && window.MutationObserver) new MutationObserver(schedule).observe(root, {childList: true, subtree: true});
  schedule();
})();

function useReveal() {
  useEffect(() => {
    const obs = new IntersectionObserver(entries => {
      entries.forEach(e => { if(e.isIntersecting) e.target.classList.add('visible'); });
    }, {threshold: 0.08});
    document.querySelectorAll('.reveal').forEach(el => obs.observe(el));
    return () => obs.disconnect();
  }, []);
}






// The problem section and the motions section were saying the same thing twice.
// Fused: one header carries the stakes, two cards carry the only two ways the
// proposal ever reaches a homeowner.

/* ─────────────────────────── WHAT'S INSIDE ───────────────────────────
 * Capsules up top, then two columns: the value prop's copy on the left and a
 * native animation of the real product on the right. Each animation is four
 * beats, and each beat is one bullet on the left, so the bullet lights up as
 * its beat plays and clicking a bullet jumps to it.
 *
 * Congruence rules (same as the ClearDeals campaign pipeline):
 *  - Every surface shaped like the app is rebuilt from the real component with
 *    VERBATIM copy. The source file is named above each piece.
 *  - Money is Commers Water's real catalog: products.price_cents, their
 *    Commers Customer Care Plan rates, and their financing partner (US Bank
 *    Avvance, 9.99% APR / 60 months) run through the app's own
 *    amortizedMonthlyPayment.
 *  - Ad furniture (product photos, the cursor, the phone bezel) only ever sits
 *    on the canvas, never inside something shaped like the app.
 */

const Lu = window.LucideReact || {};
function Ic({n, size = 16, color, sw = 2, style}) {
  const C = Lu[n];
  return C ? <C size={size} color={color} strokeWidth={sw} style={style} aria-hidden="true"/> : null;
}

/* ClearDeals app tokens: treatprezi/src/index.css :root (mirrored in campaigns/src/brand.ts). */
const APP = {
  bg: 'hsl(40, 25%, 93%)',
  fg: 'hsl(216, 50%, 12%)',
  card: '#fff',
  primary: 'hsl(213, 93%, 28%)',
  primary5: 'hsla(213, 93%, 28%, 0.05)',
  primary10: 'hsla(213, 93%, 28%, 0.10)',
  primary20: 'hsla(213, 93%, 28%, 0.20)',
  secondary: 'hsl(35, 20%, 88%)',
  muted: 'hsl(220, 15%, 94%)',
  mutedFg: 'hsl(216, 15%, 50%)',
  border: 'hsl(220, 15%, 88%)',
  border60: 'hsla(220, 15%, 88%, 0.6)',
  destructive: 'hsl(0, 75%, 55%)',
  emerald: '#10b981',
  emerald700: '#047857',
  emerald100: '#d1fae5',
  amber: '#f59e0b',
  amber700: '#b45309',
  amber100: '#fef3c7',
  green50: '#f0fdf4',
  green100: '#dcfce7',
  green200: '#bbf7d0',
  green500: '#22c55e',
  green600: '#16a34a',
  green700: '#15803d',
  waterButton: 'linear-gradient(to right, hsl(205, 85%, 45%), hsl(180, 65%, 45%))',
  surface: 'linear-gradient(180deg, hsl(213, 60%, 97%) 0%, #fff 100%)',
  soft: '0 4px 20px hsla(205, 30%, 20%, 0.08)',
  md: '0 4px 12px hsla(216, 30%, 15%, 0.10)',
  lg: '0 8px 30px hsla(216, 30%, 15%, 0.12)',
  font: "'Inter', system-ui, sans-serif",
};

/* Commers Water — confirmed lineup, every item over the $1,500 retail floor. */
const WI_P = {
  wwhs:   {name: 'Whole House System WWHS', category: 'Softeners', retail: 5799, img: '/uploads/whats-inside/wwhs.webp', ar: 420 / 740, care: 15.99},
  croPro: {name: 'CRO PRO 20 R0', category: 'Reverse Osmosis', retail: 2999, img: '/uploads/whats-inside/cropro20.webp', ar: 541 / 783, care: 26.99},
  vortex: {name: 'The Vortex', category: 'Softeners', retail: 4399, img: '/uploads/whats-inside/vortex.webp', ar: 420 / 859},
  evolve: {name: 'Evolve Series Well Water Conditioner', category: 'Filters', retail: 4899, img: '/uploads/whats-inside/evolve.webp', ar: 420 / 813},
};
const WI_FIN = {partner: 'US Bank Avvance', apr: 9.99, months: 60};
const WI_CUSTOMER = 'Sarah Mitchell';
const WI_RED_LINE = 4600;

/* src/lib/utils.ts → amortizedMonthlyPayment */
function amortized(principal, apr, months) {
  const r = apr / 100 / 12;
  if (r <= 0) return principal / months;
  const f = Math.pow(1 + r, months);
  return (principal * r * f) / (f - 1);
}
const monthly = (dollars) => amortized(dollars, WI_FIN.apr, WI_FIN.months);
const usd0 = (n) => '$' + Math.round(n).toLocaleString('en-US');
const usd2 = (n) => '$' + n.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2});

/* ── motion ─────────────────────────────────────────────────────────── */
const BEAT = 4200;                       // ms per beat
const BEATS = 4;
const LOOP = BEAT * BEATS;
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const prog = (t, at, dur) => clamp01((t - at) / dur);
const easeOut = (p) => 1 - Math.pow(1 - p, 3);
const easeInOut = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const back = (p) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2); };
const lerp = (a, b, p) => a + (b - a) * p;
/** Fade + lift in, starting at `at` ms. */
const rise = (t, at = 0, dist = 16, dur = 520) => {
  const p = easeOut(prog(t, at, dur));
  return {opacity: p, transform: `translateY(${(1 - p) * dist}px)`};
};
/** Overshoot scale 0 → 1 (badges, checks). */
const pop = (t, at, dur = 420) => { const p = prog(t, at, dur); return p <= 0 ? 0 : back(p); };
/** Characters typed so far. */
const typed = (s, t, at, per = 85) => s.slice(0, Math.max(0, Math.floor((t - at) / per)));
/** Small horizontal shake used on a rejected field. */
const shake = (t, at, dur = 420) => { const p = prog(t, at, dur); return p > 0 && p < 1 ? Math.sin(p * Math.PI * 6) * 9 * (1 - p) : 0; };

/* ── canvas furniture ───────────────────────────────────────────────── */

/** True inside a cropped card scene: beats skip the equipment photo and audience pill. */
const WiMobile = React.createContext(false);

/** Audience tag — the app's own bg-primary/10 text-primary tint. */
function AudiencePill({label, side}) {
  if (React.useContext(WiMobile)) return null;
  return (
    <div data-wi="pill" style={{position: 'absolute', top: 30, [side]: 34, padding: '10px 20px', borderRadius: 999,
      background: APP.primary10, color: APP.primary, fontSize: 17, fontWeight: 700, letterSpacing: '-0.01em', whiteSpace: 'nowrap'}}>
      {label}
    </div>
  );
}

/** The client's own system photo, near full canvas height, bleeding off one edge. */
function ProductBleed({p, side, t, height = 600, bottom = -70, inset = -34}) {
  if (React.useContext(WiMobile)) return null;
  const s = lerp(1, 1.035, t / BEAT);
  return (
    <img loading="lazy" data-wi="product" src={p.img} alt="" draggable="false"
      style={{position: 'absolute', bottom, [side]: inset, height, width: 'auto', transformOrigin: `${side} bottom`,
        transform: `scale(${s})`, filter: 'drop-shadow(0 24px 40px rgba(20,30,50,.18))', pointerEvents: 'none'}}/>
  );
}

function Cursor({x, y, down}) {
  return (
    <svg data-wi="cursor" width="30" height="30" viewBox="0 0 24 24" style={{position: 'absolute', left: x, top: y, transform: `scale(${down ? 0.86 : 1})`,
      transformOrigin: '4px 3px', filter: 'drop-shadow(0 3px 6px rgba(0,0,0,.25))', pointerEvents: 'none', zIndex: 5}}>
      <path d="M4 3l15 8.2-6.6 1.5L9.3 19z" fill="#111" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round"/>
    </svg>
  );
}

/** Where the pointer is between two points, with a press window. */
function pointer(t, from, to, moveAt, moveDur, pressAt) {
  const p = easeInOut(prog(t, moveAt, moveDur));
  return {x: lerp(from[0], to[0], p), y: lerp(from[1], to[1], p), down: t >= pressAt && t < pressAt + 180, pressed: t >= pressAt};
}

/** A plain phone bezel — the customer's side of the link. Furniture, not app UI. */
function Phone({children, s = 1.45, scroll = 0}) {
  return (
    <div style={{transform: `scale(${s})`, transformOrigin: 'top left'}}>
      <div style={{width: 336, height: 680, borderRadius: 48, background: '#0f172a', padding: 12, boxShadow: '0 30px 60px rgba(15,23,42,.28)'}}>
        <div style={{width: '100%', height: '100%', borderRadius: 37, background: APP.bg, overflow: 'hidden', position: 'relative'}}>
          <div style={{position: 'absolute', top: 0, left: 0, right: 0, height: 46, background: APP.bg, zIndex: 1}}/>
          <div style={{position: 'absolute', top: 10, left: '50%', transform: 'translateX(-50%)', width: 92, height: 26, borderRadius: 20, background: '#0f172a', zIndex: 2}}/>
          <div style={{padding: '52px 18px 18px', transform: `translateY(${-scroll}px)`}}>{children}</div>
        </div>
      </div>
    </div>
  );
}

/** Scales a real-px app surface on an inner element (the outer one carries rise()). */
const Scaled = ({s, origin = 'top left', children, width}) => (
  <div style={{transform: `scale(${s})`, transformOrigin: origin, width}}>{children}</div>
);

const cardBase = {background: APP.card, borderRadius: 12, boxShadow: APP.soft};

/* ═════════════════════ 1 · QUICK ONBOARDING ═════════════════════
 * Rebuilt from src/components/dashboard/launchpad/LaunchpadPanel.tsx +
 * LaunchpadStepCard.tsx. Titles, metas, state pills and hero lines are verbatim.
 */
const LP_STEPS = [
  {icon: 'ShoppingCart', title: 'Build your product catalog',
    todo: "Your systems and pricing — the wizard can't recommend anything without them", done: '4 active products'},
  {icon: 'Wrench', title: 'Create a maintenance plan',
    todo: 'Recurring service billed monthly through Stripe', done: '1 active plan'},
  {icon: 'MonitorPlay', title: 'Set up your presentation',
    todo: 'Use the ClearDeals deck, or send us yours to build', review: 'We’re getting your deck live', done: 'ClearDeals presentation — live'},
  {icon: 'FileSignature', title: 'Set up your agreement',
    todo: 'Use the ClearDeals contract, or send us yours to code in', done: 'ClearDeals agreement — live'},
  {icon: 'CreditCard', title: 'Connect Stripe',
    todo: 'Take deposits and invoice from inside ClearDeals', done: 'Connected and ready to take payments'},
  {icon: 'Landmark', title: 'Connect your financing partners',
    todo: "Add each lender's application link so reps can apply on the spot", done: '1 partner ready to apply with'},
];
const LP_STATE = {
  complete: {label: 'Complete', bg: 'rgba(16,185,129,.10)', fg: APP.emerald700, bd: 'rgba(16,185,129,.25)'},
  in_review: {label: 'In progress', bg: 'rgba(245,158,11,.10)', fg: APP.amber700, bd: 'rgba(245,158,11,.25)'},
  todo: {label: 'Not started', bg: APP.primary5, fg: APP.primary, bd: APP.primary20},
};

function LpMarker({state, index, s = 1}) {
  const base = {width: 32, height: 32, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, transform: `scale(${s})`};
  if (state === 'complete') return <span style={{...base, background: APP.emerald, color: '#fff', boxShadow: '0 1px 2px rgba(0,0,0,.08)'}}><Ic n="Check" size={16} sw={3}/></span>;
  if (state === 'in_review') return <span style={{...base, background: 'rgba(245,158,11,.15)', color: '#d97706', border: '1px solid rgba(245,158,11,.3)'}}><Ic n="Clock" size={16}/></span>;
  return <span style={{...base, background: APP.card, color: APP.primary, border: `2px solid ${APP.primary20}`, fontSize: 13, fontWeight: 700}}>{index}</span>;
}

function LpStepCard({i, state, markerPop = 1}) {
  const step = LP_STEPS[i];
  const done = state === 'complete';
  const meta = state === 'complete' ? step.done : state === 'in_review' ? step.review : step.todo;
  const pill = LP_STATE[state];
  return (
    <div style={{borderRadius: 16, border: `1px solid ${APP.border60}`, background: APP.card, display: 'flex', alignItems: 'center', gap: 16, padding: '16px 20px'}}>
      <LpMarker state={state} index={i + 1} s={state === 'todo' ? 1 : markerPop}/>
      <div style={{flex: 1, minWidth: 0}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 8}}>
          <Ic n={step.icon} size={16} color={done ? APP.mutedFg : APP.primary}/>
          <div style={{fontSize: 14, fontWeight: 600, color: done ? APP.mutedFg : APP.fg, whiteSpace: 'nowrap'}}>{step.title}</div>
        </div>
        <div style={{fontSize: 13, color: APP.mutedFg, marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}}>{meta}</div>
      </div>
      <span style={{flexShrink: 0, height: 24, padding: '0 10px', borderRadius: 999, border: `1px solid ${pill.bd}`, background: pill.bg, color: pill.fg,
        fontSize: 11, fontWeight: 600, display: 'inline-flex', alignItems: 'center'}}>{pill.label}</span>
      <Ic n="ChevronDown" size={16} color={APP.mutedFg}/>
    </div>
  );
}

function LpHero({settled, total = 6}) {
  const complete = settled >= total;
  const remaining = total - settled;
  const pct = (settled / total) * 100;
  return (
    <div style={{borderRadius: 16, border: `1px solid ${complete ? 'rgba(16,185,129,.3)' : APP.primary20}`,
      background: complete ? 'rgba(16,185,129,.05)' : APP.surface, padding: 22, display: 'flex', alignItems: 'center', gap: 16}}>
      <div style={{flex: 1, minWidth: 0}}>
        {complete ? (
          <>
            <div style={{fontSize: 15, fontWeight: 700, color: APP.fg, display: 'flex', alignItems: 'center', gap: 8}}>
              <Ic n="PartyPopper" size={16} color="#059669"/>You’re ready to sell
            </div>
            <div style={{fontSize: 13, color: APP.mutedFg, marginTop: 4}}>Every setup step is done. Start a proposal and walk a customer through it end to end.</div>
          </>
        ) : (
          <>
            <div style={{fontSize: 15, fontWeight: 700, color: APP.fg}}>{remaining} step{remaining === 1 ? '' : 's'} left before your first proposal</div>
            <div style={{fontSize: 13, color: APP.mutedFg, marginTop: 4}}>Work top to bottom — your catalog and plans are what everything else builds on.</div>
          </>
        )}
        <div style={{marginTop: 16, display: 'flex', alignItems: 'center', gap: 12}}>
          <div style={{height: 8, flex: 1, borderRadius: 999, background: APP.muted, overflow: 'hidden'}}>
            <div style={{height: '100%', width: `${pct}%`, borderRadius: 999, background: complete ? APP.emerald : APP.primary}}/>
          </div>
          <span style={{fontSize: 12.5, fontWeight: 600, color: APP.mutedFg, fontVariantNumeric: 'tabular-nums'}}>{Math.round(settled)}/{total}</span>
        </div>
      </div>
      <div style={{height: 40, padding: '0 16px', borderRadius: 12, background: APP.primary, color: '#fff', fontSize: 13, fontWeight: 600,
        display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0}}>
        {complete ? <>New Proposal <Ic n="ArrowRight" size={14}/></> : <><Ic n="CalendarDays" size={14}/>Book an Onboarding Call</>}
      </div>
    </div>
  );
}

/** Settled count that ticks up at the given moments. */
const settledAt = (t, base, ticks) => base + ticks.filter((at) => t >= at).length;

function OnboardingBeat({beat, t}) {
  const W = 500, S = 1.42;
  if (beat === 0) {
    return (
      <>
        <ProductBleed p={WI_P.wwhs} side="right" t={t}/>
        <AudiencePill label="Owners" side="left"/>
        <div style={{position: 'absolute', left: 40, top: 92}}>
          <Scaled s={S} width={W}>
            <div style={rise(t, 80)}>
              <div style={{fontSize: 24, fontWeight: 700, letterSpacing: '-0.025em', color: APP.primary, display: 'flex', alignItems: 'center', gap: 8}}>
                <Ic n="Rocket" size={24}/>Launchpad
              </div>
              <div style={{fontSize: 14, color: APP.mutedFg, marginTop: 2}}>Six steps to a proposal wizard your reps can close deals with.</div>
            </div>
            <div style={{...rise(t, 300), marginTop: 22}}><LpHero settled={0}/></div>
            <div style={{marginTop: 12, display: 'flex', flexDirection: 'column', gap: 12}}>
              {[0, 1].map((i) => <div key={i} style={rise(t, 700 + i * 260)}><LpStepCard i={i} state="todo"/></div>)}
            </div>
          </Scaled>
        </div>
      </>
    );
  }
  if (beat === 1) {
    // Catalog + maintenance plan. The four photos are furniture on the canvas, counting the
    // catalog up to "4 active products" the way the meta line does.
    const photos = [WI_P.wwhs, WI_P.evolve, WI_P.vortex, WI_P.croPro];
    const catDone = t >= 2000, planDone = t >= 2900;
    return (
      <>
        <ProductBleed p={WI_P.croPro} side="left" t={t} height={520} inset={-60}/>
        <AudiencePill label="Owners" side="right"/>
        <div style={{position: 'absolute', right: 40, top: 96, display: 'flex', gap: 14}}>
          {photos.map((p, i) => {
            const s = pop(t, 350 + i * 300);
            return (
              <div key={p.name} style={{width: 92, height: 112, borderRadius: 14, background: '#fff', boxShadow: APP.md,
                display: 'flex', alignItems: 'center', justifyContent: 'center', transform: `scale(${s})`, opacity: Math.min(1, s)}}>
                <img loading="lazy" src={p.img} alt="" style={{maxHeight: 96, maxWidth: 80}}/>
              </div>
            );
          })}
        </div>
        <div style={{position: 'absolute', right: 40, top: 236}}>
          <Scaled s={S} origin="top right" width={W}>
            <LpHero settled={settledAt(t, 0, [2000, 2900])}/>
            <div style={{marginTop: 12, display: 'flex', flexDirection: 'column', gap: 12}}>
              <LpStepCard i={0} state={catDone ? 'complete' : 'todo'} markerPop={pop(t, 2000)}/>
              <LpStepCard i={1} state={planDone ? 'complete' : 'todo'} markerPop={pop(t, 2900)}/>
            </div>
          </Scaled>
        </div>
      </>
    );
  }
  if (beat === 2) {
    const deckDone = t >= 1300, agreementDone = t >= 2300;
    return (
      <>
        <ProductBleed p={WI_P.vortex} side="right" t={t}/>
        <AudiencePill label="Owners" side="left"/>
        <div style={{position: 'absolute', left: 40, top: 150}}>
          <Scaled s={S} width={W}>
            <LpHero settled={settledAt(t, 2, [1300, 2300])}/>
            <div style={{marginTop: 12, display: 'flex', flexDirection: 'column', gap: 12}}>
              <LpStepCard i={2} state={deckDone ? 'complete' : 'todo'} markerPop={pop(t, 1300)}/>
              <LpStepCard i={3} state={agreementDone ? 'complete' : 'todo'} markerPop={pop(t, 2300)}/>
            </div>
          </Scaled>
        </div>
      </>
    );
  }
  const stripe = t >= 1300, fin = t >= 2300;
  return (
    <>
      <ProductBleed p={WI_P.evolve} side="left" t={t} height={560} inset={-80}/>
      <AudiencePill label="Owners" side="right"/>
      <div style={{position: 'absolute', right: 40, top: 96}}>
        <Scaled s={S} origin="top right" width={W}>
          <div style={{transform: `scale(${t >= 2300 ? lerp(0.97, 1, pop(t, 2300)) : 1})`, transformOrigin: 'center'}}>
            <LpHero settled={settledAt(t, 4, [1300, 2300])}/>
          </div>
          <div style={{marginTop: 12, display: 'flex', flexDirection: 'column', gap: 12}}>
            <LpStepCard i={3} state="complete"/>
            <LpStepCard i={4} state={stripe ? 'complete' : 'todo'} markerPop={pop(t, 1300)}/>
            <LpStepCard i={5} state={fin ? 'complete' : 'todo'} markerPop={pop(t, 2300)}/>
          </div>
        </Scaled>
      </div>
    </>
  );
}

/* ═════════════════════ 2 · PRICING CONTROL ═════════════════════
 * RedLineEditorCard ← src/components/settings/ProductCatalogCard.tsx (Red Line card)
 * RepPriceCard / locked row ← src/components/settings/RepProductPricingCard.tsx
 * Error string ← src/lib/repPricing.ts → repPriceError()
 */
const RL_ERROR = `Can't be below the ${usd0(WI_RED_LINE)} red line.`;
const RL_NOTE = `Red line ${usd2(WI_RED_LINE)}. You can't price below this.`;

function Caret({h = 22, w = 2, on = true}) {
  return on ? <span style={{display: 'inline-block', width: w, height: h, background: APP.primary, marginLeft: 2}}/> : null;
}
const blink = (t) => Math.floor(t / 420) % 2 === 0;

function RedLineEditorCard({value, caret}) {
  return (
    <div style={{...cardBase, padding: 22, width: 470}}>
      <div style={{display: 'flex', alignItems: 'center', gap: 9}}>
        <Ic n="ArrowDownToLine" size={20} color={APP.primary} sw={2.2}/>
        <span style={{fontSize: 18, fontWeight: 600, color: APP.fg}}>Red Line</span>
        <span style={{fontSize: 13, color: APP.mutedFg}}>(optional)</span>
        <span style={{marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 500, color: APP.mutedFg}}>
          <Ic n="EyeOff" size={13} color={APP.mutedFg}/>Admins &amp; managers only
        </span>
      </div>
      <div style={{fontSize: 13.5, color: APP.mutedFg, marginTop: 8, lineHeight: 1.4}}>
        The lowest retail price a rep can set for this product. Leave blank to keep a fixed price reps can't change.
      </div>
      <div style={{marginTop: 18, width: 250}}>
        <div style={{fontSize: 13, fontWeight: 500, color: APP.fg, marginBottom: 7}}>Red Line (USD)</div>
        <div style={{height: 42, borderRadius: 10, border: `1px solid ${caret ? APP.primary : APP.border}`, boxShadow: caret ? `0 0 0 3px ${APP.primary10}` : 'none',
          display: 'flex', alignItems: 'center', paddingLeft: 12, gap: 3}}>
          <span style={{fontSize: 16, color: APP.mutedFg}}>$</span>
          <span style={{fontSize: 16, fontWeight: 500, color: value ? APP.fg : APP.mutedFg, fontVariantNumeric: 'tabular-nums'}}>{value || 'None'}</span>
          <Caret h={18} on={caret}/>
        </div>
      </div>
    </div>
  );
}

function RepPriceCard({value, note, error, showSave, savePressed, badge = 0, caret, dx = 0}) {
  return (
    <div style={{width: 560, background: APP.card, borderRadius: 22, boxShadow: APP.lg, padding: '28px 30px 26px', position: 'relative', transform: `translateX(${dx}px)`}}>
      {badge > 0 && (
        <div style={{position: 'absolute', top: 24, right: 30, padding: '6px 16px', borderRadius: 999, background: APP.primary10, color: APP.primary,
          fontSize: 17, fontWeight: 600, transform: `scale(${badge})`}}>Your price</div>
      )}
      <div style={{fontSize: 21, color: APP.fg, fontWeight: 500, marginBottom: 12}}>Your retail price</div>
      <div style={{display: 'flex', gap: 12}}>
        <div style={{flex: 1, height: 66, borderRadius: 14, border: `${error ? 3 : 1}px solid ${error ? APP.destructive : APP.border}`,
          boxShadow: error ? '0 0 0 5px hsla(0, 75%, 55%, 0.14)' : 'none', display: 'flex', alignItems: 'center', paddingLeft: 20, gap: 6}}>
          <span style={{fontSize: 27, color: APP.mutedFg}}>$</span>
          <span style={{fontSize: 32, fontWeight: 600, color: APP.fg, fontVariantNumeric: 'tabular-nums'}}>{value}</span>
          <Caret h={34} w={3} on={caret}/>
        </div>
        {showSave && (
          <div style={{height: 66, padding: '0 28px', borderRadius: 14, background: APP.primary, color: '#fff', display: 'flex', alignItems: 'center',
            fontSize: 22, fontWeight: 600, transform: `scale(${savePressed ? 0.96 : 1})`}}>Save</div>
        )}
      </div>
      <div style={{marginTop: 14, fontSize: 19, lineHeight: 1.3, color: error ? APP.destructive : APP.mutedFg, fontWeight: error ? 700 : 400}}>{note}</div>
    </div>
  );
}

function LockedRow({p, wiggle = 0}) {
  return (
    <div style={{...cardBase, width: 560, padding: '20px 24px', display: 'flex', gap: 24, alignItems: 'flex-start'}}>
      <div style={{display: 'flex', alignItems: 'center', gap: 14, flex: 1, minWidth: 0}}>
        <div style={{width: 64, height: 64, borderRadius: 10, border: `1px solid ${APP.border60}`, background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0}}>
          <img loading="lazy" src={p.img} alt="" style={{maxHeight: 56, maxWidth: 56}}/>
        </div>
        <div style={{minWidth: 0}}>
          <div style={{fontSize: 17, fontWeight: 600, color: APP.fg}}>{p.name}</div>
          <div style={{fontSize: 14, color: APP.mutedFg, marginTop: 3}}>{p.category}</div>
        </div>
      </div>
      <div style={{width: 236, flexShrink: 0}}>
        <div style={{fontSize: 14, fontWeight: 500, color: APP.fg, marginBottom: 4}}>Retail price</div>
        <div style={{display: 'flex', alignItems: 'center', gap: 7, height: 30, fontSize: 18, fontWeight: 600, color: APP.fg, fontVariantNumeric: 'tabular-nums'}}>
          {usd2(p.retail)}
          <span style={{display: 'inline-flex', transform: `rotate(${wiggle}deg)`}}><Ic n="Lock" size={15} color={APP.mutedFg}/></span>
        </div>
        <div style={{fontSize: 13.5, lineHeight: 1.3, color: APP.mutedFg, marginTop: 2}}>Fixed price. Your admin hasn't set a red line on this product.</div>
      </div>
    </div>
  );
}

function PricingBeat({beat, t}) {
  if (beat === 0) {
    const v = typed('4600', t, 1100, 170);
    const shown = v.length === 4 ? '4,600' : v;
    return (
      <>
        <ProductBleed p={WI_P.wwhs} side="right" t={t}/>
        <AudiencePill label="Owners & Managers" side="left"/>
        <div style={{position: 'absolute', left: 50, top: 108, width: 520, ...rise(t, 80)}}>
          <div style={{fontSize: 13, fontWeight: 600, letterSpacing: '.08em', textTransform: 'uppercase', color: APP.mutedFg}}>{WI_P.wwhs.name}</div>
          <div style={{fontSize: 30, fontWeight: 700, color: APP.fg, letterSpacing: '-0.02em', marginTop: 4, fontVariantNumeric: 'tabular-nums'}}>{usd2(WI_P.wwhs.retail)} <span style={{fontSize: 16, fontWeight: 500, color: APP.mutedFg}}>retail</span></div>
        </div>
        <div style={{position: 'absolute', left: 36, top: 210, ...rise(t, 350)}}>
          <Scaled s={1.42} width={470}><RedLineEditorCard value={shown} caret={t > 700 && t < 3200 && blink(t)}/></Scaled>
        </div>
      </>
    );
  }
  if (beat === 1) {
    const v = typed('4200', t, 600, 170);
    const shown = v.length === 4 ? '4,200' : v;
    const rejected = t >= 1900;
    const pt = pointer(t, [560, 640], [760, 452], 1100, 600, 1760);
    return (
      <>
        <ProductBleed p={WI_P.wwhs} side="left" t={t} height={560} inset={-110}/>
        <AudiencePill label="Sales Reps" side="right"/>
        <div style={{position: 'absolute', right: 44, top: 108, width: 560, textAlign: 'right', ...rise(t, 60)}}>
          <div style={{fontSize: 13, fontWeight: 600, letterSpacing: '.08em', textTransform: 'uppercase', color: APP.mutedFg}}>{WI_P.wwhs.name}</div>
        </div>
        <div style={{position: 'absolute', right: 44, top: 330, ...rise(t, 150)}}>
          <RepPriceCard value={shown} caret={!rejected && blink(t)} showSave={t >= 600} savePressed={pt.down}
            error={rejected} note={rejected ? RL_ERROR : RL_NOTE} dx={shake(t, 1900)}/>
        </div>
        {t < 2600 && <Cursor x={pt.x} y={pt.y} down={pt.down}/>}
      </>
    );
  }
  if (beat === 2) {
    const v = typed('5299', t, 500, 170);
    const shown = v.length === 4 ? '5,299' : v;
    const saved = t >= 1900;
    const pt = pointer(t, [520, 640], [690, 350], 1000, 600, 1760);
    return (
      <>
        <ProductBleed p={WI_P.wwhs} side="right" t={t}/>
        <AudiencePill label="Sales Reps" side="left"/>
        <div style={{position: 'absolute', left: 44, top: 108, width: 560, ...rise(t, 60)}}>
          <div style={{fontSize: 13, fontWeight: 600, letterSpacing: '.08em', textTransform: 'uppercase', color: APP.mutedFg}}>{WI_P.wwhs.name}</div>
        </div>
        <div style={{position: 'absolute', left: 44, top: 250, ...rise(t, 150)}}>
          <RepPriceCard value={shown} caret={!saved && blink(t)} showSave={!saved} savePressed={pt.down}
            note={RL_NOTE} badge={saved ? pop(t, 1900) : 0}/>
        </div>
        {t < 2500 && <Cursor x={pt.x} y={pt.y} down={pt.down}/>}
      </>
    );
  }
  const pt = pointer(t, [300, 660], [800, 330], 700, 700, 1500);
  const wig = t >= 1500 && t < 2100 ? Math.sin(prog(t, 1500, 600) * Math.PI * 5) * 14 * (1 - prog(t, 1500, 600)) : 0;
  return (
    <>
      <ProductBleed p={WI_P.croPro} side="left" t={t} height={520} inset={-90}/>
      <AudiencePill label="Sales Reps" side="right"/>
      <div style={{position: 'absolute', right: 36, top: 220, ...rise(t, 100)}}>
        <Scaled s={1.26} origin="top right" width={560}><LockedRow p={WI_P.croPro} wiggle={wig}/></Scaled>
      </div>
      {t < 2800 && <Cursor x={pt.x} y={pt.y} down={pt.down}/>}
    </>
  );
}

/* ═════════════════════ 3 · IN-HOME PRESENTATION ═════════════════════
 * Water Test ← src/components/proposal/wizard/WaterTestStep.tsx (Exact Values mode)
 * Buildout ← ProductSelectionStep.tsx (horizontal card, Selected chips, summary)
 * Maintenance ← MaintenanceStep.tsx (Covered by this plan / Plan total)
 * Value ← ValueProjectionChart.tsx + src/lib/valueProjection.ts (linear model)
 */
/** NewProposal.tsx → the wizard card's CardTitle + CardDescription (BASE_STEP_META). */
function StepHeader({title, description}) {
  return (
    <div style={{marginBottom: 20}}>
      <div style={{fontSize: 22, fontWeight: 600, letterSpacing: '-0.015em', color: APP.fg, lineHeight: 1}}>{title}</div>
      <div style={{fontSize: 13.5, color: APP.mutedFg, marginTop: 7}}>{description}</div>
    </div>
  );
}
const wizardCard = {background: APP.card, borderRadius: 12, boxShadow: APP.soft, padding: 24};

/* The public report the app's own tap-water-report edge function returns for ZIP 55449
 * (Blaine, MN — Commers Water's home market), fetched 2026-09-24. EPA SDWIS + UCMR 5,
 * USGS/EPA Water Quality Portal. */
const AREA = {
  zip: '55449', utilityName: 'Blaine', utilityCity: 'Blaine', populationServed: 70220, source: 'groundwater',
  hardness: {gpg: 16, mgL: 274, band: 'very hard', county: 'Anoka County', samples: 38},
  detected: [
    {label: 'PFBA', value: '25.2 ppt', benchmark: null},
    {label: 'Lead', value: '0 ppb', benchmark: 'EPA action level 15 ppb', zeroGoal: true},
  ],
};

/* WaterTestStep.tsx today: the ZIP's public report (AreaWaterPreview → AreaWaterStep) always
 * shows; "+ Log water test" opens a sheet, and the saved readings sit above the report as
 * tiles, with the tap hardness set against the area's on the hardness card. Like the app,
 * no "not detected" tallies. Colours are AreaWaterStep's own hexes. */
const WS = {ink: '#0f1c2e', body: '#4b5b72', faint: '#8592a6', navy: '#05418a', line: '#e6e8ec', red: '#b42318', redBg: '#fdecec', green: '#157f3d', greenBg: '#e9f8ef'};
const WS_CARD = {background: '#fff', border: `1px solid ${WS.line}`, borderRadius: 14, boxShadow: '0 1px 3px rgba(15,26,46,.06)'};
const WS_EYEBROW = {fontSize: 10.5, fontWeight: 600, letterSpacing: '.06em', textTransform: 'uppercase'};
const WT_READINGS = [
  {label: 'Hardness', value: '18', unit: 'gpg', needs: true},
  {label: 'Iron', value: '0.4', unit: 'ppm', needs: true},
  {label: 'TDS', value: '350', unit: 'ppm', needs: false},
];
const HARD_BANDS = [['soft', '#cde9d6'], ['moderately hard', '#dce6f2'], ['hard', '#f6d9a8'], ['very hard', '#e9a3a3']];
const WT_PRESS = 1450;              // "+ Log water test" tapped
const WT_TILES = 1750;              // in-home tiles start landing

function Shimmer({w, h = 12, r = 6, style}) {
  return <div style={{width: w, height: h, borderRadius: r, background: 'linear-gradient(90deg, #eef0f3 0%, #f7f8fa 50%, #eef0f3 100%)', ...style}}/>;
}

function WaterStepCard({t}) {
  const loaded = t >= 520;
  const logged = t >= WT_PRESS + 120;
  const open = easeInOut(prog(t, WT_PRESS + 120, 420));     // in-home block grows in
  const pt = pointer(t, [400, 210], [436, 52], 650, 650, WT_PRESS);
  const r = AREA.hardness;
  return (
    <div style={{...cardBase, padding: '18px 20px', width: 520, position: 'relative', fontFamily: APP.font}}>
      <div style={{...WS_EYEBROW, display: 'flex', alignItems: 'center', gap: 6, color: WS.navy}}>
        <Ic n="MapPin" size={12} sw={1.75}/>Water test · ZIP {AREA.zip}
      </div>
      <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 6}}>
        <div style={{fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em', color: WS.ink}}>
          {logged ? 'Sarah’s water test results' : 'What’s in your area’s water'}
        </div>
        <div style={{display: 'inline-flex', alignItems: 'center', gap: 6, height: 34, padding: '0 13px', borderRadius: 10, flexShrink: 0,
          border: `1.5px solid ${WS.navy}`, color: WS.navy, background: t >= WT_PRESS && t < WT_PRESS + 180 ? '#eef4fc' : '#fff',
          fontSize: 13, fontWeight: 600, transform: `scale(${t >= WT_PRESS && t < WT_PRESS + 160 ? 0.96 : 1})`}}>
          <Ic n={logged ? 'PenLine' : 'Plus'} size={14} sw={logged ? 1.75 : 2}/>{logged ? 'Edit readings' : 'Log water test'}
        </div>
      </div>

      {/* Your in-home test — the readings the rep just logged. */}
      <div style={{height: open * 104, overflow: 'hidden'}}>
        <div style={{paddingTop: 12}}>
          <div style={{...WS_EYEBROW, display: 'flex', alignItems: 'center', gap: 6, color: WS.navy}}>
            <Ic n="FlaskConical" size={13} sw={1.75}/>Your in-home test
            <span style={{textTransform: 'none', letterSpacing: 0, fontWeight: 500, color: WS.body, fontSize: 12, opacity: prog(t, WT_TILES + 900, 300)}}>· 2 need treatment · 1 within range</span>
          </div>
          <div style={{display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginTop: 8}}>
            {WT_READINGS.map((x, i) => {
              const at = WT_TILES + i * 260;
              return (
                <div key={x.label} style={{...WS_CARD, position: 'relative', overflow: 'hidden', padding: '8px 10px 9px 13px',
                  transform: `scale(${lerp(0.9, 1, Math.min(1, pop(t, at, 380)))})`, opacity: prog(t, at, 160)}}>
                  <span style={{position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, background: x.needs ? '#dc2626' : '#16a34a'}}/>
                  <div style={{fontSize: 12, fontWeight: 500, color: WS.body}}>{x.label}</div>
                  <div style={{display: 'flex', alignItems: 'baseline', gap: 4, marginTop: 2}}>
                    <span style={{fontSize: 19, fontWeight: 700, color: WS.ink, fontVariantNumeric: 'tabular-nums'}}>{x.value}</span>
                    <span style={{fontSize: 11.5, fontWeight: 600, color: WS.body}}>{x.unit}</span>
                  </div>
                  <span style={{display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 3, padding: '2px 7px', borderRadius: 999, fontSize: 10.5, fontWeight: 600,
                    background: x.needs ? WS.redBg : WS.greenBg, color: x.needs ? WS.red : WS.green, transform: `scale(${pop(t, at + 220, 360)})`, transformOrigin: 'left center'}}>
                    <Ic n={x.needs ? 'AlertTriangle' : 'Check'} size={11} sw={1.75}/>{x.needs ? 'Needs treatment' : 'Within range'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div style={{...WS_EYEBROW, color: WS.faint, marginTop: lerp(12, 12, open), height: open * 14, overflow: 'hidden', opacity: open}}>{logged ? 'Your area’s water' : ''}</div>

      {/* The ZIP's public report: ready before any test is run. */}
      {!loaded ? (
        <div style={{marginTop: 4}}>
          <div style={{...WS_CARD, padding: 14, display: 'flex', gap: 12, alignItems: 'center'}}>
            <Shimmer w={36} h={36} r={10}/><div style={{flex: 1}}><Shimmer w="40%" h={9}/><Shimmer w="70%" style={{marginTop: 8}}/></div>
          </div>
          <div style={{...WS_CARD, padding: 14, marginTop: 10}}><Shimmer w="30%"/><Shimmer w="55%" h={26} style={{marginTop: 10}}/><Shimmer w="100%" h={8} style={{marginTop: 12}}/></div>
        </div>
      ) : (
        <div style={{marginTop: 4}}>
          <div style={{...WS_CARD, padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 12, ...rise(t, 520, 10, 360)}}>
            <span style={{width: 36, height: 36, borderRadius: 10, background: '#ebf2fc', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0}}>
              <Ic n="Building2" size={18} color={WS.navy} sw={1.75}/>
            </span>
            <div style={{minWidth: 0}}>
              <div style={{...WS_EYEBROW, color: WS.faint}}>Your water utility</div>
              <div style={{fontSize: 14, color: WS.body, marginTop: 2}}><span style={{fontWeight: 600, color: WS.ink}}>{AREA.utilityName}</span> · serving {AREA.populationServed.toLocaleString()} people · {AREA.source}</div>
              <div style={{fontSize: 12, color: WS.body, marginTop: 3, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap'}}>
                Detected:{AREA.detected.map((c) => (
                  <span key={c.label} style={{display: 'inline-flex', gap: 4, padding: '1px 8px', borderRadius: 999, background: '#eef0f3'}}>
                    <span style={{fontWeight: 600, color: WS.ink}}>{c.label}</span>{c.value}
                  </span>
                ))}
              </div>
            </div>
          </div>
          <div style={{...WS_CARD, padding: '14px 16px', marginTop: 10, display: 'flex', gap: 18, alignItems: 'center', ...rise(t, 640, 10, 360)}}>
            <div style={{flexShrink: 0}}>
              <div style={{fontSize: 12, fontWeight: 500, color: WS.body}}>Water hardness</div>
              <div style={{display: 'flex', alignItems: 'baseline', gap: 4}}>
                <span style={{fontSize: 36, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.1, color: WS.ink}}>{r.gpg}</span>
                <span style={{fontSize: 13, fontWeight: 600, color: WS.body}}>gpg</span>
              </div>
              <span style={{display: 'inline-block', marginTop: 4, padding: '3px 9px', borderRadius: 999, fontSize: 11, fontWeight: 600, background: WS.redBg, color: WS.red}}>Typically {r.band}</span>
            </div>
            <div style={{flex: 1, minWidth: 0}}>
              <div style={{fontSize: 12.5, lineHeight: 1.45, color: WS.body}}>Typically {r.band} ({r.mgL} mg/L) across {r.county}.</div>
              <div style={{display: 'flex', gap: 3, marginTop: 9, alignItems: 'center'}}>
                {HARD_BANDS.map(([b, c]) => <span key={b} style={{flex: 1, height: b === r.band ? 9 : 6, borderRadius: 999, background: c}}/>)}
              </div>
              <div style={{display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 9, padding: '4px 9px', borderRadius: 8, background: '#f4f5f7', fontSize: 11.5, color: WS.body,
                transform: `scale(${pop(t, WT_TILES + 950, 400)})`, transformOrigin: 'left center'}}>
                <Ic n="FlaskConical" size={12} sw={1.75}/>Your tap, from the in-home test: <span style={{fontWeight: 600, color: WS.ink}}>18 gpg</span>
              </div>
            </div>
          </div>
        </div>
      )}
      {t < WT_PRESS + 350 && <Cursor x={pt.x} y={pt.y} down={pt.down}/>}
    </div>
  );
}

const CAT_PILL = {
  'Softeners': {bg: '#dbeafe', fg: '#1d4ed8'},
  'Reverse Osmosis': {bg: '#cffafe', fg: '#0e7490'},
  'Filters': {bg: '#dcfce7', fg: '#15803d'},
};

function BuildoutCard({t}) {
  const p = WI_P.croPro;
  const added = t >= 1700;
  const count = added ? 2 : 1;
  const total = WI_P.wwhs.retail + (added ? p.retail : 0);
  const cat = CAT_PILL[p.category];
  return (
    <div style={{...wizardCard, width: 540}}>
      <StepHeader title="Choose Products" description="Select products/services for this customer"/>
      <div style={{fontSize: 12, fontWeight: 600, letterSpacing: '.1em', textTransform: 'uppercase', color: APP.mutedFg}}>Selected</div>
      <div style={{display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8}}>
        {[WI_P.wwhs, ...(added ? [p] : [])].map((x, i) => (
          <div key={x.name} style={{display: 'flex', alignItems: 'center', gap: 6, background: APP.primary10, border: `1px solid ${APP.primary20}`, borderRadius: 999,
            padding: '6px 6px 6px 12px', transform: `scale(${i === 1 ? pop(t, 1700) : 1})`}}>
            <span style={{fontSize: 14, fontWeight: 500, color: APP.primary}}>{x.name}</span>
            <Ic n="X" size={14} color={APP.primary}/>
          </div>
        ))}
      </div>
      <div style={{marginTop: 16, display: 'flex', gap: 20, borderRadius: 12, border: `1px solid ${APP.border}`, background: APP.card, overflow: 'hidden'}}>
        <div style={{width: 150, minHeight: 190, background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0}}>
          <img loading="lazy" src={p.img} alt="" style={{maxHeight: 170, maxWidth: 130}}/>
        </div>
        <div style={{flex: 1, padding: '20px 20px 20px 0', display: 'flex', flexDirection: 'column', justifyContent: 'space-between'}}>
          <div>
            <span style={{display: 'inline-block', fontSize: 12, fontWeight: 600, padding: '2px 10px', borderRadius: 999, background: cat.bg, color: cat.fg, marginBottom: 6}}>{p.category}</span>
            <div style={{display: 'flex', justifyContent: 'space-between', gap: 12}}>
              <div style={{fontSize: 18, fontWeight: 600, color: APP.fg, lineHeight: 1.25}}>{p.name}</div>
              <div style={{textAlign: 'right', flexShrink: 0}}>
                <div style={{fontSize: 24, fontWeight: 700, color: APP.primary, lineHeight: 1}}>{usd0(monthly(p.retail))}<span style={{fontSize: 14, fontWeight: 500, opacity: .7}}>/mo</span></div>
                <div style={{fontSize: 12, color: APP.mutedFg, marginTop: 2}}>{usd0(p.retail)} retail</div>
              </div>
            </div>
          </div>
          <div style={{marginTop: 18}}>
            <div style={{display: 'inline-flex', alignItems: 'center', gap: 6, height: 36, padding: '0 14px', borderRadius: 10, fontSize: 14, fontWeight: 500,
              background: added ? APP.primary : APP.card, color: added ? '#fff' : APP.fg, border: `1px solid ${added ? APP.primary : APP.border}`,
              transform: `scale(${t >= 1600 && t < 1760 ? 0.96 : 1})`}}>
              {added ? <><Ic n="Check" size={16}/> Added</> : 'Add to System'}
            </div>
          </div>
        </div>
      </div>
      <div style={{marginTop: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: `1px solid ${APP.border}`, paddingTop: 12}}>
        <span style={{fontSize: 14, color: APP.mutedFg}}>{count} product{count > 1 ? 's' : ''} selected</span>
        <div style={{textAlign: 'right'}}>
          <div style={{fontSize: 21, fontWeight: 700, color: APP.primary, lineHeight: 1}}>{usd0(monthly(total))}<span style={{fontSize: 14, fontWeight: 500, opacity: .7}}>/mo</span></div>
          <div style={{fontSize: 12, color: APP.mutedFg, marginTop: 2}}>{usd0(total)} retail</div>
        </div>
      </div>
    </div>
  );
}

function MaintenancePlanCard({t}) {
  const rows = [WI_P.wwhs, WI_P.croPro];
  const shownRows = rows.filter((_, i) => t >= 900 + i * 450);
  const total = shownRows.reduce((s, r) => s + r.care, 0);
  return (
    <div style={{...wizardCard, width: 560}}>
    <StepHeader title="Maintenance Package" description="Offer a recurring maintenance plan for the equipment"/>
    <div style={{borderRadius: 12, padding: 20, border: `2px solid ${APP.primary}`}}>
      <div style={{display: 'flex', alignItems: 'flex-start', gap: 12}}>
        <span style={{fontSize: 22, lineHeight: 1}}>🔧</span>
        <div style={{flex: 1}}>
          <div style={{fontSize: 16, fontWeight: 600, color: APP.fg}}>Commers Customer Care Plan</div>
          <div style={{fontSize: 12, color: APP.mutedFg, marginTop: 2, lineHeight: 1.5}}>Commers provides professional repair and replacement services for residential and commercial water treatment systems.</div>
        </div>
        <div style={{display: 'inline-flex', padding: 4, borderRadius: 12, background: APP.muted}}>
          <span style={{fontSize: 12, fontWeight: 600, padding: '6px 12px', borderRadius: 8, background: APP.card, boxShadow: APP.soft, color: APP.fg}}>Monthly</span>
        </div>
      </div>
      <div style={{marginTop: 16, borderRadius: 12, overflow: 'hidden', border: `1px solid ${APP.green200}`}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 6, padding: '8px 12px', background: APP.green50, borderBottom: `1px solid ${APP.green200}`}}>
          <Ic n="ShieldCheck" size={14} color={APP.green600}/>
          <span style={{fontSize: 12, fontWeight: 600, color: APP.green700, textTransform: 'uppercase', letterSpacing: '.03em'}}>Covered by this plan</span>
        </div>
        {rows.map((r, i) => {
          const on = t >= 900 + i * 450;
          return (
            <div key={r.name} style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', background: 'rgba(240,253,244,.3)',
              borderTop: i ? `1px solid ${APP.green100}` : 'none', ...rise(t, 900 + i * 450, 10, 360), opacity: on ? rise(t, 900 + i * 450, 10, 360).opacity : 0}}>
              <div style={{display: 'flex', alignItems: 'center', gap: 8}}>
                <Ic n="Check" size={14} color={APP.green500}/>
                <span style={{fontSize: 14, fontWeight: 500, color: APP.fg}}>{r.name}</span>
              </div>
              <div><span style={{fontSize: 14, fontWeight: 700, color: APP.fg}}>{usd2(r.care)}</span><span style={{fontSize: 12, color: APP.mutedFg}}>/mo</span></div>
            </div>
          );
        })}
        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', background: 'rgba(220,252,231,.6)', borderTop: `1px solid ${APP.green200}`}}>
          <span style={{fontSize: 12, fontWeight: 600, color: APP.green700, textTransform: 'uppercase', letterSpacing: '.03em'}}>Plan total</span>
          <div><span style={{fontSize: 20, fontWeight: 700, color: APP.fg, fontVariantNumeric: 'tabular-nums'}}>{usd2(total)}</span><span style={{fontSize: 12, color: APP.mutedFg}}>/mo</span></div>
        </div>
      </div>
    </div>
    </div>
  );
}

/* The homeowner's spending today is the example customer's own input (Step 6 "Current
 * Spending", rep-editable); the system side is Commers' real price + care plan + term. */
const VP_CURRENT = 150;
const VP_SYSTEM = WI_P.wwhs.retail + WI_P.croPro.retail;
const VP_MAINT = WI_P.wwhs.care + WI_P.croPro.care;
const VP_EQUIP_MO = monthly(VP_SYSTEM);
const vpCost = {
  current: (m) => VP_CURRENT * m,
  purchase: (m) => VP_SYSTEM + VP_MAINT * m,
  finance: (m) => VP_EQUIP_MO * Math.min(m, WI_FIN.months) + VP_MAINT * m,
};
const VP_SAVINGS = Math.max(vpCost.current(240) - vpCost.purchase(240), vpCost.current(240) - vpCost.finance(240));
const VP_COLORS = {current: '#eb6834', purchase: '#eda100', finance: '#2a78d6'};

function ValueCard({t}) {
  const W = 480, H = 150, years = 15, maxY = 30000;
  const x = (m) => 40 + (m / (years * 12)) * (W - 52);
  const y = (v) => 10 + (1 - v / maxY) * (H - 34);
  const draw = easeInOut(prog(t, 1000, 2000));
  const path = (fn) => {
    const pts = [];
    const last = Math.round(years * 12 * draw);
    for (let m = 0; m <= last; m += 3) pts.push(`${pts.length ? 'L' : 'M'}${x(m).toFixed(1)},${y(fn(m)).toFixed(1)}`);
    return pts.join(' ');
  };
  const savings = VP_SAVINGS * easeOut(prog(t, 300, 1400));
  return (
    <div style={{...wizardCard, width: 560}}>
      <StepHeader title="Value Comparison" description="Compare current spending vs. financing and rental options"/>
      <div style={{...cardBase, borderRadius: 16, border: `1px solid ${APP.border}`, boxShadow: 'none', padding: 16, textAlign: 'center'}}>
        <div style={{fontSize: 12, fontWeight: 500, letterSpacing: '.04em', textTransform: 'uppercase', color: APP.mutedFg}}>Best net savings over 20 years</div>
        <div style={{fontSize: 36, fontWeight: 700, color: APP.fg, marginTop: 4, fontVariantNumeric: 'tabular-nums'}}>{usd0(savings)}</div>
        <div style={{fontSize: 12, color: APP.mutedFg, marginTop: 2}}>vs. {usd0(vpCost.current(240))} spent doing nothing</div>
      </div>
      <div style={{...cardBase, borderRadius: 16, border: `1px solid ${APP.border}`, boxShadow: 'none', padding: 16, marginTop: 14}}>
        <div style={{fontSize: 14, fontWeight: 600, color: APP.fg}}>Cumulative cost, first 15 years</div>
        <div style={{fontSize: 12, color: APP.mutedFg, marginBottom: 6}}>Each dot marks the break-even point — where the system has paid for itself.</div>
        <svg width={W} height={H} style={{display: 'block'}}>
          {[0, 10000, 20000, 30000].map((v) => (
            <g key={v}>
              <line x1={40} x2={W - 12} y1={y(v)} y2={y(v)} stroke={APP.border} strokeDasharray="3 3"/>
              <text x={34} y={y(v) + 4} fontSize="11" textAnchor="end" fill={APP.mutedFg}>{v ? `$${v / 1000}k` : '$0'}</text>
            </g>
          ))}
          {[0, 5, 10, 15].map((yr) => (
            <text key={yr} x={x(yr * 12)} y={H - 4} fontSize="11" textAnchor="middle" fill={APP.mutedFg}>{yr ? `Yr ${yr}` : 'Today'}</text>
          ))}
          {['current', 'purchase', 'finance'].map((k) => (
            <path key={k} d={path(vpCost[k])} fill="none" stroke={VP_COLORS[k]} strokeWidth="2.5" strokeLinejoin="round"/>
          ))}
          {['purchase', 'finance'].map((k) => {
            let be = null;
            for (let m = 1; m <= years * 12; m++) if (vpCost.current(m) >= vpCost[k](m)) { be = m; break; }
            if (!be || be > years * 12 * draw) return null;
            return <circle key={k} cx={x(be)} cy={y(vpCost[k](be))} r={5 * pop(t, 1000 + (be / (years * 12)) * 2000)} fill={VP_COLORS[k]} stroke="#fff" strokeWidth="2"/>;
          })}
        </svg>
        <div style={{display: 'flex', justifyContent: 'center', gap: 16, marginTop: 6}}>
          {[['current', 'Current Spending'], ['purchase', 'Pay In Full'], ['finance', 'Finance Plan']].map(([k, l]) => (
            <span key={k} style={{display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: APP.fg}}>
              <span style={{width: 10, height: 10, borderRadius: 2, background: VP_COLORS[k]}}/>{l}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function PresentationBeat({beat, t}) {
  if (beat === 0) return (
    <>
      <ProductBleed p={WI_P.wwhs} side="right" t={t}/>
      <AudiencePill label="Sales Reps" side="left"/>
      <div style={{position: 'absolute', left: 36, top: 104, ...rise(t, 80)}}><Scaled s={1.36} width={520}><WaterStepCard t={t}/></Scaled></div>
    </>
  );
  if (beat === 1) return (
    <>
      <ProductBleed p={WI_P.wwhs} side="left" t={t} height={540} inset={-120}/>
      <AudiencePill label="Sales Reps" side="right"/>
      <div style={{position: 'absolute', right: 30, top: 84, ...rise(t, 80)}}><Scaled s={1.26} origin="top right" width={540}><BuildoutCard t={t}/></Scaled></div>
      {t < 2400 && (() => { const pt = pointer(t, [520, 690], [398, 540], 700, 700, 1600); return <Cursor x={pt.x} y={pt.y} down={pt.down}/>; })()}
    </>
  );
  if (beat === 2) return (
    <>
      <ProductBleed p={WI_P.croPro} side="right" t={t} height={520} inset={-70}/>
      <AudiencePill label="Sales Reps" side="left"/>
      <div style={{position: 'absolute', left: 36, top: 110, ...rise(t, 80)}}><Scaled s={1.3} width={560}><MaintenancePlanCard t={t}/></Scaled></div>
    </>
  );
  return (
    <>
      <ProductBleed p={WI_P.wwhs} side="left" t={t} height={520} inset={-150}/>
      <AudiencePill label="Sales Reps & Homeowners" side="right"/>
      <div style={{position: 'absolute', right: 30, top: 88, ...rise(t, 80)}}><Scaled s={1.16} origin="top right" width={560}><ValueCard t={t}/></Scaled></div>
    </>
  );
}

/* ═════════════════════ 4 · VIRTUAL SALES ═════════════════════
 * Share menu + toast ← src/pages/ProposalProfile.tsx (handleEmailJourney strings)
 * Water ← src/components/journey/WaterStep.tsx
 * Option card ← src/components/journey/OptionsStep.tsx
 * Updates ← src/components/dashboard/UpdatesCard.tsx; messages from
 *   guided-proposal-checkout and _shared/dealClosed.ts
 */
function ShareMenu({focused, t0}) {
  const items = [['copy', 'Copy', 'Copy customer link'], ['email', 'Mail', 'Email to customer'], ['preview', 'ExternalLink', 'Preview as customer']];
  const s = lerp(0.95, 1, easeOut(prog(t0, 0, 200)));
  return (
    <div style={{width: 288, display: 'flex', flexDirection: 'column', alignItems: 'flex-end'}}>
      <div style={{height: 32, display: 'inline-flex', alignItems: 'center', gap: 6, padding: '0 14px', borderRadius: 12, border: `2px solid ${APP.primary}`,
        color: APP.primary, background: 'hsla(213, 93%, 28%, 0.06)', fontSize: 13, fontWeight: 500}}>
        <Ic n="Share2" size={14}/>Share<Ic n="ChevronDown" size={14} style={{opacity: .6}}/>
      </div>
      <div style={{marginTop: 4, width: 288, padding: 4, borderRadius: 12, border: `1px solid ${APP.border}`, background: APP.card, boxShadow: APP.md,
        transform: `scale(${s})`, transformOrigin: 'top right', opacity: prog(t0, 0, 150)}}>
        <div style={{padding: '6px 8px', fontSize: 11, fontWeight: 500, textTransform: 'uppercase', letterSpacing: '.05em', color: APP.mutedFg}}>Customer journey</div>
        {items.map(([id, icon, label]) => (
          <div key={id} style={{display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px', borderRadius: 4, fontSize: 14,
            background: focused === id ? APP.primary : 'transparent', color: focused === id ? '#fff' : APP.fg}}>
            <Ic n={icon} size={16}/>{label}
          </div>
        ))}
        <p style={{margin: 0, padding: '4px 8px 6px', fontSize: 11, lineHeight: 1.6, color: APP.mutedFg}}>
          One page with their details, system, plan and agreement to sign. Sections with no data are skipped.
        </p>
      </div>
    </div>
  );
}

function SentToast() {
  return (
    <div style={{width: 356, padding: '22px 30px 22px 22px', borderRadius: 10, border: `1px solid ${APP.border}`, background: APP.bg, color: APP.fg, boxShadow: APP.lg}}>
      <div style={{fontSize: 14, fontWeight: 600}}>Customer link sent</div>
      <div style={{fontSize: 14, opacity: .9, marginTop: 2}}>Emailed to sarah@example.com.</div>
    </div>
  );
}

function JourneyHeader({icon, eyebrow, title, intro}) {
  return (
    <div>
      <div style={{display: 'flex', alignItems: 'center', gap: 8, color: APP.primary}}>
        <Ic n={icon} size={14}/><span style={{fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.05em'}}>{eyebrow}</span>
      </div>
      <div style={{fontSize: 23, fontWeight: 700, letterSpacing: '-0.025em', color: APP.fg, marginTop: 8, lineHeight: 1.2}}>{title}</div>
      {intro && <div style={{fontSize: 13.5, lineHeight: 1.55, color: APP.mutedFg, marginTop: 8}}>{intro}</div>}
    </div>
  );
}

const WATER_READINGS = [
  {label: 'Hardness', value: '18 Grains', fail: true},
  {label: 'Iron', value: '0.4 ppm', fail: true},
  {label: 'TDS', value: '350 ppm', fail: false},
  {label: 'Chlorine', value: '1.5 ppm', fail: false},
];

function AreaWaterJourney() {
  const card = {background: APP.card, borderRadius: 12, border: `1px solid ${APP.border60}`, boxShadow: APP.soft, padding: 16, marginTop: 14};
  return (
    <>
      <JourneyHeader icon="Droplets" eyebrow="Step two" title="What's in your water"
        intro="We looked up the public testing records for your water utility, along with typical water hardness where you live."/>
      <div style={card}>
        <div style={{fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.05em', color: APP.primary}}>Your water utility</div>
        <div style={{fontSize: 17, fontWeight: 600, color: APP.fg, marginTop: 6}}>{AREA.utilityName}</div>
        <div style={{fontSize: 13, color: APP.mutedFg, marginTop: 2}}>{AREA.utilityCity} · serving {AREA.populationServed.toLocaleString()} people · {AREA.source}</div>
      </div>
      <div style={card}>
        <div style={{display: 'flex', alignItems: 'baseline', justifyContent: 'space-between'}}>
          <div style={{fontSize: 14.5, fontWeight: 500, color: APP.fg}}>Water hardness</div>
          <div style={{fontSize: 23, fontWeight: 700, color: APP.destructive, fontVariantNumeric: 'tabular-nums'}}>{AREA.hardness.gpg} <span style={{fontSize: 13, fontWeight: 600}}>gpg</span></div>
        </div>
        <div style={{fontSize: 13, color: APP.mutedFg, marginTop: 4, lineHeight: 1.5}}>
          Typically <span style={{fontWeight: 500, color: APP.fg}}>{AREA.hardness.band}</span> ({AREA.hardness.mgL} mg/L) across {AREA.hardness.county}, from {AREA.hardness.samples} measurements.
        </div>
        <div style={{fontSize: 13.5, color: APP.mutedFg, marginTop: 10, lineHeight: 1.55}}>
          Hard water is what leaves scale in your water heater, spots on glassware and stiffness in laundry. It is also the easiest thing on this page to fix.
        </div>
      </div>
      <div style={card}>
        <div style={{fontSize: 14.5, fontWeight: 500, color: APP.fg}}>Detected in your utility’s testing</div>
        {AREA.detected.map((c, i) => (
          <div key={c.label} style={{padding: '12px 0', borderTop: i ? `1px solid ${APP.border60}` : 'none'}}>
            <div style={{display: 'flex', justifyContent: 'space-between', gap: 12}}>
              <div>
                <div style={{fontSize: 14, fontWeight: 500, color: APP.fg}}>{c.label}</div>
                <div style={{fontSize: 12.5, color: APP.mutedFg}}>{c.value}{c.benchmark ? ` · ${c.benchmark}` : ''}</div>
              </div>
              <span style={{alignSelf: 'flex-start', fontSize: 12, fontWeight: 600, padding: '4px 9px', borderRadius: 8, background: APP.muted, color: APP.mutedFg}}>Detected</span>
            </div>
            {c.zeroGoal && <div style={{fontSize: 12.5, color: APP.mutedFg, marginTop: 4, lineHeight: 1.5}}>EPA’s health goal for lead is zero — there is no amount it considers safe to drink.</div>}
          </div>
        ))}
      </div>
    </>
  );
}

function JourneyWater({t}) {
  return (
    <>
      <div style={rise(t, 200)}>
        <JourneyHeader icon="FlaskConical" eyebrow="Step two" title="What's in your water"
          intro="We tested your water and found 2 results that need attention. Here's exactly what we measured."/>
      </div>
      <div style={{...cardBase, border: `1px solid ${APP.border60}`, padding: '4px 16px', marginTop: 16}}>
        {WATER_READINGS.map((r, i) => (
          <div key={r.label} style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '11px 0',
            borderTop: i ? `1px solid ${APP.border60}` : 'none', ...rise(t, 700 + i * 320, 10, 380)}}>
            <div>
              <div style={{fontSize: 14, fontWeight: 500, color: APP.fg}}>{r.label}</div>
              <div style={{fontSize: 12.5, color: APP.mutedFg}}>{r.value}</div>
            </div>
            <span style={{display: 'inline-flex', alignItems: 'center', gap: 5, borderRadius: 8, padding: '4px 9px', fontSize: 12, fontWeight: 600,
              background: r.fail ? 'hsla(0, 75%, 55%, 0.1)' : 'rgba(16,185,129,.1)', color: r.fail ? APP.destructive : APP.emerald700,
              transform: `scale(${pop(t, 900 + i * 320)})`}}>
              <Ic n={r.fail ? 'AlertTriangle' : 'CheckCircle2'} size={13}/>{r.fail ? 'Needs treatment' : 'Within range'}
            </span>
          </div>
        ))}
      </div>
    </>
  );
}

function JourneyOptionCard({selected, pressed, badge}) {
  const p = WI_P.wwhs;
  return (
    <div style={{background: APP.card, borderRadius: 12, overflow: 'hidden', border: `1px solid ${selected ? APP.primary : APP.border60}`,
      boxShadow: selected ? `0 0 0 2px hsla(213, 93%, 28%, 0.2), ${APP.soft}` : APP.soft}}>
      <div style={{padding: 18}}>
        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start'}}>
          <div style={{fontSize: 17, fontWeight: 600, color: APP.fg}}>Option B</div>
          {selected && (
            <div style={{display: 'flex', alignItems: 'center', gap: 4, padding: '2px 10px', borderRadius: 999, background: APP.primary, color: '#fff',
              fontSize: 12, fontWeight: 600, transform: `scale(${badge})`}}><Ic n="Check" size={12} sw={3}/>Your choice</div>
          )}
        </div>
        <div style={{fontSize: 30, fontWeight: 700, letterSpacing: '-0.025em', color: APP.fg, marginTop: 14, fontVariantNumeric: 'tabular-nums'}}>{usd0(p.retail)}</div>
        <div style={{fontSize: 13.5, color: APP.mutedFg, marginTop: 2}}>or {usd0(monthly(p.retail))}/mo with financing</div>
      </div>
      <div style={{borderTop: `1px solid ${APP.border60}`}}>
        <div style={{background: 'hsla(220, 15%, 94%, 0.4)', padding: 12, display: 'flex', justifyContent: 'center'}}>
          <img loading="lazy" src={p.img} alt="" style={{height: 96, width: 'auto'}}/>
        </div>
        <div style={{padding: '12px 18px', fontSize: 14.5, fontWeight: 500, color: APP.fg, textDecoration: 'underline', textDecorationColor: APP.border, textUnderlineOffset: 4}}>{p.name}</div>
      </div>
      <div style={{padding: 18, borderTop: `1px solid ${APP.border60}`}}>
        <div style={{minHeight: 42, borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontSize: 14, fontWeight: 500,
          background: selected ? APP.secondary : APP.waterButton, color: selected ? APP.fg : '#fff', boxShadow: selected ? 'none' : APP.lg,
          transform: `scale(${pressed ? 0.97 : 1})`}}>
          {selected && <Ic n="Check" size={16} sw={2.5}/>}{selected ? 'Selected' : 'Choose Option B'}
        </div>
      </div>
    </div>
  );
}

const FEED_STYLE = {
  option_selected: {icon: 'ListChecks', bg: 'hsla(213, 93%, 28%, 0.15)', fg: APP.primary},
  guided_agreement: {icon: 'PenLine', bg: APP.amber100, fg: APP.amber700},
  deal_closed: {icon: 'Trophy', bg: APP.emerald100, fg: APP.emerald700},
};
const feedMessage = (type) => ({
  option_selected: `${WI_CUSTOMER} chose "Option B" on their guided proposal.`,
  guided_agreement: `${WI_CUSTOMER} generated their agreement from the guided proposal and can sign it now.`,
  deal_closed: `${WI_CUSTOMER}'s deal has been closed.`,
}[type]);

function UpdatesFeed({rows}) {
  return (
    <div style={{width: 380, borderRadius: 16, border: `1px solid ${APP.border60}`, background: APP.card, overflow: 'hidden', boxShadow: APP.lg}}>
      <div style={{padding: '20px 20px 16px', borderBottom: `1px solid hsla(220, 15%, 88%, 0.4)`, display: 'flex', alignItems: 'center', gap: 12}}>
        <div style={{width: 44, height: 44, borderRadius: 999, background: APP.primary, display: 'flex', alignItems: 'center', justifyContent: 'center'}}><Ic n="Bell" size={20} color="#fff"/></div>
        <div>
          <div style={{fontSize: 15, fontWeight: 700, letterSpacing: '-0.025em', color: APP.fg}}>Updates</div>
          <div style={{fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.1em', color: APP.mutedFg}}>From your team</div>
        </div>
      </div>
      {rows.map((r, i) => {
        const st = FEED_STYLE[r.type];
        const e = r.enter == null ? 1 : r.enter;
        return (
          <div key={r.type} style={{maxHeight: 120 * e, opacity: e, overflow: 'hidden', borderTop: i ? `1px solid hsla(220, 15%, 88%, 0.3)` : 'none',
            background: r.unread ? APP.primary5 : APP.card}}>
            <div style={{padding: '14px 20px', display: 'flex', alignItems: 'flex-start', gap: 10}}>
              <div style={{marginTop: 2, flexShrink: 0, width: 24, height: 24, borderRadius: 999, background: st.bg, color: st.fg, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
                <Ic n={st.icon} size={12}/>
              </div>
              <div style={{flex: 1, minWidth: 0}}>
                <div style={{fontSize: 13, lineHeight: 1.4, color: APP.fg}}>{feedMessage(r.type)}</div>
                <div style={{fontSize: 11, color: 'hsla(216, 15%, 50%, 0.6)', marginTop: 4}}>
                  {r.when}<span style={{marginLeft: 6, color: APP.primary, fontWeight: 500}}>· View proposal →</span>
                </div>
              </div>
              {r.unread && <span style={{marginTop: 6, flexShrink: 0, width: 8, height: 8, borderRadius: 999, background: APP.primary}}/>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const enterAt = (t, at) => easeOut(prog(t, at, 500));

function VirtualBeat({beat, t}) {
  if (beat === 0) {
    const menuAt = 900, emailAt = 1700, sentAt = 2300;
    const pt = pointer(t, [300, 640], t < menuAt ? [800, 175] : [640, 290], t < menuAt ? 200 : 1100, t < menuAt ? 650 : 500, t < menuAt ? 760 : 2150);
    return (
      <>
        <ProductBleed p={WI_P.wwhs} side="left" t={t} height={560} inset={-130}/>
        <AudiencePill label="Sales Reps" side="right"/>
        <div style={{position: 'absolute', right: 56, top: 150}}>
          <Scaled s={1.85} origin="top right" width={288}>
            {t < sentAt
              ? (t >= menuAt
                  ? <ShareMenu focused={t >= emailAt ? 'email' : undefined} t0={t - menuAt}/>
                  : <div style={{display: 'flex', justifyContent: 'flex-end', ...rise(t, 100)}}><div style={{height: 32, display: 'inline-flex', alignItems: 'center', gap: 6, padding: '0 14px', borderRadius: 12,
                      border: `2px solid ${APP.primary}`, color: APP.primary, fontSize: 13, fontWeight: 500}}><Ic n="Share2" size={14}/>Share<Ic n="ChevronDown" size={14} style={{opacity: .6}}/></div></div>)
              : null}
          </Scaled>
        </div>
        {t >= sentAt && <div style={{position: 'absolute', right: 56, top: 280, ...rise(t, sentAt, 20)}}><Scaled s={1.7} origin="top right" width={356}><SentToast/></Scaled></div>}
        {t < sentAt + 300 && <Cursor x={pt.x} y={pt.y} down={pt.down}/>}
      </>
    );
  }
  if (beat === 1) return (
    <>
      <ProductBleed p={WI_P.wwhs} side="right" t={t} height={560} inset={-60}/>
      <AudiencePill label="Homeowners" side="left"/>
      <div style={{position: 'absolute', left: 190, top: 64, ...rise(t, 0, 40, 700)}}>
        <Phone scroll={lerp(0, 400, easeInOut(prog(t, 1200, 2400)))}><AreaWaterJourney/></Phone>
      </div>
    </>
  );
  if (beat === 2) {
    const pressAt = 1700, selected = t >= pressAt + 120;
    const pt = pointer(t, [820, 700], [520, 640], 800, 700, pressAt);
    return (
      <>
        <AudiencePill label="Homeowners" side="right"/>
        <div style={{position: 'absolute', left: 262, top: 40, ...rise(t, 0, 40, 700)}}>
          <Phone s={1.3}>
            <JourneyHeader icon="Columns3" eyebrow="Your options" title={selected ? 'You chose Option B' : 'Compare your options'}/>
            <div style={{marginTop: 14}}><JourneyOptionCard selected={selected} pressed={pt.down} badge={pop(t, pressAt + 120)}/></div>
          </Phone>
        </div>
        {t < 2600 && <Cursor x={pt.x} y={pt.y} down={pt.down}/>}
      </>
    );
  }
  return (
    <>
      <ProductBleed p={WI_P.wwhs} side="left" t={t} height={560} inset={-110}/>
      <AudiencePill label="Sales Reps" side="right"/>
      <div style={{position: 'absolute', right: 44, top: 130}}>
        <Scaled s={1.62} origin="top right" width={380}>
          <UpdatesFeed rows={[
            ...(t >= 1700 ? [{type: 'guided_agreement', when: 'less than a minute ago', unread: true, enter: enterAt(t, 1700)}] : []),
            {type: 'option_selected', when: t >= 1700 ? '1 minute ago' : 'less than a minute ago', unread: true, enter: enterAt(t, 400)},
          ]}/>
        </Scaled>
      </div>
    </>
  );
}

/* ═════════════════════ 5 · PAYMENTS & AGREEMENTS ═════════════════════
 * Method chooser ← src/components/journey/CheckoutStep.tsx (MethodChooser / MethodCard)
 * Invoice ← src/components/journey/InvoiceCard.tsx
 * Signing ← src/components/signature/ContractSigner.tsx
 * Deal closed ← UpdatesCard.tsx + _shared/dealClosed.ts
 */
/** Brand marks on the canvas — furniture beside the app, never inside it. */
function PartnerBadge({src, alt, h, style}) {
  return (
    <div style={{position: 'absolute', background: '#fff', borderRadius: 16, boxShadow: APP.md, padding: '14px 20px', display: 'flex', alignItems: 'center', ...style}}>
      <img loading="lazy" src={src} alt={alt} style={{height: h, width: 'auto', display: 'block'}}/>
    </div>
  );
}

function MethodCard({icon, title, detail, note, hot, logo}) {
  return (
    <div style={{display: 'flex', alignItems: 'center', gap: 12, borderRadius: 12, border: `1px solid ${hot ? 'hsla(213, 93%, 28%, 0.4)' : APP.border60}`,
      background: hot ? 'hsla(213, 93%, 28%, 0.03)' : APP.card, padding: 16, boxShadow: APP.soft}}>
      {logo
        ? <img loading="lazy" src={logo} alt="" style={{width: 44, height: 44, flexShrink: 0, borderRadius: 12, border: `1px solid ${APP.border}`, background: '#fff', objectFit: 'contain', padding: 2}}/>
        : <div style={{width: 44, height: 44, flexShrink: 0, borderRadius: 12, background: APP.primary10, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
            <Ic n={icon} size={19} color={APP.primary}/>
          </div>}
      <div style={{flex: 1, minWidth: 0}}>
        <div style={{fontSize: 15, fontWeight: 600, color: APP.fg, lineHeight: 1.3}}>{title}</div>
        <div style={{fontSize: 13.5, color: APP.mutedFg}}>{detail}</div>
        {note && <div style={{fontSize: 10.5, lineHeight: 1.45, color: APP.mutedFg, marginTop: 4}}>{note}</div>}
      </div>
      <Ic n="ChevronRight" size={18} color={APP.mutedFg}/>
    </div>
  );
}

function InvoiceCard({paid, pressed}) {
  const today = new Date().toLocaleDateString('en-US', {month: 'long', day: 'numeric', year: 'numeric'});
  return (
    <div style={{borderRadius: 12, padding: 18, boxShadow: APP.soft, border: `1px solid ${paid ? 'rgba(16,185,129,.3)' : 'hsla(213, 93%, 28%, 0.25)'}`,
      background: paid ? 'rgba(16,185,129,.06)' : 'hsla(213, 93%, 28%, 0.04)'}}>
      <div style={{display: 'flex', justifyContent: 'space-between', gap: 12}}>
        <div>
          <div style={{fontSize: 15, fontWeight: 600, color: APP.fg}}>Deposit</div>
          {paid
            ? <div style={{display: 'flex', alignItems: 'center', gap: 6, fontSize: 13.5, fontWeight: 500, color: APP.emerald700, marginTop: 2}}><Ic n="CheckCircle2" size={14}/>Paid on {today}</div>
            : <div style={{fontSize: 13.5, color: APP.mutedFg, marginTop: 2}}>Due today</div>}
        </div>
        <div style={{fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em', color: APP.fg, fontVariantNumeric: 'tabular-nums'}}>{usd2(500)}</div>
      </div>
      {!paid && (
        <div style={{marginTop: 14, height: 44, borderRadius: 10, background: APP.waterButton, color: '#fff', fontSize: 14.5, fontWeight: 500, boxShadow: APP.lg,
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, transform: `scale(${pressed ? 0.97 : 1})`}}>
          <Ic n="CreditCard" size={16}/>Pay Now
        </div>
      )}
    </div>
  );
}

/** A handwritten "Sarah Mitchell", drawn in with stroke-dashoffset. */
const SIG_PATH = 'M14 58c10-22 26-40 34-36 8 4-24 34-16 40 10 8 30-26 38-22 6 3-8 24-2 26 8 2 16-22 22-20 5 2-4 18 2 18 7 0 12-18 18-16 5 2-2 14 4 14 8 0 18-30 26-28 6 2-10 30-4 30 6 0 16-16 22-14 5 2-2 12 4 12 10 0 26-20 40-24';

function SignCard({t}) {
  const name = typed(WI_CUSTOMER, t, 400, 55);
  const draw = easeInOut(prog(t, 1300, 1300));
  const pressAt = 3000;
  return (
    <div style={{...cardBase, boxShadow: APP.lg, padding: 20, width: 440}}>
      <div style={{fontSize: 17, fontWeight: 600, color: APP.fg, display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14}}>
        <Ic n="PenLine" size={19} color={APP.primary}/>Sign This Agreement
      </div>
      <div style={{fontSize: 13.5, fontWeight: 500, color: APP.fg, marginBottom: 6}}>Your Full Name</div>
      <div style={{height: 46, borderRadius: 10, border: `1px solid ${t > 300 && t < 1300 ? APP.primary : APP.border}`, display: 'flex', alignItems: 'center',
        padding: '0 12px', fontSize: 17, color: name ? APP.fg : APP.mutedFg}}>
        {name || 'Enter your full legal name'}<Caret h={20} on={t > 300 && t < 1300 && blink(t)}/>
      </div>
      <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', padding: 4, borderRadius: 8, background: APP.muted, marginTop: 14}}>
        <span style={{display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontSize: 13, fontWeight: 500, padding: '6px 0', borderRadius: 6, background: APP.card, color: APP.fg, boxShadow: '0 1px 2px rgba(0,0,0,.06)'}}><Ic n="PenLine" size={15}/>Draw Signature</span>
        <span style={{display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontSize: 13, fontWeight: 500, padding: '6px 0', color: APP.mutedFg}}><Ic n="Type" size={15}/>Type to Sign</span>
      </div>
      <div style={{marginTop: 12, height: 110, borderRadius: 8, border: `2px dashed hsla(216, 15%, 50%, 0.3)`, background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
        <svg width="330" height="90" viewBox="0 0 330 90">
          <path d={SIG_PATH} fill="none" stroke={APP.fg} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"
            pathLength="1" strokeDasharray="1" strokeDashoffset={1 - draw}/>
        </svg>
      </div>
      <div style={{fontSize: 11.5, color: APP.mutedFg, marginTop: 6}}>Use your finger or stylus to draw your signature above.</div>
      <div style={{fontSize: 11.5, color: APP.mutedFg, marginTop: 12}}>By clicking "Sign Agreement", you agree to the terms outlined in the document above.</div>
      <div style={{marginTop: 12, height: 46, borderRadius: 10, background: APP.waterButton, color: '#fff', fontSize: 15, fontWeight: 500, boxShadow: APP.lg,
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, transform: `scale(${t >= pressAt && t < pressAt + 180 ? 0.97 : 1})`}}>
        <Ic n="PenLine" size={16}/>Sign Agreement
      </div>
    </div>
  );
}

function PaymentsBeat({beat, t}) {
  if (beat === 0) {
    const pt = pointer(t, [780, 720], [470, 628], 1500, 800, 2600);
    const total = WI_P.wwhs.retail;
    return (
      <>
        <ProductBleed p={WI_P.wwhs} side="right" t={t} height={560} inset={-60}/>
        <AudiencePill label="Homeowners" side="left"/>
        <div style={{position: 'absolute', left: 190, top: 44, ...rise(t, 0, 40, 700)}}>
          <Phone s={1.3}>
            <JourneyHeader icon="Handshake" eyebrow="Last step" title="How would you like to move forward?"
              intro="Choose how you'd like to pay, then generate your agreement and sign it right here."/>
            <div style={{display: 'flex', flexDirection: 'column', gap: 10, marginTop: 16}}>
              <div style={rise(t, 700, 12)}>
                <MethodCard icon="Landmark" logo="/uploads/whats-inside/us-bank-avvance.png" title={`Apply for financing with ${WI_FIN.partner}`}
                  detail={`About ${usd0(monthly(total))}/mo for ${WI_FIN.months} months`}
                  note="For illustration only — not an offer of credit. Subject to credit approval."/>
              </div>
              <div style={rise(t, 950, 12)}>
                <MethodCard icon="CreditCard" title="Pay by card or bank transfer" detail={`${usd2(total)} in full, securely online`} hot={pt.pressed}/>
              </div>
            </div>
          </Phone>
        </div>
        <PartnerBadge src="/uploads/whats-inside/usbank-logo.png" alt="U.S. Bank" h={34} style={{right: 40, top: 100, transform: `scale(${pop(t, 500)})`}}/>
        <PartnerBadge src="/uploads/whats-inside/stripe-wordmark.svg" alt="Stripe" h={38} style={{right: 40, top: 180, padding: '10px 20px', transform: `scale(${pop(t, 750)})`}}/>
        {t < 3300 && <Cursor x={pt.x} y={pt.y} down={pt.down}/>}
      </>
    );
  }
  if (beat === 1) {
    const pressAt = 1500, paid = t >= 2100;
    const pt = pointer(t, [300, 700], [360, 440], 500, 800, pressAt);
    return (
      <>
        <ProductBleed p={WI_P.wwhs} side="right" t={t} height={560} inset={-40}/>
        <AudiencePill label="Homeowners" side="left"/>
        <div style={{position: 'absolute', left: 40, top: 170, ...rise(t, 80)}}>
          <Scaled s={1.45} width={440}>
            <InvoiceCard paid={paid} pressed={pt.down}/>
            <div style={{marginTop: 10, borderRadius: 12, padding: 18, border: `1px solid hsla(213, 93%, 28%, 0.25)`, background: 'hsla(213, 93%, 28%, 0.04)', boxShadow: APP.soft}}>
              <div style={{display: 'flex', justifyContent: 'space-between', gap: 12}}>
                <div>
                  <div style={{fontSize: 15, fontWeight: 600, color: APP.fg}}>One-Time Purchase</div>
                  <div style={{display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: APP.mutedFg, marginTop: 2}}><Ic n="CalendarClock" size={14}/>Due at installation — or pay now if you'd prefer</div>
                </div>
                <div style={{fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em', color: APP.fg, fontVariantNumeric: 'tabular-nums'}}>{usd2(WI_P.wwhs.retail - 500)}</div>
              </div>
            </div>
          </Scaled>
        </div>
        <div style={{position: 'absolute', left: 44, top: 540, display: 'flex', alignItems: 'center', gap: 10, fontSize: 17, fontWeight: 600, color: APP.mutedFg, ...rise(t, 400)}}>
          Payments by <img loading="lazy" src="/uploads/whats-inside/stripe-wordmark.svg" alt="Stripe" style={{height: 34}}/>
        </div>
        {t < 2300 && <Cursor x={pt.x} y={pt.y} down={pt.down}/>}
      </>
    );
  }
  if (beat === 2) return (
    <>
      <ProductBleed p={WI_P.wwhs} side="left" t={t} height={540} inset={-130}/>
      <AudiencePill label="Homeowners" side="right"/>
      <div style={{position: 'absolute', right: 40, top: 76, ...rise(t, 80)}}><Scaled s={1.44} origin="top right" width={440}><SignCard t={t}/></Scaled></div>
    </>
  );
  return (
    <>
      <ProductBleed p={WI_P.wwhs} side="right" t={t} height={560} inset={-60}/>
      <AudiencePill label="Owners & Managers" side="left"/>
      <div style={{position: 'absolute', left: 40, top: 110}}>
        <Scaled s={1.62} width={380}>
          <UpdatesFeed rows={[
            ...(t >= 1000 ? [{type: 'deal_closed', when: 'less than a minute ago', unread: true, enter: enterAt(t, 1000)}] : []),
            {type: 'guided_agreement', when: '4 minutes ago', unread: false, enter: enterAt(t, 150)},
          ]}/>
        </Scaled>
      </div>
      {t >= 1400 && (
        <div style={{position: 'absolute', left: 60, top: 560, transform: `scale(${pop(t, 1400, 520)})`, transformOrigin: 'left center',
          display: 'flex', alignItems: 'center', gap: 10, background: APP.emerald100, color: APP.emerald700, padding: '12px 20px', borderRadius: 999,
          fontSize: 20, fontWeight: 700, boxShadow: APP.md}}>
          <Ic n="Trophy" size={20}/>{usd0(WI_P.wwhs.retail)} closed
        </div>
      )}
    </>
  );
}


/* ═════════════════════ 6 · UPSELLS & AI COACHING ═════════════════════
 * Add-ons ← ProductSelectionStep.tsx (upsell chips, offered once the system is added;
 *   productPriceCents folds selected upsells into the card and summary prices)
 * Discounts ← ContractsTab.tsx promosSlide + promoLabel
 * Pitch Analysis ← src/components/proposal/PitchAnalysisSheet.tsx
 * Upsells and promotions are Commers Water's own (product_upsells / promotions).
 */
const UPSELLS = [
  {name: 'Recycling of Old Systems', price: 150},
  {name: 'Connect Ice Machine', price: 100},
  {name: 'Basement mounting board', price: 100},
  {name: 'Drill Counter', price: 100},
];
const PICKS = [{i: 0, at: 1500}, {i: 1, at: 2300}];
const PROMOS = [
  {name: 'Trade In Discount', label: '$400 off', off: 400, at: 1300},
  {name: 'Free Recycling of Old System', label: '$150 off', off: 150, at: 2100},
  {name: 'Free Basic Installation', label: 'Free Installation', off: 0, at: null},
];

function UpsellCard({t}) {
  const p = WI_P.wwhs;
  const on = PICKS.filter((k) => t >= k.at).map((k) => k.i);
  const price = p.retail + on.reduce((s, i) => s + UPSELLS[i].price, 0);
  return (
    <div style={{...wizardCard, width: 560}}>
      <StepHeader title="Choose Products" description="Select products/services for this customer"/>
      <div style={{display: 'flex', gap: 18, borderRadius: 12, border: `1px solid ${APP.border}`, overflow: 'hidden'}}>
        <div style={{width: 140, background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0}}>
          <img loading="lazy" src={p.img} alt="" style={{maxHeight: 190, maxWidth: 120}}/>
        </div>
        <div style={{flex: 1, padding: '18px 18px 18px 0'}}>
          <span style={{display: 'inline-block', fontSize: 12, fontWeight: 600, padding: '2px 10px', borderRadius: 999, background: CAT_PILL.Softeners.bg, color: CAT_PILL.Softeners.fg, marginBottom: 6}}>{p.category}</span>
          <div style={{display: 'flex', justifyContent: 'space-between', gap: 12}}>
            <div style={{fontSize: 18, fontWeight: 600, color: APP.fg, lineHeight: 1.25}}>{p.name}</div>
            <div style={{textAlign: 'right', flexShrink: 0}}>
              <div style={{fontSize: 24, fontWeight: 700, color: APP.primary, lineHeight: 1}}>{usd0(monthly(price))}<span style={{fontSize: 14, fontWeight: 500, opacity: .7}}>/mo</span></div>
              <div style={{fontSize: 12, color: APP.mutedFg, marginTop: 2, fontVariantNumeric: 'tabular-nums'}}>{usd0(price)} retail</div>
            </div>
          </div>
          <div style={{marginTop: 14, fontSize: 12, fontWeight: 600, letterSpacing: '.06em', textTransform: 'uppercase', color: APP.mutedFg}}>Add-ons</div>
          <div style={{display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6}}>
            {UPSELLS.map((u, i) => {
              const active = on.includes(i);
              const pk = PICKS.find((k) => k.i === i);
              const press = pk && t >= pk.at - 160 && t < pk.at;
              return (
                <span key={u.name} style={{display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 500, padding: '6px 12px', borderRadius: 999,
                  border: `1px solid ${active ? APP.primary : APP.border}`, background: active ? APP.primary10 : 'hsla(220, 15%, 94%, 0.4)',
                  color: active ? APP.primary : APP.mutedFg, transform: `scale(${press ? 0.95 : 1})`}}>
                  <Ic n={active ? 'Check' : 'Plus'} size={12}/>{u.name}<span style={{fontSize: 11, opacity: .8}}>+{usd0(u.price)}</span>
                </span>
              );
            })}
          </div>
          <div style={{marginTop: 16, display: 'inline-flex', alignItems: 'center', gap: 6, height: 36, padding: '0 14px', borderRadius: 10, fontSize: 14, fontWeight: 500, background: APP.primary, color: '#fff'}}>
            <Ic n="Check" size={16}/> Added
          </div>
        </div>
      </div>
    </div>
  );
}

function PromosCard({t}) {
  const active = PROMOS.filter((p) => p.at != null && t >= p.at);
  return (
    <div style={{...wizardCard, width: 520}}>
      <div style={{fontSize: 12, fontWeight: 600, letterSpacing: '.06em', textTransform: 'uppercase', color: APP.primary}}>Discounts</div>
      <div style={{fontSize: 20, fontWeight: 600, color: APP.fg, marginTop: 6}}>Add promotions or discounts?</div>
      <div style={{fontSize: 13.5, color: APP.mutedFg, marginTop: 4}}>Optional — stack as many as you like.</div>
      <div style={{display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 16}}>
        {PROMOS.map((p) => {
          const on = active.includes(p);
          const press = p.at != null && t >= p.at - 160 && t < p.at;
          return (
            <span key={p.name} style={{display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 12px', borderRadius: 999, fontSize: 12.5, fontWeight: 500,
              border: `1px solid ${on ? APP.primary : 'transparent'}`, background: on ? APP.primary5 : 'hsla(220, 15%, 94%, 0.4)', color: on ? APP.primary : APP.mutedFg,
              transform: `scale(${press ? 0.95 : 1})`}}>
              <Ic n="Tag" size={12}/>{p.name}<span style={{opacity: .7}}>· {p.label}</span>{on && <Ic n="X" size={12}/>}
            </span>
          );
        })}
      </div>
      {active.length > 0 && (
        <div style={{fontSize: 11.5, color: APP.mutedFg, marginTop: 12}}>
          {active.length === 1 ? 'This discount applies' : `These ${active.length} discounts apply`} to the agreement and any Stripe invoice you generate.
        </div>
      )}
    </div>
  );
}

/** Illustrative analysis output — the sheet, its sections and score bands are the real component's. */
const PITCH = {
  rep: 'Jordan Ellis', score: 8,
  summary: 'Strong discovery that tied the 16 grain hardness to the softener before any price came up. The close came a few minutes late.',
  strengths: ['Opened with their own water report instead of a product pitch.', 'Anchored the monthly payment right after the total.'],
  improvements: ['Ask for the decision straight after the savings comparison.'],
  next: ['Send the customer link tonight so their spouse can see it.'],
};

function PitchSheet({t}) {
  const done = t >= 1500;
  const date = new Date().toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: 'numeric'});
  const section = (icon, title, items, color, bg, at) => (
    <div style={{...rise(t, at, 10, 400), paddingTop: 14, marginTop: 14, borderTop: `1px solid hsla(220, 15%, 88%, 0.3)`}}>
      <div style={{display: 'flex', alignItems: 'center', gap: 8}}>
        <span style={{width: 24, height: 24, borderRadius: 8, background: bg, display: 'flex', alignItems: 'center', justifyContent: 'center'}}><Ic n={icon} size={14} color={color}/></span>
        <span style={{fontSize: 13, fontWeight: 600, color: APP.fg}}>{title}</span>
      </div>
      {items.map((it) => (
        <div key={it} style={{display: 'flex', gap: 10, marginTop: 8, paddingLeft: 4}}>
          <span style={{marginTop: 6, width: 6, height: 6, borderRadius: 999, background: color, flexShrink: 0}}/>
          <span style={{fontSize: 13, lineHeight: 1.55, color: 'hsla(216, 50%, 12%, 0.8)'}}>{it}</span>
        </div>
      ))}
    </div>
  );
  return (
    <div style={{width: 470, background: APP.card, borderRadius: 16, boxShadow: APP.lg, overflow: 'hidden'}}>
      <div style={{padding: '20px 22px 14px', borderBottom: `1px solid hsla(220, 15%, 88%, 0.4)`, display: 'flex', alignItems: 'center', gap: 12}}>
        <div style={{width: 36, height: 36, borderRadius: 12, background: 'linear-gradient(135deg, hsl(213, 93%, 28%) 0%, hsl(213, 80%, 40%) 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
          <Ic n="Mic" size={18} color="#fff"/>
        </div>
        <div>
          <div style={{fontSize: 15, fontWeight: 600, color: APP.fg}}>Pitch Analysis</div>
          <div style={{fontSize: 12, color: APP.mutedFg, marginTop: 2}}>{PITCH.rep} · {date} · 6:42 PM</div>
        </div>
      </div>
      <div style={{padding: '18px 22px 22px'}}>
        {!done ? (
          <div style={{padding: '34px 0', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, textAlign: 'center'}}>
            <div style={{width: 48, height: 48, borderRadius: 16, background: 'linear-gradient(135deg, hsl(213, 93%, 28%) 0%, hsl(213, 80%, 40%) 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
              <Ic n="RefreshCw" size={20} color="#fff" style={{transform: `rotate(${t * 0.36}deg)`}}/>
            </div>
            <div style={{fontSize: 14, fontWeight: 600, color: APP.fg}}>Analyzing your pitch…</div>
            <div style={{fontSize: 12, color: APP.mutedFg, maxWidth: 220}}>Transcribing audio and generating feedback. This takes about 30 seconds.</div>
          </div>
        ) : (
          <>
            <div style={{display: 'flex', gap: 16, alignItems: 'flex-start', padding: 16, borderRadius: 16, background: 'hsla(220, 15%, 94%, 0.4)', border: `1px solid hsla(220, 15%, 88%, 0.4)`, ...rise(t, 1500, 10, 400)}}>
              <div style={{width: 80, height: 80, borderRadius: 16, flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                background: 'rgba(16,185,129,.15)', color: APP.emerald700, boxShadow: 'inset 0 0 0 1px rgba(16,185,129,.3)', transform: `scale(${pop(t, 1600)})`}}>
                <span style={{fontSize: 30, fontWeight: 700, lineHeight: 1}}>{PITCH.score}</span>
                <span style={{fontSize: 10, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.04em', marginTop: 4}}>Excellent</span>
              </div>
              <div>
                <div style={{fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.08em', color: 'hsla(216, 15%, 50%, 0.7)', marginBottom: 4}}>Overall Score</div>
                <div style={{fontSize: 13, lineHeight: 1.55, color: 'hsla(216, 50%, 12%, 0.8)'}}>{PITCH.summary}</div>
              </div>
            </div>
            {section('ThumbsUp', 'What You Did Well', PITCH.strengths, '#059669', 'rgba(16,185,129,.1)', 1900)}
            {section('TrendingUp', 'Areas to Improve', PITCH.improvements, '#d97706', 'rgba(245,158,11,.1)', 2200)}
            {section('Target', 'Next Steps to Close', PITCH.next, APP.primary, APP.primary10, 2500)}
          </>
        )}
      </div>
    </div>
  );
}

function GrowBeat({beat, t}) {
  if (beat === 0) {
    const pt = pointer(t, [300, 700], [700, 470], 500, 800, 1500);
    const pt2 = pointer(t, [700, 470], [520, 500], 1600, 500, 2300);
    const cur = t < 1600 ? pt : pt2;
    return (
      <>
        <AudiencePill label="Sales Reps" side="left"/>
        <div style={{position: 'absolute', right: 30, top: 96, ...rise(t, 80)}}><Scaled s={1.32} origin="top right" width={560}><UpsellCard t={t}/></Scaled></div>
        {t < 2900 && <Cursor x={cur.x} y={cur.y} down={cur.down}/>}
      </>
    );
  }
  if (beat === 1) {
    const base = WI_P.wwhs.retail + 250;
    const off = PROMOS.filter((p) => p.at != null && t >= p.at).reduce((s, p) => s + p.off, 0);
    return (
      <>
        <ProductBleed p={WI_P.wwhs} side="right" t={t} height={560} inset={-50}/>
        <AudiencePill label="Sales Reps" side="left"/>
        <div style={{position: 'absolute', left: 36, top: 110, ...rise(t, 80)}}><Scaled s={1.3} width={520}><PromosCard t={t}/></Scaled></div>
        <div style={{position: 'absolute', left: 60, top: 470, ...rise(t, 600)}}>
          <div style={{fontSize: 15, fontWeight: 600, letterSpacing: '.08em', textTransform: 'uppercase', color: APP.mutedFg}}>Today’s total</div>
          <div style={{display: 'flex', alignItems: 'baseline', gap: 16, marginTop: 6}}>
            {off > 0 && <span style={{fontSize: 34, fontWeight: 600, color: APP.mutedFg, textDecoration: 'line-through', fontVariantNumeric: 'tabular-nums'}}>{usd0(base)}</span>}
            <span style={{fontSize: 56, fontWeight: 800, letterSpacing: '-0.03em', color: off > 0 ? APP.emerald700 : APP.fg, fontVariantNumeric: 'tabular-nums'}}>{usd0(base - off)}</span>
          </div>
        </div>
      </>
    );
  }
  return (
    <>
      <ProductBleed p={WI_P.wwhs} side="left" t={t} height={540} inset={-130}/>
      <AudiencePill label={beat === 2 ? 'Sales Reps' : 'Owners & Managers'} side="right"/>
      <div style={{position: 'absolute', right: 40, top: 76, ...rise(t, 80)}}>
        <Scaled s={1.24} origin="top right" width={470}><PitchSheet t={beat === 2 ? Math.min(t, 1400) : 1500 + t}/></Scaled>
      </div>
    </>
  );
}

/* ═════════════════════ 7 · FOLLOW-UP (Fall 2026: texting, calendar, pipelines) ═════════════════════
 * One deal's story, same as the "What's new" launch ad (campaigns/src/compositions/WhatsNew.tsx):
 *   beat 0  ConversationThread ← comms/ConversationPanel + ThreadView + Composer
 *   beat 1  CalendarWeek       ← dashboard/calendar/TimeGrid (Installs = emerald, Google busy = hatched)
 *   beat 2  Pipeline columns   ← dashboard/pipelines/PipelineBoard + DealCard
 * Strings are verbatim from the app: "Delivered", "Outgoing call · 3:24", "You called Jamie",
 * "Enter to send · Shift+Enter for a new line", 'Install · ' || customer_name, "Busy",
 * stage names/colors from ensure_default_pipeline(), reasons from pipeline_card_reason().
 * Customers and messages are a fictional demo; deal values are Commers' real retail prices.
 */
const FU = {
  sheetTitle: '#0f1c2e', sheetDesc: '#8592a6', sheetIcon: '#4b5b72', sheetRule: '#eef0f3', sheetFooter: '#fafbfc',
  peachBg: '#fdf0e6', peachFg: '#9a4a0b', avatarBg: '#e8eef9', avatarFg: '#1e40af',
  emerald50: '#ecfdf5', emerald500: '#10b981', emerald950: '#022c22',
  violet50: '#f5f3ff', violet500: '#8b5cf6', violet700: '#6d28d9',
  amber50: '#fffbeb', amber500: '#f59e0b', mutedSolid: 'hsl(220, 15%, 97%)', muted70: 'hsla(220, 15%, 94%, 0.7)',
  primaryFg: 'hsl(40, 25%, 98%)',
};
const fuPanel = {background: APP.card, borderRadius: 12, overflow: 'hidden', border: `1px solid ${APP.border}`, boxShadow: '0 24px 60px hsla(216, 30%, 15%, 0.18)'};
/** A thread item / card landing: fade, lift and settle. */
const land = (p) => ({opacity: Math.min(1, p * 2.5), transform: `translateY(${(1 - p) * 14}px) scale(${0.94 + 0.06 * p})`});

/* ── beat 0 · texting & calls ── */
const FU_THREAD = [
  {kind: 'sms', out: true, body: 'Hi Jamie, your proposal is in your inbox.', meta: 'You · 10:12 AM · Delivered', at: 150},
  {kind: 'sms', out: false, body: 'Can we do the install Thursday?', meta: 'Jamie · 10:20 AM', at: 800},
  {kind: 'call', label: 'Outgoing call · 3:24', meta: 'You called Jamie · 10:31 AM', at: 1450},
  {kind: 'sms', out: true, body: 'Booked for Thursday at 9. See you then!', meta: 'You · 10:35 AM · Delivered', at: 3000},
];
const FU_TYPE_AT = 1900;            // the reply is typed into the composer, then sent

function ConversationThread({t}) {
  const reply = FU_THREAD[3];
  const draft = t >= reply.at ? '' : typed(reply.body, t, FU_TYPE_AT, 26);
  const meta = (right, children) => (
    <p style={{margin: '2px 0 0', display: 'flex', alignItems: 'center', gap: 4, padding: '0 4px 6px', fontSize: 11, color: APP.mutedFg, justifyContent: right ? 'flex-end' : 'flex-start'}}>{children}</p>
  );
  return (
    <div style={{width: 520, ...fuPanel}}>
      <div style={{display: 'flex', alignItems: 'flex-start', gap: 10, borderBottom: `1px solid ${FU.sheetRule}`, padding: '18px 16px 14px 20px'}}>
        <span style={{width: 36, height: 36, borderRadius: 999, background: FU.peachBg, color: FU.peachFg, fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0}}>JS</span>
        <div style={{flex: 1, display: 'flex', flexDirection: 'column', gap: 3}}>
          <span style={{fontSize: 16, fontWeight: 600, lineHeight: 1.2, color: FU.sheetTitle}}>Jamie Smith</span>
          <span style={{fontSize: 12, color: FU.sheetDesc}}>(585) 555-0142 · jamie@example.com</span>
        </div>
        <span style={{width: 32, height: 32, marginTop: -6, display: 'flex', alignItems: 'center', justifyContent: 'center', color: FU.sheetIcon}}><Ic n="Phone" size={16}/></span>
        <Ic n="X" size={16} sw={1.75} color={FU.sheetIcon} style={{opacity: 0.7}}/>
      </div>
      <div style={{padding: '10px 20px 8px', display: 'flex', flexDirection: 'column', gap: 4, minHeight: 306}}>
        <p style={{margin: 0, padding: '4px 0 8px', textAlign: 'center', fontSize: 11, fontWeight: 500, color: APP.mutedFg}}>Today</p>
        {FU_THREAD.map((it, i) => {
          const p = easeOut(prog(t, it.at, 380));
          if (p <= 0) return null;
          if (it.kind === 'call') {
            return (
              <div key={i} style={{display: 'flex', justifyContent: 'center', padding: '6px 0', ...land(p)}}>
                <div style={{width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, borderRadius: 12, border: `1px dashed ${APP.border}`, padding: '10px 12px'}}>
                  <p style={{margin: 0, display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 500, color: APP.fg}}><Ic n="PhoneOutgoing" size={14}/> {it.label}</p>
                  <p style={{margin: 0, fontSize: 11, color: APP.mutedFg}}>{it.meta}</p>
                </div>
              </div>
            );
          }
          return (
            <div key={i} style={{display: 'flex', flexDirection: 'column', alignItems: it.out ? 'flex-end' : 'flex-start', ...land(p)}}>
              <p style={{margin: 0, maxWidth: '85%', padding: '8px 14px', fontSize: 14, lineHeight: 1.4, borderRadius: 16,
                ...(it.out ? {borderBottomRightRadius: 6, background: APP.primary, color: FU.primaryFg} : {borderBottomLeftRadius: 6, background: APP.muted, color: APP.fg})}}>
                {it.body}
              </p>
              {meta(it.out, <><Ic n="MessageSquare" size={12}/> {it.meta}</>)}
            </div>
          );
        })}
      </div>
      <div style={{borderTop: `1px solid ${FU.sheetRule}`, background: FU.sheetFooter, padding: '12px 16px 12px 20px', display: 'flex', flexDirection: 'column', gap: 10}}>
        <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between'}}>
          <div style={{display: 'flex', borderRadius: 8, background: APP.muted, padding: 2}}>
            <span style={{height: 32, display: 'flex', alignItems: 'center', gap: 6, padding: '0 12px', borderRadius: 6, fontSize: 12, fontWeight: 500, background: APP.bg, boxShadow: '0 1px 2px rgba(0,0,0,0.05)', color: APP.fg}}><Ic n="MessageSquare" size={14}/> Text</span>
            <span style={{height: 32, display: 'flex', alignItems: 'center', gap: 6, padding: '0 12px', fontSize: 12, fontWeight: 500, color: APP.mutedFg}}><Ic n="Mail" size={14}/> Email</span>
          </div>
          <span style={{fontSize: 12, color: APP.mutedFg, fontVariantNumeric: 'tabular-nums'}}>To (585) 555-0142</span>
        </div>
        <div style={{minHeight: 56, borderRadius: 8, border: `1px solid ${draft ? APP.primary20 : APP.border}`, background: APP.bg, padding: '8px 12px', fontSize: 14, color: draft ? APP.fg : APP.mutedFg}}>
          {draft || 'Text Jamie…'}{draft && <Caret h={16} on={blink(t)}/>}
        </div>
        <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between'}}>
          <span style={{fontSize: 12, color: APP.mutedFg}}>Enter to send · Shift+Enter for a new line</span>
          <span style={{height: 44, minWidth: 96, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 8, background: APP.primary, color: FU.primaryFg, fontSize: 14, fontWeight: 500, opacity: draft ? 1 : 0.5}}>
            <Ic n="Send" size={16}/> Send
          </span>
        </div>
      </div>
    </div>
  );
}

/* ── beat 1 · calendar ── */
const CAL = {hour: 56, first: 9, hours: 6, gutter: 56, col: 172};
const CAL_W = CAL.gutter + CAL.col * 3;
const CAL_DAYS = [['Wed', '11'], ['Thu', '12'], ['Fri', '13']];
const CAL_DROP = 1100;              // "Install · Jamie Smith" lands on Thursday
const CAL_SYNCED = 2500;            // Google sync finishes
const hourLabel = (h) => `${h > 12 ? h - 12 : h} ${h >= 12 ? 'PM' : 'AM'}`;

function CalAppt({b, drop = 1, syncing, highlight = 0}) {
  const emerald = b.tone === 'emerald';
  const h = (b.end - b.start) * CAL.hour;
  return (
    <div style={{position: 'absolute', top: (b.start - CAL.first) * CAL.hour, height: h, left: CAL.gutter + b.day * CAL.col + 2, width: CAL.col - 4,
      opacity: Math.min(1, drop * 2), transform: `translateY(${(1 - drop) * -40}px) scale(${1 + 0.04 * highlight})`}}>
      <div style={{height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden', borderRadius: 6, padding: '4px 6px',
        borderLeft: `3px solid ${emerald ? FU.emerald500 : APP.primary}`, background: emerald ? FU.emerald50 : APP.primary10, color: emerald ? FU.emerald950 : APP.fg,
        boxShadow: highlight ? `0 0 0 ${2 * highlight}px ${FU.emerald500}, 0 1px 3px hsla(216, 30%, 15%, 0.08)` : '0 1px 3px hsla(216, 30%, 15%, 0.08)'}}>
        <span style={{display: 'flex', alignItems: 'center', gap: 4}}>
          <span style={{fontSize: 12, fontWeight: 600, lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'}}>{b.title}</span>
          {syncing && <Ic n="Loader2" size={12} style={{marginLeft: 'auto', opacity: 0.6, flexShrink: 0}}/>}
        </span>
        <span style={{fontSize: 11, lineHeight: 1.2, opacity: 0.8, fontVariantNumeric: 'tabular-nums'}}>{b.time}</span>
        {h >= 64 && b.owner && <span style={{fontSize: 11, lineHeight: 1.2, opacity: 0.7}}>{b.owner}</span>}
      </div>
    </div>
  );
}

function CalendarWeek({t}) {
  const drop = t >= CAL_DROP ? back(prog(t, CAL_DROP, 520)) : 0;
  const syncing = t >= CAL_DROP && t < CAL_SYNCED;
  const hl = prog(t, CAL_SYNCED, 600);
  const highlight = hl <= 0 ? 0 : hl < 0.5 ? hl * 2 : 1 - (hl - 0.5) * 1.3;
  const H = CAL.hour;
  return (
    <div style={{width: CAL_W, ...fuPanel}}>
      <div style={{display: 'grid', gridTemplateColumns: `${CAL.gutter}px repeat(3, ${CAL.col}px)`, borderBottom: `1px solid ${APP.border}`}}>
        <div/>
        {CAL_DAYS.map(([dow, d]) => (
          <div key={d} style={{display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, padding: '8px 0', borderLeft: `1px solid ${APP.border60}`}}>
            <span style={{fontSize: 11, fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.025em', color: APP.mutedFg}}>{dow}</span>
            <span style={{width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 999, fontSize: 15, fontWeight: 600, color: APP.fg}}>{d}</span>
          </div>
        ))}
      </div>
      <div style={{position: 'relative', height: CAL.hours * H + 10}}>
        {Array.from({length: CAL.hours + 1}, (_, i) => (
          <React.Fragment key={i}>
            {i > 0 && <span style={{position: 'absolute', right: CAL_W - CAL.gutter + 8, top: i * H, transform: 'translateY(-50%)', fontSize: 11, color: APP.mutedFg, fontVariantNumeric: 'tabular-nums'}}>{hourLabel(CAL.first + i)}</span>}
            <div style={{position: 'absolute', left: CAL.gutter, right: 0, top: i * H, borderTop: `1px solid ${APP.border60}`}}/>
          </React.Fragment>
        ))}
        {[0, 1, 2].map((c) => <div key={c} style={{position: 'absolute', top: 0, bottom: 0, left: CAL.gutter + c * CAL.col, borderLeft: `1px solid ${APP.border60}`}}/>)}
        <div style={{position: 'absolute', top: 2 * H, height: 1.5 * H, left: CAL.gutter + 2 * CAL.col + 2, width: CAL.col - 4, borderRadius: 6, border: `1px dashed ${APP.border}`,
          background: FU.muted70, padding: '2px 6px', fontSize: 11, color: APP.mutedFg, backgroundImage: `repeating-linear-gradient(135deg, transparent 0 6px, ${APP.border60} 6px 7px)`}}>Busy</div>
        <CalAppt b={{day: 0, start: 9, end: 10, title: 'Water test · Ruiz', time: '9 – 10 AM', tone: 'blue'}}/>
        <CalAppt b={{day: 0, start: 13, end: 15, title: 'Install · Owen Gallagher', time: '1 – 3 PM', owner: 'Maria Chen', tone: 'emerald'}}/>
        <CalAppt b={{day: 1, start: 13, end: 14, title: 'Water test · Okafor', time: '1 – 2 PM', tone: 'blue'}}/>
        <CalAppt b={{day: 2, start: 12, end: 13, title: 'Water test · Patel', time: '12 – 1 PM', tone: 'blue'}}/>
        {drop > 0 && <CalAppt b={{day: 1, start: 9, end: 11, title: 'Install · Jamie Smith', time: '9 – 11 AM', owner: 'Jake Reynolds', tone: 'emerald'}}
          drop={drop} syncing={syncing} highlight={highlight}/>}
      </div>
    </div>
  );
}

/* ── beat 2 · pipelines ── */
const PIPE_COL = 284;
const PIPE_CARD = 130;
const PIPE_LIFT = 900;              // Jamie's card lifts…
const PIPE_MOVE = 700;              // …glides from Signed to Installed…
const PIPE_LAND = PIPE_LIFT + 200 + PIPE_MOVE;  // …and lands as "Install scheduled"

function PipeSignal({tag}) {
  const base = {display: 'inline-flex', alignItems: 'center', gap: 4, height: 20, padding: '0 6px', borderRadius: 6, fontSize: 11, fontWeight: 500, background: APP.muted, color: APP.mutedFg};
  if (tag === 'signed') return <span style={{...base, background: FU.violet50, color: FU.violet700}}><Ic n="FileCheck2" size={12}/> Signed</span>;
  if (tag === 'paid') return <span style={{...base, background: FU.emerald50, color: APP.emerald700}}><Ic n="CircleDollarSign" size={12}/> Paid</span>;
  return <span style={base}><Ic n="CalendarCheck" size={12}/> {tag.install}</span>;
}

function DealCard({deal, lifted = 0, style}) {
  return (
    <div style={{position: 'relative', display: 'flex', flexDirection: 'column', gap: 8, padding: 12, borderRadius: 8, border: `1px solid ${APP.border}`, background: APP.card, width: PIPE_COL - 16,
      boxShadow: lifted ? APP.lg : '0 1px 2px rgba(15,26,46,0.06)', outline: lifted ? `1px solid ${APP.primary20}` : undefined, ...style}}>
      <div style={{display: 'flex', alignItems: 'flex-start', gap: 8}}>
        <p style={{margin: 0, flex: 1, fontSize: 13, fontWeight: 600, lineHeight: '20px', color: APP.fg}}>{deal.name}</p>
        <span style={{fontSize: 13, fontWeight: 600, lineHeight: '20px', color: APP.fg, fontVariantNumeric: 'tabular-nums'}}>{deal.value}</span>
      </div>
      <div style={{display: 'flex', flexWrap: 'wrap', gap: 4}}>{deal.tags.map((tg, i) => <PipeSignal key={i} tag={tg}/>)}</div>
      <div style={{display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: APP.mutedFg}}>
        <span style={{display: 'flex', alignItems: 'center', gap: 6}}>
          <span style={{width: 20, height: 20, borderRadius: 999, background: FU.avatarBg, color: FU.avatarFg, fontSize: 9, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>{deal.rep[0]}</span>
          {deal.rep[1]}
        </span>
        <span style={{marginLeft: 'auto', fontVariantNumeric: 'tabular-nums'}}>{deal.days}</span>
      </div>
      <p style={{margin: 0, display: 'flex', alignItems: 'center', gap: 4, borderTop: `1px solid ${APP.border60}`, paddingTop: 8, fontSize: 11, lineHeight: '16px', color: APP.mutedFg}}>
        <Ic n="Zap" size={12} color={APP.primary}/> {deal.reason}
      </p>
    </div>
  );
}

function StageColumn({name, dot, soft, count, total, height, over = 0, children}) {
  return (
    <section style={{width: PIPE_COL, height, display: 'flex', flexDirection: 'column', borderRadius: 12, background: FU.mutedSolid, flexShrink: 0}}>
      <header style={{display: 'flex', flexDirection: 'column', gap: 2, padding: '10px 12px 8px', borderRadius: '12px 12px 0 0', background: soft}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 8}}>
          <span style={{width: 8, height: 8, borderRadius: 999, background: dot}}/>
          <h4 style={{margin: 0, fontSize: 13, fontWeight: 600, color: APP.fg}}>{name}</h4>
          <span style={{borderRadius: 6, background: APP.card, padding: '0 6px', fontSize: 11, fontWeight: 600, color: APP.mutedFg, fontVariantNumeric: 'tabular-nums'}}>{count}</span>
          <Ic n="Zap" size={14} color={APP.primary} style={{marginLeft: 'auto'}}/>
        </div>
        <p style={{margin: 0, paddingLeft: 16, fontSize: 12, fontWeight: 500, color: APP.mutedFg, fontVariantNumeric: 'tabular-nums'}}>{total}</p>
      </header>
      <div style={{position: 'relative', flex: 1, borderRadius: '0 0 12px 12px', background: over ? APP.primary5 : undefined, boxShadow: over ? `inset 0 0 0 2px ${APP.primary20}` : undefined}}>{children}</div>
    </section>
  );
}

const JAKE = ['JR', 'Jake Reynolds'], MARIA = ['MC', 'Maria Chen'], TYLER = ['TB', 'Tyler Brooks'];
const DEAL = {
  jamieSigned: {name: 'Jamie Smith', value: '$5,799', tags: ['signed'], days: '2d', reason: 'Customer signed', rep: JAKE},
  jamieBooked: {name: 'Jamie Smith', value: '$5,799', tags: ['signed', {install: 'Install Nov 12'}], days: 'Today', reason: 'Install scheduled', rep: JAKE},
  dana: {name: 'Dana Whitfield', value: '$4,399', tags: ['signed'], days: '1d', reason: 'Customer signed', rep: MARIA},
  noah: {name: 'Noah Patel', value: '$4,899', tags: ['signed'], days: '4d', reason: 'Customer signed', rep: TYLER},
  marcus: {name: 'Marcus Hill', value: '$4,899', tags: ['signed', 'paid', {install: 'Installed'}], days: '3d', reason: 'Install scheduled', rep: JAKE},
  sam: {name: 'Sam Delgado', value: '$5,799', tags: ['signed', 'paid', {install: 'Installed'}], days: '5d', reason: 'Install scheduled', rep: MARIA},
};

function PipelineColumns({t}) {
  const step = PIPE_CARD + 8;
  const lift = easeOut(prog(t, PIPE_LIFT, 260));
  const move = easeInOut(prog(t, PIPE_LIFT + 200, PIPE_MOVE));
  const landed = t >= PIPE_LAND;
  const settle = prog(t, PIPE_LAND, 300);
  const liftAmt = landed ? 1 - settle : lift;
  const slot = (i) => 8 + i * step;
  // Signed: Jamie, Dana, Noah → Dana and Noah slide up. Installed: Marcus, Sam → slide down for Jamie.
  const up = easeInOut(prog(move, 0.2, 0.6));
  const down = easeInOut(prog(move, 0.5, 0.5));
  const H = 3 * step + 62;
  return (
    <div style={{position: 'relative', width: PIPE_COL * 2 + 12, display: 'flex', gap: 12}}>
      <StageColumn name="Signed" dot={FU.violet500} soft={FU.violet50} count={landed ? 2 : 3} total={landed ? '$9,298' : '$15,097'} height={H}/>
      <StageColumn name="Installed" dot={FU.amber500} soft={FU.amber50} count={landed ? 3 : 2} total={landed ? '$16,497' : '$10,698'} height={H} over={!landed && move > 0.5 ? 1 : 0}/>
      <div style={{position: 'absolute', top: 54, left: 0, right: 0, bottom: 0}}>
        <DealCard deal={DEAL.dana} style={{position: 'absolute', left: 8, top: lerp(slot(1), slot(0), up)}}/>
        <DealCard deal={DEAL.noah} style={{position: 'absolute', left: 8, top: lerp(slot(2), slot(1), up)}}/>
        <DealCard deal={DEAL.marcus} style={{position: 'absolute', left: PIPE_COL + 20, top: lerp(slot(0), slot(1), down)}}/>
        <DealCard deal={DEAL.sam} style={{position: 'absolute', left: PIPE_COL + 20, top: lerp(slot(1), slot(2), down)}}/>
        <DealCard deal={landed ? DEAL.jamieBooked : DEAL.jamieSigned} lifted={liftAmt}
          style={{position: 'absolute', zIndex: 2, left: 8 + move * (PIPE_COL + 12), top: slot(0) - 10 * liftAmt,
            transform: `rotate(${1.5 * liftAmt}deg) scale(${1 + 0.04 * liftAmt})`}}/>
      </div>
    </div>
  );
}

function FollowUpBeat({beat, t}) {
  if (beat === 0) {
    return (
      <>
        <ProductBleed p={WI_P.wwhs} side="left" t={t} height={560} inset={-60}/>
        <AudiencePill label="Sales Reps" side="right"/>
        <div style={{position: 'absolute', right: 40, top: 70, ...rise(t, 0)}}><Scaled s={1.12} origin="top right" width={520}><ConversationThread t={t}/></Scaled></div>
      </>
    );
  }
  if (beat === 1) {
    return (
      <>
        <ProductBleed p={WI_P.vortex} side="right" t={t} height={560} inset={-80}/>
        <AudiencePill label="Your whole team" side="left"/>
        <div style={{position: 'absolute', left: 40, top: 96, ...rise(t, 0)}}><Scaled s={1.18} width={CAL_W}><CalendarWeek t={t}/></Scaled></div>
      </>
    );
  }
  return (
    <>
      <ProductBleed p={WI_P.evolve} side="right" t={t} height={560} inset={-90}/>
      <AudiencePill label="Owners & Managers" side="left"/>
      <div style={{position: 'absolute', left: 40, top: 92, ...rise(t, 0)}}><Scaled s={1.2} width={PIPE_COL * 2 + 12}><PipelineColumns t={t}/></Scaled></div>
    </>
  );
}

/* ═════════════════════ copy + section ═════════════════════ */
const WI_PROPS = [
  {
    key: 'onboarding', color: {solid: '#2563eb', tint: '#eff6ff', ink: '#1d4ed8'}, focus: ['left', 'right', 'left', 'right'], label: 'Quick onboarding', icon: 'Rocket', Beat: OnboardingBeat,
    title: 'Set up your account in minutes to start sending and closing proposals.',
    summary: 'A six-step Launchpad walks you from an empty workspace to a proposal wizard your reps can close with, and most of it is done for you.',
    bullets: [
      'One checklist, top to bottom: six steps and you’re ready to sell.',
      'Import your systems with photos and descriptions filled in. You just set the prices.',
      'Pick our agreement and presentation templates to go live instantly, or send us yours to customize.',
      'Connect Stripe and your financing partners, then start your first proposal.',
    ],
  },
  {
    key: 'pricing', color: {solid: '#e11d48', tint: '#fff1f2', ink: '#be123c'}, focus: ['left', 'right', 'left', 'right'], label: 'Pricing control', icon: 'SlidersHorizontal', Beat: PricingBeat,
    title: 'Protect your margin on every water system your reps sell.',
    summary: 'You set the floor and reps set their price above it, so no deal gets discounted into a loss.',
    bullets: [
      'Set a red line on any product. Only admins and managers see it.',
      'Reps can’t quote below the line. The field won’t let them.',
      'Above the line, each rep sets their own retail price, and their proposals use it.',
      'Products with no red line keep a fixed price reps can’t change.',
    ],
  },
  {
    key: 'presentation', color: {solid: '#b45309', tint: '#fffbeb', ink: '#b45309'}, focus: ['left', 'right', 'left', 'right'], label: 'In-home presentation', icon: 'Presentation', Beat: PresentationBeat,
    title: 'Give every homeowner the same winning water presentation.',
    summary: 'A guided wizard keeps every rep on your best pitch — their water, the right system, and the savings — on a tablet at the kitchen table.',
    bullets: [
      'Their ZIP’s public water report is waiting before you test. Log your own results and they take over.',
      'Build the system in front of them. The monthly payment updates at your financing rate.',
      'Show exactly what your maintenance plan covers, and what it costs each month.',
      'Close on a 20-year savings comparison against what they spend today.',
    ],
  },
  {
    key: 'virtual', color: {solid: '#7c3aed', tint: '#f5f3ff', ink: '#6d28d9'}, focus: ['right', 'left', 'right', 'right'], label: 'Virtual sales', icon: 'Send', Beat: VirtualBeat,
    title: 'Send water proposals customers sign from home.',
    summary: 'One link carries the whole pitch, so the homeowner who opens it Thursday night gets the presentation, not just a price.',
    bullets: [
      'Email the customer link straight from the proposal.',
      'No water test? They see their utility’s public EPA report, looked up from their ZIP.',
      'They compare your options and pick one from their phone.',
      'You get notified the moment they choose, and when they’re ready to sign.',
    ],
  },
  {
    key: 'grow', color: {solid: '#0e7490', tint: '#ecfeff', ink: '#0e7490'}, focus: ['right', 'left', 'right', 'right'], label: 'Upsells & coaching', icon: 'Sparkles', Beat: GrowBeat,
    title: 'Grow every ticket, and coach every rep.',
    summary: 'Add-ons and promotions are one tap away during the pitch, and every recorded appointment comes back scored with the next step to close.',
    bullets: [
      'Offer add-ons the moment a system is added. The price updates as you tap.',
      'Stack your promotions to close the gap. The agreement and invoice follow.',
      'Record the appointment, and AI transcribes and scores it in about 30 seconds.',
      'Managers see what went well, what to fix and the exact next step to close.',
    ],
  },
  {
    key: 'payments', color: {solid: '#047857', tint: '#ecfdf5', ink: '#047857'}, focus: ['left', 'left', 'right', 'left'], label: 'Payments & agreements', icon: 'FileSignature', Beat: PaymentsBeat,
    title: 'Get paid and signed before the deal goes cold.',
    summary: 'Financing, Stripe payments and a signed agreement in the same flow as the sale. Taking a check or cash? Record it and move on.',
    bullets: [
      'Customers apply with your lender, like U.S. Bank, or pay by card or bank through Stripe.',
      'Take a deposit now and collect the balance at install. Stripe confirms payment in seconds.',
      'They sign on any device. Draw it or type it, and the agreement is done.',
      'Every admin and manager hears the moment the deal closes.',
    ],
  },  {
    key: 'followup', color: {solid: '#c026d3', tint: '#fdf4ff', ink: '#a21caf'}, focus: ['right', 'left', 'left'], label: 'Follow-up & scheduling', icon: 'MessagesSquare', Beat: FollowUpBeat,
    title: 'Keep every water deal moving.',
    summary: 'Talk to the homeowner, book the install and watch the deal move, all from the deal itself.',
    bullets: [
      'Text, email and call homeowners right from the deal.',
      'Book the install, and it lands on Google Calendar too.',
      'Your deal board moves itself when customers open, sign, pay or book.',
    ],
  },
];


/* ── Phone layout ──────────────────────────────────────────────────────
 * A 600×760 portrait canvas. The top half shows the beat's control (the desktop scene,
 * cropped to `box` = [x, y, width] in desktop canvas px and scaled to fit); the bottom
 * half is the equipment, fully in frame, with the beat's bullet as a caption beside it.
 */
const M = (box, product, side, pill) => ({box, product, side, pill});
const WI_MOBILE = {
  onboarding: [M([40, 92, 710], 'wwhs', 'right', 'Owners'), M([210, 96, 710], 'croPro', 'left', 'Owners'),
               M([40, 150, 710], 'vortex', 'right', 'Owners'), M([210, 96, 710], 'evolve', 'left', 'Owners')],
  pricing: [M([36, 108, 667], 'wwhs', 'right', 'Owners & Managers'), M([356, 300, 560], 'wwhs', 'left', 'Sales Reps'),
            M([44, 222, 560], 'wwhs', 'right', 'Sales Reps'), M([218, 200, 706], 'croPro', 'left', 'Sales Reps')],
  presentation: [M([36, 104, 707], 'wwhs', 'right', 'Sales Reps'), M([250, 84, 680], 'croPro', 'left', 'Sales Reps'),
                 M([36, 110, 728], 'croPro', 'right', 'Sales Reps'), M([280, 88, 650], 'wwhs', 'left', 'Sales Reps & Homeowners')],
  virtual: [M([299, 140, 605], 'wwhs', 'left', 'Sales Reps'), M([190, 64, 487], 'wwhs', 'right', 'Homeowners'),
            M([262, 40, 437], 'vortex', 'right', 'Homeowners'), M([300, 130, 616], 'wwhs', 'left', 'Sales Reps')],
  grow: [M([191, 96, 739], 'vortex', 'right', 'Sales Reps'), M([36, 110, 676], 'wwhs', 'right', 'Sales Reps'),
         M([337, 76, 583], 'wwhs', 'left', 'Sales Reps'), M([337, 76, 583], 'wwhs', 'left', 'Owners & Managers')],
  payments: [M([190, 44, 730], 'wwhs', 'right', 'Homeowners'), M([40, 170, 638], 'wwhs', 'right', 'Homeowners'),
             M([286, 76, 634], 'wwhs', 'left', 'Homeowners'), M([40, 110, 616], 'wwhs', 'right', 'Owners & Managers')],  followup: [M([271, 122, 715], 'wwhs', 'left', 'Sales Reps'), M([53, 127, 648], 'vortex', 'right', 'Your whole team'),
             M([28, 141, 720], 'evolve', 'right', 'Owners & Managers')],
};

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(() => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const h = (e) => setReduced(e.matches);
    mq.addEventListener ? mq.addEventListener('change', h) : mq.addListener(h);
    return () => (mq.removeEventListener ? mq.removeEventListener('change', h) : mq.removeListener(h));
  }, []);
  return reduced;
}




function useWidth(ref, fallback) {
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => setW(el.clientWidth);
    fit();
    if (!('ResizeObserver' in window)) { window.addEventListener('resize', fit); return () => window.removeEventListener('resize', fit); }
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return w;
}

const wiVars = (p) => ({'--wi-solid': p.color.solid, '--wi-tint': p.color.tint, '--wi-ink': p.color.ink});

/* ── Feature grid ──────────────────────────────────────────────────────
 * Twelve cards, one function each. A card plays ONE beat of an existing value-prop scene,
 * cropped to that beat's control (WI_MOBILE boxes). Cards rest on the beat's finished
 * frame and only animate while hovered (mouse) or while centred on screen (touch), so
 * at most one plays at a time.
 */
const FEATURES = [
  {prop: 'presentation', beat: 0, icon: 'Droplets',    label: 'Water test',      dy: 58,      title: 'Show them their water.',              sub: 'Their ZIP’s local water report loads on its own. Log your test and it sits right on top.'},
  {prop: 'presentation', beat: 1, icon: 'Package',     label: 'System buildout', title: 'Build the system in front of them.',  sub: 'The monthly payment updates at your financing rate as you go.'},
  {prop: 'presentation', beat: 3, icon: 'TrendingUp',  label: 'Savings',         title: 'Close on the savings.',               sub: 'A 20-year comparison against what they spend today.'},
  {prop: 'pricing',      beat: 1, icon: 'ShieldCheck', label: 'Red-line pricing', dy: -56, title: 'Nobody sells below your floor.',     sub: 'Set a red line on any product. Reps can’t quote under it.'},
  {prop: 'grow',         beat: 0, icon: 'PlusCircle',  label: 'Add-ons',         title: 'Add-ons in one tap.',                 sub: 'Offer upgrades the moment a system is added. The price updates live.'},
  {prop: 'grow',         beat: 3, icon: 'Mic',         label: 'AI coaching',     title: 'Every pitch, scored by AI.',          sub: 'Record the appointment and get a score and next steps in about 30 seconds.'},
  {prop: 'virtual',      beat: 2, icon: 'Smartphone',  label: 'Remote sales',    title: 'They choose from their couch.',       sub: 'Send one link. They compare your options and pick one from their phone.'},
  {prop: 'payments',     beat: 0, icon: 'Landmark',    label: 'Financing',       title: 'Financing right in the proposal.',    sub: 'Apply with your lender, or pay by card or bank through Stripe.'},
  {prop: 'payments',     beat: 2, icon: 'PenLine',     label: 'E-signature',     title: 'Signed on any device.',               sub: 'Draw it or type it, and the agreement is done.'},
  {prop: 'followup',     beat: 0, icon: 'MessagesSquare', label: 'Texting & calls', isNew: true, title: 'Text and call from the deal.',      sub: 'Text, email and call homeowners right from the deal. Every reply stays with the customer it’s about.'},
  {prop: 'followup',     beat: 1, icon: 'CalendarDays',   label: 'Calendar',        isNew: true, title: 'Book the install. It’s on Google too.', sub: 'Installs and water tests land on your team’s calendar and sync to Google Calendar.'},
  {prop: 'followup',     beat: 2, icon: 'Columns3',       label: 'Pipelines',       isNew: true, title: 'A deal board that moves itself.',   sub: 'Cards move on their own when customers open, sign, pay or book. No dragging cards around.'},
];
const REST_T = BEAT * 0.9;          // finished state shown while a card is idle
const HOLD = 900;                   // linger on the finished state before replaying

function useCanHover() {
  const q = '(hover: hover) and (pointer: fine)';
  return !!(window.matchMedia && window.matchMedia(q).matches);
}

// Touch screens: a card plays while it sits in the middle band of the viewport.
function useCentered(ref, enabled) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting), {rootMargin: '-38% 0px -38% 0px'});
    io.observe(el);
    return () => io.disconnect();
  }, [enabled]);
  return on;
}

// Loops one beat while `playing`; snaps back to the finished frame when it stops.
function useBeatLoop(playing) {
  const [t, setT] = useState(null);
  useEffect(() => {
    if (!playing) { setT(null); return; }
    let raf, start = performance.now(), last = 0;
    const tick = (now) => {
      const e = (now - start) % (BEAT + HOLD);
      if (now - last >= 33) { last = now; setT(Math.min(e, BEAT * 0.97)); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);
  return t;
}

// Crop boxes were framed for the phone layout's 568×364 band; a 4:3 frame pads the box a
// little and centres the control vertically. Returns the .wi-canvas transform for width `w`.
function wiCrop(key, beat, dy, w) {
  const [bx, by, bw] = WI_MOBILE[key][beat].box;
  const cw = bw * 1.08;
  const x = bx - (cw - bw) / 2;
  const y = Math.max(0, Math.min(720 - cw * 0.75, by - (cw * 0.75 - bw * 364 / 568) / 2 + (dy || 0)));
  return `scale(${w / cw}) translate(${-x}px, ${-y}px)`;
}

function WiCard({f}) {
  const {useRef} = React;
  const prop = WI_PROPS.find(p => p.key === f.prop);
  const cardRef = useRef(null);
  const mediaRef = useRef(null);
  const reduced = usePrefersReducedMotion();
  const canHover = useCanHover();
  const [hover, setHover] = useState(false);
  const centered = useCentered(cardRef, !canHover);
  const playing = !reduced && (canHover ? hover : centered);
  const t = useBeatLoop(playing);
  const lt = t === null ? REST_T : t;
  const w = useWidth(mediaRef, 380);
  const crop = wiCrop(prop.key, f.beat, f.dy, w);
  const Beat = prop.Beat;
  return (
    // `reveal` lives on a wrapper: useReveal adds `visible` to it imperatively, and a
    // className React re-renders (is-playing) would wipe that and hide the card.
    <div className="reveal wig-cell">
    <article className={`wig-card${playing ? ' is-playing' : ''}`} ref={cardRef} style={wiVars(prop)}
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <div className="wig-media" ref={mediaRef} aria-hidden="true">
        <div className="wi-canvas" style={{transform: crop}}>
          <WiMobile.Provider value={true}><Beat beat={f.beat} t={lt}/></WiMobile.Provider>
        </div>
        {canHover && !reduced && <span className="wig-play" title="Hover to play"><Ic n="Play" size={12}/></span>}
      </div>
      <div className="wig-body">
        <span className="wig-tags"><span className="wig-label"><Ic n={f.icon} size={14}/>{f.label}</span>{f.isNew && <span className="wig-new">New</span>}</span>
        <h3 className="wig-title">{f.title}</h3>
        <p className="wig-sub">{f.sub}</p>
      </div>
    </article>
    </div>
  );
}

function WhatsInside() {
  return (
    <section className="features-section v2-features" id="features">
      <div className="section-inner">
        <div className="features-header reveal">
          <div>
            <div className="eyebrow">What's inside</div>
            <h2 className="section-title">Everything your rep needs.<br/><em style={{fontStyle: 'italic', color: 'var(--navy)'}}>Even when they aren't there.</em></h2>
          </div>
          <div>
            <p className="section-sub">Every tool works in both directions — a rep driving the tablet, or a homeowner scrolling the link alone on a Tuesday night.</p>
          </div>
        </div>

        <div className="wig">
          {FEATURES.map((f) => <WiCard key={f.prop + f.beat} f={f}/>)}
        </div>

        <p className="wi-also">
          <strong>Also inside:</strong> maintenance plans, rentals, offline mode, team updates, and CRM integrations with ServiceTitan, GoHighLevel, Housecall Pro, Jobber and more
        </p>

      </div>
    </section>
  );
}

// Plan pricing mirrors /sales/checkout-v2, /sales/start and the Treat Engine,
// Inc prices in lib/stripe.js — keep them in sync when any changes.
const PRICING_PLANS = {
  starter: {month:97,  year:997},
  pro:     {month:299, year:2999},
};

function PrIco({kind}) {
  return (
    <span className={`pr-ico ${kind}`}>
      {kind === 'plus'
        ? <svg viewBox="0 0 9 9"><path d="M4.5 1.5v6M1.5 4.5h6"/></svg>
        : <svg viewBox="0 0 9 9"><polyline points="1.5,4.5 3.5,6.5 7.5,2"/></svg>}
    </span>
  );
}

// "250 credits a month for proposals and ads" with an (i) that says what credits
// buy. Opens on hover, focus or tap; Escape or tapping away closes it.
// Mirrors the app's credit costs (treatprezi src/lib/credits.ts for documents,
// supabase/functions/_shared/adCredits.ts for TreatLeads ads: image 4, carousel 8, selfie video ~10).
function CreditsIncluded({credits}) {
  const [open, setOpen] = useState(false);
  const wrap = React.useRef(null);
  useEffect(() => {
    if (!open) return;
    const away = e => { if (wrap.current && !wrap.current.contains(e.target)) setOpen(false); };
    const esc = e => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <>
      <span className="pr-lead">{credits} credits</span> a month for proposals and ads
      <span className="pr-info-wrap" ref={wrap} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
        <button
          type="button"
          className="pr-info"
          aria-label="What credits are for"
          aria-expanded={open}
          onClick={() => setOpen(o => !o)}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
        >
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="8" cy="8" r="6.5"/><path d="M8 7.2v4"/><circle cx="8" cy="4.9" r=".6" fill="currentColor" stroke="none"/></svg>
        </button>
        {open && (
          <span className="pr-info-pop" role="tooltip">
            One pool of credits for everything ClearDeals and TreatLeads make for you. Spend it however you like.
            <span className="pr-pop-head">ClearDeals · about 2.5 a proposal</span>
            <ul>
              <li><b>Presentation · 2</b> — made for every proposal you start</li>
              <li><b>Agreement · 1</b> — when you generate one to close</li>
              <li><b>Install document · 1</b> — when you generate one</li>
            </ul>
            <span className="pr-pop-head tl">TreatLeads ads</span>
            <ul>
              <li><b>Image ad · 4</b></li>
              <li><b>Carousel · 8</b></li>
              <li><b>Selfie video ad · about 10</b> — longer videos use a little more</li>
            </ul>
            Plan credits refresh every month. Credits you buy never expire.
          </span>
        )}
      </span>
    </>
  );
}

function Pricing() {
  const [billing, setBilling] = useState('month');
  const [pending, setPending] = useState(null);

  const isYear = billing === 'year';
  const money = n => '$' + n.toLocaleString('en-US');
  const amountFor = key => isYear ? PRICING_PLANS[key].year : PRICING_PLANS[key].month;

  // The field tablet offer used to open a modal here first; it now runs after
  // checkout, on /sales/welcome, so an upsell can never cost us the card.
  //
  // Both intervals go straight to Stripe (goCheckout). /api/checkout picks the
  // real price and attaches the 7-day trial to monthly plans; annual bills up front.
  const startCheckout = async (key, el) => {
    if (pending) return;
    setPending(key);
    // Clicks are told apart by this event, not by the button text. Filter
    // Clarity on cta_pricing_<plan>_<interval>.
    try { if (window.clarity) window.clarity('event', `cta_pricing_${key}_${billing}`); } catch (e) {}
    const value = amountFor(key);
    // Fired on the buy click, before the checkout request, so Stripe being slow
    // or erroring can't drop them. Google Ads "CD | Opt-in" is the YouTube
    // campaign's primary conversion.
    try {
      if (window.fbq) fbq('track', 'AddToCart', {
        content_name: 'ClearDeals ' + key, content_ids: ['cleardeals-' + key + '-' + billing],
        content_type: 'product', value, currency: 'USD',
      });
    } catch (e) {}
    try {
      if (window.gtag) gtag('event', 'conversion', {send_to: 'AW-16631843401/zwjCCIOq9YkdEMmU1_o9', value, currency: 'USD'});
    } catch (e) {}
    const ok = await goCheckout({plan: key, interval: billing, cta: `pricing_${key}_${billing}`, el});
    if (!ok) setPending(null);
  };

  // Back from Stripe restores this page from the back-forward cache with the
  // buttons still disabled: re-enable them.
  useEffect(() => {
    const reset = e => { if (e.persisted) setPending(null); };
    window.addEventListener('pageshow', reset);
    return () => window.removeEventListener('pageshow', reset);
  }, []);

  // Trial language is monthly-only — annual bills up front, so the button and
  // the line under it must never promise a free trial while isYear.
  const ctaFor = name => isYear ? ('Get ' + name + ' →') : ('Try ' + name + ' free →');
  // One short line under each buy button. The trial itself is said once in the
  // banner and once on the button; annual has no trial and renews up front.
  const billedFor = () => isYear ? 'Renews yearly' : `Cancel before day ${TRIAL_DAYS + 1} and pay $0`;

  const noteFor = key => {
    // Monthly = Stripe with a 7-day trial. Annual bills up front, so nothing
    // here may promise a trial while isYear.
    if(!isYear) return <><span className="pr-note-save">First {TRIAL_DAYS} days free</span> · then {money(PRICING_PLANS[key].month)}/mo</>;
    const perMonth = Math.round(PRICING_PLANS[key].year / 12);
    const saved = PRICING_PLANS[key].month * 12 - PRICING_PLANS[key].year;
    return (
      <>{money(perMonth)}/mo billed annually · <span className="pr-note-save">save {money(saved)}</span></>
    );
  };

  const starterFeatures = [
    {kind:'head', text:"What's included"},
    {kind:'yes',  text:<CreditsIncluded credits="250"/>},
    {kind:'head-divided', text:<span className="pr-feat-brand"><i className="cd"/>ClearDeals · close the deal</span>},
    {kind:'yes',  text:<><span className="pr-lead">Residential</span> sales flow</>},
    {kind:'lim',  text:<><span className="pr-lead">1</span> office</>},
    {kind:'lim',  text:<>Up to <span className="pr-lead">5</span> users</>},
    {kind:'yes',  text:'Unlimited products'},
    {kind:'yes',  text:'Financing & Stripe integrations'},
    {kind:'yes',  text:'Unlimited pitch recordings & AI coaching'},
    {kind:'yes',  text:'Dedicated account manager'},
    {kind:'head-divided', text:<span className="pr-feat-brand"><i className="tl"/>TreatLeads · get the leads</span>},
    {kind:'tl',   text:<><span className="pr-lead">Image ads, carousels</span> and selfie video ads</>},
    {kind:'tl',   text:<><span className="pr-lead">Funnels</span> that book free water tests</>},
    {kind:'tl',   text:<><span className="pr-lead">Launch</span> to Facebook and Instagram from the chat</>},
    {kind:'tl',   text:'Your own ad account. No markup on ad spend'},
  ];
  const proFeatures = [
    {kind:'head', text:'Everything in Starter, plus'},
    {kind:'plus', text:<CreditsIncluded credits="1,000"/>},
    {kind:'plus', text:<>Room for <span className="pr-lead">4×</span> the proposals and ads</>},
    {kind:'plus', text:<><span className="pr-lead">Unlimited</span> users</>},
    {kind:'plus', text:<><span className="pr-lead">Unlimited</span> offices</>},
    {kind:'plus', text:<><span className="pr-lead">Commercial</span> sales flow</>},
    {kind:'plus', text:<><span className="pr-lead">Rentals</span> catalog</>},
    {kind:'plus', text:<>TreatLeads for <span className="pr-lead">every office</span></>},
  ];

  const renderFeatures = feats => (
    <ul className="pr-features">
      {feats.map((f,i) => {
        if(f.kind === 'head' || f.kind === 'head-divided') {
          return <li className={`pr-feat-head${f.kind === 'head-divided' ? ' divided' : ''}`} key={i}>{f.text}</li>;
        }
        return <li key={i}><PrIco kind={f.kind}/><span>{f.text}</span></li>;
      })}
    </ul>
  );

  const plans = [
    {
      key:'starter',
      name:'Starter',
      blurb:'For residential dealers running a single office with a small team.',
      featured:false,
      features:starterFeatures,
    },
    {
      key:'pro',
      name:'Pro',
      blurb:'For dealers running multiple offices, or selling commercial and rentals.',
      featured:true,
      features:proFeatures,
    },
  ];

  return (
    <section className="pricing-section v2-pricing" id="pricing">
      <div className="pricing-inner">
        <div className="pricing-head reveal">
          <div className="eyebrow">Pricing</div>
          <h2 className="section-title">One plan.<br/><em style={{fontStyle:'italic',color:'var(--navy)'}}>Get the leads. Close the deals.</em></h2>
          <p className="pricing-sub">Every plan comes with ClearDeals for proposals, signatures and payments, and TreatLeads for Facebook and Instagram ads that book water tests. One login, one bill.</p>
          <div className="pr-duo" aria-label="Included in every plan: ClearDeals and TreatLeads">
            <span className="pr-duo-chip"><img src="/uploads/cleardeals-logo-black.png" alt="ClearDeals" width="350" height="143"/></span>
            <span className="pr-duo-plus" aria-hidden="true">+</span>
            <span className="pr-duo-chip tl"><img src="/uploads/treatleads-logo.png" alt="TreatLeads" width="378" height="137"/></span>
            <span className="pr-duo-note">in every plan</span>
          </div>
        </div>

        <div className="pr-toggle-wrap reveal">
          <div className="pr-toggle" role="group" aria-label="Billing interval">
            <button type="button" className="pr-opt" aria-pressed={!isYear} onClick={() => setBilling('month')}>Monthly</button>
            <button type="button" className="pr-opt" aria-pressed={isYear} onClick={() => setBilling('year')}>Annual</button>
          </div>
        </div>

        <div className="pr-grid reveal">
          {plans.map(p => (
            <div className={`pr-card${p.featured ? ' featured' : ''}`} key={p.key} id={`plan-${p.key}`}>
              {p.featured && <span className="pr-ribbon">Most popular</span>}
              <div className="pr-name">{p.name}</div>
              <div className="pr-for">{p.blurb}</div>

              <div className="pr-price">
                <span className="pr-amt">{money(amountFor(p.key))}</span>
                <span className="pr-per">{isYear ? '/ year' : '/ month'}</span>
              </div>
              <div className="pr-note">{noteFor(p.key)}</div>

              <button
                type="button"
                className={`pr-btn solid${pending === p.key ? ' loading' : ''}`}
                disabled={pending !== null}
                data-cta={'pricing_' + p.key}
                onClick={e => startCheckout(p.key, e.currentTarget)}
              >
                <span className="pr-btn-text">{ctaFor(p.name)}</span>
                <span className="pr-btn-spinner" aria-hidden="true"></span>
              </button>
              <div className="pr-btn-note">{billedFor(p.key)}</div>

              <div className="pr-divider"></div>
              {renderFeatures(p.features)}
            </div>
          ))}
        </div>

        <div className="pr-alt reveal">
          Want to see it run first? <a href="/sales/demo" target="_blank" rel="noopener">Request a 30-minute demo</a> — we'll build a proposal with your catalog and your pricing, then send you the link so you can read it the way your customers will.
        </div>

        <div className="pr-foot reveal">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="var(--ink-muted)" strokeWidth="1.5"><circle cx="7" cy="7" r="6"/><path d="M7 5v3"/><circle cx="7" cy="9.5" r=".5" fill="var(--ink-muted)"/></svg>
          <span>Starter includes 250 credits a month and Pro 1,000, shared by proposals and ads, starting with your free week. Need more? Packs are 50 credits for $25, or turn on auto-reload and we'll add 50 whenever you run low. Plan credits refresh monthly; pack credits never expire. Ad spend isn't a credit: you pay Facebook directly from your own ad account. Upgrade, downgrade or cancel any time.</span>
        </div>
      </div>
    </section>
  );
}




function Footer({te}) {
  return (
    <footer className="footer">
      <div className="footer-inner">
        <div className="footer-top">
          {te ? (
            <div className="footer-brand">
              <img loading="lazy" src="/treat-engine-logo-white.png" alt="Treat Engine" style={{height: 30, width: 'auto'}}/>
              <p>ClearDeals and TreatLeads: one plan to get the leads and close the deals, built for residential water treatment dealers.</p>
            </div>
          ) : (
            <div className="footer-brand">
              <img loading="lazy" src="/uploads/cleardeals-logo-white.png" alt="ClearDeals by Treat Engine" style={{height: 44, width: 'auto'}}/>
              <p>Guided proposals, e-signatures and follow-up for residential water treatment dealers.</p>
            </div>
          )}
          {te ? (<>
            <div className="footer-col">
              <h4>Products</h4>
              <a href="/sales">ClearDeals</a>
              <a href="/ads">TreatLeads</a>
              <a href="/pricing">Pricing</a>
              <a {...trialProps('footer')}>Start free trial</a>
            </div>
            <div className="footer-col">
              <h4>Learn</h4>
              <a href="/sales/why">Why ClearDeals</a>
              <a href="/ads/why">Why TreatLeads</a>
              <a href="/sales/resources#videos">Video Tutorials</a>
              <a href="/sales/resources#updates">Product Updates</a>
            </div>
            <div className="footer-col">
              <h4>Treat Engine</h4>
              <a href="/home">Home</a>
              <a href="/blog">Blog</a>
              <a href="mailto:Info@TreatLeads.com">Info@TreatLeads.com</a>
              <a href="tel:+16173156471">+1 (617) 315-6471</a>
            </div>
          </>) : (<>
          <div className="footer-col">
            <h4>Product</h4>
            {PRODUCT_MENU.map(m => <a key={m.href} href={m.href}>{m.title}</a>)}
          </div>
          <div className="footer-col">
            <h4>ClearDeals</h4>
            <a href="/sales/why">Why ClearDeals</a>
            <a href="/sales/integrations">Integrations</a>
            <a href="/sales/ai">ChatGPT, Claude + Grok</a>
            <a href="/pricing">Pricing</a>
            <a href="/sales/resources#videos">Video Tutorials</a>
            <a href="/sales/resources#help">Help Articles</a>
            <a href="/sales/resources#updates">Product Updates</a>
            <a {...trialProps('footer')}>{CTA.start}</a>
          </div>
          <div className="footer-col">
            <h4>Treat Engine</h4>
            <a href="/ads">TreatLeads</a>
            <a href="/blog">Blog</a>
            <a href="mailto:Info@TreatLeads.com">Info@TreatLeads.com</a>
            <a href="tel:+16173156471">+1 (617) 315-6471</a>
          </div>
          </>)}
        </div>
        <div className="footer-bottom">
          <span className="footer-copy">© 2026 Treat Engine. All rights reserved.</span>
          <span className="footer-copy"><a href="/privacypolicy">Privacy</a> · <a href="/termsofservice">Terms</a></span>
        </div>
        <p className="footer-disclaimer">
          Results vary based on individual sales team experience, market conditions, and implementation. Historical results or customer testimonials do not guarantee future performance.
        </p>
      </div>
    </footer>
  );
}


const FAQS = [
    {q:'How is our product catalog loaded?', a:'In a few clicks. ClearDeals comes with a growing catalog of water treatment equipment from the major brands — pick the brands you sell, import the lineup, and edit the pricing to match yours. Anything that isn\'t in the catalog yet, from your own systems to add-ons and services, you can add yourself in minutes. The same catalog drives the in-home flow and the proposals you send remotely, so there is only ever one version to keep current.'},
    {q:'How long does setup take?', a:'Minutes, not weeks. Import your equipment from our product catalog or upload your own, add your company details and logo, and ClearDeals brands your presentation and agreement for you — you can send your first proposal the same day you sign up.'},
    {q:'Does ClearDeals integrate with my CRM?', a:'Yes. ClearDeals connects with the CRMs water treatment dealers use most — ServiceTitan, GoHighLevel, Housecall Pro and Jobber — and can be integrated with just about any other CRM you run. You don\'t have to set it up yourself, either: we offer done-for-you CRM integrations, so our team connects ClearDeals to your system and your leads, proposals and signed deals land where your office already works.'},
    {q:'Can I customize my presentation and agreement?', a:'Yes — our high-converting presentation and agreement templates are automatically branded with your company details, so you can run your first appointment on day one. Want to take it a step further? Add permitting forms, your warranties and your terms — just contact support and they\'ll take care of it.'},
    {q:'Does it pull public water quality data?', a:'Yes. ClearDeals can pull local results from the EPA Water Quality Portal, so homeowners see what\'s actually in their area\'s water before you recommend a system. Already tested the home? Upload your own water test results instead, and they go straight into the proposal — the homeowner\'s own numbers, right next to the system that fixes them.'},
    {q:'What financing options does ClearDeals support?', a:'ClearDeals integrates with major home service financing providers. Monthly payment estimates calculate in real time — inside the appointment and inside the link you send — with no separate application or redirect.'},
    {q:'Can I control what my techs can discount?', a:'Absolutely. You set minimum prices per product. Techs can move within your defined range but cannot go below the floor — and the same floor applies to proposals sent from the office, so nobody discounts their way out of your margin from a desk either.'},
  ];

/* ═══════════════ /sales sections (Figma: "/sales — V2 Redesign") ═══════════════ */

const Ck = ({children}) => <li className="v2-check"><i>✓</i><span>{children}</span></li>;

function V2Head({eyebrow, l1, l2, sub, center, dark}) {
  return (
    <div className={`v2-head${center ? ' center' : ''}${dark ? ' dark' : ''}`}>
      <div className="eyebrow">{eyebrow}</div>
      <h2>{l1}{l2 && <><br/><em>{l2}</em></>}</h2>
      {sub && <p>{sub}</p>}
    </div>
  );
}

/* ═══════════════ ClearDeals site nav ═══════════════
 * Product ▾ opens a mega menu (Close-style icon rows with one-line descriptions,
 * plus an iClosed-style featured strip). Integrations, AI assistants and
 * Pricing are plain links. Phones get a full-height panel with the same items.
 * Hover opens on desktop (with a short close delay so the pointer can travel),
 * click/Enter toggles, Escape closes and returns focus to the trigger. */
const PRODUCT_MENU = [
  {href: '/sales/in-home',   icon: 'Tablet',         title: 'In-home proposals', sub: 'Close at the kitchen table on a tablet'},
  {href: '/sales/remote',    icon: 'Send',           title: 'Remote proposals',  sub: 'One link. They choose, finance and sign'},
  {href: '/sales/inbox',     icon: 'MessagesSquare', title: 'Unified Inbox',     sub: 'AI follow-up that writes itself', ai: 'Clear AI'},
  {href: '/sales/reporting', icon: 'BarChart3',      title: 'Reporting',         sub: 'Pipelines, leaderboards and close rates'},
];
/* Resources ▾: one page (/sales/resources) with four tabs; the menu deep-links to each tab. */
const RESOURCE_TABS = [
  {id: 'videos',     icon: 'PlayCircle', title: 'Video Tutorials',  sub: 'Short walkthroughs of setup and selling'},
  {id: 'developers', icon: 'Code2',      title: 'Dev & API Docs',   sub: 'API keys, webhooks and AI assistant connections'},
  {id: 'help',       icon: 'LifeBuoy',   title: 'Help Articles',    sub: 'Step-by-step answers for every screen'},
  {id: 'updates',    icon: 'Rocket',     title: 'Product Updates',  sub: 'Everything we’ve shipped, newest first'},
];
const RESOURCES_MENU = RESOURCE_TABS.map(t => ({...t, href: '/sales/resources#' + t.id}));
/* Platform rows sit under the four product pages in the Product menu (Integrations answers
 * "does it work with my CRM?", so it stays one click from every page). */
const PLATFORM_MENU = [
  {href: '/sales/integrations', icon: 'Plug',     title: 'Integrations',           sub: 'Works with ServiceTitan, GoHighLevel and more'},
  {href: '/sales/ai',           icon: 'Sparkles', title: 'ChatGPT, Claude + Grok', sub: 'Your AI, plugged into your deals and catalog', brands: ['chatgpt', 'claude', 'grok']},
];
const NAV_LINKS = [
  {href: '/sales/why', label: 'Why ClearDeals'},
];
// Pricing lives in the Treat Engine strip above this bar (one page for ClearDeals + TreatLeads),
// not here, so it never reads as ClearDeals-only pricing (Samir, 2026-12-23).
const NAV_END = [];

const MegaItem = ({m, on, onClick}) => (
  <a href={m.href} className={`cd-mega-item${on ? ' on' : ''}`} onClick={onClick}>
    {m.brands
      ? <span className="cd-mega-ic cd-brand-tile" aria-hidden="true">{m.brands.map(k => <AiMark key={k} brand={aiBrand(k)} size={13}/>)}</span>
      : <span className={`cd-mega-ic${m.ai ? ' cai' : ''}`}><Ic n={m.icon} size={18}/></span>}
    <span>
      <b>{m.title}{m.ai && <i className="cai-pill">{m.ai}</i>}</b>
      <small>{m.sub}</small>
    </span>
  </a>
);

function CDNav() {
  const {useRef} = React;
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(null);           // desktop menu: 'product' | 'resources' | null
  const [mobile, setMobile] = useState(false);      // phone ClearDeals panel
  const closeTimer = useRef(null);
  const hoverAt = useRef(0);
  const triggers = useRef({});
  const menus = useRef({});
  const path = location.pathname.replace(/\/+$/, '');

  useEffect(() => {
    const h = () => setScrolled(window.scrollY > 30);
    h();
    window.addEventListener('scroll', h, {passive: true});
    return () => window.removeEventListener('scroll', h);
  }, []);

  useEffect(() => {
    if (!open && !mobile) return;
    const esc = e => {
      if (e.key !== 'Escape') return;
      const t = open && triggers.current[open];
      setOpen(null); setMobile(false);
      if (t) t.focus();
    };
    const away = e => {
      if (!open) return;
      const m = menus.current[open], t = triggers.current[open];
      if (m && !m.contains(e.target) && t && !t.contains(e.target)) setOpen(null);
    };
    document.addEventListener('keydown', esc);
    document.addEventListener('pointerdown', away);
    return () => { document.removeEventListener('keydown', esc); document.removeEventListener('pointerdown', away); };
  }, [open, mobile]);

  useEffect(() => {
    document.body.style.overflow = mobile ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [mobile]);

  const hoverOpen = (k) => { clearTimeout(closeTimer.current); if (open !== k) hoverAt.current = Date.now(); setOpen(k); };
  const hoverClose = () => { clearTimeout(closeTimer.current); closeTimer.current = setTimeout(() => setOpen(null), 160); };
  // The pointer's hover already opened it; a click a moment later must not close it again.
  const toggle = (k) => setOpen(o => (o === k && Date.now() - hoverAt.current < 500) ? k : (o === k ? null : k));
  const productActive = [...PRODUCT_MENU, ...PLATFORM_MENU].some(m => m.href === path);
  const resourcesActive = path === '/sales/resources';

  const menu = (k, label, active, wide, children) => (
    <li key={k} className="cd-has-menu" onMouseEnter={() => hoverOpen(k)} onMouseLeave={hoverClose}>
      <button type="button" ref={el => { triggers.current[k] = el; }} className={`cd-link${open === k || active ? ' on' : ''}`}
        aria-expanded={open === k} aria-controls={`cd-${k}-menu`} onClick={() => toggle(k)}>
        {label} <Ic n="ChevronDown" size={15} style={{transition: 'transform .2s', transform: open === k ? 'rotate(180deg)' : 'none'}}/>
      </button>
      <div id={`cd-${k}-menu`} ref={el => { menus.current[k] = el; }} className={`cd-mega${wide ? '' : ' narrow'}${open === k ? ' open' : ''}`} hidden={open !== k}>
        {children}
      </div>
    </li>
  );
  const plainLink = l => <li key={l.href}><a className={`cd-link${l.href === path ? ' on' : ''}`} href={l.href}>{l.label}</a></li>;

  return (
    <header className={`cd-header${scrolled && !mobile && !open ? ' scrolled' : ''}`}>
      {/* Treat Engine company strip: slim and quiet. Tucks away once the page scrolls. */}
      <nav className="cd-global" aria-label="Treat Engine">
        <div className="cd-global-in">
          <a href="/home" className="cd-global-logo" aria-label="Treat Engine home"><img src="/treat-engine-logo-white.png" alt="Treat Engine"/></a>
          <div className="cd-global-links">
            <a href="/home">Home</a>
            <a href="/ads">TreatLeads</a>
            <a href="/sales" className="on" aria-current="page">ClearDeals</a>
            <a href="/pricing">Pricing</a>
            <a href="/blog">Blog</a>
          </div>
          <span className="cd-global-end" aria-hidden="true"/>
        </div>
      </nav>

      {/* ClearDeals product bar: logo left, links dead center, Log in + trial right. */}
      <nav className="cd-bar" aria-label="ClearDeals">
        <div className="cd-bar-in">
          <a href="/sales" className="cd-bar-brand" aria-label="ClearDeals overview">
            <img src="/uploads/cleardeals-logo-black.png" alt="ClearDeals" width="98" height="40"/>
          </a>
          <ul className="cd-links">
            {menu('product', 'Product', productActive, true, <>
              <div className="cd-mega-eyebrow">The proposal engine for water treatment dealers</div>
              <div className="cd-mega-grid">
                {PRODUCT_MENU.map(m => <MegaItem key={m.href} m={m} on={m.href === path}/>)}
              </div>
              <div className="cd-mega-eyebrow cd-mega-sub">Platform</div>
              <div className="cd-mega-grid">
                {PLATFORM_MENU.map(m => <MegaItem key={m.href} m={m} on={m.href === path}/>)}
              </div>
              <a href="/sales#demo" className="cd-mega-feature">
                <img src="/uploads/hero/cleardeals-hero-poster.jpg" alt="" loading="lazy"/>
                <span>
                  <b>Watch a proposal get built in under a minute</b>
                  <small>Water test, system, care plan, savings and signature, recorded in the real app.</small>
                  <em>Watch the video →</em>
                </span>
              </a>
            </>)}
            {NAV_LINKS.map(plainLink)}
            {menu('resources', 'Resources', resourcesActive, false, <>
              <div className="cd-mega-eyebrow">Learn ClearDeals</div>
              {RESOURCES_MENU.map(m => <MegaItem key={m.id} m={m} onClick={() => setOpen(null)}/>)}
            </>)}
            {NAV_END.map(plainLink)}
          </ul>
          <div className="cd-bar-actions">
            <a href={`${APP_ORIGIN}/auth`} className="cd-login">{CTA.login}</a>
            <TrialButton cta="nav" label={CTA.start} className="cd-cta"/>
            <button type="button" className="cd-burger" aria-label={mobile ? 'Close menu' : 'Open menu'} aria-expanded={mobile} aria-controls="cd-mobile" onClick={() => setMobile(m => !m)}>
              <Ic n={mobile ? 'X' : 'Menu'} size={20}/>
            </button>
          </div>
        </div>
      </nav>

      <div id="cd-mobile" className={`cd-mobile${mobile ? ' open' : ''}`} hidden={!mobile}>
        <div className="cd-mobile-label">Product</div>
        <div className="cd-mobile-sub">
          {[...PRODUCT_MENU, ...PLATFORM_MENU].map(m => <MegaItem key={m.href} m={m} on={m.href === path}/>)}
        </div>
        <a href="/sales" className="cd-mobile-row" onClick={() => setMobile(false)}>Overview</a>
        {[...NAV_LINKS, ...NAV_END].map(l => <a key={l.href} href={l.href} className="cd-mobile-row" onClick={() => setMobile(false)}>{l.label}</a>)}
        <div className="cd-mobile-label">Resources</div>
        <div className="cd-mobile-sub">
          {RESOURCES_MENU.map(m => <MegaItem key={m.id} m={m} onClick={() => setMobile(false)}/>)}
        </div>
        <div className="cd-mobile-foot">
          <TrialButton cta="nav_mobile" label={CTA.try} className="v2-btn primary"/>
          <a href={`${APP_ORIGIN}/auth`} className="v2-btn ghost">{CTA.login}</a>
          <span>{TRIAL_LINE}</span>
        </div>
      </div>
    </header>
  );
}

/* The hero clip: the real app, recorded (not a mock) in the Tarheel Pure Water demo workspace.
 * Puronics softener + RO with an add-on → care plan → Guided Proposal → costs & savings. Muted,
 * looping, no controls; reduced-motion visitors get the first frame as a still. */
function HeroClip() {
  // Always autoplays, phones included (same as desktop). iOS only autoplays when the
  // `muted` ATTRIBUTE is present, and React sets it as a property only, so we set both
  // and call play(). Low Power Mode still blocks it: retry on the first touch/scroll.
  const ref = React.useRef(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.muted = true; v.defaultMuted = true; v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
    const tryPlay = () => { if (v.paused) { const p = v.play(); if (p && p.catch) p.catch(() => {}); } };
    tryPlay();
    const evts = ['touchstart', 'scroll', 'click'];
    const onFirst = () => { tryPlay(); evts.forEach(e => window.removeEventListener(e, onFirst)); };
    evts.forEach(e => window.addEventListener(e, onFirst, {passive: true}));
    return () => evts.forEach(e => window.removeEventListener(e, onFirst));
  }, []);
  return (
    <video ref={ref} className="v2-clip" poster="/uploads/hero/cleardeals-hero-poster.jpg" autoPlay muted loop playsInline
      preload="auto" aria-label="ClearDeals in action: building a water treatment proposal, then the homeowner's guided proposal">
      <source src="/uploads/hero/cleardeals-hero.webm" type="video/webm"/>
      <source src="/uploads/hero/cleardeals-hero.mp4" type="video/mp4"/>
    </video>
  );
}

/* Real-app recording for a product page (made with /cd-website-animations in the Tarheel demo
 * workspace). Same treatment as the main hero: browser frame, muted loop, poster for
 * reduced motion. `clip` = 'in-home/cd-in-home' → /uploads/in-home/cd-in-home.{webm,mp4} + -poster.jpg. */
function ProductClip({clip, label, phone}) {
  const reduced = usePrefersReducedMotion();
  if (phone) return (
    <div className="cd-phone">
      <div className="cd-phone-status" aria-hidden="true">
        <b>9:41</b><span className="cd-phone-notch"/>
        <span className="cd-phone-icons"><i/><i/><i/><em/></span>
      </div>
      <video className="cd-phone-clip" poster={`/uploads/${clip}-poster.jpg`} autoPlay={!reduced} muted loop playsInline
        preload={reduced ? 'none' : 'auto'} aria-label={label}>
        <source src={`/uploads/${clip}.mp4`} type="video/mp4"/>
        <source src={`/uploads/${clip}.webm`} type="video/webm"/>
      </video>
    </div>
  );
  return (
    <div className="cd-clip">
      <div className="cd-clip-bar" aria-hidden="true"><i/><i/><i/><span>cleardeals.treatengine.com</span></div>
      <video className="v2-clip" poster={`/uploads/${clip}-poster.jpg`} autoPlay={!reduced} muted loop playsInline
        preload={reduced ? 'none' : 'auto'} aria-label={label}>
        <source src={`/uploads/${clip}.mp4`} type="video/mp4"/>
        <source src={`/uploads/${clip}.webm`} type="video/webm"/>
      </video>
    </div>
  );
}

function V2Hero() {
  return (
    <header className="v2-hero">
      <span className="v2-badge">#1 proposal &amp; sales tool for water treatment dealers</span>
      <h1>Upgrade Your <span style={{whiteSpace: 'nowrap'}}>In-Home</span> <em style={{whiteSpace: 'nowrap'}}>(&amp; Remote)</em><br/>Water Sales Process</h1>
      <p className="v2-hero-sub">Quickly pull the water quality report, lay out system and service options, visualize the savings, and handle financing, invoicing and signatures.</p>
      <div className="v2-hero-ctas">
        <TrialButton cta="hero"/>
      </div>
      <div className="v2-hero-meta">
        <strong>{TRIAL_LINE}</strong> · Live in minutes
      </div>
      <div className="v2-show" id="demo">
        <div className="v2-video">
          <HeroClip/>
        </div>
      </div>
    </header>
  );
}

function V2Proof() {
  const logos = [
    ['Kinetico of SW Idaho', '/uploads/kinetico-sw-idaho.png'], ['Watersurgeon', '/uploads/watersurgeon.webp'],
    ['Miami Alkaline Water', '/uploads/miami-alkaline.webp'], ['Lux Pure Alkaline', '/uploads/lux.webp', 1],
    ['Culligan', '/uploads/culligan.webp'], ['Alka Magnum', '/uploads/alka-magnum.webp'],
    ['One Green Filter', '/uploads/one-green-filter.webp'], ['Select Source Water', '/uploads/select-source.webp', 1],
    ['Tarheel Pure Water', '/uploads/tarheel.webp', 1], ['Kevin’s Soft Water', '/uploads/kevins-soft-water.webp'],
  ];
  return (
    <section className="v2-proof">
      <div className="v2-proof-label">Trusted by water treatment dealers across the U.S.</div>
      <div className="v2-logos">
        {logos.map(([n, src, tall]) => <img loading="lazy" key={n} src={src} alt={n} title={n} className={tall ? 'tall' : ''}/>)}
      </div>
      <div className="v2-stats">
        <div className="v2-stat"><b>30%+</b><span>average lift in first-visit close rate</span></div>
        <div className="v2-stat"><b>$800+</b><span>increase in average deal value</span></div>
        <div className="v2-stat"><b>5 min</b><span>to build a full proposal</span></div>
      </div>
    </section>
  );
}

function V2Ways() {
  return (
    <section className="v2-sec white" id="ways">
      <div className="v2-in">
        <div className="v2-split">
          <V2Head eyebrow="Two ways to sell" l1="One proposal engine." l2="Two ways to close."/>
          <p>67% of water treatment sales that don't close on the first visit never close at all. ClearDeals runs the same guided proposal whether your rep is at the kitchen table or three counties away.</p>
        </div>
        <div className="v2-ways">
          <div className="v2-way">
            <div className="v2-way-media"><img loading="lazy" src="/uploads/cleardeals-in-use.webp" alt="Water technician walking a homeowner through a ClearDeals proposal on a tablet"/></div>
            <div className="v2-way-body">
              <span className="v2-pill" style={{alignSelf:'flex-start',textTransform:'uppercase',letterSpacing:'.06em',fontSize:11}}>In the home</span>
              <h3>Close at the kitchen table</h3>
              <p>Your rep builds the proposal live on a tablet — water test, recommended system, savings math, financing — and asks for the sale while they're still sitting there.</p>
              <ul className="v2-checks">
                <Ck>Test results, system and price assembled in front of the homeowner</Ck>
                <Ck>Signature and deposit captured before the truck leaves</Ck>
                <Ck>Runs fully offline — basements, well houses, dead zones</Ck>
              </ul>
              <span className="v2-way-tag">At the kitchen table →</span>
            </div>
          </div>
          <div className="v2-way dark">
            <div className="v2-way-media"><img loading="lazy" src="/uploads/cleardeals-remote-proposal.webp" alt="A ClearDeals proposal open on a laptop and a phone"/></div>
            <div className="v2-way-body">
              <span className="v2-pill" style={{alignSelf:'flex-start',textTransform:'uppercase',letterSpacing:'.06em',fontSize:11}}>Remote</span>
              <h3>Close from three counties away</h3>
              <p>Build it from the office and send the link. Pull the local water quality report for the address and let published utility data make the case — they walk the same sequence and sign at the bottom.</p>
              <ul className="v2-checks">
                <Ck>Public water-quality report for their address, not a sales claim</Ck>
                <Ck>Quote referrals and out-of-area homes without the drive</Ck>
                <Ck>"Let me think about it" gets the full walkthrough again</Ck>
              </ul>
              <span className="v2-way-tag">Sent, opened, signed →</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function V2Audiences() {
  const A = [
    {who: 'Owners & Managers', bar: 'var(--navy)', bg: '#e8ecf5', fg: 'var(--navy)', title: 'Control the price.\nSee every deal.',
     items: ['Set a red line so no deal loses money', 'Get a heads-up the moment a deal closes', 'Coach reps with scored pitch recordings']},
    {who: 'Sales Reps', bar: 'var(--blue)', bg: 'var(--blue-light)', fg: 'var(--blue-dark)', title: 'Pitch it right.\nGet it signed.',
     items: ['Your best pitch, step by step — in person or by link', 'Prices, financing and add-ons in a few taps', 'Works offline in basements and well houses']},
    {who: 'Homeowners', bar: '#16a34a', bg: '#ecfdf3', fg: '#16a34a', title: 'A proposal that\nfinally makes sense.',
     items: ['Their own water report, not a sales claim', 'A clear monthly payment and 20-year savings', 'Sign on any device — at the table or at home']},
  ];
  return (
    <section className="v2-sec cream">
      <div className="v2-in">
        <V2Head center eyebrow="Who it's for" l1="One tool. Three people" l2="it has to win over."/>
        <div className="v2-aud">
          {A.map(a => (
            <div className="v2-aud-card" key={a.who}>
              <span className="bar" style={{background: a.bar}}/>
              <span className="v2-pill" style={{alignSelf:'flex-start', background: a.bg, color: a.fg}}>{a.who}</span>
              <h3>{a.title}</h3>
              <ul className="v2-checks">
                {a.items.map(t => <li className="v2-check" key={t}><i style={{background: a.bg, color: a.fg}}>✓</i><span>{t}</span></li>)}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function V2Compare() {
  const rows = [
    ['A paper quote or a PDF attachment', 'One guided proposal they actually walk through'],
    ['Price changes from rep to rep', 'Your pricing, with a red line nobody can go under'],
    ['"Let me think about it"', 'Signed with a deposit — at the table or from their couch'],
    ['Financing is a phone call next week', 'Financing offered right inside the proposal'],
    ['Every rep pitches it their own way', 'Every rep runs your best pitch, step by step'],
    ['Follow-up calls nobody returns', 'They get a link, and you see when they open it'],
  ];
  return (
    <section className="v2-sec cream">
      <div className="v2-in">
        <V2Head center eyebrow="Why dealers switch" l1="Stop losing deals" l2="you should have closed."
          sub={'Most deals aren’t lost on price. They’re lost on a messy quote and a "let me think about it." Here’s what changes.'}/>
        <div className="v2-cmp">
          <div className="v2-cmp-col">
            <h3>The old way</h3>
            {rows.map(([o]) => <div className="v2-cmp-row" key={o}><i>✕</i>{o}</div>)}
          </div>
          <div className="v2-cmp-col new">
            <h3>With ClearDeals</h3>
            {rows.map(([, n]) => <div className="v2-cmp-row" key={n}><i>✓</i>{n}</div>)}
          </div>
        </div>
        <div className="v2-center-cta"><TrialButton cta="compare" label={CTA.start}/></div>
        <div className="why-cmp-link"><a href="/sales/why#compare">See how we compare to ServiceTitan, GoHighLevel and Housecall Pro →</a></div>
      </div>
    </section>
  );
}

/* ── Live in minutes ──────────────────────────────────────────────────────
 * The four setup steps play in order, like a quick run through sign-up: the active
 * card animates and lights up, the others rest on their finished state, and the
 * progress bar under them fills as the run goes. Hover (or tap) a card to jump to it.
 * Step 1 mirrors the brand-catalog import on /sales/start; step 2 uses the real
 * presentation-style covers (treatprezi public/presentation-styles).
 */
const STEP_DUR = [5600, 5600, 4800, 4800];
const CAT_BRANDS = [['Aerus', 'ae-wc200.webp'], ['Canopus', 'cn-200.webp'], ['Culligan', 'cul-smart-he.webp'], ['EcoWater', 'eco-ecr3700.webp']];
const CAT_PRODUCTS = [['Smart HE Softener', 'Softeners', 'cul-smart-he.webp'], ['Smart HE Twin', 'Softeners', 'cul-smart-he-twin.webp'], ['Salt-Free Conditioner', 'Conditioners', 'cul-salt-free.webp'],
  ['Smart HE Filter', 'Filters', 'cul-smart-he-filter.webp'], ['Smart RO', 'Drinking water', 'cul-smart-ro.webp'], ['Iron-Cleer', 'Filters', 'cul-iron-cleer.webp']];
const CAT_TOTAL = 25;
const STYLES = [['classic', 'Classic'], ['editorial', 'Fresh Pour'], ['bold', 'Clear & Bold'], ['marble', 'Marble'], ['ironclad', 'Ironclad']];
const LENDERS = ['foundation-finance-mark.png', 'aqua-finance-mark.png', 'goodleap-logo.jpg', 'usbank-logo.png', 'greensky-mark.png', 'synchrony-mark.png', 'service-finance-mark.png', 'wisetack-mark.png'];
const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
const span = (t, a, d) => ease((t - a) / d);          // 0→1 over [a, a+d]

function StepCatalog({t}) {
  const open = t > 900 && t < 2100;
  const hl = t < 1500 ? 0 : 2;                          // highlight walks down to Culligan
  const picked = t >= 2100;
  const prep = span(t, 2300, 2500);
  const done = t >= 4900;
  const ready = Math.round(prep * CAT_TOTAL);
  return (
    <div className="sc">
      <div className={`sc-picker${picked ? ' picked' : ''}`}>
        {picked ? <img loading="lazy" src="/images/catalog/cul-smart-he.webp" alt=""/> : null}
        <span className="sc-pick-txt"><b>{picked ? 'Culligan' : 'Select your brand'}</b><small>{picked ? `${CAT_TOTAL} products` : '11 major brands + independent'}</small></span>
        <span className={`sc-chev${open ? ' up' : ''}`}>⌄</span>
      </div>
      <div className="sc-list" style={{opacity: open ? 1 : 0, transform: `translateY(${open ? 0 : -6}px)`}}>
        {CAT_BRANDS.map(([n, img], i) => (
          <div className={`sc-opt${i === hl ? ' hl' : ''}`} key={n}><img loading="lazy" src={`/images/catalog/${img}`} alt=""/>{n}</div>
        ))}
      </div>
      <div className="sc-preview" style={{opacity: picked ? 1 : 0.35}}>
        <div className={`sc-status${done ? ' done' : ''}`}>
          <span>{done ? `✓ ${CAT_TOTAL} products ready` : picked ? 'Preparing your catalog…' : '186 products, ready to load'}</span>
          {picked && !done && <span className="n">{ready} / {CAT_TOTAL}</span>}
        </div>
        <div className="sc-meter"><i style={{width: `${picked ? prep * 100 : 0}%`, background: done ? '#16a34a' : undefined}}/></div>
        <div className="sc-grid">
          {CAT_PRODUCTS.map(([n, c, img], i) => {
            const on = picked && prep >= (i + 1) / CAT_PRODUCTS.length - 0.02;   // tiles light up in step with the counter
            return (
              <div className={`sc-prod${on ? ' on' : ''}`} key={n}>
                <span className="ok"/>
                <div className="ph"><img loading="lazy" src={`/images/catalog/${img}`} alt=""/></div>
                <b>{n}</b>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function StepTemplates({t}) {
  // Walk through every style, then settle back on Classic.
  const sel = t >= STEP_DUR[1] - 600 ? 0 : Math.min(STYLES.length - 1, Math.floor(t / 1000));
  return (
    <div className="stp">
      <div className="stp-main">
        {STYLES.map(([id, name], i) => (
          <img loading="lazy" key={id} src={`/uploads/presentation-styles/${id}/cover-sm.jpg`} alt={`${name} presentation template`} style={{opacity: i === sel ? 1 : 0, transform: `scale(${i === sel ? 1 : 1.03})`}}/>
        ))}
        <span className="stp-name">{STYLES[sel][1]}</span>
      </div>
      <div className="stp-thumbs">
        {STYLES.map(([id], i) => <img loading="lazy" key={id} className={i === sel ? 'on' : ''} src={`/uploads/presentation-styles/${id}/cover-sm.jpg`} alt=""/>)}
      </div>
      <span className="v2-ui-note">✓ Your logo &amp; brand colors applied</span>
    </div>
  );
}

function StepAgreement({t}) {
  const drop = span(t, 700, 600);
  const up = span(t, 1300, 1100);
  const fields = ['Customer name', 'Address', 'System & price', 'Signature', 'Date'];
  const ready = t >= 4000;
  return (
    <div className="sa">
      <div className={`sa-drop${t < 700 ? ' pulse' : ''}`}><span className="ic">⤒</span><b>Drop PDF or DOCX</b></div>
      <div className="v2-file" style={{opacity: drop, transform: `translateY(${(1 - drop) * -14}px)`}}>
        <span className="pdf">PDF</span>
        <div style={{flex: 1, minWidth: 0}}><b>Purchase-Agreement.pdf</b>
          <div className="sa-bar"><i style={{width: `${up * 100}%`}}/></div>
        </div>
        <span className="ok" style={{opacity: up >= 1 ? 1 : 0}}>✓</span>
      </div>
      <div className="sa-fields">
        {fields.map((f, i) => <span key={f} className={t > 2500 + i * 280 ? 'on' : ''}>✓ {f}</span>)}
      </div>
      <div className={`sa-ready${ready ? ' on' : ''}`}>{ready ? '✓ Ready for e-signature' : 'Mapping fields…'}</div>
    </div>
  );
}

function StepPayments({t}) {
  const state = t < 900 ? 0 : t < 1500 ? 1 : 2;           // connect → connecting → connected
  return (
    <div className="sp">
      <div className="v2-stripe">
        <img loading="lazy" src="/uploads/whats-inside/stripe-wordmark.svg" alt="Stripe"/>
        {state === 0 && <span className="sp-btn">Connect</span>}
        {state === 1 && <span className="sp-btn busy"><i className="spin"/>Connecting</span>}
        {state === 2 && <span className="v2-conn">● Connected</span>}
      </div>
      <div className="v2-ui-label">FINANCING PARTNERS</div>
      <div className="v2-lenders">
        {LENDERS.map((l, i) => {
          const k = span(t, 1700 + i * 200, 350);
          return <span key={l} style={{opacity: k, transform: `scale(${0.7 + k * 0.3})`}}><img loading="lazy" src={`/uploads/lenders/${l}`} alt=""/></span>;
        })}
      </div>
      <div className="sp-foot" style={{opacity: span(t, 3500, 400)}}>Offers show up in every proposal</div>
    </div>
  );
}

const STEP_UI = [StepCatalog, StepTemplates, StepAgreement, StepPayments];
const STEP_COPY = [
  ['Import your product catalog', 'Pick your brand and we load every system with photos and descriptions. You just set prices.'],
  ['Choose a presentation template', 'Pick a ready-made, branded presentation — your logo and colors applied automatically — or send us yours.'],
  ['Upload your agreement', 'Drop in your purchase agreement and we map the fields — or go live instantly on the ClearDeals Standard agreement.'],
  ['Connect Stripe & financing', 'Link Stripe for deposits and invoices, then add the lenders you already work with.'],
];

function V2Steps() {
  const {useRef} = React;
  const ref = useRef(null);
  const reduced = usePrefersReducedMotion();
  const [inView, setInView] = useState(false);
  const [active, setActive] = useState(0);
  const [t, setT] = useState(0);
  const tRef = useRef(0), aRef = useRef(0);
  useEffect(() => {
    const el = ref.current;
    if (!el || !('IntersectionObserver' in window)) { setInView(true); return; }
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), {threshold: 0.3});
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!inView || reduced) return;
    let raf, last = performance.now(), acc = 0;
    const tick = (now) => {
      const dt = Math.min(64, now - last); last = now;
      tRef.current += dt;
      if (tRef.current >= STEP_DUR[aRef.current] + 700) { tRef.current = 0; aRef.current = (aRef.current + 1) % 4; setActive(aRef.current); }
      acc += dt; if (acc >= 33) { acc = 0; setT(tRef.current); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [inView, reduced]);
  const go = (i) => { aRef.current = i; tRef.current = 0; setActive(i); setT(0); };
  const fill = reduced ? 1 : (active + Math.min(1, t / STEP_DUR[active])) / 4;
  return (
    <section className="v2-sec white" id="get-started" ref={ref}>
      <div className="v2-in">
        <div className="v2-split">
          <V2Head eyebrow="Getting started" l1="Live in minutes." l2="First proposal same day."/>
          <p>No implementation project, no waiting on us. Sign up, follow four quick steps, and start building, sending and closing proposals within minutes.</p>
        </div>
        <div className="v2-steps">
          {STEP_UI.map((UI, i) => {
            const on = !reduced && i === active;
            const st = on ? t : STEP_DUR[i];          // idle cards rest on their finished state
            return (
              <div className={`v2-step${on ? ' on' : ''}`} key={i} onMouseEnter={() => !reduced && i !== active && go(i)} onClick={() => !reduced && go(i)}>
                <div className="v2-step-ui"><UI t={st}/></div>
                <div className="v2-step-body"><span className="v2-step-num">{i + 1}</span><h3>{STEP_COPY[i][0]}</h3><p>{STEP_COPY[i][1]}</p></div>
              </div>
            );
          })}
        </div>
        <div className="v2-strip">
          <span>Sign up</span><span className="track"><span style={{width: `${fill * 100}%`}}/></span><span>First proposal sent — same day</span>
          <TrialButton cta="steps" label={CTA.start} className="v2-btn light"/>
        </div>
      </div>
    </section>
  );
}

function V2Integrations() {
  // Logos of the software ClearDeals connects to. Real connection paths only: a built-in
  // CRM webhook, a public API and webhooks (with GoHighLevel / Zapier / n8n guides);
  // the rest connect through Zapier or the API, set up for the dealer. Add a logo here
  // only once there is a working way to connect it.
  const tools = [
    ['servicetitan.svg', 'ServiceTitan'],
    ['housecall-pro.webp', 'Housecall Pro', 'dim'],
    ['jobber.svg', 'Jobber'],
    ['highlevel.svg', 'HighLevel'],
    ['zapier.svg', 'Zapier'],
    ['hubspot.svg', 'HubSpot'],
  ];
  return (
    <section className="v2-sec cream" id="integrations">
      <div className="v2-in">
        <V2Head center eyebrow="Integrations" l1="Works with the software" l2="and AI you already use."
          sub="Leads come in from your CRM. Signed deals go back to it. And now ChatGPT, Claude or Grok can run it for you."/>
        <div className="v2-integ-grid">
          {tools.map(([f, name, cls]) => (
            <div className="v2-integ" key={name}><img loading="lazy" src={`/uploads/integrations/${f}`} alt={name} className={cls || ''}/></div>
          ))}
        </div>
        <a href="/sales/ai" className="v2-ai-band">
          <div className="v2-ai-copy">
            <span className="v2-ai-new">New</span>
            <b>Run ClearDeals from ChatGPT, Claude or Grok</b>
            <span>Ask who’s closing this month, or have it update your prices and packages. It shows you every change before anything is saved.</span>
          </div>
          <div className="v2-ai-logos">
            {AI_BRANDS.map(b => (
              <span className="v2-ai-chip" key={b.key}><AiMark brand={b} size={22}/>{b.name}</span>
            ))}
          </div>
          <span className="v2-ai-go" aria-hidden="true">→</span>
        </a>
        <div className="v2-integ-foot">Running something else? We'll connect it for you. <a href="/sales/integrations" className="v2-btn ghost" style={{padding:'10px 16px',fontSize:14}}>See all integrations →</a></div>
      </div>
    </section>
  );
}

function V2Results() {
  return (
    <section className="v2-sec cream" style={{paddingTop: 110, paddingBottom: 110}}>
      <div className="v2-in">
        <div className="v2-quote">
          <div>
            <div className="mark">“</div>
            <blockquote>It's a game changer. This is what dealers and the industry have been missing.</blockquote>
            <div className="v2-who">
              <span className="logo"><img loading="lazy" src="/uploads/select-source.webp" alt="Select Source Water"/></span>
              <div><b>Ryan Neill</b><span>Select Source Water</span></div>
            </div>
          </div>
          <div className="v2-metrics">
            <div className="v2-metric"><b>30%+</b><span>first-visit close rate lift</span></div>
            <div className="v2-metric"><b>$800+</b><span>higher average deal</span></div>
            <div className="v2-metric"><b>5 min</b><span>to a full proposal</span></div>
          </div>
        </div>
      </div>
    </section>
  );
}

function V2FAQ({items = FAQS, l2 = 'ClearDeals.'}) {
  const [open, setOpen] = useState(0);
  return (
    <section className="v2-sec cream" id="faq">
      <div className="v2-in v2-faq">
        <div className="v2-faq-left">
          <V2Head eyebrow="Common questions" l1="Questions about" l2={l2}/>
          <p>Still deciding? See it run with your own catalog and pricing.</p>
          <a href="/sales/demo" target="_blank" rel="noopener" className="v2-btn ghost" style={{padding:'11px 18px',fontSize:14}}>Book a 30-min demo →</a>
        </div>
        <div className="faq-list">
          {items.map((f, i) => (
            <div key={i} className={`faq-item ${open === i ? 'open' : ''}`}>
              <div className="faq-q" onClick={() => setOpen(open === i ? null : i)}>
                <span className="faq-q-text">{f.q}</span>
                <svg className="faq-icon" width="18" height="18" viewBox="0 0 18 18" fill="none"><path d="M9 4v10M4 9h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>
              </div>
              <div className="faq-a">{f.a}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function V2Final() {
  return (
    <section className="v2-final" id="book">
      <div className="v2-final-card">
        <div>
          <img src="/uploads/cleardeals-logo-white.png" alt="ClearDeals by Treat Engine" className="v2-final-logo" width="345" height="143"/>
          <h2>Turn every proposal<br/><em>into an install.</em></h2>
          <p>Five minutes at the kitchen table, or one link to an address nobody is driving to.</p>
          <ul className="v2-checks">
            <Ck>Branded proposal — at the table or as a link</Ck>
            <Ck>E-signature, financing &amp; deposits</Ck>
            <Ck>Live on your device in minutes</Ck>
            <Ck>30-day results guarantee</Ck>
          </ul>
        </div>
        <div className="v2-final-go">
          <TrialButton cta="final"/>
          <span>{TRIAL_LINE} · Cancel anytime</span>
        </div>
      </div>
    </section>
  );
}

/* ═══════════════ Product pages (/sales/in-home, /remote, /reporting; /inbox is InboxPage) ═══════════════
 * One template: hero (copy + media), four benefit points, then real-UI scene cards
 * from the FEATURES library, then the shared closing card. Copy is plain and
 * concrete; every claim maps to something that ships today. */
const featureFor = (prop, beat) => FEATURES.find(f => f.prop === prop && f.beat === beat);

const PRODUCT_PAGES = {
  'in-home': {
    title: 'In-home proposals', icon: 'Tablet',
    h1: 'Close it at the kitchen table.', em: 'Before the truck leaves.',
    sub: 'Your rep walks the homeowner through their water, the system, the monthly payment and the savings on a tablet. Then they get the signature and the deposit right there.',
    media: {clip: 'in-home/cd-in-home', label: 'A sales rep building a water treatment proposal in ClearDeals: water quality, system and add-ons, savings, financing and a discount'},
    points: [
      ['Droplets', 'Their water, on screen', 'The local water report for their ZIP loads on its own. Log your own test right on top.'],
      ['Package', 'Build the system live', 'Add equipment, add-ons and a care plan. The monthly payment updates as you go.'],
      ['ShieldCheck', 'Your price, every time', 'Red lines keep every rep above your floor. Nobody discounts away your margin.'],
      ['PenLine', 'Signed and paid on the spot', 'E-signature, financing, or a card or bank deposit before you stand up.'],
    ],
    cards: [['presentation', 0], ['presentation', 1], ['presentation', 3], ['grow', 0], ['payments', 0], ['payments', 2]],
    cardsHead: ['The appointment, step by step', 'Every screen your rep uses in the home.'],
  },
  remote: {
    title: 'Remote proposals', icon: 'Send',
    h1: 'Send one link.', em: 'Close from three counties away.',
    sub: 'Build the proposal from the office and text or email it. They see their water report, compare your options, pick one, finance it and sign, all from their phone.',
    media: {clip: 'remote/cd-remote', phone: true, label: 'A homeowner on her phone walking her Guided Proposal: her water test, her recommended system, costs and savings, then financing and signing'},
    points: [
      ['Smartphone', 'A guided proposal, not a PDF', 'The same walkthrough your best rep gives, in a link they can open anywhere.'],
      ['Eye', 'Know when they open it', 'You get a heads-up the moment they open the proposal or the agreement.'],
      ['Landmark', 'They can finance or pay', 'Monthly payments, lender applications and Stripe card or bank payments, built in.'],
      ['RotateCcw', '"Let me think about it" gets a second shot', 'They can walk through the whole pitch again, on their own time.'],
    ],
    cards: [['virtual', 2], ['payments', 0], ['payments', 2], ['followup', 2]],
    cardsHead: ['What the homeowner sees', 'One link, the whole sale.'],
  },
  reporting: {
    title: 'Reporting', icon: 'BarChart3',
    h1: 'See every deal.', em: 'Know who’s closing.',
    sub: 'Pipelines move on their own when customers open, sign, pay or book. Leaderboards show revenue, deals and close rate by rep, for any month, quarter or year.',
    media: {clip: 'reporting/cd-reporting', label: 'A sales manager checking the ClearDeals pipeline board, then re-ranking the leaderboard by close rate'},
    points: [
      ['Columns3', 'Pipelines that move themselves', 'Cards move when customers open, sign, pay or book. Nobody drags cards around.'],
      ['Trophy', 'Leaderboards by period', 'Revenue, deals and close rate by rep. Export it whenever you need to.'],
      ['Bell', 'Know the moment a deal closes', 'Owners and managers get notified on every signed deal.'],
      ['Mic', 'Coach with scored recordings', 'Record the appointment and AI scores the pitch with next steps.'],
    ],
    cards: [['followup', 2], ['grow', 3], ['pricing', 1]],
    cardsHead: ['Run the team from one screen', 'What owners and managers check every morning.'],
  },
};

/* Illustrative leaderboard (names and figures are sample data, like the scene library). */
function LeaderboardMock() {
  const rows = [['JR', 'Jake Reynolds', '$21,480', 6, '46%'], ['MC', 'Maria Chen', '$16,250', 5, '42%'], ['TB', 'Tyler Brooks', '$11,190', 3, '33%']];
  return (
    <div className="cd-lb" role="img" aria-label="Sample leaderboard: revenue, deals closed and close rate by rep for this month">
      <div className="cd-lb-head"><b>Leaderboard</b><span className="cd-lb-tabs"><i className="on">Month</i><i>Quarter</i><i>Year</i></span></div>
      <div className="cd-lb-kpis">
        <div><small>Revenue</small><b>$48,920</b><em>▲ 18% vs last month</em></div>
        <div><small>Deals closed</small><b>14</b><em>▲ 3</em></div>
        <div><small>Close rate</small><b>41%</b><em>▲ 6 pts</em></div>
      </div>
      <ol className="cd-lb-rows">
        {rows.map(([ini, name, rev, deals, rate], i) => (
          <li key={name}><span className="cd-lb-rank">{i + 1}</span><span className="cd-lb-av">{ini}</span><span className="cd-lb-name">{name}</span>
            <span className="cd-lb-num">{deals} deals</span><span className="cd-lb-num">{rate}</span><b className="cd-lb-num">{rev}</b></li>
        ))}
      </ol>
    </div>
  );
}

function PageHero({icon, eyebrow, h1, em, sub, media, badge, stacked}) {
  return (
    <header className={`cd-hero${media ? '' : ' no-media'}${stacked ? ' stacked' : ''}`}>
      <div className="cd-hero-copy">
        <span className="cd-eyebrow"><Ic n={icon} size={15}/>{eyebrow}{badge && <i className="cd-soon">{badge}</i>}</span>
        <h1>{h1}<br/><em>{em}</em></h1>
        <p>{sub}</p>
        <div className="v2-hero-ctas cd-hero-ctas">
          <TrialButton cta={'page_' + eyebrow.toLowerCase().replace(/[^a-z]+/g, '_')}/>
        </div>
        <div className="cd-hero-meta">{TRIAL_LINE} · Cancel anytime</div>
      </div>
      {media && <div className="cd-hero-media">{media}</div>}
    </header>
  );
}

function Points({points}) {
  return (
    <section className="v2-sec white cd-points-sec">
      <div className="v2-in cd-points">
        {points.map(([icon, title, text]) => (
          <div className="cd-point reveal" key={title}>
            <span className="cd-point-ic"><Ic n={icon} size={20}/></span>
            <h3>{title}</h3>
            <p>{text}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function ProductPage({page}) {
  const cfg = PRODUCT_PAGES[page];
  const m = cfg.media;
  const media = m.clip
    ? <ProductClip clip={m.clip} label={m.label} phone={m.phone}/>
    : m.img
    ? <img src={m.img} alt={m.alt} className="cd-hero-img"/>
    : m.card
      ? <div className="cd-hero-card"><WiCard f={featureFor(...m.card)}/></div>
      : <LeaderboardMock/>;
  return (
    <>
      <PageHero icon={cfg.icon} eyebrow={cfg.title} h1={cfg.h1} em={cfg.em} sub={cfg.sub} media={media} stacked={!!m.clip && !m.phone}/>
      <Points points={cfg.points}/>
      <section className="features-section v2-features cd-cards">
        <div className="section-inner">
          <V2Head center eyebrow={cfg.title} l1={cfg.cardsHead[0]} sub={cfg.cardsHead[1]}/>
          <div className="wig">
            {cfg.cards.map(([prop, beat]) => <WiCard key={prop + beat} f={featureFor(prop, beat)}/>)}
          </div>
        </div>
      </section>
      <MorePages current={page}/>
      <V2Final/>
    </>
  );
}

/* ═══════════════ /sales/inbox: Unified Inbox + Clear AI ═══════════════
 * Leads with Clear AI, the 7-day follow-up that starts the moment a proposal is sent,
 * then the inbox where every reply lands. The hero demo is the pitch: switch the deal's
 * facts (opened? promo? financing?) and the messages rewrite themselves, the way the
 * real plan does.
 *
 * Congruence: the day plan, text days, send window and stop rules mirror the app's
 * supabase/functions/_shared/clearAi.ts (planDay, SMS_DAYS) and clear-ai-run. Discounts
 * show up on days 2 and 6 only, money on day 4 only, the full price never. The customer,
 * rep, company and figures below are sample data (like the scene library), not a real deal.
 * If the plan changes in the app, change CLEAR_AI_PLAN and aiMessage here too. */
const AI_DEAL = {
  first: 'Jamie', name: 'Jamie Carter', ini: 'JC', rep: 'Tyler', company: 'Clearwater Home Water',
  system: 'Whole House Softener + RO', plan: 'Care Plan',
  hardness: 'hardness at 18 gpg', iron: 'iron at 0.6 ppm',
  promo: '$500 off', ends: 'Friday', monthly: '$89/mo', term: '120 months',
  hidden: '$74/mo', hiddenWhat: 'bottled water, extra soap and appliance wear',
};
const AI_SMS_DAYS = [1, 4, 7];
const AI_FACTS = [
  {k: 'opened',  icon: 'Eye',      on: 'Opened the proposal', off: 'Hasn’t opened it yet'},
  {k: 'promo',   icon: 'Tag',      on: '$500 off promo',      off: 'No promo'},
  {k: 'finance', icon: 'Landmark', on: 'Financing · $89/mo',  off: 'Paying cash'},
  {k: 'texts',   icon: 'MessageSquare', on: 'Agreed to texts',  off: 'Email only'},
];

/* One message = subject + body segments. A {v} segment is a fact from the deal,
 * drawn as a highlighted chip so you can see exactly what came from the proposal. */
const V = (v) => ({v});
function aiMessage(day, f) {
  const d = AI_DEAL;
  switch (day) {
    case 1: return f.opened
      ? {why: 'They opened the proposal, so day 1 recaps what their water test found.',
         subject: ['Your water, and what fixes it'],
         body: ['Hi Jamie, thanks for having me out. Your test showed ', V(d.hardness), ' and ', V(d.iron), ', which is behind the spotting and the orange stains you mentioned. The ', V(d.system), ' takes care of both. Take another look whenever you have a minute.'],
         sms: ['Hi Jamie, it’s Tyler from Clearwater. Your proposal for the ', V(d.system), ' is here whenever you’re ready.']}
      : {why: 'They haven’t opened it yet, so day 1 just makes sure it landed.',
         subject: ['Did your proposal come through?'],
         body: ['Hi Jamie, just making sure your proposal landed. It has your ', V('water test results'), ', the ', V(d.system), ' we talked about, and everything you need to decide. It’s all in one link.'],
         sms: ['Hi Jamie, it’s Tyler from Clearwater. Just making sure you got your proposal. Here it is again.']};
    case 2: return f.promo
      ? {why: 'There’s a promo on this proposal, so day 2 is all about it.',
         subject: ['Jamie, your ', V(d.promo), ' is saved on your proposal'],
         body: ['Hi Jamie, good news: the ', V(d.promo), ' we talked about is already applied to your proposal. Nothing to clip or remember. It’s there every time you open it.']}
      : {why: 'No promo on this proposal, so day 2 walks through what’s included.',
         subject: ['What comes with your system'],
         body: ['Hi Jamie, a quick rundown of what you’re getting: the ', V(d.system), ', professional installation, and the ', V(d.plan), ' so filters and service are handled for you.']};
    case 3: return {why: 'Day 3 replies in the same thread and makes the next step obvious.',
      subject: ['Re: Your proposal from Clearwater'],
      body: ['Hi Jamie, moving forward is simple. Open your proposal, look everything over, and sign right there on your phone. I’ll take care of the rest.']};
    case 4: return f.finance
      ? {why: 'Financing is on the proposal, so day 4 puts the monthly payment next to what hard water costs them.',
         subject: ['About ', V(d.monthly), ' vs. what your water is costing you'],
         body: ['Hi Jamie, your system works out to an estimated ', V(d.monthly), ' over ', V(d.term), '. Hard water is quietly costing your home an estimated ', V(d.hidden), ' in ', V(d.hiddenWhat), ', so it can pay for itself over time.'],
         sms: ['Hi Jamie, Tyler here. Your system comes out to about ', V(d.monthly), '. Happy to walk you through it.']}
      : {why: 'It’s a cash deal, so day 4 skips the payment and sells the everyday difference.',
         subject: ['What better water feels like'],
         body: ['Hi Jamie, with ', V(d.hardness), ' gone you’ll notice it fast: softer skin and hair, spot-free dishes, and a water heater that isn’t fighting scale. And no more bottled water runs.'],
         sms: ['Hi Jamie, Tyler here. Any questions on the ', V(d.system), '? Just text me back.']};
    case 5: return {why: 'Day 5 replies in the thread and invites questions.',
      subject: ['Re: Your proposal from Clearwater'],
      body: ['Hi Jamie, most folks ask a few things about now: what the ', V(d.plan), ' covers, what’s included, and how payment works. Just reply here and I’ll get you an answer.']};
    case 6: return f.promo
      ? {why: 'The promo has an end date, so day 6 is an honest heads-up before it’s gone.',
         subject: ['Your ', V(d.promo), ' ends ', V(d.ends)],
         body: ['Hi Jamie, a quick heads-up: the ', V(d.promo), ' on your proposal ends ', V(d.ends), '. If you want to lock it in, everything’s right here.']}
      : {why: 'No promo to remind them of, so day 6 is a personal check-in.',
         subject: ['Anything holding you back?'],
         body: ['Hi Jamie, just checking in. Is anything holding you back on the ', V(d.system), '? If it’s a question about the system or the timing, I’m happy to help.']};
    default: return {why: 'Day 7 is a polite last call that leaves the door open.',
      subject: ['Should I close your file, Jamie?'],
      body: ['Hi Jamie, I haven’t heard back, so I’ll guess the timing isn’t right and close your file for now. If anything changes, just reply. Your proposal stays right here.'],
      sms: ['Hi Jamie, it’s Tyler. Should I close your file? No pressure, just reply if you’d still like to talk.']};
  }
}

const segLen = (segs) => segs.reduce((n, s) => n + (typeof s === 'string' ? s.length : s.v.length), 0);
/* Draws segments up to `upto` characters (the typing effect); facts appear as chips. */
function Segs({segs, upto = Infinity}) {
  let left = upto;
  return segs.map((s, i) => {
    if (left <= 0) return null;
    const text = typeof s === 'string' ? s : s.v;
    const shown = text.slice(0, left);
    left -= text.length;
    return typeof s === 'string' ? <React.Fragment key={i}>{shown}</React.Fragment> : <mark key={i} className="cai-var">{shown}</mark>;
  });
}

const AI_DAY_MS = 6500;

function ClearAiDemo() {
  const {useRef} = React;
  const reduced = usePrefersReducedMotion();
  const [day, setDay] = useState(2);
  const [facts, setFacts] = useState({opened: true, promo: true, finance: true, texts: true});
  const [auto, setAuto] = useState(true);
  const [typed, setTyped] = useState(Infinity);
  const hover = useRef(false);
  const msg = aiMessage(day, facts);
  const textDay = facts.texts && AI_SMS_DAYS.includes(day);
  const total = segLen(msg.body);

  // Autoplay walks the week until someone touches it; hovering pauses it.
  useEffect(() => {
    if (!auto || reduced) return;
    const id = setInterval(() => { if (!hover.current) setDay(d => d % 7 + 1); }, AI_DAY_MS);
    return () => clearInterval(id);
  }, [auto, reduced]);

  // Re-type the body each time the message changes.
  useEffect(() => {
    if (reduced) { setTyped(Infinity); return; }
    let raf, start = performance.now();
    const tick = (now) => {
      const n = Math.floor((now - start) / 9);
      setTyped(n);
      if (n < total) raf = requestAnimationFrame(tick);
    };
    setTyped(0);
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [day, facts.opened, facts.promo, facts.finance, facts.texts, reduced]);

  const pickDay = (n) => { setAuto(false); setDay(n); };
  const flip = (k) => { setAuto(false); setFacts(f => ({...f, [k]: !f[k]})); };
  const typing = typed < total;

  return (
    <div className="cai-demo" onMouseEnter={() => { hover.current = true; }} onMouseLeave={() => { hover.current = false; }}>
      <div className="cai-demo-head">
        <span className="cai-av">{AI_DEAL.ini}</span>
        <span className="cai-who"><b>{AI_DEAL.name}</b><small>Proposal sent · {AI_DEAL.system}</small></span>
        <span className="cai-badge"><Ic n="Sparkles" size={13}/>AI automation</span>
      </div>

      <div className="cai-facts" role="group" aria-label="Change what’s on Jamie’s proposal">
        <span className="cai-facts-label">What’s on Jamie’s proposal</span>
        <div className="cai-facts-row">
          {AI_FACTS.map(x => (
            <button key={x.k} type="button" role="switch" aria-checked={facts[x.k]} className={`cai-fact${facts[x.k] ? ' on' : ''}`} onClick={() => flip(x.k)}>
              <span className="cai-sw" aria-hidden="true"><i/></span>
              <Ic n={x.icon} size={14}/>{facts[x.k] ? x.on : x.off}
            </button>
          ))}
        </div>
      </div>

      <div className="cai-days" role="group" aria-label="Follow-up day">
        {[1, 2, 3, 4, 5, 6, 7].map(n => (
          <button key={n} type="button" aria-pressed={day === n} aria-label={`Day ${n}`} className={`cai-day${day === n ? ' on' : ''}${n < day ? ' done' : ''}`} onClick={() => pickDay(n)}>
            <small>Day</small><b>{n}</b>
            <span className="cai-day-ch" aria-hidden="true"><Ic n="Mail" size={11}/>{facts.texts && AI_SMS_DAYS.includes(n) && <Ic n="MessageSquare" size={11}/>}</span>
            {auto && !reduced && day === n && <span className="cai-day-bar" key={day + String(facts.opened) + facts.promo + facts.finance + facts.texts}/>}
          </button>
        ))}
      </div>

      <div className="cai-msg" aria-label={`Day ${day} message`}>
        <div className="cai-msg-meta"><Ic n="Mail" size={13}/>Email · Day {day}{textDay && <> · <Ic n="MessageSquare" size={13}/>plus a text</>}</div>
        <div className="cai-subject"><Segs segs={msg.subject}/></div>
        <p className="cai-body"><Segs segs={msg.body} upto={typed}/>{typing && <span className="cai-caret" aria-hidden="true"/>}</p>
        <div className={`cai-msg-foot${typing ? '' : ' in'}`}>
          <span className="cai-link"><Ic n="FileText" size={14}/>View your proposal</span>
          <span className="cai-sig">{AI_DEAL.rep} · {AI_DEAL.company}</span>
        </div>
        {textDay && msg.sms && (
          <div className={`cai-sms${typing ? '' : ' in'}`}>
            <span className="cai-sms-bubble"><Segs segs={msg.sms}/> <u>Link</u></span>
            <small>Text · sent with the email</small>
          </div>
        )}
      </div>

      <div className="cai-why" aria-live="polite"><Ic n="Sparkles" size={14}/><span>{msg.why}</span></div>
    </div>
  );
}

/* The week, as the app plans it (planDay in _shared/clearAi.ts). */
const CLEAR_AI_PLAN = [
  {day: 1, sms: true,  title: 'Recap or resend',      branches: [['Opened it', 'A recap of what their water test found and what fixes it'], ['Hasn’t opened it', 'A short “did this come through?” with the link']]},
  {day: 2,             title: 'Their discount',       branches: [['Promo on the proposal', 'The whole email is about their discount, already applied'], ['No promo', 'What comes with their system and care plan']]},
  {day: 3, thread: true, title: 'How to move forward', branches: [['Every deal', 'Open the link, look it over, sign on their phone']]},
  {day: 4, sms: true,  title: 'The monthly payment',  branches: [['Financing offered', 'Their monthly payment next to what hard water is costing them'], ['Paying cash', 'What better water feels like day to day, no prices']]},
  {day: 5, thread: true, title: 'Questions',          branches: [['Every deal', 'The questions homeowners usually ask, and “just reply”']]},
  {day: 6,             title: 'Before it’s gone',     branches: [['Promo with an end date', '“Your $500 off ends Friday”, with the real date'], ['No promo', 'A personal check-in from the rep']]},
  {day: 7, sms: true,  title: 'Last call',            branches: [['Every deal', '“Should I close your file?” Polite, door left open']]},
];

function ClearAiPlan() {
  return (
    <section className="v2-sec cream cai-plan-sec">
      <div className="v2-in">
        <V2Head center eyebrow="Clear AI · The 7-day plan" l1="Seven days of follow-up." l2="Rewritten for every deal."
          sub="Every proposal gets the same week, but no two weeks read the same. Each day looks at what’s on that customer’s proposal and writes from it."/>
        <ol className="cai-plan">
          {CLEAR_AI_PLAN.map(p => (
            <li key={p.day} className="cai-plan-row reveal">
              <span className="cai-plan-day"><small>Day</small><b>{p.day}</b></span>
              <div className="cai-plan-card">
                <div className="cai-plan-top">
                  <h3>{p.title}</h3>
                  <span className="cai-plan-ch">
                    <i><Ic n="Mail" size={12}/>Email{p.thread ? ' reply' : ''}</i>
                    {p.sms && <i><Ic n="MessageSquare" size={12}/>Text</i>}
                  </span>
                </div>
                <ul className="cai-plan-br">
                  {p.branches.map(([when, what]) => (
                    <li key={when}><span className="cai-when">{when}</span><Ic n="ArrowRight" size={14}/><span>{what}</span></li>
                  ))}
                </ul>
              </div>
            </li>
          ))}
          <li className="cai-plan-row cai-plan-stop reveal">
            <span className="cai-plan-day stop"><Ic n="Hand" size={18}/></span>
            <div className="cai-plan-card">
              <h3>It stops the moment they answer</h3>
              <p>A reply, a signature, a payment, or you marking the deal lost ends the follow-up on its own. The conversation is waiting in your inbox for your rep to take over.</p>
            </div>
          </li>
        </ol>
      </div>
    </section>
  );
}

function InboxPage() {
  const points = [
    ['Zap', 'On from the first send', 'No sequences to build. Send a proposal and the first message goes out the next morning, between 9 and 11:30 your time.'],
    ['Tag', 'Written from their deal', 'Their water results, their system, their discount and their payment, pulled from the proposal the moment you send it. No two customers get the same email.'],
    ['Calculator', 'Numbers match their proposal', 'Payments come from the same math as the customer’s proposal page. If a number isn’t on their proposal, it isn’t in the message.'],
    ['Reply', 'Stops when they answer', 'A reply, signature or payment ends it on its own, and your rep picks up right in the conversation.'],
  ];
  const inbox = [
    ['MessageSquare', 'Texts and calls from your business number', 'Your reps never hand out their cell. We help you get the number set up.'],
    ['Mail', 'Email from the deal', 'Send proposals, agreements and follow-ups without leaving the customer.'],
    ['Users', 'Shared with your team', 'Anyone can pick up a conversation. Nothing lives on one rep’s phone.'],
    ['CalendarDays', 'Book from the conversation', 'Water tests and installs land on your team calendar and sync to Google Calendar.'],
  ];
  const controls = [
    ['SlidersHorizontal', 'Your voice', 'Friendly or straight-shooter. Clear AI writes as your rep, signed with their name.'],
    ['MessageSquare', 'Email, plus texts', 'Texts go out on days 1, 4 and 7 when the customer agreed to texts. Turn them off anytime.'],
    ['Clock', 'Good timing', 'Mornings, 9 to 11:30 in your time zone. Sundays off unless you want them.'],
    ['Pause', 'Pause any deal', 'Pause or resume one customer from their conversation, or switch Clear AI off for the whole team.'],
  ];
  return (
    <>
      <header className="cd-hero stacked cai-hero">
        <div className="cd-hero-copy">
          <span className="cd-eyebrow cai-eyebrow"><Ic n="Sparkles" size={15}/>Unified Inbox <i className="cai-pill">Clear AI</i></span>
          <h1>Send the proposal.<br/><em>Clear AI follows up.</em></h1>
          <p>The moment a proposal goes out, Clear AI lines up a 7-day follow-up by email and text, written from that customer’s own deal: their water results, their system, their discount, their monthly payment. When they write back, it steps aside and your rep picks it up in one inbox.</p>
          <div className="v2-hero-ctas cd-hero-ctas">
            <TrialButton cta="page_unified_inbox"/>
          </div>
          <div className="cd-hero-meta">{TRIAL_LINE} · Clear AI is on from day one</div>
        </div>
        <div className="cd-hero-media">
          <ProductClip clip="inbox/cd-inbox-clear-ai" label="A customer conversation in the ClearDeals inbox: Clear AI's purple follow-up emails about the customer's $500 discount and $106 monthly payment, then the customer texts back, Clear AI steps aside and the sales rep answers"/>
        </div>
      </header>

      <section className="v2-sec white cai-try-sec">
        <div className="v2-in">
          <V2Head center eyebrow="Try it" l1="Change the deal." l2="Watch the follow-up rewrite itself."
            sub="Same customer, same week. Flip what’s on the proposal and see what Clear AI sends each day."/>
          <div className="cai-try"><ClearAiDemo/></div>
        </div>
      </section>

      <ClearAiPlan/>

      <section className="v2-sec white cd-points-sec">
        <div className="v2-in cd-points cai-points">
          {points.map(([icon, title, text]) => (
            <div className="cd-point reveal" key={title}>
              <span className="cd-point-ic"><Ic n={icon} size={20}/></span>
              <h3>{title}</h3>
              <p>{text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="v2-sec cream cai-inbox-sec">
        <div className="v2-in">
          <V2Head center eyebrow="Unified Inbox" l1="Every text, call and email." l2="One thread per customer."
            sub="Clear AI’s messages sit in the same conversation as everything your team sends, marked in purple so everyone knows what already went out."/>
          <div className="cd-points">
            {inbox.map(([icon, title, text]) => (
              <div className="cd-point reveal" key={title}>
                <span className="cd-point-ic"><Ic n={icon} size={20}/></span>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="v2-sec white cai-controls-sec">
        <div className="v2-in">
          <V2Head center eyebrow="Settings → Clear AI" l1="On for every proposal." l2="Tuned your way."
            sub="Clear AI starts working the day you sign up. Owners can tune how it sounds and when it sends in one screen."/>
          <div className="cd-points cai-points">
            {controls.map(([icon, title, text]) => (
              <div className="cd-point reveal" key={title}>
                <span className="cd-point-ic"><Ic n={icon} size={20}/></span>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <MorePages current="inbox"/>
      <V2Final/>
    </>
  );
}

function MorePages({current}) {
  return (
    <section className="v2-sec cream cd-more">
      <div className="v2-in">
        <div className="cd-more-head">Everything else in ClearDeals</div>
        <div className="cd-more-grid">
          {PRODUCT_MENU.filter(m => m.href !== '/sales/' + current).map(m => (
            <a key={m.href} href={m.href} className="cd-mega-item cd-more-item">
              <span className={`cd-mega-ic${m.ai ? ' cai' : ''}`}><Ic n={m.icon} size={18}/></span>
              <span><b>{m.title}{m.ai && <i className="cai-pill">{m.ai}</i>}</b><small>{m.sub}</small></span>
            </a>
          ))}
          <a href="/sales/integrations" className="cd-mega-item cd-more-item">
            <span className="cd-mega-ic"><Ic n="Plug" size={18}/></span>
            <span><b>Integrations</b><small>Hooks up to the tools you already use</small></span>
          </a>
        </div>
      </div>
    </section>
  );
}

/* ═══════════════ Integrations hero: "ClearDeals is the missing middle" ═══════════════
 * Act 1 (the gap): CRMs on the left, payments/financing/calendar on the right, and a dashed
 * hole in the middle where the sale happens. A lead flows in and stalls.
 * Act 2: ClearDeals snaps into the hole (frames from the real in-home + Guided Proposal
 * recordings), the lead flows through, steps tick, the signed deal flows out and every
 * destination lights up. One clock, loops; reduced motion shows the finished state. */
const GF_LOOP = 13000;
const GF = {gapIn: 400, stall: 1400, fill: 2300, leadIn: 3000, leadAt: 4100, ticks: [4500, 5400, 6300], out: 7400, badges: 8000, fade: 12400};
const GF_SRC = [
  ['/uploads/integrations/servicetitan.svg', 'ServiceTitan'], ['/uploads/integrations/highlevel.svg', 'HighLevel'],
  ['/uploads/integrations/hubspot.svg', 'HubSpot'], ['/uploads/integrations/jobber.svg', 'Jobber'], ['/uploads/integrations/zapier.svg', 'Zapier'],
];
const GF_DST = [
  {logo: '/uploads/whats-inside/stripe-wordmark.svg', name: 'Stripe', badge: 'Deposit paid', wordmark: true},
  {logo: '/uploads/lenders/aqua-finance-mark.png', name: 'Aqua Finance', badge: 'Application sent', mark: true},
  {logo: '/uploads/lenders/goodleap-logo.jpg', name: 'GoodLeap', badge: 'Financing options', mark: true},
  {icon: 'CalendarDays', name: 'Google Calendar', badge: 'Install booked'},
  {icon: 'RefreshCw', name: 'Back to your CRM', badge: 'Deal synced'},
];
const GF_W = 1080, GF_H = 520, GF_ROWS = [92, 170, 248, 326, 404], GF_HUB = {x: 330, y: 50, w: 420, h: 420};
const GF_HUB_CY = GF_HUB.y + GF_HUB.h / 2;
const bez = (p0, p1, p2, p3, t) => {
  const u = 1 - t; return u*u*u*p0 + 3*u*u*t*p1 + 3*u*t*t*p2 + t*t*t*p3;
};
const leftPath = (y) => [[250, y], [295, y], [290, GF_HUB_CY], [GF_HUB.x, GF_HUB_CY]];
const rightPath = (y) => [[GF_HUB.x + GF_HUB.w, GF_HUB_CY], [GF_HUB.x + GF_HUB.w + 40, GF_HUB_CY], [785, y], [830, y]];
const ptOn = (pts, t) => [bez(pts[0][0], pts[1][0], pts[2][0], pts[3][0], t), bez(pts[0][1], pts[1][1], pts[2][1], pts[3][1], t)];
const dOf = (pts) => `M${pts[0][0]},${pts[0][1]} C${pts[1][0]},${pts[1][1]} ${pts[2][0]},${pts[2][1]} ${pts[3][0]},${pts[3][1]}`;
const GF_TICKS = ['Water test & savings shown', 'Financing applied', 'Signed · $10,135'];

function useGapClock(reduced) {
  const [t, setT] = useState(reduced ? GF.fade - 1 : 0);
  useEffect(() => {
    if (reduced) { setT(GF.fade - 1); return; }
    let raf, start = performance.now(), last = 0;
    const tick = (now) => {
      if (now - last > 33) { last = now; setT(Math.max(0, now - start) % GF_LOOP); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [reduced]);
  return t;
}

function GapHub({t, compact}) {
  const fill = easeOut(prog(t, GF.fill, 700));
  const gapOp = 1 - prog(t, GF.fill - 200, 400);
  const activeMode = t >= GF.ticks[1] && t < GF.ticks[2] ? 'remote' : t >= GF.ticks[0] ? 'home' : null;
  return (
    <div className={`gf-hub${compact ? ' compact' : ''}`} style={{'--fill': fill}}>
      {/* Act 1: the hole */}
      <div className="gf-gap" style={{opacity: gapOp}}>
        <span className="gf-gap-eyebrow">The sale</span>
        <b>Where most deals stall</b>
        {['Paper quotes & PDFs', 'Price changes rep to rep', '“Let me think about it”'].map((x, i) => (
          <span key={x} className="gf-x" style={{opacity: easeOut(prog(t, GF.gapIn + i * 220, 400))}}><i>✕</i>{x}</span>
        ))}
      </div>
      {/* Act 2: ClearDeals */}
      <div className="gf-cd" style={{opacity: fill, transform: `scale(${0.94 + 0.06 * fill})`}}>
        <div className="gf-cd-head">
          <img src="/uploads/cleardeals-logo-black.png" alt="ClearDeals"/>
          <span>In the home + by link</span>
        </div>
        <div className="gf-devices">
          <figure className={`gf-tablet${activeMode === 'home' ? ' on' : ''}`}>
            <img src="/uploads/in-home/cd-in-home-poster.jpg" alt=""/>
            <figcaption><Ic n="Tablet" size={12}/>In-home presentation</figcaption>
          </figure>
          <figure className={`gf-phone${activeMode === 'remote' ? ' on' : ''}`}>
            <img src="/uploads/remote/cd-remote-poster.jpg" alt=""/>
            <figcaption><Ic n="Send" size={12}/>Remote proposal</figcaption>
          </figure>
        </div>
        <ul className="gf-ticks">
          {GF_TICKS.map((x, i) => {
            const on = t >= GF.ticks[i];
            return <li key={x} className={on ? 'on' : ''}><span style={{transform: `scale(${on ? 0.6 + 0.4 * pop(t, GF.ticks[i]) : 1})`}}>{on ? '✓' : ''}</span>{x}</li>;
          })}
        </ul>
        <div className="gf-deal" style={{opacity: easeOut(prog(t, GF.ticks[2] + 150, 450)), transform: `translateY(${(1 - easeOut(prog(t, GF.ticks[2] + 150, 450))) * 8}px)`}}>
          <span className="gf-deal-av">SM</span>
          <span><b>Sarah Mitchell</b><small>Terminator + RO · signed today</small></span>
          <em>$148.83<small>/mo</small></em>
        </div>
      </div>
    </div>
  );
}

function GapFlow() {
  const {useRef} = React;
  const reduced = usePrefersReducedMotion();
  const raw = useGapClock(reduced);
  const t = raw;
  const ref = useRef(null);
  const w = useWidth(ref, GF_W);
  const mobile = w < 760;
  const k = Math.min(1, w / GF_W);
  const filled = t >= GF.fill;
  const lit = easeOut(prog(t, GF.fill, 700));

  // Act 1 packet: ServiceTitan → hub edge, then stalls.
  const stallP = easeOut(prog(t, GF.gapIn, 1000));
  const showStall = !filled && t >= GF.gapIn;
  // Act 2 packet: lead in, deal out.
  const leadP = easeOut(prog(t, GF.leadIn, GF.leadAt - GF.leadIn));
  const showLead = t >= GF.leadIn && t < GF.leadAt + 350;
  const outP = (j) => easeOut(prog(t, GF.out + j * 140, 650));
  const badgeOn = (j) => t >= GF.badges + j * 420;
  const opacity = reduced ? 1 : prog(t, 0, 300) * (1 - prog(t, GF.fade, 500));

  if (mobile) {
    return (<div className="gf-wrap" ref={ref}>
      <div className="gf gf-m" style={{opacity}} role="img" aria-label="ClearDeals fills the gap between your CRM and your payments, financing and scheduling: the sale itself, in the home or by link.">
        <div className="gf-m-label">Your CRM &amp; lead sources</div>
        <div className="gf-m-row">{GF_SRC.map(([src, n]) => <span className="gf-chip sm" key={n}><img src={src} alt={n}/></span>)}</div>
        <div className={`gf-m-arrow${filled ? ' lit' : ''}`}><Ic n="ArrowDown" size={18}/>{showStall && !filled && <em>Lead goes cold</em>}</div>
        <GapHub t={t} compact/>
        <div className={`gf-m-arrow${t >= GF.out ? ' lit' : ''}`}><Ic n="ArrowDown" size={18}/></div>
        <div className="gf-m-label">Payments, financing &amp; scheduling</div>
        <div className="gf-m-dst">
          {GF_DST.map((d, j) => (
            <span className={`gf-chip sm dst${badgeOn(j) ? ' done' : ''}`} key={d.name}>
              {d.logo ? <img src={d.logo} alt={d.wordmark ? d.name : ''} className={d.mark ? 'mark' : ''}/> : <Ic n={d.icon} size={16}/>}{!d.wordmark && <b>{d.name}</b>}
              {badgeOn(j) && <em>✓ {d.badge}</em>}
            </span>
          ))}
        </div>
      </div>
    </div>);
  }

  const leadPt = ptOn(leftPath(GF_ROWS[0]), leadP);
  const stallPt = ptOn(leftPath(GF_ROWS[0]), stallP);
  return (<div className="gf-wrap" ref={ref}>
    <div className="gf" style={{height: GF_H * k, opacity}} role="img" aria-label="ClearDeals fills the gap between your CRM and your payments, financing and scheduling: the sale itself, in the home or by link.">
      <div className="gf-stage" style={{transform: `scale(${k})`}}>
        <div className="gf-col-label" style={{left: 20}}>Your CRM &amp; lead sources</div>
        <div className="gf-col-label" style={{left: 830}}>Payments, financing &amp; scheduling</div>

        <svg className="gf-svg" width={GF_W} height={GF_H} viewBox={`0 0 ${GF_W} ${GF_H}`} aria-hidden="true">
          {GF_ROWS.map((y, i) => <path key={'l' + i} d={dOf(leftPath(y))} className={`gf-line${filled ? ' lit' : ''}`} style={{opacity: 0.35 + 0.65 * (filled ? lit : 0.4)}}/>)}
          {GF_ROWS.map((y, j) => <path key={'r' + j} d={dOf(rightPath(y))} className={`gf-line${t >= GF.out ? ' lit' : ''}`} style={{opacity: t >= GF.out ? 1 : filled ? 0.5 : 0.25}}/>)}
          {/* outbound packets */}
          {t >= GF.out && GF_ROWS.map((y, j) => { const p = outP(j); if (p >= 1) return null; const [x, yy] = ptOn(rightPath(y), p); return <circle key={'o' + j} cx={x} cy={yy} r="6" className="gf-dot"/>; })}
        </svg>

        {GF_SRC.map(([src, n], i) => (
          <span className="gf-chip" key={n} style={{left: 20, top: GF_ROWS[i] - 26}}><img src={src} alt={n}/></span>
        ))}
        {GF_DST.map((d, j) => (
          <span className={`gf-chip dst${badgeOn(j) ? ' done' : ''}`} key={d.name} style={{left: 830, top: GF_ROWS[j] - 26}}>
            {d.logo ? <img src={d.logo} alt={d.wordmark ? d.name : ''} className={d.mark ? 'mark' : ''}/> : <Ic n={d.icon} size={18}/>}{!d.wordmark && <b>{d.name}</b>}
            {badgeOn(j) && <em style={{transform: `scale(${0.7 + 0.3 * pop(t, GF.badges + j * 420)})`}}>✓ {d.badge}</em>}
          </span>
        ))}

        {showStall && (
          <span className="gf-pill cold" style={{left: stallPt[0], top: stallPt[1], opacity: stallP < 1 ? 1 : 1 - prog(t, GF.stall + 400, 500)}}>
            {stallP < 1 ? 'New lead' : 'Lead goes cold'}
          </span>
        )}
        {showLead && <span className="gf-pill" style={{left: leadPt[0], top: leadPt[1], opacity: 1 - prog(t, GF.leadAt, 350)}}>New lead · Sarah Mitchell</span>}
        {t >= GF.out - 300 && t < GF.out + 900 && (
          <span className="gf-pill out" style={{left: GF_HUB.x + GF_HUB.w + 6, top: GF_HUB_CY - 34, opacity: Math.min(1, prog(t, GF.out - 300, 300)) * (1 - prog(t, GF.out + 600, 300))}}>Signed · $10,135</span>
        )}

        <div style={{position: 'absolute', left: GF_HUB.x, top: GF_HUB.y, width: GF_HUB.w, height: GF_HUB.h}}><GapHub t={t}/></div>
      </div>
    </div>
  </div>);
}

/* ═══════════════ /sales/integrations ═══════════════ */
function IntegrationsPage() {
  const crm = [['servicetitan.svg', 'ServiceTitan'], ['housecall-pro.webp', 'Housecall Pro', 'dim'], ['jobber.svg', 'Jobber'], ['highlevel.svg', 'HighLevel'], ['hubspot.svg', 'HubSpot'], ['zapier.svg', 'Zapier']];
  const lenders = [['usbank-mark.png', 'U.S. Bank'], ['goodleap-logo.jpg', 'GoodLeap'], ['foundation-finance-mark.png', 'Foundation Finance'], ['aqua-finance-mark.png', 'Aqua Finance'], ['greensky-mark.png', 'GreenSky'], ['synchrony-mark.png', 'Synchrony'], ['service-finance-mark.png', 'Service Finance'], ['wisetack-mark.png', 'Wisetack']];
  const Group = ({title, sub, children}) => (
    <div className="cd-int-group reveal">
      <div className="cd-int-head"><h3>{title}</h3><p>{sub}</p></div>
      <div className="v2-integ-grid cd-int-grid">{children}</div>
    </div>
  );
  return (
    <>
      <PageHero icon="Plug" eyebrow="Integrations" h1="The missing middle" em="of your sales stack."
        sub="Your CRM brings the lead. Stripe and your lender handle the money. ClearDeals is the part in between where the sale actually happens, at the kitchen table or by link, and it hooks into the rest. We set it up for you."
        media={<GapFlow/>} stacked/>
      <section className="v2-sec white">
        <div className="v2-in">
          <Group title="Your CRM" sub="New leads land in ClearDeals. Signed deals go back with the agreement attached.">
            {crm.map(([f, n, cls]) => <div className="v2-integ" key={n}><img loading="lazy" src={`/uploads/integrations/${f}`} alt={n} className={cls || ''}/></div>)}
          </Group>
          <Group title="Payments" sub="Card and bank payments, deposits and invoices through your own Stripe account.">
            <div className="v2-integ"><img loading="lazy" src="/uploads/whats-inside/stripe-wordmark.svg" alt="Stripe"/></div>
          </Group>
          <Group title="Financing" sub="Show a monthly payment in every proposal and send customers straight to your lender’s application.">
            {lenders.map(([f, n]) => <div className="v2-integ cd-lender" key={n}><img loading="lazy" src={`/uploads/lenders/${f}`} alt=""/><span>{n}</span></div>)}
          </Group>
          <Group title="Calendar" sub="Water tests and installs sync both ways with your team’s Google Calendar.">
            <div className="v2-integ cd-int-text"><Ic n="CalendarDays" size={22}/>Google Calendar</div>
          </Group>
        </div>
      </section>
      <section className="v2-sec cream">
        <div className="v2-in cd-int-band reveal">
          <div>
            <h2>Running something else?</h2>
            <p>Tell us what you use. Our team connects ClearDeals to it for you, so your office keeps working the way it does today.</p>
          </div>
          <a href="/sales/demo" target="_blank" rel="noopener" className="v2-btn primary">Book a setup call →</a>
        </div>
      </section>
      <V2Final/>
    </>
  );
}

/* ═══════════════ /sales/ai — ChatGPT, Claude + Grok ═══════════════
 * Live since 2026-11-30: the ClearDeals MCP server (app repo: supabase/functions/mcp,
 * tools in _shared/mcp/). Dealers connect ChatGPT, Claude or Grok from Settings →
 * Integrations by signing in (OAuth); admins and managers only. Every claim on this
 * page maps to a real tool: pipeline questions (search_deals, get_deal,
 * pipeline_report, list_appointments) and catalog setup (products, Brand Library,
 * add-ons, packages, maintenance plans, discounts), whose writes preview first and
 * save only after the user agrees. The hero is an illustrative loop with sample
 * customers and figures, like the rest of the scene library. */
const AI_BRANDS = [
  {key: 'chatgpt', name: 'ChatGPT',    icon: 'openai',        color: '#0f0f0f'},
  {key: 'claude',  name: 'Claude',     icon: 'claude',        color: '#D97757'},
  {key: 'grok',    name: 'Grok',       icon: 'grok',          color: '#0f0f0f'},
];
const aiBrand = (key) => AI_BRANDS.find(b => b.key === key);

function AiMark({brand, size = 18}) {
  // Simple Icons SVGs are single-color; tint them with the brand color via a mask.
  const url = `url(/uploads/ai/${brand.icon}.svg)`;
  return <span className="ai-mark" aria-hidden="true" style={{width: size, height: size, background: brand.color, WebkitMaskImage: url, maskImage: url}}/>;
}

const AI_SCENES = [
  {
    brand: 'claude', q: 'Which deals are closing this month?', step: 'Looking up open proposals',
    title: 'Proposals likely to close', total: '4 proposals · $26,940',
    cols: ['Customer', 'Stage', 'Value', 'Rep'],
    rows: [
      ['Dana Whitfield', 'Softener + RO', ['Agreement sent', 'amber'], '$7,898', 'Maria'],
      ['The Ortegas', 'Whole-home softener', ['Financing approved', 'green'], '$5,799', 'Jake'],
      ['Marcus Hale', 'Whole-home filter', ['Opened twice', 'blue'], '$6,450', 'Tyler'],
      ['Priya Shah', 'Softener + care plan', ['Presented', 'gray'], '$6,793', 'Jake'],
    ],
  },
  {
    brand: 'chatgpt', q: 'Raise every RO system 5% and show me first.', step: 'Checking your catalog',
    title: 'Price changes · preview', total: 'Nothing saved until you say yes',
    cols: ['Product', 'Change', 'New price', 'Was'], plainLast: true,
    rows: [
      ['Drinking Water RO', 'Under sink', ['+5%', 'green'], '$1,889', '$1,799'],
      ['RO + Remineralizer', 'Under sink', ['+5%', 'green'], '$2,309', '$2,199'],
      ['Whole-home RO', 'Whole home', ['+5%', 'green'], '$8,399', '$7,999'],
    ],
  },
  {
    brand: 'grok', q: 'How did my reps do this month?', step: 'Running your pipeline report',
    title: 'November leaderboard', total: '14 deals · $48,920',
    cols: ['Rep', 'Close rate', 'Revenue', 'Deals'],
    rows: [
      ['Jake Reynolds', '6 deals signed', ['46%', 'green'], '$21,480', '6'],
      ['Maria Chen', '5 deals signed', ['42%', 'green'], '$16,250', '5'],
      ['Tyler Brooks', '3 deals signed', ['33%', 'amber'], '$11,190', '3'],
    ],
  },
];
const AI_SCENE_MS = 8200;
const AI_T = {type: 250, perChar: 38, step: 400, done: 1200, card: 1400, row: 260};

function useAiClock(paused) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (paused) return;
    let raf, start = performance.now() - now, last = 0;
    const tick = (t) => {
      if (t - last > 33) { last = t; setNow(Math.max(0, t - start)); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [paused]);
  return now;
}

function AiChatDemo() {
  const reduced = usePrefersReducedMotion();
  const [picked, setPicked] = useState(null);           // a clicked tab pins that scene
  const clock = useAiClock(reduced || picked !== null);
  const auto = Math.floor(clock / AI_SCENE_MS) % AI_SCENES.length;
  const idx = picked !== null ? picked : auto;
  const sc = AI_SCENES[idx];
  const brand = aiBrand(sc.brand);
  // Elapsed time inside the scene; a pinned or reduced-motion scene shows its finished state.
  const t = (reduced || picked !== null) ? 99999 : clock % AI_SCENE_MS;
  const typeEnd = AI_T.type + sc.q.length * AI_T.perChar;
  const sentAt = typeEnd + 250;
  const stepAt = sentAt + AI_T.step;
  const doneAt = stepAt + AI_T.done;
  const cardAt = doneAt + 200;
  const fadeOut = !reduced && picked === null && t > AI_SCENE_MS - 450;
  const typed = t < sentAt ? sc.q.slice(0, Math.max(0, Math.floor((t - AI_T.type) / AI_T.perChar))) : '';

  return (
    <div className="ai-demo" role="img" aria-label={`Example: asking ${brand.name} "${sc.q}" and ClearDeals answering with a list from your pipeline`}>
      <div className="ai-demo-top">
        <span className="ai-dots"><i/><i/><i/></span>
        <div className="ai-tabs" role="tablist" aria-label="AI assistant">
          {AI_SCENES.map((s, i) => {
            const b = aiBrand(s.brand);
            return (
              <button key={b.key} type="button" role="tab" aria-selected={i === idx} className={`ai-tab${i === idx ? ' on' : ''}`}
                onClick={() => setPicked(i)}><AiMark brand={b} size={15}/>{b.name}</button>
            );
          })}
        </div>
        <span className="ai-conn"><i className="ai-dot"/><span className="ai-cd-ic" aria-hidden="true"><Ic n="Droplets" size={11}/></span><b>ClearDeals</b><span className="ai-conn-state">· Connected</span></span>
      </div>

      <div className={`ai-demo-body${fadeOut ? ' out' : ''}`}>
        {t >= sentAt && <div className="ai-q" style={land(easeOut(prog(t, sentAt, 320)))}>{sc.q}</div>}

        {t >= stepAt && (
          <div className="ai-step" style={{opacity: easeOut(prog(t, stepAt, 300))}}>
            <span className="ai-cd-ic" aria-hidden="true"><Ic n="Droplets" size={12}/></span>
            <span><b>ClearDeals</b> · {sc.step}</span>
            {t < doneAt ? <i className="ai-spin" aria-hidden="true"/> : <b className="ai-check">✓</b>}
          </div>
        )}

        {t >= cardAt && (
          <div className="ai-card" style={land(easeOut(prog(t, cardAt, 380)))}>
            <div className="ai-card-head"><b>{sc.title}</b><span>{sc.total}</span></div>
            <div className="ai-row ai-row-head">{sc.cols.map(c => <span key={c}>{c}</span>)}</div>
            {sc.rows.map((r, i) => {
              const at = cardAt + 260 + i * AI_T.row;
              if (t < at) return null;
              const [name, sub, [pill, tone], value, owner] = r;
              return (
                <div className="ai-row" key={name} style={land(easeOut(prog(t, at, 300)))}>
                  <span className="ai-name"><b>{name}</b><small>{sub}</small></span>
                  <span><em className={`ai-pill ${tone}`}>{pill}</em></span>
                  <span className="ai-val">{value}</span>
                  {sc.plainLast
                    ? <span className="ai-owner ai-was">{owner}</span>
                    : <span className="ai-owner"><i>{owner.slice(0, 1)}</i>{owner}</span>}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="ai-input">
        <span className="ai-plus">+</span>
        <span className={typed ? 'ai-typed' : 'ai-ph'}>{typed || `Ask ${brand.name} about your pipeline…`}{typed && <i className="ai-caret"/>}</span>
        <span className={`ai-send${typed ? ' on' : ''}`}><Ic n="ArrowUp" size={15}/></span>
      </div>
    </div>
  );
}

function AiLogoRow() {
  return (
    <div className="ai-logos">
      {AI_BRANDS.map(b => (
        <span className="ai-logo" key={b.key}><span className="ai-logo-ic"><AiMark brand={b} size={20}/></span>{b.name}</span>
      ))}
      <span className="ai-logo ai-logo-any">+ any AI app that supports MCP connectors</span>
    </div>
  );
}

function AIPage() {
  return (
    <>
      <header className="ai-hero">
        <span className="cd-eyebrow"><Ic n="Sparkles" size={15}/>ChatGPT · Claude · Grok<i className="cd-soon">New</i></span>
        <h1>Ask your AI about your deals.<br/><em>ClearDeals answers.</em></h1>
        <p>Connect ClearDeals to ChatGPT, Claude or Grok. Ask in plain English who’s closing and how your reps are doing, or have it set up your products, prices, packages and discounts. Answers come straight from your pipeline, and it shows you every change before anything is saved.</p>
        <div className="v2-hero-ctas">
          <TrialButton cta="page_chatgpt_claude"/>
        </div>
        <div className="cd-hero-meta">{TRIAL_LINE} · Cancel anytime</div>
        <div className="ai-stage"><AiChatDemo/></div>
        <div className="ai-works">Works with the AI your team already uses</div>
        <AiLogoRow/>
      </header>

      <section className="v2-sec white">
        <div className="v2-in">
          <V2Head center eyebrow="Ask about your pipeline" l1="Your whole pipeline," l2="one question away."/>
          <div className="cd-points">
            {[
              ['Target', 'Who should I follow up with?', 'Open proposals that haven’t moved in a week, with the customer, value and rep.'],
              ['TrendingUp', 'What’s closing this month?', 'Open deals by stage, with what was quoted and how they’re paying.'],
              ['Trophy', 'How are my reps doing?', 'New deals, closed deals, revenue and close rate by rep, for any month or year.'],
              ['CalendarDays', 'Prep me for my appointment', 'The customer, what was quoted, notes, agreement and invoices, plus questions to ask.'],
            ].map(([icon, title, text]) => (
              <div className="cd-point reveal" key={title}><span className="cd-point-ic"><Ic n={icon} size={20}/></span><h3>{title}</h3><p>{text}</p></div>
            ))}
          </div>
        </div>
      </section>

      <section className="v2-sec cream">
        <div className="v2-in">
          <V2Head center eyebrow="Set up by chat" l1="Tell it what you sell." l2="It builds your catalog."/>
          <div className="cd-points">
            {[
              ['Library', 'Add products in seconds', '“Add the Clack WS1 softeners at $2,499.” It pulls photos and details from the Brand Library and prices them.'],
              ['Tag', 'Change prices in bulk', '“Raise every RO system 5%.” Retail, install and rental prices, red lines and sizes.'],
              ['Package', 'Build packages and add-ons', '“Make Good, Better, Best packages with the UV light included in Best.”'],
              ['BadgePercent', 'Plans and discounts', 'Maintenance plan rates, and discounts like $300 off softeners through January.'],
            ].map(([icon, title, text]) => (
              <div className="cd-point reveal" key={title}><span className="cd-point-ic"><Ic n={icon} size={20}/></span><h3>{title}</h3><p>{text}</p></div>
            ))}
          </div>
          <p className="ai-trust reveal"><Ic n="ShieldCheck" size={18}/><span><b>You approve every change.</b> It shows the exact before and after, saves only when you say yes, never deletes anything, and proposals already sent keep their prices.</span></p>
        </div>
      </section>

      <section className="v2-sec white" id="connect">
        <div className="v2-in">
          <V2Head center eyebrow="How to connect" l1="Connected in" l2="about two minutes."/>
          <div className="cd-points cd-points-3">
            {[
              ['1', 'Pick your AI', 'In ClearDeals, open Settings → Integrations and choose ChatGPT, Claude or Grok.'],
              ['2', 'Add ClearDeals to it', 'Paste the ClearDeals link into your AI app’s connectors. No API keys to copy.'],
              ['3', 'Sign in and allow', 'Log in to ClearDeals, click Allow access, and start asking.'],
            ].map(([n, title, text]) => (
              <div className="cd-point reveal" key={n}><span className="cd-point-ic ai-step-n">{n}</span><h3>{title}</h3><p>{text}</p></div>
            ))}
          </div>
          <p className="ai-fine">Owners, admins and managers can connect. Custom connectors may need a paid plan of your AI app. Disconnect any time in Settings.</p>
        </div>
      </section>

      <section className="v2-sec cream">
        <div className="v2-in">
          <V2Head center eyebrow="Also built in" l1="More AI" l2="inside ClearDeals."/>
          <div className="cd-points cd-points-2">
            <div className="cd-point reveal"><span className="cd-point-ic"><Ic n="Mic" size={20}/></span><h3>AI pitch coaching</h3><p>Record the appointment. AI transcribes it, scores the pitch and lists next steps in about 30 seconds.</p></div>
            <div className="cd-point reveal"><span className="cd-point-ic"><Ic n="LifeBuoy" size={20}/></span><h3>Ask for help, any time</h3><p>Stuck on a setting? Ask the built-in assistant in plain English and it walks you to the right screen.</p></div>
          </div>
          <div className="wig cd-ai-card"><WiCard f={featureFor('grow', 3)}/></div>
        </div>
      </section>
      <V2Final/>
    </>
  );
}

/* ═══════════════ /pricing: one Treat Engine page for ClearDeals + TreatLeads ═══════════════
 * TreatLeads comes with every ClearDeals plan (Samir, 2026-12-23): the /ads/pricing tiers
 * (self-serve / done with you / managed) are gone. It sits under the Treat Engine menu (TENav,
 * like /home), not the ClearDeals bar, so it doesn't read as ClearDeals-only pricing.
 * /sales/pricing and /ads/pricing redirect here (vercel.json). */

/* The whole loop on one row: three TreatLeads steps, then ClearDeals closes it. */
const PLAN_FLOW = [
  {tl: true,  icon: 'Sparkles',      title: 'Treat AI makes the ad',   text: 'Image ads, carousels and selfie videos built from your systems, offers and local water.'},
  {tl: true,  icon: 'Rocket',        title: 'Launch it from the chat', text: 'Pick the ad set, audience, budget and page. It runs in your own ad account.'},
  {tl: true,  icon: 'CalendarCheck', title: 'They book a water test',  text: 'Your funnel books the free water test straight onto your calendar.'},
  {tl: false, icon: 'FileSignature', title: 'You close it here',       text: 'The lead is already in ClearDeals. Proposal, financing, signature and payment.'},
];
const PLAN_PROMISES = [
  ['BadgeDollarSign', 'No retainer',           'You pay for the software, not for someone to press buttons in Ads Manager.'],
  ['Wallet',          'No markup on ad spend', 'Your budget goes from your card to Facebook. We never hold it or take a cut.'],
  ['CalendarX2',      'Cancel any time',       'Month to month. Your ad account, your pages and your leads stay yours.'],
];

function PlanFlow() {
  return (
    <section className="v2-sec white pr-flow-sec">
      <div className="v2-in">
        <V2Head center eyebrow="Both products, one plan" l1="From the first ad" l2="to the signed deal."
          sub="TreatLeads fills the calendar. ClearDeals closes what's on it. You never copy a lead between apps."/>
        <ol className="pr-flow reveal">
          {PLAN_FLOW.map((f, i) => (
            <li key={f.title} className={`pr-flow-step${f.tl ? ' tl' : ' cd'}`}>
              <span className="pr-flow-tag">{f.tl ? 'TreatLeads' : 'ClearDeals'}</span>
              <span className="pr-flow-ic"><Ic n={f.icon} size={20}/></span>
              <b><span className="pr-flow-n">{i + 1}</span>{f.title}</b>
              <p>{f.text}</p>
            </li>
          ))}
        </ol>
        <div className="pr-promises reveal">
          {PLAN_PROMISES.map(([icon, title, text]) => (
            <div key={title} className="pr-promise">
              <span className="pr-promise-ic"><Ic n={icon} size={18}/></span>
              <div><b>{title}</b><p>{text}</p></div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* Credit planner: a typical month in, the cheapest fit out. Same costs as the (i) on the plan
 * cards; packs are 50 credits for $25. Ad spend is never a credit. */
const PLAN_USES = [
  {key: 'proposals', label: 'Proposals',        sub: 'About 2.5 credits each',  per: 2.5, max: 400, step: 5, start: 60, icon: 'FileText'},
  {key: 'images',    label: 'Image ads',        sub: '4 credits each',          per: 4,   max: 80,  step: 1, start: 10, icon: 'Image',             tl: true},
  {key: 'carousels', label: 'Carousels',        sub: '8 credits each',          per: 8,   max: 40,  step: 1, start: 3,  icon: 'GalleryHorizontal', tl: true},
  {key: 'selfies',   label: 'Selfie video ads', sub: 'About 10 credits each',   per: 10,  max: 30,  step: 1, start: 2,  icon: 'Smartphone',        tl: true},
];
const PACK = {credits: 50, usd: 25};

function planFor(total) {
  const packs = (incl) => Math.ceil(Math.max(0, total - incl) / PACK.credits);
  const opts = [
    {key: 'starter', name: 'Starter', packs: packs(250),  cost: PRICING_PLANS.starter.month + packs(250) * PACK.usd},
    {key: 'pro',     name: 'Pro',     packs: packs(1000), cost: PRICING_PLANS.pro.month + packs(1000) * PACK.usd},
  ];
  return opts[0].cost <= opts[1].cost ? opts[0] : opts[1];
}

function CreditPlanner() {
  const [v, setV] = useState(() => Object.fromEntries(PLAN_USES.map(u => [u.key, u.start])));
  const set = (k, n) => setV(o => ({...o, [k]: n}));
  const total = Math.ceil(PLAN_USES.reduce((t, u) => t + v[u.key] * u.per, 0));
  const ads = PLAN_USES.filter(u => u.tl).reduce((t, u) => t + v[u.key] * u.per, 0);
  const fit = planFor(total);
  const scale = Math.max(1200, Math.ceil(total * 1.12 / 100) * 100);
  const pct = n => Math.min(100, (n / scale) * 100);
  return (
    <section className="v2-sec cream pr-plan-sec" id="credits">
      <div className="v2-in">
        <V2Head center eyebrow="Credits" l1="One pool of credits." l2="Spend it your way."
          sub="Proposals and ads draw from the same credits. Set a typical month and see which plan fits."/>
        <div className="pr-plan reveal">
          <div className="pr-plan-rows">
            {PLAN_USES.map(u => (
              <div key={u.key} className={`pr-plan-row${u.tl ? ' tl' : ''}`}>
                <span className="pr-plan-ic"><Ic n={u.icon} size={18}/></span>
                <div className="pr-plan-label"><b>{u.label}</b><small>{u.sub}</small></div>
                <div className="pr-step" role="group" aria-label={u.label + ' a month'}>
                  <button type="button" aria-label={'Fewer ' + u.label.toLowerCase()} disabled={v[u.key] <= 0}
                    onClick={() => set(u.key, Math.max(0, v[u.key] - u.step))}><Ic n="Minus" size={15}/></button>
                  <output aria-live="polite">{v[u.key]}</output>
                  <button type="button" aria-label={'More ' + u.label.toLowerCase()} disabled={v[u.key] >= u.max}
                    onClick={() => set(u.key, Math.min(u.max, v[u.key] + u.step))}><Ic n="Plus" size={15}/></button>
                </div>
                <input type="range" className="pr-range" min="0" max={u.max} step={u.step} value={v[u.key]}
                  aria-label={u.label + ' a month'} style={{'--p': (v[u.key] / u.max * 100) + '%'}}
                  onChange={e => set(u.key, +e.target.value)}/>
              </div>
            ))}
          </div>

          <div className="pr-plan-out" aria-live="polite">
            <span className="pr-plan-k">A month like this uses</span>
            <div className="pr-plan-total"><b>{total.toLocaleString('en-US')}</b> credits</div>
            <div className="pr-meter" aria-hidden="true">
              <i className="cd" style={{width: pct(total - ads) + '%'}}/>
              <i className="tl" style={{width: pct(ads) + '%'}}/>
              <span className="pr-meter-mark" style={{left: pct(250) + '%'}}><em>Starter 250</em></span>
              <span className="pr-meter-mark" style={{left: pct(1000) + '%'}}><em>Pro 1,000</em></span>
            </div>
            <div className="pr-meter-key"><span><i className="cd"/>Proposals</span><span><i className="tl"/>Ads</span></div>
            <div className="pr-plan-fit">
              <span className="pr-plan-k">Best fit</span>
              <b>{fit.name}{fit.packs > 0 && <> + {fit.packs} credit pack{fit.packs > 1 ? 's' : ''}</>}</b>
              <span className="pr-plan-cost">${fit.cost.toLocaleString('en-US')}<small>/mo</small></span>
            </div>
            <TrialButton cta={'planner_' + fit.key} extra={{plan: fit.key}} label={'Try ' + fit.name + ' free'} className="v2-btn primary pr-plan-go"/>
            <p className="pr-plan-fine">Ad spend is separate: you pay Facebook directly. Selfie videos are priced by length, so this is an estimate.</p>
          </div>
        </div>
      </div>
    </section>
  );
}

const PRICING_FAQS = [
  {q: 'Is TreatLeads extra?', a: 'No. Every ClearDeals plan comes with TreatLeads: image ads, carousels, selfie video ads, funnels and launching to Facebook and Instagram. Ads use the same credits as your proposals.'},
  {q: 'Who pays for the ads?', a: 'You do, straight to Facebook, from your own ad account. Your budget never passes through us and we never mark it up. You set the daily budget when you launch and can change it any time.'},
  {q: 'How many ads can I make?', a: 'An image ad uses 4 credits, a carousel 8 and a selfie video ad about 10. Starter’s 250 credits a month covers about 100 proposals, or a mix like 60 proposals and a dozen ads. Pro’s 1,000 covers four times that.'},
  {q: 'What if I run out of credits?', a: 'Buy a pack of 50 credits for $25, or turn on auto-reload and we’ll add 50 whenever you run low. Pack credits never expire. If you keep running out, Pro is usually cheaper.'},
  {q: `How does the free trial work?`, a: `Pick a plan and add a card at checkout. The first ${TRIAL_DAYS} days are free, with credits to try both: send a few proposals and make your first ads. Cancel before day ${TRIAL_DAYS + 1} and you’re never charged. Annual plans skip the trial and bill up front.`},
  {q: 'Do I have to use both?', a: 'No. Plenty of dealers start with proposals and open TreatLeads when they want more water tests. It’s already in your account when you do.'},
  {q: 'Is there a contract?', a: 'No. Monthly plans are month to month and you can cancel any time. Annual plans renew yearly. Your ad account, pages and leads stay yours either way.'},
];

/* Treat Engine menu for /pricing: the same white bar as /home (v2.css .v2-nav), rebuilt here
 * because this page is rendered by the ClearDeals bundle. Keep its links equal to Home.html's
 * nav and mobile-nav.js. */
const TE_LINKS = [
  {href: '/home', label: 'Home'}, {href: '/ads', label: 'TreatLeads'}, {href: '/sales', label: 'ClearDeals'},
  {href: '/pricing', label: 'Pricing'}, {href: '/blog', label: 'Blog'},
];
function TENav() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const h = () => setScrolled(window.scrollY > 10);
    h(); window.addEventListener('scroll', h, {passive: true});
    return () => window.removeEventListener('scroll', h);
  }, []);
  useEffect(() => {
    if (!open) return;
    const esc = e => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [open]);
  const link = l => <a key={l.href} href={l.href} className={l.href === '/pricing' ? 'on' : ''} aria-current={l.href === '/pricing' ? 'page' : undefined}>{l.label}</a>;
  return (
    <header className={`te-nav${scrolled ? ' scrolled' : ''}${open ? ' open' : ''}`}>
      <nav className="te-nav-in" aria-label="Treat Engine">
        <a href="/home" className="te-nav-logo" aria-label="Treat Engine home"><img src="/uploads/Treat Engine Logo .png" alt="Treat Engine"/></a>
        <div className="te-nav-links">{TE_LINKS.map(link)}</div>
        <div className="te-nav-actions">
          <a href={`${APP_ORIGIN}/auth`} className="te-nav-login">{CTA.login}</a>
          <TrialButton cta="te_nav" label="Start free trial" className="te-nav-cta"/>
          <button type="button" className="te-nav-burger" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} aria-controls="te-nav-panel" onClick={() => setOpen(o => !o)}>
            <Ic n={open ? 'X' : 'Menu'} size={20}/>
          </button>
        </div>
      </nav>
      <div id="te-nav-panel" className="te-nav-panel" hidden={!open}>
        {TE_LINKS.map(link)}
        <TrialButton cta="te_nav_mobile" label="Start free trial" className="v2-btn primary"/>
        <a href={`${APP_ORIGIN}/auth`} className="v2-btn ghost">{CTA.login}</a>
      </div>
    </header>
  );
}

/* Closing card for /pricing: both products, one button. */
function PricingFinal() {
  return (
    <section className="v2-final" id="start">
      <div className="v2-final-card">
        <div>
          <div className="pr-final-logos">
            <img src="/uploads/cleardeals-logo-white.png" alt="ClearDeals" width="345" height="143"/>
            <span aria-hidden="true">+</span>
            <img src="/uploads/treatleads-logo.png" alt="TreatLeads" width="378" height="137" className="pr-final-tl"/>
          </div>
          <h2>Get the leads.<br/><em>Close the deals.</em></h2>
          <p>Facebook and Instagram ads that book water tests, and the proposals that turn them into installs. One plan.</p>
          <ul className="v2-checks">
            <Ck>AI image, carousel and selfie video ads</Ck>
            <Ck>Funnels that book water tests on your calendar</Ck>
            <Ck>Proposals, financing, e-signature and payment</Ck>
            <Ck>Credits for ads and proposals in one pool</Ck>
          </ul>
        </div>
        <div className="v2-final-go">
          <TrialButton cta="pricing_final" label="Start free trial"/>
          <span>{TRIAL_LINE} · then from $97/mo · Cancel anytime</span>
        </div>
      </div>
    </section>
  );
}

function PricingPage() {
  return (
    <>
      <div className="cd-pricing-page"><Pricing/></div>
      <PlanFlow/>
      <CreditPlanner/>
      <V2FAQ items={PRICING_FAQS} l2="pricing."/>
      <PricingFinal/>
    </>
  );
}

/* One line on the main page pointing to /pricing (the plans moved to their own page). */
function PricingTeaser() {
  return (
    <section className="v2-sec white cd-price-teaser">
      <div className="v2-in cd-int-band reveal">
        <div>
          <div className="eyebrow">Pricing</div>
          <h2>Plans from $97/mo. TreatLeads included.</h2>
          <p>Starter for one office and a small team, Pro for multiple offices, commercial and rentals. Every plan comes with TreatLeads for Facebook and Instagram ads, and credits for both proposals and ads.</p>
        </div>
        <div className="cd-price-teaser-go">
          <TrialButton cta="pricing_teaser"/>
          <a href="/pricing" className="v2-btn ghost">Compare plans</a>
        </div>
      </div>
    </section>
  );
}

/* ═══════════════ /sales/why — ClearDeals vs. ServiceTitan, GoHighLevel, Housecall Pro ═══════════════
 * Positioning: those tools run the business (leads, scheduling, dispatch, nurture) and we don't
 * compete there. We win on what the HOMEOWNER experiences: in the home, by link, and after the
 * appointment. Competitor cells say what each tool does offer (checked against their public help
 * docs, Dec 2026); "Not built in" is only used for water-specific features. Keep it that way. */
const RIVALS = [
  {key: 'st',  name: 'ServiceTitan',  logo: '/uploads/integrations/servicetitan.svg'},
  {key: 'ghl', name: 'GoHighLevel',   logo: '/uploads/integrations/highlevel.svg'},
  {key: 'hcp', name: 'Housecall Pro', logo: '/uploads/integrations/housecall-pro.webp', dim: true},
];
const NO = null;   // "Not built in" (water-specific rows only)
const WHY_ROWS = [
  {label: 'Built for', cd: 'Water treatment dealers, and nothing else',
    st: 'HVAC, plumbing and electrical', ghl: 'Marketing agencies and lead nurture', hcp: 'Home service trades in general'},
  {group: 'What the homeowner experiences'},
  {label: 'What the homeowner sees in the home', cd: 'A guided presentation on a tablet: their water, the fix, the savings, then options, financing and a signature',
    st: 'A good / better / best estimate on a tablet', ghl: 'A proposal or estimate document', hcp: 'A good / better / best estimate (Sales Proposal Tool)'},
  {label: 'Their water test + local water data', cd: 'Your test results and EPA data for their ZIP, right in the proposal',
    st: NO, ghl: NO, hcp: NO},
  {label: 'What bad water costs them, and the savings', cd: 'Monthly comparison and a 20-year cost chart, built from their numbers',
    st: NO, ghl: NO, hcp: NO},
  {label: 'What a remote homeowner gets', cd: 'One branded link they walk through: presentation, water results, options, financing, sign and pay',
    st: 'An online estimate to review and approve', ghl: 'A document to sign and pay', hcp: 'An online estimate to approve'},
  {label: 'After the appointment', cd: 'The whole presentation stays with them to reread, compare, finance and sign. You see when they open it',
    st: 'Follow-up messages that point back to the estimate', ghl: 'Automated follow-up campaigns (its strength)', hcp: 'Follow-up messages that point back to the estimate'},
  {group: 'Running your sales team'},
  {label: 'Pricing guardrails', cd: 'Set a red line per product. Reps price above it and can’t go under',
    st: 'Price-edit permissions and minimum margins', ghl: 'Products and price lists', hcp: 'Price book; techs can edit line-item prices'},
  {label: 'Record and coach the pitch', cd: 'One tap to record on the tablet, then an AI transcript and coaching notes on the deal',
    st: 'Field Pro recording and AI coaching (top-tier plan)', ghl: 'Phone-call recording, not in the home', hcp: 'No in-home pitch recording'},
  {label: 'Roll out add-ons and maintenance plans', cd: 'Add it once and every rep offers it on the next deal. Plans priced per system, billed on their own link',
    st: 'Price book add-ons and memberships', ghl: 'Recurring products and payment links', hcp: 'Price book add-ons and service plans'},
  {group: null},
  {label: 'Works alongside it', cd: 'Leads come in from your CRM, signed deals go back. We connect it for you', st: '—', ghl: '—', hcp: '—'},
];

const WHY_MOMENTS = [
  {icon: 'Tablet', eyebrow: 'In the home', title: 'A presentation, not a price sheet.',
    crm: 'The rep opens an estimate. The homeowner sees line items and three prices, and starts doing math.',
    cd: 'The rep walks them through their own water results, what it’s costing them, the system that fixes it and the savings. Then options, financing and a signature, on the same tablet.',
    clip: 'in-home/cd-in-home', href: '/sales/in-home'},
  {icon: 'Send', eyebrow: 'By link', title: 'The same pitch, without the rep.',
    crm: 'A spouse who wasn’t home gets an emailed estimate. No story, no reasons, just a total.',
    cd: 'They get one link to your branded proposal: the presentation, their water, the options, monthly payments, then sign and pay a deposit from the couch.',
    clip: 'remote/cd-remote', phone: true, href: '/sales/remote'},
  {icon: 'MessageSquareReply', eyebrow: 'After the appointment', title: 'Follow-up that still sells.',
    crm: '“Just checking in on that estimate.” A reminder that points back to a price they already said “let me think about it” to.',
    cd: 'Your follow-up text sends them back to the full proposal, so the pitch is still doing the work. You see when they open it and call while they’re looking.',
    clip: 'inbox/cd-inbox', href: '/sales/inbox'},
];

const WHY_FAQS = [
  {q: 'Do we have to leave ServiceTitan, GoHighLevel or Housecall Pro?', a: 'No. Keep running your leads, scheduling, dispatch and marketing where they are. ClearDeals handles the sale itself: the appointment, the proposal link and the follow-up. Leads come in from your CRM and signed deals go back to it, and we set up the connection for you.'},
  {q: 'ServiceTitan and Housecall Pro already show good / better / best options. What’s different?', a: 'Options are the last step of a water sale, not the whole thing. Homeowners buy when they see what’s in their water, what it’s costing them and what they save. ClearDeals puts their test results, local water data, a savings comparison and your branded presentation in front of the options, in the home and in the link you send.'},
  {q: 'Isn’t this just another CRM?', a: 'No. ClearDeals doesn’t try to replace your CRM’s funnels, campaigns or dispatch board. It’s the proposal, signature, financing and payment piece that CRMs leave as a generic estimate.'},
  {q: 'How long does it take to get running?', a: 'Most dealers send their first proposal the day they sign up. Import your equipment from our brand catalog, add your logo, and your presentation and agreement are branded for you.'},
];

/* Real-app clip that only downloads and plays while on screen (three on one page would
 * otherwise pull ~9 MB up front). Reduced motion keeps the poster. */
function LazyClip({clip, phone}) {
  const ref = React.useRef(null);
  const reduced = usePrefersReducedMotion();
  useEffect(() => {
    const v = ref.current;
    if (!v || reduced || !('IntersectionObserver' in window)) return;
    v.muted = true; v.setAttribute('muted', '');
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { const p = v.play(); if (p && p.catch) p.catch(() => {}); } else v.pause();
    }, {threshold: 0.35});
    io.observe(v);
    return () => io.disconnect();
  }, [reduced]);
  const video = (
    <video ref={ref} className={phone ? 'cd-phone-clip' : undefined} poster={`/uploads/${clip}-poster.jpg`} muted loop playsInline preload="none" aria-hidden="true">
      <source src={`/uploads/${clip}.mp4`} type="video/mp4"/>
      <source src={`/uploads/${clip}.webm`} type="video/webm"/>
    </video>
  );
  if (!phone) return video;
  // Homeowner's view: same iPhone frame as /sales/remote, so it reads as "on their phone".
  return (
    <div className="cd-phone why-phone">
      <div className="cd-phone-status" aria-hidden="true">
        <b>9:41</b><span className="cd-phone-notch"/>
        <span className="cd-phone-icons"><i/><i/><i/><em/></span>
      </div>
      {video}
    </div>
  );
}

function WhyCell({v, cd}) {
  if (v === NO) return <span className="why-no"><i aria-hidden="true">–</i>Not built in</span>;
  if (cd) return <span className="why-yes"><i aria-hidden="true">✓</i>{v}</span>;
  return <span>{v}</span>;
}

function WhyPage() {
  return (
    <>
      <header className="ai-hero why-hero">
        <span className="cd-eyebrow"><Ic n="Scale" size={15}/>Why ClearDeals</span>
        <h1>Your CRM runs the business.<br/><em>ClearDeals wins the sale.</em></h1>
        <p>ServiceTitan, GoHighLevel and Housecall Pro are great at leads, scheduling and follow-up campaigns. None of them were built for the hour at a homeowner’s kitchen table, or the week after it. That’s the part ClearDeals does.</p>
        <div className="v2-hero-ctas">
          <TrialButton cta="page_why"/>
          <a href="#compare" className="v2-btn ghost">See the comparison</a>
        </div>
        <div className="cd-hero-meta">{TRIAL_LINE} · Works with the CRM you already have</div>
        <div className="why-keep">
          <span>Keep your</span>
          {RIVALS.map(r => <img key={r.key} src={r.logo} alt={r.name} loading="lazy" className={r.dim ? 'dim' : ''}/>)}
          <span>Add the sale.</span>
        </div>
      </header>

      <section className="v2-sec white">
        <div className="v2-in">
          <V2Head center eyebrow="Where deals are won or lost" l1="Three moments your CRM" l2="hands the homeowner a price."
            sub="Most water deals aren’t lost on price. They’re lost when the homeowner gets a number without the reason behind it."/>
          <div className="why-moments">
            {WHY_MOMENTS.map(m => (
              <article className="why-moment reveal" key={m.eyebrow}>
                <a href={m.href} className={`why-shot${m.phone ? ' phone' : ''}`} aria-label={`See ${m.eyebrow.toLowerCase()} in ClearDeals`}><LazyClip clip={m.clip} phone={m.phone}/></a>
                <div className="why-moment-copy">
                  <span className="why-eyebrow"><Ic n={m.icon} size={14}/>{m.eyebrow}</span>
                  <h3>{m.title}</h3>
                  <div className="why-vs">
                    <div className="why-old"><b>In a typical CRM</b><p>{m.crm}</p></div>
                    <div className="why-new"><b>In ClearDeals</b><p>{m.cd}</p></div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="v2-sec cream" id="compare">
        <div className="v2-in">
          <V2Head center eyebrow="Side by side" l1="ClearDeals vs. ServiceTitan," l2="GoHighLevel and Housecall Pro."
            sub="Compared on what the homeowner experiences and on running a water sales team. Not on funnels, dispatch or marketing, where those tools do the job well."/>
          <div className="why-table-wrap" tabIndex={0} role="region" aria-label="Comparison table, scrolls sideways on small screens">
            <table className="why-table">
              <thead>
                <tr>
                  <th scope="col"><span className="sr-only">Feature</span></th>
                  <th scope="col" className="why-cd-col"><img src="/uploads/cleardeals-logo-black.png" alt="ClearDeals"/></th>
                  {RIVALS.map(r => <th scope="col" key={r.key}><img src={r.logo} alt={r.name} loading="lazy" className={r.dim ? 'dim' : ''}/></th>)}
                </tr>
              </thead>
              <tbody>
                {WHY_ROWS.map((row, k) => 'group' in row ? (
                  row.group ? <tr key={'g' + k} className="why-group"><th colSpan={2 + RIVALS.length} scope="colgroup">{row.group}</th></tr>
                    : <tr key={'g' + k} className="why-group why-group-end" aria-hidden="true"><td colSpan={2 + RIVALS.length}/></tr>
                ) : (
                  <tr key={row.label}>
                    <th scope="row">{row.label}</th>
                    <td className="why-cd-col"><WhyCell v={row.cd} cd/></td>
                    {RIVALS.map(r => <td key={r.key}><WhyCell v={row[r.key]}/></td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="why-fine">Based on each company’s public product pages and help docs, December 2026. Features vary by plan. ServiceTitan, HighLevel and Housecall Pro are trademarks of their owners; ClearDeals isn’t affiliated with them.</p>
          <div className="v2-center-cta"><TrialButton cta="why_table" label={CTA.start}/></div>
        </div>
      </section>

      <V2Results/>
      <V2FAQ items={WHY_FAQS} l2="switching to ClearDeals."/>
      <V2Final/>
    </>
  );
}

/* ═══════════════ /sales/resources ═══════════════
 * One page, four tabs (Video Tutorials · Dev & API Docs · Help Articles · Product Updates), driven
 * by the URL hash so the Resources menu can deep-link (#videos, #developers, #help,
 * #help/<article-id>, #updates, #updates/<entry-id>).
 * Videos and articles come from uploads/resources/resources.json, a snapshot of the app's own
 * trainingVideos.ts + helpArticles.ts (scripts/sync-resources.mjs), fetched only when needed. */
const RES_JSON = '/uploads/resources/resources.json';
const AUDIENCE_TAG = {managers: 'Managers & owners', admins: 'Owners & admins'};

function readResHash() {
  const [tab, article] = location.hash.slice(1).split('/');
  return {tab: RESOURCE_TABS.some(t => t.id === tab) ? tab : 'videos', article: tab === 'help' || tab === 'updates' ? article || null : null};
}

let resPromise = null;
function useResources(needed) {
  const [state, setState] = useState({status: 'idle', data: null});
  useEffect(() => {
    if (!needed || state.status !== 'idle') return;
    setState({status: 'loading', data: null});
    resPromise = resPromise || fetch(RES_JSON).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
    resPromise.then(data => setState({status: 'ready', data}))
      .catch(() => { resPromise = null; setState({status: 'error', data: null}); });
  }, [needed, state.status]);
  return [state, () => setState({status: 'idle', data: null})];
}

const loomSrc = (id) => `https://www.loom.com/embed/${id}?hide_owner=true&hide_share=true&hide_title=true&hideEmbedTopBar=true`;
const mmss = (sec) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;

function ResLoadError({onRetry, what}) {
  return (
    <div className="res-empty" role="alert">
      <b>We couldn’t load the {what}.</b>
      <span>Check your connection and try again, or email <a href="mailto:Info@TreatLeads.com">Info@TreatLeads.com</a>.</span>
      <button type="button" className="v2-btn ghost" onClick={onRetry}>Try again</button>
    </div>
  );
}

function ResVideos({res, retry}) {
  const [i, setI] = useState(0);
  if (res.status === 'error') return <ResLoadError onRetry={retry} what="videos"/>;
  if (res.status !== 'ready') return <div className="res-vid"><div className="res-player res-skel"/><div className="res-vlist">{[0, 1, 2].map(k => <div key={k} className="res-vrow res-skel" style={{height: 76}}/>)}</div></div>;
  const vids = res.data.videos;
  const v = vids[i];
  return (
    <div className="res-vid">
      <div>
        <div className="res-player">
          <iframe key={v.loomId} src={loomSrc(v.loomId)} title={v.title} allow="fullscreen; picture-in-picture" allowFullScreen loading="lazy"/>
        </div>
        <h3 className="res-vtitle">{v.title}</h3>
        <p className="res-vdesc">{v.description}</p>
      </div>
      <ol className="res-vlist" aria-label="All videos">
        {vids.map((x, k) => (
          <li key={x.loomId}>
            <button type="button" className={`res-vrow${k === i ? ' on' : ''}`} aria-current={k === i ? 'true' : undefined} onClick={() => setI(k)}>
              <span className="res-vnum">{k === i ? <Ic n="Play" size={14}/> : k + 1}</span>
              <span><b>{x.title}</b><small>{mmss(x.durationSec)} · {x.description}</small></span>
            </button>
          </li>
        ))}
        <li className="res-vmore">Rather see it live? <a href="/sales/demo">Get a 30-minute walkthrough</a> with your own catalog.</li>
      </ol>
    </div>
  );
}

function ResDevelopers() {
  const cards = [
    {icon: 'BookOpen', title: 'API & webhooks reference', text: 'Create leads, look up deals and get a signed webhook the moment a deal closes. Open to anyone, no login needed, so you can send the link to whoever runs your automations.', href: `${APP_ORIGIN}/developers`, cta: 'Read the docs', ext: true},
    {icon: 'Sparkles', title: 'ChatGPT, Claude + Grok', text: 'Connect the AI assistant your team already uses. Ask about your pipeline in plain English, or have it set up products, prices and packages.', href: '/sales/ai', cta: 'See how it works'},
    {icon: 'Plug', title: 'Integrations', text: 'CRMs, payments, financing and calendars. Running something we don’t list? We’ll connect it for you.', href: '/sales/integrations', cta: 'See all integrations'},
  ];
  return (
    <>
      <div className="res-dev">
        {cards.map(c => (
          <a key={c.title} href={c.href} className="res-dcard" {...(c.ext ? {target: '_blank', rel: 'noopener'} : {})}>
            <span className="cd-mega-ic"><Ic n={c.icon} size={18}/></span>
            <b>{c.title}</b>
            <p>{c.text}</p>
            <em>{c.cta} {c.ext ? <Ic n="ArrowUpRight" size={15}/> : '→'}</em>
          </a>
        ))}
      </div>
      <p className="res-note">API keys are created in ClearDeals under <b>Settings → Integrations</b> by the account owner or an admin.</p>
    </>
  );
}

function HelpBody({body}) {
  const inline = (txt) => txt.split(/(\*\*[^*]+\*\*)/g).map((p, k) => p.startsWith('**') && p.endsWith('**') ? <b key={k}>{p.slice(2, -2)}</b> : p);
  return body.split(/\n\s*\n/).map((block, k) => {
    const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
    if (lines.every(l => /^\d+\.\s/.test(l))) return <ol key={k}>{lines.map((l, j) => <li key={j}>{inline(l.replace(/^\d+\.\s/, ''))}</li>)}</ol>;
    if (lines.every(l => /^-\s/.test(l))) return <ul key={k}>{lines.map((l, j) => <li key={j}>{inline(l.slice(2))}</li>)}</ul>;
    return <p key={k}>{inline(lines.join(' '))}</p>;
  });
}

function ResHelp({res, retry, articleId, openArticle}) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  if (res.status === 'error') return <ResLoadError onRetry={retry} what="help articles"/>;
  if (res.status !== 'ready') return <div className="res-help"><div className="res-cats res-skel" style={{height: 280}}/><div>{[0, 1, 2, 3].map(k => <div key={k} className="res-arow res-skel" style={{height: 74}}/>)}</div></div>;
  const {categories, articles} = res.data;
  const catLabel = Object.fromEntries(categories.map(c => [c.id, c.label]));

  const article = articleId && articles.find(a => a.id === articleId);
  if (article) return (
    <article className="res-article">
      <button type="button" className="res-back" onClick={() => openArticle(null)}><Ic n="ArrowLeft" size={15}/> All help articles</button>
      <div className="res-meta">{catLabel[article.category]}{AUDIENCE_TAG[article.audience] && <i>{AUDIENCE_TAG[article.audience]}</i>}</div>
      <h2>{article.title}</h2>
      <p className="res-lede">{article.summary}</p>
      <div className="res-body"><HelpBody body={article.body}/></div>
      <div className="res-askfoot">Still stuck? Inside ClearDeals, press <b>Ask</b> for the help assistant, or email <a href="mailto:Info@TreatLeads.com">Info@TreatLeads.com</a>.</div>
    </article>
  );

  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hay = (a) => (a.title + ' ' + a.summary + ' ' + a.keywords + ' ' + a.body).toLowerCase();
  const shown = articles.filter(a => (cat === 'all' || a.category === cat) && words.every(w => hay(a).includes(w)));
  const count = (id) => articles.filter(a => id === 'all' || a.category === id).length;

  return (
    <div className="res-help">
      <nav className="res-cats" aria-label="Help topics">
        {[{id: 'all', label: 'All topics'}, ...categories].map(c => (
          <button key={c.id} type="button" className={cat === c.id ? 'on' : ''} aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>
            <span>{c.label}</span><small>{count(c.id)}</small>
          </button>
        ))}
      </nav>
      <div>
        <label className="res-search">
          <Ic n="Search" size={17}/>
          <span className="sr-only">Search help articles</span>
          <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search, e.g. “red line”, “financing”, “send a proposal”"/>
        </label>
        <div className="res-count" aria-live="polite">{shown.length} {shown.length === 1 ? 'article' : 'articles'}{cat !== 'all' ? ` in ${catLabel[cat]}` : ''}</div>
        {shown.length ? shown.map(a => (
          <a key={a.id} href={`#help/${a.id}`} className="res-arow" onClick={e => { e.preventDefault(); openArticle(a.id); }}>
            <span><b>{a.title}</b><small>{a.summary}</small></span>
            <Ic n="ChevronRight" size={18}/>
          </a>
        )) : (
          <div className="res-empty">
            <b>Nothing matches “{q}”.</b>
            <span>Try a shorter word, pick <button type="button" className="res-link" onClick={() => { setQ(''); setCat('all'); }}>All topics</button>, or email <a href="mailto:Info@TreatLeads.com">Info@TreatLeads.com</a>.</span>
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Product Updates (#updates) ───────────────────────────────────────────
 * A running timeline of what we've shipped, newest first, grouped by month. Entries live in
 * uploads/resources/updates.json, maintained by the /cleardeals-updates skill (app repo), so
 * adding one never touches this file. Media is always the REAL app (never a mock or Figma rebuild):
 *   {type:'clip',  clip, phone?}  real-app recording (/cd-website-animations): /uploads/<clip>.{mp4,webm} + -poster.jpg
 *   {type:'image', src, alt}      a real-app screenshot
 * Clips only mount near the viewport and only play while on screen. */
const UPD_JSON = '/uploads/resources/updates.json';
const UPD_TAGS = [
  {id: 'proposals', label: 'Proposals'},
  {id: 'follow-up', label: 'Follow-up'},
  {id: 'payments',  label: 'Payments'},
  {id: 'setup',     label: 'Setup & pricing'},
  {id: 'ai',        label: 'AI'},
];
const UPD_TAG_LABEL = Object.fromEntries(UPD_TAGS.map(t => [t.id, t.label]));
const UPD_NEW_DAYS = 21;

let updPromise = null;
function useUpdates() {
  const [state, setState] = useState({status: 'loading', data: null});
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    updPromise = updPromise || fetch(UPD_JSON).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
    updPromise.then(data => live && setState({status: 'ready', data}))
      .catch(() => { updPromise = null; if (live) setState({status: 'error', data: null}); });
    return () => { live = false; };
  }, [n]);
  return [state, () => { setState({status: 'loading', data: null}); setN(x => x + 1); }];
}

const updDate = (iso) => new Date(iso + 'T12:00:00');
const updDay = (iso) => updDate(iso).toLocaleDateString('en-US', {month: 'short', day: 'numeric'});
const updMonth = (iso) => updDate(iso).toLocaleDateString('en-US', {month: 'long', year: 'numeric'});

// True once the element is within ~one screen of the viewport (then stays true).
function useNear(ref) {
  const [near, setNear] = useState(!('IntersectionObserver' in window));
  useEffect(() => {
    const el = ref.current;
    if (near || !el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); io.disconnect(); } }, {rootMargin: '600px 0px'});
    io.observe(el);
    return () => io.disconnect();
  }, [near]);
  return near;
}

function UpdMedia({m, title}) {
  const ref = React.useRef(null);
  const near = useNear(ref);
  let body = null;
  if (near) {
    if (m.type === 'clip') body = m.phone ? <LazyClip clip={m.clip} phone/> : <div className="cd-clip upd-cframe"><div className="cd-clip-bar" aria-hidden="true"><i/><i/><i/></div><LazyClip clip={m.clip}/></div>;
    else if (m.type === 'image') body = <img className="upd-img" src={m.src} alt={m.alt || title} loading="lazy"/>;
  }
  return (
    <div ref={ref} className={`upd-media upd-${m.type}${m.phone ? ' phone' : ''}`}>
      {body || <div className="upd-ph res-skel"/>}
    </div>
  );
}

function UpdEntry({e, isNew, focused}) {
  const ref = React.useRef(null);
  useEffect(() => { if (focused && ref.current) ref.current.scrollIntoView({block: 'start'}); }, [focused]);
  return (
    <article ref={ref} id={`update-${e.id}`} className={`upd-entry${e.media ? ' has-media' : ''}${focused ? ' focused' : ''}`} aria-labelledby={`upd-t-${e.id}`}>
      <div className="upd-rail"><time dateTime={e.date}>{updDay(e.date)}</time><span className="upd-dot" aria-hidden="true"/></div>
      <div className="upd-card">
        <div className="upd-copy">
          <div className="upd-tags">
            {isNew && <span className="upd-new">New</span>}
            {e.beta && <span className="upd-beta">Beta</span>}
            {(e.tags || []).map(t => <span key={t} className="upd-tag">{UPD_TAG_LABEL[t] || t}</span>)}
          </div>
          <h3 id={`upd-t-${e.id}`}><a href={`#updates/${e.id}`}>{e.title}</a></h3>
          <p>{e.summary}</p>
          {e.points && e.points.length > 0 && <ul>{e.points.map((p, k) => <li key={k}>{p}</li>)}</ul>}
          {e.link && <a className="upd-more" href={e.link.href}>{e.link.label} →</a>}
        </div>
        {e.media && <UpdMedia m={e.media} title={e.title}/>}
      </div>
    </article>
  );
}

function ResUpdates({focusId}) {
  const [res, retry] = useUpdates();
  const [tag, setTag] = useState('all');
  if (res.status === 'error') return <ResLoadError onRetry={retry} what="product updates"/>;
  if (res.status !== 'ready') return <div className="upd">{[0, 1, 2].map(k => <div key={k} className="res-skel" style={{height: 220}}/>)}</div>;
  const all = [...res.data.entries].sort((a, b) => b.date.localeCompare(a.date));
  const shown = all.filter(e => tag === 'all' || (e.tags || []).includes(tag));
  const newest = updDate(res.data.updated || all[0].date);
  const isNew = (e) => (newest - updDate(e.date)) / 864e5 <= UPD_NEW_DAYS;
  const months = [];
  shown.forEach(e => {
    const m = updMonth(e.date);
    if (!months.length || months[months.length - 1].m !== m) months.push({m, items: []});
    months[months.length - 1].items.push(e);
  });
  const count = (id) => all.filter(e => id === 'all' || (e.tags || []).includes(id)).length;
  return (
    <div className="upd">
      <div className="upd-top">
        <div className="upd-filter" role="group" aria-label="Filter updates">
          {[{id: 'all', label: 'Everything'}, ...UPD_TAGS].filter(t => count(t.id)).map(t => (
            <button key={t.id} type="button" className={tag === t.id ? 'on' : ''} aria-pressed={tag === t.id} onClick={() => setTag(t.id)}>
              {t.label}<small>{count(t.id)}</small>
            </button>
          ))}
        </div>
        <p className="upd-sub">New in ClearDeals, newest first. Every update is live for every dealer unless it says Beta.</p>
      </div>
      {months.map(({m, items}) => (
        <section key={m} className="upd-month" aria-label={m}>
          <h2 className="upd-mhead">{m}</h2>
          {items.map(e => <UpdEntry key={e.id} e={e} isNew={isNew(e)} focused={focusId === e.id}/>)}
        </section>
      ))}
      <div className="upd-end">
        <b>Want something we haven’t built?</b>
        <span>Most of these started as a dealer’s request. Tell us what would help your team at <a href="mailto:Info@TreatLeads.com">Info@TreatLeads.com</a>.</span>
      </div>
    </div>
  );
}

function ResourcesPage() {
  const [{tab, article}, setRoute] = useState(readResHash);
  const tabRefs = React.useRef({});
  useEffect(() => {
    const on = () => { setRoute(readResHash()); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  useEffect(() => { try { if (window.clarity) window.clarity('event', 'resources_' + tab); } catch (e) {} }, [tab]);
  const [res, retry] = useResources(tab === 'videos' || tab === 'help');

  const go = (t, a = null, focus) => {
    history.replaceState(null, '', '#' + t + (a ? '/' + a : ''));
    setRoute({tab: t, article: a});
    if (focus) tabRefs.current[t] && tabRefs.current[t].focus();
    if (a || t !== tab) {
      const top = document.getElementById('res-tabs');
      if (top && top.getBoundingClientRect().top < 0) top.scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
    }
  };
  const onKey = (e) => {
    const k = RESOURCE_TABS.findIndex(t => t.id === tab);
    const n = e.key === 'ArrowRight' ? k + 1 : e.key === 'ArrowLeft' ? k - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? RESOURCE_TABS.length - 1 : null;
    if (n === null) return;
    e.preventDefault();
    go(RESOURCE_TABS[(n + RESOURCE_TABS.length) % RESOURCE_TABS.length].id, null, true);
  };

  return (
    <>
      <header className="ai-hero res-hero">
        <span className="cd-eyebrow"><Ic n="GraduationCap" size={15}/>Resources</span>
        <h1>Everything you need<br/><em>to get the most out of ClearDeals.</em></h1>
        <p>Watch a walkthrough, look something up, see what we just shipped, or hand the API docs to your tech person. The same guides our dealers use every day.</p>
      </header>
      <section className="v2-sec white res-sec">
        <div className="v2-in">
          <div id="res-tabs" className="res-tabs" role="tablist" aria-label="Resources" onKeyDown={onKey}>
            {RESOURCE_TABS.map(t => (
              <button key={t.id} id={`res-tab-${t.id}`} ref={el => { tabRefs.current[t.id] = el; }} type="button" role="tab"
                aria-selected={tab === t.id} aria-controls={`res-panel-${t.id}`} tabIndex={tab === t.id ? 0 : -1}
                className={tab === t.id ? 'on' : ''} onClick={() => go(t.id)}>
                <Ic n={t.icon} size={17}/>{t.title}
              </button>
            ))}
          </div>
          <div id={`res-panel-${tab}`} role="tabpanel" aria-labelledby={`res-tab-${tab}`} className="res-panel">
            {tab === 'videos' && <ResVideos res={res} retry={retry}/>}
            {tab === 'developers' && <ResDevelopers/>}
            {tab === 'help' && <ResHelp res={res} retry={retry} articleId={article} openArticle={(a) => go('help', a)}/>}
            {tab === 'updates' && <ResUpdates focusId={article}/>}
          </div>
        </div>
      </section>
      <V2Final/>
    </>
  );
}

const PAGE_TITLES = {
  'in-home': 'In-home proposals', remote: 'Remote proposals', inbox: 'Unified Inbox + Clear AI', reporting: 'Reporting',
  integrations: 'Integrations', ai: 'ChatGPT, Claude + Grok', pricing: 'Pricing: ClearDeals + TreatLeads', resources: 'Resources', why: 'Why ClearDeals',
};
const PAGE = /^\/pricing\/?$/.test(location.pathname) ? 'pricing'
  : (location.pathname.match(/^\/sales\/([a-z-]+)\/?$/) || [])[1] || null;
if (PAGE && PAGE_TITLES[PAGE]) document.title = `${PAGE_TITLES[PAGE]} — ${PAGE === 'pricing' ? 'Treat Engine' : 'ClearDeals'}`;

// ── Social proof: dealers on ClearDeals ──────────────────────────────────────
// Bottom-left on desktop, just above the sticky CTA on phones. Real dealerships from
// ClearDeals' public `signup-feed` edge function, shuffled, with no dates or totals:
// the point is "dealers like you (maybe your competitor) are on this", not our numbers.
const SIGNUP_FEED = 'https://ykplghimbbnakdojrpfm.supabase.co/functions/v1/signup-feed';
const SP_FIRST = 3000;     // first toast 3s after load
const SP_SHOW = 6500;      // on screen
const SP_GAP = 9000;       // quiet time between toasts
const SP_MAX = 6;          // per visit, so it never nags
const SP_DISMISS_KEY = 'te-signup-toast-off';

const SP_JOINED = ['Recently joined ClearDeals', 'Just signed up for ClearDeals', 'Started closing with ClearDeals'];
const SP_UPGRADED = ['Just upgraded their plan', 'Recently upgraded their plan', 'Upgraded to a paid plan'];
const pick = (list) => list[Math.floor(Math.random() * list.length)];

function buildToasts({dealers = []}) {
  return dealers.map(d => ({...d, line: pick(d.upgraded ? SP_UPGRADED : SP_JOINED)}));
}

function DealerLogo({src, name}) {
  const [broken, setBroken] = React.useState(!src);
  return (
    <span className="sp-logo">
      {broken
        ? <b aria-hidden="true">{(name || '?').trim().charAt(0).toUpperCase()}</b>
        : <img src={src} alt="" onError={() => setBroken(true)}/>}
    </span>
  );
}

function SignupToast() {
  const [items, setItems] = React.useState([]);
  const [index, setIndex] = React.useState(-1);
  const [open, setOpen] = React.useState(false);
  const [off, setOff] = React.useState(() => {
    try { return sessionStorage.getItem(SP_DISMISS_KEY) === '1'; } catch { return false; }
  });
  const hover = React.useRef(false);
  const mounted = React.useRef(performance.now());

  React.useEffect(() => {
    if (off) return;
    const ctl = new AbortController();
    // Tiny cached JSON; fetched once React has painted the hero.
    fetch(SIGNUP_FEED, {signal: ctl.signal})
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (d) setItems(buildToasts(d)); })
      .catch(() => {});   // decoration only: no feed, no toast
    return () => ctl.abort();
  }, [off]);

  React.useEffect(() => {
    if (off || !items.length) return;
    const shown = Math.min(SP_MAX, items.length);
    let i = -1, timer;
    const next = () => {
      i += 1;
      if (i >= shown) return;
      setIndex(i); setOpen(true);
      const hide = () => {
        if (hover.current) { timer = setTimeout(hide, 800); return; }
        setOpen(false);
        timer = setTimeout(next, SP_GAP);
      };
      timer = setTimeout(hide, SP_SHOW);
    };
    timer = setTimeout(next, Math.max(0, SP_FIRST - (performance.now() - mounted.current)));
    return () => clearTimeout(timer);
  }, [items, off]);

  if (off || index < 0) return null;
  const item = items[index];
  const dismiss = () => {
    setOpen(false); setOff(true);
    try { sessionStorage.setItem(SP_DISMISS_KEY, '1'); } catch {}
  };

  return (
    <aside className={'sp-toast' + (open ? ' is-open' : '')} aria-label="Dealers using ClearDeals" aria-hidden={!open}
      onMouseEnter={() => { hover.current = true; }} onMouseLeave={() => { hover.current = false; }}>
      <DealerLogo src={item.logo} name={item.name}/>
      <div className="sp-body">
        <span className="sp-eyebrow">Water dealer{item.state ? ` · ${item.state}` : ''}</span>
        <b className="sp-title">{item.name}</b>
        <span className="sp-meta"><i className="sp-dot" aria-hidden="true"/>{item.line}</span>
      </div>
      <button type="button" className="sp-close" onClick={dismiss} aria-label="Hide signup notifications" tabIndex={open ? 0 : -1}>
        <Ic n="X" size={14}/>
      </button>
    </aside>
  );
}

function App() {
  useReveal();
  const body = PAGE === 'inbox' ? <InboxPage/>
    : PAGE && PRODUCT_PAGES[PAGE] ? <ProductPage page={PAGE}/>
    : PAGE === 'integrations' ? <IntegrationsPage/>
    : PAGE === 'ai' ? <AIPage/>
    : PAGE === 'pricing' ? <PricingPage/>
    : PAGE === 'resources' ? <ResourcesPage/>
    : PAGE === 'why' ? <WhyPage/>
    : (
      <>
        <V2Hero/>
        <V2Proof/>
        <V2Ways/>
        <V2Audiences/>
        <WhatsInside/>
        <V2Compare/>
        <V2Steps/>
        <V2Integrations/>
        <V2Results/>
        <PricingTeaser/>
        <V2FAQ/>
        <V2Final/>
      </>
    );
  return (
    <>
      {PAGE === 'pricing' ? <TENav/> : <CDNav/>}
      {body}
      <Footer te={PAGE === 'pricing'}/>
      {!PAGE && <SignupToast/>}
    </>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(<App/>);
// Deep links like /sales#pricing (used by the home page trial button): the
// section only exists once React has rendered, so the browser's own jump on
// load finds nothing. Scroll to it after the first paint.
if (location.hash.length > 1) {
  const jump = (tries) => {
    const el = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (el) el.scrollIntoView();
    else if (tries > 0) setTimeout(() => jump(tries - 1), 100);
  };
  requestAnimationFrame(() => jump(30));
}
