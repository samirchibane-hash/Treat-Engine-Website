// Compiles src/treatleads.jsx -> treatleads.js for /ads-v4 ("TreatLeads.html").
//
// /sales used to ship the JSX inside <script type="text/babel"> and compile it in
// every visitor's browser with @babel/standalone (a 3 MB download plus a compile
// step), which kept phones on a blank page for ~8 s. This runs the exact same
// compiler, version and options ahead of time instead.
//
// Edit src/treatleads.jsx, then run:  npm run build:leads  and commit both files.
const fs = require('fs');
const path = require('path');
const Babel = require('@babel/standalone');

const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'src/treatleads.jsx'), 'utf8');

// Same presets/plugins @babel/standalone applies to a classic text/babel script tag.
const { code } = Babel.transform(src, {
  filename: 'treatleads.jsx',
  sourceType: 'script',
  presets: ['react', 'env'],
  plugins: ['transform-class-properties', 'transform-object-rest-spread', 'transform-flow-strip-types'],
  // Whitespace/comment stripping only — no renaming, so runtime behaviour is unchanged.
  minified: true,
  comments: false,
});

const banner = '/* Generated from src/treatleads.jsx by scripts/build-leads.js — do not edit by hand. */\n';
fs.writeFileSync(path.join(root, 'treatleads.js'), banner + code);
console.log('treatleads.js written (' + Math.round((banner + code).length / 1024) + ' KB)');
