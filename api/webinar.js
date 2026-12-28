const { ATTRIBUTION_KEYS } = require('../lib/leads');
const webinars = require('../webinars');

/**
 * POST /api/webinar   { name, email, company, question?, website2?, attribution? }
 *
 * One sign-up covers every Thursday. The contact goes to a GoHighLevel inbound
 * webhook (WEBINAR_WEBHOOK_URL), and that workflow sends the confirmation, the
 * join link and the weekly reminders.
 *
 * This is deliberately NOT lib/leads.js postLead: that hook runs the
 * abandoned-checkout emails, and it hides failures. Here a dealer who sees
 * "You're in" has to really be in, so anything short of a 2xx is an error.
 */
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const clip = (v, n = 200) => (typeof v === 'string' ? v : '').trim().slice(0, n);

  // Hidden field people never see. Bots fill it in; let them think it worked.
  if (clip(body.website2)) return res.status(200).json({ ok: true });

  const name = clip(body.name);
  const email = clip(body.email).toLowerCase();
  const company = clip(body.company);
  if (!name || !company) return res.status(400).json({ error: 'Please add your name and company.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Please enter a valid email.' });

  const url = (process.env.WEBINAR_WEBHOOK_URL || '').trim();
  if (!url) {
    console.error('WEBINAR_WEBHOOK_URL is not set: webinar sign-ups are being turned away');
    return res.status(503).json({ error: 'We couldn’t save your seat. Email Info@TreatLeads.com and we’ll add you.' });
  }

  const session = webinars.next();
  const attribution = body.attribution && typeof body.attribution === 'object' ? body.attribution : {};
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'webinar_registered',
        occurred_at: new Date().toISOString(),
        name,
        first_name: name.split(/\s+/)[0],
        email,
        company,
        question: clip(body.question, 1000),
        next_session_topic: session.title,
        next_session_start: webinars.startOf(session.date).toISOString(),
        source: 'webinars',
        ...Object.fromEntries(ATTRIBUTION_KEYS.map(k => [k, clip(attribution[k], 500)])),
      }),
      signal: AbortSignal.timeout(6000),
    });
    if (!r.ok) throw new Error(`returned ${r.status}`);
  } catch (err) {
    console.error('Webinar webhook failed:', err.message);
    return res.status(502).json({ error: 'That didn’t go through. Please try again.' });
  }
  return res.status(200).json({ ok: true });
};
