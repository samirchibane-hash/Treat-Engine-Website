// Validates uploads/resources/updates.json (the /sales/resources#updates timeline).
// Run before committing a new entry:  node scripts/check-updates.mjs
// Maintained by the /cleardeals-updates skill (treatprezi/.claude/skills/cleardeals-updates).
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(readFileSync(join(root, 'uploads/resources/updates.json'), 'utf8'));
const jsx = readFileSync(join(root, 'src/water-sales.jsx'), 'utf8');

const TAGS = new Set(['in-home', 'remote', 'follow-up', 'payments', 'setup', 'ai']);
// Scene props + how many beats each has a crop box for, read from WI_MOBILE in the JSX.
const wiBlock = jsx.slice(jsx.indexOf('const WI_MOBILE = {'), jsx.indexOf('function usePrefersReducedMotion'));
const SCENES = {};
for (const m of wiBlock.matchAll(/(\w+): \[((?:M\(\[[^\]]+\][^)]*\),?\s*)+)\]/g)) SCENES[m[1]] = (m[2].match(/M\(/g) || []).length;
const CUSTOM = new Set([...(jsx.match(/const UPD_CUSTOM = \{([^}]*)\}/) || ['', ''])[1].matchAll(/'([\w-]+)':/g)].map(m => m[1]));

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
  (e.tags || []).forEach(t => { if (!TAGS.has(t)) err(id, `unknown tag "${t}"`); });
  if (!(e.tags || []).length) err(id, 'at least one tag');
  if (e.points && e.points.length > 4) err(id, 'at most 4 points');
  if (e.link && !(e.link.href && e.link.label)) err(id, 'link needs href + label');
  const m = e.media;
  if (!m) return;
  if (m.type === 'scene') {
    if (!(m.prop in SCENES)) err(id, `scene prop "${m.prop}" not in WI_MOBILE (${Object.keys(SCENES).join(', ')})`);
    else if (!(m.beat >= 0 && m.beat < SCENES[m.prop])) err(id, `scene ${m.prop} has beats 0–${SCENES[m.prop] - 1}`);
  } else if (m.type === 'clip') {
    for (const ext of ['.mp4', '-poster.jpg']) if (!existsSync(join(root, 'uploads', m.clip + ext))) err(id, `missing uploads/${m.clip}${ext}`);
  } else if (m.type === 'image') {
    if (!m.src || !existsSync(join(root, m.src.replace(/^\//, '')))) err(id, `missing image ${m.src}`);
    if (!m.alt) err(id, 'image needs alt text');
  } else if (m.type === 'custom') {
    if (!CUSTOM.has(m.name)) err(id, `custom "${m.name}" not registered in UPD_CUSTOM (${[...CUSTOM].join(', ')})`);
  } else err(id, `unknown media type "${m.type}"`);
});

const withMedia = data.entries.filter(e => e.media).length;
if (errs.length) { console.error(errs.map(e => '✗ ' + e).join('\n')); process.exit(1); }
console.log(`updates.json OK: ${data.entries.length} entries, ${withMedia} with media, newest ${[...data.entries].sort((a, b) => b.date.localeCompare(a.date))[0].date}, appSha ${data.appSha}`);
