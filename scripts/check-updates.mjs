// Validates uploads/resources/updates.json (the /resources#updates timeline).
// Run before committing a new entry:  node scripts/check-updates.mjs
// Maintained by the /cleardeals-updates skill (treatprezi/.claude/skills/cleardeals-updates).
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(readFileSync(join(root, 'uploads/resources/updates.json'), 'utf8'));

const TAGS = new Set(['treatleads', 'proposals', 'follow-up', 'payments', 'setup', 'ai']);
// Banners with their own drawn animation in the app (whatsNewBanners.tsx). Any other banner plays its clip.
const DRAWN_BANNERS = new Set(['create-and-launch', 'clear-ai-follow-up', 'adjustable-discounts']);
// Our own plans, billing and prices never go on the timeline (Samir, 2026-12-31).
const OUR_BILLING = /\b(billing|subscriptions?|(up|down)grad(e|ing)|credits?|free trial|(your|our|starter|pro) plan|settings → billing)\b/i;
const APP_LINK = /^(tab:[a-z-]+|\/(settings|new-proposal)(\?[\w=&-]*)?)$/;
const errs = [];
const err = (id, msg) => errs.push(`${id}: ${msg}`);
const iso = /^\d{4}-\d{2}-\d{2}$/;
if (!iso.test(data.updated || '')) err('(root)', 'updated must be YYYY-MM-DD');
if (!/^[0-9a-f]{7,40}$/.test(data.appSha || '')) err('(root)', 'appSha (last app commit reviewed) missing');
const ids = new Set();
data.entries.forEach((e, i) => {
  const id = e.id || `#${i}`;
  if (!/^[a-z0-9-]+$/.test(e.id || '')) err(id, 'id must be kebab-case');
  if (ids.has(e.id)) err(id, 'duplicate id'); ids.add(e.id);
  if (!iso.test(e.date || '')) err(id, 'date must be YYYY-MM-DD');
  if (data.since && e.date < data.since) err(id, `date is before the timeline start (${data.since})`);
  if (!e.title || e.title.length > 70) err(id, 'title required, ≤ 70 chars');
  if (!e.summary || e.summary.length > 320) err(id, 'summary required, ≤ 320 chars');
  if (/\bCRM\b/.test(e.title + e.summary)) err(id, 'never call ClearDeals a CRM');
  const billing = [e.title, e.summary, ...(e.points || [])].join(' ').match(OUR_BILLING);
  if (billing) err(id, `never mention our own billing, plans or prices ("${billing[0]}")`);
  if (e.app && !(APP_LINK.test(e.app.to || '') && e.app.label)) err(id, 'app needs a "tab:…" or /settings link and a label');
  (e.tags || []).forEach(t => { if (!TAGS.has(t)) err(id, `unknown tag "${t}"`); });
  if (!(e.tags || []).length) err(id, 'at least one tag');
  if (e.points && e.points.length > 4) err(id, 'at most 4 points');
  if (e.link && !(e.link.href && e.link.label)) err(id, 'link needs href + label');
  const m = e.media;
  if (!m) return;
  if (m.type === 'clip') {
    for (const ext of ['.mp4', '-poster.jpg']) if (!existsSync(join(root, 'uploads', m.clip + ext))) err(id, `missing uploads/${m.clip}${ext}`);
  } else if (m.type === 'image') {
    if (!m.src || !existsSync(join(root, m.src.replace(/^\//, '')))) err(id, `missing image ${m.src}`);
    if (!m.alt) err(id, 'image needs alt text');
  } else err(id, `media must be a real-app clip or screenshot, not "${m.type}"`);
});

const banners = data.launchpad || [];
if (banners.length < 1 || banners.length > 4) err('launchpad', 'list 1 to 4 entry ids');
banners.forEach(id => {
  const e = data.entries.find(x => x.id === id);
  if (!e) return err('launchpad', `no entry "${id}"`);
  if (!e.app) err(id, 'is a Launchpad banner, so it needs app: {to, label}');
  if (!DRAWN_BANNERS.has(id) && e.media?.type !== 'clip') err(id, 'is a Launchpad banner, so it needs a clip');
});

const withMedia = data.entries.filter(e => e.media).length;
if (errs.length) { console.error(errs.map(e => '✗ ' + e).join('\n')); process.exit(1); }
console.log(`updates.json OK: ${data.entries.length} entries, ${withMedia} with media, newest ${[...data.entries].sort((a, b) => b.date.localeCompare(a.date))[0].date}, appSha ${data.appSha}`);
