/* The Water Profit Hour: the weekly webinar line-up. This is the only file to edit each week.
 * Used by Webinars.html (the page) and api/webinar.js (which session a sign-up is for).
 *
 * Every session is a Thursday at 2 PM New York time; daylight saving is handled below.
 *   date       'YYYY-MM-DD', a Thursday
 *   track      'marketing' | 'sales'
 *   title, blurb
 *   guestSlot  what kind of guest we want: 'Dealer' | 'Distributor' | 'Manufacturer' (leave out for our team only)
 *   guest      once confirmed: { name, role, company, photo } (photo optional, e.g. '/uploads/webinars/jane.webp')
 *   recording  after the session: the Wistia media id. It then shows under "Watch past webinars".
 */
(function (root) {
  var SESSIONS = [
    { date: '2027-01-07', track: 'marketing', title: 'Fill your calendar with water tests',
      blurb: 'Build a softener ad from scratch, pick the offer, and set up the page that books the visit.' },
    { date: '2027-01-14', track: 'sales', title: 'Run a water test that ends in a signature',
      blurb: 'The in-home visit from hello to signed: what to test, what to show, and when to talk price.' },
    { date: '2027-01-21', track: 'marketing', title: 'Offers homeowners actually call about', guestSlot: 'Dealer',
      blurb: 'Which softener, filtration and drinking water offers bring in good leads, and how to word them.' },
    { date: '2027-01-28', track: 'sales', title: 'Good, better, best: sell the bigger system', guestSlot: 'Distributor',
      blurb: 'How to build three options, price them by the month, and let the homeowner pick up from there.' },
    { date: '2027-02-04', track: 'marketing', title: 'Shoot a selfie ad on your phone',
      blurb: 'What to say, where to stand and how to cut it. You leave with a video ad you can run.' },
    { date: '2027-02-11', track: 'sales', title: 'Turn “let me think about it” into an install', guestSlot: 'Manufacturer',
      blurb: 'What to send after the visit, when to send it, and how to bring the deal back.' }
  ];
  var MINUTES = 60;

  // 2 PM in New York is 19:00 UTC in winter and 18:00 UTC in summer.
  function startOf(date) {
    var p = date.split('-').map(Number);
    var t = new Date(Date.UTC(p[0], p[1] - 1, p[2], 19));
    var hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }).format(t));
    return new Date(t.getTime() - (hour - 14) * 3600000);
  }
  function endOf(date) { return new Date(startOf(date).getTime() + MINUTES * 60000); }

  function upcoming(now) {
    now = now || new Date();
    return SESSIONS.filter(function (s) { return endOf(s.date) > now; });
  }
  // The next session. If the list has run out, the next Thursday with its topic still to come.
  function next(now) {
    now = now || new Date();
    var list = upcoming(now);
    if (list.length) return list[0];
    var d = new Date(now.getTime());
    for (var i = 0; i < 9; i++, d = new Date(d.getTime() + 86400000)) {
      var iso = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
      if (new Date(iso + 'T12:00:00Z').getUTCDay() === 4 && endOf(iso) > now) {
        return { date: iso, track: '', title: 'This week’s topic is on its way', blurb: 'Save your seat and we’ll email it to you.' };
      }
    }
  }
  function recorded() {
    return SESSIONS.filter(function (s) { return s.recording; }).reverse();
  }

  var api = { SESSIONS: SESSIONS, MINUTES: MINUTES, startOf: startOf, endOf: endOf, upcoming: upcoming, next: next, recorded: recorded };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TEWebinars = api;
})(this);
