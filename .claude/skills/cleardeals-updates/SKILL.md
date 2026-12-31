---
name: cleardeals-updates
description: Keep the ClearDeals and TreatLeads Product Updates timeline (treatengine.com/resources#updates) and the What's new banners on the app's Launchpad current. Reads what shipped on the app's main branch since the last run, picks the launches dealers would care about, writes plain-English entries with the best available animation or screenshot, validates, and ships behind Samir's OK.
argument-hint: [optional: "since <sha|date>", a feature to add, or "audit"]
---

# ClearDeals + TreatLeads Product Updates

**One file, two places.** `updates.json` feeds the public timeline *and* the What's new banners at the
top of every dealer's Launchpad in the app. Both products count: cover TreatLeads launches (ads, selfie
videos, funnels, launching, results) as carefully as ClearDeals ones.

You keep a public changelog that sells. Prospects read it to see that ClearDeals moves fast and
listens to dealers; current dealers read it to find features they're not using yet. Every entry
must be **true for every dealer today**, written for a water-treatment owner, not a developer.

Task: $ARGUMENTS (empty = the regular run: everything shipped since the last run)

## Where things live

| What | Where |
|---|---|
| Timeline data (the only file a normal run edits) | website repo `uploads/resources/updates.json` |
| Renderer (`ResUpdates`, `UpdMedia`) | website `src/water-sales.jsx` → `npm run build:sales` → `water-sales.js` |
| Styles (`.upd-*`) | website `cleardeals-site.css` |
| Validator | website `node scripts/check-updates.mjs` |
| Source of truth for what shipped | app repo `/Users/samir/ClearDeals/treatprezi`, `origin/main` |

Website repo: `/Users/samir/Treat Engine website`. Its main checkout is usually on someone else's
branch with dirty files, so **always work in a fresh worktree off `origin/main`**:
`git -C "/Users/samir/Treat Engine website" worktree add -b updates/<YYYY-MM-DD> .worktrees/updates-<YYYY-MM-DD> origin/main`.
The app repo's main checkout is also shared, so read it only through `git -C … log/show origin/main`,
never by checking out.

## Data shape (`updates.json`)

```json
{ "updated": "YYYY-MM-DD",      // date of this run; drives the "New" pill (21 days)
  "appSha": "4cf210b",           // last app origin/main commit reviewed = the cursor for next run
  "since": "2026-11-01",         // timeline start (Samir, 2026-12-09). Don't add older entries.
  "launchpad": ["entry-id"],      // the app's What's new banners, in order (see step 5b)
  "entries": [{
    "id": "kebab-case", "date": "YYYY-MM-DD",   // date it went live on main
    "title": "≤ 70 chars", "summary": "≤ 320 chars, 1–3 sentences",
    "points": ["optional, ≤ 4"], "tags": ["treatleads|proposals|follow-up|payments|setup|ai"],
    "beta": true,                               // only if the app labels it Beta
    "media": { … } | absent,
    "app": {"to": "tab:discounts", "label": "Open Discounts"},   // banner button in the app; required for banners
    "link": {"href": "/sales/inbox", "label": "Tour the inbox"},   // optional, our own pages only
    "appSha": "6cb625b"                         // the launch commit (for audits)
  }]}
```

Order in the file doesn't matter (the page sorts by date), but keep newest first for humans.

## 1. Find what shipped

```bash
APP=/Users/samir/ClearDeals/treatprezi
git -C $APP fetch -q origin
CUR=$(node -e "console.log(require('<worktree>/uploads/resources/updates.json').appSha)")
git -C $APP log --reverse --format='%h %ad %s' --date=short $CUR..origin/main
```
Read the full message (`git show -s --format=%B <sha>`) of every candidate. Also skim the memory
index (`~/.claude/projects/-Users-samir-ClearDeals/memory/MEMORY.md`) and the matching
`project_*.md` notes: they record what's flag-gated, dealer-specific or not merged yet.

## 2. Decide what makes the timeline

