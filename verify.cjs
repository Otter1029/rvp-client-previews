const { chromium } = require('/workspace/parapet/platform/node_modules/playwright');
const fs = require('fs'); const path = require('path');
const BASE = 'http://127.0.0.1:4173';
const DIST = '/workspace/rvp-client-previews/dist';
const SHOTS = '/workspace/web-audit/rvp-client-previews-test-2026-12-27';
fs.mkdirSync(SHOTS, { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(DIST, 'manifest.json'), 'utf8'));
const VP = [{ n: 'desktop-1440x900', width: 1440, height: 900 }, { n: 'mobile-390x844', width: 390, height: 844 }];
const BAN = [/Rampart Vigilance LLC(?! )/i, /private investigator/i, /investigat/i, /TX DPS/i, /A31194901/i, /805819436/i, /\bRVF\b/, /nonprofit/i, /non-profit/i, /parapet/i, /cypressbound/i, /vigilstone/i, /rampartvigilance\.com/i];
const TESTIMONIAL = [/testimonial/i, /what (our|my) (customers|clients) say/i, /"[^"]{20,}"\s*[-—]\s*[A-Z][a-z]+ [A-Z]\./, /★|⭐/];

(async () => {
  const report = { robots: null, firewall: {}, pages: [], index: [], summary: {} };
  const rb = await fetch(BASE + '/robots.txt'); const rt = await rb.text();
  report.robots = { status: rb.status, body: rt, pass: rb.status === 200 && /Disallow: \//.test(rt) };
  // firewall + static checks across all generated HTML
  const files = ['index.html', ...manifest.leads.map(l => l.slug + '/index.html')];
  const fw = { files: files.length, bleed: [], noindexMissing: [], bannerMissing: [], footerMissing: [], testimonialHits: [], jsonldInvalid: [], ratingMismatch: [] };
  for (const f of files) {
    const h = fs.readFileSync(path.join(DIST, f), 'utf8');
    for (const re of BAN) if (re.test(h)) fw.bleed.push(f + ' :: ' + re);
    if (!/<meta name="robots" content="noindex, nofollow">/.test(h)) fw.noindexMissing.push(f);
    if (!/Concept preview crafted by Rampart Vigilance Publishing LLC/.test(h) || !/rampartvigilancepublishing\.com\/privacy\.html/.test(h) || !/rampartvigilancepublishing\.com\/terms\.html/.test(h) || !/\(210\) 452-5413/.test(h) || !/610 Highway 39, Unit B, Ingram, TX 78025/.test(h)) fw.footerMissing.push(f);
    if (f !== 'index.html') {
      const lead = manifest.leads.find(l => l.slug + '/index.html' === f);
      const want = 'Concept Preview by Rampart Vigilance Publishing LLC — Prepared for ' + lead.business_name.replace(/&/g, '&amp;').replace(/'/g, '&#39;') + ' · Sample preview, not an official website';
      if (!h.includes(want)) fw.bannerMissing.push(f);
      const m = h.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
      try { const ld = JSON.parse(m[1]); if (ld['@type'] !== 'LocalBusiness' || !ld.name) fw.jsonldInvalid.push(f);
        const hasRating = !!ld.aggregateRating; const showLine = /Public Google rating:/.test(h);
        const expect = lead.rating !== null && lead.review_count !== null;
        if (hasRating !== expect || showLine !== expect) fw.ratingMismatch.push(f);
      } catch (e) { fw.jsonldInvalid.push(f + ' ' + e.message); }
      for (const re of TESTIMONIAL) if (re.test(h.replace(/<style>[\s\S]*?<\/style>/, ''))) fw.testimonialHits.push(f + ' :: ' + re);
      if (!/<h1[ >]/.test(h) || (h.match(/<h2[ >]/g) || []).length < 3) fw.jsonldInvalid.push(f + ' headings');
    }
  }
  for (const f of ['robots.txt', 'manifest.json']) { const h = fs.readFileSync(path.join(DIST, f), 'utf8'); for (const re of BAN) if (re.test(h)) fw.bleed.push(f + ' :: ' + re); }
  fw.pass = !fw.bleed.length && !fw.noindexMissing.length && !fw.bannerMissing.length && !fw.footerMissing.length && !fw.testimonialHits.length && !fw.jsonldInvalid.length && !fw.ratingMismatch.length;
  report.firewall = fw;

  const browser = await chromium.launch({ executablePath: '/opt/google/chrome/chrome', args: ['--no-sandbox'] });
  async function visit(urlPath, vp, shotName, kind) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const page = await ctx.newPage();
    const consoleErrors = [], pageErrors = [], failed = [], bad = [];
    page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    page.on('pageerror', e => pageErrors.push(String(e)));
    page.on('requestfailed', r => failed.push(r.url() + ' ' + (r.failure() && r.failure().errorText)));
    page.on('response', r => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url()); });
    const resp = await page.goto(BASE + urlPath, { waitUntil: 'networkidle', timeout: 60000 });
    await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 60)); } window.scrollTo(0, 0); });
    await page.waitForLoadState('networkidle');
    const m = await page.evaluate(() => {
      const imgs = [...document.images];
      return { overflow: document.documentElement.scrollWidth - window.innerWidth, bodyOverflow: document.body.scrollWidth - window.innerWidth,
        imgs: imgs.length, brokenImgs: imgs.filter(i => !(i.complete && i.naturalWidth > 0)).map(i => i.src),
        robots: (document.querySelector('meta[name=robots]') || {}).content || null,
        h1: document.querySelectorAll('h1').length,
        banner: !!document.querySelector('.concept-banner'),
        links: [...document.querySelectorAll('#dir tbody a[href^="./"]')].map(a => a.getAttribute('href')) };
    });
    let extra = {};
    if (kind === 'business') {
      await page.click('#quote-form button[type=submit]');
      extra.formPreviewConfirm = await page.evaluate(() => document.querySelector('.confirm').classList.contains('show'));
      extra.telLinks = await page.evaluate(() => [...document.querySelectorAll('a[href^="tel:"]')].length);
    }
    if (kind === 'index') {
      extra.dirLinks = m.links.length;
      extra.allResolve = true;
      for (const l of m.links) { const r = await fetch(BASE + '/' + l.replace('./', '')); if (r.status !== 200) extra.allResolve = false; }
      await page.fill('#q', 'barber'); extra.searchBarber = await page.evaluate(() => [...document.querySelectorAll('#dir tbody tr')].filter(r => !r.hidden).length);
      await page.fill('#q', ''); await page.selectOption('#vertical', 'auto'); extra.filterAuto = await page.evaluate(() => [...document.querySelectorAll('#dir tbody tr')].filter(r => !r.hidden).length);
      await page.selectOption('#vertical', ''); await page.selectOption('#city', 'Kerrville'); extra.filterKerrville = await page.evaluate(() => [...document.querySelectorAll('#dir tbody tr')].filter(r => !r.hidden).length);
      await page.selectOption('#city', '');
    }
    if (shotName) await page.screenshot({ path: path.join(SHOTS, shotName), fullPage: kind !== 'index-full' });
    await ctx.close();
    const res = { path: urlPath, viewport: vp.n, status: resp.status(), consoleErrors, pageErrors, failedRequests: failed, http4xx5xx: bad, overflowPx: Math.max(m.overflow, m.bodyOverflow), images: m.imgs, brokenImages: m.brokenImgs, robots: m.robots, h1: m.h1, banner: m.banner, ...extra };
    res.pass = res.status === 200 && !consoleErrors.length && !pageErrors.length && !failed.length && !bad.length && res.overflowPx <= 0 && !m.brokenImgs.length && m.robots === 'noindex, nofollow' && m.h1 === 1 && m.banner
      && (kind !== 'business' || (extra.formPreviewConfirm && extra.telLinks > 0)) && (kind !== 'index' || (extra.dirLinks === manifest.count && extra.allResolve));
    return res;
  }
  for (const vp of VP) report.index.push(await visit('/', vp, 'directory-' + vp.n + '.png', 'index'));
  // every business page, both viewports
  const reps = {};
  for (const l of manifest.leads) if (!reps[l.vertical]) reps[l.vertical] = l.slug;
  for (const l of manifest.leads) for (const vp of VP) {
    const shot = reps[l.vertical] === l.slug ? 'sample-' + l.vertical + '-' + l.slug + '-' + vp.n + '.png' : null;
    const r = await visit('/' + l.slug + '/', vp, shot, 'business'); r.vertical = l.vertical; r.representative = !!shot; report.pages.push(r);
  }
  await browser.close();
  const all = [...report.index, ...report.pages];
  report.summary = { checks: all.length, passed: all.filter(r => r.pass).length, failed: all.filter(r => !r.pass).map(r => r.path + ' ' + r.viewport),
    businessPages: manifest.count, verticals: manifest.vertical_breakdown, representatives: reps, robotsPass: report.robots.pass, staticChecksPass: fw.pass,
    consoleErrors: all.reduce((a, r) => a + r.consoleErrors.length, 0), pageErrors: all.reduce((a, r) => a + r.pageErrors.length, 0),
    failedRequests: all.reduce((a, r) => a + r.failedRequests.length + r.http4xx5xx.length, 0), brokenImages: all.reduce((a, r) => a + r.brokenImages.length, 0),
    maxOverflowPx: Math.max(...all.map(r => r.overflowPx)) };
  report.summary.overall = report.summary.failed.length === 0 && fw.pass && report.robots.pass ? 'PASS' : 'FAIL';
  fs.writeFileSync(path.join(SHOTS, 'verification-report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report.summary, null, 1)); console.log(JSON.stringify(fw)); console.log(JSON.stringify(report.index.map(r => ({ vp: r.viewport, dirLinks: r.dirLinks, allResolve: r.allResolve, searchBarber: r.searchBarber, filterAuto: r.filterAuto, filterKerrville: r.filterKerrville }))));
  for (const r of all.filter(r => !r.pass)) console.log(JSON.stringify(r));
})();
