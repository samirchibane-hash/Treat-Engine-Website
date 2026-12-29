/* TreatLeads site: /ads-v4 (preview) → /ads once it replaces the old Water Leads page.
 *
 * Same build as /sales: edit this file, run `npm run build:leads`, commit both files.
 * It reuses the ClearDeals site's classes (cleardeals-site.css plus the v2 styles in the
 * HTML shell) and recolours them in treatleads-site.css (body.tl).
 *
 * Pages: overview, then Product ▾ = Create (Images, Carousels, Selfie Ads), Launch and Optimize,
 * plus Why TreatLeads. Pricing is one Treat Engine page (/pricing): TreatLeads comes
 * with every ClearDeals plan (Samir, 2026-12-23), and /ads/pricing redirects there.
 *
 * Congruence rules (same as /sales): every claim maps to something that ships in the app today
 * (Campaigns → Create & launch, Funnels, Treat AI). Anything not shipped yet wears a "Coming soon"
 * badge. As of 2026-12-22 that covers results-based suggestions (Optimize). Launch dropped its badge
 * on Samir's call (2026-12-22); the site treats TreatLeads and Launch as open to every plan (Samir,
 * 2026-12-23). Open business decisions render as <Tbd> chips so they can't slip out unnoticed.
 */
const {useState, useEffect, useRef} = React;

// ── Routing: works under /ads-v4 now and under /ads after the swap ──────────
const BASE = /^\/ads-v4(\/|$)/.test(location.pathname) ? '/ads-v4' : '/ads';
const PAGE = location.pathname.slice(BASE.length).replace(/^\/+|\/+$/g, '') || null;
const href = (slug) => (slug ? `${BASE}/${slug}` : BASE);

// ── CTAs ─────────────────────────────────────────────────────────────────────
// Every button carries a `cta` name: sent to Clarity as `tl_cta_<name>` and as ?cta= on the
// signup link. The Meta pixel gets the same AddToCart + InitiateCheckout as the /sales buttons.
// "Try TreatLeads Free" is the main button everywhere (Samir, 2026-12-24). One button per page, the one
// after its how-it-works section, says what that page is about instead.
const PAGE_CTA = {
  how_story: 'Make My First Ad Free',
  story_images: 'Make My Image Ads Free',
  story_carousels: 'Build My Carousel Free',
  story_selfie_ads: 'Get My Selfie Script Free',
  story_funnels: 'Build My Funnel Free',
  story_launch: 'Launch My First Ad',
  why_story: 'Put Treat AI to Work',
};
const CTA = {start: 'Try TreatLeads Free', login: 'Log in', how: 'See how it works'};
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

// Every button goes straight to Stripe Checkout for ClearDeals Starter: 7 days free with a card on
// file, TreatLeads included (Samir, 2026-12-23). /api/checkout?… creates the session and redirects;
// Stripe's back link returns to this page. ?cta= and product=treatleads ride along as session metadata.
function startHref(cta) {
  const q = new URLSearchParams(location.search);
  const out = new URLSearchParams();
  ATTRIBUTION_KEYS.forEach(k => { if (q.get(k)) out.set(k, q.get(k)); });
  out.set('plan', 'starter');
  out.set('cta', 'tl_' + cta);
  out.set('product', 'treatleads');
  out.set('from', location.pathname.replace(/\/+$/, '') || '/ads');
  return `/api/checkout?${out.toString()}`;
}
function onStart(cta) {
  try { if (window.clarity) window.clarity('event', 'tl_cta_' + cta); } catch (e) {}
  try {
    if (window.fbq) {
      fbq('track', 'AddToCart', {content_name: 'TreatLeads trial', content_ids: ['cleardeals-trial'], content_type: 'product', value: 97, currency: 'USD'});
      fbq('track', 'InitiateCheckout', {content_name: 'ClearDeals starter'});
    }
  } catch (e) {}
}
function StartButton({cta, label = PAGE_CTA[cta] || CTA.start, className = 'v2-btn primary'}) {
  return <a href={startHref(cta)} className={className} data-cta={cta} onClick={() => onStart(cta)}>{label} →</a>;
}

// The static sticky bar in TreatLeads.html: straight to checkout, with attribution.
(() => {
  const a = document.querySelector('.mobile-sticky-cta .scta-primary');
  if (!a) return;
  a.href = startHref('sticky');
  a.addEventListener('click', () => onStart('sticky'));
})();

// Phones: the sticky bar waits until the hero has scrolled away (same as /sales).
(() => {
  const root = document.getElementById('root');
  let queued = false;
  const update = () => {
    queued = false;
    const hero = document.querySelector('.cd-hero');
    const on = hero ? hero.getBoundingClientRect().bottom <= 0 : !!(root && root.firstElementChild);
    document.body.classList.toggle('sticky-cta-on', on);
  };
  const schedule = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
  ['scroll', 'resize'].forEach(e => window.addEventListener(e, schedule, {passive: true}));
  if (root && window.MutationObserver) new MutationObserver(schedule).observe(root, {childList: true, subtree: true});
  schedule();
})();

function useReveal() {
  useEffect(() => {
    const obs = new IntersectionObserver(entries => {
      entries.forEach(e => { if (e.isIntersecting) e.target.classList.add('visible'); });
    }, {threshold: 0.08});
    document.querySelectorAll('.reveal').forEach(el => obs.observe(el));
    return () => obs.disconnect();
  }, []);
}

