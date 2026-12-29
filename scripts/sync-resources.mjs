// Snapshots the ClearDeals app's help articles + training videos for /resources.
// The app repo is the source of truth (treatprezi: supabase/functions/_shared/helpArticles.ts,
// src/lib/trainingVideos.ts). Re-run after either changes, then commit the JSON:
//   node scripts/sync-resources.mjs [path/to/treatprezi]
import { writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const app = resolve(process.argv[2] || join(process.env.HOME, 'ClearDeals/treatprezi'));
const load = (p) => import(pathToFileURL(join(app, p)).href);
const { HELP_ARTICLES, HELP_CATEGORIES } = await load('supabase/functions/_shared/helpArticles.ts');
const { TRAINING_VIDEOS } = await load('src/lib/trainingVideos.ts');

// Public copy: no in-app links (they only work signed in), no feature-flag internals.
// PRIVATE: pilots and in-app-only topics that mean nothing on the public site.
const PRIVATE = new Set(['isoftpull-prequalification', 'rate-cleardeals', 'plan-ended-new-proposal']);
// TreatLeads articles sit in "Getting started" in the app; here they get their own topic.
const TREATLEADS = /^campaigns/;
const categories = [HELP_CATEGORIES[0], { id: 'treatleads', label: 'TreatLeads: ads & funnels' }, ...HELP_CATEGORIES.slice(1)];
const articles = HELP_ARTICLES.filter(a => !PRIVATE.has(a.id)).map(({ id, title, category, audience, summary, body, keywords }) =>
  ({ id, title, category: TREATLEADS.test(id) ? 'treatleads' : category, audience, summary, body, keywords: keywords || '' }));
const out = { synced: new Date().toISOString().slice(0, 10), categories, articles, videos: TRAINING_VIDEOS };
const file = new URL('../uploads/resources/resources.json', import.meta.url);
writeFileSync(file, JSON.stringify(out).replaceAll('ClearLeads', 'TreatLeads')); // old product name
console.log(`resources.json: ${articles.length} articles, ${TRAINING_VIDEOS.length} videos (${Math.round(JSON.stringify(out).length / 1024)} KB)`);
