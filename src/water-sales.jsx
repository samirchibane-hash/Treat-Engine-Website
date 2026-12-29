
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

/** Hands a silent clip to the site's shared player (loops.js), which loads, plays and retries it. */
function useClip(still) {
  const ref = React.useRef(null);
  useEffect(() => (still || !ref.current ? undefined : window.TELoops.watch(ref.current)), [still]);
  return ref;
}

const Lu = window.LucideReact || {};
function Ic({n, size = 16, color, sw = 2, style}) {
  const C = Lu[n];
  return C ? <C size={size} color={color} strokeWidth={sw} style={style} aria-hidden="true"/> : null;
}
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const prog = (t, at, dur) => clamp01((t - at) / dur);
const easeOut = (p) => 1 - Math.pow(1 - p, 3);
const back = (p) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2); };
/** Overshoot scale 0 → 1 (badges, checks). */
const pop = (t, at, dur = 420) => { const p = prog(t, at, dur); return p <= 0 ? 0 : back(p); };
/** Characters typed so far. */
const typed = (s, t, at, per = 85) => s.slice(0, Math.max(0, Math.floor((t - at) / per)));
/** A thread item / card landing: fade, lift and settle. */
const land = (p) => ({opacity: Math.min(1, p * 2.5), transform: `translateY(${(1 - p) * 14}px) scale(${0.94 + 0.06 * p})`});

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
// supabase/functions/_shared/adCredits.ts for TreatLeads ads: image 4, carousel 8, selfie video ~10, new funnel 12).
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
      <span className="pr-lead">{credits} credits</span> a month for proposals, ads and funnels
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
            <span className="pr-pop-head tl">TreatLeads ads and funnels</span>
            <ul>
              <li><b>Image ad · 4</b></li>
              <li><b>Carousel · 8</b></li>
              <li><b>Selfie video ad · about 10</b> — longer videos use a little more</li>
              <li><b>New funnel · 12</b> — researched and written for your area</li>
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
    {kind:'yes',  text:'Dedicated account manager'},
    {kind:'head-divided', text:<span className="pr-feat-brand"><i className="cd"/>ClearDeals · close the deal</span>},
    {kind:'yes',  text:<><span className="pr-lead">Residential</span> sales flow</>},
    {kind:'lim',  text:<><span className="pr-lead">1</span> office</>},
    {kind:'lim',  text:<>Up to <span className="pr-lead">5</span> users</>},
    {kind:'yes',  text:'Unlimited products'},
    {kind:'yes',  text:'Financing & Stripe integrations'},
    {kind:'yes',  text:'E-signatures, invoices and care plans'},
    {kind:'yes',  text:'Texts, calls, calendar and deal board'},
    {kind:'yes',  text:'Unlimited pitch recordings & AI coaching'},
    {kind:'head-divided', text:<span className="pr-feat-brand"><i className="tl"/>TreatLeads · get the leads</span>},
    {kind:'tl',   text:<><span className="pr-lead">Image ads, carousels</span> and selfie video ads</>},
    {kind:'tl',   text:<><span className="pr-lead">Funnels</span> that book free water tests</>},
    {kind:'tl',   text:<><span className="pr-lead">Launch</span> to Facebook and Instagram from the chat</>},
    {kind:'tl',   text:'Your own ad account. No markup on ad spend'},
  ];
  const proFeatures = [
    {kind:'head', text:'Everything in Starter, plus'},
    {kind:'plus', text:<CreditsIncluded credits="1,000"/>},
    {kind:'head-divided', text:<span className="pr-feat-brand"><i className="cd"/>ClearDeals · close the deal</span>},
    {kind:'plus', text:<><span className="pr-lead">Unlimited</span> users</>},
    {kind:'plus', text:<><span className="pr-lead">Unlimited</span> offices</>},
    {kind:'plus', text:<><span className="pr-lead">Commercial</span> sales flow</>},
    {kind:'plus', text:<><span className="pr-lead">Rentals</span> catalog</>},
    {kind:'head-divided', text:<span className="pr-feat-brand"><i className="tl"/>TreatLeads · get the leads</span>},
    {kind:'plus', text:<>Ads and funnels for <span className="pr-lead">every office</span></>},
    {kind:'plus', text:<><span className="pr-lead">4×</span> the credits to make them with</>},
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
          <div className="eyebrow">Plans</div>
          <h2 className="section-title">Both products<br/><em style={{fontStyle:'italic',color:'var(--navy)'}}>in every plan.</em></h2>
          <p className="pricing-sub">Pick by the size of your company. You get ClearDeals and TreatLeads either way.</p>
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
          <span>Starter includes 250 credits a month and Pro 1,000, shared by proposals, ads and funnels, starting with your free week. Need more? Packs are 50 credits for $25, or turn on auto-reload and we'll add 50 whenever you run low. Plan credits refresh monthly; pack credits never expire. Ad spend isn't a credit: you pay Facebook directly from your own ad account. Upgrade, downgrade or cancel any time.</span>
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
              <div className="footer-social">
                <a href="https://www.instagram.com/treatengine/" target="_blank" rel="noopener" aria-label="Treat Engine on Instagram"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7.5 2.75h9a4.75 4.75 0 0 1 4.75 4.75v9a4.75 4.75 0 0 1-4.75 4.75h-9a4.75 4.75 0 0 1-4.75-4.75v-9A4.75 4.75 0 0 1 7.5 2.75Z" fill="none" stroke="currentColor" strokeWidth="1.8"/><circle cx="12" cy="12" r="4.1" fill="none" stroke="currentColor" strokeWidth="1.8"/><circle cx="17.1" cy="6.9" r="1.2"/></svg></a>
                <a href="https://www.facebook.com/treatengine/" target="_blank" rel="noopener" aria-label="Treat Engine on Facebook"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.6 21.5v-8.1h2.75l.45-3.35h-3.2V7.9c0-.97.3-1.63 1.68-1.63h1.7V3.28A22 22 0 0 0 14.5 3.15c-2.5 0-4.2 1.52-4.2 4.3v2.6H7.5v3.35h2.8v8.1h3.3Z"/></svg></a>
                <a href="https://www.linkedin.com/company/treat-engine/" target="_blank" rel="noopener" aria-label="Treat Engine on LinkedIn"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3.6 9.2h3.6v11.6H3.6V9.2ZM5.4 3.4a2.1 2.1 0 1 1 0 4.2 2.1 2.1 0 0 1 0-4.2ZM9.5 9.2h3.45v1.6h.05c.48-.9 1.65-1.87 3.4-1.87 3.65 0 4.3 2.4 4.3 5.5v6.37h-3.6v-5.65c0-1.35-.02-3.08-1.87-3.08-1.88 0-2.17 1.47-2.17 2.98v5.75H9.5V9.2Z"/></svg></a>
                <a href="https://www.youtube.com/@treat-engine" target="_blank" rel="noopener" aria-label="Treat Engine on YouTube"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21.6 7.2a2.5 2.5 0 0 0-1.77-1.77C18.25 5 12 5 12 5s-6.25 0-7.83.43A2.5 2.5 0 0 0 2.4 7.2 26 26 0 0 0 2 12c0 1.62.13 3.24.4 4.8a2.5 2.5 0 0 0 1.77 1.77C5.75 19 12 19 12 19s6.25 0 7.83-.43a2.5 2.5 0 0 0 1.77-1.77c.27-1.56.4-3.18.4-4.8s-.13-3.24-.4-4.8ZM10 15V9l5.2 3L10 15Z"/></svg></a>
              </div>
            </div>
          ) : (
            <div className="footer-brand">
              <img loading="lazy" src="/uploads/cleardeals-logo-white.png" alt="ClearDeals by Treat Engine" style={{height: 44, width: 'auto'}}/>
              <p>Guided proposals, e-signatures and follow-up for residential water treatment dealers.</p>
              <div className="footer-social">
                <a href="https://www.instagram.com/treatengine/" target="_blank" rel="noopener" aria-label="Treat Engine on Instagram"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7.5 2.75h9a4.75 4.75 0 0 1 4.75 4.75v9a4.75 4.75 0 0 1-4.75 4.75h-9a4.75 4.75 0 0 1-4.75-4.75v-9A4.75 4.75 0 0 1 7.5 2.75Z" fill="none" stroke="currentColor" strokeWidth="1.8"/><circle cx="12" cy="12" r="4.1" fill="none" stroke="currentColor" strokeWidth="1.8"/><circle cx="17.1" cy="6.9" r="1.2"/></svg></a>
                <a href="https://www.facebook.com/treatengine/" target="_blank" rel="noopener" aria-label="Treat Engine on Facebook"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.6 21.5v-8.1h2.75l.45-3.35h-3.2V7.9c0-.97.3-1.63 1.68-1.63h1.7V3.28A22 22 0 0 0 14.5 3.15c-2.5 0-4.2 1.52-4.2 4.3v2.6H7.5v3.35h2.8v8.1h3.3Z"/></svg></a>
                <a href="https://www.linkedin.com/company/treat-engine/" target="_blank" rel="noopener" aria-label="Treat Engine on LinkedIn"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3.6 9.2h3.6v11.6H3.6V9.2ZM5.4 3.4a2.1 2.1 0 1 1 0 4.2 2.1 2.1 0 0 1 0-4.2ZM9.5 9.2h3.45v1.6h.05c.48-.9 1.65-1.87 3.4-1.87 3.65 0 4.3 2.4 4.3 5.5v6.37h-3.6v-5.65c0-1.35-.02-3.08-1.87-3.08-1.88 0-2.17 1.47-2.17 2.98v5.75H9.5V9.2Z"/></svg></a>
                <a href="https://www.youtube.com/@treat-engine" target="_blank" rel="noopener" aria-label="Treat Engine on YouTube"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21.6 7.2a2.5 2.5 0 0 0-1.77-1.77C18.25 5 12 5 12 5s-6.25 0-7.83.43A2.5 2.5 0 0 0 2.4 7.2 26 26 0 0 0 2 12c0 1.62.13 3.24.4 4.8a2.5 2.5 0 0 0 1.77 1.77C5.75 19 12 19 12 19s6.25 0 7.83-.43a2.5 2.5 0 0 0 1.77-1.77c.27-1.56.4-3.18.4-4.8s-.13-3.24-.4-4.8ZM10 15V9l5.2 3L10 15Z"/></svg></a>
              </div>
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
              <a href="/resources#videos">Video Tutorials</a>
              <a href="/resources#help">Help Articles</a>
              <a href="/resources#updates">Product Updates</a>
              <a href="/resources#developers">MCP &amp; API Docs</a>
            </div>
            <div className="footer-col">
              <h4>Treat Engine</h4>
              <a href="/home">Home</a>
              <a href="/webinars">Webinars</a>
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
            <a href="/resources#videos">Video Tutorials</a>
            <a href="/resources#help">Help Articles</a>
            <a href="/resources#updates">Product Updates</a>
            <a href="/resources#developers">MCP &amp; API Docs</a>
            <a {...trialProps('footer')}>{CTA.start}</a>
          </div>
          <div className="footer-col">
            <h4>Treat Engine</h4>
            <a href="/ads">TreatLeads</a>
            <a href="/webinars">Webinars</a>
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

/** "Treat AI" wears its app gradient in headlines, same as the TreatLeads pages. Body text and buttons stay plain. */
const ai = (t) => (typeof t === 'string' && t.includes('Treat AI')
  ? t.split('Treat AI').flatMap((x, i) => (i ? [<span className="tl-ai" key={i}>Treat AI</span>, x] : [x]))
  : t);

function V2Head({eyebrow, l1, l2, sub, center, dark}) {
  return (
    <div className={`v2-head${center ? ' center' : ''}${dark ? ' dark' : ''}`}>
      {eyebrow && <div className="eyebrow">{eyebrow}</div>}
      <h2>{ai(l1)}{l2 && <><br/><em>{ai(l2)}</em></>}</h2>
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
  {href: '/sales/inbox',     icon: 'MessagesSquare', title: 'Unified Inbox',     sub: 'AI follow-up that writes itself', ai: 'Treat AI'},
  {href: '/sales/reporting', icon: 'BarChart3',      title: 'Reporting',         sub: 'Pipelines, leaderboards and close rates'},
];
/* The four tabs of /resources. The Learn menu (learn-menu.js) deep-links to each one. */
const RESOURCE_TABS = [
  {id: 'videos',     icon: 'PlayCircle', title: 'Video Tutorials'},
  {id: 'help',       icon: 'LifeBuoy',   title: 'Help Articles'},
  {id: 'updates',    icon: 'Rocket',     title: 'Product Updates'},
  {id: 'developers', icon: 'Code2',      title: 'MCP & API Docs'},
];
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

/* The shared Learn menu (learn-menu.js) fills this in; React only places it. `list` = flat, for phone panels. */
const LearnMenu = ({list}) => list
  ? <div data-te-learn="list" ref={el => el && window.TELearn && window.TELearn.mount(el)}/>
  : <span data-te-learn="" ref={el => el && window.TELearn && window.TELearn.mount(el)}/>;

function CDNav() {
  const {useRef} = React;
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(null);           // desktop menu: 'product' | null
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
            <LearnMenu/>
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
        <LearnMenu list/>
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
  // Always autoplays, phones included (same as desktop), so it skips the reduced-motion check.
  const ref = useClip(false);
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
  const ref = useClip(reduced);
  if (phone) return (
    <div className="cd-phone">
      <div className="cd-phone-status" aria-hidden="true">
        <b>9:41</b><span className="cd-phone-notch"/>
        <span className="cd-phone-icons"><i/><i/><i/><em/></span>
      </div>
      <video ref={ref} className="cd-phone-clip" poster={`/uploads/${clip}-poster.jpg`} autoPlay={!reduced} muted loop playsInline
        preload={reduced ? 'none' : 'auto'} aria-label={label}>
        <source src={`/uploads/${clip}.mp4`} type="video/mp4"/>
        <source src={`/uploads/${clip}.webm`} type="video/webm"/>
      </video>
    </div>
  );
  return (
    <div className="cd-clip">
      <div className="cd-clip-bar" aria-hidden="true"><i/><i/><i/><span>cleardeals.treatengine.com</span></div>
      <video ref={ref} className="v2-clip" poster={`/uploads/${clip}-poster.jpg`} autoPlay={!reduced} muted loop playsInline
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
      <h1>Close More <span style={{whiteSpace: 'nowrap'}}>In-Home</span> <em style={{whiteSpace: 'nowrap'}}>(&amp; Remote)</em><br/>Water Filtration Sales</h1>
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

/* ═══════════════ How it works: one looping clip per step ═══════════════
 * Clips: treatprezi campaigns/src/compositions/ClearDealsSite.tsx (render with scripts/render-cd-site.sh), the same
 * light system as the TreatLeads loops on /ads. They carry no headline of their own; the words are here. Every figure in
 * them is the Tarheel Pure Water demo deal. Order follows the sale: test → build → savings → send → sign → follow up. */
/* What each loop shows, for screen readers. Clips: scripts/render-cd-site.sh in the campaigns repo. */
const CD_LOOPS = {
  water: 'Typing ZIP code 28409, the local water report loading at 12.3 grains per gallon, then the in-home test results landing under it',
  build: 'Adding a softener, a reverse osmosis system and a booster pump while the monthly payment climbs to $150.98',
  savings: 'Spending $165 a month now next to $151 a month to own the system, then a 20-year chart reaching $19,670 in savings',
  send: 'Sending a proposal, the tracker turning to Opened, and the homeowner scrolling her water results and recommended system on her phone',
  close: 'Choosing financing at $111 a month, signing the agreement, and a Deal closed update',
  follow: 'Treat AI writing a follow-up, the homeowner replying, Treat AI stepping back, the sales rep answering and the install landing on the calendar',
  redline: 'An owner setting a $6,200 red line, a rep’s $5,900 price being refused, then $6,495 saving',
  board: 'A deal moving from Sent to Signed to Paid on its own, then the sales rep taking first place on the leaderboard',
  setup: 'Picking a brand and the catalog loading, then the presentation, agreement, payments and lenders each getting checked off',
  options: 'Two options side by side at $82.11 and $111.00 a month, the homeowner tapping Option B, and the sales rep getting the update',
  pitch: 'A sales rep saving an appointment recording, the pitch being analyzed, then a score of 8 with what went well and next steps to close',
  leaders: 'A team leaderboard ranked by revenue, then re-ranking by close rate with one tap',
  week: 'Treat AI writing day 1, 2, 4 and 7 of a follow-up from the customer’s water test, discount and monthly payment',
  thread: 'An opened proposal email, a recorded call and a text in one conversation, with a second team member answering the customer',
  crm: 'A lead arriving from a CRM, being assigned, presented, financed and signed, then the closed deal going back to the CRM',
  calendar: 'A homeowner booking a 10:00 AM water test, the visit landing on the team’s week and syncing to Google Calendar',
  catalog: 'Asking for Good, Better and Best packages by chat, checking the preview, then saying yes to save them',
};

const CD_STORY = [
  {clip: 'water', eyebrow: 'Water test', l1: 'Show them', l2: 'their water.',
   text: 'Type the ZIP and their local water report loads on its own. Log your in-home test and it sits right on top.',
   checks: ['Public water data, not a sales claim', 'Flags what needs treatment'],
   link: ['/sales/in-home', 'See in-home proposals']},
  {clip: 'build', eyebrow: 'System buildout', l1: 'Build the system.', l2: 'Watch the payment move.',
   text: 'Tap in the softener, the RO and the add-ons. The total and the monthly payment update at your lender’s rate as you go.',
   checks: ['Your catalog, at your prices', 'Packages, add-ons and care plans built in'],
   link: ['/sales/in-home', 'See the buildout']},
  {clip: 'savings', eyebrow: 'Savings', l1: 'Close on', l2: 'the savings.',
   text: 'Put what hard water already costs them next to owning the system. Then show how far apart the two get over 20 years.',
   checks: ['Monthly and 20-year views', 'Shows the year it pays for itself'],
   link: ['/sales/in-home', 'See the comparison']},
  {clip: 'send', eyebrow: 'Remote sales', l1: 'Not ready yet?', l2: 'Send the link.',
   text: 'They get the whole proposal on their phone: their water, their system, their payment. You see it the moment they open it.',
   checks: ['Quote out-of-area homes without the drive', '“Let me think about it” gets the full pitch again'],
   link: ['/sales/remote', 'See remote proposals']},
  {clip: 'close', eyebrow: 'Financing and signature', l1: 'They pick how to pay.', l2: 'Then they sign.',
   text: 'Your lenders, card, bank, check or cash, all inside the proposal. They sign on any device and your team gets the update.',
   checks: ['Work with the lenders you already use', 'Draw it or type it'],
   link: ['/sales/integrations', 'See lenders and integrations']},
  {clip: 'follow', eyebrow: 'Follow-up', l1: 'Treat AI follows up.', l2: 'Your rep books the install.',
   text: 'Seven days of emails and texts, written from that customer’s own deal. When they reply, Treat AI steps back and your rep takes over.',
   checks: ['Texts, emails and calls in one thread', 'Installs sync to Google Calendar'],
   link: ['/sales/inbox', 'See Treat AI and the inbox']},
];

/** A silent loop that loads as it gets close and plays only while it's on screen. Reduced motion keeps the poster. */
function LoopClip({name, src = `sales-loops/cd-${name}`, label = CD_LOOPS[name]}) {
  const reduced = usePrefersReducedMotion();
  const ref = useClip(reduced);
  return (
    <video ref={ref} className="cd-loop" poster={`/uploads/${src}-poster.jpg`} width="1080" height="1080"
      muted loop playsInline preload="none" aria-label={label}>
      <source src={`/uploads/${src}-m.mp4`} type="video/mp4" media="(max-width: 760px)"/>
      <source src={`/uploads/${src}.mp4`} type="video/mp4"/>
    </video>
  );
}

/** Copy on one side, a loop on the other, sides alternating. `numbered` only when the rows are steps in order. */
function StoryRows({rows, numbered}) {
  const List = numbered ? 'ol' : 'ul';
  return (
    <List className="cd-story-list">
      {rows.map((s, i) => (
        <li className="cd-story-row reveal" key={s.clip}>
          <div className="cd-story-copy">
            <div className="cd-story-eyebrow">{numbered && <span className="cd-story-n">{i + 1}</span>}{s.eyebrow}</div>
            <h3>{ai(s.l1)}<br/><em>{ai(s.l2)}</em></h3>
            <p>{s.text}</p>
            {s.checks && <ul>{s.checks.map(c => <Ck key={c}>{c}</Ck>)}</ul>}
            {s.logos && <div className="cd-story-logos">{s.logos.map(([src, name, mark]) => (
              <span key={name} className={mark ? 'mark' : undefined}><img loading="lazy" src={src} alt={mark ? '' : name}/>{mark && name}</span>
            ))}</div>}
            {s.link && <a className="cd-story-link" href={s.link[0]}>{s.link[1]} <span aria-hidden="true">→</span></a>}
          </div>
          <div className="cd-story-media"><LoopClip name={s.clip}/></div>
        </li>
      ))}
    </List>
  );
}

function LoopDuo({items}) {
  return (
    <div className="cd-duo">
      {items.map(o => (
        <div className="cd-duo-card reveal" key={o.clip}>
          <LoopClip name={o.clip}/>
          <h3>{ai(o.title)}</h3>
          <p>{o.text}</p>
        </div>
      ))}
    </div>
  );
}

function SalesStory() {
  return (
    <section className="v2-sec white cd-story" id="features">
      <div className="v2-in">
        <V2Head center eyebrow="How it works" l1="From water test" l2="to signed install."
          sub="At the kitchen table or three counties away, it’s the same guided proposal. Here’s what each step looks like."/>
        <StoryRows rows={CD_STORY} numbered/>
        <div className="v2-center-cta"><TrialButton cta="how_story"/></div>
      </div>
    </section>
  );
}

const CD_OWNERS = [
  {clip: 'redline', title: 'Nobody sells below your floor.', text: 'Set a red line on any product. Reps can price above it, never under it.'},
  {clip: 'board', title: 'A deal board that moves itself.', text: 'Cards move when customers sign and pay, and the leaderboard keeps score.'},
];

function OwnerClips() {
  return (
    <section className="v2-sec cream" id="owners">
      <div className="v2-in">
        <V2Head center eyebrow="For owners and managers" l1="Hold your price." l2="See every deal."/>
        <LoopDuo items={CD_OWNERS}/>
        <p className="wi-also">
          <strong>Also inside:</strong> AI pitch scoring, maintenance plans, rentals, offline mode, team updates, and CRM integrations with ServiceTitan, GoHighLevel, Housecall Pro, Jobber and more
        </p>
      </div>
    </section>
  );
}

const SETUP_STEPS = [
  ['Import your catalog', 'Pick your brand and we load every system with photos and descriptions. You just set prices.'],
  ['Choose a presentation', 'Pick a ready-made style. Your logo and colors go on it for you, or send us yours.'],
  ['Upload your agreement', 'We map the fields for e-signature. Or start today on the ClearDeals Standard agreement.'],
  ['Connect Stripe and financing', 'Take deposits online and add the lenders you already work with.'],
];

function SetupSection() {
  return (
    <section className="v2-sec white" id="get-started">
      <div className="v2-in cd-setup">
        <div className="cd-setup-media reveal"><LoopClip name="setup"/></div>
        <div>
          <V2Head eyebrow="Getting started" l1="Live in minutes." l2="First proposal same day."/>
          <ol className="cd-setup-steps">
            {SETUP_STEPS.map(([t, d], i) => <li key={t}><span className="cd-story-n">{i + 1}</span><div><h3>{t}</h3><p>{d}</p></div></li>)}
          </ol>
          <TrialButton cta="steps" label={CTA.start}/>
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
          <div className="v2-final-team">
            <img src="/uploads/team/dealer-team.webp" width="1200" height="730" loading="lazy" decoding="async"
              alt="A water treatment company’s sales manager, owner and sales rep standing in front of water softeners"/>
          </div>
          <TrialButton cta="final"/>
          <span>{TRIAL_LINE} · Cancel anytime</span>
        </div>
      </div>
    </section>
  );
}

const PRODUCT_PAGES = {
  'in-home': {
    title: 'In-home proposals', icon: 'Tablet',
    h1: 'Close it at the kitchen table.', em: 'Before the truck leaves.',
    sub: 'Your rep walks the homeowner through their water, the system, the monthly payment and the savings on a tablet. Then they get the signature and the deposit right there.',
    media: {clip: 'in-home/cd-in-home', label: 'A sales rep building a water treatment proposal in ClearDeals: water quality, system and add-ons, savings, financing and a discount'},
    head: ['From the first test', 'to the signature.', 'Four screens, in the order your rep walks through them at the table.'], numbered: true,
    rows: [
      {clip: 'water', eyebrow: 'Their water', l1: 'Start with', l2: 'what’s in it.',
       text: 'Your rep types the ZIP and the local water report is on the tablet. The readings from the sink go right on top of it.',
       checks: ['Local utility and EPA data for their ZIP', 'Red flags on anything that needs treatment']},
      {clip: 'build', eyebrow: 'Their system', l1: 'Add what they need.', l2: 'See what it costs.',
       text: 'Every softener, filter and add-on you sell is one tap away. The total and the monthly payment keep up as your rep builds.',
       checks: ['Packages, add-ons and care plans', 'Your prices, at your lender’s rate']},
      {clip: 'savings', eyebrow: 'Their savings', l1: 'Put the price', l2: 'next to the waste.',
       text: 'Hard water already costs them soap, energy and repairs. Show that number beside the payment, then run it out 20 years.',
       checks: ['Finance it or pay in full, side by side', 'The year the system pays for itself']},
      {clip: 'close', eyebrow: 'Their signature', l1: 'Pick a payment.', l2: 'Sign the tablet.',
       text: 'Financing, card, bank, check or cash. They choose, sign with a finger, and your team hears about it before the truck starts.',
       checks: ['Deposits by card or bank through Stripe', 'Your own agreement, filled in for you']},
    ],
    duoHead: ['While your rep sells,', 'your price holds.'],
    duo: [
      {clip: 'redline', title: 'A floor on every price.', text: 'Set a red line per product. Reps can go above it, never below.'},
      {clip: 'pitch', title: 'A score on every pitch.', text: 'Record the appointment and get a score, what went well and what to do next.'},
    ],
  },
  remote: {
    title: 'Remote proposals', icon: 'Send',
    h1: 'Send one link.', em: 'Close from three counties away.',
    sub: 'Build the proposal from the office and text or email it. They see their water report, compare your options, pick one, finance it and sign, all from their phone.',
    media: {clip: 'remote/cd-remote', phone: true, label: 'A homeowner on her phone walking her Guided Proposal: her water test, her recommended system, costs and savings, then financing and signing'},
    head: ['One link.', 'The whole sale.', 'What happens after you hit send, on their phone and on yours.'], numbered: true,
    rows: [
      {clip: 'send', eyebrow: 'They open it', l1: 'Text it, email it,', l2: 'see it get opened.',
       text: 'They get the same guided proposal your best rep gives at the table. You get a heads-up the moment they open it.',
       checks: ['Their water, their system, their price', 'Nothing to download or log in to']},
      {clip: 'options', eyebrow: 'They choose', l1: 'Two or three options.', l2: 'They pick one.',
       text: 'Each option stands on its own with a monthly payment and a cash price. When they choose, your rep knows which one.',
       checks: ['Photos and details for every product', 'Discounts already taken off']},
      {clip: 'close', eyebrow: 'They pay and sign', l1: 'Financed and signed', l2: 'from the couch.',
       text: 'They apply with your lender or pay by card or bank, then sign on their phone. No second trip to collect a signature.',
       checks: ['Works with the lenders you already use', 'Signed copy saved to the deal']},
      {clip: 'follow', eyebrow: 'Not yet?', l1: 'Treat AI', l2: 'keeps in touch.',
       text: 'If they go quiet, Treat AI follows up for seven days from their own proposal. When they answer, your rep takes over.',
       checks: ['“Let me think about it” gets the full pitch again', 'Every reply lands in one inbox'], link: ['/sales/inbox', 'See how follow-up works']},
    ],
  },
  reporting: {
    title: 'Reporting', icon: 'BarChart3',
    h1: 'See every deal.', em: 'Know who’s closing.',
    sub: 'Pipelines move on their own when customers open, sign, pay or book. Leaderboards show revenue, deals and close rate by rep, for any month, quarter or year.',
    media: {clip: 'reporting/cd-reporting', label: 'A sales manager checking the ClearDeals pipeline board, then re-ranking the leaderboard by close rate'},
    head: ['Know where every deal is.', 'And who’s closing.', 'What owners and managers check in the morning.'],
    rows: [
      {clip: 'board', eyebrow: 'Pipelines', l1: 'Cards move', l2: 'when customers do.',
       text: 'They open it, sign it or pay, and the deal moves on its own. No asking reps to update the board.',
       checks: ['See what needs follow-up at a glance', 'Owners and managers get an update on every signed deal']},
      {clip: 'leaders', eyebrow: 'Leaderboard', l1: 'Rank the team', l2: 'by what matters.',
       text: 'Tap revenue, deals, proposals or close rate and the order changes. Go back to any month, quarter or year.',
       checks: ['See who’s closing, not just who’s busy', 'Export it whenever you need to']},
      {clip: 'pitch', eyebrow: 'Pitch scores', l1: 'Coach the pitch.', l2: 'Skip the ride-along.',
       text: 'Reps record the appointment. In about 30 seconds you get a score, what went well and the next steps to close.',
       checks: ['Full transcript with every recording', 'Same scorecard for every rep']},
      {clip: 'redline', eyebrow: 'Red line pricing', l1: 'Your floor', l2: 'stays your floor.',
       text: 'Set the lowest price you’ll take on each product. The app won’t let a rep save anything under it.',
       checks: ['Set it per product', 'Reps can still price above it']},
    ],
  },
};

function PageHero({icon, eyebrow, h1, em, sub, media, badge, stacked}) {
  return (
    <header className={`cd-hero${media ? '' : ' no-media'}${stacked ? ' stacked' : ''}`}>
      <div className="cd-hero-copy">
        <span className="cd-eyebrow"><Ic n={icon} size={15}/>{eyebrow}{badge && <i className="cd-soon">{badge}</i>}</span>
        <h1>{ai(h1)}<br/><em>{ai(em)}</em></h1>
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

function ProductPage({page}) {
  const cfg = PRODUCT_PAGES[page];
  const m = cfg.media;
  return (
    <>
      <PageHero icon={cfg.icon} eyebrow={cfg.title} h1={cfg.h1} em={cfg.em} sub={cfg.sub} stacked={!m.phone}
        media={<ProductClip clip={m.clip} label={m.label} phone={m.phone}/>}/>
      <section className="v2-sec white cd-story">
        <div className="v2-in">
          <V2Head center l1={cfg.head[0]} l2={cfg.head[1]} sub={cfg.head[2]}/>
          <StoryRows rows={cfg.rows} numbered={cfg.numbered}/>
        </div>
      </section>
      {cfg.duo && (
        <section className="v2-sec cream">
          <div className="v2-in">
            <V2Head center l1={cfg.duoHead[0]} l2={cfg.duoHead[1]}/>
            <LoopDuo items={cfg.duo}/>
          </div>
        </section>
      )}
      <MorePages current={page}/>
      <V2Final/>
    </>
  );
}

/* ═══════════════ /sales/inbox: Unified Inbox + Treat AI ═══════════════
 * Leads with Treat AI, the 7-day follow-up that starts the moment a proposal is sent,
 * then the inbox where every reply lands. The hero demo is the pitch: switch the deal's
 * facts (opened? promo? financing?) and the messages rewrite themselves, the way the
 * real plan does.
 *
 * Congruence: the day plan, text days, send window and stop rules mirror the app's
 * supabase/functions/_shared/clearAi.ts (planDay, SMS_DAYS) and clear-ai-run. Discounts
 * show up on days 2 and 6 only, money on day 4 only, the full price never. The customer,
 * rep, company and figures below are sample data, not a real deal.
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

/* The week here and in the `week` loop follows planDay in _shared/clearAi.ts: change them together. */
const INBOX_ROWS = [
  {clip: 'week', eyebrow: 'The 7-day follow-up', l1: 'Seven days.', l2: 'Written from their deal.',
   text: 'The first message goes out the morning after you send. Each day picks up something from their proposal: the water test, the discount, the monthly payment.',
   checks: ['An email every day, plus texts on days 1, 4 and 7', 'If a number isn’t on their proposal, it isn’t in the message']},
  {clip: 'follow', eyebrow: 'The handoff', l1: 'They reply.', l2: 'Your rep takes over.',
   text: 'Treat AI stops the moment a customer answers, signs or pays. Your rep picks up in the same conversation and gets the job on the schedule.',
   checks: ['No robot talking over your rep', 'Pause or resume any customer yourself']},
  {clip: 'thread', eyebrow: 'Unified Inbox', l1: 'Texts, calls, emails.', l2: 'One thread.',
   text: 'Everything you and the customer said, in order, on the deal. Anyone on the team can read it and answer.',
   checks: ['Text and call from your business number', 'Listen back to recorded calls']},
  {clip: 'calendar', eyebrow: 'Calendar', l1: 'They pick a time.', l2: 'It’s on your week.',
   text: 'Share a booking page and homeowners choose an open slot for a water test. It lands on your team’s calendar next to the installs.',
   checks: ['Only shows times you’re open', 'Syncs to Google Calendar']},
];

function InboxPage() {
  const controls = [
    ['SlidersHorizontal', 'Your voice', 'Friendly or straight-shooter. Treat AI writes as your rep, signed with their name.'],
    ['MessageSquare', 'Email, plus texts', 'Texts go out on days 1, 4 and 7 when the customer agreed to texts. Turn them off anytime.'],
    ['Clock', 'Good timing', 'Mornings, 9 to 11:30 in your time zone. Sundays off unless you want them.'],
    ['Pause', 'Pause any deal', 'Pause or resume one customer from their conversation, or switch Treat AI off for the whole team.'],
  ];
  return (
    <>
      <header className="cd-hero stacked cai-hero">
        <div className="cd-hero-copy">
          <span className="cd-eyebrow cai-eyebrow"><Ic n="Sparkles" size={15}/>Unified Inbox <i className="cai-pill">Treat AI</i></span>
          <h1>Send the proposal.<br/><em>{ai('Treat AI follows up.')}</em></h1>
          <p>The moment a proposal goes out, Treat AI lines up a 7-day follow-up by email and text, written from that customer’s own deal: their water results, their system, their discount, their monthly payment. When they write back, it steps aside and your rep picks it up in one inbox.</p>
          <div className="v2-hero-ctas cd-hero-ctas">
            <TrialButton cta="page_unified_inbox"/>
          </div>
          <div className="cd-hero-meta">{TRIAL_LINE} · Treat AI is on from day one</div>
        </div>
        <div className="cd-hero-media">
          <ProductClip clip="inbox/cd-inbox-clear-ai" label="A customer conversation in the ClearDeals inbox: Treat AI's purple follow-up emails about the customer's $500 discount and $106 monthly payment, then the customer texts back, Treat AI steps aside and the sales rep answers"/>
        </div>
      </header>

      <section className="v2-sec white cai-try-sec">
        <div className="v2-in">
          <V2Head center eyebrow="Try it" l1="Change the deal." l2="Watch the follow-up rewrite itself."
            sub="Same customer, same week. Flip what’s on the proposal and see what Treat AI sends each day."/>
          <div className="cai-try"><ClearAiDemo/></div>
        </div>
      </section>

      <section className="v2-sec cream cd-story">
        <div className="v2-in">
          <V2Head center l1="From “not yet”" l2="to on the schedule."/>
          <StoryRows rows={INBOX_ROWS}/>
        </div>
      </section>

      <section className="v2-sec white cai-controls-sec">
        <div className="v2-in">
          <V2Head center eyebrow="Settings → Treat AI" l1="On for every proposal." l2="Tuned your way."
            sub="Treat AI starts working the day you sign up. Owners can tune how it sounds and when it sends in one screen."/>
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
const INTEGRATION_ROWS = [
  {clip: 'crm', eyebrow: 'Your CRM', l1: 'Keep your CRM.', l2: 'Skip the retyping.',
   text: 'New leads land in ClearDeals ready to assign. When a deal closes, the equipment, price, payment and agreement status go back to where your office works.',
   logos: [['servicetitan.svg', 'ServiceTitan'], ['housecall-pro.webp', 'Housecall Pro'], ['jobber.svg', 'Jobber'], ['highlevel.svg', 'HighLevel'], ['hubspot.svg', 'HubSpot'], ['zapier.svg', 'Zapier']]
     .map(([f, n]) => ['/uploads/integrations/' + f, n])},
  {clip: 'close', eyebrow: 'Payments and financing', l1: 'Your lenders.', l2: 'Your Stripe account.',
   text: 'Show a monthly payment in every proposal and send customers straight to your lender’s application. Card and bank payments go to your own Stripe.',
   logos: [['/uploads/whats-inside/stripe-wordmark.svg', 'Stripe'],
     ...[['usbank-mark.png', 'U.S. Bank'], ['goodleap-logo.jpg', 'GoodLeap'], ['foundation-finance-mark.png', 'Foundation Finance'], ['aqua-finance-mark.png', 'Aqua Finance'], ['greensky-mark.png', 'GreenSky'], ['synchrony-mark.png', 'Synchrony'], ['service-finance-mark.png', 'Service Finance'], ['wisetack-mark.png', 'Wisetack']]
       .map(([f, n]) => ['/uploads/lenders/' + f, n, true])]},
  {clip: 'calendar', eyebrow: 'Google Calendar', l1: 'Booked once.', l2: 'On every calendar.',
   text: 'Water tests and installs show up on your team’s Google Calendar and move when the appointment moves.',
   checks: ['Busy times on Google can’t be booked over', 'Customers can get an invite too']},
];

function IntegrationsPage() {
  return (
    <>
      <PageHero icon="Plug" eyebrow="Integrations" h1="The missing middle" em="of your sales stack."
        sub="Your CRM brings the lead. Stripe and your lender handle the money. ClearDeals is the part in between where the sale actually happens, at the kitchen table or by link, and it hooks into the rest. We set it up for you."
        media={<GapFlow/>} stacked/>
      <section className="v2-sec white cd-story">
        <div className="v2-in">
          <V2Head center l1="Leads in." l2="Signed deals out."/>
          <StoryRows rows={INTEGRATION_ROWS}/>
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
 * customers and figures. */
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

const AI_ROWS = [
  {clip: 'catalog', eyebrow: 'Set up by chat', l1: 'Say what you sell.', l2: 'It builds the catalog.',
   text: 'Ask for packages, a price change or a new discount the way you’d ask someone in the office. You see it before it’s saved.',
   checks: ['“Raise every RO system 5%”', '“Add the Clack WS1 softeners at $2,499”', '“$300 off softeners through January”']},
  {clip: 'pitch', eyebrow: 'Already inside ClearDeals', l1: 'It listens to the pitch.', l2: 'Then helps you coach.',
   text: 'No ChatGPT or Claude needed for this one. Record the appointment and you get a score, what went well and the next steps in about 30 seconds.',
   checks: ['A transcript of every recorded pitch', 'A built-in assistant for any how-do-I question'], link: ['/sales/reporting', 'See reporting and coaching']},
];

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

      <section className="v2-sec cream cd-story">
        <div className="v2-in">
          <StoryRows rows={AI_ROWS.slice(0, 1)}/>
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

      <section className="v2-sec cream cd-story">
        <div className="v2-in">
          <StoryRows rows={AI_ROWS.slice(1)}/>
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

/* The two products, side by side, same weight. Each says what it does for the dealer, then what is in it.
 * Keep the two lists the same length (Samir, 2026-12-24: the page leaned towards TreatLeads). */
const PLAN_PRODUCTS = [
  {key: 'cd', logo: ['/uploads/cleardeals-logo-black.png', 350, 143], name: 'ClearDeals', l1: 'Close the job', l2: 'on the first visit.',
   text: 'Everything your rep needs at the kitchen table, and everything your office needs after it.',
   src: 'sales-loops/cd-close', label: 'A homeowner choosing financing, signing the agreement and the deal closing',
   items: [
     ['Proposals that sell the water first', 'Their local water report and your test, next to the system that fixes it.'],
     ['Your prices, protected', 'Packages, add-ons and care plans, with a floor no rep can go under.'],
     ['Financing, signature and payment', 'Your lenders, card, bank, check or cash. Signed on any device.'],
     ['A link for “let me think about it”', 'They get the full proposal on their phone. You see when they open it.'],
     ['Follow-up that doesn’t get forgotten', 'Treat AI texts and emails for seven days, then hands the reply to your rep.'],
     ['Your whole team in one place', 'Texts, calls, calendar, deal board and leaderboard.'],
   ],
   link: ['/sales', 'See everything in ClearDeals']},
  {key: 'tl', logo: ['/uploads/treatleads-logo.png', 378, 137], name: 'TreatLeads', l1: 'Fill the calendar', l2: 'with water tests.',
   text: 'Your own Facebook and Instagram ads, and the page that turns a tap into a booked visit.',
   src: 'treatleads/how-book', label: 'A homeowner picking a time for a free water test, then the booked visit and the new lead',
   items: [
     ['Image ads and carousels', 'Treat AI designs them from your systems, your logo and your offers.'],
     ['Selfie video ads', 'Film on your phone. Treat AI cuts it and adds the captions.'],
     ['Pages about their water', 'Written from local water reports, not a generic home page.'],
     ['Booking built in', 'Homeowners pick a time and it lands on your calendar.'],
     ['Launch without Ads Manager', 'Pick a budget and go live from the chat, in your own ad account.'],
     ['Leads ready to work', 'Each one opens in ClearDeals with the ad it came from.'],
   ],
   link: ['/ads', 'See everything in TreatLeads']},
];
const PLAN_PROMISES = [
  ['BadgeDollarSign', 'One login, one bill',   'A lead from your ad is already a deal in ClearDeals. Nothing to copy over.'],
  ['Wallet',          'No markup on ad spend', 'Your budget goes from your card to Facebook. We never hold it or take a cut.'],
  ['CalendarX2',      'Cancel any time',       'Month to month. Your customers, your ad account and your leads stay yours.'],
];

function PlanProducts() {
  return (
    <section className="pp" id="products">
      <div className="v2-in">
        <div className="pp-head">
          <h1>Two products.<br/><em>One price.</em></h1>
          <p>ClearDeals closes the job. TreatLeads books the visit. Every plan comes with both, from $97 a month.</p>
          <div className="pp-ctas"><TrialButton cta="pricing_top" label="Try It Free"/><a href="#pricing" className="v2-btn ghost">See the plans</a></div>
        </div>
        <div className="pp-two">
          {PLAN_PRODUCTS.map(d => (
            <article key={d.key} className={`pp-card ${d.key}`}>
              <img className="pp-logo" src={d.logo[0]} width={d.logo[1]} height={d.logo[2]} alt={d.name}/>
              <h2>{d.l1}<br/><em>{d.l2}</em></h2>
              <p className="pp-text">{d.text}</p>
              <LoopClip src={d.src} label={d.label}/>
              <ul>{d.items.map(([t, x]) => <li key={t}><PrIco kind={d.key === 'tl' ? 'tl' : 'yes'}/><span><b>{t}</b>{x}</span></li>)}</ul>
              <a className="pp-link" href={d.link[0]}>{d.link[1]} <span aria-hidden="true">→</span></a>
            </article>
          ))}
          <span className="pp-plus" aria-hidden="true">+</span>
        </div>
      </div>
    </section>
  );
}

function PlanPromises() {
  return (
    <section className="v2-sec white pp-promises">
      <div className="v2-in">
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
  {key: 'proposals', label: 'Proposals',        sub: '2 credits each',          per: 2,   max: 400, step: 5, start: 60, icon: 'FileText'},
  {key: 'agreements', label: 'Agreements',      sub: '1 credit each',           per: 1,   max: 200, step: 5, start: 20, icon: 'FileSignature'},
  {key: 'installs',  label: 'Install documents', sub: '1 credit each',          per: 1,   max: 200, step: 5, start: 10, icon: 'ClipboardCheck'},
  {key: 'images',    label: 'Image ads',        sub: '4 credits each',          per: 4,   max: 80,  step: 1, start: 10, icon: 'Image',             tl: true},
  {key: 'carousels', label: 'Carousels',        sub: '8 credits each',          per: 8,   max: 40,  step: 1, start: 3,  icon: 'GalleryHorizontal', tl: true},
  {key: 'selfies',   label: 'Selfie video ads', sub: 'About 10 credits each',   per: 10,  max: 30,  step: 1, start: 2,  icon: 'Smartphone',        tl: true},
  {key: 'funnels',   label: 'Funnels',          sub: '12 credits each',         per: 12,  max: 20,  step: 1, start: 1,  icon: 'Filter',            tl: true},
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
          sub="Proposals, ads and funnels draw from the same credits. Set a typical month and see which plan fits."/>
        <div className="pr-plan reveal">
          <div className="pr-plan-rows">
            {[
              [false, 'ClearDeals', 'Signing, sending, invoices, texts, emails and calls don’t use credits.'],
              [true, 'TreatLeads', 'Launching doesn’t use credits. Ad spend goes straight to Facebook.'],
            ].map(([tl, name, free]) => (
              <div key={name} className={`pr-plan-group${tl ? ' tl' : ''}`}>
                <h3>{name}</h3>
                {PLAN_USES.filter(u => !!u.tl === tl).map(u => (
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
                <p className="pr-plan-free">{free}</p>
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
            <div className="pr-meter-key"><span><i className="cd"/>ClearDeals</span><span><i className="tl"/>TreatLeads</span></div>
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
  {q: 'What do I get with ClearDeals?', a: 'Everything from the water test to the signature: proposals with the local water report, your catalog and prices, financing, e-signatures, payments, invoices and care plans. Plus texts, calls, a calendar, a deal board and Treat AI follow-up for the ones who don’t sign that day.'},
  {q: 'What do I get with TreatLeads?', a: 'Image ads, carousels, selfie video ads, funnels that book water tests, and launching to Facebook and Instagram from your own ad account. It isn’t extra: it comes with every plan and uses the same credits as your proposals.'},
  {q: 'Do I have to use both?', a: 'No. Plenty of dealers start with proposals and open TreatLeads when they want more water tests. It’s already in your account when you do.'},
  {q: 'How do I get my products and prices in?', a: 'Pick the brands you sell from the built-in catalog, import the lineup and edit the prices to match yours. Anything that isn’t in there you can add in minutes. Most dealers can send a first proposal the day they sign up.'},
  {q: 'Who pays for the ads?', a: 'You do, straight to Facebook, from your own ad account. Your budget never passes through us and we never mark it up. You set the daily budget when you launch and can change it any time.'},
  {q: 'How many ads can I make?', a: 'An image ad uses 4 credits, a carousel 8 and a selfie video ad about 10. Starter’s 250 credits a month covers about 100 proposals, or a mix like 60 proposals and a dozen ads. Pro’s 1,000 covers four times that.'},
  {q: 'What does a funnel cost?', a: 'A new funnel uses 12 credits. That covers researching your area’s water, writing the page and your first 10 changes in the chat. After that, a chat change is 1 credit, a new AI photo 1 or 2, and a full rewrite 3. Your own photos are free.'},
  {q: 'What if I run out of credits?', a: 'Buy a pack of 50 credits for $25, or turn on auto-reload and we’ll add 50 whenever you run low. Pack credits never expire. If you keep running out, Pro is usually cheaper.'},
  {q: `How does the free trial work?`, a: `Pick a plan and add a card at checkout. The first ${TRIAL_DAYS} days are free, with credits to try both: send a few proposals and make your first ads. Cancel before day ${TRIAL_DAYS + 1} and you’re never charged. Annual plans skip the trial and bill up front.`},
  {q: 'Is there a contract?', a: 'No. Monthly plans are month to month and you can cancel any time. Annual plans renew yearly. Your ad account, pages and leads stay yours either way.'},
];

/* Treat Engine menu for /pricing and /resources: the same white bar as /home (v2.css .v2-nav), rebuilt here
 * because these pages are rendered by the ClearDeals bundle. Keep its links equal to Home.html's
 * nav and mobile-nav.js. */
const TE_LINKS = [
  {href: '/home', label: 'Home'}, {href: '/ads', label: 'TreatLeads'}, {href: '/sales', label: 'ClearDeals'},
  {href: '/pricing', label: 'Pricing'},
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
  const path = location.pathname.replace(/\/+$/, '');
  const link = l => <a key={l.href} href={l.href} className={l.href === path ? 'on' : ''} aria-current={l.href === path ? 'page' : undefined}>{l.label}</a>;
  return (
    <header className={`te-nav${scrolled ? ' scrolled' : ''}${open ? ' open' : ''}`}>
      <nav className="te-nav-in" aria-label="Treat Engine">
        <a href="/home" className="te-nav-logo" aria-label="Treat Engine home"><img src="/uploads/Treat Engine Logo .png" alt="Treat Engine"/></a>
        <div className="te-nav-links">{TE_LINKS.map(link)}<LearnMenu/></div>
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
        <LearnMenu list/>
        <TrialButton cta="te_nav_mobile" label="Start free trial" className="v2-btn primary"/>
        <a href={`${APP_ORIGIN}/auth`} className="v2-btn ghost">{CTA.login}</a>
      </div>
    </header>
  );
}

/* Closing card for /pricing and /resources: both products, one button. */
function PricingFinal({cta = 'pricing_final'}) {
  return (
    <section className="v2-final" id="start">
      <div className="v2-final-card">
        <div>
          <div className="pr-final-logos">
            <img src="/uploads/cleardeals-logo-white.png" alt="ClearDeals" width="345" height="143"/>
            <span aria-hidden="true">+</span>
            <img src="/uploads/treatleads-logo-white.png" alt="TreatLeads" width="378" height="143"/>
          </div>
          <h2>Get the leads.<br/><em>Close the deals.</em></h2>
          <p>Facebook and Instagram ads that book water tests, and the proposals that turn them into installs. One plan.</p>
          <ul className="v2-checks">
            <Ck>ClearDeals: proposals, financing, signature and payment</Ck>
            <Ck>ClearDeals: follow-up, calendar and deal board</Ck>
            <Ck>TreatLeads: image, carousel and selfie video ads</Ck>
            <Ck>TreatLeads: pages that book water tests</Ck>
          </ul>
        </div>
        <div className="v2-final-go">
          <div className="v2-final-team">
            <img src="/uploads/team/dealer-team.webp" width="1200" height="730" loading="lazy" decoding="async"
              alt="A water treatment company’s sales manager, owner and sales rep standing in front of water softeners"/>
          </div>
          <TrialButton cta={cta} label="Start free trial"/>
          <span>{TRIAL_LINE} · then from $97/mo · Cancel anytime</span>
        </div>
      </div>
    </section>
  );
}

function PricingPage() {
  return (
    <>
      <PlanProducts/>
      <Pricing/>
      <PlanPromises/>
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
    clip: 'water', href: '/sales/in-home'},
  {icon: 'Send', eyebrow: 'By link', title: 'The same pitch, without the rep.',
    crm: 'A spouse who wasn’t home gets an emailed estimate. No story, no reasons, just a total.',
    cd: 'They get one link to your branded proposal: the presentation, their water, the options, monthly payments, then sign and pay a deposit from the couch.',
    clip: 'send', href: '/sales/remote'},
  {icon: 'MessageSquareReply', eyebrow: 'After the appointment', title: 'Follow-up that still sells.',
    crm: '“Just checking in on that estimate.” A reminder that points back to a price they already said “let me think about it” to.',
    cd: 'Your follow-up text sends them back to the full proposal, so the pitch is still doing the work. You see when they open it and call while they’re looking.',
    clip: 'follow', href: '/sales/inbox'},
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
  const reduced = usePrefersReducedMotion();
  const ref = useClip(reduced);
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
        <h1>Everything your CRM is missing<br/><em>to close more deals.</em></h1>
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
                <a href={m.href} className="why-shot" aria-label={`See ${m.eyebrow.toLowerCase()} in ClearDeals`}><LoopClip name={m.clip}/></a>
                <div className="why-moment-copy">
                  <span className="why-eyebrow"><Ic n={m.icon} size={14}/>{m.eyebrow}</span>
                  <h3>{ai(m.title)}</h3>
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

/* ═══════════════ /resources (both products; /sales/resources redirects here) ═══════════════
 * One page, four tabs (Video Tutorials · Help Articles · Product Updates · MCP & API Docs), driven
 * by the URL hash so the Learn menu can deep-link (#videos, #developers, #help,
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

/* Each video belongs to one product (`product` in the app's trainingVideos.ts; ClearDeals when unset).
 * The product filter appears by itself once both have a video. */
const VIDEO_PRODUCTS = [{id: 'treatleads', label: 'TreatLeads'}, {id: 'cleardeals', label: 'ClearDeals'}];
const productOf = (v) => v.product || 'cleardeals';

function ResVideos({res, retry}) {
  const [pick, setPick] = useState(null);
  const [product, setProduct] = useState('all');
  if (res.status === 'error') return <ResLoadError onRetry={retry} what="videos"/>;
  if (res.status !== 'ready') return <div className="res-vid"><div className="res-player res-skel"/><div className="res-vlist">{[0, 1, 2].map(k => <div key={k} className="res-vrow res-skel" style={{height: 76}}/>)}</div></div>;
  const all = res.data.videos;
  const products = VIDEO_PRODUCTS.filter(p => all.some(v => productOf(v) === p.id));
  const vids = all.filter(v => product === 'all' || productOf(v) === product);
  const i = Math.max(0, vids.findIndex(v => v.loomId === pick));
  const v = vids[i];
  return (
    <>
      {products.length > 1 && (
        <div className="upd-filter res-vfilter" role="group" aria-label="Filter videos">
          {[{id: 'all', label: 'All videos'}, ...products].map(p => (
            <button key={p.id} type="button" className={product === p.id ? 'on' : ''} aria-pressed={product === p.id} onClick={() => setProduct(p.id)}>
              {p.label}<small>{p.id === 'all' ? all.length : all.filter(x => productOf(x) === p.id).length}</small>
            </button>
          ))}
        </div>
      )}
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
              <button type="button" className={`res-vrow${k === i ? ' on' : ''}`} aria-current={k === i ? 'true' : undefined} onClick={() => setPick(x.loomId)}>
                <span className="res-vnum">{k === i ? <Ic n="Play" size={14}/> : k + 1}</span>
                <span><b>{x.title}</b><small>{mmss(x.durationSec)} · {x.description}</small></span>
              </button>
            </li>
          ))}
          <li className="res-vmore">Want to ask questions live? <a href="/webinars">Join The Water Profit Hour</a>, Thursdays at 2 PM Eastern.</li>
        </ol>
      </div>
    </>
  );
}

function ResDevelopers() {
  const cards = [
    {icon: 'BookOpen', title: 'API & webhooks reference', text: 'Create leads, look up deals and get a signed webhook the moment a deal closes. Open to anyone, no login needed, so you can send the link to whoever runs your automations.', href: `${APP_ORIGIN}/developers`, cta: 'Read the docs', ext: true},
    {icon: 'Sparkles', title: 'MCP: ChatGPT, Claude + Grok', text: 'Connect the AI assistant your team already uses to ClearDeals over MCP. Ask about your pipeline in plain English, or have it set up products, prices and packages.', href: '/sales/ai', cta: 'See how it works'},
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
      <h2>{ai(article.title)}</h2>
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
  {id: 'treatleads', label: 'TreatLeads'},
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
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { setNear(true); io.disconnect(); } }, {rootMargin: '600px 0px'});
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
          <h3 id={`upd-t-${e.id}`}><a href={`#updates/${e.id}`}>{ai(e.title)}</a></h3>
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
        <p className="upd-sub">New in TreatLeads and ClearDeals, newest first. Every update is live for every dealer unless it says Beta.</p>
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
        <span className="cd-eyebrow"><Ic n="GraduationCap" size={15}/>Learn</span>
        <h1>Get more out of<br/><em>TreatLeads and ClearDeals.</em></h1>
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
      <PricingFinal cta="resources_final"/>
    </>
  );
}

const PAGE_TITLES = {
  'in-home': 'In-home proposals', remote: 'Remote proposals', inbox: 'Unified Inbox + Treat AI', reporting: 'Reporting',
  integrations: 'Integrations', ai: 'ChatGPT, Claude + Grok', pricing: 'Pricing: ClearDeals + TreatLeads', resources: 'Tutorials, help and product updates', why: 'Why ClearDeals',
};
// /pricing and /resources are Treat Engine pages (both products); the rest live under /sales.
const TE_PAGE = (location.pathname.match(/^\/(pricing|resources)\/?$/) || [])[1] || null;
const PAGE = TE_PAGE
  || (location.pathname.match(/^\/sales\/([a-z-]+)\/?$/) || [])[1] || null;
if (PAGE && PAGE_TITLES[PAGE]) document.title = `${PAGE_TITLES[PAGE]} — ${TE_PAGE ? 'Treat Engine' : 'ClearDeals'}`;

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

const SP_JOINED = ['Recently joined Treat Engine', 'Just signed up for Treat Engine', 'Just got started with Treat Engine'];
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
    <aside className={'sp-toast' + (open ? ' is-open' : '')} aria-label="Dealers using Treat Engine" aria-hidden={!open}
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
        <SalesStory/>
        <OwnerClips/>
        <V2Audiences/>
        <V2Compare/>
        <SetupSection/>
        <V2Integrations/>
        <V2Results/>
        <PricingTeaser/>
        <V2FAQ/>
        <V2Final/>
      </>
    );
  return (
    <>
      {TE_PAGE ? <TENav/> : <CDNav/>}
      {body}
      <Footer te={!!TE_PAGE}/>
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
