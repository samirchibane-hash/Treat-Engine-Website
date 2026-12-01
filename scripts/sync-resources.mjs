// Snapshots the ClearDeals app's help articles + training videos for /sales/resources.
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
const articles = HELP_ARTICLES.map(({ id, title, category, audience, summary, body, keywords }) =>
  ({ id, title, category, audience, summary, body, keywords: keywords || '' }));
const out = { synced: new Date().toISOString().slice(0, 10), categories: HELP_CATEGORIES, articles, videos: TRAINING_VIDEOS };
const file = new URL('../uploads/resources/resources.json', import.meta.url);
writeFileSync(file, JSON.stringify(out));
console.log(`resources.json: ${articles.length} articles, ${TRAINING_VIDEOS.length} videos (${Math.round(JSON.stringify(out).length / 1024)} KB)`);