Include a launch only if **all** are true:
- A dealer owner, manager, rep or their homeowner would notice it and care ("would I mention this on
  a sales call?"). New screens, new capabilities, big removals of friction.
- It's live on `origin/main` **for every dealer** (or labelled Beta in the app). Behind a flag that's
  off by default, built for one dealer (OTG, Culligan Rochester, Simply Pure…), on a branch or
  preview only → skip.
- The help article / blog / site doesn't contradict it.

**Never our own billing or pricing** (Samir, 2026-12-31): nothing about ClearDeals or TreatLeads plans,
prices, credits, trials, upgrading or cancelling, in any entry. The validator blocks it. Tools dealers use
to price and collect from *their* customers (discounts, deposits, packages) are fine.

Skip: fixes, copy tweaks, refactors, tests, `/admin`, billing internals, campaigns/ads/Figma/skills,
analytics, migrations on their own, anything about Treat Engine staff. Several commits for one
feature = one entry (date = the day it was usable). A big follow-up to an existing entry → update
that entry instead of adding a near-duplicate.

Aim for quality over volume: 0–4 entries a week is normal. If nothing qualifies, still advance
`appSha` + `updated` and say "nothing customer-facing shipped".

## 3. Write it

- Plain, blue-collar, confident. Say what the dealer can now do and why it wins deals or saves time.
  Exact screen names in the app (Settings → Payments, System Buildout, guided proposal).
- **Never** call ClearDeals a CRM. No competitor names. No jargon (API, webhook, edge function,
  RLS, flag, MCP → "connect ChatGPT, Claude or Grok"). No internal names, IDs or dealer names.
- Numbers only if they're real and stable (233 library listings, 7 days). No invented stats.
- Title = the outcome, not the feature name ("Discounts that apply themselves").
- Tags: pick 1–2 from the six. `treatleads` goes on every TreatLeads feature (ads, funnels, launching): the page covers both products. `proposals` covers the wizard and the homeowner link alike (Samir: features are for in-home and remote both, so never tag by channel). `setup` covers catalog, pricing and settings.

## 4. Media: the real app, never a mock (most entries should have one)

**Samir's rule (2026-12-09): every picture must be our actual UI.** No hand-built scenes, no What's
Inside card animations, no Figma rebuilds or exports (the Figma file runs ahead of the app's styling),
no invented cards. If you can't show the real thing honestly, ship the entry text-only.

1. **Real-app clip** (default) `{"type":"clip","clip":"updates/<id>","phone":?}`. Record it with
   the `/cd-website-animations` rig in the Tarheel demo workspace:
   - Take scripts live in `treatprezi/.claude/skills/cd-website-animations/scripts/takes/updates/`
     (`_u.cjs` = shared helpers: full-res `open`/`openGuest`, `seg`, `tidy` masks, `scroller`,
     `openStep4` for Sarah's proposal, `demoReviews`). Copy the closest existing take.
   - One feature, 8–15 s, 2–4 beats, a persona cursor (Marcus owner / Kayla rep / Dana manager /
     Sarah homeowner). Show the section, card, popover or dialog that changed, cropped tight.
   - Encode: `node scripts/encode-updates.cjs <frames> "a@x,y,w,h[+b@…]" "<site>/uploads/updates/<id>" <posterSec> [690x1494 for phone]`
     (4:3 1280×960 by default; crops in CSS px). Review the contact sheet in `<frames>/sheet` before using it.
   - Demo data only. If the feature needs data Tarheel lacks, add realistic demo data to Tarheel
     (never a real dealer). Clean up anything a take changes (quantities, toggles, test sends).
     Mask dev-looking values with `tidy(page, {from: to})`. Real Google reviews are other people's
     words: always run `demoReviews(page)` on guided-proposal takes.
   - Can't be recorded honestly (needs Stripe, a lender or a phone number Tarheel doesn't have)?
     Text-only.
2. **Existing real clips** are fine when they show the feature: `inbox/cd-inbox`,
   `reporting/cd-reporting`, `in-home/cd-in-home`, `remote/cd-remote` (phone).
3. **Real screenshot** `{"type":"image","src":"/uploads/updates/<id>.webp","alt":"…"}` when motion
   adds nothing: the same rig, `page.screenshot` of the cropped region, webp < 200 KB.
4. **None.** A text-only card beats a misleading picture.

**Don't post a wave of text-only entries.** Recording the clip is part of adding the entry. If a scheduled run
can't record (wrong workspace, signed out), list the missing clips in the report so they get made before publishing.

**TreatLeads:** first look in `uploads/treatleads/tl-*.mp4` (real recordings, 1920×1200) and cut a 4:3 piece
into `uploads/updates/<id>`. Don't use `how-*.mp4`; those are drawn animations.

**Check the workspace first.** The recording login follows the workspace switcher. If info@treatleads.com isn't in
the demo workspace (`dd0a7dcc…`, shown as PureFlow Water), stop and ask Samir to switch. Never record in a real dealer's.

## 5. Check it

```bash
node scripts/check-updates.mjs          # schema, tags, media files exist
npm run build:sales                     # only if the JSX changed
```
Look at it: serve the worktree (copy `server.js` to the scratchpad with another PORT and the
worktree path for `__dirname`), open `/resources#updates` at 1280 and 390 wide, scroll the
new entries into view so media mounts, and screenshot. Check: the "New" pill shows, the clip's crop
shows the control (not empty app chrome), and text doesn't wrap badly on phones. Deep link
`#updates/<id>` should scroll to and highlight the entry.

## 5b. Choose the Launchpad banners

`launchpad` lists the entry ids shown as banners in the app, first one first. Keep it to about three:
the launches most likely to win a dealer more leads or deals, with both products represented. A new
launch usually goes first and pushes the last one off. Rules:
- **Samir picks the banners.** Propose the list with a one-line reason each; don't swap one without his OK.
- Each needs `app: {to, label}`: `tab:<dashboard tab>` or `/settings?tab=<section>`. Settings links are
  hidden from managers, so prefer a tab.
- Each needs a real-app clip, which plays in the banner. Three ids have their own drawn animation in the
  app instead (`DRAWN_BANNERS` in the validator; art in treatprezi `whatsNewBanners.tsx`).
- No app deploy needed: the Launchpad reads this file live once it's on `main`.

## 6. Ship

Commit only the files this run touched (`updates.json`, plus any new image/JSX/CSS) on the
worktree branch. Push the branch for a Vercel preview, then **ask Samir before pushing to
`main`** (production; auto mode blocks it anyway): show him the new entries (title + one line +
media type) and the preview link. After it's live, check `curl -sL https://www.treatengine.com/uploads/resources/updates.json`.

Report: entries added/updated (with media), commits reviewed and skipped (one line why for the
notable skips), and the new `appSha`.

## Regular runs

Run weekly (Mondays) or right after a big launch. When Samir asks for it to run automatically,
schedule this command; a scheduled run must stop at step 6's question and never push to `main`
on its own.