function usePrefersReducedMotion() {
  const q = '(prefers-reduced-motion: reduce)';
  const [r, setR] = useState(() => window.matchMedia && matchMedia(q).matches);
  useEffect(() => {
    if (!window.matchMedia) return;
    const m = matchMedia(q), h = () => setR(m.matches);
    m.addEventListener ? m.addEventListener('change', h) : m.addListener(h);
    return () => (m.removeEventListener ? m.removeEventListener('change', h) : m.removeListener(h));
  }, []);
  return r;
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

/** An open business decision (price, trial terms). Shows as a dashed chip until it's decided. */
const Tbd = ({children}) => <span className="tl-tbd" title="Open decision: not final copy">{children}</span>;
const Soon = ({children = 'Coming soon'}) => <i className="cd-soon">{children}</i>;

const Ck = ({children}) => <li className="v2-check"><i>✓</i><span>{children}</span></li>;

/** "Treat AI" wears its app gradient in headlines (h1, h2, step titles). Body text and buttons stay plain. */
const ai = (t) => (typeof t === 'string' && t.includes('Treat AI')
  ? t.split('Treat AI').flatMap((x, i) => (i ? [<span className="tl-ai" key={i}>Treat AI</span>, x] : [x]))
  : t);

function V2Head({eyebrow, l1, l2, sub, center}) {
  return (
    <div className={`v2-head${center ? ' center' : ''}`}>
      <div className="eyebrow">{eyebrow}</div>
      <h2>{ai(l1)}{l2 && <><br/><em>{ai(l2)}</em></>}</h2>
      {sub && <p>{sub}</p>}
    </div>
  );
}

/* ═══════════════ Media: real-app clips (made later with /cd-website-animations) ═══════════════
 * `clip` = 'treatleads/<name>' → /uploads/treatleads/<name>.{mp4,webm} + -poster.jpg.
 * Until a clip is recorded, the frame shows its storyboard (the beats it will play), so every
 * page reads end to end and the shot list lives next to the copy it has to prove. */
function Media({m}) {
  const reduced = usePrefersReducedMotion();
  const ref = useClip(reduced);
  const frameCls = `cd-clip tl-frame${m.phone ? ' tl-phone' : ''}`;
  if (m.clip) return (
    <div className={frameCls}>
      {!m.phone && <div className="cd-clip-bar" aria-hidden="true"><i/><i/><i/><span>cleardeals.treatengine.com</span></div>}
      <video ref={ref} className="v2-clip" poster={`/uploads/${m.clip}-poster.jpg`} autoPlay={!reduced} muted loop playsInline
        preload={reduced ? 'none' : 'auto'} aria-label={m.label}>
        <source src={`/uploads/${m.clip}.mp4`} type="video/mp4"/>
      </video>
    </div>
  );
  return (
    <div className={frameCls}>
      {!m.phone && <div className="cd-clip-bar" aria-hidden="true"><i/><i/><i/><span>cleardeals.treatengine.com</span></div>}
      <div className="tl-board" role="img" aria-label={m.label}>
        <span className="tl-board-tag"><Ic n="Clapperboard" size={14}/>Real-app clip · recording next</span>
        <b>{m.title}</b>
        <ol>{m.beats.map(b => <li key={b}>{b}</li>)}</ol>
        {m.who && <span className="tl-board-who"><i/>{m.who}</span>}
      </div>
    </div>
  );
}

/* ═══════════════ Product menu ═══════════════ */
const CREATE_MENU = [
  {slug: 'images',     icon: 'Image',             title: 'Image ads',  sub: 'Treat AI designs them from your systems'},
  {slug: 'carousels',  icon: 'GalleryHorizontal', title: 'Carousels',  sub: 'Swipeable stories built on your local water'},
  {slug: 'selfie-ads', icon: 'Smartphone',        title: 'Selfie ads', sub: 'Film on your phone. Treat AI edits it.'},
  {slug: 'funnels',    icon: 'LayoutTemplate',    title: 'Funnels',    sub: 'Proven pages that book water tests'},
];
const GROW_MENU = [
  {slug: 'launch',   icon: 'Rocket',     title: 'Launch',   sub: 'Your ad account, your page, your calendar'},
  {slug: 'optimize', icon: 'TrendingUp', title: 'Optimize', sub: 'Keep what books tests. Fix what doesn’t.', soon: true},
];
const ALL_MENU = [...CREATE_MENU, ...GROW_MENU];
const PRICING_HREF = '/pricing';
const PRICE_LINE = 'First 7 days free · Included in every ClearDeals plan, from $97/mo';
// Pricing sits in the Treat Engine strip above this bar, not here (one page for both products).
const NAV_LINKS = [{href: href('why'), slug: 'why', label: 'Why TreatLeads'}];

function Wordmark({light}) {
  return (
    // The same logo the app's TreatLeads panel uses (treatprezi public/brand/treatleads-logo.png); on dark: white words, blue gear.
    <img className="tl-word" src={`/uploads/treatleads-logo${light ? '-white' : ''}.png`} alt="TreatLeads by Treat Engine" width="378" height={light ? 143 : 137} draggable="false"/>
  );
}

const MegaItem = ({m, on, onClick}) => (
  <a href={href(m.slug)} className={`cd-mega-item${on ? ' on' : ''}`} onClick={onClick}>
    <span className="cd-mega-ic"><Ic n={m.icon} size={18}/></span>
    <span><b>{m.title}{m.soon && <Soon/>}</b><small>{m.sub}</small></span>
  </a>
);

/* The shared Learn menu (learn-menu.js) fills this in; React only places it. `list` = flat, for phone panels. */
const LearnMenu = ({list}) => list
  ? <div data-te-learn="list" ref={el => el && window.TELearn && window.TELearn.mount(el)}/>
  : <span data-te-learn="" ref={el => el && window.TELearn && window.TELearn.mount(el)}/>;

function TLNav() {
  const {useRef} = React;
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [mobile, setMobile] = useState(false);
  const closeTimer = useRef(null);
  const hoverAt = useRef(0);
  const trigger = useRef(null);
  const menu = useRef(null);

  useEffect(() => {
    const h = () => setScrolled(window.scrollY > 30);
    h();
    window.addEventListener('scroll', h, {passive: true});
    return () => window.removeEventListener('scroll', h);
  }, []);
  useEffect(() => {
    if (!open && !mobile) return;
    const esc = e => { if (e.key === 'Escape') { setOpen(false); setMobile(false); if (open && trigger.current) trigger.current.focus(); } };
    const away = e => { if (open && menu.current && !menu.current.contains(e.target) && trigger.current && !trigger.current.contains(e.target)) setOpen(false); };
    document.addEventListener('keydown', esc);
    document.addEventListener('pointerdown', away);
    return () => { document.removeEventListener('keydown', esc); document.removeEventListener('pointerdown', away); };
  }, [open, mobile]);
  useEffect(() => {
    document.body.style.overflow = mobile ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [mobile]);

  const hoverOpen = () => { clearTimeout(closeTimer.current); if (!open) hoverAt.current = Date.now(); setOpen(true); };
  const hoverClose = () => { clearTimeout(closeTimer.current); closeTimer.current = setTimeout(() => setOpen(false), 160); };
  const toggle = () => setOpen(o => (o && Date.now() - hoverAt.current < 500) ? true : !o);
  const productActive = ALL_MENU.some(m => m.slug === PAGE);

  return (
    <header className={`cd-header${scrolled && !mobile && !open ? ' scrolled' : ''}`}>
      <nav className="cd-global" aria-label="Treat Engine">
        <div className="cd-global-in">
          <a href="/home" className="cd-global-logo" aria-label="Treat Engine home"><img src="/treat-engine-logo-white.png" alt="Treat Engine"/></a>
          <div className="cd-global-links">
            <a href="/home">Home</a>
            <a href={href()} className="on" aria-current="page">TreatLeads</a>
            <a href="/sales">ClearDeals</a>
            <a href={PRICING_HREF}>Pricing</a>
            <LearnMenu/>
          </div>
          <span className="cd-global-end" aria-hidden="true"/>
        </div>
      </nav>

      <nav className="cd-bar" aria-label="TreatLeads">
        <div className="cd-bar-in">
          <a href={href()} className="cd-bar-brand" aria-label="TreatLeads overview"><Wordmark/></a>
          <ul className="cd-links">
            <li className="cd-has-menu" onMouseEnter={hoverOpen} onMouseLeave={hoverClose}>
              <button type="button" ref={trigger} className={`cd-link${open || productActive ? ' on' : ''}`}
                aria-expanded={open} aria-controls="tl-product-menu" onClick={toggle}>
                Product <Ic n="ChevronDown" size={15} style={{transition: 'transform .2s', transform: open ? 'rotate(180deg)' : 'none'}}/>
              </button>
              <div id="tl-product-menu" ref={menu} className={`cd-mega${open ? ' open' : ''}`} hidden={!open}>
                <div className="cd-mega-eyebrow">Create · Treat AI makes the ads and pages</div>
                <div className="cd-mega-grid">
                  {CREATE_MENU.map(m => <MegaItem key={m.slug} m={m} on={m.slug === PAGE}/>)}
                </div>
                <div className="cd-mega-eyebrow cd-mega-sub">Launch &amp; optimize</div>
                <div className="cd-mega-grid">
                  {GROW_MENU.map(m => <MegaItem key={m.slug} m={m} on={m.slug === PAGE}/>)}
                </div>
                <a href={href() + '#how'} className="cd-mega-feature tl-mega-feature">
                  <span className="tl-mega-feature-ic"><Ic n="Sparkles" size={22}/></span>
                  <span>
                    <b>From "make me an ad" to booked water tests</b>
                    <small>Create, launch and optimize, all inside ClearDeals, where you close the leads.</small>
                    <em>See how it works →</em>
                  </span>
                </a>
              </div>
            </li>
            {NAV_LINKS.map(l => <li key={l.label}><a className={`cd-link${l.slug && l.slug === PAGE ? ' on' : ''}`} href={l.href}>{l.label}</a></li>)}
          </ul>
          <div className="cd-bar-actions">
            <a href={`${APP_ORIGIN}/auth`} className="cd-login">{CTA.login}</a>
            <StartButton cta="nav" className="cd-cta" label={<>Try <span className="tl-cta-full">TreatLeads </span>Free</>}/>
            <button type="button" className="cd-burger" aria-label={mobile ? 'Close menu' : 'Open menu'} aria-expanded={mobile} aria-controls="tl-mobile" onClick={() => setMobile(m => !m)}>
              <Ic n={mobile ? 'X' : 'Menu'} size={20}/>
            </button>
          </div>
        </div>
      </nav>

      <div id="tl-mobile" className={`cd-mobile${mobile ? ' open' : ''}`} hidden={!mobile}>
        <div className="cd-mobile-label">Create</div>
        <div className="cd-mobile-sub">{CREATE_MENU.map(m => <MegaItem key={m.slug} m={m} on={m.slug === PAGE} onClick={() => setMobile(false)}/>)}</div>
        <div className="cd-mobile-label">Launch &amp; optimize</div>
        <div className="cd-mobile-sub">{GROW_MENU.map(m => <MegaItem key={m.slug} m={m} on={m.slug === PAGE} onClick={() => setMobile(false)}/>)}</div>
        <a href={href()} className="cd-mobile-row" onClick={() => setMobile(false)}>Overview</a>
        {NAV_LINKS.map(l => <a key={l.label} href={l.href} className="cd-mobile-row" onClick={() => setMobile(false)}>{l.label}</a>)}
        <LearnMenu list/>
        <div className="cd-mobile-foot">
          <StartButton cta="nav_mobile"/>
          <a href={`${APP_ORIGIN}/auth`} className="v2-btn ghost">{CTA.login}</a>
        </div>
      </div>
    </header>
  );
}

/* ═══════════════ Shared page pieces ═══════════════ */
function PageHero({icon, eyebrow, h1, em, sub, media, badge, stacked, cta}) {
  return (
    <header className={`cd-hero${media ? '' : ' no-media'}${stacked ? ' stacked' : ''}`}>
      <div className="cd-hero-copy">
        <span className="cd-eyebrow"><Ic n={icon} size={15}/>{eyebrow}{badge && <Soon>{badge}</Soon>}</span>
        <h1>{ai(h1)}<br/><em>{ai(em)}</em></h1>
        <p>{sub}</p>
        <div className="v2-hero-ctas cd-hero-ctas">
          <StartButton cta={cta || 'page_' + (PAGE || 'home').replace(/[^a-z]+/g, '_')}/>
          {!PAGE && <a href="#how" className="v2-btn ghost">{CTA.how}</a>}
        </div>
        <div className="cd-hero-meta">{PRICE_LINE} · <a href={PRICING_HREF}>See pricing</a></div>
      </div>
      {media && <div className="cd-hero-media">{media}</div>}
    </header>
  );
}

function Points({points}) {
  return (
    <section className="v2-sec white cd-points-sec">
      <div className="v2-in cd-points">
        {points.map(([icon, title, text, soon]) => (
          <div className="cd-point reveal" key={title}>
            <span className="cd-point-ic"><Ic n={icon} size={20}/></span>
            <h3>{title}{soon && <Soon/>}</h3>
            <p>{text}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Numbered walk-through: what the dealer does, what Treat AI does back. */
function Steps({head, steps}) {
  return (
    <section className="v2-sec cream">
      <div className="v2-in">
        <V2Head center eyebrow={head[0]} l1={head[1]} l2={head[2]}/>
        <ol className="tl-steps">
          {steps.map(([title, text, soon], i) => (
            <li className="tl-step reveal" key={title}>
              <span className="tl-step-n">{i + 1}</span>
              <h3>{title}{soon && <Soon/>}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function MorePages({current}) {
  return (
    <section className="v2-sec cream cd-more">
      <div className="v2-in">
        <div className="cd-more-head">Everything else in TreatLeads</div>
        <div className="cd-more-grid">
          {ALL_MENU.filter(m => m.slug !== current).map(m => (
            <a key={m.slug} href={href(m.slug)} className="cd-mega-item cd-more-item">
              <span className="cd-mega-ic"><Ic n={m.icon} size={18}/></span>
              <span><b>{m.title}{m.soon && <Soon/>}</b><small>{m.sub}</small></span>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}

const FAQS = [
  {q: 'Can’t I just use ChatGPT?', a: 'You can, and it’ll make you an ad. Then you still need the right angle, your local water facts, a page to send people to, a way to book them and someone to set it up in Facebook. Treat AI does all of that, starting from ads that have worked for water dealers.'},
  {q: 'Do I need to know how to run Facebook ads?', a: 'No. Tell Treat AI what you want to promote, in plain English, and it builds the ads, the copy and the page they go to. You can change anything by typing it.'},
  {q: 'Whose ad account do the ads run in?', a: 'Yours. You connect your own Facebook ad account and Page, so the ads, the results and the history stay with your business.'},
  {q: 'Where do the ads come from?', a: 'Every ad starts from what has worked for water treatment dealers, then Treat AI builds it around your systems, your offers and your town’s water. It only uses what’s in your catalog and discounts, so it never makes promises you can’t keep.'},
  {q: 'What happens when someone clicks?', a: 'They land on your own page, built for your town, and can book a free water test right on your calendar. The lead shows up in ClearDeals, where you build the proposal and close it.'},
  {q: 'What does it cost?', a: <span>TreatLeads comes with every ClearDeals plan, from $97 a month. Ads use the same credits as proposals: 4 for an image ad, 8 for a carousel, about 10 for a selfie video. Your ad spend goes straight to Facebook. <a href={PRICING_HREF}>See pricing →</a></span>},
  {q: 'Do I need ClearDeals?', a: 'TreatLeads comes with ClearDeals, so every lead is one click from a proposal, a signature and a payment.'},
  {q: 'Is there a contract?', a: 'No. Monthly plans are month to month and you can cancel any time. Your ad account, pages and leads stay yours.'},
];

function FAQ({items = FAQS}) {
  const [open, setOpen] = useState(0);
  return (
    <section className="v2-sec cream" id="faq">
      <div className="v2-in v2-faq">
        <div className="v2-faq-left">
          <V2Head eyebrow="Common questions" l1="Questions about" l2="TreatLeads."/>
          <p>Want to see it build ads for your company first?</p>
          <a href="/sales/demo" target="_blank" rel="noopener" className="v2-btn ghost" style={{padding: '11px 18px', fontSize: 14}}>Book a 30-min demo →</a>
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

function Final() {
  return (
    <section className="v2-final" id="start">
      <div className="v2-final-card">
        <div>
          <div className="tl-final-word"><Wordmark light/></div>
          <h2>Make your first ad today.<br/><em>See who books.</em></h2>
          <p>Pick a system and an offer. Treat AI has three ads ready for you in minutes.</p>
          <ul className="v2-checks">
            <Ck>Image ads, carousels and selfie video ads</Ck>
            <Ck>Built from your systems, offers and local water</Ck>
            <Ck>Your own landing page and booking calendar</Ck>
            <Ck>Leads land in ClearDeals, ready for a proposal</Ck>
          </ul>
        </div>
        <div className="v2-final-go">
          <div className="v2-final-team">
            <img src="/uploads/team/dealer-team.webp" width="1200" height="730" loading="lazy" decoding="async"
              alt="A water treatment company’s sales manager, owner and sales rep standing in front of water softeners"/>
          </div>
          <StartButton cta="final"/>
          <span>{PRICE_LINE}</span>
        </div>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="footer">
      <div className="footer-inner">
        <div className="footer-top">
          <div className="footer-brand">
            <Wordmark light/>
            <p>AI Facebook and Instagram ads for residential water treatment dealers, built into ClearDeals.</p>
            <div className="footer-social">
              <a href="https://www.instagram.com/treatengine/" target="_blank" rel="noopener" aria-label="Treat Engine on Instagram"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7.5 2.75h9a4.75 4.75 0 0 1 4.75 4.75v9a4.75 4.75 0 0 1-4.75 4.75h-9a4.75 4.75 0 0 1-4.75-4.75v-9A4.75 4.75 0 0 1 7.5 2.75Z" fill="none" stroke="currentColor" strokeWidth="1.8"/><circle cx="12" cy="12" r="4.1" fill="none" stroke="currentColor" strokeWidth="1.8"/><circle cx="17.1" cy="6.9" r="1.2"/></svg></a>
              <a href="https://www.facebook.com/treatengine/" target="_blank" rel="noopener" aria-label="Treat Engine on Facebook"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.6 21.5v-8.1h2.75l.45-3.35h-3.2V7.9c0-.97.3-1.63 1.68-1.63h1.7V3.28A22 22 0 0 0 14.5 3.15c-2.5 0-4.2 1.52-4.2 4.3v2.6H7.5v3.35h2.8v8.1h3.3Z"/></svg></a>
              <a href="https://www.linkedin.com/company/treat-engine/" target="_blank" rel="noopener" aria-label="Treat Engine on LinkedIn"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3.6 9.2h3.6v11.6H3.6V9.2ZM5.4 3.4a2.1 2.1 0 1 1 0 4.2 2.1 2.1 0 0 1 0-4.2ZM9.5 9.2h3.45v1.6h.05c.48-.9 1.65-1.87 3.4-1.87 3.65 0 4.3 2.4 4.3 5.5v6.37h-3.6v-5.65c0-1.35-.02-3.08-1.87-3.08-1.88 0-2.17 1.47-2.17 2.98v5.75H9.5V9.2Z"/></svg></a>
              <a href="https://www.youtube.com/@treat-engine" target="_blank" rel="noopener" aria-label="Treat Engine on YouTube"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21.6 7.2a2.5 2.5 0 0 0-1.77-1.77C18.25 5 12 5 12 5s-6.25 0-7.83.43A2.5 2.5 0 0 0 2.4 7.2 26 26 0 0 0 2 12c0 1.62.13 3.24.4 4.8a2.5 2.5 0 0 0 1.77 1.77C5.75 19 12 19 12 19s6.25 0 7.83-.43a2.5 2.5 0 0 0 1.77-1.77c.27-1.56.4-3.18.4-4.8s-.13-3.24-.4-4.8ZM10 15V9l5.2 3L10 15Z"/></svg></a>
            </div>
          </div>
          <div className="footer-col">
            <h4>Product</h4>
            {ALL_MENU.map(m => <a key={m.slug} href={href(m.slug)}>{m.title}</a>)}
          </div>
          <div className="footer-col">
            <h4>TreatLeads</h4>
            <a href={href('why')}>Why TreatLeads</a>
            <a href={PRICING_HREF}>Pricing</a>
            <a href={startHref('footer')} onClick={() => onStart('footer')}>{CTA.start}</a>
          </div>
          <div className="footer-col">
            <h4>Treat Engine</h4>
            <a href="/sales">ClearDeals</a>
            <a href="/webinars">Webinars</a>
            <a href="/resources">Tutorials &amp; help</a>
            <a href="/resources#developers">MCP &amp; API Docs</a>
            <a href="/blog">Blog</a>
            <a href="mailto:Info@TreatLeads.com">Info@TreatLeads.com</a>
            <a href="tel:+16173156471">+1 (617) 315-6471</a>
          </div>
        </div>
        <div className="footer-bottom">
          <span className="footer-copy">© 2026 Treat Engine. All rights reserved.</span>
          <span className="footer-copy"><a href="/privacypolicy">Privacy</a> · <a href="/termsofservice">Terms</a></span>
        </div>
        <p className="footer-disclaimer">
          Results vary with your market, offer, budget and follow-up. Past results from Treat Engine campaigns do not guarantee future performance. Facebook and Instagram are trademarks of Meta Platforms, Inc.
        </p>
      </div>
    </footer>
  );
}

/* ═══════════════ Overview (/ads-v4) ═══════════════ */
/* One real-app clip per thing Treat AI makes. Tabs sit in the window's top bar. They move on by themselves when a clip
 * ends, until the visitor picks one; then that clip loops. */
const HERO_TABS = [
  {id: 'images', icon: 'Image', name: 'Images', clip: 'tl-hero', label: 'Three finished Facebook ads from Treat AI. The dealer picks one, chooses who sees it, the daily budget and the landing page, and gets to the Launch button'},
  {id: 'carousels', icon: 'GalleryHorizontal', name: 'Carousels', clip: 'tl-carousel', label: 'A finished five-card water treatment carousel from Treat AI, swiped card by card'},
  {id: 'videos', icon: 'Smartphone', name: 'Videos', clip: 'tl-selfie', label: 'Finished selfie video ads with captions, edited by Treat AI from a dealer’s phone recording'},
  {id: 'funnels', icon: 'LayoutTemplate', name: 'Funnels', clip: 'tl-funnels', label: 'A page Treat AI wrote from the town’s water reports, a homeowner filling in their ZIP code, name and number, then the page where they pick a time'},
];

function HeroTabs() {
  const reduced = usePrefersReducedMotion();
  const [k, setK] = useState(0);
  const [auto, setAuto] = useState(true);
  const tabs = React.useRef([]);
  const fill = React.useRef(null);
  const t = HERO_TABS[k];
  const running = auto && !reduced;
  const pick = (n, focus) => { setAuto(false); setK(n); if (focus) tabs.current[n].focus(); };
  const onKey = (e) => {
    const last = HERO_TABS.length - 1;
    const n = e.key === 'ArrowRight' ? (k + 1) % (last + 1) : e.key === 'ArrowLeft' ? (k + last) % (last + 1) : e.key === 'Home' ? 0 : e.key === 'End' ? last : null;
    if (n === null) return;
    e.preventDefault(); pick(n, true);
  };
  return (
    <div className="cd-clip tl-frame">
      <div className="tl-hero-bar">
        <span className="tl-hero-dots" aria-hidden="true"><i/><i/><i/></span>
        <div className="tl-hero-tabs" role="tablist" aria-label="What Treat AI makes" onKeyDown={onKey}>
          {HERO_TABS.map((x, n) => (
            <button key={x.id} type="button" role="tab" id={`hero-tab-${x.id}`} aria-selected={n === k} aria-controls="hero-panel" tabIndex={n === k ? 0 : -1}
              ref={el => { tabs.current[n] = el; }} className={n === k ? 'on' : ''} onClick={() => pick(n)}>
              <Ic n={x.icon} size={16}/>{x.name}
              {n === k && running && <span className="tl-hero-fill" aria-hidden="true"><i ref={fill}/></span>}
            </button>
          ))}
        </div>
      </div>
      <div id="hero-panel" role="tabpanel" aria-labelledby={`hero-tab-${t.id}`} className="tl-hero-panel">
        <HeroClip key={t.clip} t={t} reduced={reduced} loop={!running} fill={fill} onEnd={() => setK(n => (n + 1) % HERO_TABS.length)}/>
      </div>
    </div>
  );
}

function HeroClip({t, reduced, loop, fill, onEnd}) {
  const ref = useClip(reduced);
  return (
    <video ref={ref} className="v2-clip" poster={`/uploads/treatleads/${t.clip}-poster.jpg`} width="1920" height="1200" autoPlay={!reduced} muted loop={loop} playsInline
      preload={reduced ? 'none' : 'auto'} aria-label={t.label} onEnded={onEnd}
      onTimeUpdate={e => { const v = e.currentTarget; if (fill.current && v.duration) fill.current.style.transform = `scaleX(${v.currentTime / v.duration})`; }}>
      <source src={`/uploads/treatleads/${t.clip}.mp4`} type="video/mp4"/>
    </video>
  );
}

function Proof() {
  const logos = [
    ['Kinetico of SW Idaho', '/uploads/kinetico-sw-idaho.png'], ['Culligan', '/uploads/culligan.webp'],
    ['Kevin’s Soft Water', '/uploads/kevins-soft-water.webp'], ['Watersurgeon', '/uploads/watersurgeon.webp'],
    ['Tarheel Pure Water', '/uploads/tarheel.webp', 1], ['Select Source Water', '/uploads/select-source.webp', 1],
    ['Miami Alkaline Water', '/uploads/miami-alkaline.webp'], ['One Green Filter', '/uploads/one-green-filter.webp'],
  ];
  return (
    <section className="v2-proof">
      <div className="v2-proof-label">Built on ads that already book water tests</div>
      <div className="v2-logos">
        {logos.map(([n, src, tall]) => <img loading="lazy" key={n} src={src} alt={n} title={n} className={tall ? 'tall' : ''}/>)}
      </div>
      <div className="v2-stats">
        <div className="v2-stat"><b>10,000+</b><span>water leads generated</span></div>
        <div className="v2-stat"><b>2,700+</b><span>water tests booked</span></div>
        <div className="v2-stat"><b>32%</b><span>average closing ratio</span></div>
      </div>
    </section>
  );
}

/* The payoff, right under the numbers: one homeowner from the ad to the signature. Sample customer, same one as the
 * "booked" clip below, so the two tell one story. */
const RESULTS = [
  {n: 'The ad', t: 'She sees your ad', s: 'Treat AI made it from your system, your offer and your town’s water.',
   card: <img className="tl-res-ad" loading="lazy" src="/uploads/treatleads/sample-ad.jpg" width="640" height="800" alt="A Facebook ad for a whole-home softener with the headline Dry Skin? It Might Be Your Water"/>},
  {n: 'The lead', t: 'She fills out your page', s: 'Name, number and zip land in ClearDeals with the ad she came from.',
   card: <div className="tl-res-card"><span className="tl-res-tag">New lead</span><b>Sarah Mitchell</b><small>Rochester, NY 14612</small><hr/><small>From your ad</small><strong>Softer skin &amp; hair</strong></div>},
  {n: 'The water test', t: 'She picks a time', s: 'It goes on your Water Tests calendar. You just show up.',
   card: <div className="tl-res-card"><span className="tl-res-tag blue">Booked</span><b>Water test</b><small>Wednesday, 9:00 AM</small><hr/><small>At home with</small><strong>Sarah Mitchell</strong></div>},
  {n: 'The install', t: 'She signs', s: 'Proposal, financing and signature happen in ClearDeals, at the kitchen table.',
   card: <div className="tl-res-card won"><span className="tl-res-tag green">Signed</span><b>Whole-home softener</b><small>50% off installation</small><hr/><svg className="tl-res-sign" viewBox="0 0 220 56" fill="none" role="img" aria-label="Customer signature"><path d="M30 14c-6-8-20-6-19 3 1 8 17 8 16 18-1 9-18 10-21 1M50 30c-7-5-14 2-12 8 3 5 11-1 12-8-1 6 0 11 4 9 4-3 5-9 8-9 3 1-1 9 3 9 5-1 7-9 11-9 4 0 1 8 5 9 3 0 6-4 9-7M94 44c4-14 9-28 13-31 1 9 2 18 4 22 5-9 10-19 15-22-1 11-2 22 1 28 4 3 9-10 13-10s0 10 5 9c6-2 8-8 14-10 13-4 28-2 48-5" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"/></svg></div>},
];

function Results({l1 = 'From a Facebook ad', l2 = 'to a signed install.', cta = 'results'}) {
  return (
    <section className="v2-sec cream tl-results" id="results">
      <div className="v2-in">
        <V2Head center eyebrow="What you get" l1={l1} l2={l2}
          sub="The ad, the page, the booking and the close all happen in one place. So you always know which ad sold the system."/>
        <ol className="tl-res">
          {RESULTS.map(r => (
            <li className="reveal" key={r.n}>
              <div className="tl-res-stage">{r.card}</div>
              <div className="tl-res-copy"><span>{r.n}</span><h3>{r.t}</h3><p>{r.s}</p></div>
            </li>
          ))}
        </ol>
        <div className="v2-center-cta"><StartButton cta={cta}/></div>
      </div>
    </section>
  );
}

/* Only on /why: the overview sells the product, not the comparison (Samir, 2026-12-23). */
const AGENCY_ROWS = [
  ['A monthly retainer on top of your ad spend', 'No retainer. Your money goes to ads.'],
  ['Someone else makes your ads (often with AI anyway)', 'Treat AI makes them while you watch'],
  ['An onboarding call to learn what you sell', 'Reads your catalog, systems and offers'],
  ['Big promises and a guarantee with fine print', 'Only claims your catalog and discounts back up'],
  ['Email a change, wait a few days', 'Type the change, see it in seconds'],
  ['Leads in a spreadsheet or a separate CRM', 'Leads land in ClearDeals, ready to close'],
];

function AgencyCompare() {
  return (
    <section className="v2-sec cream" id="agency">
      <div className="v2-in">
        <V2Head center eyebrow="TreatLeads vs. a lead gen agency" l1="A whole ad team." l2="Ready in minutes."
          sub="Copywriter, designer, video editor, page builder and media buyer. Treat AI does all five jobs, and you call the shots."/>
        <div className="v2-cmp">
          <div className="v2-cmp-col">
            <h3>Lead gen agency</h3>
            {AGENCY_ROWS.map(([o]) => <div className="v2-cmp-row" key={o}><i>✕</i>{o}</div>)}
          </div>
          <div className="v2-cmp-col new">
            <h3>With TreatLeads</h3>
            {AGENCY_ROWS.map(([, n]) => <div className="v2-cmp-row" key={n}><i>✓</i>{n}</div>)}
          </div>
        </div>
        <div className="v2-center-cta"><StartButton cta="compare"/></div>
      </div>
    </section>
  );
}

/* ═══════════════ How it works: one looping scene per step ═══════════════
 * Clips: treatprezi campaigns/src/compositions/TreatLeadsSite.tsx (cut from the "Liquid" video ad). They have no
 * headline of their own; the words are here. Order follows the job: set up → make → change → page → launch → booked. */
const STORY = [
  {clip: 'setup', eyebrow: 'Set up', l1: 'Connect Facebook.', l2: 'Treat AI does the homework.',
   text: 'Link your ad account and Page once. Treat AI already has your catalog and your discounts from ClearDeals, and it looks up the water in your town.',
   checks: ['Your ad account stays yours', 'Already knows your systems and offers'],
   links: [['launch', 'How connecting works']],
   label: 'Connecting a Facebook ad account and Page, then Treat AI reading the dealer’s catalog, offers and town water'},
  {clip: 'create', eyebrow: 'Create', l1: 'Pick what to promote.', l2: 'Get three ads.',
   text: 'Choose the system, the angle and the offer. Treat AI designs a set from scratch, each ad with its own look and headline. Tap the ones you like.',
   checks: ['Your real systems, in your logo’s colors', 'Only offers from your own discounts'],
   links: [['images', 'Image ads'], ['carousels', 'Carousels'], ['selfie-ads', 'Selfie ads']],
   label: 'Picking a whole-home softener, the softer skin and hair angle and 50% off installation, then choosing favorites from three finished ads'},
  {clip: 'edit', eyebrow: 'Edit', l1: 'Want a change?', l2: 'Just say it.',
   text: '“Make the button red.” “Shorter headline.” Type it the way you’d say it, and the ad changes in seconds, right in front of you.',
   checks: ['Headline, colors, photo, button or post text', 'Every version is saved, so you can go back'],
   links: [['images', 'See more edits']],
   label: 'Typing “Make the button red” and the button on a finished Facebook ad turning red'},
  {clip: 'funnel', eyebrow: 'Funnel', l1: 'Treat AI builds', l2: 'the page too.',
   text: 'Every ad needs somewhere to send people. Treat AI reads your area’s water reports and writes a page about your town’s water, your system and your free water test.',
   checks: ['Real numbers from local water reports', 'Booking is built in'],
   links: [['funnels', 'See funnels']],
   label: 'Treat AI building a landing page from the area’s water reports, then showing the town’s hardness numbers on the page'},
  {clip: 'launch', eyebrow: 'Launch', l1: 'Launch it', l2: 'from the chat.',
   text: 'Treat AI reads the campaigns in your Facebook ad account and suggests where the new ad should go. Pick your daily budget, check the summary and press Launch.',
   checks: ['Sets up the new ad set for you', 'Runs in your own ad account', 'Pause it any time'],
   links: [['launch', 'See launching']],
   label: 'Treat AI reading the campaigns in a Facebook ad account, recommending a new ad set, a $20 daily budget being picked, then the summary and the ad launching'},
  {clip: 'book', eyebrow: 'Leads and water tests', l1: 'Homeowners book.', l2: 'You go test the water.',
   text: 'They check their zip and pick a time on your page. The water test lands on your calendar, and the lead lands in ClearDeals with the ad it came from.',
   checks: ['Booked on your Water Tests calendar', 'Ready to turn into a proposal'],
   links: [['funnels', 'See booking']],
   label: 'A homeowner entering their zip code and picking a time, a booked water test, and the new lead arriving in ClearDeals'},
];

/** A silent loop that loads as it gets close and plays only while it's on screen. */
function LoopClip({name, label}) {
  const reduced = usePrefersReducedMotion();
  const ref = useClip(reduced);
  return (
    <video ref={ref} className="tl-loop" poster={`/uploads/treatleads/how-${name}-poster.jpg`} width="1080" height="1080"
      muted loop playsInline preload="none" aria-label={label}>
      <source src={`/uploads/treatleads/how-${name}-m.mp4`} type="video/mp4" media="(max-width: 760px)"/>
      <source src={`/uploads/treatleads/how-${name}.mp4`} type="video/mp4"/>
    </video>
  );
}

/** Clip on one side, the words on the other. `numbered` = it is a sequence (the overview's six steps). */
function StoryRows({rows, numbered}) {
  return (
    <ol className="tl-story-list">
      {rows.map((s, i) => (
        <li className="tl-story-row reveal" key={s.clip}>
          <div className="tl-story-copy">
            <div className="tl-story-eyebrow">{numbered && <span className="tl-step-n">{i + 1}</span>}{s.eyebrow}</div>
            <h3>{ai(s.l1)}<br/><em>{ai(s.l2)}</em></h3>
            <p>{s.text}</p>
            <ul>{s.checks.map(c => <Ck key={c}>{c}</Ck>)}</ul>
            {s.links && <div className="tl-story-links">{s.links.map(([slug, t]) => <a key={slug} href={href(slug)}>{t} <span aria-hidden="true">→</span></a>)}</div>}
          </div>
          <div className="tl-story-media"><LoopClip name={s.clip} label={s.label}/></div>
        </li>
      ))}
    </ol>
  );
}

function Story({head = ['How it works', 'From setup', 'to booked water tests.', 'Six steps, all in one place. Here’s what each one looks like.'], rows = STORY, cta = 'how_story', numbered = true}) {
  return (
    <section className="v2-sec white tl-story" id="how">
      <div className="v2-in">
        <V2Head center eyebrow={head[0]} l1={head[1]} l2={head[2]} sub={head[3]}/>
        <StoryRows rows={rows} numbered={numbered}/>
        <div className="v2-center-cta"><StartButton cta={cta}/></div>
      </div>
    </section>
  );
}

/* Answers "why not just use ChatGPT?" (Samir, 2026-12-29). Every right-hand line is something the app does today:
 * the copywriter reads lines from real dealer ads, and learns from the best ads in the dealer's own account.
 * It does NOT rank ads across dealers by results yet, so never say so here. */
const GENERAL_ROWS = [
  ['Starts from general knowledge', 'Starts from real water dealer ads'],
  ['Only knows what you type in', 'Already knows your systems and your offers'],
  ['You look up the local water facts', 'Pulls hardness and PFAS data for your area'],
  ['Gives you an ad', 'Makes the ad, the page and the booking'],
  ['You work out which ads are working', 'Learns from the best ads in your own account'],
];

function TreatAiBand() {
  return (
    <section className="v2-sec sand" id="why-treat-ai">
      <div className="v2-in">
        <V2Head center eyebrow="Why Treat AI" l1="Start with ads that already work" l2="for water dealers."
          sub="ChatGPT can write you an ad from general knowledge. Treat AI starts with real water dealer ads, your catalog and your town’s water."/>
        <div className="v2-cmp">
          <div className="v2-cmp-col">
            <h3>General AI tools</h3>
            {GENERAL_ROWS.map(([o]) => <div className="v2-cmp-row" key={o}><i aria-hidden="true">–</i>{o}</div>)}
          </div>
          <div className="v2-cmp-col new">
            <h3>Treat AI</h3>
            {GENERAL_ROWS.map(([, n]) => <div className="v2-cmp-row" key={n}><i aria-hidden="true">✓</i>{n}</div>)}
          </div>
        </div>
        <div className="v2-center-cta"><StartButton cta="why_treat_ai"/></div>
      </div>
    </section>
  );
}

function CloseBand() {
  return (
    <section className="v2-sec white">
      <div className="v2-in cd-int-band tl-close reveal">
        <div>
          <img src="/uploads/cleardeals-logo-black.png" alt="ClearDeals" className="tl-close-logo" width="98" height="40"/>
          <h2>The lead comes in. You close it right there.</h2>
          <p>TreatLeads lives inside ClearDeals. A booked water test turns into a proposal with their water report, your system, the monthly payment and a signature, without copying a thing between apps.</p>
        </div>
        <div className="cd-price-teaser-go">
          <a href="/sales" className="v2-btn ghost">See ClearDeals →</a>
        </div>
      </div>
    </section>
  );
}

function PricingTeaser() {
  return (
    <section className="v2-sec white cd-price-teaser">
      <div className="v2-in cd-int-band reveal">
        <div>
          <div className="eyebrow">Pricing</div>
          <h2>Included in every ClearDeals plan.</h2>
          <p>From $97 a month, with credits for ads and proposals in one pool. Your ad spend goes straight to Facebook from your own account.</p>
        </div>
        <div className="cd-price-teaser-go">
          <StartButton cta="pricing_teaser"/>
          <a href={PRICING_HREF} className="v2-btn ghost">See pricing</a>
        </div>
      </div>
    </section>
  );
}

function Home() {
  return (
    <>
      <PageHero icon="Sparkles" eyebrow="TreatLeads · AI ads for water treatment dealers" cta="hero"
        h1="Create, launch and manage Facebook ads that book water tests" em="with Treat AI"
        sub="Treat AI is built on real ads from water treatment dealers. It makes the ads, builds the page they go to, and puts water tests on your calendar. Every lead lands in ClearDeals, ready to close."
        media={<HeroTabs/>} stacked/>
      <Proof/>
      <Results/>
      <TreatAiBand/>
      <Story/>
      <CloseBand/>
      <PricingTeaser/>
      <FAQ/>
      <Final/>
    </>
  );
}

/* ═══════════════ Product pages ═══════════════ */
/* Every headline here says what the dealer ends up with (leads, booked water tests, installs), like the overview (Samir,
 * 2026-12-23). Rows: `clip` = how-<clip>.mp4, from campaigns/src/compositions/TreatLeadsSite.tsx and TreatLeadsPages.tsx. */
const PRODUCT_PAGES = {
  images: {
    title: 'Image ads', icon: 'Image',
    h1: 'Image ads that', em: 'book water tests.',
    sub: 'Pick a system and an offer. Treat AI gives you a set of finished ads that make homeowners stop, tap and book.',
    media: {clip: 'treatleads/tl-images', label: 'A finished Treat AI image ad for a water treatment dealer, flipping through its set of three, then “Make the button red” typed in the chat and the button turning red'},
    points: [
      ['Magnet', 'Get the click', 'Each headline opens on a problem homeowners already have, like dry skin or spots on the glass.'],
      ['UserCheck', 'Get better leads', 'The ad names the system, like a whole-home softener. So people know what they’re booking.'],
      ['Camera', 'Get trusted', 'Photos look like a homeowner took them, not like stock.'],
      ['Repeat2', 'Keep leads coming', 'Ad getting tired? Get a new headline, photo or look in seconds.'],
    ],
    story: {head: ['How it works', 'From an empty screen', 'to new leads.'], rows: [
      {clip: 'create', eyebrow: 'Make the ads', l1: 'More good ads.', l2: 'More booked water tests.', text: 'Choose the system, the problem it fixes and the offer. Treat AI designs up to three ads, each with its own look and headline, so you can run the ones you like.', checks: ['Your real systems and your logo’s colors', 'Only offers from your own discounts'], label: 'Picking a whole-home softener, the softer skin and hair angle and 50% off installation, then choosing favorites from three finished ads'},
      {clip: 'feed', eyebrow: 'Stop the scroll', l1: 'They stop scrolling.', l2: 'You get the lead.', text: 'The ad talks about their skin, their hair or their bottled water, then offers a free water test. One tap takes them to your page, and the lead lands in ClearDeals.', checks: ['One clear offer and one clear button', 'Every lead shows which ad it came from'], label: 'A homeowner scrolling their feed, stopping on a dealer’s water softener ad and tapping it, then the new lead arriving in ClearDeals', links: [['funnels', 'See the page they land on']]},
      {clip: 'edit', eyebrow: 'Keep it working', l1: 'Change a few words.', l2: 'Bring in more leads.', text: 'Try a new headline, a new button or a new photo. Type it the way you’d say it and the ad changes in front of you, so testing a new idea takes seconds.', checks: ['Headline, colors, photo, button or post text', 'Every version is saved, so you can go back'], label: 'Typing “Make the button red” and the button on a finished Facebook ad turning red'},
    ]},
    results: ['From a scroll', 'to a signed install.'],
  },
  carousels: {
    title: 'Carousels', icon: 'GalleryHorizontal',
    h1: 'Carousels that turn swipes', em: 'into booked water tests.',
    sub: 'Treat AI builds 4 to 6 cards around your town’s water: the problem, why it happens and the system that fixes it. The last card books the water test.',
    media: {clip: 'treatleads/tl-carousel', label: 'A finished five-card water treatment carousel from Treat AI, swiped card by card'},
    points: [
      ['MapPin', 'Make it about their home', 'Hardness or PFAS findings for your area, from public water data.'],
      ['Layers', 'Sell more than one system', 'Show a softener, filtration and drinking water in the same ad.'],
      ['MessageCircleQuestion', 'Answer it before they ask', 'Each card takes on one question, so they know more when they call.'],
      ['CalendarCheck', 'End on the booking', 'The last card always asks for the free in-home water test.'],
    ],
    story: {head: ['How it works', 'From the first card', 'to your calendar.'], rows: [
      {clip: 'carousel', eyebrow: 'The story', l1: 'Every swipe gets them', l2: 'closer to a water test.', text: 'It starts with something they notice at home, shows them why it happens, then shows your system. By the last card, booking is the easy next step.', checks: ['4, 5 or 6 cards, designed as one set', 'Your system and your offer on the cards'], label: 'A homeowner swiping through a five-card water softener carousel, tapping Book Your Free Water Test, and a booked water test'},
      {clip: 'water', eyebrow: 'Local water', l1: 'Show them their water.', l2: 'Win their trust.', text: 'Treat AI looks up the public water data for your area and puts the number right on the card, with the source. It’s hard to scroll past your own tap water.', checks: ['Hardness and PFAS from public data', 'The source is on the card'], label: 'Treat AI looking up a ZIP code, finding 15 grains per gallon in Monroe County, and the number landing on a finished carousel card'},
      {clip: 'launch', eyebrow: 'Get it live', l1: 'Launch it today.', l2: 'Get leads from it.', text: 'Treat AI suggests where the carousel should go in your Facebook ad account. Pick a daily budget, check the summary and press Launch.', checks: ['Runs in your own ad account', 'Pause it any time'], label: 'Treat AI reading the campaigns in a Facebook ad account, recommending a new ad set, a $20 daily budget being picked, then the summary and the ad launching', links: [['launch', 'See launching']]},
    ]},
    results: ['From the first swipe', 'to a signed install.'],
  },
  'selfie-ads': {
    title: 'Selfie ads', icon: 'Smartphone',
    h1: 'Film it on your phone.', em: 'Get leads from it.',
    sub: 'Homeowners buy from people they trust. Treat AI writes the script, you say it on your phone, and you get back finished video ads that ask for the water test.',
    media: {clip: 'treatleads/tl-selfie', label: 'Finished selfie video ads with captions, edited by Treat AI from a dealer’s phone recording'},
    points: [
      ['Handshake', 'Get trusted first', 'They see your face and hear your voice before you knock on the door.'],
      ['Split', 'Find the hook that works', 'Three openings from one recording, so you can see which brings the leads.'],
      ['Captions', 'Get heard on mute', 'Captions put every word on the screen.'],
      ['Columns2', 'Show up everywhere', 'Sizes for Reels, Stories and the feed.'],
    ],
    story: {head: ['How it works', 'From your phone', 'to new leads.'], rows: [
      {clip: 'record', eyebrow: 'Record', l1: 'Say a few lines.', l2: 'Get three ads.', text: 'Treat AI writes three openings and one main message from your company, your system and your offer. Open the link on your phone, read the lines and tap record. Retake anything.', checks: ['No crew, no studio, nothing to memorize', 'One finished ad for each opening'], label: 'Treat AI writing three hooks, a phone teleprompter recording the first one, then three finished selfie ads'},
      {clip: 'cut', eyebrow: 'Edit', l1: 'You talk.', l2: 'Treat AI makes it sell.', text: 'It adds the captions, your name, b-roll that matches what you say and your system on screen, and it cuts the dead air. Want it different? Type “more b-roll” or “bigger captions.”', checks: ['Your real voice and your real face', 'Ends on your free water test'], label: 'A selfie ad playing while captions, the dealer’s name, b-roll and clean cuts are checked off'},
      {clip: 'book', eyebrow: 'Book', l1: 'They feel like they know you.', l2: 'Then they book.', text: 'The ad sends them to your page, where they pick a time for a free water test. When you pull into the driveway, they’ve already met you.', checks: ['Booked on your Water Tests calendar', 'The lead lands in ClearDeals'], label: 'A homeowner entering their zip code and picking a time, a booked water test, and the new lead arriving in ClearDeals', links: [['funnels', 'See booking']]},
    ]},
    results: ['From a selfie', 'to a signed install.'],
  },
  funnels: {
    title: 'Funnels', icon: 'LayoutTemplate',
    h1: 'Turn ad clicks', em: 'into booked water tests.',
    sub: 'Treat AI builds the page your ads go to, written for your town’s water, your systems and your offer. Homeowners leave their number and pick a time, right on your calendar.',
    media: {clip: 'treatleads/tl-funnels', label: 'A page Treat AI wrote from the town’s water reports, a homeowner filling in their ZIP code, name and number, then the page where they pick a time'},
    points: [
      ['TrendingUp', 'Start with what books', 'Built on the layout that books water tests for dealers today.'],
      ['MapPin', 'Make it feel local', 'Written around your area’s water, not just your city name swapped in.'],
      ['PencilLine', 'Fix it in seconds', '“Lead with the free install.” Type it and it’s done. No page builder.'],
      ['CalendarCheck', 'Fill your calendar', 'They pick the time. You show up and test the water.'],
    ],
    story: {head: ['How it works', 'From a click', 'to a full calendar.'], rows: [
      {clip: 'funnel', eyebrow: 'The page', l1: 'A page about their water.', l2: 'A reason to book.', text: 'Treat AI reads your area’s water reports and writes the page around them. They came for the ad. They stay because it’s about their own tap.', checks: ['Real numbers from local water reports', 'PFAS, skin and hair, well water and more'], label: 'Treat AI building a landing page from the area’s water reports, then showing the town’s hardness numbers on the page'},
      {clip: 'optin', eyebrow: 'The lead', l1: 'They type their name.', l2: 'You’ve got a lead.', text: 'ZIP first, then name and number. Two short steps, made for a thumb. The moment they send it, the lead is in ClearDeals with the ad it came from.', checks: ['Name, number and ZIP on every lead', 'You know which ad brought them in'], label: 'A homeowner typing a name and mobile number on a sign-up page, tapping See Open Times, then the new lead arriving in ClearDeals'},
      {clip: 'book', eyebrow: 'The water test', l1: 'They pick a time.', l2: 'You show up.', text: 'Right after they sign up, they see your open times and choose one. It goes on your Water Tests calendar without a phone call.', checks: ['Your hours, your calendar', 'Ready to turn into a proposal'], label: 'A homeowner entering their zip code and picking a time, a booked water test, and the new lead arriving in ClearDeals'},
    ]},
    results: ['From a click', 'to a signed install.'],
  },
  launch: {
    title: 'Launch', icon: 'Rocket',
    h1: 'Launch your ads.', em: 'Fill your calendar.',
    sub: 'Go from a finished ad to a live campaign without leaving the chat. It runs in your own Facebook ad account and sends every click to the page that books your water tests.',
    media: {clip: 'treatleads/tl-launch', label: 'Launching a finished ad from the Treat AI chat: a new ad set, who sees it, a daily budget and the landing page, then a summary with one Launch button'},
    points: [
      ['Zap', 'Get leads sooner', 'No Ads Manager to learn. Answer a few quick questions and launch.'],
      ['Target', 'Reach the right homes', 'A town plus a radius, a list of ZIP codes, or the people your live ads already reach.'],
      ['Wallet', 'Control what you spend', 'You pick the daily budget, and you can pause it any time.'],
      ['ShieldCheck', 'Keep what you build', 'The ad account, the Page and the results stay yours.'],
    ],
    story: {head: ['How it works', 'From a finished ad', 'to a booked water test.'], rows: [
      {clip: 'setup', eyebrow: 'Connect', l1: 'Connect once.', l2: 'Launch any time.', text: 'Link your Facebook ad account and Page one time. Treat AI already has your catalog and your offers from ClearDeals, so your next ad is ready to go when you are.', checks: ['Your ad account stays yours', 'Already knows your systems and offers'], label: 'Connecting a Facebook ad account and Page, then Treat AI reading the dealer’s catalog, offers and town water'},
      {clip: 'launch', eyebrow: 'Launch', l1: 'Press Launch.', l2: 'Get in front of homeowners.', text: 'Treat AI reads the campaigns in your ad account and suggests where the new ad should go. Pick your daily budget, check the summary and launch it.', checks: ['Sets up the new ad set for you', 'Facebook reviews every new ad first'], label: 'Treat AI reading the campaigns in a Facebook ad account, recommending a new ad set, a $20 daily budget being picked, then the summary and the ad launching'},
      {clip: 'book', eyebrow: 'Get booked', l1: 'Homeowners book.', l2: 'You go test the water.', text: 'Every click goes to your page, where they pick a time. The water test lands on your calendar and the lead lands in ClearDeals.', checks: ['Booked on your Water Tests calendar', 'Every lead shows which ad it came from'], label: 'A homeowner entering their zip code and picking a time, a booked water test, and the new lead arriving in ClearDeals', links: [['funnels', 'See funnels']]},
    ]},
    results: ['From one button', 'to a signed install.'],
  },
  optimize: {
    title: 'Optimize', icon: 'TrendingUp', badge: 'Coming soon',
    h1: 'Keep what books tests.', em: 'Fix what doesn’t.',
    sub: 'TreatLeads follows every ad past the click: leads, booked water tests, proposals and installs. Then Treat AI suggests what to change, based on what’s working for dealers right now.',
    media: {title: 'From spend to signed installs', who: 'Marcus · Owner', label: 'Campaign results by ad: spend, leads, water tests and closed deals, with Treat AI suggestions',
      beats: ['Opens on cost per water test', 'Results by ad', 'A winner and a loser side by side', 'Treat AI suggests a new version', 'One tap to make it']},
    points: [
      ['BarChart3', 'Results that go past clicks', 'Leads, water tests and closed deals by ad, not just likes and clicks.', true],
      ['Sparkles', 'Suggestions from the market', 'Treat AI spots what’s working for dealers right now and suggests it for you.', true],
      ['Copy', 'New versions of winners', 'Turn a winning ad into fresh versions before it wears out.'],
      ['BadgeDollarSign', 'Cost per install', 'Because the deal closes in ClearDeals, you see what an install really cost.', true],
    ],
    steps: {head: ['How it works', 'Every ad, followed', 'all the way to the install.'], items: [
      ['See what’s working', 'Spend, leads, water tests and closed deals for every ad.', true],
      ['Get suggestions', 'Treat AI recommends what to keep, change or stop.', true],
      ['Refresh in one tap', 'New headlines, backgrounds and looks on the ads that work.'],
    ]},
  },
};

function ProductPage({page}) {
  const cfg = PRODUCT_PAGES[page];
  return (
    <>
      <PageHero icon={cfg.icon} eyebrow={cfg.title} h1={cfg.h1} em={cfg.em} sub={cfg.sub} badge={cfg.badge}
        media={<Media m={cfg.media}/>} stacked={!cfg.media.phone}/>
      <Points points={cfg.points}/>
      {cfg.story ? <Story head={cfg.story.head} rows={cfg.story.rows} numbered={false} cta={`story_${page.replace(/-/g, '_')}`}/>
        : <Steps head={cfg.steps.head} steps={cfg.steps.items}/>}
      {cfg.results && <Results l1={cfg.results[0]} l2={cfg.results[1]} cta={`results_${page.replace(/-/g, '_')}`}/>}
      <MorePages current={page}/>
      <Final/>
    </>
  );
}

/* ═══════════════ /why: TreatLeads vs. a lead gen agency vs. doing it yourself ═══════════════
 * Positioning: no competitor named. Agency cells describe the common retainer model in general terms. */
const WHY_ROWS = [
  ['Who makes the ads', 'Their team, often with AI', 'You, in Ads Manager', 'Treat AI, while you watch'],
  ['What you pay', 'Retainer + ad spend', 'Your time + ad spend', 'Included in ClearDeals, from $97/mo + ad spend'],
  ['Built for water treatment', 'Depends on the agency', 'No', 'Yes, from real dealer winners'],
  ['Knows your systems and offers', 'After an onboarding call', 'Only what you type', 'Reads your catalog and discounts'],
  ['Local water facts in the ad', 'Rarely', 'Only if you look them up', 'Hardness and PFAS for your area'],
  ['Changing an ad', 'Email and wait', 'Redesign it yourself', 'Type it, see it in seconds'],
  ['Landing page + booking', 'Extra, or their software', 'Build your own', 'Included, on your calendar'],
  ['Closing the lead', 'A spreadsheet or another CRM', 'Up to you', 'ClearDeals proposal, signature and payment'],
];
const WHY_FAQS = [
  {q: 'Can’t I just use ChatGPT?', a: 'You can, and it’ll make you an ad. Then you still need the right angle, your local water facts, a page to send people to, a way to book them and someone to set it up in Facebook. Treat AI does all of that, starting from ads that have worked for water dealers.'},
  {q: 'Isn’t this what my agency does?', a: 'Most of it, yes. The difference is you see every ad before it runs, you change it by typing, and you don’t pay a retainer for someone to do it for you.'},
  {q: 'What if I don’t have time to run ads?', a: 'It takes minutes, not hours: tell Treat AI what to promote and approve what it makes. Your ClearDeals account manager can walk you through your first campaign.'},
  {q: 'Can I keep my agency and try this?', a: 'Yes. Connect your ad account and build a few ads alongside what’s already running.'},
];

const WHY_STORY = [
  {clip: 'race', eyebrow: 'Minutes, not days', l1: 'They’re still waiting.', l2: 'You’re getting leads.', text: 'Need a change? With an agency, you send an email and wait. With Treat AI, you type it, see it and launch it before lunch.', checks: ['Changes in seconds', 'Launch the same day you think of it'], label: 'The same request, Make the button red, sent to a lead gen agency and to Treat AI: the agency is still waiting on Thursday while Treat AI has changed the ad, launched it and brought in a lead'},
  {clip: 'water', eyebrow: 'Built for water', l1: 'It knows water.', l2: 'Homeowners notice.', text: 'Treat AI is made for water treatment dealers. It knows softeners from filtration, and it can put your area’s own water numbers on the ad.', checks: ['Your catalog and your offers', 'Hardness and PFAS from public data'], label: 'Treat AI looking up a ZIP code, finding 15 grains per gallon in Monroe County, and the number landing on a finished ad'},
  {clip: 'optin', eyebrow: 'Yours to close', l1: 'Every lead lands with you.', l2: 'Close it right there.', text: 'Name, number and ZIP go straight into ClearDeals with the ad that brought them in. Turn the lead into a proposal, a signature and an install without switching software.', checks: ['No spreadsheets and no second CRM', 'You see which ad sold the system'], label: 'A homeowner typing a name and mobile number on a sign-up page, then the new lead arriving in ClearDeals'},
];

function WhyPage() {
  return (
    <>
      <PageHero icon="Scale" eyebrow="Why TreatLeads" cta="why_hero"
        h1="More powerful than" em="any lead gen agency."
        sub="Treat AI knows your systems, your offers and your town’s water. It makes the ads, builds the page and books the water test, any hour you want it."
        media={<LoopClip name="team" label="Treat AI checking off five jobs, copywriter, designer, video editor, page builder and media buyer, then a booked water test"/>}/>
      <Story head={['Why it wins', 'Less waiting.', 'More booked water tests.', 'An agency passes your ads from person to person. Treat AI does it all in one chat, in minutes.']} rows={WHY_STORY} numbered={false} cta="why_story"/>
      <section className="v2-sec white" id="compare">
        <div className="v2-in">
          <div className="tl-why-table" role="table" aria-label="TreatLeads compared with a lead gen agency and doing it yourself">
            <div className="tl-why-row head" role="row">
              <span role="columnheader"/><span role="columnheader">Lead gen agency</span><span role="columnheader">Do it yourself</span>
              <span role="columnheader" className="tl-why-us"><Wordmark/></span>
            </div>
            {WHY_ROWS.map(([label, agency, diy, us]) => (
              <div className="tl-why-row" role="row" key={label}>
                <b role="rowheader">{label}</b><span role="cell">{agency}</span><span role="cell">{diy}</span>
                <span role="cell" className="tl-why-us"><i>✓</i>{us}</span>
              </div>
            ))}
          </div>
        </div>
      </section>
      <AgencyCompare/>
      <Results l1="More than leads." l2="Signed installs." cta="why_results"/>
      <FAQ items={WHY_FAQS}/>
      <Final/>
    </>
  );
}

/* ═══════════════ App ═══════════════ */
const PAGE_TITLES = {
  images: 'Image ads', carousels: 'Carousels', 'selfie-ads': 'Selfie ads', funnels: 'Funnels', launch: 'Launch', optimize: 'Optimize',
  why: 'Why TreatLeads',
};
if (PAGE && PAGE_TITLES[PAGE]) document.title = `${PAGE_TITLES[PAGE]} — TreatLeads`;

function App() {
  useReveal();
  const body = PAGE && PRODUCT_PAGES[PAGE] ? <ProductPage page={PAGE}/>
    : PAGE === 'why' ? <WhyPage/>
    : <Home/>;
  return (
    <>
      <TLNav/>
      {body}
      <Footer/>
    </>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(<App/>);
if (location.hash.length > 1) {
  const jump = (tries) => {
    const el = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (el) el.scrollIntoView();
    else if (tries > 0) setTimeout(() => jump(tries - 1), 100);
  };
  requestAnimationFrame(() => jump(30));
}
