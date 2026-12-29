const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 3000;

const mimeTypes = {
  '.html': 'text/html',
  '.css':  'text/css',
  '.js':   'text/javascript',
  '.jsx':  'text/javascript',
  '.json': 'application/json',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg':  'image/svg+xml',
  '.ico':  'image/x-icon',
};

const pages = {
  '/':                    'index.html',
  '/home':                'Home.html',
  '/ads':                 'TreatLeads.html',
  '/booking':             'Water Leads Booking.html',
  '/sales':               'Water Sales.html',
  '/sales/in-home':            'Water Sales.html',
  '/sales/remote':             'Water Sales.html',
  '/sales/inbox':              'Water Sales.html',
  '/sales/reporting':          'Water Sales.html',
  '/sales/integrations':       'Water Sales.html',
  '/sales/ai':                 'Water Sales.html',
  '/sales/pricing':            'Water Sales.html',
  '/resources':                'Water Sales.html',
  '/sales/why':                'Water Sales.html',
  '/webinars':            'Webinars.html',
  '/blog':                'blog.html',
  '/pricing':             'Water Sales.html',
  '/roi-calculator':      'roi-calculator.html',
  '/privacypolicy':       'privacy-policy.html',
  '/termsofservice':      'terms-of-service.html',
  '/websites':            'Water Websites.html',
  '/v1':                  'index v1.html',
  '/websites/checkout':   'checkout/websites.html',
  '/sales/checkout':      'checkout/sales.html',
  '/sales/checkout-v2':   'checkout/sales-v2.html',
  '/sales-v2/start':      'checkout/sales-start.html',
  '/sales/start':         'checkout/sales-start.html',
  '/ads/checkout':        'checkout/leads.html',
  '/ads/checkout-q':      'checkout/leads-q.html',
  '/ads/onboarding':      'onboarding/leads.html',
  '/websites/onboarding': 'onboarding/websites.html',
  '/sales/welcome':       'welcome/sales.html',
  '/sales/onboarding':    'onboarding/sales.html',
  '/admin':               'admin/index.html',
  '/admin/login':         'admin/login.html',
};

const server = http.createServer((req, res) => {
  // Strip the query string before routing — /sales/welcome carries a
  // ?session_id=, and without this every such URL 404s locally.
  const bare = req.url.split(/[?#]/)[0];
  const url  = bare === '/' ? '/' : bare.replace(/\/$/, '');
  const page = pages[url]
    || (/^\/ads\/(images|carousels|selfie-ads|funnels|launch|optimize|why)$/.test(url) && 'TreatLeads.html')
    || (/^\/blog\/[a-z0-9-]+$/.test(url) && url.slice(1) + '.html');
  const filePath = page
    ? path.join(__dirname, page)
    : path.join(__dirname, decodeURIComponent(url));

  fs.readFile(filePath, (err, data) => {
    if (err) {
      if (url === '/') {
        // Serve a simple nav page
        const links = Object.entries(pages)
          .map(([route, file]) => `<li><a href="${route}">${file}</a></li>`)
          .join('\n');
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(`<!DOCTYPE html><html><head><title>Treat Engine – Local Dev</title>
          <style>body{font-family:sans-serif;max-width:600px;margin:60px auto;padding:0 20px}
          h1{color:#1a1a2e}ul{line-height:2.2}a{color:#4f46e5;text-decoration:none}
          a:hover{text-decoration:underline}</style></head>
          <body><h1>Treat Engine – Local Pages</h1><ul>${links}</ul></body></html>`);
      } else {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('404 Not Found');
      }
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'application/octet-stream' });
    res.end(data);
  });
});

server.listen(PORT, () => {
  console.log(`Treat Engine running at http://localhost:${PORT}`);
  console.log('');
  console.log('Pages:');
  Object.entries(pages).forEach(([route, file]) =>
    console.log(`  http://localhost:${PORT}${route.padEnd(12)} → ${file}`)
  );
});
